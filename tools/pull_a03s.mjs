import { rolldown } from 'rolldown';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kurir2-adb-'));

try {
  const outFile = path.join(tmpDir, 'sync_from_a03s_adb.bundle.mjs');
  const bundle = await rolldown({
    input: path.resolve('tools/sync_from_a03s_adb.mjs'),
    platform: 'node',
    external: [/^node:/],
    onwarn(warning, warn) {
      if (warning.code === 'UNRESOLVED_IMPORT') return;
      warn(warning);
    },
  });
  await bundle.write({ file: outFile, format: 'esm' });
  await bundle.close();

  const run = spawnSync(process.execPath, [outFile, ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: process.env,
  });
  process.exit(run.status ?? 1);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
