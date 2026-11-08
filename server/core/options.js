const defaults = Object.freeze({ antiTamper: true, antiHook: false, renameVM: true, hideVM: true, hybrid: false, controlFlow: false, controlFlowPartial: false, runtimeLease: false, runtimeStateChain: true, lazyRegions: true, sensitiveProfiles: false, robloxMode: false, compact: false, antiDumper: false, antiConstant: false, stringSplit: false, compress: false, decoys: false, bogusFlow: false });
// Ready-made option bundles. Every value must be a known boolean option;
// presets never change defaults and are applied only when explicitly selected.
const PRESETS = Object.freeze({
  balanced: Object.freeze({ controlFlow: true, antiDumper: true, antiConstant: true, compact: true, compress: true }),
  max: Object.freeze({ controlFlow: true, controlFlowPartial: true, antiHook: true, antiDumper: true, antiConstant: true, stringSplit: true, sensitiveProfiles: true, decoys: true, bogusFlow: true, compact: true, compress: true }),
  roblox: Object.freeze({ robloxMode: true, antiDumper: true, antiConstant: true, decoys: true, compact: true, compress: true })
});
function normalizeOptions(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Options must be an object.');
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(defaults, key)) throw new Error('Unknown option: ' + key);
    if (typeof value !== 'boolean') throw new Error('Option must be boolean: ' + key);
  }
  return { ...defaults, ...options };
}
module.exports = { defaults, normalizeOptions, PRESETS };
