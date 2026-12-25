// Voice agent for the hidden /lab/ page.
// Talks to the ElevenLabs agent "Museum regular" (config in infrastructure/agent/).
// Loaded only on /lab/, next to the gallery bundle; it never imports artworks.ts.
// The two talk through window events:
//   artwork:shown    (gallery -> agent)  which work is on screen
//   gallery:navigate (agent -> gallery)  next / previous

import { VoiceConversation } from '@elevenlabs/client';
import { artworks } from './constants';
import { pickOpener } from './openers';

const AGENT_ID = 'agent_6301ma9exc4tfcvtz70cwh0z06gg';
const LINGER_MS = 25_000; // quiet time on one work before the agent may say something

type Shown = { id: string; title: string; subIndex: number | null };
type State = 'idle' | 'connecting' | 'listening' | 'speaking' | 'nomic' | 'error';

const LABELS: Record<State, string> = {
  idle: '[talk]',
  connecting: '[...]',
  listening: '[end]',
  speaking: '[end]',
  nomic: '[no mic]',
  error: '[try again]',
};

const ARIA: Record<State, string> = {
  idle: 'Talk to the voice in the room',
  connecting: 'Connecting',
  listening: 'End conversation',
  speaking: 'End conversation',
  nomic: 'Microphone not available. Try again',
  error: 'Could not connect. Try again',
};

let convo: VoiceConversation | null = null;
let current: Shown | null = null;
let lastSentKey = '';
let nudgedKey = '';
let lingerTimer: number | undefined;
let mode: 'speaking' | 'listening' = 'listening';

// "#14.1" -> "14.1", "#16.x" -> "16", "#19.1-2" -> "19"
function number(a: Shown): string {
  if (a.id === '19') return '19';
  return a.title.replace(/^#/, '').replace(/\.x$/, '');
}

// How the agent should say it: "number 14.1", "number 16, variant 3"
function spoken(a: Shown): string {
  const base = `number ${number(a)}`;
  return a.subIndex !== null ? `${base}, variant ${a.subIndex + 1}` : base;
}

// How the website refers to it in [bracket] messages: "#14.1", "#16, variant 3"
function label(a: Shown): string {
  const base = `#${number(a)}`;
  return a.subIndex !== null ? `${base}, variant ${a.subIndex + 1}` : base;
}

function key(a: Shown | null): string {
  return a ? `${a.id}/${a.subIndex ?? ''}` : '';
}

function fromCatalog(id: string, variant?: number): Shown | null {
  const a = artworks.find(x => x.id === id);
  if (!a) return null;
  const hasVariants = !!a.subImages && a.subImages.length > 0;
  return { id: a.id, title: a.title, subIndex: hasVariants ? (variant ?? 1) - 1 : null };
}

let state: State = 'idle';

function setState(next: State): void {
  state = next;
  const el = document.getElementById('agentTrigger');
  if (el) {
    el.textContent = LABELS[next];
    el.dataset.state = next;
    el.setAttribute('aria-label', ARIA[next]);
  }
  const wave = document.getElementById('agentWave');
  if (wave) wave.dataset.state = next;
  if (next === 'connecting' || next === 'listening' || next === 'speaking') startWave();
}

// ── Waveform ────────────────────────────────────────────────────────────────
// Three bars on an invisible baseline in a fixed 24px box, so nothing moves
// between states. The agent's voice grows the bars up from the baseline; the
// visitor's voice grows them down (smaller, with a noise gate).

const HALF = 12;            // px above / below the baseline
const VISITOR_SCALE = 0.7;  // visitor bars reach 70% of the agent's height
const NOISE_GATE = 0.08;    // ignore mic levels below this (room noise)
const TICK = 4;             // idle tick height, centred on the baseline
const MIN_BAR = 1.5;

let waveFrame: number | undefined;
const heights = [TICK, TICK, TICK];

function bars(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('#agentWave span'));
}

type Dir = 'up' | 'down' | 'centre';

function draw(dir: Dir): void {
  bars().forEach((bar, i) => {
    const h = heights[i];
    const top = dir === 'up' ? HALF - h : dir === 'down' ? HALF : HALF - h / 2;
    bar.style.top = `${top}px`;
    bar.style.height = `${h}px`;
  });
}

// Split frequency data into three bands (speech sits in the lower bins): 0..1 each
function bands(data: Uint8Array, fallbackVolume: number): number[] {
  const n = data.length;
  if (!n) return [0.7, 1, 0.8].map(k => Math.min(1, fallbackVolume * 2 * k));
  const ranges = [[0, 0.15], [0.15, 0.35], [0.35, 0.7]];
  return ranges.map(([a, b]) => {
    const from = Math.floor(n * a);
    const to = Math.max(from + 1, Math.floor(n * b));
    let sum = 0;
    for (let i = from; i < to; i++) sum += data[i];
    return Math.min(1, (sum / (to - from) / 255) * 1.6);
  });
}

function startWave(): void {
  if (waveFrame !== undefined) return;
  const step = (t: number) => {
    let dir: Dir = 'centre';
    let targets = [TICK, TICK, TICK];

    if (state === 'connecting') {
      targets = [0, 1, 2].map(i => TICK + 4 * Math.sin(t / 160 + i) ** 2);
    } else if (convo && state === 'speaking') {
      dir = 'up';
      targets = bands(convo.getOutputByteFrequencyData(), convo.getOutputVolume())
        .map(v => Math.max(MIN_BAR, v * HALF));
    } else if (convo && state === 'listening') {
      dir = 'down';
      const vol = convo.getInputVolume();
      const levels = vol < NOISE_GATE
        ? [0, 0, 0]
        : bands(convo.getInputByteFrequencyData(), vol);
      targets = levels.map(v => Math.max(MIN_BAR, v * HALF * VISITOR_SCALE));
    } else {
      // Session over: settle back to idle ticks and stop the loop
      heights.fill(TICK);
      draw('centre');
      waveFrame = undefined;
      return;
    }

    targets.forEach((target, i) => { heights[i] += (target - heights[i]) * 0.35; });
    draw(dir);
    waveFrame = requestAnimationFrame(step);
  };
  waveFrame = requestAnimationFrame(step);
}

// ── Lingering nudge ─────────────────────────────────────────────────────────
// After LINGER_MS of nobody talking on the same work, tell the agent once.
// The prompt decides whether to say one short thing or call skip_turn.

function resetLinger(): void {
  window.clearTimeout(lingerTimer);
  if (!convo || !current) return;
  lingerTimer = window.setTimeout(() => {
    const k = key(current);
    if (!convo || !current || nudgedKey === k || mode === 'speaking') return;
    nudgedKey = k;
    convo.sendUserMessage(`[Visitor has been looking at ${label(current)} for a while]`);
  }, LINGER_MS);
}

// ── Gallery -> agent ────────────────────────────────────────────────────────

window.addEventListener('artwork:shown', (e: Event) => {
  current = (e as CustomEvent<Shown>).detail;
  const k = key(current);
  if (convo && k !== lastSentKey) {
    lastSentKey = k;
    convo.sendContextualUpdate(`[Now viewing ${label(current)}]`);
  }
  resetLinger();
});

// ── Agent -> gallery (client tools) ─────────────────────────────────────────

function navigate(direction: 'left' | 'right'): string {
  window.dispatchEvent(new CustomEvent('gallery:navigate', { detail: { direction } }));
  // artwork:shown fires synchronously during navigation, so `current` is updated here
  return current ? `Now showing ${spoken(current)}` : 'ok';
}

const clientTools = {
  goToArtwork: ({ id, variant }: { id: string; variant?: number }): string => {
    const target = fromCatalog(String(id), variant ? Number(variant) : undefined);
    if (!target) return 'Unknown id';
    const art = artworks.find(x => x.id === target.id)!;
    if (target.subIndex !== null && art.subImages) {
      const v = Math.min(Math.max(target.subIndex + 1, 1), art.subImages.length);
      target.subIndex = v - 1;
      window.location.hash = `#/${target.id}/${v}`;
    } else {
      window.location.hash = `#/${target.id}`;
    }
    if (key(target) === key(current)) return `Already showing ${spoken(target)}`;
    return `Now showing ${spoken(target)}`;
  },
  nextArtwork: (): string => navigate('right'),
  previousArtwork: (): string => navigate('left'),
};

// ── Session ─────────────────────────────────────────────────────────────────

async function start(): Promise<void> {
  setState('connecting');

  // Ask for the mic first so a refusal shows up as "[no mic]", not a vague error
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(t => t.stop());
  } catch {
    setState('nomic');
    return;
  }

  try {
    convo = await VoiceConversation.startSession({
      agentId: AGENT_ID,
      connectionType: 'webrtc',
      dynamicVariables: {
        current_artwork: current ? spoken(current) : 'number 8',
        opener: pickOpener(current?.id ?? '8'),   // the agent's whole first message
      },
      clientTools,
      onConnect: () => setState('listening'),
      onDisconnect: () => {
        convo = null;
        window.clearTimeout(lingerTimer);
        setState('idle');
      },
      onError: (message: string) => console.warn('[agent]', message),
      onModeChange: ({ mode: m }: { mode: 'speaking' | 'listening' }) => {
        mode = m;
        setState(m === 'speaking' ? 'speaking' : 'listening');
        resetLinger();
      },
      onMessage: () => resetLinger(),
    });
    // The session started with the current work as a dynamic variable,
    // so no context update is needed until the visitor moves.
    lastSentKey = key(current);
    nudgedKey = '';
    resetLinger();
  } catch (err) {
    console.warn('[agent] could not start', err);
    convo = null;
    setState('error');
  }
}

async function stop(): Promise<void> {
  const c = convo;
  convo = null;
  window.clearTimeout(lingerTimer);
  setState('idle');
  if (c) await c.endSession();
}

document.addEventListener('DOMContentLoaded', () => {
  const trigger = document.getElementById('agentTrigger');
  if (!trigger) return;
  setState('idle');
  draw('centre');
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state === 'connecting') return;
    if (convo) void stop();
    else void start();
  });
});

// Billing runs until the connection closes, so close it when the tab goes away
window.addEventListener('pagehide', () => { void convo?.endSession(); });
