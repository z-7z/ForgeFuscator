const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
const Q = String.fromCharCode(34);
function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stealth-strings-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
test('v3.13.37: no guard or error message ships as plaintext in artifacts', () => {
  const fingerprints = ['Integrity check failed', 'Runtime hook detected', 'Runtime reference changed', 'Runtime check failed', 'Environment logger detected', '[session] token:', 'Integrity manifest mismatch'];
  const builds = [
    obfuscate('print(' + Q + 's1' + Q + ')', { antiHook: true, antiEnvProbe: true, antiLogger: true, seed: 'st-1' }),
    obfuscate('print(' + Q + 's2' + Q + ')', { protection: 'max', seed: 'st-2' }),
  ];
  for (const code of builds) {
    for (const fp of fingerprints) {
      assert.ok(!code.includes(fp), 'artifact leaks message fingerprint: ' + fp);
    }
  }
});
test('v3.13.37: masked detection messages still fire at runtime', () => {
  const prefix = 'local env=getfenv();local s=table.clone(string);local original=s.byte;s.byte=function(...) return original(...) end;setfenv(1,setmetatable({string=s},{__index=env}));';
  const r = run(prefix + obfuscate('print(' + Q + 'executed' + Q + ')', { antiHook: true }));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Runtime hook detected/);
});
