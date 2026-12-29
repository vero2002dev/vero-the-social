import { spawnSync } from 'node:child_process';
import { stagingBuildEnvironment } from './staging-env.mjs';

try {
  const env = stagingBuildEnvironment(process.env);
  const result = spawnSync(process.execPath, ['node_modules/next/dist/bin/next','build'], { env, stdio: 'inherit' });
  if (result.error) throw new Error('Unable to launch the staging build.');
  process.exitCode = result.status ?? 1;
} catch (error) {
  // Errors are fixed strings, never print the environment or credentials.
  console.error(error instanceof Error ? error.message : 'Staging build blocked.');
  process.exitCode = 1;
}
