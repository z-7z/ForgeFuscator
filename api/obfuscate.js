const { randomUUID } = require('node:crypto');
const { obfuscate, signArtifact, createManifest } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { authorized } = require('../server/core/api-auth');
const { allow } = require('../server/core/rate-limit');

const MAX_BYTES = 2 * 1024 * 1024;

function send(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8').send(body);
}

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host || '';
  try {
    const url = new URL(origin);
    const configured = process.env.PUBLIC_ORIGIN;
    if (configured && origin === configured) return true;
    return url.protocol === 'https:' && url.host === host;
  } catch {
    return false;
  }
}

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.headers.origin && originAllowed(req)) res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return send(res, 405, { error: 'POST required.' });
  if (!originAllowed(req)) return send(res, 403, { error: 'Origin rejected.' });
  if (!authorized(req)) return send(res, 401, { error: 'Unauthorized.' });
  if (!allow(req)) return send(res, 429, { error: 'Rate limit exceeded.' });

  try {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    if (Buffer.byteLength(raw, 'utf8') > MAX_BYTES) return send(res, 413, { error: 'Web request exceeds 2 MiB.' });
    const input = typeof req.body === 'object' && req.body !== null ? req.body : JSON.parse(raw);
    if (typeof input.source !== 'string' || !input.source.trim()) return send(res, 400, { error: 'Enter Luau source first.' });
    const options = normalizeOptions(input.options);
    const code = obfuscate(input.source, options);
    const signature = signArtifact(code);
    const manifest = createManifest(code, options);
    return send(res, 200, signature || manifest ? { code, ...(signature ? { signature } : {}), ...(manifest ? { manifest } : {}) } : { code });
  } catch (error) {
    const requestId = randomUUID();
    console.error(`[${requestId}] obfuscation failed`, error);
    return send(res, 422, { error: process.env.NODE_ENV === 'production' ? `Obfuscation failed. Reference: ${requestId}` : (error.message || 'Obfuscation failed.') });
  }
};
