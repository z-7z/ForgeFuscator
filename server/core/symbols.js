const { randomInt } = require('node:crypto');

// DockFuscate symbols layer v2 — URL-safe radix-64 string encoding.
// AEAD provides integrity; this layer only provides load-time secrecy.
//
// Hardening vs v1:
//  * No literal alphabet ships: four alphabets are rebuilt at runtime by an
//    LCG-driven Fisher-Yates shuffle over the ASCII ranges -,0-9,A-Z,_,a-z.
//  * Order-dependent seeds: the per-string mask seed comes from a hidden
//    chain state (LCG advance, then xor-folded with a running hash of the
//    masked stream). Calls must decode strictly in source order.
//    IMPORTANT: encode() must be called in the same order the emitted
//    expressions appear in the final file. Use reset() to restart a sequence.
//  * Per-file random slopes (v1 always used 29).
//  * cfg carries alphabet index, slope index and decoy junk bits; the real
//    seed is never written anywhere in the file.
//  * Polymorphic emission: plain / hex cfg / literal concatenation / long
//    brackets — no single regex catches every call.
//  * decoy() produces valid chain participants that decode to junk text;
//    place them in dead code to poison static decoding attempts.

const MASK31 = 2147483648;
const LCG_A = 1664525;
const LCG_C = 1013904223;
const FNV0 = 2166136261 % MASK31; // keep every hash operand below 2^31
const POOL = ['-', '0123456789', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '_', 'abcdefghijklmnopqrstuvwxyz'].join('');

function shuffleAlphabets(seed) {
  let s = seed;
  const out = [];
  for (let k = 0; k < 4; k++) {
    const t = POOL.split('');
    for (let i = 63; i >= 1; i--) {
      s = (s * LCG_A + LCG_C) % MASK31;
      const j = s % (i + 1);
      const q = t[i]; t[i] = t[j]; t[j] = q;
    }
    out.push(t.join(''));
  }
  return out;
}

function randomName() {
  const head = 'abcdefghijklmnopqrstuvwxyz';
  const body = head + '0123456789';
  let name = head[randomInt(head.length)];
  for (let i = 0; i < 3 + randomInt(3); i++) name += body[randomInt(body.length)];
  return name;
}

function createSymbols(options = {}) {
  const name = options.name || randomName();
  const S0 = randomInt(2 ** 28);
  const C0 = randomInt(2 ** 28);
  const slopePool = [13, 17, 21, 29, 37, 41, 53, 61];
  for (let i = slopePool.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [slopePool[i], slopePool[j]] = [slopePool[j], slopePool[i]];
  }
  const slopes = slopePool.slice(0, 4);
  const alphabets = shuffleAlphabets(S0);
  let state = C0;

  function encodeBytes(bytes) {
    const alphIdx = randomInt(4);
    const slopeIdx = randomInt(4);
    const cfg = alphIdx + 4 * slopeIdx + 16 * randomInt(2 ** 16);
    state = (state * LCG_A + LCG_C) % MASK31;
    const seed = state % 256;
    const slope = slopes[slopeIdx];
    const alphabet = alphabets[alphIdx];
    let previous = seed;
    let accumulator = 0;
    let bits = 0;
    let text = '';
    let h = FNV0;
    for (let i = 0; i < bytes.length; i++) {
      const masked = bytes[i] ^ ((seed + (i + 1) * slope + previous) & 255);
      previous = masked;
      h = (h * 31 + masked) % MASK31;
      accumulator = ((accumulator << 8) | masked) >>> 0;
      bits += 8;
      while (bits >= 6) {
        bits -= 6;
        text += alphabet[(accumulator >>> bits) & 63];
      }
      accumulator &= (1 << bits) - 1;
    }
    if (bits) text += alphabet[(accumulator << (6 - bits)) & 63];
    state = ((state ^ h) >>> 0) % MASK31;
    return { text, cfg };
  }

  function emit(text, cfg) {
    const r = randomInt(100);
    const cfgText = r < 25 ? '0x' + cfg.toString(16) : String(cfg);
    let arg;
    if (text.length >= 96 && r < 55) {
      arg = '[==[' + text + ']==]';
    } else if (r >= 55 && r < 75 && text.length >= 2) {
      const cut = 1 + randomInt(text.length - 1);
      arg = '"' + text.slice(0, cut) + '".."' + text.slice(cut) + '"';
    } else {
      arg = '"' + text + '"';
    }
    return name + '(' + arg + ',' + cfgText + ')';
  }

  // Returns a Luau expression evaluating to the original bytes.
  function encode(value) {
    const { text, cfg } = encodeBytes(Buffer.from(value));
    return emit(text, cfg);
  }

  // Valid chain participant that decodes to junk printable text.
  // Emit it in dead code BEFORE the next encode() call so the chain stays
  // aligned on both sides.
  function decoy(length = 24) {
    const bytes = Buffer.alloc(length);
    for (let i = 0; i < length; i++) bytes[i] = 32 + randomInt(95);
    const { text, cfg } = encodeBytes(bytes);
    return emit(text, cfg);
  }

  function reset() {
    state = C0;
  }

  const decoder = `local ${name}
do
local S,T=${S0},table.create(64)
do local n=0
for i=45,122 do
if i==45 or (i>47 and i<58) or (i>64 and i<91) or i==95 or (i>96 and i<123) then n+=1 T[n]=i end
end
if n~=64 then error("Invalid encoded data",0) end
end
local L=table.create(4)
for k=1,4 do
local a=table.create(64)
for i=1,64 do a[i]=T[i] end
for i=64,2,-1 do
S=(S*${LCG_A}+${LCG_C})%${MASK31}
local j=S%i+1
local q=a[i]a[i]=a[j]a[j]=q
end
local l=table.create(123)
for i=1,64 do l[a[i]]=i-1 end
L[k]=l
end
local SP={${slopes.join(',')}}
local C=${C0}
${name}=function(text,cfg)
local a=cfg%4
local slope=SP[(cfg%16-a)/4+1]
C=(C*${LCG_A}+${LCG_C})%${MASK31}
local seed=C%256
local n=math.floor(#text*6/8)
local o=buffer.create(n)
local previous,acc,bits,idx=seed,0,0,0
local h=${FNV0}
for i=1,#text do
local d=L[a+1][string.byte(text,i)]
if d==nil then error("Invalid encoded data",0) end
acc=acc*64+d
bits+=6
if bits>=8 then
bits-=8
local m=math.floor(acc/2^bits)
acc%=2^bits
idx+=1
buffer.writeu8(o,idx-1,bit32.bxor(m,(seed+idx*slope+previous)%256))
previous=m
h=(h*31+m)%${MASK31}
end
end
C=bit32.bxor(C,h)%${MASK31}
return buffer.tostring(o)
end
end`;

  return { encode, decoy, reset, decoder, name, alphabets };
}

module.exports = { createSymbols };
