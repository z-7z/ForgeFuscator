const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { authorized } = require('./core/api-auth');
const { issueSession, consumeNonce, TTL_MS } = require('./core/session-auth');
const { checkExecutor, policyVersion } = require('./core/runtime-policy');
const { executeLuau } = require('./core/backend-execute');
if (!isMainThread) {
  try {
    const { obfuscate } = require('./core/obfuscator');
    const { signArtifact } = require('./core/signing');
    const code = obfuscate(workerData.source, workerData.options);
    const signature = signArtifact(code);
    parentPort.postMessage(signature ? { code, signature } : { code });
  } catch (error) { parentPort.postMessage({ error: error.message }); }
} else {
  const port = Number(process.env.PORT || 3000);
  const bindHost = process.env.HOST || '0.0.0.0';
  const files = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
  let busy = false;
  let executeBusy = false;
  function allowedOrigin(origin, host) {
    if (!origin) return true;
    try {
      const url = new URL(origin);
      if (process.env.PUBLIC_ORIGIN && origin === process.env.PUBLIC_ORIGIN) return true;
      return url.host === host && (url.protocol === 'http:' || url.protocol === 'https:');
    } catch { return false; }
  }
  function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); }
  async function readJson(req, maxBytes) {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBytes) throw Object.assign(new Error('Request too large.'), { statusCode: 413 });
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    const host = req.headers.host;
    if (req.url === '/health' && req.method === 'GET') return json(res, 200, { ok: true, service: 'luau-obfuscator', uptime: process.uptime() });
    if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
      const [name, type] = files[req.url];
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, '../web', name)));
    }
    if (req.url === '/api/session' && req.method === 'POST') {
      if (!allowedOrigin(req.headers.origin, host)) return json(res, 403, { error: 'Origin rejected.' });
      if (!authorized(req)) return json(res, 401, { error: 'Unauthorized.' });
      try {
        const executor = checkExecutor(req.headers['x-executor-name'], req.headers['x-executor-version']);
        if (!executor.ok) return json(res, 426, { error: 'Client update required.', code: executor.code });
        return json(res, 200, { ...issueSession({ executor: executor.executor || null, version: executor.version || null, policyVersion: policyVersion() }), expiresIn: TTL_MS, policyVersion: policyVersion() });
      }
      catch { return json(res, 503, { error: 'Session service unavailable.' }); }
    }
    if (req.url === '/api/policy' && req.method === 'GET') {
      if (!allowedOrigin(req.headers.origin, host)) return json(res, 403, { error: 'Origin rejected.' });
      if (!authorized(req)) return json(res, 401, { error: 'Unauthorized.' });
      try {
        const executor = checkExecutor(req.headers['x-executor-name'], req.headers['x-executor-version']);
        return json(res, executor.ok ? 200 : 426, { ok: executor.ok, code: executor.ok ? 'ok' : executor.code, policyVersion: policyVersion() });
      } catch { return json(res, 503, { error: 'Policy service unavailable.' }); }
    }
    if (req.url === '/api/execute' && req.method === 'POST') {
      if (!allowedOrigin(req.headers.origin, host)) return json(res, 403, { error: 'Origin rejected.' });
      if (!authorized(req)) return json(res, 401, { error: 'Unauthorized.' });
      if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'JSON required.' });
      if (executeBusy) return json(res, 429, { error: 'An execution is already running.' });
      try {
        const input = await readJson(req, 256 * 1024);
        if (!consumeNonce(req.headers['x-session-token'], input.nonce)) return json(res, 401, { error: 'Invalid or reused session nonce.' });
        executeBusy = true;
        const result = await executeLuau(input.source);
        return json(res, result.ok ? 200 : 422, result);
      } catch (error) {
        const requestId = require('node:crypto').randomUUID();
        console.error(`[${requestId}] execution failed`, error);
        return json(res, error.statusCode || 422, { error: process.env.NODE_ENV === 'production' ? `Execution failed. Reference: ${requestId}` : error.message });
      } finally { executeBusy = false; }
    }
    if (req.url !== '/api/obfuscate' || req.method !== 'POST') return json(res, 404, { error: 'Not found.' });
    if (!allowedOrigin(req.headers.origin, host)) return json(res, 403, { error: 'Origin rejected.' });
    if (!authorized(req)) return json(res, 401, { error: 'Unauthorized.' });
    if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'JSON required.' });
    if (busy) return json(res, 429, { error: 'An obfuscation is already running.' });
    try {
      const input = await readJson(req, 2 * 1024 * 1024);
      if (typeof input.source !== 'string' || !input.source.trim()) return json(res, 400, { error: 'Enter Luau source first.' });
      const options = require('./core/options').normalizeOptions(input.options);
      busy = true;
      const worker = new Worker(__filename, { workerData: { source: input.source, options } });
      const timer = setTimeout(() => { worker.terminate(); }, 180000);
      let replied = false;
      worker.once('message', result => { replied = true; json(res, result.error ? 422 : 200, result); });
      worker.once('error', () => { if (!replied) { replied = true; json(res, 500, { error: 'Obfuscation worker failed.' }); } });
      worker.once('exit', () => { clearTimeout(timer); busy = false; if (!replied) json(res, 504, { error: 'Obfuscation timed out.' }); });
    } catch (error) {
      const requestId = require('node:crypto').randomUUID();
      console.error(`[${requestId}] request failed`, error);
      json(res, error.statusCode || 400, { error: process.env.NODE_ENV === 'production' ? `Request failed. Reference: ${requestId}` : error.message });
    }
  });
  server.requestTimeout = 200000;
  server.listen(port, bindHost, () => console.log(`LuaU editor listening on ${bindHost}:${port}`));
}
