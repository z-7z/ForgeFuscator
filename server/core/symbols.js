const { randomInt } = require('node:crypto');
const { luaStr } = require('./serializer');

// An outer representation layer, not an alternative to authenticated encryption.
function createSymbols() {
  const alphabet = Array.from('!#$%&()*+,-./:;<=>?@[]^_{|}~');
  for (let i = alphabet.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [alphabet[i], alphabet[j]] = [alphabet[j], alphabet[i]];
  }
  const symbols = alphabet.slice(0, 16).join('');
  function encode(value) {
    const seed = randomInt(256);
    let text = '';
    let previous = seed;
    for (const [i, byte] of Buffer.from(value).entries()) {
      const masked = byte ^ ((seed + (i + 1) * 29 + previous) & 255);
      text += symbols[masked >>> 4] + symbols[masked & 15];
      previous = masked;
    }
    return `unmask(${luaStr(Buffer.from(text))},${seed})`;
  }
  const decoder = `local function unmask(text,seed)
local alphabet=${luaStr(Buffer.from(symbols))}
local lookup={}
for i=1,16 do lookup[string.byte(alphabet,i)]=i-1 end
local output=buffer.create(#text/2)
local previous=seed
for i=1,#text/2 do
local masked=lookup[string.byte(text,i*2-1)]*16+lookup[string.byte(text,i*2)]
buffer.writeu8(output,i-1,bit32.bxor(masked,(seed+i*29+previous)%256))
previous=masked
end
return buffer.tostring(output)
end`;
  return { encode, decoder, alphabet: symbols };
}
module.exports = { createSymbols };
