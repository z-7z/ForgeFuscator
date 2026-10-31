const DEFAULT_POLICY = Object.freeze({});

function parsePolicy() {
  const raw = process.env.EXECUTOR_MIN_VERSIONS_JSON;
  if (!raw) return DEFAULT_POLICY;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('policy must be an object');
    return Object.freeze(Object.fromEntries(Object.entries(value).filter(([name, version]) =>
      /^[A-Za-z][A-Za-z0-9 _.-]{0,63}$/.test(name) && /^\d+(?:\.\d+){0,3}$/.test(String(version))
    ).map(([name, version]) => [name, String(version)])));
  } catch {
    throw new Error('EXECUTOR_MIN_VERSIONS_JSON is invalid.');
  }
}

function parts(version) {
  const match = typeof version === 'string' && /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:\.(\d+))?$/.exec(version.trim());
  return match ? match.slice(1).map(x => Number(x || 0)) : null;
}

function atLeast(actual, minimum) {
  const a = parts(actual), b = parts(minimum);
  if (!a || !b) return false;
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

function checkExecutor(name, version) {
  const enforce = process.env.EXECUTOR_POLICY_ENFORCE === '1';
  const policy = parsePolicy();
  if (!enforce && !name && !version) return { ok: true, enforced: false };
  if (typeof name !== 'string' || typeof version !== 'string') return { ok: false, code: 'client_update_required', reason: 'missing_client_metadata' };
  const minimum = policy[name];
  if (!minimum) return { ok: false, code: 'client_update_required', reason: 'unsupported_client' };
  if (!atLeast(version, minimum)) return { ok: false, code: 'client_update_required', reason: 'outdated_client', minimum };
  return { ok: true, enforced: true, executor: name, version, minimum };
}

function policyVersion() {
  return process.env.RUNTIME_POLICY_VERSION || '1';
}

module.exports = { checkExecutor, policyVersion, parsePolicy, atLeast };
