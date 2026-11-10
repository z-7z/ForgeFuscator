const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { compileVmProgram } = require('../server/core/custom-vm');
const { tool } = require('../server/core/tools');

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-bisect-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// TEMPORARY diagnostic (remove before merge): bisect which VM shapes break
// when a trace-resistant randomVM build is executed through the runtime
// engine. One CI run yields the whole table via the failure comment.
test('diag: TR+randomVM shape bisect', () => {
  const cases = [
    ['p0', 'print("ok")'],
    ['p1', 'local a = 2 print("ok", a * 21)'],
    ['p2', 'local t = { q = 7 } print("ok", t.q)'],
    ['p3', 'local s = 0 for i = 1, 3 do s = s + i end print("ok", s)'],
    ['p4', 'local i = 0 while i < 2 do i = i + 1 end print("ok", i)'],
    ['p5', 'local t = { q = 7 } local k = "q" print("ok", t[k])'],
    ['p6', 'local t = { 3, 4 } local n = 0 for i, v in ipairs(t) do n = n + v end print("ok", n)'],
    ['p7', 'local t = { q = 7 } for k, v in pairs(t) do print("ok", k, v) end'],
    ['p8', 'local function f(x) return x + 1 end print("ok", f(1))'],
    ['p9', 'local t = { q = 7 } print("ok", #t == 0)'],
  ];
  const out = [];
  for (const [id, src] of cases) {
    let status = '?';
    let msg = '';
    try {
      if (compileVmProgram(src) === null) { out.push(id + ':NOTVM'); continue; }
      const code = obfuscate(src, { randomVM: true, traceResistant: true, seed: 'vm-tr-bisect' });
      const r = runLuau(code);
      status = r.status;
      msg = ((r.stderr || '') + '|' + (r.stdout || '')).replace(/\s+/g, ' ').slice(0, 90);
    } catch (e) { status = 'X'; msg = String(e.message).replace(/\s+/g, ' ').slice(0, 90); }
    out.push(id + ':' + status + (status === 0 ? '' : '|' + msg));
  }
  assert.ok(out.every((s) => /:0$/.test(s) || s.endsWith(':NOTVM')), 'BISECT ' + out.join(' ; '));
});
