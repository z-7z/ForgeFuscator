const { randomBytes } = require('node:crypto');
// Anti-constant pass: masks short string constants out of the compiled
// bytecode. Each literal (<= 64 ASCII bytes) is replaced by a runtime decode
// closure with a per-literal random XOR key, so constant dumpers only see
// masked byte soup and no plaintext strings.
const MAX_BYTES = 64;
const MAX_LITERALS = 4000;
function decodeShortBody(body) {
  const bytes = [];
  for (let i = 0; i < body.length; ) {
    const code = body.codePointAt(i);
    if (code > 0x7f) return null;
    const ch = body[i];
    if (ch === '\\') {
      const e = body[i + 1];
      if (e === undefined) return null;
      if (e === 'x') {
        const h = body.slice(i + 2, i + 4);
        if (!/^[0-9a-fA-F]{2}$/.test(h)) return null;
        const v = parseInt(h, 16);
        if (v > 0x7f) return null;
        bytes.push(v); i += 4; continue;
      }
      if (e === 'z') { i += 2; while (i < body.length && /\s/.test(body[i])) i++; continue; }
      if (e >= '0' && e <= '9') {
        let digits = '';
        let j = i + 1;
        while (j < body.length && digits.length < 3 && body[j] >= '0' && body[j] <= '9') { digits += body[j]; j++; }
        const v = parseInt(digits, 10);
        if (v > 0x7f) return null;
        bytes.push(v); i = j; continue;
      }
      const map = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '\\': 92, '"': 34, "'": 39 };
      if (e in map) { bytes.push(map[e]); i += 2; continue; }
      if (e === '\n') { bytes.push(10); i += 2; continue; }
      return null;
    }
    bytes.push(code);
    i += 1;
  }
  return bytes;
}
function maskLiteral(bytes) {
  const key = 1 + (randomBytes(1)[0] % 255);
  let masked = '"';
  for (const byte of bytes) masked += '\\' + String(byte ^ key).padStart(3, '0');
  masked += '"';
  return '(function(m,k)local o=table.create(#m)for i=1,#m do o[i]=string.char(bit32.bxor(k,string.byte(m,i)))end return table.concat(o)end)(' + masked + ',' + key + ')';
}
function longBracketLevel(src, pos) {
  if (src[pos] !== '[') return -1;
  let q = pos + 1;
  let level = 0;
  while (src[q] === '=') { level++; q++; }
  return src[q] === '[' ? level : -1;
}
function maskStringConstants(src) {
  let out = '';
  let i = 0;
  let maskedCount = 0;
  let lastWord = '';
  let requireDepth = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '-' && src[i + 1] === '-') {
      const lvl = longBracketLevel(src, i + 2);
      if (lvl >= 0) {
        const close = ']' + '='.repeat(lvl) + ']';
        const e = src.indexOf(close, i + 2 + lvl + 2);
        const stop = e < 0 ? n : e + close.length;
        out += src.slice(i, stop);
        i = stop;
        continue;
      }
      const e = src.indexOf('\n', i);
      const stop = e < 0 ? n : e + 1;
      out += src.slice(i, stop);
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c || src[j] === '\n') break;
        j++;
      }
      const raw = src.slice(i, Math.min(j + 1, n));
      const insideRequire = requireDepth > 0 || lastWord === 'require';
      const bytes = (src[j] === c) ? decodeShortBody(raw.slice(1, -1)) : null;
      if (!insideRequire && bytes !== null && bytes.length > 0 && bytes.length <= MAX_BYTES) {
        out += maskLiteral(bytes);
        maskedCount++;
        if (maskedCount > MAX_LITERALS) return src;
      } else out += raw;
      lastWord = '';
      i = j + 1;
      continue;
    }
    if (c === '[') {
      const lvl = longBracketLevel(src, i);
      if (lvl >= 0) {
        const close = ']' + '='.repeat(lvl) + ']';
        const e = src.indexOf(close, i + lvl + 2);
        const stop = e < 0 ? n : e + close.length;
        const raw = src.slice(i, stop);
        const content = raw.slice(lvl + 2, raw.length - close.length);
        const insideRequire = requireDepth > 0 || lastWord === 'require';
        let ascii = content.length > 0 && content.length <= MAX_BYTES;
        for (const ch of content) { if (ch.codePointAt(0) > 0x7f) { ascii = false; break; } }
        if (!insideRequire && ascii && e >= 0) {
          const bytes = Array.from(content, ch => ch.codePointAt(0));
          out += maskLiteral(bytes);
          maskedCount++;
          if (maskedCount > MAX_LITERALS) return src;
        } else out += raw;
        lastWord = '';
        i = stop;
        continue;
      }
    }
    if (c === '`') {
      let j = i + 1;
      let depth = 0;
      while (j < n) {
        const ch = src[j];
        if (ch === '\\') { j += 2; continue; }
        if (depth === 0 && ch === '`') break;
        if (ch === '{') depth++;
        else if (ch === '}') depth = Math.max(0, depth - 1);
        else if ((ch === '"' || ch === "'" || ch === '`') && depth > 0) {
          const q2 = ch;
          j++;
          while (j < n) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === q2) break; j++; }
        }
        j++;
      }
      out += src.slice(i, Math.min(j + 1, n));
      lastWord = '';
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const word = src.slice(i, j);
      if (word === 'require' && src[j] === '(') requireDepth++;
      lastWord = word;
      out += word;
      i = j;
      continue;
    }
    if (c === '(' && lastWord === 'require') { requireDepth = 1; out += c; i++; lastWord = ''; continue; }
    if (requireDepth > 0) {
      if (c === '(') requireDepth++;
      else if (c === ')') requireDepth--;
      if (requireDepth === 0) lastWord = '';
    }
    if (!/\s/.test(c)) lastWord = '';
    out += c;
    i++;
  }
  return out;
}
module.exports = { maskStringConstants };
