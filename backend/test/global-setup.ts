// Vitest global setup: build backend/dist/Code.gs once, so contract tests run the exact file that gets deployed.
import { buildBackend } from '../../scripts/build-backend.ts';

export default async function setup(): Promise<void> {
  await buildBackend();
}
