const path = require('path');

module.exports = {
  entry: {
    bundle: './src/artworks.ts',
    'scan.bundle': './src/scan.ts',
    'agent.bundle': './src/agent.ts',
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
    ],
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
  },
  output: {
    filename: '[name].js',
    path: path.resolve(__dirname, 'dist'),
  },
};
