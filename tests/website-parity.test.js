const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { defaults } = require('../server/core/options');
test('v3.13.37: every boolean option is exposed on the website', () => {
  const web = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
  for (const key of Object.keys(defaults)) {
    if (key === 'seed') continue;
    assert.ok(web.includes('"' + key + '"'), 'website is missing option: ' + key);
  }
});
