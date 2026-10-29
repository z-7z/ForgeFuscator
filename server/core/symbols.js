const { randomInt } = require('node:crypto');

// Compact outer representation only; authenticated encryption remains unchanged.
function createSymbols() {
  const alphabet = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_');
  for (let i = alphabet.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [alphabet[i], alphabet[j]] = [alphabet[j], alphabet[i]];
  }
  const symbols = alphabet.join('');
  function encode(value) {
    const seed = randomInt(256);
    const bytes = Buffer.from(value);
    let previous = seed;
    let accumulator = 0;
    let bits = 0;
    let text = '';
    for (let i = 0; i < bytes.length; i++) {
      const masked = bytes[i] ^ ((seed + (i + 1) * 29 + previous) & 255);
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
accumulator=accumulator*64+lookup[string.byte(text,i)]
bits=bits+6
if bits>=8 then
bits=bits-8
local masked=math.floor(accumulator/2^bits)
index=index+1
buffer.writeu8(output,index-1,bit32.bxor(masked,(seed+index*29+previous)%256))
previous=masked
accumulator=accumulator%2^bits
end
end
return buffer.tostring(output)
end`;
  return { encode, decoder, alphabet: symbols };
}
module.exports = { createSymbols };
