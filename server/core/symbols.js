const { randomInt } = require('node:crypto');

// URL-safe radix-64 representation; AEAD, not this layer, provides integrity.
function createSymbols() {
  const alphabet = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-');
  for (let i = alphabet.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [alphabet[i], alphabet[j]] = [alphabet[j], alphabet[i]];
  }
  const symbols = alphabet.join('');
  function encode(value) {
    const seed = randomInt(256);
    let previous = seed;
    let accumulator = 0;
    let bits = 0;
    let text = '';
    for (const [i, byte] of Buffer.from(value).entries()) {
      const masked = byte ^ ((seed + (i + 1) * 29 + previous) & 255);
      previous = masked;
      accumulator = (accumulator << 8) | masked;
      bits += 8;
      while (bits >= 6) {
        bits -= 6;
        text += symbols[(accumulator >>> bits) & 63];
      }
      accumulator &= (1 << bits) - 1;
    }
    if (bits) text += symbols[(accumulator << (6 - bits)) & 63];
    // Both strings contain only URL-safe ASCII; decimal escapes are unnecessary.
    return `unmask(${JSON.stringify(text)},${seed})`;
  }
  const decoder = `local function unmask(text,seed)
local alphabet=${JSON.stringify(symbols)}
local lookup={}
for i=1,64 do lookup[string.byte(alphabet,i)]=i-1 end
local output=buffer.create(math.floor(#text*6/8))
local previous=seed
local accumulator,bits,index=0,0,0
for i=1,#text do
local digit=lookup[string.byte(text,i)]
if digit==nil then error("Invalid encoded data",0) end
accumulator=accumulator*64+digit
bits+=6
if bits>=8 then
bits-=8
local masked=math.floor(accumulator/2^bits)
accumulator%=2^bits
index+=1
buffer.writeu8(output,index-1,bit32.bxor(masked,(seed+index*29+previous)%256))
previous=masked
end
end
return buffer.tostring(output)
end`;
  return { encode, decoder, alphabet: symbols };
}
module.exports = { createSymbols };
