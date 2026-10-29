const { randomBytes, randomInt } = require('node:crypto');

function splitKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('Expected a 32-byte key.');
  const fragments = [];
  let offset = 0;
  for (let i = 0; i < 7; i++) {
    const length = i < 4 ? 5 : 4;
    const mask = randomBytes(length);
    const bytes = Buffer.from(key.subarray(offset, offset + length));
    for (let j = 0; j < length; j++) bytes[j] ^= mask[j];
    fragments.push({ offset, bytes, mask });
    offset += length;
  }
  for (let i = fragments.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [fragments[i], fragments[j]] = [fragments[j], fragments[i]];
  }
  return fragments;
}

function keySource(key, luaStr) {
  const fragments = splitKey(key);
  const names = fragments.map(() => '_k' + randomBytes(8).toString('hex'));
  const declarations = fragments.map((part, i) => `local ${names[i]}={${part.offset},${luaStr(part.bytes)},${luaStr(part.mask)}}`);
  const assemble = `local keyBuffer=buffer.create(32)
for _,part in {${names.join(',')}} do
for j=1,#part[2] do buffer.writeu8(keyBuffer,part[1]+j-1,bit32.bxor(string.byte(part[2],j),string.byte(part[3],j))) end
end
local reconstructedKey=buffer.tostring(keyBuffer)
buffer.fill(keyBuffer,0,0)
for _,part in {${names.join(',')}} do table.clear(part) end`;
  return { declarations, assemble };
}

module.exports = { splitKey, keySource };
