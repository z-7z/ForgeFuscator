const source = document.getElementById('source');
const highlight = document.querySelector('#highlight code');
const lines = document.getElementById('lines');
const output = document.getElementById('output');
const run = document.getElementById('obfuscate');
const copy = document.getElementById('copy');
const download = document.getElementById('download');
const initial = 'type Player = { name: string, score: number }\n\nlocal function greet(player: Player): string\n    return `Hello, {player.name}!`\nend\n\nlocal players: {Player} = {\n    { name = "Odai", score = 100 },\n    { name = "Luau", score = 250 },\n}\n\nfor _, player in players do\n    if player.score < 150 then\n        continue\n    end\n\n    print(greet(player), player.score)\nend';
let revision = 0;
let pending = false;
function escapeHtml(value) { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character])); }
function syntax(value) {
  const pattern = /--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\b(?:0[xX][\da-fA-F_]+(?:\.[\da-fA-F_]*)?(?:[pP][+-]?[\d_]+)?|0[bB][01_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?[\d_]+)?)\b|\b[A-Za-z_][A-Za-z0-9_]*\b|(?:\.\.=|\/\/=|\+=|-=|\*=|\/=|%=|\^=|==|~=|<=|>=|->|::|[+*/%=<>:#^-])/g;
  const keywords = new Set('and break continue do else elseif end export false for function if in local nil not or repeat return then true type until while'.split(' '));
  const types = new Set('any boolean buffer never number string thread unknown vector void Player'.split(' '));
  const builtins = new Set('assert bit32 coroutine debug error game getfenv ipairs math next pairs pcall print require select setmetatable string table task tonumber tostring typeof vector warn workspace'.split(' '));
  let result = ''; let position = 0;
  for (const match of value.matchAll(pattern)) {
    result += escapeHtml(value.slice(position, match.index));
    const token = match[0];
    let kind = '';
    if (token.startsWith('--')) kind = 'comment';
    else if (/^["'`\[]/.test(token)) kind = 'string';
    else if (/^\d/.test(token)) kind = 'number';
    else if (keywords.has(token)) kind = 'keyword';
    else if (types.has(token)) kind = 'type';
    else if (builtins.has(token) || /^\s*\(/.test(value.slice(match.index + token.length))) kind = 'builtin';
    else if (/^[^A-Za-z_]/.test(token)) kind = 'operator';
    result += kind ? `<span class="token-${kind}">${escapeHtml(token)}</span>` : escapeHtml(token);
    position = match.index + token.length;
  }
  return result + escapeHtml(value.slice(position)) + '\n';
}
function status(text, state = '') {
  const element = document.getElementById('status');
  element.className = 'status ' + state;
  element.querySelector('span').textContent = text;
}
function clearOutput() { output.value = ''; copy.disabled = true; download.disabled = true; document.getElementById('output-size').textContent = ''; }
function render() {
  const count = source.value.split('\n').length;
  highlight.innerHTML = syntax(source.value);
  lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  document.getElementById('source-stats').textContent = `${count} lines · ${new TextEncoder().encode(source.value).length} B`;
  sync();
}
function changed() { revision++; clearOutput(); if (!pending) status('Ready'); render(); }
function sync() { const pre = highlight.parentElement; pre.scrollTop = source.scrollTop; pre.scrollLeft = source.scrollLeft; lines.scrollTop = source.scrollTop; }
async function readApiResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  const body = await response.text();
  if (!contentType.includes('application/json')) {
    if (response.status === 404 || response.status === 405) throw new Error('API unavailable. Run npm start and open http://127.0.0.1:3000.');
    throw new Error(`Server returned ${response.status || 'an invalid response'}.`);
  }
  let result;
  try { result = JSON.parse(body); } catch { throw new Error('The server returned invalid JSON. Restart npm start and try again.'); }
  if (!response.ok) throw new Error(result.error || 'Obfuscation failed.');
  return result;
}
source.value = initial;
source.addEventListener('input', changed);
source.addEventListener('scroll', sync);
source.addEventListener('keydown', event => {
  if (event.key === 'Tab') { event.preventDefault(); source.setRangeText('    ', source.selectionStart, source.selectionEnd, 'end'); changed(); }
});
for (const id of ['antiTamper', 'antiHook', 'renameVM', 'hideVM', 'hybrid', 'controlFlow']) document.getElementById(id).addEventListener('change', changed);
document.getElementById('reset').addEventListener('click', () => { if (source.value !== initial && !confirm('Replace the current source with the example?')) return; source.value = initial; changed(); });
document.getElementById('file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try { if (file.size > 1024 * 1024) throw new Error('File exceeds 1 MiB.'); source.value = await file.text(); changed(); status('Imported ' + file.name); } catch (error) { status(error.message, 'error'); }
  event.target.value = '';
});
run.addEventListener('click', async () => {
  if (!source.value.trim()) { status('Enter Luau source first.', 'error'); source.focus(); return; }
  const current = revision;
  pending = true; run.disabled = true; clearOutput(); status('Obfuscating…', 'busy');
  try {
    const options = Object.fromEntries(['antiTamper', 'antiHook', 'renameVM', 'hideVM', 'hybrid', 'controlFlow'].map(id => [id, document.getElementById(id).checked]));
    const response = await fetch('/api/obfuscate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: source.value, options }), signal: AbortSignal.timeout(190000) });
    const result = await readApiResponse(response);
    if (current !== revision) { status('Source changed. Obfuscate again.'); return; }
    output.value = result.code; copy.disabled = false; download.disabled = false;
    const size = new TextEncoder().encode(result.code).length;
    document.getElementById('output-size').textContent = `${(size / 1024).toFixed(1)} KB · 1 LINE`;
    status('Protected · ' + size.toLocaleString() + ' bytes');
  } catch (error) { status(error.message === 'Failed to fetch' ? 'Connection lost. Start the local server.' : error.message, 'error'); }
  finally { pending = false; run.disabled = false; }
});
copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(output.value); status('Output copied'); } catch { output.focus(); output.select(); status('Clipboard unavailable. Output selected.', 'error'); } });
download.addEventListener('click', () => { const url = URL.createObjectURL(new Blob([output.value], { type: 'text/plain;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'protected.luau'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); status('Output downloaded'); });
render();
