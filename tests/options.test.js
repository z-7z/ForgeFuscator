const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { tool } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'option-test-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
test('Anti Hook accepts native standard library functions', () => {
  const result = run(obfuscate('print("native")', { antiHook: true }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'native\n');
});
test('Anti Hook rejects a Lua replacement before user code', () => {
  const code = obfuscate('print("executed")', { antiHook: true });
  const result = run('local env=getfenv();local replacement=table.clone(string);local original=string.byte;replacement.byte=function(...) return original(...) end;env.string=replacement;' + code);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Runtime hook detected/);
  assert.equal(result.stdout, '');
});
test('Anti Tamper enables additional checksum', () => {
  assert.equal(normalizeOptions({ antiTamper: true }).antiTamper, true);
  const result = run(obfuscate('print(73)', { antiTamper: true }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '73\n');
});
test('optional checks and VM field randomization can be disabled', () => {
  const result = run(obfuscate('print(91)', { antiTamper: false, antiHook: false, renameVM: false }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '91\n');
});
test('unknown options are rejected', () => assert.throws(() => normalizeOptions({ imaginary: true }), /Unknown option/));
test('nonboolean options are rejected', () => assert.throws(() => normalizeOptions({ antiHook: 'false' }), /boolean/));
