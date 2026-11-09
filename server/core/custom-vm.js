const rng = require('./rng');

// Randomized bytecode VM (v3.8). A supported source subset (variable
// assignments, arithmetic with precedence, string concat, print) is
// recompiled into instructions for a per-build VM: shuffled opcodes,
// XOR-masked instruction encoding, a randomly padded register file,
// randomized dispatch order and decoy opcodes. Everything below uses
// the build rng, so --seed replays the VM structure while unseeded
// builds stay CSPRNG. Encryption material never flows through here.

const OPS = ['PUSH_NUMBER', 'PUSH_STRING', 'LOAD_VAR', 'STORE_VAR', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'CONCAT', 'PRINT', 'HALT', 'GET_GLOBAL', 'GET_PROP', 'SET_PROP', 'DUP', 'POP', 'CALL', 'CALL_METHOD', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE', 'AND', 'OR', 'NOT', 'PUSH_TRUE', 'PUSH_FALSE', 'PUSH_NIL', 'JMP', 'JMP_IF_FALSE'];
const KEYWORDS = new Set(['and', 'end', 'for', 'nil', 'not', 'if', 'in', 'do', 'or', 'else', 'elseif', 'then', 'while', 'repeat', 'until', 'local', 'true', 'false', 'function', 'return', 'break', 'continue', 'type', 'export']);

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === ';') { tokens.push({ t: ';', v: ';' }); i++; continue; }
    if (ch === '(' || ch === ')') { tokens.push({ t: ch, v: ch }); i++; continue; }
    if (ch === ',' || ch === ':') { tokens.push({ t: ch, v: ch }); i++; continue; }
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
    if (ch === '.' && source[i + 1] === '.') { tokens.push({ t: '..', v: '..' }); i += 2; continue; }
    if (ch === '.') { tokens.push({ t: '.', v: '.' }); i++; continue; }
    if ('+-*/%'.includes(ch)) { tokens.push({ t: ch, v: ch }); i++; continue; }
    // v3.13.9: comparison operators for control-flow conditions.
    if (ch === '=' ) {
      if (source[i + 1] === '=') { tokens.push({ t: '==', v: '==' }); i += 2; continue; }
      tokens.push({ t: '=', v: '=' }); i++; continue;
    }
    if (ch === '~') {
      if (source[i + 1] === '=') { tokens.push({ t: '~=', v: '~=' }); i += 2; continue; }
      return null;
    }
    if (ch === '<') {
      if (source[i + 1] === '=') { tokens.push({ t: '<=', v: '<=' }); i += 2; }
      else { tokens.push({ t: '<', v: '<' }); i++; }
      continue;
    }
    if (ch === '>') {
      if (source[i + 1] === '=') { tokens.push({ t: '>=', v: '>=' }); i += 2; }
      else { tokens.push({ t: '>', v: '>' }); i++; }
      continue;
    }
    return null;
  }
  return tokens;
}

function compileVmProgram(source) {
  if (typeof source !== 'string' || source.length === 0 || source.length > 2048) return null;
  const tokens = tokenize(source);
  if (tokens === null) return null;
  const ops = [];
  const vars = new Map();
  // v3.13.7: globals are resolved at build time into a literal table in the
  // emitted source (no getfenv/_G — restricted hosts like Delta return nil for
  // both, which is exactly what broke the old v3.12 attempt).
  const globals = new Map();
  const globalIndex = (name) => {
    if (!globals.has(name)) globals.set(name, globals.size + 1);
    return globals.get(name);
  };
  // v3.13.9: jump labels. The parser emits JMP/JMP_IF_FALSE with a label id;
  // labels map each id to the op index it should land on, and serialization
  // resolves them to masked 16-bit byte offsets, so jump targets are never
  // plaintext addresses in the output.
  const labels = new Map();
  let labelCounter = 0;
  const loopExits = [];
  const newLabel = () => labelCounter++;
  const newVar = (name) => {
    if (!vars.has(name)) vars.set(name, vars.size + 1);
    return vars.get(name);
  };
  let p = 0;
  let failed = false;
  const peek = () => tokens[p];
  const expect = (t) => {
    if (!failed) {
      if (!peek() || peek().t !== t) failed = true;
      else p++;
    }
  };
  const expectKw = (word) => {
    if (!failed) {
      const t = peek();
      if (!t || t.t !== 'id' || t.v !== word) failed = true;
      else p++;
    }
  };
  // v3.13.8: '(' expr (',' expr)* ')' — up to 32 arguments per call.
  function parseArgs() {
    expect('(');
    if (failed) return 0;
    if (peek() && peek().t === ')') { p++; return 0; }
    let count = 0;
    for (;;) {
      parseAndOr();
      if (failed) return 0;
      count++;
      if (count > 32) { failed = true; return 0; }
      if (peek() && peek().t === ',') { p++; continue; }
      expect(')');
      return failed ? 0 : count;
    }
  }
  function parsePrimary() {
    if (failed) return;
    const tok = peek();
    if (!tok) { failed = true; return; }
    if (tok.t === 'num') { ops.push({ op: 'PUSH_NUMBER', text: tok.v }); p++; }
    else if (tok.t === 'str') { ops.push({ op: 'PUSH_STRING', text: tok.v }); p++; }
    else if (tok.t === '(') { p++; parseAndOr(); expect(')'); }
    else if (tok.t === 'id') {
      if (tok.v === 'true') { ops.push({ op: 'PUSH_TRUE' }); p++; }
      else if (tok.v === 'false') { ops.push({ op: 'PUSH_FALSE' }); p++; }
      else if (tok.v === 'nil') { ops.push({ op: 'PUSH_NIL' }); p++; }
      else if (vars.has(tok.v)) { ops.push({ op: 'LOAD_VAR', idx: vars.get(tok.v) }); p++; }
      else { ops.push({ op: 'GET_GLOBAL', idx: globalIndex(tok.v) }); p++; }
    } else { failed = true; return; }
    // v3.13.8 postfix: property chains, method calls and plain calls are
    // chainable — math.max(1,2) or obj:WaitForChild("x"):FindFirstChild("y").
    while (!failed && peek()) {
      if (peek().t === '.') {
        const nameTok = tokens[p + 1];
        if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { failed = true; return; }
        ops.push({ op: 'PUSH_STRING', text: nameTok.v });
        ops.push({ op: 'GET_PROP' });
        p += 2;
      } else if (peek().t === ':') {
        const nameTok = tokens[p + 1];
        if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { failed = true; return; }
        ops.push({ op: 'DUP' });
        ops.push({ op: 'PUSH_STRING', text: nameTok.v });
        ops.push({ op: 'GET_PROP' });
        p += 2;
        const count = parseArgs();
        if (failed) return;
        ops.push({ op: 'CALL_METHOD', count });
      } else if (peek().t === '(') {
        const count = parseArgs();
        if (failed) return;
        ops.push({ op: 'CALL', count });
      } else break;
    }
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
    if (peek() && peek().t === 'id' && peek().v === 'not') {
      p++;
      parseUnary();
      ops.push({ op: 'NOT' });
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
  // v3.13.9: comparison chain — every comparison pushes a real boolean.
  function parseComparison() {
    parseConcat();
    while (!failed && peek() && ['==', '~=', '<', '>', '<=', '>='].includes(peek().t)) {
      const kind = peek().t;
      p++;
      parseConcat();
      ops.push({ op: kind === '==' ? 'EQ' : kind === '~=' ? 'NE' : kind === '<' ? 'LT' : kind === '<=' ? 'LE' : kind === '>' ? 'GT' : 'GE' });
    }
  }
  // v3.13.9: and/or with Lua semantics (short-circuit results are the
  // operand values themselves, exactly like the host language).
  function parseAndOr() {
    parseComparison();
    while (!failed && peek() && peek().t === 'id' && (peek().v === 'and' || peek().v === 'or')) {
      const kw = peek().v;
      p++;
      parseComparison();
      ops.push({ op: kw === 'and' ? 'AND' : 'OR' });
    }
  }
  function store(name) {
    ops.push({ op: 'STORE_VAR', idx: newVar(name) });
  }
  function parseBlock(terminators) {
    while (!failed && p < tokens.length) {
      const t = peek();
      if (t && t.t === 'id' && terminators.includes(t.v)) return;
      parseStatement();
    }
  }
  // v3.13.9: if/elseif/else/end via inverted jump chains. Each branch ends
  // with a JMP to the shared exit label; a false condition jumps to the next
  // branch. No truth-table or pattern visible in the bytecode — just masked
  // jumps like any other instruction.
  function parseIf() {
    p++;
    const exitLabels = [];
    for (;;) {
      parseAndOr();
      if (failed) return;
      const falseLabel = newLabel();
      ops.push({ op: 'JMP_IF_FALSE', label: falseLabel });
      parseBlock(['elseif', 'else', 'end']);
      if (failed) return;
      const exitLabel = newLabel();
      exitLabels.push(exitLabel);
      ops.push({ op: 'JMP', label: exitLabel });
      labels.set(falseLabel, ops.length);
      const t = peek();
      if (t && t.t === 'id' && t.v === 'elseif') { p++; continue; }
      if (t && t.t === 'id' && t.v === 'else') {
        p++;
        parseBlock(['end']);
        if (failed) return;
      }
      expectKw('end');
      if (failed) return;
      for (const el of exitLabels) labels.set(el, ops.length);
      return;
    }
  }
  function parseWhile() {
    p++;
    const condLabel = newLabel();
    const exitLabel = newLabel();
    labels.set(condLabel, ops.length);
    parseAndOr();
    if (failed) return;
    ops.push({ op: 'JMP_IF_FALSE', label: exitLabel });
    expectKw('do');
    if (failed) return;
    loopExits.push(exitLabel);
    parseBlock(['end']);
    loopExits.pop();
    if (failed) return;
    ops.push({ op: 'JMP', label: condLabel });
    labels.set(exitLabel, ops.length);
    expectKw('end');
  }
  // v3.13.9: numeric for with an optional (possibly negative) step. The
  // counter, limit and step live in hidden per-loop registers; the direction
  // test is compiled from ordinary comparison ops, so there is no dedicated
  // loop instruction to fingerprint.
  function parseFor() {
    p++;
    const nameTok = peek();
    if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { failed = true; return; }
    p++;
    expectKw('=');
    if (failed) return;
    parseAndOr();
    expectKw(',');
    if (failed) return;
    parseAndOr();
    if (failed) return;
    if (peek() && peek().t === ',') { p++; parseAndOr(); if (failed) return; }
    else ops.push({ op: 'PUSH_NUMBER', text: '1' });
    expectKw('do');
    if (failed) return;
    const base = '__for_' + nameTok.v + '_' + labelCounter++;
    const counterVar = newVar(base + '_i');
    const limitVar = newVar(base + '_limit');
    const stepVar = newVar(base + '_step');
    const userVar = newVar(nameTok.v);
    // Stack holds [start, limit, step]; store in reverse so each STORE_VAR
    // pops its own value.
    ops.push({ op: 'STORE_VAR', idx: stepVar });
    ops.push({ op: 'STORE_VAR', idx: limitVar });
    ops.push({ op: 'STORE_VAR', idx: counterVar });
    const condLabel = newLabel();
    const exitLabel = newLabel();
    labels.set(condLabel, ops.length);
    // cond: (step >= 0 and counter <= limit) or (step < 0 and counter >= limit)
    ops.push({ op: 'LOAD_VAR', idx: stepVar });
    ops.push({ op: 'PUSH_NUMBER', text: '0' });
    ops.push({ op: 'GE' });
    ops.push({ op: 'LOAD_VAR', idx: counterVar });
    ops.push({ op: 'LOAD_VAR', idx: limitVar });
    ops.push({ op: 'LE' });
    ops.push({ op: 'AND' });
    ops.push({ op: 'LOAD_VAR', idx: stepVar });
    ops.push({ op: 'PUSH_NUMBER', text: '0' });
    ops.push({ op: 'LT' });
    ops.push({ op: 'LOAD_VAR', idx: counterVar });
    ops.push({ op: 'LOAD_VAR', idx: limitVar });
    ops.push({ op: 'GE' });
    ops.push({ op: 'AND' });
    ops.push({ op: 'OR' });
    ops.push({ op: 'JMP_IF_FALSE', label: exitLabel });
    ops.push({ op: 'LOAD_VAR', idx: counterVar });
    ops.push({ op: 'STORE_VAR', idx: userVar });
    loopExits.push(exitLabel);
    parseBlock(['end']);
    loopExits.pop();
    if (failed) return;
    ops.push({ op: 'LOAD_VAR', idx: counterVar });
    ops.push({ op: 'LOAD_VAR', idx: stepVar });
    ops.push({ op: 'ADD' });
    ops.push({ op: 'STORE_VAR', idx: counterVar });
    ops.push({ op: 'JMP', label: condLabel });
    labels.set(exitLabel, ops.length);
    expectKw('end');
  }
  function parseStatement() {
    if (failed) return;
    const tok = peek();
    if (!tok) { failed = true; return; }
    if (tok.t === ';') { p++; return; }
    if (tok.t !== 'id') { failed = true; return; }
    if (tok.v === 'if') { parseIf(); return; }
    if (tok.v === 'while') { parseWhile(); return; }
    if (tok.v === 'for') { parseFor(); return; }
    if (tok.v === 'break') {
      p++;
      const exitLabel = loopExits[loopExits.length - 1];
      if (!exitLabel) { failed = true; return; }
      ops.push({ op: 'JMP', label: exitLabel });
      return;
    }
    if (tok.v === 'local') {
      const nameTok = tokens[p + 1];
      if (!nameTok || nameTok.t !== 'id' || nameTok.v === 'local' || nameTok.v === 'print' || KEYWORDS.has(nameTok.v)) { failed = true; return; }
      p += 2;
      expect('=');
      if (failed) return;
      parseAndOr();
      if (failed) return;
      store(nameTok.v);
      return;
    }
    if (tok.v === 'print') {
      p++;
      expect('(');
      if (failed) return;
      parseAndOr();
      expect(')');
      if (failed) return;
      ops.push({ op: 'PRINT' });
      return;
    }
    // v3.13.7: obj.prop[.prop...] = expr compiles to a base load
    // (LOAD_VAR/GET_GLOBAL) + GET_PROP chain, then PUSH_STRING(lastName),
    // then the value expression, then SET_PROP.
    if (tokens[p + 1] && tokens[p + 1].t === '.') {
      let q = p + 1;
      let chainOk = true;
      while (tokens[q] && tokens[q].t === '.') {
        if (tokens[q + 1] && tokens[q + 1].t === 'id') q += 2;
        else { chainOk = false; break; }
      }
      if (chainOk && tokens[q] && tokens[q].t === '=') {
        if (vars.has(tok.v)) ops.push({ op: 'LOAD_VAR', idx: vars.get(tok.v) });
        else ops.push({ op: 'GET_GLOBAL', idx: globalIndex(tok.v) });
        p++;
        let lastName = null;
        while (!failed && peek() && peek().t === '.') {
          const nameTok = tokens[p + 1];
          if (!nameTok || nameTok.t !== 'id') { failed = true; break; }
          if (lastName !== null) {
            ops.push({ op: 'PUSH_STRING', text: lastName });
            ops.push({ op: 'GET_PROP' });
          }
          lastName = nameTok.v;
          p += 2;
        }
        if (failed || lastName === null) return;
        ops.push({ op: 'PUSH_STRING', text: lastName });
        expect('=');
        if (failed) return;
        parseAndOr();
        if (failed) return;
        ops.push({ op: 'SET_PROP' });
        return;
      }
    }
    // Plain variable assignment: x = expr.
    if (tokens[p + 1] && tokens[p + 1].t === '=') {
      p++;
      expect('=');
      if (failed) return;
      parseAndOr();
      if (failed) return;
      store(tok.v);
      return;
    }
    // v3.13.8: call statements — obj:Method(...), obj.prop(...), fn(...).
    // The result is discarded (POP). Anything that is not a call makes the
    // whole source fall back to the normal pipeline (nothing is dropped).
    parsePrimary();
    if (failed) return;
    const last = ops[ops.length - 1];
    if (!last || (last.op !== 'CALL' && last.op !== 'CALL_METHOD')) { failed = true; return; }
    ops.push({ op: 'POP' });
  }
  parseBlock([]);
  if (failed || ops.length === 0 || vars.size > 200 || globals.size > 100) return null;
  ops.push({ op: 'HALT' });
  return { ops, varCount: vars.size, globals: Array.from(globals.keys()), labels };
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
  return { opcode, decoys, mask: 1 + gen.randomInt(0, 254), maskSeed: gen.randomBytes(4).readUInt32LE(0), pad: 2 + gen.randomInt(0, 9) };
}

function instrSize(instr) {
  if (instr.op === 'PUSH_NUMBER' || instr.op === 'PUSH_STRING') return 1 + Buffer.from(instr.text, 'utf8').length;
  if (instr.op === 'JMP' || instr.op === 'JMP_IF_FALSE') return 3;
  if (instr.op === 'LOAD_VAR' || instr.op === 'STORE_VAR' || instr.op === 'GET_GLOBAL' || instr.op === 'CALL' || instr.op === 'CALL_METHOD') return 2;
  return 1;
}

function serializeProgram(program, profile) {
  const labels = program.labels instanceof Map ? program.labels : new Map();
  // v3.13.9: two passes. Pass one records the encoded byte offset of every
  // instruction so jump labels resolve to masked little-endian offsets;
  // pass two encodes with the rolling mask. Because instruction sizes are
  // fixed per opcode, offsets computed in pass one stay valid in pass two.
  const offsets = [];
  let pc = 0;
  for (const instr of program.ops) {
    offsets.push(pc);
    pc += instrSize(instr);
  }
  const bytes = [];
  // v3.13.5: rolling per-byte mask. Each encoded byte advances a 32-bit LCG
  // and is XORed with the low byte of the new state, so a static single-byte
  // mask can never be recovered from one decoded instruction.
  let maskState = profile.maskSeed >>> 0;
  const enc = (values) => { for (const value of values) { maskState = (Math.imul(maskState, 1664525) + 1013904223) >>> 0; bytes.push((value ^ (maskState & 255)) & 255); } };
  for (let k = 0; k < program.ops.length; k++) {
    const instr = program.ops[k];
    enc([profile.opcode[instr.op]]);
    if (instr.op === 'PUSH_NUMBER' || instr.op === 'PUSH_STRING') {
      const data = Buffer.from(instr.text, 'utf8');
      if (data.length === 0 || data.length > 255) throw new Error('VM constant out of range');
      enc([data.length]);
      enc(data);
    } else if (instr.op === 'LOAD_VAR' || instr.op === 'STORE_VAR' || instr.op === 'GET_GLOBAL') enc([instr.idx]);
    else if (instr.op === 'CALL' || instr.op === 'CALL_METHOD') enc([instr.count]);
    else if (instr.op === 'JMP' || instr.op === 'JMP_IF_FALSE') {
      const target = offsets[labels.get(instr.label)];
      if (target === undefined) throw new Error('unknown VM jump label');
      enc([target & 255, Math.floor(target / 256)]);
    }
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

function emitVmSource(bytecode, profile, varCount, traceResistant, globalNames) {
  const names = freshNames(traceResistant ? 31 : 19);
  const nb = names[0], nm = names[1], npc = names[2], nst = names[3], nsp = names[4];
  const nvr = names[5], nrb = names[6], nop = names[7], nlen = names[8], ns = names[9];
  const nk = names[10], nx = names[11], ny = names[12], ne = names[13], nz = names[14];
  const na = names[15], nfu = names[16], nrs = names[17], nob = names[18];
  const literal = '"' + Array.from(bytecode, b => '\\' + String(b).padStart(3, '0')).join('') + '"';
  const dispatch = OPS.slice();
  for (let i = dispatch.length - 1; i > 0; i--) {
    const j = rng.randomInt(0, i + 1);
    const t = dispatch[i];
    dispatch[i] = dispatch[j];
    dispatch[j] = t;
  }
  // v3.13.3: with traceResistant the entire interpreter state (bytecode,
  // mask, program counter, stack pointer, stack, register file and every
  // per-op temporary) lives in one state table instead of locals, so a
  // debug.getlocal trace logger sees nothing while the VM runs. The
  // default path emits exactly the previous code (rule 3).
  if (traceResistant) {
    const nv = nb, nr = nrb;
    const fb = names[13], fm = names[14], fp = names[15], fst = names[16], fs = names[17], fv = names[18], fn = names[19], ft = names[20], fk = names[21], fx = names[22], fy = names[23], fo = names[24], fe = names[25], fz = names[26];
    const fa = names[27], nfc = names[28], nfr = names[29], nfo = names[30];
    const V = (f) => nv + '.' + f;
    const pushBody = (store) => V(fn) + '=' + nr + '() ' + V(ft) + '="" ' + V(fk) + '=0 while ' + V(fk) + '<' + V(fn) + ' do ' + V(fk) + '=' + V(fk) + '+1 ' + V(fm) + '=(' + V(fm) + '*1664525+1013904223)%4294967296 ' + V(ft) + '=' + V(ft) + '..string.char(bit32.bxor(string.byte(' + V(fb) + ',' + V(fp) + '+' + V(fk) + '-1),bit32.band(' + V(fm) + ',255))) end ' + V(fp) + '=' + V(fp) + '+' + V(fn) + ' ' + V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=' + store;
    const bodies = {
      PUSH_NUMBER: pushBody('tonumber(' + V(ft) + ')'),
      PUSH_STRING: pushBody(V(ft)),
      LOAD_VAR: V(fx) + '=' + nr + '() ' + V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=' + V(fv) + '[' + V(fx) + ']',
      STORE_VAR: V(fx) + '=' + nr + '() ' + V(fv) + '[' + V(fx) + ']=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1',
      PRINT: V(fx) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 print(' + V(fx) + ')',
      GET_GLOBAL: V(fx) + '=' + nr + '() ' + V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=' + V(fe) + '[' + V(fx) + ']',
      GET_PROP: V(fx) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fy) + '=' + V(fst) + '[' + V(fs) + '-1] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=' + V(fy) + '[' + V(fx) + ']',
      SET_PROP: V(fz) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fx) + '=' + V(fst) + '[' + V(fs) + '-1] ' + V(fy) + '=' + V(fst) + '[' + V(fs) + '-2] ' + V(fs) + '=' + V(fs) + '-3 ' + V(fy) + '[' + V(fx) + ']=' + V(fz),
      HALT: 'break',
      DUP: V(fst) + '[' + V(fs) + '+1]=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '+1',
      POP: V(fs) + '=' + V(fs) + '-1',
      CALL: V(fa) + '=' + nr + '() ' + V(nfc) + '=' + V(fst) + '[' + V(fs) + '-' + V(fa) + '] ' + V(nfr) + '=' + V(nfc) + '(table.unpack(' + V(fst) + ',' + V(fs) + '-' + V(fa) + '+1,' + V(fs) + ')) ' + V(fs) + '=' + V(fs) + '-' + V(fa) + ' ' + V(fst) + '[' + V(fs) + ']=' + V(nfr),
      CALL_METHOD: V(fa) + '=' + nr + '() ' + V(nfo) + '=' + V(fst) + '[' + V(fs) + '-' + V(fa) + '-1] ' + V(nfc) + '=' + V(fst) + '[' + V(fs) + '-' + V(fa) + '] ' + V(nfr) + '=' + V(nfc) + '(' + V(nfo) + ',table.unpack(' + V(fst) + ',' + V(fs) + '-' + V(fa) + '+1,' + V(fs) + ')) ' + V(fs) + '=' + V(fs) + '-' + V(fa) + '-1 ' + V(fst) + '[' + V(fs) + ']=' + V(nfr),
      EQ: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + ']==(' + V(fy) + '))',
      NE: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + ']~=(' + V(fy) + '))',
      LT: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + ']<(' + V(fy) + '))',
      LE: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + ']<=(' + V(fy) + '))',
      GT: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + ']>(' + V(fy) + '))',
      GE: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + ']>=(' + V(fy) + '))',
      AND: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + '] and ' + V(fy) + ')',
      OR: V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=(' + V(fst) + '[' + V(fs) + '] or ' + V(fy) + ')',
      NOT: V(fst) + '[' + V(fs) + ']=not ' + V(fst) + '[' + V(fs) + ']',
      PUSH_TRUE: V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=true',
      PUSH_FALSE: V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=false',
      PUSH_NIL: V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=nil',
      JMP: V(fa) + '=' + nr + '() ' + V(nfc) + '=' + nr + '() ' + V(fp) + '=' + V(fa) + '+' + V(nfc) + '*256',
      JMP_IF_FALSE: V(fa) + '=' + nr + '() ' + V(nfc) + '=' + nr + '() ' + V(nfr) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 if not ' + V(nfr) + ' then ' + V(fp) + '=' + V(fa) + '+' + V(nfc) + '*256 end',
    };
    const symbols = { ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: '%', CONCAT: '..' };
    for (const op of Object.keys(symbols)) {
      bodies[op] = V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=' + V(fst) + '[' + V(fs) + ']' + symbols[op] + V(fy);
    }
    let chain = '';
    let first = true;
    for (const op of dispatch) {
      chain += (first ? 'if ' : ' elseif ') + V(fo) + '==' + profile.opcode[op] + ' then ' + bodies[op];
      first = false;
    }
    for (const decoy of profile.decoys) {
      chain += ' elseif ' + V(fo) + '==' + decoy + ' then error("E90: invalid VM instruction",0)';
    }
    chain += ' else error("E91: invalid VM instruction",0) end end return nil';
    return 'local ' + nv + '={' + fp + '=1,' + fst + '={},' + fs + '=0,' + fv + '=table.create(' + ((varCount || 0) + profile.pad) + '),' + fb + '=' + literal + ',' + fm + '=' + profile.maskSeed + ',' + fe + '={' + (globalNames || []).map((g, i) => '[' + (i + 1) + ']=' + g).join(',') + '} local function ' + nr + '() ' + V(fm) + '=(' + V(fm) + '*1664525+1013904223)%4294967296 ' + V(fx) + '=bit32.bxor(string.byte(' + V(fb) + ',' + V(fp) + '),bit32.band(' + V(fm) + ',255)) ' + V(fp) + '=' + V(fp) + '+1 return ' + V(fx) + ' end while true do ' + V(fo) + '=' + nr + '() ' + chain;
  }
  const bodies = {
    PUSH_NUMBER: 'local ' + nlen + '=' + nrb + '() local ' + ns + '="" for ' + nk + '=1,' + nlen + ' do ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 ' + ns + '=' + ns + '..string.char(bit32.bxor(string.byte(' + nb + ',' + npc + '+' + nk + '-1),bit32.band(' + nm + ',255))) end ' + npc + '=' + npc + '+' + nlen + ' ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=tonumber(' + ns + ')',
    PUSH_STRING: 'local ' + nlen + '=' + nrb + '() local ' + ns + '="" for ' + nk + '=1,' + nlen + ' do ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 ' + ns + '=' + ns + '..string.char(bit32.bxor(string.byte(' + nb + ',' + npc + '+' + nk + '-1),bit32.band(' + nm + ',255))) end ' + npc + '=' + npc + '+' + nlen + ' ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + ns,
    LOAD_VAR: 'local ' + nx + '=' + nrb + '() ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + nvr + '[' + nx + ']',
    STORE_VAR: 'local ' + nx + '=' + nrb + '() ' + nvr + '[' + nx + ']=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1',
    PRINT: 'local ' + nx + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 print(' + nx + ')',
    GET_GLOBAL: 'local ' + nx + '=' + nrb + '() ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + ne + '[' + nx + ']',
    GET_PROP: 'local ' + nx + '=' + nst + '[' + nsp + '] local ' + ny + '=' + nst + '[' + nsp + '-1] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=' + ny + '[' + nx + ']',
    SET_PROP: 'local ' + nz + '=' + nst + '[' + nsp + '] local ' + nx + '=' + nst + '[' + nsp + '-1] local ' + ny + '=' + nst + '[' + nsp + '-2] ' + nsp + '=' + nsp + '-3 ' + ny + '[' + nx + ']=' + nz,
    HALT: 'break',
    DUP: nst + '[' + nsp + '+1]=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '+1',
    POP: nsp + '=' + nsp + '-1',
    CALL: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nst + '[' + nsp + '-' + na + '] local ' + nrs + '=' + nfu + '(table.unpack(' + nst + ',' + nsp + '-' + na + '+1,' + nsp + ')) ' + nsp + '=' + nsp + '-' + na + ' ' + nst + '[' + nsp + ']=' + nrs,
    CALL_METHOD: 'local ' + na + '=' + nrb + '() local ' + nob + '=' + nst + '[' + nsp + '-' + na + '-1] local ' + nfu + '=' + nst + '[' + nsp + '-' + na + '] local ' + nrs + '=' + nfu + '(' + nob + ',table.unpack(' + nst + ',' + nsp + '-' + na + '+1,' + nsp + ')) ' + nsp + '=' + nsp + '-' + na + '-1 ' + nst + '[' + nsp + ']=' + nrs,
    EQ: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + ']==(' + ny + '))',
    NE: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + ']~=(' + ny + '))',
    LT: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + ']<(' + ny + '))',
    LE: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + ']<=(' + ny + '))',
    GT: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + ']>(' + ny + '))',
    GE: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + ']>=(' + ny + '))',
    AND: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + '] and ' + ny + ')',
    OR: 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=(' + nst + '[' + nsp + '] or ' + ny + ')',
    NOT: nst + '[' + nsp + ']=not ' + nst + '[' + nsp + ']',
    PUSH_TRUE: nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=true',
    PUSH_FALSE: nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=false',
    PUSH_NIL: nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=nil',
    JMP: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nrb + '() ' + npc + '=' + na + '+' + nfu + '*256',
    JMP_IF_FALSE: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nrb + '() local ' + nrs + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 if not ' + nrs + ' then ' + npc + '=' + na + '+' + nfu + '*256 end',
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
  return 'local ' + ne + '={' + (globalNames || []).map((g, i) => '[' + (i + 1) + ']=' + g).join(',') + '} local ' + nb + '=' + literal + ' local ' + nm + '=' + profile.maskSeed + ' local ' + npc + '=1 local ' + nst + '={} local ' + nsp + '=0 local ' + nvr + '=table.create(' + ((varCount || 0) + profile.pad) + ') local function ' + nrb + '() ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 local ' + nx + '=bit32.bxor(string.byte(' + nb + ',' + npc + '),bit32.band(' + nm + ',255)) ' + npc + '=' + npc + '+1 return ' + nx + ' end while true do local ' + nop + '=' + nrb + '() ' + chain;
}

module.exports = { OPS, compileVmProgram, buildProfile, serializeProgram, emitVmSource };
