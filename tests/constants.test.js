const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createConstants } = require('../server/core/constants');
const { tool } = require('../server/core/tools');

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'constants-test-'));
  try {
    const file = path.join(dir, 'test.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('hidden numbers evaluate to their targets', () => {
  const constants = createConstants();
  const targets = [0, 1, 31, 42, 255, 4096, 8388607, 2147483647, 1634760805, 3565567668, 4294967295];
  const asserts = targets.map((n) => `assert(${constants.hideNumber(n)}==${n})`);
  const result = runLuau(constants.vaultCode() + '\n' + asserts.join('\n'));
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('vault identity varies per output and decoys are valid expressions', () => {
  const a = createConstants();
  const b = createConstants();
  assert.notEqual(a.hideNumber(42), b.hideNumber(42));
  const result = runLuau(
    a.vaultCode() + '\nlocal _=' + a.decoyNumber() + '\nassert(' + a.hideNumber(7) + '==7)'
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
