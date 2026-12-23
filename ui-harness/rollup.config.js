// Builds ui-harness/dist/harness.js: the real pages from src/ with @decky/* swapped for ./mocks.
// Separate from the plugin build (rollup.config.js), so dist/index.js is untouched.
import commonjs from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import typescript from '@rollup/plugin-typescript';
import { fileURLToPath } from 'node:url';

const MOCKS = {
  '@decky/ui': fileURLToPath(new URL('./mocks/decky-ui.tsx', import.meta.url)),
  '@decky/api': fileURLToPath(new URL('./mocks/decky-api.ts', import.meta.url)),
};

export default {
  input: 'ui-harness/entry.tsx',
  plugins: [
    { name: 'decky-mocks', resolveId: (id) => MOCKS[id] ?? null },
    typescript({ tsconfig: 'ui-harness/tsconfig.json', noEmitOnError: true }),
    commonjs(),
    nodeResolve({ browser: true }),
    // development React: its warnings reach the console, which the tests fail on
    replace({ preventAssignment: true, 'process.env.NODE_ENV': JSON.stringify('development') }),
  ],
  context: 'window',
  output: { file: 'ui-harness/dist/harness.js', format: 'iife', sourcemap: true },
};
