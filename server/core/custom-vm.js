const rng = require('./rng');

// Randomized bytecode VM (v3.8, extended in v3.12). A supported source subset
// (local and global variables, arithmetic with precedence, string concat,
// property access, global references, plain calls and method calls) is
// recompiled into instructions for a per-build VM: shuffled opcodes,
// XOR-masked instruction encoding (including the embedded name table), a
// randomly padded register file, randomized dispatch order and decoy
// opcodes. Everything below uses the build rng, so --seed replays the VM
// structure while unseeded builds stay CSPRNG. Encryption material never
// flows through here.

const OPS = ['PUSH_NUMBER', 'PUSH_STRING', 'LOAD_VAR', 'STORE_VAR', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'CONCAT', 'PRINT', 'HALT', 'PUSH_GLOBAL', 'INDEX_PROP', 'CALL', 'METHOD_CALL', 'POP'];
const KEYWORDS = new Set(['and', 'end', 'for', 'nil', 'not', 'if', 'in', 'do', 'or', 'else', 'elseif', 'then', 'while', 'repeat', 'until', 'local', 'true', 'false', 'function', 'return', 'break', 'continue', 'type', 'export']);

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === ';') { tokens.push({ t: ';', v: ';' }); i++; continue; }
    if (ch === '(' || ch === ')' || ch === ',') { tokens.push({ t: ch, v: ch }); i++; continue; }
    if (ch >= '0' && ch <= '9') {
      const m = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(source.slice(i));
      if (!m) return null;
      tokens.push({ t: 'num', v: m[0] }); i += m[0].length; continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let out = '';
      for (;;) {
        if (j >= source.length) return null;
        const c = source[j];
        if (c === '"') { j++; break; }
        if (c === '\\') {
          const n = source[j + 1];
          if (n === undefined) return null;
          out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
          j += 2;
          continue;
        }
        out += c;
        j++;
      }
      tokens.push({ t: 'str', v: out }); i = j; continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i));
      if (!m) return null;
      tokens.push({ t: 'id', v: m[0] }); i += m[0].length; continue;
    }
    if (ch === '.') {
      if (source[i + 1] === '.') { tokens.push({ t: '..', v: '..' }); i += 2; continue; }
      tokens.push({ t: '.', v: '.' }); i++; continue;
    }
    if (ch === ':') { tokens.push({ t: ':', v: ':' }); i++; continue; }
    if ('+-*/%'.includes(ch)) { tokens.push({ t: ch, v: ch }); i++; continue; }
    if (ch === '=') {
      if (source[i + 1] === '=') return null;
      tokens.push({ t: '=', v: '=' }); i++; continue;
    }
    return null;
  }
  return tokens;
}

function compileVmProgram(source) {
  if (typeof source !== 'string' || source.length === 0 || source.length > 8192) return null;
  const tokens = tokenize(source);
  if (tokens === null) return null;
  const ops = [];
  const vars = new Map();
  const names = [];
  const nameIdx = new Map();
  let p = 0;
  let failed = false;
  const peek = () => tokens[p];
  const expect = (t) => {
    if (!failed) {
      if (!peek() || peek().t !== t) failed = true;
      else p++;
    }
  };
  const internName = (name) => {
    const data = Buffer.from(name, 'utf8');
    if (data.length === 0 || data.length > 255 || names.length >= 255) { failed = true; return 0; }
    if (!nameIdx.has(name)) { nameIdx.set(name, names.length); names.push(name); }
    return nameIdx.get(name);
  };
  const pushGlobal = (name) => { if (KEYWORDS.has(name)) { failed = true; return; } ops.push({ op: 'PUSH_GLOBAL', name, idx: internName(name) }); };
  function parsePostfix() {
    if (failed) return;
    for (;;) {
      const tok = peek();
      if (!tok) return;
      if (tok.t === '.') {
        const nameTok = tokens[p + 1];
        if (!nameTok || nameTok.t !== 'id') { failed = true; return; }
        ops.push({ op: 'INDEX_PROP', name: nameTok.v, idx: internName(nameTok.v) });
        p += 2;
        continue;
      }
      if (tok.t === ':') {
        const nameTok = tokens[p + 1];
        if (!nameTok || nameTok.t !== 'id') { failed = true; return; }
        p += 2;
        expect('(');
        if (failed) return;
        ops.push({ op: 'METHOD_CALL', name: nameTok.v, idx: internName(nameTok.v), argn: parseArgs() });
        continue;
      }
      if (tok.t === '(') {
        p++;
        ops.push({ op: 'CALL', argn: parseArgs() });
        continue;
      }
      return;
    }
  }
  function parseArgs() {
    if (failed) return 0;
    if (peek() && peek().t === ')') { p++; return 0; }
    let argn = 0;
    for (;;) {
      parseConcat();
      if (failed) return 0;
      argn++;
      if (argn > 200) { failed = true; return 0; }
      const tok = peek();
      if (tok && tok.t === ',') { p++; continue; }
      if (tok && tok.t === ')') { p++; return argn; }
      failed = true; return 0;
    }
  }
  function parsePrimary() {
    if (failed) return;
    const tok = peek();
    if (!tok) { failed = true; return; }
    if (tok.t === 'num') { ops.push({ op: 'PUSH_NUMBER', text: tok.v }); p++; }
    else if (tok.t === 'str') { ops.push({ op: 'PUSH_STRING', text: tok.v }); p++; }
    else if (tok.t === '(') { p++; parseConcat(); expect(')'); }
    else if (tok.t === 'id') {
      if (vars.has(tok.v)) ops.push({ op: 'LOAD_VAR', idx: vars.get(tok.v) });
      else pushGlobal(tok.v);
      p++;
    }
    else { failed = true; return; }
    parsePostfix();
  }
  function parseUnary() {
    if (failed) return;
    if (peek() && peek().t === '-') {
      p++;
      ops.push({ op: 'PUSH_NUMBER', text: '0' });
      parseUnary();
      ops.push({ op: 'SUB' });
      return;
    }
    parsePrimary();
  }
  function parseMul() {
    parseUnary();
    while (!failed && peek() && (peek().t === '*' || peek().t === '/' || peek().t === '%')) {
      const kind = peek().t;
      p++;
      parseUnary();
      ops.push({ op: kind === '*' ? 'MUL' : kind === '/' ? 'DIV' : 'MOD' });
    }
  }
  function parseAdd() {
    parseMul();
    while (!failed && peek() && (peek().t === '+' || peek().t === '-')) {
      const kind = peek().t;
      p++;
      parseMul();
      ops.push({ op: kind === '+' ? 'ADD' : 'SUB' });
    }
  }
  function parseConcat() {
    parseAdd();
    while (!failed && peek() && peek().t === '..') {
      p++;
      parseAdd();
      ops.push({ op: 'CONCAT' });
    }
  }
  function store(name) {
    if (!vars.has(name)) vars.set(name, vars.size + 1);
    ops.push({ op: 'STORE_VAR', idx: vars.get(name) });
  }
  while (!failed && p < tokens.length) {
    const tok = peek();
    if (!tok) break;
    if (tok.t === ';') { p++; continue; }
    if (tok.t !== 'id') { failed = true; break; }
    if (tok.v === 'local') {
      const nameTok = tokens[p + 1];
      if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { failed = true; break; }
      p += 2;
      expect('=');
      if (failed) break;
      parseConcat();
      if (failed) break;
      store(nameTok.v);
      continue;
    }
    const next = tokens[p + 1];
    if (next && next.t === '=') {
      p += 2;
      parseConcat();
      if (failed) break;
      store(tok.v);
      continue;
    }
    if (vars.has(tok.v)) ops.push({ op: 'LOAD_VAR', idx: vars.get(tok.v) });
    else pushGlobal(tok.v);
    p++;
    parsePostfix();
    if (failed) break;
    ops.push({ op: 'POP' });
  }
  if (failed || ops.length === 0 || vars.size > 200) return null;
  ops.push({ op: 'HALT' });
  return { ops, varCount: vars.size, names };
}

function buildProfile(rand) {
  const gen = rand || rng;
  const pool = Array.from({ length: 255 }, (_, k) => k + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = gen.randomInt(0, i + 1);
    const t = pool[i];
    pool[i] = pool[j];
    pool[j] = t;
  }
  const opcode = {};
  OPS.forEach((op, k) => { opcode[op] = pool[k]; });
  const decoyCount = 2 + gen.randomInt(0, 5);
  const decoys = pool.slice(OPS.length, OPS.length + decoyCount);
  return { opcode, decoys, mask: 1 + gen.randomInt(0, 254), pad: 2 + gen.randomInt(0, 9) };
}

function serializeProgram(program, profile) {
  const bytes = [];
  const enc = (values) => { for (const value of values) bytes.push((value ^ profile.mask) & 255); };
  const names = program.names || [];
  enc([names.length]);
  for (const name of names) {
    const data = Buffer.from(name, 'utf8');
    if (data.length === 0 || data.length > 255) throw new Error('VM name out of range');
    enc([data.length]);
    enc(data);
  }
  for (const instr of program.ops) {
    enc([profile.opcode[instr.op]]);
    if (instr.op === 'PUSH_NUMBER' || instr.op === 'PUSH_STRING') {
      const data = Buffer.from(instr.text, 'utf8');
      if (data.length === 0 || data.length > 255) throw new Error('VM constant out of range');
      enc([data.length]);
      enc(data);
    } else if (instr.op === 'LOAD_VAR' || instr.op === 'STORE_VAR') enc([instr.idx]);
    else if (instr.op === 'PUSH_GLOBAL' || instr.op === 'INDEX_PROP') enc([instr.idx]);
    else if (instr.op === 'CALL') enc([instr.argn]);
    else if (instr.op === 'METHOD_CALL') enc([instr.idx, instr.argn]);
  }
  if (bytes.length === 0) throw new Error('empty VM program');
  return Buffer.from(bytes);
}

function freshNames(count) {
  const used = new Set();
  const out = [];
  while (out.length < count) {
    let name = String.fromCharCode(97 + rng.randomInt(0, 26));
    const length = 3 + rng.randomInt(0, 5);
    for (let i = 1; i < length; i++) {
      const b = rng.randomInt(0, 36);
      name += b < 26 ? String.fromCharCode(97 + b) : String.fromCharCode(48 + b - 26);
    }
    if (used.has(name) || KEYWORDS.has(name)) continue;
    used.add(name);
    out.push(name);
  }
  return out;
}

function emitVmSource(bytecode, profile, varCount, globalNames) {
  const globals = globalNames || [];
  let names;
  do { names = freshNames(19); } while (globals.some(g => names.includes(g.name)));
  const nb = names[0], nm = names[1], npc = names[2], nst = names[3], nsp = names[4];
  const nvr = names[5], nrb = names[6], nop = names[7], nlen = names[8], ns = names[9];
  const nk = names[10], nx = names[11], ny = names[12], ntab = names[13], na = names[14];
  const nf = names[15], narg = names[16], nrec = names[17], nenv = names[18];
  const literal = '"' + Array.from(bytecode, b => '\\' + String(b).padStart(3, '0')).join('') + '"';
  const dispatch = OPS.slice();
  for (let i = dispatch.length - 1; i > 0; i--) {
    const j = rng.randomInt(0, i + 1);
    const t = dispatch[i];
    dispatch[i] = dispatch[j];
    dispatch[j] = t;
  }
  const bodies = {
    PUSH_NUMBER: 'local ' + nlen + '=' + nrb + '() local ' + ns + '="" for ' + nk + '=1,' + nlen + ' do ' + ns + '=' + ns + '..string.char(bit32.bxor(string.byte(' + nb + ',' + npc + '+' + nk + '-1),' + nm + ')) end ' + npc + '=' + npc + '+' + nlen + ' ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=tonumber(' + ns + ')',
    PUSH_STRING: 'local ' + nlen + '=' + nrb + '() local ' + ns + '="" for ' + nk + '=1,' + nlen + ' do ' + ns + '=' + ns + '..string.char(bit32.bxor(string.byte(' + nb + ',' + npc + '+' + nk + '-1),' + nm + ')) end ' + npc + '=' + npc + '+' + nlen + ' ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + ns,
    LOAD_VAR: 'local ' + nx + '=' + nrb + '() ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + nvr + '[' + nx + ']',
    STORE_VAR: 'local ' + nx + '=' + nrb + '() ' + nvr + '[' + nx + ']=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1',
    PRINT: 'local ' + nx + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 print(' + nx + ')',
    PUSH_GLOBAL: 'local ' + nx + '=' + nrb + '() ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + nenv + '[' + nx + ']',
    INDEX_PROP: 'local ' + nx + '=' + nrb + '() ' + nst + '[' + nsp + ']=' + nst + '[' + nsp + '][' + ntab + '[' + nx + ']]',
    CALL: 'local ' + narg + '=' + nrb + '() local ' + nf + '=' + nst + '[' + nsp + '-' + narg + '] local ' + na + '=table.create(' + narg + ') for ' + nk + '=1,' + narg + ' do ' + na + '[' + nk + ']=' + nst + '[' + nsp + '-' + narg + '+' + nk + '] end ' + nsp + '=' + nsp + '-' + narg + ' ' + nst + '[' + nsp + ']=' + nf + '(table.unpack(' + na + ',1,' + narg + '))',
    METHOD_CALL: 'local ' + nx + '=' + nrb + '() local ' + narg + '=' + nrb + '() local ' + nrec + '=' + nst + '[' + nsp + '-' + narg + '] local ' + nf + '=' + nrec + '[' + ntab + '[' + nx + ']] local ' + na + '=table.create(' + narg + '+1) ' + na + '[1]=' + nrec + ' for ' + nk + '=1,' + narg + ' do ' + na + '[' + nk + '+1]=' + nst + '[' + nsp + '-' + narg + '+' + nk + '] end ' + nsp + '=' + nsp + '-' + narg + ' ' + nst + '[' + nsp + ']=' + nf + '(table.unpack(' + na + ',1,' + narg + '+1))',
    POP: '' + nsp + '=' + nsp + '-1',
    HALT: 'break',
  };
  const symbols = { ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: '%', CONCAT: '..' };
  for (const op of Object.keys(symbols)) {
    bodies[op] = 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=' + nst + '[' + nsp + ']' + symbols[op] + ny;
  }
  let chain = '';
  let first = true;
  for (const op of dispatch) {
    chain += (first ? 'if ' : ' elseif ') + nop + '==' + profile.opcode[op] + ' then ' + bodies[op];
    first = false;
  }
  for (const decoy of profile.decoys) {
    chain += ' elseif ' + nop + '==' + decoy + ' then error("E90: invalid VM instruction",0)';
  }
  chain += ' else error("E91: invalid VM instruction",0) end end return nil';
  const globalPrefix = 'local ' + nenv + '={}' + globals.map(g => ' ' + nenv + '[' + g.idx + ']=' + g.name).join('');
  const prelude = globalPrefix + ' local ' + nb + '=' + literal + ' local ' + nm + '=' + profile.mask + ' local ' + npc + '=1 local ' + nst + '={} local ' + nsp + '=0 local ' + nvr + '=table.create(' + ((varCount || 0) + profile.pad) + ') local ' + ntab + '={} local function ' + nrb + '() local ' + nx + '=bit32.bxor(string.byte(' + nb + ',' + npc + '),' + nm + ') ' + npc + '=' + npc + '+1 return ' + nx + ' end do local ' + nk + '=' + nrb + '() for ' + nx + '=1,' + nk + ' do local ' + nlen + '=' + nrb + '() local ' + ns + '="" for ' + ny + '=1,' + nlen + ' do ' + ns + '=' + ns + '..string.char(' + nrb + '()) end ' + ntab + '[' + nx + ']=' + ns + ' end end';
  return prelude + ' while true do local ' + nop + '=' + nrb + '() ' + chain;
}

module.exports = { OPS, compileVmProgram, buildProfile, serializeProgram, emitVmSource };
