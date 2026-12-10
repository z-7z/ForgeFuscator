"use strict";
/*
 * tools/executor_test.js - executor packaging profiles are packaging only.
 *
 *   node tools/executor_test.js
 *
 * Claims checked:
 *   1. --executor roblox and --executor delta are byte-identical to a default
 *      build of the same seed (the flag adds no protection change);
 *   2. --executor krnl and --executor generic are byte-identical to the same
 *      build with --no-compress (they only drop the outer Zstandard frame);
 *   3. roblox/delta artifacts carry the Zstandard envelope marker, krnl and
 *      generic do not;
 *   4. every profile's artifact still runs on a genuine-DataModel host;
 *   5. unknown executor names and a missing value are rejected with exit 2.
 */
const assert = require("assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { obfuscate } = require("../src/Core/obfuscate");
const luau = require("../src/Toolchain/luaucli");

const ROOT = path.join(__dirname, "..");
const CLI = path.join(ROOT, "cli.js");
const SOURCE = 'local x = 6 * 7 print("EXEC_OK", x)';
const ZSTD_MARKER = /=\[(=*)\[EAT-/;

function cli(args, timeout = 120000) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", timeout, cwd: ROOT });
}

function read(file) {
  return fs.readFileSync(file, "utf8");
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "forge-exec-"));
try {
  // 1. packaging-only: roblox/delta == default, krnl/generic == --no-compress
  const files = {};
  for (const name of ["default", "nocompress", "roblox", "delta", "krnl", "generic"]) {
    const out = path.join(tmp, name + ".lua");
    const extra = name === "default" ? []
      : name === "nocompress" ? ["--no-compress"]
      : ["--executor", name];
    const r = cli(["-c", SOURCE, out, "--setting", "seed:5", ...extra]);
    assert.strictEqual(r.status, 0, `${name}: ${r.stderr}`);
    files[name] = read(out);
  }
  assert.strictEqual(files.roblox, files.default, "--executor roblox must not change the build");
  assert.strictEqual(files.delta, files.default, "--executor delta must not change the build");
  assert.strictEqual(files.krnl, files.nocompress, "--executor krnl must equal --no-compress");
  assert.strictEqual(files.generic, files.nocompress, "--executor generic must equal --no-compress");

  // 2. envelope marker follows the packaging choice
  assert.match(files.roblox, ZSTD_MARKER, "roblox build keeps the Zstandard envelope");
  assert.match(files.delta, ZSTD_MARKER, "delta build keeps the Zstandard envelope");
  assert.ok(!ZSTD_MARKER.test(files.krnl), "krnl build has no Zstandard envelope");
  assert.ok(!ZSTD_MARKER.test(files.generic), "generic build has no Zstandard envelope");
  assert.ok(!ZSTD_MARKER.test(files.nocompress), "control: --no-compress has no envelope");

  // 3. watermark is still the v7 line on a default build
  assert.ok(files.default.split("\n")[0].includes("ForgeFuscator v7"), "v7 watermark line expected");

  // 4. each packaging runs on a genuine-DataModel host
  if (luau.available("luau")) {
    const shim = luau.robloxShim();
    for (const name of ["roblox", "delta", "krnl", "generic"]) {
      const res = luau.runFile(shim + "\n" + files[name], { timeout: 60000 });
      assert.strictEqual(res.status, 0, `${name} run failed: ${res.stderr}`);
      assert.ok(String(res.stdout).includes("EXEC_OK"), `${name} did not print: ${res.stdout}`);
    }
  }

  // 5. validation of the flag itself
  const bad = cli(["-c", "print(1)", path.join(tmp, "bad.lua"), "--executor", "synapse-x"]);
  assert.strictEqual(bad.status, 2, "unknown executor must exit 2");
  const missing = cli(["-c", "print(1)", path.join(tmp, "bad2.lua"), "--executor"]);
  assert.strictEqual(missing.status, 2, "missing executor value must exit 2");

  // 6. host profiles for the executor environments exist and are well formed
  const spec = JSON.parse(read(path.join(ROOT, "tools", "host_profiles.json")));
  const delta = spec.profiles.find((p) => p.id === "roblox-delta");
  const krnl = spec.profiles.find((p) => p.id === "roblox-krnl");
  for (const [id, profile] of [["roblox-delta", delta], ["roblox-krnl", krnl]]) {
    assert.ok(profile, `${id} profile missing`);
    assert.strictEqual(profile.expect, "run", `${id} must expect run`);
    assert.strictEqual(profile.shim, true, `${id} must use the genuine Roblox shim`);
    assert.match(profile.prelude, /getgenv/, `${id} prelude must inject executor globals`);
  }

  console.log("executor: packaging-only equivalence, envelope markers, host runs, flag validation and profiles OK");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
