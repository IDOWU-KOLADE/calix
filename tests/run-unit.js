// npm test: runs every browser-free unit test with tsx (installed on demand by npx). Database and browser tests are separate (see tests/README.md).
const { spawnSync } = require('child_process');
let bad = 0;
for (const f of ['engine_logic', 'schedule_logic', 'stats', 'audio_logic', 'phase8', 'account', 'blocks', 'combined', 'pdf_routine', 'trainwords']) {
  const r = spawnSync('npx', ['--yes', 'tsx', `tests/${f}.test.ts`], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error('FAILED:', f); bad++; }
}
process.exit(bad ? 1 : 0);
