#!/usr/bin/env node
const fs=require('node:fs');const {benchmark}=require('../server/core/performance');const file=process.argv[2];if(!file){console.error('Usage: node scripts/benchmark.js <file.luau> [rounds]');process.exit(2)}const source=fs.readFileSync(file,'utf8');const rounds=Number(process.argv[3]||3);console.log(JSON.stringify(benchmark(source,{},rounds),null,2));
