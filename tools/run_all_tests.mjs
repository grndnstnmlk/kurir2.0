import { rolldown } from 'rolldown';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TEST_FILES = [
  'tools/test_route_ordering.mjs',
  'tools/test_carryover_matcher.mjs',
  'tools/test_cod_and_matcher.mjs',
  'tools/test_offline_storage.mjs',
  'tools/test_video_importer.mjs',
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kurir2-tests-'));
let passed = 0;

try {
  for (const testFile of TEST_FILES) {
    const absInput = path.resolve(testFile);
    const outFile = path.join(tmpDir, `${path.basename(testFile, '.mjs')}.bundle.mjs`);

    const bundle = await rolldown({
      input: absInput,
      platform: 'node',
      external: [/^node:/],
      onwarn(warning, warn) {
        if (warning.code === 'UNRESOLVED_IMPORT') return;
        warn(warning);
      },
    });

    await bundle.write({
      file: outFile,
      format: 'esm',
    });
    await bundle.close();

    console.log(`\n▶ Running ${testFile}`);
    const run = spawnSync(process.execPath, [outFile], {
      stdio: 'inherit',
      env: process.env,
    });

    if (run.status !== 0) {
      throw new Error(`Test suite failed: ${testFile} (exit code ${run.status})`);
    }
    passed++;
  }

  console.log(`\n✅ All ${passed}/${TEST_FILES.length} test suites passed!`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
