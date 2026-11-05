--[[
Lua Encryptor - Test Runner
Runs all 115 tests
]]

-- Set up package paths based on script location
local script_path = debug.getinfo(1, "S").source:sub(2)
local script_dir = script_path:match("^(.*[/\\])") or ""

-- Normalize path
script_dir = script_dir:gsub("\\", "/")

-- Print current directory for debugging
print("Script directory: " .. script_dir)

-- Add paths for lua_encryptor/src and tests
package.path = package.path .. ";" .. script_dir .. "lua_encryptor/src/?.lua"
package.path = package.path .. ";" .. script_dir .. "tests/?.lua"

-- Print package path for debugging
print("Package path: " .. package.path)

-- Run tests
local test_suite = require("tests.main")
local results = test_suite.run()

-- Exit with appropriate code
if results.failed > 0 then
    print("\n❌ Tests FAILED!")
    os.exit(1)
else
    print("\n✅ All tests PASSED!")
    os.exit(0)
end
