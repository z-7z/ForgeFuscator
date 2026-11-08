const fs = require('node:fs');
const path = require('node:path');
const { obfuscate } = require('./index');
const FLAGS = new Set(['--roblox', '--compact', '--compress', '--control-flow', '--anti-hook', '--anti-dumper', '--anti-constant', '--decoys', '--bogus-flow', '--string-split', '--control-flow-partial', '--preset', '--protection', '--seed', '--watch', '--random-vm', '--double-encrypt', '--visible-vm', '--no-anti-tamper', '--no-state-chain', '--no-lazy-regions', '--silent-corrupt', '--watermark']);
try {
  const args = process.argv.slice(2);
  let presetName = null;
  const presetIndex = args.indexOf('--preset');
  if (presetIndex !== -1) {
    presetName = args[presetIndex + 1];
    if (!presetName || presetName.startsWith('--')) throw new Error('--preset expects a name: balanced, max, roblox');
    args.splice(presetIndex, 2);
  }
  let protectionName = null;
  const protectionIndex = args.indexOf('--protection');
  if (protectionIndex !== -1) {
    protectionName = args[protectionIndex + 1];
    if (!protectionName || protectionName.startsWith('--')) throw new Error('--protection expects a level: fast, balanced, max, roblox');
    args.splice(protectionIndex, 2);
  }
  let seedValue = null;
  const seedIndex = args.indexOf('--seed');
  if (seedIndex !== -1) {
    seedValue = args[seedIndex + 1];
    if (!seedValue || seedValue.startsWith('--')) throw new Error('--seed expects a value: up to 64 characters');
    args.splice(seedIndex, 2);
  }
  let watermarkValue = null;
  const watermarkIndex = args.indexOf('--watermark');
  if (watermarkIndex !== -1) {
    watermarkValue = args[watermarkIndex + 1];
    if (!watermarkValue || watermarkValue.startsWith('--')) throw new Error('--watermark expects an id: up to 64 characters');
    args.splice(watermarkIndex, 2);
  }
  const flags = args.filter(a => a.startsWith('--'));
  const positional = args.filter(a => !a.startsWith('--'));
  const unknown = flags.filter(f => !FLAGS.has(f));
  if (unknown.length) throw new Error('Unknown option: ' + unknown.join(', '));
  const [input, output, ...extra] = positional;
  if (!input || !output || extra.length) throw new Error('Usage: node cli.js input.luau output.luau [flags]'
    + '  Presets: --preset balanced|max|roblox'
 + '  Protection: --protection fast|balanced|max|roblox (recommended)'
    + '  Size: --compact --compress --decoys'
    + '  Host: --roblox'
    + '  Hardening: --control-flow --control-flow-partial --anti-hook --anti-dumper --anti-constant --bogus-flow --string-split --random-vm --double-encrypt --silent-corrupt'
 + '  Trace: --watermark <id>'
    + '  VM: --visible-vm'
    + '  Disable: --no-anti-tamper --no-state-chain --no-lazy-regions'
    + '  Repro: --seed <value> --watch');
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
  if (flags.includes('--random-vm')) options.randomVM = true;
  if (flags.includes('--double-encrypt')) options.doubleEncryption = true;
  if (flags.includes('--silent-corrupt')) options.silentCorrupt = true;
  if (watermarkValue !== null) options.watermark = watermarkValue;
  if (seedValue !== null) options.seed = seedValue;
  if (flags.includes('--visible-vm')) options.hideVM = false;
  if (flags.includes('--no-anti-tamper')) options.antiTamper = false;
  if (flags.includes('--no-state-chain')) options.runtimeStateChain = false;
  if (flags.includes('--no-lazy-regions')) options.lazyRegions = false;
  if (presetName !== null) {
    const { PRESETS } = require('./server/core/options');
    if (!Object.hasOwn(PRESETS, presetName)) throw new Error('Unknown preset: ' + presetName + ' (use: balanced, max, roblox)');
    Object.assign(options, PRESETS[presetName]);
  }
  if (protectionName !== null) options.protection = protectionName;
  const buildOnce = (initial) => {
    const result = obfuscate(fs.readFileSync(input, 'utf8'), options);
    fs.writeFileSync(output, result, initial ? { flag: 'wx' } : {});
    console.log('Written ' + Buffer.byteLength(result) + ' bytes to ' + output);
  };
  if (flags.includes('--watch')) {
    console.log('Watching ' + input + ' for changes (Ctrl+C to stop)...');
    buildOnce(true);
    let rebuilding = false;
    fs.watchFile(input, { interval: 250 }, () => {
      if (rebuilding) return;
      rebuilding = true;
      try { buildOnce(false); } catch (error) { console.error(error.message); }
      rebuilding = false;
    });
  } else {
    buildOnce(true);
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
