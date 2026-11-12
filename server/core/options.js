const defaults = Object.freeze({ antiTamper: true, antiHook: false, renameVM: true, hideVM: true, hybrid: false, controlFlow: false, controlFlowPartial: false, runtimeLease: false, runtimeStateChain: true, lazyRegions: true, sensitiveProfiles: false, robloxMode: false, compact: false, antiDumper: false, antiConstant: false, stringSplit: false, compress: false, decoys: false, bogusFlow: false, seed: null, randomVM: false, doubleEncryption: false, tripleEncryption: false, quadrupleEncryption: false, antiEnvProbe: false, antiLogger: false, traceResistant: false, coroutineIsolate: false, integrityHmac: false, nativeExec: false, dumperGuard: false });
// Ready-made option bundles. Every value must be a known boolean option;
// presets never change defaults and are applied only when explicitly selected.
const PRESETS = Object.freeze({
  balanced: Object.freeze({ controlFlow: true, antiDumper: true, antiConstant: true, compact: true, compress: true }),
  max: Object.freeze({ controlFlow: true, controlFlowPartial: true, antiHook: true, antiDumper: true, antiConstant: true, stringSplit: true, sensitiveProfiles: true, decoys: true, bogusFlow: true, compact: true, compress: true, antiLogger: true, traceResistant: true, coroutineIsolate: true }),
  roblox: Object.freeze({ robloxMode: true, antiDumper: true, antiConstant: true, decoys: true, compact: true, compress: true })
});
// One option instead of fifteen. A protection level expands to the same known
// boolean options as the presets above; anything the user passes explicitly
// still overrides the level bundle. Levels toggle obfuscation layers only —
// encryption primitives are never involved.
const PROTECTION_LEVELS = Object.freeze({
  fast: Object.freeze({ compact: true, compress: true }),
  balanced: Object.freeze({ ...PRESETS.balanced, antiEnvProbe: true }),
  max: Object.freeze({ ...PRESETS.max, antiEnvProbe: true, randomVM: true, doubleEncryption: true, tripleEncryption: true, quadrupleEncryption: true, dumperGuard: true }),
  roblox: Object.freeze({ ...PRESETS.roblox, antiEnvProbe: true, dumperGuard: true })
});
function normalizeOptions(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Options must be an object.');
  let protection = null;
  for (const [key, value] of Object.entries(options)) {
    if (key === 'seed') {
      if (value !== null && typeof value !== 'string' && typeof value !== 'number') throw new Error('Option seed must be a string, number or null.');
      if (value !== null && (String(value).length === 0 || String(value).length > 64)) throw new Error('Option seed must be 1 to 64 characters.');
      continue;
    }
    if (key === 'protection') {
      if (value !== null && typeof value !== 'string') throw new Error('Option protection must be a string (fast, balanced, max, roblox) or null.');
      if (value !== null && !Object.hasOwn(PROTECTION_LEVELS, value)) throw new Error('Unknown protection level: ' + value + ' (use: fast, balanced, max, roblox).');
      protection = value;
      continue;
    }
    if (!Object.hasOwn(defaults, key)) throw new Error('Unknown option: ' + key);
    if (typeof value !== 'boolean') throw new Error('Option must be boolean: ' + key);
  }
  return { ...defaults, ...(protection ? PROTECTION_LEVELS[protection] : {}), ...options };
}
module.exports = { defaults, normalizeOptions, PRESETS, PROTECTION_LEVELS };
