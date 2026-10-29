const fs = require('node:fs');
const path = require('node:path');
const { obfuscate } = require('./index');
try {
  const [input, output, ...extra] = process.argv.slice(2);
  if (!input || !output || extra.length) throw new Error('Usage: node cli.js input.luau output.luau');
  if (path.resolve(input) === path.resolve(output)) throw new Error('Input and output must be different files.');
  const result = obfuscate(fs.readFileSync(input, 'utf8'));
  fs.writeFileSync(output, result, { flag: 'wx' });
  console.log('Written ' + Buffer.byteLength(result) + ' bytes to ' + output);
} catch (error) { console.error(error.message); process.exitCode = 1; }
