const defaults = Object.freeze({ antiTamper: true, antiHook: false, renameVM: true, hideVM: true, hybrid: false, controlFlow: false, runtimeLease: false, runtimeStateChain: true, lazyRegions: true, sensitiveProfiles: false, robloxMode: false, compact: false, antiDumper: false, antiConstant: false, compress: false });
function normalizeOptions(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Options must be an object.');
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(defaults, key)) throw new Error('Unknown option: ' + key);
    if (typeof value !== 'boolean') throw new Error('Option must be boolean: ' + key);
  }
  return { ...defaults, ...options };
}
module.exports = { defaults, normalizeOptions };
