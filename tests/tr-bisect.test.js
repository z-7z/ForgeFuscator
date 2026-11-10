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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-shapes-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// v3.13.22.3 (E97) regression: the trace-resistant randomVM pipeline had
// no end-to-end runtime coverage before the generic-for PR — the reader
// scratch-field clobber survived because nothing executed a TR build. Each
// shape below runs the FULL pipeline (emit -> obfuscate -> runtime engine)
// so any TR emission regression fails here with the exact case instead of
// one opaque error deep in another test.
test('traceResistant randomVM runtime shapes stay green', () => {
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
    ['p10', 'local i = 0 repeat i = i + 1 until i >= 3 print("ok", i)'],
  ];
  for (const [id, source] of cases) {
    assert.notEqual(compileVmProgram(source), null, id + ' must enter the VM');
    const code = obfuscate(source, { randomVM: true, traceResistant: true, seed: 'vm-tr-bisect' });
    const result = runLuau(code);
    assert.equal(result.status, 0, id + ' failed: ' + ((result.stderr || '') + ' | ' + (result.stdout || '')).replace(/\s+/g, ' ').slice(0, 400));
    assert.ok((result.stdout || '').includes('ok'), id + ' produced no output: ' + (result.stdout || ''));
  }
});
