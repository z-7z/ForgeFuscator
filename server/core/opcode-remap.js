const fs = require('node:fs');
const path = require('node:path');
const { root } = require('./tools');

// v3.13.41 (bytecode opcode remap): compiled chunks ship with their
// instruction opcodes pushed through a per-build bijection of the whole
// byte range, and the engine settings carry the inverse map as decodeOp.
// A chunk dumped out of memory therefore no longer parses as standard
// Luau bytecode — decompilers read garbage opcodes. The engine decodes
// every instruction word back to the real opcode before dispatch, so the
// executed semantics, operands, aux words and the opsum integrity are
// untouched. Same idea as the randomVM opcode shuffle (v3.13.30), applied
// to the embedded Luau-VM engine's serialized chunks.

// The engine's instruction-mode table (opcode -> { mode, kmode, usesAux })
// lives in runtime/vm.lua as `local N={...}`. It is parsed here so the
// remapper and the engine can never drift apart.
let opmodeCache = null;
function loadOpmodes() {
  if (opmodeCache !== null) return opmodeCache;
  const src = fs.readFileSync(path.join(root, 'runtime/vm.lua'), 'utf8');
  const start = src.indexOf('local N={{');
  if (start < 0) throw new Error('opcode remap: opmode table not found in runtime/vm.lua');
  const end = src.indexOf('}local', start + 8);
  if (end < 0) throw new Error('opcode remap: opmode table not terminated in runtime/vm.lua');
  const table = src.slice(start + 'local N='.length, end + 1);
  const modes = [];
  const re = /\{(\d+),(\d+),(true|false)\}/g;
  let m;
  while ((m = re.exec(table)) !== null) modes.push({ mode: Number(m[1]), usesAux: m[3] === 'true' });
  // The engine defines the full Luau opcode set (~90 entries); the exact
  // count drifts with Luau versions, so only a sanity floor is checked here.
  // A missing entry would throw at remap time anyway (unknown opcode).
  if (modes.length < 80) throw new Error('opcode remap: opmode table too small: ' + modes.length);
  opmodeCache = modes;
  return opmodeCache;
}

// Fisher-Yates over the full 0..255 byte range with the build rng: a
// per-build bijection, replayable under --seed, CSPRNG when unseeded.
function shuffleOpcodes(buildRng) {
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = buildRng.randomInt(0, i);
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  return perm;
}

function invertPermutation(perm) {
  const inv = new Array(256);
  for (let i = 0; i < 256; i++) inv[perm[i]] = i;
  return inv;
}

// Rewrites every instruction word's low byte (the opcode) through perm.
// The walk mirrors the engine's deserializer exactly (bytecode version
// 14): protos are flat; a proto opens with its tail length, four header
// bytes, a bytecodeid byte and a skipped blob; instructions are u32
// words and a usesAux opcode is followed by its u32 aux slot (which must
// NOT be remapped); every proto ends at tailStart + tailLen, so the walk
// stays in lockstep without parsing the trailing sections.
function remapBytecodeOpcodes(bytes, perm) {
  const buf = Buffer.from(bytes);
  const modes = loadOpmodes();
  if (buf[0] !== 14) throw new Error('opcode remap: expected bytecode version 14, got ' + buf[0]);
  let pos = 1;
  const u8 = () => { if (pos >= buf.length) throw new Error('opcode remap: bytecode walk overran the buffer at byte ' + pos); return buf[pos++]; };
  const varint = () => { let v = 0; for (let s = 0; s < 5; s++) { const b = u8(); v += (b & 0x7f) * Math.pow(2, 7 * s); if ((b & 0x80) === 0) break; } return v; };
  const typesVersion = u8();
  const stringCount = varint();
  for (let i = 0; i < stringCount; i++) { const len = varint(); pos += len; } // length varint + string bytes, exactly like the deserializer's readstring
  if (typesVersion === 3) { let b = u8(); while (b !== 0) { varint(); b = u8(); } } // u8() throws past the buffer end, so a desynced walk fails fast instead of spinning forever
  const protoCount = varint();
  for (let p = 0; p < protoCount; p++) {
    const tailLen = varint();
    const tailStart = pos;
    u8(); u8(); u8(); u8(); // maxstacksize, numparams, nups, isvararg
    u8(); // bytecodeid (version >= 4)
    pos += varint(); // proto-private blob the deserializer skips
    const sizecode = varint();
    let auxNext = false;
    for (let i = 0; i < sizecode; i++) {
      if (auxNext) { auxNext = false; pos += 4; continue; }
      const word = buf.readUInt32LE(pos);
      const op = word & 0xff;
      const mode = modes[op];
      if (!mode) throw new Error('opcode remap: unknown opcode ' + op + ' at byte ' + pos);
      buf.writeUInt32LE(((word & 0xffffff00) | (perm[op] & 0xff)) >>> 0, pos);
      if (mode.usesAux) auxNext = true;
      pos += 4;
    }
    pos = tailStart + tailLen;
  }
  if (pos > buf.length) throw new Error('opcode remap: bytecode walk overran the buffer');
  return buf;
}

module.exports = { shuffleOpcodes, invertPermutation, remapBytecodeOpcodes };
