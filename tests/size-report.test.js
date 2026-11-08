const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
// Synthesizes a ~150KB source and reports the artifact size so the build
// size policy stays visible in the CI log without a local checkout.
function bigSource() {
  const parts = [];
  for (let i = 0; i < 260; i++) {
    parts.push('local function handler' + i + '(a,b) local t=a+b*' + i + ' if t>' + (i * 7) + ' then t=t-1 end return t end');
  }
  parts.push('local total=0 for i=1,100 do total+=i end print(total)');
  return parts.join('\n');
}
test('150KB-class source stays compact under the size policy', { timeout: 120000 }, () => {
  const source = bigSource();
  const inputBytes = Buffer.byteLength(source);
  assert.ok(inputBytes >= 128 * 1024, 'synthetic source must reach the large-build threshold (got ' + inputBytes + ')');
  const started = Date.now();
  const artifact = obfuscate(source, {});
  const outputBytes = Buffer.byteLength(artifact);
  console.log('[size-report] input ' + inputBytes + ' bytes -> output ' + outputBytes + ' bytes (' + Math.round(outputBytes / inputBytes) + 'x, ' + (Date.now() - started) + ' ms)');
  assert.ok(outputBytes < 1024 * 1024, '150KB-class artifact should stay under 1MB, got ' + outputBytes + ' bytes');
  const fast = obfuscate(source, { protection: 'fast' });
  console.log('[size-report] protection fast: ' + Buffer.byteLength(fast) + ' bytes');
  assert.ok(Buffer.byteLength(fast) < 1024 * 1024, 'fast artifact should stay under 1MB');
});

test('large-build artifact still executes', { timeout: 120000 }, () => {
  const source = bigSource();
  const reference = spawnSync(tool('luau'), ['-e', 'local t=0 for i=1,100 do t+=i end print(t)'], { encoding: 'utf8', timeout: 30000 });
  const artifact = obfuscate(source, {});
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'size-report-'));
  try {
    const file = path.join(directory, 'out.luau');
    fs.writeFileSync(file, artifact);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, reference.stdout);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
