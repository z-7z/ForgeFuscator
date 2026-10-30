'use strict';

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const KW = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
  'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return',
  'then', 'true', 'until', 'while',
]);

const STMT_START = new Set(['local', 'return', 'if', 'while', 'for', 'repeat', 'break', 'goto']);

function scanInterp(src, i) {
  const n = src.length;
  let j = i + 1;
  while (j < n) {
    const c = src[j];
    if (c === '\\') { j += 2; continue; }
    if (c === '"' || c === "'") { j++; while (j < n && src[j] !== c) { if (src[j] === '\\') j++; j++; } j++; continue; }
    if (c === '{') {
      let d = 0;
      let k = j;
      while (k < n) {
        const c2 = src[k];
        if (c2 === '\\') { k += 2; continue; }
        if (c2 === '"' || c2 === "'") { k++; while (k < n && src[k] !== c2) { if (src[k] === '\\') k++; k++; } k++; continue; }
        if (c2 === '`') { k = scanInterp(src, k); continue; }
        if (c2 === '{') d++;
        else if (c2 === '}') { d--; if (d === 0) { k++; break; } }
        k++;
      }
      j = k;
      continue;
    }
    if (c === '`') return j + 1;
    j++;
  }
  return n;
}

function splitStatements(src) {
  const stmts = [];
  let cur = '';
  let block = 0, paren = 0, expectingDo = false, lastWord = '';
  let tBreak = false, tGoto = false, tContinue = false;
  const n = src.length;
  let i = 0;
  const push = () => {
    const t = cur.replace(/\s+/g, ' ').trim();
    if (t) stmts.push(t);
    cur = '';
  };
  const isExprPos = () =>
    lastWord === 'return' || lastWord === '=' || lastWord === ',' ||
    lastWord === '(' || lastWord === 'or' || lastWord === 'and' || lastWord === 'not';
  while (i < n) {
    const c = src[i];
    if (c === '-' && src[i + 1] === '-') {
      const lm = /^--\[(=*)\[/.exec(src.slice(i));
      if (lm) {
        const close = ']' + lm[1] + ']';
        const e = src.indexOf(close, i + lm[0].length);
        i = e < 0 ? n : e + close.length;
      } else {
        const e = src.indexOf('\n', i);
        i = e < 0 ? n : e;
      }
      continue;
    }
    if (c === '`') {
      const e = scanInterp(src, i);
      cur += src.slice(i, e);
      i = e;
      lastWord = '';
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      cur += src.slice(i, j + 1);
      i = j + 1;
      lastWord = '';
      continue;
    }
    if (c === '[') {
      const lm = /^\[(=*)\[/.exec(src.slice(i));
      if (lm) {
        const close = ']' + lm[1] + ']';
        const e = src.indexOf(close, i + lm[0].length);
        cur += src.slice(i, e < 0 ? n : e + close.length);
        i = e < 0 ? n : e + close.length;
        lastWord = '';
        continue;
      }
      paren++; cur += c; i++; lastWord = '('; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const w = src.slice(i, j);
      if (KW.has(w)) {
        const midStatement =
          cur.trim() !== '' && block === 0 && paren === 0 &&
          lastWord !== 'local' && lastWord !== 'return' && lastWord !== 'or' &&
          lastWord !== 'and' && lastWord !== 'not' && lastWord !== ',' &&
          lastWord !== '=' && lastWord !== '(';
        if (STMT_START.has(w) && midStatement) push();
        if (w === 'for' || w === 'while') { block++; expectingDo = true; }
        else if (w === 'do') { if (expectingDo) expectingDo = false; else block++; }
        else if (w === 'function' || w === 'repeat') block++;
        else if (w === 'if') { if (!isExprPos()) block++; }
        else if (w === 'end' || w === 'until') block--;
        else if (w === 'break' && block === 0) tBreak = true;
        else if (w === 'goto' && block === 0) tGoto = true;
        else if (w === 'continue' && block === 0 && paren === 0) tContinue = true;
      }
      cur += w + ' ';
      lastWord = w;
      i = j;
      continue;
    }
    if (c === '(' || c === '{') { paren++; cur += c; i++; lastWord = '('; continue; }
    if (c === ')' || c === '}' || c === ']') { paren--; cur += c; i++; lastWord = c; continue; }
    if (c === ',' || c === '=') { cur += c; i++; lastWord = c; continue; }
    if ((c === ';' || c === '\n' || c === '\r') && block === 0 && paren === 0) {
      push(); i++; lastWord = ''; continue;
    }
    cur += c;
    i++;
  }
  push();
  if (block !== 0) throw new Error('controlflow: unbalanced block structure in body');
  if (paren !== 0) throw new Error('controlflow: unbalanced parentheses in body');
  return { stmts, tBreak, tGoto, tContinue };
}

function skipType(rest) {
  let d = 0;
  let idx = 0;
  while (idx < rest.length) {
    const c = rest[idx];
    if (c === '(' || c === '[' || c === '{' || c === '<') d++;
    else if (c === ')' || c === ']' || c === '}' || c === '>') d--;
    else if (d === 0 && (c === ',' || c === '=')) break;
    idx++;
  }
  return rest.slice(idx);
}

function skipAttribute(rest) {
  let d = 0;
  let idx = 0;
  while (idx < rest.length) {
    const c = rest[idx];
    if (c === '<') d++;
    else if (c === '>') { d--; if (d === 0) { idx++; break; } }
    idx++;
  }
  const attr = rest.slice(1, idx - 1).trim();
  if (attr === 'close') throw new Error('controlflow: <close> attribute cannot be hoisted');
  return rest.slice(idx);
}

function hoistLocal(stmt) {
  let m = /^local\s+function\s+([A-Za-z_]\w*)\s*(.*)$/s.exec(stmt);
  if (m) return { names: [m[1]], code: m[1] + ' = function ' + m[2] };
  m = /^local\s+([\s\S]*)$/.exec(stmt);
  if (!m) return { names: [], code: stmt };
  let rest = m[1];
  const names = [];
  for (;;) {
    const idm = /^\s*([A-Za-z_]\w*)/.exec(rest);
    if (!idm) break;
    names.push(idm[1]);
    rest = rest.slice(idm[0].length);
    const tm = /^\s*:/.exec(rest);
    if (tm) rest = skipType(rest.slice(tm[0].length));
    if (/^\s*</.test(rest)) rest = skipAttribute(rest.replace(/^\s+/, ''));
    const cm = /^\s*,/.exec(rest);
    if (cm) { rest = rest.slice(cm[0].length); continue; }
    break;
  }
  rest = rest.replace(/^\s+/, '');
  if (rest.startsWith('=')) return { names, code: names.join(', ') + ' ' + rest };
  if (rest === '') return { names, code: null };
  throw new Error('controlflow: unparsable local statement: ' + stmt.slice(0, 60));
}

const SV_NAMES = ['_z', '_q', '_v', '_k', '_s', '_w', '_r', '_j'];

function flatten(bodySrc, opts) {
  if (opts === undefined) opts = {};
  const rng = makeRng(opts.seed !== undefined ? opts.seed : 1);
  const junkCount = opts.junk !== undefined ? opts.junk : 4;
  const pretty = opts.pretty !== false;
  const ind = pretty ? '\n  ' : ' ';
  const ind2 = pretty ? '\n    ' : ' ';
  const sep = pretty ? '\n    ' : '; ';

  const { stmts, tBreak, tGoto, tContinue } = splitStatements(bodySrc);
  if (tBreak) throw new Error('controlflow: top-level break conflicts with the dispatcher loop');
  if (tContinue) throw new Error('controlflow: top-level continue conflicts with the dispatcher loop');
  if (tGoto) throw new Error('controlflow: top-level goto is not supported');

  const hoisted = [];
  const seen = new Set();
  const real = [];
  for (const s of stmts) {
    if (/^local(\s|$)/.test(s)) {
      const h = hoistLocal(s);
      for (const nm of h.names) {
        if (seen.has(nm)) throw new Error('controlflow: duplicate top-level local: ' + nm);
        seen.add(nm);
        hoisted.push(nm);
      }
      if (h.code !== null) real.push(h.code);
    } else {
      real.push(s);
    }
  }
  const k = real.length;
  if (k === 0) throw new Error('controlflow: empty body');

  const used = new Set();
  const newState = () => {
    let v;
    do { v = 1 + Math.floor(rng() * 0xffffff); } while (used.has(v));
    used.add(v);
    return v;
  };
  const states = real.map(newState);
  const EXIT = newState();
  const junk = [];
  for (let j = 0; j < junkCount; j++) junk.push({ s: newState(), to: newState() });

  const SV = opts.stateVar || SV_NAMES[Math.floor(rng() * SV_NAMES.length)];
  const hx = (v) => '0x' + v.toString(16).padStart(6, '0');

  const cases = [];
  for (let idx = 0; idx < k; idx++) {
    const next = idx + 1 < k ? states[idx + 1] : EXIT;
    cases.push(SV + ' == ' + hx(states[idx]) + ' then' + ind2 + real[idx] + sep + SV + ' = ' + hx(next));
  }
  for (const j of junk) {
    cases.push(SV + ' == ' + hx(j.s) + ' then' + ind2 +
      'local _ = ' + hx(1 + Math.floor(rng() * 0xffffff)) + sep + SV + ' = ' + hx(j.to));
  }
  for (let p = cases.length - 1; p > 0; p--) {
    const q = Math.floor(rng() * (p + 1));
    const t = cases[p]; cases[p] = cases[q]; cases[q] = t;
  }

  const parts = [];
  if (hoisted.length) parts.push('local ' + hoisted.join(', '));
  parts.push('local ' + SV + ' = ' + hx(states[0]));
  parts.push('while true do' + ind + 'if ' + cases.join(' elseif ') +
    ' else' + ind2 + 'break' + ind + 'end' + ind + 'end');

  const code = parts.join(pretty ? '\n' : ' ');
  return {
    code,
    stats: {
      statements: k,
      hoisted: hoisted.length,
      states: k + 1 + junk.length,
      junk: junk.length,
      sizeIn: bodySrc.length,
      sizeOut: code.length,
    },
  };
}

module.exports = { flatten, splitStatements };
