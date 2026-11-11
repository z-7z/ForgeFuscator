const test = require('node:test');
const assert = require('node:assert/strict');
const { runAudit } = require('../tools/security-audit');

test('v3.13.27: attack-surface audit keeps a full score', () => {
  const combos = [
    ['default', {}],
    ['balanced-hard', { antiDumper: true, traceResistant: true, decoys: true }],
    ['max-like', { antiDumper: true, traceResistant: true, decoys: true, antiHook: true, integrityHmac: true, renameVM: true, compress: true }],
  ];
  const source = 'local s="audit-secret-payload" print(#s, 2+3)';
  for (const [name, options] of combos) {
    const report = runAudit(source, options);
    for (const c of report.checks) {
      if (c.pass === false) assert.fail(name + ' / ' + c.name + ': ' + c.detail);
    }
    assert.equal(report.score, 1, name + ' audit score');
    console.log('[audit] ' + name + ': ' + report.passed + ' checks passed');
  }
});
