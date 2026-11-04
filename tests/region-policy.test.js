const test=require('node:test');const assert=require('node:assert/strict');const {regionPolicy}=require('../server/core/region-policy');
test('adaptive policy keeps small payloads on fast path',()=>{assert.deepEqual(regionPolicy(511),{enabled:false,count:1,targetBytes:511});assert.equal(regionPolicy(100000,{hybrid:true}).enabled,false)});
test('adaptive policy scales region count and caps it',()=>{assert.equal(regionPolicy(4096).count,2);assert.equal(regionPolicy(65536).count,8);assert.equal(regionPolicy(1024*1024).count,8);assert(regionPolicy(65536).targetBytes<=8192)});
