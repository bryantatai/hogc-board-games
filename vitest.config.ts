import { defineConfig } from 'vitest/config';
import { coversPlugin } from './scripts/covers-file.ts';
import { weightsPlugin } from './scripts/weights-file.ts';

export default defineConfig({
  // Tests always use the FAKE sample weights, so they behave the same on every machine and in CI.
  plugins: [weightsPlugin({ forceSample: true }), coversPlugin()],
  test: {
    environment: 'node',
    include: ['shared/**/*.test.ts', 'backend/test/**/*.test.ts', 'web/src/**/*.test.ts', 'scripts/**/*.test.ts'],
    env: { HOGC_WEIGHTS: 'sample' },
    // Builds backend/dist/Code.gs once, so contract tests run the exact file that gets deployed.
    globalSetup: ['backend/test/global-setup.ts'],
    restoreMocks: true,
  },
});
