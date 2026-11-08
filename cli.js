const fs = require('node:fs');
const path = require('node:path');
const { obfuscate } = require('./index');
const FLAGS = new Set(['--roblox', '--compact', '--compress', '--control-flow', '--anti-hook', '--anti-dumper', '--anti-constant', '--decoys', '--bogus-flow', '--string-split', '--control-flow-partial', '--preset', '--visible-vm', '--no-anti-tamper', '--no-state-chain', '--no-lazy-regions']);
try {
  const args = process.argv.slice(2);
  let presetName = null;
  const presetIndex = args.indexOf('--preset');
  if (presetIndex !== -1) {
    presetName = args[presetIndex + 1];
    if (!presetName || presetName.startsWith('--')) throw new Error('--preset expects a name: balanced, max, roblox');
    args.splice(presetIndex, 2);
  }
  const flags = args.filter(a => a.startsWith('--'));
  const positional = args.filter(a => !a.startsWith('--'));
  const unknown = flags.filter(f => !FLAGS.has(f));
  if (unknown.length) throw new Error('Unknown option: ' + unknown.join(', '));
  const [input, output, ...extra] = positional;
  if (!input || !output || extra.length) throw new Error('Usage: node cli.js input.luau output.luau [flags]'
    + '  Presets: --preset balanced|max|roblox'
    + '  Size: --compact --compress --decoys'
    + '  Host: --roblox'
    + '  Hardening: --control-flow --control-flow-partial --anti-hook --anti-dumper --anti-constant --bogus-flow --string-split'
    + '  VM: --visible-vm'
    + '  Disable: --no-anti-tamper --no-state-chain --no-lazy-regions');
  if (path.resolve(input) === path.resolve(output)) throw new Error('Input and output must be different files.');
  const options = {};
  if (flags.includes('--roblox')) options.robloxMode = true;
  if (flags.includes('--compact')) options.compact = true;
  if (flags.includes('--compress')) options.compress = true;
  if (flags.includes('--control-flow')) options.controlFlow = true;
  if (flags.includes('--anti-hook')) options.antiHook = true;
  if (flags.includes('--anti-dumper')) options.antiDumper = true;
  if (flags.includes('--anti-constant')) options.antiConstant = true;
  if (flags.includes('--decoys')) options.decoys = true;
  if (flags.includes('--bogus-flow')) options.bogusFlow = true;
  if (flags.includes('--control-flow-partial')) options.controlFlowPartial = true;
  if (flags.includes('--string-split')) options.stringSplit = true;
  if (flags.includes('--visible-vm')) options.hideVM = false;
  if (flags.includes('--no-anti-tamper')) options.antiTamper = false;
  if (flags.includes('--no-state-chain')) options.runtimeStateChain = false;
  if (flags.includes('--no-lazy-regions')) options.lazyRegions = false;
  if (presetName !== null) {
    const { PRESETS } = require('./server/core/options');
    if (!Object.hasOwn(PRESETS, presetName)) throw new Error('Unknown preset: ' + presetName + ' (use: balanced, max, roblox)');
    Object.assign(options, PRESETS[presetName]);
  }
  const result = obfuscate(fs.readFileSync(input, 'utf8'), options);
  fs.writeFileSync(output, result, { flag: 'wx' });
  console.log('Written ' + Buffer.byteLength(result) + ' bytes to ' + output);
} catch (error) { console.error(error.message); process.exitCode = 1; }
