const rng = require('./rng');

// Randomized bytecode VM (v3.8). A supported source subset (variable
// assignments, arithmetic with precedence, string concat, print) is
// recompiled into instructions for a per-build VM: shuffled opcodes,
// ARX-masked instruction encoding (rotate/add/xor, v3.13.38), a randomly padded register file,
// randomized dispatch order and decoy opcodes. Everything below uses
// the build rng, so --seed replays the VM structure while unseeded
// builds stay CSPRNG. Encryption material never flows through here.

const OPS = ['PUSH_NUMBER', 'PUSH_STRING', 'LOAD_VAR', 'STORE_VAR', 'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'CONCAT', 'PRINT', 'HALT', 'GET_GLOBAL', 'GET_PROP', 'SET_PROP', 'DUP', 'POP', 'CALL', 'CALL_METHOD', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE', 'AND', 'OR', 'NOT', 'PUSH_TRUE', 'PUSH_FALSE', 'PUSH_NIL', 'JMP', 'JMP_IF_FALSE', 'MAKE_FUNCTION', 'RETURN', 'MAKE_TABLE', 'LEN', 'FOR_IN', 'CALL_TUPLE', 'POW', 'SET_GLOBAL'];
const KEYWORDS = new Set(['and', 'end', 'for', 'nil', 'not', 'if', 'in', 'do', 'or', 'else', 'elseif', 'then', 'while', 'repeat', 'until', 'local', 'true', 'false', 'function', 'return', 'break', 'continue', 'type', 'export']);
// v3.13.36: compound assignment sugar (+=, -=, *=, /=, %=, ..=). Pure
// parser desugaring — a += b compiles to the same opcode stream as
// a = a + b, so no new opcodes, no register-file changes, no dispatch
// changes and the trace-resistant invariants are untouched.
const COMPOUND_OPS = { '+=': 'ADD', '-=': 'SUB', '*=': 'MUL', '/=': 'DIV', '%=': 'MOD', '..=': 'CONCAT' };

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === ';') { tokens.push({ t: ';', v: ';' }); i++; continue; }
    if (ch === '(' || ch === ')') { tokens.push({ t: ch, v: ch }); i++; continue; }
    if (ch === ',' || ch === ':') { tokens.push({ t: ch, v: ch }); i++; continue; }
    // v3.13.40: hexadecimal integer literals join the supported subset;
    // PUSH_NUMBER materializes through tonumber(), which parses hex
    // exactly like Luau does.
    if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
      const m = /^0[xX][0-9a-fA-F]+/.exec(source.slice(i));
      if (!m || m[0].length <= 2) return null;
      tokens.push({ t: 'num', v: m[0] }); i += m[0].length; continue;
    }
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
          const dEsc = /^[0-9]{1,3}/.exec(source.slice(j + 1));
          if (dEsc) {
            const code = parseInt(dEsc[0], 10);
            if (code > 255) return null;
            out += String.fromCharCode(code);
            j += 1 + dEsc[0].length;
            continue;
          }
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
    if (ch === '.' && source[i + 1] === '.') {
      if (source[i + 2] === '=') { tokens.push({ t: '..=', v: '..=' }); i += 3; continue; }
      tokens.push({ t: '..', v: '..' }); i += 2; continue;
    }
    if (ch === '.') { tokens.push({ t: '.', v: '.' }); i++; continue; }
    if ('+-*/%'.includes(ch)) {
      // v3.13.36: compound assignment operators tokenized as one unit.
      if (source[i + 1] === '=') { tokens.push({ t: ch + '=', v: ch + '=' }); i += 2; continue; }
      tokens.push({ t: ch, v: ch }); i++; continue;
    }
    if (ch === '{' || ch === '}') { tokens.push({ t: ch, v: ch }); i++; continue; }
    if (ch === '[' || ch === ']') { tokens.push({ t: ch, v: ch }); i++; continue; }
    if (ch === '#') { tokens.push({ t: '#', v: '#' }); i++; continue; }
    if (ch === '^') { tokens.push({ t: '^', v: '^' }); i++; continue; }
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
  // v3.13.19: the supported-subset ceiling is 32KB (was 2048) so real
  // scripts can enter the VM. Serialization guards still apply: single-byte
  // operand indexes, single-byte string operands and the 16-bit jump space
  // (checked by the caller); anything past a guard falls back safely.
  if (typeof source !== 'string' || source.length === 0 || source.length > 32768) return null;
  const tokens = tokenize(source);
  if (tokens === null) return null;
  // Shared parse state: the token stream and cursor are common to the root
  // program and every function body (v3.13.10); each body gets its own
  // instruction list, register file, jump labels and loop stack.
  const S = { tokens, p: 0, failed: false, fnDepth: 0 };
  const makeCtx = (isFunction) => {
    const ctx = {
      ops: [], vars: new Map(), labels: new Map(), loopExits: [],
      globals: new Map(), labelCounter: 0, functions: [],
      isFunction, returned: false,
      declared: new Set(), byValueVars: new Set(), parent: null,
    };
    ctx.globalIndex = (name) => {
      if (!ctx.globals.has(name)) ctx.globals.set(name, ctx.globals.size + 1);
      return ctx.globals.get(name);
    };
    return ctx;
  };
  const normalizeProgram = (ctx) => ({
    ops: ctx.ops.map((o) => { if (!o.ext) return o; const c2 = Object.assign({}, o); delete c2.ext; return c2; }),
    varCount: ctx.vars.size,
    globals: Array.from(ctx.globals.keys()),
    labels: ctx.labels,
    functions: ctx.functions.map((f) => ({ params: f.params, captures: f.captures || [], program: normalizeProgram(f.program) })),
  });
  let cur = makeCtx(false);
  const peek = () => tokens[S.p];
  const expect = (t) => {
    if (!S.failed) {
      if (!peek() || peek().t !== t) S.failed = true;
      else S.p++;
    }
  };
  const expectKw = (word) => {
    if (!S.failed) {
      const t = peek();
      if (!t || t.t !== 'id' || t.v !== word) S.failed = true;
      else S.p++;
    }
  };
  const newLabel = () => cur.labelCounter++;
  const newVar = (name) => {
    if (!cur.vars.has(name)) cur.vars.set(name, cur.vars.size + 1);
    return cur.vars.get(name);
  };
  // v3.13.10: function literals become nested VM programs. Each body is
  // compiled to its own instruction stream; the emitted source later wraps
  // it in a real closure running a nested interpreter, so VM functions are
  // indistinguishable from host functions on the value stack.
  function parseFunctionLiteral(selfName, opts) {
    if (S.failed) return;
    // v3.13.24: opts carries method-definition context. kwConsumed marks
    // that the statement handler already ate the 'function' keyword;
    // implicitSelf prepends the hidden 'self' parameter of a colon method.
    if (!(opts && opts.kwConsumed)) S.p++; // 'function'
    expect('(');
    if (S.failed) return;
    const params = (opts && opts.implicitSelf) ? ['self'] : [];
    if (peek() && peek().t === ')') { S.p++; }
    else {
      for (;;) {
        const t = peek();
        if (!t || t.t !== 'id' || KEYWORDS.has(t.v)) { S.failed = true; return; }
        params.push(t.v);
        S.p++;
        if (params.length > 32) { S.failed = true; return; }
        if (peek() && peek().t === ',') { S.p++; continue; }
        expect(')');
        if (S.failed) return;
        break;
      }
    }
    if (S.fnDepth >= 3 || cur.functions.length >= 16) { S.failed = true; return; }
    S.fnDepth++;
    const saved = cur;
    const sub = makeCtx(true);
    sub.parent = saved;
    for (const name of params) { sub.vars.set(name, sub.vars.size + 1); sub.declared.add(name); }
    cur = sub;
    parseBlock(['end']);
    cur = saved;
    S.fnDepth--;
    if (S.failed) return;
    expectKw('end');
    if (S.failed) return;
    if (sub.ops.length === 0 || sub.vars.size > 250 || sub.globals.size > 200) { S.failed = true; return; }
    // v3.13.42: closures that reference parent locals are captured instead
    // of rejected. The name stays in the globals table but the emitted
    // factory maps it to a parent register-file read at CALL time
    // (regAccess -> nvr[idx] / nv.fv[idx]), which is exactly Lua's
    // upvalue-by-reference semantics: reads AND writes through the closure
    // see the parent's live register slot. Self-recursion (v3.13.21) is now
    // just the generic case of this mechanism — no new opcodes, no emission
    // changes.
    const inv = new Map(Array.from(sub.vars, ([k3, v3]) => [v3, k3]));
    const referenced = new Set();
    (function collectRefs(c) {
      for (const g of c.globals.keys()) referenced.add(g);
      for (const op of c.ops) { if (op.ext) { const nm = inv.get(op.idx); if (nm) referenced.add(nm); } }
      for (const fnDef of c.functions) collectRefs(fnDef.program);
    })(sub);
    const captures = [];
    for (const g of referenced) {
      let depth = 0;
      for (let ctx = saved; ctx; ctx = ctx.parent, depth++) {
        if (!ctx.vars.has(g)) continue;
        const idx = ctx.vars.get(g);
        if (depth === 0) {
          const byValue = ctx.byValueVars.has(idx);
          captures.push(byValue ? { name: g, idx, byValue: true } : { name: g, idx });
        } else {
          captures.push({ name: g, chained: true, viaIdx: saved.globalIndex(g) });
        }
        break;
      }
    }
    const liveCaps = new Map();
    for (const c of captures) if (!c.byValue) liveCaps.set(c.name, c);
    if (liveCaps.size > 0) {
      for (const op of sub.ops) {
        if (op.op !== 'STORE_VAR' || !op.ext) continue;
        const nm = inv.get(op.idx);
        if (nm && liveCaps.has(nm)) { op.op = 'SET_GLOBAL'; op.idx = sub.globalIndex(nm); }
      }
    }
    sub.ops.push({ op: 'HALT' });
    saved.functions.push({ params: params.length, captures, program: sub });
    saved.ops.push({ op: 'MAKE_FUNCTION', fnIndex: saved.functions.length - 1 });
  }
  // v3.13.8: '(' expr (',' expr)* ')' — up to 32 arguments per call.
  function parseArgs() {
    expect('(');
    if (S.failed) return 0;
    if (peek() && peek().t === ')') { S.p++; return 0; }
    let count = 0;
    for (;;) {
      parseAndOr();
      if (S.failed) return 0;
      count++;
      if (count > 32) { S.failed = true; return 0; }
      if (peek() && peek().t === ',') { S.p++; continue; }
      expect(')');
      return S.failed ? 0 : count;
    }
  }
  // v3.13.20: table constructors. The table is pushed first (MAKE_TABLE),
  // then every entry is written through DUP / key / value / SET_PROP, so the
  // table stays as a single stack value afterwards and the evaluation order
  // matches Lua (entries left to right). Positional entries use the parse-
  // time counter as an explicit numeric key (max 255 per constructor);
  // anything unsupported inside a constructor fails the whole program and
  // falls back to the normal pipeline.
  function parseTableConstructor() {
    if (S.failed) return;
    S.p++; // '{'
    cur.ops.push({ op: 'MAKE_TABLE' });
    let positional = 0;
    if (peek() && peek().t !== '}') {
      for (;;) {
        const t = peek();
        if (!t) { S.failed = true; return; }
        if (t.t === '[') {
          // [key] = value
          S.p++;
          cur.ops.push({ op: 'DUP' });
          parseAndOr();
          expect(']');
          expect('=');
          if (S.failed) return;
          parseAndOr();
          if (S.failed) return;
          cur.ops.push({ op: 'SET_PROP' });
        } else if (t.t === 'id' && tokens[S.p + 1] && tokens[S.p + 1].t === '=') {
          // name = value
          const keyName = t.v;
          if (KEYWORDS.has(keyName)) { S.failed = true; return; }
          S.p += 2;
          cur.ops.push({ op: 'DUP' });
          cur.ops.push({ op: 'PUSH_STRING', text: keyName });
          parseAndOr();
          if (S.failed) return;
          cur.ops.push({ op: 'SET_PROP' });
        } else {
          // positional value
          positional++;
          if (positional > 255) { S.failed = true; return; }
          cur.ops.push({ op: 'DUP' });
          cur.ops.push({ op: 'PUSH_NUMBER', text: String(positional) });
          parseAndOr();
          if (S.failed) return;
          cur.ops.push({ op: 'SET_PROP' });
        }
        const sep = peek();
        if (sep && (sep.t === ',' || sep.t === ';')) {
          S.p++;
          if (peek() && peek().t === '}') break;
          continue;
        }
        break;
      }
    }
    expect('}');
  }
  function parsePrimary() {
    if (S.failed) return;
    const tok = peek();
    if (!tok) { S.failed = true; return; }
    if (tok.t === 'num') {
      // v3.13.19: length-prefixed operands are one byte; oversized literals
      // fall back to the normal pipeline instead of failing the build.
      if (tok.v.length > 255) { S.failed = true; return; }
      cur.ops.push({ op: 'PUSH_NUMBER', text: tok.v }); S.p++;
    } else if (tok.t === 'str') {
      const strBytes = Buffer.byteLength(tok.v, 'utf8');
      if (strBytes === 0 || strBytes > 255) { S.failed = true; return; }
      cur.ops.push({ op: 'PUSH_STRING', text: tok.v }); S.p++;
    }
    else if (tok.t === '(') { S.p++; parseAndOr(); expect(')'); }
    else if (tok.t === '{') { parseTableConstructor(); }
    else if (tok.t === 'id') {
      if (tok.v === 'function') { parseFunctionLiteral(); }
      else if (tok.v === 'true') { cur.ops.push({ op: 'PUSH_TRUE' }); S.p++; }
      else if (tok.v === 'false') { cur.ops.push({ op: 'PUSH_FALSE' }); S.p++; }
      else if (tok.v === 'nil') { cur.ops.push({ op: 'PUSH_NIL' }); S.p++; }
      else if (cur.vars.has(tok.v)) { cur.ops.push({ op: 'LOAD_VAR', idx: cur.vars.get(tok.v) }); S.p++; }
      else { cur.ops.push({ op: 'GET_GLOBAL', idx: cur.globalIndex(tok.v) }); S.p++; }
    } else { S.failed = true; return; }
    while (!S.failed && peek()) {
      if (peek().t === '.') {
        const nameTok = tokens[S.p + 1];
        if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { S.failed = true; return; }
        cur.ops.push({ op: 'PUSH_STRING', text: nameTok.v });
        cur.ops.push({ op: 'GET_PROP' });
        S.p += 2;
      } else if (peek().t === ':') {
        const nameTok = tokens[S.p + 1];
        if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { S.failed = true; return; }
        cur.ops.push({ op: 'DUP' });
        cur.ops.push({ op: 'PUSH_STRING', text: nameTok.v });
        cur.ops.push({ op: 'GET_PROP' });
        S.p += 2;
        const count = parseArgs();
        if (S.failed) return;
        cur.ops.push({ op: 'CALL_METHOD', count });
      } else if (peek().t === '[') {
        // v3.13.21: computed index read t[k]. GET_PROP consumes the key and
        // replaces the object slot with the indexed value (no DUP needed),
        // so chains like m[1][1].tag and cfg.list[2]:Connect() work inline.
        S.p++;
        parseAndOr();
        expect(']');
        if (S.failed) return;
        cur.ops.push({ op: 'GET_PROP' });
      } else if (peek().t === '(') {
        const count = parseArgs();
        if (S.failed) return;
        cur.ops.push({ op: 'CALL', count });
      } else break;
    }
  }
  function parseUnary() {
    if (S.failed) return;
    if (peek() && peek().t === '-') {
      S.p++;
      cur.ops.push({ op: 'PUSH_NUMBER', text: '0' });
      parseUnary();
      cur.ops.push({ op: 'SUB' });
      return;
    }
    if (peek() && peek().t === '#') {
      // v3.13.20: length operator #t
      S.p++;
      parseUnary();
      cur.ops.push({ op: 'LEN' });
      return;
    }
    if (peek() && peek().t === 'id' && peek().v === 'not') {
      S.p++;
      parseUnary();
      cur.ops.push({ op: 'NOT' });
      return;
    }
    // v3.13.40: exponent ^ — right-associative, binding tighter than
    // unary exactly like Lua: -2^2 == -(2^2) and 2^-3 both parse right.
    parsePower();
  }
  function parsePower() {
    parsePrimary();
    if (!S.failed && peek() && peek().t === '^') {
      S.p++;
      parseUnary();
      cur.ops.push({ op: 'POW' });
    }
  }
  function parseMul() {
    parseUnary();
    while (!S.failed && peek() && (peek().t === '*' || peek().t === '/' || peek().t === '%')) {
      const kind = peek().t;
      S.p++;
      parseUnary();
      cur.ops.push({ op: kind === '*' ? 'MUL' : kind === '/' ? 'DIV' : 'MOD' });
    }
  }
  function parseAdd() {
    parseMul();
    while (!S.failed && peek() && (peek().t === '+' || peek().t === '-')) {
      const kind = peek().t;
      S.p++;
      parseMul();
      cur.ops.push({ op: kind === '+' ? 'ADD' : 'SUB' });
    }
  }
  function parseConcat() {
    parseAdd();
    while (!S.failed && peek() && peek().t === '..') {
      S.p++;
      parseAdd();
      cur.ops.push({ op: 'CONCAT' });
    }
  }
  function parseComparison() {
    parseConcat();
    while (!S.failed && peek() && ['==', '~=', '<', '>', '<=', '>='].includes(peek().t)) {
      const kind = peek().t;
      S.p++;
      parseConcat();
      cur.ops.push({ op: kind === '==' ? 'EQ' : kind === '~=' ? 'NE' : kind === '<' ? 'LT' : kind === '<=' ? 'LE' : kind === '>' ? 'GT' : 'GE' });
    }
  }
  function parseAndOr() {
    parseComparison();
    while (!S.failed && peek() && peek().t === 'id' && (peek().v === 'and' || peek().v === 'or')) {
      const kw = peek().v;
      S.p++;
      parseComparison();
      cur.ops.push({ op: kw === 'and' ? 'AND' : 'OR' });
    }
  }
  function store(name) {
    if (!cur.declared.has(name)) { cur.ops.push({ op: 'STORE_VAR', idx: newVar(name), ext: true }); return; }
    cur.ops.push({ op: 'STORE_VAR', idx: newVar(name) });
  }
  function parseBlock(terminators) {
    while (!S.failed && S.p < tokens.length) {
      const t = peek();
      if (t && t.t === 'id' && terminators.includes(t.v)) return;
      // v3.13.21: RETURN-last is enforced per block. The flag must not leak
      // out of a finished nested block, otherwise `if c then return end
      // more_statements` fails to compile (latent bug unmasked by the CI
      // pipefail fix).
      cur.returned = false;
      parseStatement();
      if (S.failed) return;
      // A RETURN must be the last statement of its block, like Lua. The end
      // of the chunk (EOF) counts as a valid terminator for the top level.
      if (cur.returned) {
        const t2 = peek();
        if (t2 && (t2.t !== 'id' || !terminators.includes(t2.v))) S.failed = true;
        return;
      }
    }
  }
  function parseIf() {
    S.p++;
    const exitLabels = [];
    for (;;) {
      parseAndOr();
      if (S.failed) return;
      const falseLabel = newLabel();
      cur.ops.push({ op: 'JMP_IF_FALSE', label: falseLabel });
      // v3.13.21: the 'then' separator was never consumed (latent bug
      // unmasked by the honest CI): every if statement failed to compile,
      // so any script with control flow silently fell back to the plain
      // pipeline.
      expectKw('then');
      if (S.failed) return;
      parseBlock(['elseif', 'else', 'end']);
      if (S.failed) return;
      const exitLabel = newLabel();
      exitLabels.push(exitLabel);
      cur.ops.push({ op: 'JMP', label: exitLabel });
      cur.labels.set(falseLabel, cur.ops.length);
      const t = peek();
      if (t && t.t === 'id' && t.v === 'elseif') { S.p++; continue; }
      if (t && t.t === 'id' && t.v === 'else') {
        S.p++;
        parseBlock(['end']);
        if (S.failed) return;
      }
      expectKw('end');
      if (S.failed) return;
      for (const el of exitLabels) cur.labels.set(el, cur.ops.length);
      // The nested block's RETURN ended ITS block, not this one.
      cur.returned = false;
      return;
    }
  }
  function parseWhile() {
    S.p++;
    const condLabel = newLabel();
    const exitLabel = newLabel();
    cur.labels.set(condLabel, cur.ops.length);
    parseAndOr();
    if (S.failed) return;
    cur.ops.push({ op: 'JMP_IF_FALSE', label: exitLabel });
    expectKw('do');
    if (S.failed) return;
    cur.loopExits.push(exitLabel);
    parseBlock(['end']);
    cur.loopExits.pop();
    if (S.failed) return;
    cur.ops.push({ op: 'JMP', label: condLabel });
    cur.labels.set(exitLabel, cur.ops.length);
    expectKw('end');
    // The loop body's RETURN ended ITS block, not this one.
    cur.returned = false;
  }
  // v3.13.23: repeat ... until cond. The body always runs first and the
  // loop repeats while the condition is false — the exact inverse of a
  // while loop, so it needs no new opcode: the condition is evaluated
  // after the body and a single JMP_IF_FALSE jumps back on false. break
  // binds to the loop's exit label like while/for, and the body block
  // terminates on 'until' instead of 'end' (Lua's repeat scoping, where
  // the condition can read body locals, falls out of the flat register
  // file naturally).
  function parseRepeat() {
    S.p++;
    const bodyLabel = newLabel();
    const exitLabel = newLabel();
    cur.labels.set(bodyLabel, cur.ops.length);
    cur.loopExits.push(exitLabel);
    parseBlock(['until']);
    cur.loopExits.pop();
    if (S.failed) return;
    expectKw('until');
    if (S.failed) return;
    parseAndOr();
    if (S.failed) return;
    cur.ops.push({ op: 'JMP_IF_FALSE', label: bodyLabel });
    cur.labels.set(exitLabel, cur.ops.length);
    // The loop body's RETURN ended ITS block, not this one.
    cur.returned = false;
  }
  // v3.13.24: method definitions. function a.b:c(...) end is sugar for
  // a.b.c = function(self, ...) ... end, so it needs no new opcodes: the
  // object chain is evaluated first (LOAD_VAR/GET_GLOBAL then GET_PROP per
  // non-final name), the final name is pushed as the SET_PROP key, the body
  // compiles through the existing function-literal machinery with the
  // implicit 'self' parameter, and SET_PROP stores the closure. A leading
  // colon binds self to the root object; a colon may only appear once.
  function parseMethodDef() {
    S.p++; // 'function'
    const rootTok = peek();
    if (!rootTok || rootTok.t !== 'id' || KEYWORDS.has(rootTok.v)) { S.failed = true; return; }
    if (cur.vars.has(rootTok.v)) cur.ops.push({ op: 'LOAD_VAR', idx: cur.vars.get(rootTok.v) });
    else cur.ops.push({ op: 'GET_GLOBAL', idx: cur.globalIndex(rootTok.v) });
    S.p++;
    let keyName = null;
    let isMethod = false;
    for (;;) {
      const t = peek();
      if (t && t.t === '.') {
        const nt = tokens[S.p + 1];
        if (!nt || nt.t !== 'id' || KEYWORDS.has(nt.v)) { S.failed = true; return; }
        if (keyName !== null) { cur.ops.push({ op: 'PUSH_STRING', text: keyName }); cur.ops.push({ op: 'GET_PROP' }); }
        keyName = nt.v;
        S.p += 2;
      } else if (t && t.t === ':') {
        const nt = tokens[S.p + 1];
        if (!nt || nt.t !== 'id' || KEYWORDS.has(nt.v) || isMethod) { S.failed = true; return; }
        if (keyName !== null) { cur.ops.push({ op: 'PUSH_STRING', text: keyName }); cur.ops.push({ op: 'GET_PROP' }); }
        keyName = nt.v;
        isMethod = true;
        S.p += 2;
        break;
      } else break;
    }
    if (keyName === null) { S.failed = true; return; }
    cur.ops.push({ op: 'PUSH_STRING', text: keyName });
    parseFunctionLiteral(undefined, { implicitSelf: isMethod, kwConsumed: true });
    if (S.failed) return;
    cur.ops.push({ op: 'SET_PROP' });
  }
  // v3.13.22: generic for `for k, v in pairs(t) do ... end`. The iterator
  // triple (func, state, control) is evaluated once into three hidden
  // register slots; FOR_IN steps it each pass, stores the results into the
  // user variables and masked-jumps to the exit label when the first
  // result is nil. The LAST explist expression may end in a call: that CALL
  // (or CALL_METHOD) is widened to CALL_TUPLE so pairs(t)/ipairs(t) push
  // all three iterator values instead of only the first return.
  function parseForInBody(names) {
    let exprs = 0;
    parseAndOr();
    if (S.failed) return;
    exprs++;
    while (peek() && peek().t === ',') {
      if (exprs >= 3) { S.failed = true; return; }
      S.p++;
      parseAndOr();
      if (S.failed) return;
      exprs++;
    }
    // v3.13.22.1 (E92 fix): the iterator triple must land on the stack as
    // EXACTLY three values (f, s, c) before the three STORE_VAR pops below.
    // A single call expression already contributes all three through
    // CALL_TUPLE, so it must NOT be padded — the previous unconditional
    // padding left five values and the stores popped three nils, leaving
    // the iterator function nil ("attempt to call a nil value"). Forms
    // without a call only support 2-3 plain expressions (`next, t`):
    // generalized iteration (`for x in t`) cannot be represented without
    // the host's __iter/array semantics, so it fails and falls back.
    const last = cur.ops[cur.ops.length - 1];
    if (last && (last.op === 'CALL' || last.op === 'CALL_METHOD')) {
      if (exprs !== 1) { S.failed = true; return; }
      last.op = 'CALL_TUPLE';
    } else {
      if (exprs === 1) { S.failed = true; return; }
      while (exprs < 3) { cur.ops.push({ op: 'PUSH_NIL' }); exprs++; }
    }
    expectKw('do');
    if (S.failed) return;
    const base = '__forin_' + cur.labelCounter++;
    const itF = newVar(base + '_f');
    const itS = newVar(base + '_s');
    const itC = newVar(base + '_c');
    const kv = newVar(names[0]);
    const vv = names[1] ? newVar(names[1]) : 0;
    const wv = names[2] ? newVar(names[2]) : 0;
    cur.declared.add(names[0]);
    if (names[1]) cur.declared.add(names[1]);
    if (names[2]) cur.declared.add(names[2]);
    cur.ops.push({ op: 'STORE_VAR', idx: itC });
    cur.ops.push({ op: 'STORE_VAR', idx: itS });
    cur.ops.push({ op: 'STORE_VAR', idx: itF });
    const loopLabel = newLabel();
    const exitLabel = newLabel();
    cur.labels.set(loopLabel, cur.ops.length);
    cur.ops.push({ op: 'FOR_IN', k: kv, v: vv, w: wv, itF, itS, itC, label: exitLabel });
    cur.loopExits.push(exitLabel);
    parseBlock(['end']);
    cur.loopExits.pop();
    if (S.failed) return;
    cur.ops.push({ op: 'JMP', label: loopLabel });
    cur.labels.set(exitLabel, cur.ops.length);
    expectKw('end');
    // The loop body's RETURN ended ITS block, not this one.
    cur.returned = false;
  }
  function parseFor() {
    S.p++;
    const nameTok = peek();
    if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { S.failed = true; return; }
    S.p++;
    const t = peek();
    if (t && (t.t === ',' || (t.t === 'id' && t.v === 'in'))) {
      const names = [nameTok.v];
      while (peek() && peek().t === ',') {
        S.p++;
        const nt = peek();
        if (!nt || nt.t !== 'id' || KEYWORDS.has(nt.v) || names.length >= 3) { S.failed = true; return; }
        names.push(nt.v);
        S.p++;
      }
      expectKw('in');
      if (S.failed) return;
      parseForInBody(names);
      return;
    }
    expect('=');
    if (S.failed) return;
    parseAndOr();
    expect(',');
    if (S.failed) return;
    parseAndOr();
    if (S.failed) return;
    if (peek() && peek().t === ',') { S.p++; parseAndOr(); if (S.failed) return; }
    else cur.ops.push({ op: 'PUSH_NUMBER', text: '1' });
    expectKw('do');
    if (S.failed) return;
    const base = '__for_' + nameTok.v + '_' + cur.labelCounter++;
    const counterVar = newVar(base + '_i');
    const limitVar = newVar(base + '_limit');
    const stepVar = newVar(base + '_step');
    const userVar = newVar(nameTok.v);
    cur.declared.add(nameTok.v);
    cur.byValueVars.add(userVar);
    cur.ops.push({ op: 'STORE_VAR', idx: stepVar });
    cur.ops.push({ op: 'STORE_VAR', idx: limitVar });
    cur.ops.push({ op: 'STORE_VAR', idx: counterVar });
    const condLabel = newLabel();
    const exitLabel = newLabel();
    cur.labels.set(condLabel, cur.ops.length);
    cur.ops.push({ op: 'LOAD_VAR', idx: stepVar });
    cur.ops.push({ op: 'PUSH_NUMBER', text: '0' });
    cur.ops.push({ op: 'GE' });
    cur.ops.push({ op: 'LOAD_VAR', idx: counterVar });
    cur.ops.push({ op: 'LOAD_VAR', idx: limitVar });
    cur.ops.push({ op: 'LE' });
    cur.ops.push({ op: 'AND' });
    cur.ops.push({ op: 'LOAD_VAR', idx: stepVar });
    cur.ops.push({ op: 'PUSH_NUMBER', text: '0' });
    cur.ops.push({ op: 'LT' });
    cur.ops.push({ op: 'LOAD_VAR', idx: counterVar });
    cur.ops.push({ op: 'LOAD_VAR', idx: limitVar });
    cur.ops.push({ op: 'GE' });
    cur.ops.push({ op: 'AND' });
    cur.ops.push({ op: 'OR' });
    cur.ops.push({ op: 'JMP_IF_FALSE', label: exitLabel });
    cur.ops.push({ op: 'LOAD_VAR', idx: counterVar });
    cur.ops.push({ op: 'STORE_VAR', idx: userVar });
    cur.loopExits.push(exitLabel);
    parseBlock(['end']);
    cur.loopExits.pop();
    if (S.failed) return;
    cur.ops.push({ op: 'LOAD_VAR', idx: counterVar });
    cur.ops.push({ op: 'LOAD_VAR', idx: stepVar });
    cur.ops.push({ op: 'ADD' });
    cur.ops.push({ op: 'STORE_VAR', idx: counterVar });
    cur.ops.push({ op: 'JMP', label: condLabel });
    cur.labels.set(exitLabel, cur.ops.length);
    expectKw('end');
    // The loop body's RETURN ended ITS block, not this one.
    cur.returned = false;
  }
  // v3.13.21: statement-level lookahead for indexed assignments. Walks a
  // prefix-access chain (mixed '.' / '[' with balanced brackets) and only
  // claims the statement when the chain contains an index and terminates at
  // '='; pure '.' chains keep the existing handler below, and anything
  // else (call statements, expression reads) falls through to parsePrimary.
  function isIndexAssignAhead() {
    let q = S.p + 1;
    let hasIndex = false;
    for (;;) {
      const a = tokens[q];
      if (a && a.t === '.' && tokens[q + 1] && tokens[q + 1].t === 'id') { q += 2; continue; }
      if (a && a.t === '[') {
        hasIndex = true;
        let depth = 0;
        while (tokens[q]) {
          if (tokens[q].t === '[') { depth++; q++; continue; }
          if (tokens[q].t === ']') { depth--; q++; if (depth === 0) break; continue; }
          q++;
        }
        if (depth !== 0) return false;
        continue;
      }
      return !!(a && a.t === '=' && hasIndex);
    }
  }
  // v3.13.21: t[k] = v and mixed chains (t.a[k] = v, m[1][1].tag = v).
  // Every non-final accessor resolves through GET_PROP; the final object
  // and key stay on the stack and SET_PROP pops obj/key/value in Lua's
  // __newindex order. Keywords can never be assignment roots.
  function parseIndexAssign(rootName) {
    if (KEYWORDS.has(rootName)) { S.failed = true; return; }
    if (cur.vars.has(rootName)) cur.ops.push({ op: 'LOAD_VAR', idx: cur.vars.get(rootName) });
    else cur.ops.push({ op: 'GET_GLOBAL', idx: cur.globalIndex(rootName) });
    S.p++;
    for (;;) {
      const t = peek();
      if (!t) { S.failed = true; return; }
      if (t.t === '.') {
        const nameTok = tokens[S.p + 1];
        if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { S.failed = true; return; }
        cur.ops.push({ op: 'PUSH_STRING', text: nameTok.v });
        S.p += 2;
      } else if (t.t === '[') {
        S.p++;
        parseAndOr();
        expect(']');
        if (S.failed) return;
      } else { S.failed = true; return; }
      const nxt = peek();
      if (nxt && (nxt.t === '.' || nxt.t === '[')) { cur.ops.push({ op: 'GET_PROP' }); continue; }
      expect('=');
      if (S.failed) return;
      parseAndOr();
      if (S.failed) return;
      cur.ops.push({ op: 'SET_PROP' });
      return;
    }
  }
  // v3.13.36: compound-assignment lookahead. Walks a prefix-access chain
  // (mixed '.' / '[' with balanced brackets) and claims the statement only
  // when the chain terminates at a compound operator; plain 'a op= b'
  // claims directly. Pure '=' / index assignments keep their own handlers.
  function isCompoundAhead() {
    let q = S.p + 1;
    for (;;) {
      const a = tokens[q];
      if (a && a.t === '.' && tokens[q + 1] && tokens[q + 1].t === 'id') { q += 2; continue; }
      if (a && a.t === '[') {
        let depth = 0;
        while (tokens[q]) {
          if (tokens[q].t === '[') { depth++; q++; continue; }
          if (tokens[q].t === ']') { depth--; q++; if (depth === 0) break; continue; }
          q++;
        }
        if (depth !== 0) return false;
        continue;
      }
      return !!(a && COMPOUND_OPS[a.t] !== undefined);
    }
  }
  // v3.13.36: desugar 'target op= rhs' into read-modify-write with the
  // existing opcode set. Plain variables reuse LOAD_VAR/GET_GLOBAL +
  // STORE_VAR; accessor chains park the final object and key in hidden
  // register slots so the [obj, key, value] SET_PROP shape is preserved.
  function parseCompoundAssign() {
    const rootTok = peek();
    if (!rootTok || rootTok.t !== 'id' || KEYWORDS.has(rootTok.v)) { S.failed = true; return; }
    if (cur.vars.has(rootTok.v)) cur.ops.push({ op: 'LOAD_VAR', idx: cur.vars.get(rootTok.v) });
    else cur.ops.push({ op: 'GET_GLOBAL', idx: cur.globalIndex(rootTok.v) });
    S.p++;
    const first = peek();
    if (first && COMPOUND_OPS[first.t] !== undefined) {
      // Plain variable: read-modify-write directly through STORE_VAR.
      S.p++;
      parseAndOr();
      if (S.failed) return;
      cur.ops.push({ op: COMPOUND_OPS[first.t] });
      // v3.13.42.1: an undeclared target is an upvalue/global write - tag it
      // ext so MAKE_FUNCTION can rewrite it to SET_GLOBAL for captures.
      const cmpIdx = newVar(rootTok.v);
      cur.ops.push(cur.declared.has(rootTok.v) ? { op: 'STORE_VAR', idx: cmpIdx } : { op: 'STORE_VAR', idx: cmpIdx, ext: true });
      return;
    }
    if (!first || (first.t !== '.' && first.t !== '[')) { S.failed = true; return; }
    const base = '__cmp_' + cur.labelCounter++;
    const itObj = newVar(base + '_o');
    const itKey = newVar(base + '_k');
    const itRes = newVar(base + '_r');
    for (;;) {
      const t = peek();
      if (!t) { S.failed = true; return; }
      if (t.t === '.') {
        const nt = tokens[S.p + 1];
        if (!nt || nt.t !== 'id' || KEYWORDS.has(nt.v)) { S.failed = true; return; }
        const nxt = tokens[S.p + 2];
        if (nxt && COMPOUND_OPS[nxt.t] !== undefined) {
          S.p += 2;
          cur.ops.push({ op: 'STORE_VAR', idx: itObj });
          cur.ops.push({ op: 'PUSH_STRING', text: nt.v });
          cur.ops.push({ op: 'STORE_VAR', idx: itKey });
          cur.ops.push({ op: 'LOAD_VAR', idx: itObj });
          cur.ops.push({ op: 'PUSH_STRING', text: nt.v });
          cur.ops.push({ op: 'GET_PROP' });
          S.p++;
          parseAndOr();
          if (S.failed) return;
          cur.ops.push({ op: COMPOUND_OPS[nxt.t] });
          cur.ops.push({ op: 'STORE_VAR', idx: itRes });
          cur.ops.push({ op: 'LOAD_VAR', idx: itObj });
          cur.ops.push({ op: 'LOAD_VAR', idx: itKey });
          cur.ops.push({ op: 'LOAD_VAR', idx: itRes });
          cur.ops.push({ op: 'SET_PROP' });
          return;
        }
        cur.ops.push({ op: 'PUSH_STRING', text: nt.v });
        cur.ops.push({ op: 'GET_PROP' });
        S.p += 2;
      } else if (t.t === '[') {
        S.p++;
        parseAndOr();
        expect(']');
        if (S.failed) return;
        const nxt = peek();
        if (nxt && COMPOUND_OPS[nxt.t] !== undefined) {
          // Stack holds [obj, key]: park both in hidden slots, rewrite.
          cur.ops.push({ op: 'STORE_VAR', idx: itKey });
          cur.ops.push({ op: 'STORE_VAR', idx: itObj });
          cur.ops.push({ op: 'LOAD_VAR', idx: itObj });
          cur.ops.push({ op: 'LOAD_VAR', idx: itKey });
          cur.ops.push({ op: 'GET_PROP' });
          S.p++;
          parseAndOr();
          if (S.failed) return;
          cur.ops.push({ op: COMPOUND_OPS[nxt.t] });
          cur.ops.push({ op: 'STORE_VAR', idx: itRes });
          cur.ops.push({ op: 'LOAD_VAR', idx: itObj });
          cur.ops.push({ op: 'LOAD_VAR', idx: itKey });
          cur.ops.push({ op: 'LOAD_VAR', idx: itRes });
          cur.ops.push({ op: 'SET_PROP' });
          return;
        }
        cur.ops.push({ op: 'GET_PROP' });
      } else { S.failed = true; return; }
    }
  }
  function parseStatement() {
    if (S.failed) return;
    const tok = peek();
    if (!tok) { S.failed = true; return; }
    if (tok.t === ';') { S.p++; return; }
    if (tok.t !== 'id') { S.failed = true; return; }
    if (tok.v === 'if') { parseIf(); return; }
    if (tok.v === 'while') { parseWhile(); return; }
    if (tok.v === 'repeat') { parseRepeat(); return; }
    if (tok.v === 'function' && tokens[S.p + 1] && tokens[S.p + 1].t === 'id' && !KEYWORDS.has(tokens[S.p + 1].v)) { parseMethodDef(); return; }
    if (tok.v === 'for') { parseFor(); return; }
    if (tok.v === 'break') {
      S.p++;
      const exitLabel = cur.loopExits[cur.loopExits.length - 1];
      if (!exitLabel) { S.failed = true; return; }
      cur.ops.push({ op: 'JMP', label: exitLabel });
      return;
    }
    if (tok.v === 'return') {
      // v3.13.21: top-level early-exit `return` is legal in a Luau chunk and
      // very common in real scripts (`if not ok then return end`). The VM
      // chunk now returns the value like a function does.
      S.p++;
      const t = peek();
      if (!t || (t.t === 'id' && ['end', 'elseif', 'else'].includes(t.v))) {
        cur.ops.push({ op: 'PUSH_NIL' });
      } else {
        parseAndOr();
        if (S.failed) return;
      }
      cur.ops.push({ op: 'RETURN' });
      cur.returned = true;
      return;
    }
    if (tok.v === 'local') {
      const t1 = tokens[S.p + 1];
      if (t1 && t1.t === 'id' && t1.v === 'function') {
        const nameTok = tokens[S.p + 2];
        if (!nameTok || nameTok.t !== 'id' || KEYWORDS.has(nameTok.v)) { S.failed = true; return; }
        S.p += 2;
        // Pre-register the function name so a self-recursive body resolves
        // to this register slot instead of the globals table (v3.13.21).
        newVar(nameTok.v);
        cur.declared.add(nameTok.v);
        parseFunctionLiteral(nameTok.v);
        if (S.failed) return;
        store(nameTok.v);
        return;
      }
      // v3.13.37: multiple locals (local a, b = x, y) and bare declarations
      // (local x) desugar onto the existing opcode set. Every expression is
      // evaluated into a hidden temp register first and the stores run
      // afterwards, so swap shapes (local a, b = b, a) match Lua exactly.
      // Fewer expressions than names pad with nil like Lua; more
      // expressions fail the program and fall back to the normal pipeline.
      if (!t1 || t1.t !== 'id' || t1.v === 'local' || t1.v === 'print' || KEYWORDS.has(t1.v)) { S.failed = true; return; }
      const localNames = [];
      let lq = S.p + 1;
      for (;;) {
        const la = tokens[lq];
        if (la && la.t === 'id' && la.v !== 'local' && la.v !== 'print' && !KEYWORDS.has(la.v)) {
          localNames.push(la.v);
          lq++;
          if (tokens[lq] && tokens[lq].t === ',') { lq++; continue; }
        }
        break;
      }
      const localHasEq = !!(tokens[lq] && tokens[lq].t === '=');
      if (localNames.length === 1 && localHasEq) {
        S.p = lq + 1;
        parseAndOr();
        if (S.failed) return;
        cur.declared.add(t1.v);
        store(t1.v);
        return;
      }
      if (localNames.length === 0 || localNames.length > 8 || (localNames.length > 1 && !localHasEq)) { S.failed = true; return; }
      S.p = localHasEq ? lq + 1 : lq;
      if (!localHasEq) {
        for (const ln of localNames) { cur.declared.add(ln); cur.ops.push({ op: 'PUSH_NIL' }); cur.ops.push({ op: 'STORE_VAR', idx: newVar(ln) }); }
        return;
      }
      // v3.13.37.1: temps must be NAME strings (store() maps them through
      // newVar); the first push accidentally stored newVar indices as names
      // so every target read back nil.
      const tempName = (prefix) => { let nm; do { nm = prefix + (cur.labelCounter++); } while (cur.vars.has(nm)); cur.declared.add(nm); return nm; };
      const localTemps = localNames.map(() => tempName('__ml_'));
      for (const ln of localNames) cur.declared.add(ln);
      let lei = 0;
      for (;;) {
        parseAndOr();
        if (S.failed) return;
        store(localTemps[lei]); lei++;
        if (lei >= localNames.length) {
          if (peek() && peek().t === ',') { S.failed = true; return; }
          break;
        }
        if (peek() && peek().t === ',') { S.p++; continue; }
        while (lei < localNames.length) { cur.ops.push({ op: 'PUSH_NIL' }); store(localTemps[lei]); lei++; }
        break;
      }
      for (let lni = 0; lni < localNames.length; lni++) {
        cur.ops.push({ op: 'LOAD_VAR', idx: newVar(localTemps[lni]) });
        store(localNames[lni]);
      }
      return;
    }
    if (tok.v === 'print') {
      // v3.13.21: print(a, b, ...) is a plain call to the global print —
      // identical semantics to Lua (one line, tab-separated, all arguments
      // evaluated before the call). This lifts the old single-argument
      // limit that silently excluded most real scripts from the VM.
      S.p++;
      cur.ops.push({ op: 'GET_GLOBAL', idx: cur.globalIndex('print') });
      const count = parseArgs();
      if (S.failed) return;
      cur.ops.push({ op: 'CALL', count });
      cur.ops.push({ op: 'POP' });
      return;
    }
    if (tokens[S.p + 1] && isCompoundAhead()) {
      parseCompoundAssign();
      return;
    }
    if (tokens[S.p + 1] && (tokens[S.p + 1].t === '[' || tokens[S.p + 1].t === '.') && isIndexAssignAhead()) {
      parseIndexAssign(tok.v);
      return;
    }
    if (tokens[S.p + 1] && tokens[S.p + 1].t === '.') {
      let q = S.p + 1;
      let chainOk = true;
      while (tokens[q] && tokens[q].t === '.') {
        if (tokens[q + 1] && tokens[q + 1].t === 'id') q += 2;
        else { chainOk = false; break; }
      }
      if (chainOk && tokens[q] && tokens[q].t === '=') {
        if (cur.vars.has(tok.v)) cur.ops.push({ op: 'LOAD_VAR', idx: cur.vars.get(tok.v) });
        else cur.ops.push({ op: 'GET_GLOBAL', idx: cur.globalIndex(tok.v) });
        S.p++;
        let lastName = null;
        while (!S.failed && peek() && peek().t === '.') {
          const nameTok = tokens[S.p + 1];
          if (!nameTok || nameTok.t !== 'id') { S.failed = true; break; }
          if (lastName !== null) {
            cur.ops.push({ op: 'PUSH_STRING', text: lastName });
            cur.ops.push({ op: 'GET_PROP' });
          }
          lastName = nameTok.v;
          S.p += 2;
        }
        if (S.failed || lastName === null) return;
        cur.ops.push({ op: 'PUSH_STRING', text: lastName });
        expect('=');
        if (S.failed) return;
        parseAndOr();
        if (S.failed) return;
        cur.ops.push({ op: 'SET_PROP' });
        return;
      }
    }
    // v3.13.37: multiple assignment (a, b = x, y) over plain names. All
    // expressions land in hidden temps before any store runs, so swaps
    // (a, b = b, a) match Lua; extra expressions beyond the names fail
    // and fall back to the normal pipeline.
    if (tokens[S.p + 1] && tokens[S.p + 1].t === ',') {
      const assignNames = [tok.v];
      let aq = S.p + 1;
      let assignOk = true;
      for (;;) {
        if (tokens[aq] && tokens[aq].t === ',') {
          const an = tokens[aq + 1];
          if (an && an.t === 'id' && an.v !== 'local' && an.v !== 'print' && !KEYWORDS.has(an.v)) { assignNames.push(an.v); aq += 2; continue; }
          assignOk = false; break;
        }
        break;
      }
      if (assignOk && tokens[aq] && tokens[aq].t === '=' && assignNames.length >= 2 && assignNames.length <= 8) {
        S.p = aq + 1;
        const tempName = (prefix) => { let nm; do { nm = prefix + (cur.labelCounter++); } while (cur.vars.has(nm)); cur.declared.add(nm); return nm; };
        const assignTemps = assignNames.map(() => tempName('__ma_'));
        let aei = 0;
        for (;;) {
          parseAndOr();
          if (S.failed) return;
          store(assignTemps[aei]); aei++;
          if (aei >= assignNames.length) {
            if (peek() && peek().t === ',') { S.failed = true; return; }
            break;
          }
          if (peek() && peek().t === ',') { S.p++; continue; }
          while (aei < assignNames.length) { cur.ops.push({ op: 'PUSH_NIL' }); store(assignTemps[aei]); aei++; }
          break;
        }
        for (let ani = 0; ani < assignNames.length; ani++) {
          cur.ops.push({ op: 'LOAD_VAR', idx: newVar(assignTemps[ani]) });
          store(assignNames[ani]);
        }
        return;
      }
      // not a plain multi-assignment (e.g. a call shape) - fall through
    }
    if (tokens[S.p + 1] && tokens[S.p + 1].t === '=') {
      S.p++;
      expect('=');
      if (S.failed) return;
      parseAndOr();
      if (S.failed) return;
      store(tok.v);
      return;
    }
    parsePrimary();
    if (S.failed) return;
    const last = cur.ops[cur.ops.length - 1];
    if (!last || (last.op !== 'CALL' && last.op !== 'CALL_METHOD')) { S.failed = true; return; }
    cur.ops.push({ op: 'POP' });
  }
  parseBlock([]);
  if (S.failed || cur.ops.length === 0 || cur.vars.size > 250 || cur.globals.size > 200) return null;
  cur.ops.push({ op: 'HALT' });
  return normalizeProgram(cur);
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
  // v3.13.38: decoy opcode arms raised from 2-6 to 6-14 per build, so the
  // dispatch trees carry far more decoy arms than real opcodes.
  const decoyCount = 6 + gen.randomInt(0, 9);
  const decoys = pool.slice(OPS.length, OPS.length + decoyCount);
  // v3.13.16: the rolling-mask seed comes from a per-build ARX-style circuit
  // (add/xor/rotate chain) instead of being embedded as a visible literal.
  const start = gen.randomBytes(4).readUInt32LE(0);
  const steps = [];
  let value = start;
  const stepCount = 6 + gen.randomInt(0, 7);
  for (let i = 0; i < stepCount; i++) {
    const kind = gen.randomInt(0, 3);
    if (kind === 0) {
      const c = gen.randomBytes(4).readUInt32LE(0);
      value = (value + c) >>> 0;
      steps.push({ op: 'add', c });
    } else if (kind === 1) {
      const c = gen.randomBytes(4).readUInt32LE(0);
      value = (value ^ c) >>> 0;
      steps.push({ op: 'xor', c });
    } else {
      const r = 1 + gen.randomInt(0, 30);
      value = ((value << r) | (value >>> (32 - r))) >>> 0;
      steps.push({ op: 'rot', r });
    }
  }

  // v3.13.31 (double rolling morph): a second independent stream layer.
  // Its seed flows through its own ARX circuit and its LCG has its own
  // odd multiplier (<2^21, exact in doubles) and addend, so every byte of
  // the program is masked by BOTH position-dependent chains — the same
  // source byte encodes differently at every position and both layers
  // must be emulated in lockstep to recover anything.
  const mStart = gen.randomBytes(4).readUInt32LE(0);
  const mSteps = [];
  let mValue = mStart;
  const mCount = 6 + gen.randomInt(0, 7);
  for (let i = 0; i < mCount; i++) {
    const kind = gen.randomInt(0, 3);
    if (kind === 0) { const c = gen.randomBytes(4).readUInt32LE(0); mValue = (mValue + c) >>> 0; mSteps.push({ op: 'add', c }); }
    else if (kind === 1) { const c = gen.randomBytes(4).readUInt32LE(0); mValue = (mValue ^ c) >>> 0; mSteps.push({ op: 'xor', c }); }
    else { const r = 1 + gen.randomInt(0, 30); mValue = ((mValue << r) | (mValue >>> (32 - r))) >>> 0; mSteps.push({ op: 'rot', r }); }
  }
  let morphA = 1 + 2 * gen.randomInt(0, 524287);
  if (morphA === 1664525) morphA = 1664527;
  const morphC = gen.randomBytes(4).readUInt32LE(0);
  const padV = 2 + gen.randomInt(0, 9);
  const maskV = 1 + gen.randomInt(0, 254);
  // v3.13.38 (ARX): per-build 1..7 byte rotation for the stream decode.
  const rotA = 1 + gen.randomInt(0, 6);
  return { opcode, decoys, mask: maskV, maskSeed: value, maskCircuit: { start, steps }, morphSeed: mValue, morphCircuit: { start: mStart, steps: mSteps }, morphA, morphC, rotA, pad: padV };
}

function instrSize(instr) {
  // v3.13.21: PUSH operands are opcode + 1 length byte + data — the length
  // byte was missing from this size, so every jump offset after the first
  // PUSH pointed mid-instruction (E91, latent since v3.13.9 behind the CI
  // green lie).
  if (instr.op === 'PUSH_NUMBER' || instr.op === 'PUSH_STRING') return 2 + Buffer.from(instr.text, 'utf8').length;
  if (instr.op === 'JMP' || instr.op === 'JMP_IF_FALSE') return 3;
    if (instr.op === 'FOR_IN') return 9;
  if (instr.op === 'LOAD_VAR' || instr.op === 'STORE_VAR' || instr.op === 'GET_GLOBAL' || instr.op === 'SET_GLOBAL' || instr.op === 'CALL' || instr.op === 'CALL_METHOD' || instr.op === 'CALL_TUPLE' || instr.op === 'MAKE_FUNCTION') return 2;
  return 1;
}

function serializeProgram(program, profile, opRot = 0, regRot = 0) {
  // v3.13.30 (per-function streams): every VM program (root and each
  // function body) rotates its opcode values in 1..255 and its register
  // indexes in 1..250 with its own build-drawn constants; the emitted
  // interpreter decodes both before use, so no two programs in one build
  // share an operand encoding and no universal decoder falls out of one
  // program.
  const rotOp = (v) => v === 0 ? 0 : ((v - 1 + opRot) % 255) + 1;
  const regEnc = (v) => v === 0 ? 0 : ((v - 1 + regRot) % 250) + 1;
  const labels = program.labels instanceof Map ? program.labels : new Map();
  const offsets = [];
  let pc = 0;
  for (const instr of program.ops) {
    offsets.push(pc);
    pc += instrSize(instr);
  }
  const bytes = [];
  let maskState = profile.maskSeed >>> 0;
  let morphState = (profile.morphSeed || 0) >>> 0;
  // v3.13.38 (ARX stream): the byte combiner is no longer xor-only. Encode
  // is the exact inverse of the emitted decode: xor the morph byte, add the
  // mask byte, then rotate right by the per-build rotA. A decoder must
  // emulate add/rotate/xor in lockstep with both rolling chains - plain
  // GF(2) linearity no longer recovers anything.
  const rotA = profile.rotA || 5;
  const enc = (values) => { for (const value of values) { maskState = (Math.imul(maskState, 1664525) + 1013904223) >>> 0; morphState = (Math.imul(morphState, profile.morphA || 1664527) + (profile.morphC || 0)) >>> 0; const t = ((value ^ (morphState & 255)) + (maskState & 255)) & 255; bytes.push(((t >>> rotA) | (t << (8 - rotA))) & 255); } };
  for (let k = 0; k < program.ops.length; k++) {
    const instr = program.ops[k];
    enc([rotOp(profile.opcode[instr.op])]);
    if (instr.op === 'PUSH_NUMBER' || instr.op === 'PUSH_STRING') {
      const data = Buffer.from(instr.text, 'utf8');
      if (data.length === 0 || data.length > 255) throw new Error('VM constant out of range');
      enc([data.length]);
      enc(data);
    } else if (instr.op === 'LOAD_VAR' || instr.op === 'STORE_VAR') enc([regEnc(instr.idx)]);
    else if (instr.op === 'GET_GLOBAL' || instr.op === 'SET_GLOBAL') enc([instr.idx]);
    else if (instr.op === 'CALL' || instr.op === 'CALL_METHOD' || instr.op === 'CALL_TUPLE') enc([instr.count]);
    else if (instr.op === 'MAKE_FUNCTION') enc([instr.fnIndex]);
    else if (instr.op === 'JMP' || instr.op === 'JMP_IF_FALSE') {
      const target = offsets[labels.get(instr.label)];
      if (target === undefined) throw new Error('unknown VM jump label');
      enc([target & 255, Math.floor(target / 256)]);
    } else if (instr.op === 'FOR_IN') {
      const target = offsets[labels.get(instr.label)];
      if (target === undefined) throw new Error('unknown VM jump label');
      enc([regEnc(instr.itF), regEnc(instr.itS), regEnc(instr.itC), regEnc(instr.k), regEnc(instr.v || 0), regEnc(instr.w || 0), target & 255, Math.floor(target / 256)]);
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

// v3.13.10: funcDefs carries the compiled function bodies ({params, program})
// of the program being emitted; funcOpts marks that this emission is itself a
// function body ({paramCount}), which binds varargs into the register file and
// returns through the RETURN opcode instead of falling off the end.
// v3.13.26: the dispatch is a per-build randomized binary comparison tree
// instead of a flat if/elseif chain. Real arms and decoy arms are sorted by
// opcode and split at randomized midpoints, so each build exposes a unique
// nested shape that cannot be pattern-matched statically like the old flat
// chain. Decoy opcodes now carry verbatim copies of randomly chosen real
// arms instead of a visible error, so a static analysis can no longer tell
// a decoy from a real opcode by body shape or arm count. Semantics are
// unchanged: every real opcode keeps exactly one arm, any other byte still
// raises the same invalid-instruction error, and no new locals are declared,
// so the trace-resistant locals-count invariants hold.
function emitDispatchTree(readExpr, bodies, dispatch, profile, canaryGen, errMsg) {
  // v3.13.30 (opaque dispatch): the whole comparison space passes through a
  // per-tree bijective transform (xor key or additive key, drawn per tree)
  // and the tree sorts in that transformed space, so neither the leaf
  // equalities nor the interior thresholds expose a raw opcode value and the
  // opcode map cannot be recovered from the dispatch shape.
  const xorStyle = rng.randomInt(0, 2) === 0;
  const opKey = 1 + rng.randomInt(0, 254);
  const transform = (code) => xorStyle ? (code ^ opKey) : ((code + opKey) & 255);
  const probe = xorStyle ? 'bit32.bxor(' + readExpr + ',' + opKey + ')' : '((' + readExpr + '+' + opKey + ')%256)';
  const items = [];
  for (const op of dispatch) items.push({ code: transform(profile.opcode[op]), body: bodies[op] });
  // v3.13.29 (canary opcodes): every decoy arm keeps a verbatim copy of a
  // real arm (v3.13.26, indistinguishable shape) followed by a per-build
  // fake key-recovery step over random masked constants: plausible
  // "sensitive data" that never executes on a valid stream but draws
  // static decoders into non-existent key material.
  for (const decoy of profile.decoys) {
    const base = bodies[dispatch[rng.randomInt(0, dispatch.length - 1)]];
    items.push({ code: transform(decoy), body: canaryGen ? canaryGen() + ' ' + base : base });
  }
  items.sort((a, b) => a.code - b.code);
  const emitRange = (lo, hi) => {
    if (hi - lo === 1) {
      return 'if ' + probe + '==' + items[lo].code + ' then ' + items[lo].body + ' else error(' + errMsg + ',0) end';
    }
    const window = Math.max(1, (hi - lo) >> 2);
    const base = lo + ((hi - lo) >> 1);
    const split = Math.max(lo + 1, Math.min(hi - 1, base + rng.randomInt(0, 2 * window + 1) - window));
    return 'if ' + probe + '<=' + items[split - 1].code + ' then ' + emitRange(lo, split) + ' else ' + emitRange(split, hi) + ' end';
  };
  return emitRange(0, items.length);
}

function emitVmSource(bytecode, profile, varCount, traceResistant, globalNames, funcDefs, funcOpts, opRot = 0, regRot = 0, setterExprs = null) {
  const defs = funcDefs || [];
  // v3.13.31: emitted morph-chain constants (string fragments spliced into
  // the generated Luau); fallbacks keep hand-built profiles consistent with
  // serializeProgram.
  const MA = String(profile.morphA || 1664527), MC = String(profile.morphC || 0);
  // v3.13.38 (ARX): per-build rotate amount, in lockstep with
  // serializeProgram's encode-side rotation. The decode chain per byte is
  // rotate-left -> subtract the mask byte -> xor the morph byte.
  const RA = String(profile.rotA || 5), RAc = String(8 - (profile.rotA || 5));
  // v3.13.39 (E91 stealth): the invalid-instruction error text no longer
  // ships as a plaintext literal. The message is rebuilt once per emitted
  // program from per-build opaque byte expressions (a random xor or add
  // split per byte) and stored as one extra entry next to the globals
  // table, so every dispatch leaf references a table field instead of a
  // readable string while the raised text stays byte-identical. No new
  // locals: the trace-resistant budget stays at exactly 5.
  const e91Bytes = Array.from(Buffer.from('E91: invalid VM instruction', 'utf8'), (b) => {
    const k = rng.randomInt(0, 255);
    return rng.randomInt(0, 2) === 0 ? 'bit32.bxor(' + (b ^ k) + ',' + k + ')' : '((' + ((b + k) % 256) + '+' + ((256 - k) % 256) + ')%256)';
  });
  const e91Expr = 'string.char(' + e91Bytes.join(',') + ')';
  const e91Idx = (globalNames || []).length + 1;
  const e91Entries = (globalNames || []).map((g, i) => '[' + (i + 1) + ']=' + g);
  const e91Globals = e91Entries.join(',') + (e91Entries.length ? ',' : '') + '[' + e91Idx + ']=' + e91Expr;
  const names = freshNames((traceResistant ? 40 : 27) + defs.length);
  const nb = names[0], nm = names[1], npc = names[2], nst = names[3], nsp = names[4];
  const nvr = names[5], nrb = names[6], nop = names[7], nlen = names[8], ns = names[9];
  const nk = names[10], nx = names[11], ny = names[12], ne = names[13], nz = names[14];
  const na = names[15], nfu = names[16], nrs = names[17], nob = names[18];
  const nrv = names[19], nfnt = names[20], nap = names[21], nak = names[22];
  // v3.13.15 (bytecode scatter): the program never ships as one contiguous
  // escaped blob. It is cut into random pieces, decoy pieces of plausible
  // length are mixed in, and everything is stored in a shuffled index table;
  // the interpreter rebuilds the real string through table.concat at runtime.
  // A dumper must resolve the index chain instead of reading one literal.
  const escLit = (buf) => '"' + Array.from(buf, (b) => '\\' + String(b).padStart(3, '0')).join('') + '"';
  const pieceTarget = 2 + rng.randomInt(0, 3);
  const cuts = new Set();
  while (cuts.size < pieceTarget - 1 && cuts.size < bytecode.length - 1) cuts.add(1 + rng.randomInt(0, Math.max(0, bytecode.length - 2)));
  const bounds = [0, ...Array.from(cuts).sort((a, b) => a - b), bytecode.length];
  const realPieces = [];
  for (let i = 0; i + 1 < bounds.length; i++) realPieces.push(bytecode.subarray(bounds[i], bounds[i + 1]));
  const decoyPieces = [];
  // v3.13.38: decoy scatter pieces raised from 1-4 to 2-7 per build.
  for (let i = 0, n = 2 + rng.randomInt(0, 5); i < n; i++) decoyPieces.push(rng.randomBytes(16 + rng.randomInt(0, 112)));
  // v3.13.31 (data camouflage): numeric decoy arrays are mixed into the
  // scatter table next to the string pieces — plausible coordinate/weight
  // tables the interpreter never reads, so the table loses the
  // "escaped strings only" fingerprint that pointed straight at bytecode
  // storage.
  const numericDecoys = [];
  for (let i = 0, n = 1 + rng.randomInt(0, 2); i < n; i++) {
    const row = [];
    for (let j = 0, m = 3 + rng.randomInt(0, 5); j < m; j++) row.push((1 + rng.randomInt(0, 4095)) / (1 + rng.randomInt(0, 63)));
    numericDecoys.push(row);
  }
  // v3.13.21: the concat order must follow the ORIGINAL piece order, not the
  // shuffled table order. Each real piece is tagged with its index and its
  // slot is read back per index after the shuffle. The previous code listed
  // slots in shuffled iteration order, which probabilistically reordered
  // the bytecode (E91: invalid VM instruction on randomVM builds — hidden
  // until the CI pipefail fix made test failures visible).
  const entries = realPieces.map((p, idx) => ({ p, real: true, idx })).concat(decoyPieces.map((p) => ({ p, real: false }))).concat(numericDecoys.map((r) => ({ numeric: r })));
  for (let i = entries.length - 1; i > 0; i--) {
    const j = rng.randomInt(0, i + 1);
    const t = entries[i];
    entries[i] = entries[j];
    entries[j] = t;
  }
  const slotOfPiece = new Map();
  entries.forEach((e, i) => { if (e.real) slotOfPiece.set(e.idx, i + 1); });
  const realSlots = realPieces.map((_, idx) => slotOfPiece.get(idx));
  const npz = names[(traceResistant ? 35 : 23) + defs.length];
  // v3.13.31: nm2 = morph circuit local; nm3 = the runtime morph local
  // (non-trace-resistant only — TR keeps it in the state table).
  const nm2 = names[(traceResistant ? 39 : 25) + defs.length];
  const nm3 = traceResistant ? nm2 : names[26 + defs.length];
  const ngsName = traceResistant ? names[35 + defs.length] : names[24];
  const ngsStmts = (setterExprs || []).map((s2, i2) => (s2 ? ngsName + '[' + (i2 + 1) + ']=' + s2 + ' ' : '')).join('');
  // v3.13.30 (lazy pieces): every real piece ships with a second per-build
  // affine byte mask (seed + index*mul, drawn per piece) on top of the
  // interpreter's rolling mask. The reader resolves the containing piece
  // inline per byte and unmasks both layers at read time, so the masked
  // program never materializes as one contiguous string in memory and a
  // dumper only ever sees shuffled, doubly-masked fragments.
  const pieceMasks = realPieces.map(() => ({ seed: rng.randomInt(1, 255), mul: rng.randomInt(1, 255) }));
  const pieceCum = [];
  let pieceAcc = 0;
  for (const piece of realPieces) { pieceCum.push(pieceAcc); pieceAcc += piece.length; }
  const maskedLit = (piece, k) => {
    const m = pieceMasks[k];
    return '"' + Array.from(piece, (b, j) => '\\' + String((b + ((m.seed + j * m.mul) & 255)) & 255).padStart(3, '0')).join('') + '"';
  };
  const scatterTable = 'local ' + npz + '={' + entries.map((e, i) => '[' + (i + 1) + ']=' + (e.real ? maskedLit(e.p, e.idx) : (e.numeric ? '{' + e.numeric.join(',') + '}' : escLit(e.p)))).join(',') + '} ';
  // v3.13.31 (post-run wipe): every scatter slot is blanked when the
  // program halts or returns, so a dump taken after the run sees empty
  // strings instead of the masked pieces.
  const wipeScatter = entries.map((_, i) => npz + '[' + (i + 1) + ']=\'\'').join(' ');
  // Each branch yields byte+256 (always truthy) so the and/or chain cannot
  // misroute on a zero byte; the +256 is subtracted back by the wrapper.
  const pieceExpr = (p) => {
    const parts = realPieces.map((piece, k) => {
      const pos = '(' + p + '-' + pieceCum[k] + ')';
      const branch = '((string.byte(' + npz + '[' + realSlots[k] + '],' + pos + ')-bit32.band(' + pieceMasks[k].seed + '+(' + pos + '-1)*' + pieceMasks[k].mul + ',255))%256)+256';
      return k === realPieces.length - 1 ? branch : p + '<=' + (pieceCum[k] + piece.length) + ' and ' + branch;
    });
    return '((' + parts.join(' or ') + ')-256)';
  };
  // v3.13.16 (mask circuit): the rolling-mask seed is no longer a visible
  // literal. It is derived at runtime by a per-build ARX-style circuit
  // (add/xor/rotate chain over random constants, 6-12 steps). The same
  // circuit is evaluated at build time, so a static decoder must emulate
  // the whole circuit before it can unmask a single byte.
  let maskInit = String(profile.maskSeed >>> 0);
  let circuitCode = '';
  if (profile.maskCircuit) {
    const nmv = names[(traceResistant ? 36 : 24) + defs.length];
    const parts = ['local ' + nmv + '=' + profile.maskCircuit.start];
    for (const step of profile.maskCircuit.steps) {
      if (step.op === 'add') parts.push(nmv + '=(' + nmv + '+' + step.c + ')%4294967296');
      else if (step.op === 'xor') parts.push(nmv + '=bit32.bxor(' + nmv + ',' + step.c + ')');
      else parts.push(nmv + '=bit32.bor(bit32.lshift(' + nmv + ',' + step.r + '),bit32.rshift(' + nmv + ',32-' + step.r + '))');
    }
    circuitCode = parts.join(' ') + ' ';
    maskInit = nmv;
  }
  // v3.13.31: the morph seed gets its own ARX circuit, emitted next to the
  // mask circuit. Fallback to a plain literal for hand-built profiles.
  let morphInit = String(profile.morphSeed >>> 0);
  if (profile.morphCircuit) {
    const parts2 = ['local ' + nm2 + '=' + profile.morphCircuit.start];
    for (const step of profile.morphCircuit.steps) {
      if (step.op === 'add') parts2.push(nm2 + '=(' + nm2 + '+' + step.c + ')%4294967296');
      else if (step.op === 'xor') parts2.push(nm2 + '=bit32.bxor(' + nm2 + ',' + step.c + ')');
      else parts2.push(nm2 + '=bit32.bor(bit32.lshift(' + nm2 + ',' + step.r + '),bit32.rshift(' + nm2 + ',32-' + step.r + '))');
    }
    circuitCode = circuitCode + parts2.join(' ') + ' ';
    morphInit = nm2;
  }
  const dispatch = OPS.slice();
  for (let i = dispatch.length - 1; i > 0; i--) {
    const j = rng.randomInt(0, i + 1);
    const t = dispatch[i];
    dispatch[i] = dispatch[j];
    dispatch[j] = t;
  }
  // v3.13.10: each function body becomes a real closure running its own
  // nested interpreter with the same per-build opcode profile. VM functions
  // are therefore ordinary host values: they can be passed as arguments,
  // stored in tables and called from CALL/CALL_METHOD.
  const factories = defs.map((fd, i) => {
    // A self-recursive function body resolves its own name through the
    // parent register file slot that receives the closure right after
    // MAKE_FUNCTION (see parseFunctionLiteral); every other global keeps
    // its literal name. Both are emitted as table-value expressions.
    const caps = new Map(), byVal = new Map(), chain = new Map();
    for (const c of (fd.captures || [])) {
      if (c.chained) chain.set(c.name, c.viaIdx);
      else if (c.byValue) byVal.set(c.name, c.idx);
      else caps.set(c.name, c.idx);
    }
    const regAccess = (idx) => (traceResistant ? names[0] + '.' + names[18] + '[' + idx + ']' : names[5] + '[' + idx + ']');
    const envExpr = traceResistant ? names[0] + '.' + names[25] : names[13];
    const globalExprs = (fd.program.globals || []).map((g) => {
      if (caps.has(g)) return '{[1]=function() return ' + regAccess(caps.get(g)) + ' end,[2]=true}';
      if (byVal.has(g)) return '{[1]=(' + regAccess(byVal.get(g)) + ')}';
      if (chain.has(g)) return '{[1]=function() local ce=' + envExpr + '[' + chain.get(g) + '] if type(ce)=="table" then if ce[2] then return ce[1]() end return ce[1] end return ce end,[2]=true}';
      return g;
    });
    const childSetters = (fd.program.globals || []).map((g) => {
      if (caps.has(g)) return 'function(v) ' + regAccess(caps.get(g)) + '=v end';
      if (chain.has(g)) return 'function(v) ' + ngsName + '[' + chain.get(g) + '](v) end';
      return null;
    });
    // v3.13.30: each function body draws its own opcode/register rotations,
    // so no two programs in one build share an operand encoding.
    const rotF = rng.randomInt(0, 254);
    const regRotF = rng.randomInt(0, 249);
    const sub = emitVmSource(serializeProgram(fd.program, profile, rotF, regRotF), profile, fd.program.varCount, traceResistant, globalExprs, fd.program.functions, { paramCount: fd.params }, rotF, regRotF, childSetters);
    return 'local function ' + names[(traceResistant ? 35 : 23) + i] + '(...) ' + sub + ' end ';
  });
  const factoryTable = defs.length === 0 ? '' : (traceResistant ? '' : 'local ' + nfnt + '={' + defs.map((_, i) => '[' + (i + 1) + ']=' + names[(23) + i]).join(',') + '} ');
  if (traceResistant) {
    const nv = nb, nr = nrb;
    const fb = names[13], fm = names[14], fp = names[15], fst = names[16], fs = names[17], fv = names[18], fn = names[19], ft = names[20], fk = names[21], fx = names[22], fy = names[23], fo = names[24], fe = names[25], fz = names[26];
    const fa = names[27], nfc = names[28], nfr = names[29], nfo = names[30];
    const frv = names[31], ffn = names[32], fap = names[33], fak = names[34];
    // v3.13.21: Luau for-loop counters must be plain local names — a dotted
    // `for nv.x=1,n do` is a syntax error ("Expected 'in'"). The jump-mask
    // resync below therefore uses a dedicated bare scratch local.
    const fsc = names[37 + defs.length];
    // v3.13.22.2 (E95/E96): multi-return scratch (iterator tuples). The
    // tuple is captured through table.pack into ONE state-table field —
    // never a multi-target assignment from a multi-return call and never
    // bare locals — so the trace-resistant interpreter keeps every piece
    // of runtime state inside the single state table (exactly four `local`
    // statements) and the emitted chunk stays on bytecode shapes the
    // runtime engine already executes for CALL. E96: the runtime engine
    // mis-evaluates call arguments that are double-indirection register
    // reads (fv[fvIdx](fv[sIdx], fv[cIdx])) inside the huge TR dispatch
    // chain — the iterator received nil and failed with "table expected,
    // got nil". v3.13.22.3 (E97): the REAL root cause was never the call
    // shape — the TR reader keeps its decode scratch in the nv.fx
    // state field (it cannot afford a fifth local), so EVERY operand
    // read clobbers nv.fx. FOR_IN held the state slot index in fx
    // across six further nr() reads; fx ended up holding the exit
    // label's high byte and fv[fx] was nil — next(nil, control) died
    // with "invalid argument #1 (table expected, got nil)". The FOR_IN
    // body therefore never touches fx: operands ride
    // fa/ft/fy/nfc/nfr/nfo/fz/fo and the call materializes only the
    // iterator function (CALL shape: field func + GETTABLE args in
    // argument position, both proven by the TR runtime bisect).
    // fsc/ftp indexes also shift with defs.length so they cannot
    // collide with the mask-circuit variable (nmv) in builds that
    // carry VM functions (latent TR + function + jump collision).
    const ftp = names[38 + defs.length];
    const V = (f) => nv + '.' + f;
    const regDec = (x) => '(((' + x + '-1-' + regRot + ')%250)+1)';
    const pushBody = (store) => V(fn) + '=' + nr + '() ' + V(ft) + '="" ' + V(fk) + '=0 while ' + V(fk) + '<' + V(fn) + ' do ' + V(fk) + '=' + V(fk) + '+1 ' + V(fm) + '=(' + V(fm) + '*1664525+1013904223)%4294967296 ' + V(nm2) + '=(' + V(nm2) + '*' + MA + '+' + MC + ')%4294967296 ' + V(ft) + '=' + V(ft) + '..string.char(bit32.bxor(((bit32.band(bit32.bor(bit32.lshift(' + pieceExpr(V(fp) + '+' + V(fk) + '-1') + ',' + RA + '),bit32.rshift(' + pieceExpr(V(fp) + '+' + V(fk) + '-1') + ',' + RAc + ')),255)-bit32.band(' + V(fm) + ',255))%256),bit32.band(' + V(nm2) + ',255))) end ' + V(fp) + '=' + V(fp) + '+' + V(fn) + ' ' + V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=' + store;
    const bodies = {
      PUSH_NUMBER: pushBody('tonumber(' + V(ft) + ')'),
      PUSH_STRING: pushBody(V(ft)),
      LOAD_VAR: V(fx) + '=' + nr + '() ' + V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=' + V(fv) + '[' + regDec(V(fx)) + ']',
      STORE_VAR: V(fx) + '=' + nr + '() ' + V(fv) + '[' + regDec(V(fx)) + ']=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1',
      PRINT: V(fx) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 print(' + V(fx) + ')',
      GET_GLOBAL: V(fx) + '=' + nr + '() ' + V(fs) + '=' + V(fs) + '+1 ' + V(fy) + '=' + V(fe) + '[' + V(fx) + '] if type(' + V(fy) + ')=="table" then if ' + V(fy) + '[2] then ' + V(fy) + '=' + V(fy) + '[1]() else ' + V(fy) + '=' + V(fy) + '[1] end end ' + V(fst) + '[' + V(fs) + ']=' + V(fy),
      SET_GLOBAL: V(fx) + '=' + nr + '() ' + V(frv) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + ngsName + '[' + V(fx) + '](V(frv))',
      GET_PROP: V(fx) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fy) + '=' + V(fst) + '[' + V(fs) + '-1] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=' + V(fy) + '[' + V(fx) + ']',
      SET_PROP: V(fz) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fx) + '=' + V(fst) + '[' + V(fs) + '-1] ' + V(fy) + '=' + V(fst) + '[' + V(fs) + '-2] ' + V(fs) + '=' + V(fs) + '-3 ' + V(fy) + '[' + V(fx) + ']=' + V(fz),
      HALT: wipeScatter + ' break',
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
      JMP: V(fa) + '=' + nr + '() ' + V(nfc) + '=' + nr + '() ' + V(fp) + '=' + V(fa) + '+' + V(nfc) + '*256+1 ' + V(fm) + '=' + maskInit + ' for ' + fsc + '=1,' + V(fp) + '-1 do ' + V(fm) + '=(' + V(fm) + '*1664525+1013904223)%4294967296 end ' + V(nm2) + '=' + morphInit + ' for ' + fsc + '=1,' + V(fp) + '-1 do ' + V(nm2) + '=(' + V(nm2) + '*' + MA + '+' + MC + ')%4294967296 end',
      JMP_IF_FALSE: V(fa) + '=' + nr + '() ' + V(nfc) + '=' + nr + '() ' + V(nfr) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 if not ' + V(nfr) + ' then ' + V(fp) + '=' + V(fa) + '+' + V(nfc) + '*256+1 ' + V(fm) + '=' + maskInit + ' for ' + fsc + '=1,' + V(fp) + '-1 do ' + V(fm) + '=(' + V(fm) + '*1664525+1013904223)%4294967296 end ' + V(nm2) + '=' + morphInit + ' for ' + fsc + '=1,' + V(fp) + '-1 do ' + V(nm2) + '=(' + V(nm2) + '*' + MA + '+' + MC + ')%4294967296 end end',
      MAKE_FUNCTION: V(fx) + '=' + nr + '() ' + V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']=' + V(ffn) + '[' + V(fx) + '+1]',
      RETURN: V(frv) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + wipeScatter + ' break',
      MAKE_TABLE: V(fs) + '=' + V(fs) + '+1 ' + V(fst) + '[' + V(fs) + ']={}',
      LEN: V(fst) + '[' + V(fs) + ']=#' + V(fst) + '[' + V(fs) + ']',
                  CALL_TUPLE: V(fa) + '=' + nr + '() ' + V(nfc) + '=' + V(fst) + '[' + V(fs) + '-' + V(fa) + '] ' + V(ftp) + '=table.pack(' + V(nfc) + '(table.unpack(' + V(fst) + ',' + V(fs) + '-' + V(fa) + '+1,' + V(fs) + '))) ' + V(fs) + '=' + V(fs) + '-' + V(fa) + '+3 ' + V(fst) + '[' + V(fs) + '-2]=' + V(ftp) + '[1] ' + V(fst) + '[' + V(fs) + '-1]=' + V(ftp) + '[2] ' + V(fst) + '[' + V(fs) + ']=' + V(ftp) + '[3]',
                              FOR_IN: V(fa) + '=' + nr + '() ' + V(ft) + '=' + nr + '() ' + V(fy) + '=' + nr + '() ' + V(nfc) + '=' + nr + '() ' + V(nfr) + '=' + nr + '() ' + V(nfo) + '=' + nr + '() ' + V(fz) + '=' + nr + '() ' + V(fo) + '=' + nr + '() ' + V(ftp) + '=' + V(fv) + '[' + regDec(V(fa)) + '] ' + V(fk) + '=table.pack(' + V(ftp) + '(' + V(fv) + '[' + regDec(V(ft)) + '],' + V(fv) + '[' + regDec(V(fy)) + '])) if ' + V(fk) + '[1]==nil then ' + V(fp) + '=' + V(fz) + '+' + V(fo) + '*256+1 ' + V(fm) + '=' + maskInit + ' for ' + fsc + '=1,' + V(fp) + '-1 do ' + V(fm) + '=(' + V(fm) + '*1664525+1013904223)%4294967296 end ' + V(nm2) + '=' + morphInit + ' for ' + fsc + '=1,' + V(fp) + '-1 do ' + V(nm2) + '=(' + V(nm2) + '*' + MA + '+' + MC + ')%4294967296 end else ' + V(fv) + '[' + regDec(V(fy)) + ']=' + V(fk) + '[1] ' + V(fv) + '[' + regDec(V(nfc)) + ']=' + V(fk) + '[1] if ' + V(nfr) + '>0 then ' + V(fv) + '[' + regDec(V(nfr)) + ']=' + V(fk) + '[2] end if ' + V(nfo) + '>0 then ' + V(fv) + '[' + regDec(V(nfo)) + ']=' + V(fk) + '[3] end end',
    };
    const symbols = { ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: '%', POW: '^', CONCAT: '..' };
    for (const op of Object.keys(symbols)) {
      bodies[op] = V(fy) + '=' + V(fst) + '[' + V(fs) + '] ' + V(fs) + '=' + V(fs) + '-1 ' + V(fst) + '[' + V(fs) + ']=' + V(fst) + '[' + V(fs) + ']' + symbols[op] + V(fy);
    }
    const trCanary = () => {
      const cKey = rng.randomBytes(4).readUInt32LE(0);
      const cSlot = 1 + rng.randomInt(0, 200);
      return V(fx) + '=bit32.band(' + cKey + '+bit32.band(' + V(fm) + ',255),255) ' + V(fv) + '[' + cSlot + ']=string.char(bit32.band(' + V(fx) + ',127))';
    };
    // v3.13.39: the dispatch leaves raise the rebuilt masked message.
    const e91Tr = V(fe) + '[' + e91Idx + ']';
    // v3.13.30 (dual-path dispatch): two independently transformed trees
    // ship in every build and the current rolling-mask state picks the path
    // per instruction, so a tracer pattern-matching one path only ever
    // sees part of the stream; both paths are semantically identical.
    const chain = 'if bit32.band(' + V(fm) + ',3)<2 then ' + emitDispatchTree(V(fo), bodies, dispatch, profile, trCanary, e91Tr) + ' else ' + emitDispatchTree(V(fo), bodies, dispatch, profile, trCanary, e91Tr) + ' end end return ' + V(frv);
    // v3.13.21: the state table is declared before the factories so a
    // self-recursive factory can read its closure from the register file
    // (nv.fv); the factory table is then assigned onto the state table.
    const stateExtra = ',' + frv + '=nil,' + nm2 + '=' + morphInit + ',' + ngsName + '={};';
    const argBind = funcOpts ? V(fap) + '=table.pack(...) ' + V(fak) + '=1 while ' + V(fak) + '<=' + funcOpts.paramCount + ' do ' + V(fv) + '[' + V(fak) + ']=' + V(fap) + '[' + V(fak) + '] ' + V(fak) + '=' + V(fak) + '+1 end ' : '';
    const fnTable = defs.length ? nv + '.' + ffn + '={' + defs.map((_, i) => '[' + (i + 1) + ']=' + names[35 + i]).join(',') + '} ' : '';
    return scatterTable + circuitCode + 'local ' + nv + '={' + fp + '=1,' + fst + '={},' + fs + '=0,' + fv + '=table.create(' + ((varCount || 0) + profile.pad) + '),' + fm + '=' + maskInit + ',' + fe + '={' + e91Globals + '}' + stateExtra + '} ' + ngsStmts + factories.join('') + fnTable + argBind + 'local function ' + nr + '() ' + V(fm) + '=(' + V(fm) + '*1664525+1013904223)%4294967296 ' + V(nm2) + '=(' + V(nm2) + '*' + MA + '+' + MC + ')%4294967296 ' + V(fx) + '=bit32.bxor(((bit32.band(bit32.bor(bit32.lshift(' + pieceExpr(V(fp)) + ',' + RA + '),bit32.rshift(' + pieceExpr(V(fp)) + ',' + RAc + ')),255)-bit32.band(' + V(fm) + ',255))%256),bit32.band(' + V(nm2) + ',255)) ' + V(fp) + '=' + V(fp) + '+1 return ' + V(fx) + ' end while true do ' + V(fo) + '=(((' + nr + '()-1-' + opRot + ')%255)+1) ' + chain;
  }
  const regDec = (x) => '(((' + x + '-1-' + regRot + ')%250)+1)';
  const bodies = {
    PUSH_NUMBER: 'local ' + nlen + '=' + nrb + '() local ' + ns + '="" for ' + nk + '=1,' + nlen + ' do ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 ' + nm3 + '=(' + nm3 + '*' + MA + '+' + MC + ')%4294967296 ' + ns + '=' + ns + '..string.char(bit32.bxor(((bit32.band(bit32.bor(bit32.lshift(' + pieceExpr(npc + '+' + nk + '-1') + ',' + RA + '),bit32.rshift(' + pieceExpr(npc + '+' + nk + '-1') + ',' + RAc + ')),255)-bit32.band(' + nm + ',255))%256),bit32.band(' + nm3 + ',255))) end ' + npc + '=' + npc + '+' + nlen + ' ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=tonumber(' + ns + ')',
    PUSH_STRING: 'local ' + nlen + '=' + nrb + '() local ' + ns + '="" for ' + nk + '=1,' + nlen + ' do ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 ' + nm3 + '=(' + nm3 + '*' + MA + '+' + MC + ')%4294967296 ' + ns + '=' + ns + '..string.char(bit32.bxor(((bit32.band(bit32.bor(bit32.lshift(' + pieceExpr(npc + '+' + nk + '-1') + ',' + RA + '),bit32.rshift(' + pieceExpr(npc + '+' + nk + '-1') + ',' + RAc + ')),255)-bit32.band(' + nm + ',255))%256),bit32.band(' + nm3 + ',255))) end ' + npc + '=' + npc + '+' + nlen + ' ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + ns,
    LOAD_VAR: 'local ' + nx + '=' + nrb + '() ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + nvr + '[' + regDec(nx) + ']',
    STORE_VAR: 'local ' + nx + '=' + nrb + '() ' + nvr + '[' + regDec(nx) + ']=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1',
    PRINT: 'local ' + nx + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 print(' + nx + ')',
    GET_GLOBAL: 'local ' + nx + '=' + nrb + '() ' + nsp + '=' + nsp + '+1 local ' + names[23] + '=' + ne + '[' + nx + '] if type(' + names[23] + ')=="table" then if ' + names[23] + '[2] then ' + names[23] + '=' + names[23] + '[1]() else ' + names[23] + '=' + names[23] + '[1] end end ' + nst + '[' + nsp + ']=' + names[23],
    SET_GLOBAL: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + ngsName + '[' + na + '](' + nfu + ')',
    GET_PROP: 'local ' + nx + '=' + nst + '[' + nsp + '] local ' + ny + '=' + nst + '[' + nsp + '-1] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=' + ny + '[' + nx + ']',
    SET_PROP: 'local ' + nz + '=' + nst + '[' + nsp + '] local ' + nx + '=' + nst + '[' + nsp + '-1] local ' + ny + '=' + nst + '[' + nsp + '-2] ' + nsp + '=' + nsp + '-3 ' + ny + '[' + nx + ']=' + nz,
    HALT: wipeScatter + ' break',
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
    JMP: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nrb + '() ' + npc + '=' + na + '+' + nfu + '*256+1 ' + nm + '=' + maskInit + ' for ' + nlen + '=1,' + npc + '-1 do ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 end ' + nm3 + '=' + morphInit + ' for ' + nlen + '=1,' + npc + '-1 do ' + nm3 + '=(' + nm3 + '*' + MA + '+' + MC + ')%4294967296 end',
    JMP_IF_FALSE: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nrb + '() local ' + nrs + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 if not ' + nrs + ' then ' + npc + '=' + na + '+' + nfu + '*256+1 ' + nm + '=' + maskInit + ' for ' + nlen + '=1,' + npc + '-1 do ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 end ' + nm3 + '=' + morphInit + ' for ' + nlen + '=1,' + npc + '-1 do ' + nm3 + '=(' + nm3 + '*' + MA + '+' + MC + ')%4294967296 end end',
    MAKE_FUNCTION: 'local ' + na + '=' + nrb + '() ' + nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']=' + nfnt + '[' + na + '+1]',
    RETURN: nrv + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + wipeScatter + ' break',
    MAKE_TABLE: nsp + '=' + nsp + '+1 ' + nst + '[' + nsp + ']={}',
    LEN: nst + '[' + nsp + ']=#' + nst + '[' + nsp + ']',
    CALL_TUPLE: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nst + '[' + nsp + '-' + na + '] local ' + nz + ',' + nrs + ',' + nob + '=' + nfu + '(table.unpack(' + nst + ',' + nsp + '-' + na + '+1,' + nsp + ')) ' + nsp + '=' + nsp + '-' + na + '+3 ' + nst + '[' + nsp + '-2]=' + nz + ' ' + nst + '[' + nsp + '-1]=' + nrs + ' ' + nst + '[' + nsp + ']=' + nob,
    FOR_IN: 'local ' + na + '=' + nrb + '() local ' + nfu + '=' + nrb + '() local ' + nrs + '=' + nrb + '() local ' + nob + '=' + nrb + '() local ' + nlen + '=' + nrb + '() local ' + ns + '=' + nrb + '() local ' + nx + '=' + nrb + '() local ' + ny + '=' + nrb + '() local ' + nz + ',' + na + ',' + nfu + '=' + nvr + '[' + regDec(na) + '](' + nvr + '[' + regDec(nfu) + '],' + nvr + '[' + regDec(nrs) + ']) if ' + nz + '==nil then ' + npc + '=' + nx + '+' + ny + '*256+1 ' + nm + '=' + maskInit + ' for ' + nrs + '=1,' + npc + '-1 do ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 end ' + nm3 + '=' + morphInit + ' for ' + nrs + '=1,' + npc + '-1 do ' + nm3 + '=(' + nm3 + '*' + MA + '+' + MC + ')%4294967296 end else ' + nvr + '[' + regDec(nrs) + ']=' + nz + ' ' + nvr + '[' + regDec(nob) + ']=' + nz + ' if ' + nlen + '>0 then ' + nvr + '[' + regDec(nlen) + ']=' + na + ' end if ' + ns + '>0 then ' + nvr + '[' + regDec(ns) + ']=' + nfu + ' end end',
  };
  const symbols = { ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: '%', POW: '^', CONCAT: '..' };
  for (const op of Object.keys(symbols)) {
    bodies[op] = 'local ' + ny + '=' + nst + '[' + nsp + '] ' + nsp + '=' + nsp + '-1 ' + nst + '[' + nsp + ']=' + nst + '[' + nsp + ']' + symbols[op] + ny;
  }
  // v3.13.39: the dispatch leaves raise the rebuilt masked message.
  const e91Nr = ne + '[' + e91Idx + ']';
  const nrCanary = () => {
    const cKey = rng.randomBytes(4).readUInt32LE(0);
    const cSlot = 1 + rng.randomInt(0, 200);
    return 'local ' + nx + '=bit32.band(' + cKey + '+bit32.band(' + nm + ',255),255) ' + nvr + '[' + cSlot + ']=string.char(bit32.band(' + nx + ',127))';
  };
  // v3.13.30 (dual-path dispatch): see the trace-resistant chain above.
  const chain = 'if bit32.band(' + nm + ',3)<2 then ' + emitDispatchTree(nop, bodies, dispatch, profile, nrCanary, e91Nr) + ' else ' + emitDispatchTree(nop, bodies, dispatch, profile, nrCanary, e91Nr) + ' end end return ' + nrv;
  const argBind = funcOpts ? 'local ' + nap + '=table.pack(...) for ' + nak + '=1,' + funcOpts.paramCount + ' do ' + nvr + '[' + nak + ']=' + nap + '[' + nak + '] end local ' + nrv + '=nil ' : '';
  // v3.13.21: locals are declared before the factories (and the factory
  // table) so a self-recursive factory can read its closure from the
  // register file slot instead of a not-yet-declared upvalue.
  return scatterTable + circuitCode + 'local ' + ne + '={' + e91Globals + '} local ' + nm + '=' + maskInit + ' local ' + nm3 + '=' + morphInit + ' local ' + npc + '=1 local ' + nst + '={} local ' + nsp + '=0 local ' + nvr + '=table.create(' + ((varCount || 0) + profile.pad) + ') local ' + nrv + '=nil ' + ngsStmts + ' + factories.join('') + factoryTable + argBind + 'local function ' + nrb + '() ' + nm + '=(' + nm + '*1664525+1013904223)%4294967296 ' + nm3 + '=(' + nm3 + '*' + MA + '+' + MC + ')%4294967296 local ' + nx + '=bit32.bxor(((bit32.band(bit32.bor(bit32.lshift(' + pieceExpr(npc) + ',' + RA + '),bit32.rshift(' + pieceExpr(npc) + ',' + RAc + ')),255)-bit32.band(' + nm + ',255))%256),bit32.band(' + nm3 + ',255)) ' + npc + '=' + npc + '+1 return ' + nx + ' end while true do local ' + nop + '=(((' + nrb + '()-1-' + opRot + ')%255)+1) ' + chain;
}

module.exports = { OPS, compileVmProgram, buildProfile, serializeProgram, emitVmSource };
