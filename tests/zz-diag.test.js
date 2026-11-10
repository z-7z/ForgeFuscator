const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource, OPS } = require('../server/core/custom-vm');
const { tool } = require('../server/core/tools');

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-diag-'));
  try {
    const file = path.join(dir, 'a.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('diag: full report', () => {
  const L = [];
  L.push('OPS=' + OPS.join(','));
  try {
    const p = compileVmProgram('local t={1,2}');
    L.push('tbl-compile: ' + (p ? 'program ops=' + p.ops.map(o => o.op).join('+') : 'null'));
  } catch (e) { L.push('tbl-compile THREW: ' + String(e && e.stack || e).slice(0, 500)); }
  try {
    const p2 = compileVmProgram('local t={1,2} print(t[2])');
    L.push('tbl-index-compile: ' + (p2 === null ? 'null' : p2.ops.map(o => o.op).join('+')));
  } catch (e) { L.push('tbl-index THREW: ' + String(e && e.stack || e).slice(0, 300)); }
  L.push('len2049: ' + (compileVmProgram('x'.repeat(2049)) ? 'compiles' : 'null'));
  L.push('len32769: ' + (compileVmProgram('x'.repeat(32769)) ? 'compiles' : 'null'));

  const variants = [
    ['rvm', { randomVM: true }],
    ['rvm+tr', { randomVM: true, traceResistant: true }],
    ['rvm+cmp', { randomVM: true, compress: true }],
    ['rvm+tr+cmp', { randomVM: true, traceResistant: true, compress: true }],
    ['rvm+tr+cmp+ad', { randomVM: true, traceResistant: true, compress: true, antiDumper: true }],
    ['rvm+tr+dec', { randomVM: true, traceResistant: true, decoys: true }],
    ['rvm+cmp+dec', { randomVM: true, compress: true, decoys: true }],
    ['rvm+tr+cmp+dec+ad', { randomVM: true, traceResistant: true, compress: true, decoys: true, antiDumper: true }],
    ['rvm+ad', { randomVM: true, antiDumper: true }],
    ['max', { protection: 'max' }],
    ['roblox', { protection: 'roblox' }],
  ];
  for (const [name, opts] of variants) {
    let code, r;
    try { code = obfuscate('local a=6 local b=7 print(a*b)', opts); } catch (e) { L.push(name + ': BUILD-THREW ' + String(e).slice(0, 200)); continue; }
    try { r = runLuau(code); } catch (e) { L.push(name + ': RUN-THREW ' + String(e).slice(0, 200)); continue; }
    L.push(name + ': status=' + r.status + ' out=' + JSON.stringify((r.stdout || '') + (r.stderr || '')).slice(0, 160));
  }

  const guarded = obfuscate('print("ok")', { antiLogger: true });
  L.push('antiLogger: hasLoggerHit=' + guarded.includes('loggerHit') + ' len=' + guarded.length + ' head=' + JSON.stringify(guarded.slice(0, 220)));

  const a = obfuscate('print("ok")', { integrityHmac: true, seed: 'ihmac-seed' });
  const b = obfuscate('print("ok")', { integrityHmac: true, seed: 'ihmac-seed' });
  if (a === b) { L.push('ihmac-det: IDENTICAL'); } else {
    let i = 0; while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
    L.push('ihmac-det: DIFF at ' + i + '/' + a.length + ' vs ' + b.length);
    L.push('  A: ' + JSON.stringify(a.slice(Math.max(0, i - 60), i + 60)));
    L.push('  B: ' + JSON.stringify(b.slice(Math.max(0, i - 60), i + 60)));
  }
  const pat = /(\d+),(\d+),table\.concat\(/;
  L.push('ihmac-pattern-count: ' + (a.match(pat) || []).length);

  assert.ok(false, 'DIAG-REPORT\n' + L.join('\n'));
});
