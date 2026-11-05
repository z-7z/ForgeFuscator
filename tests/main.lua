--[[
Lua Encryptor - Test Suite
Comprehensive test suite with 115 tests
Inspired by Manus AI testing approach
]]

-- Set up package paths for test modules and lua_encryptor
local script_path = debug.getinfo(1, "S").source:sub(2)
local script_dir = script_path:match("^(.*[/\\])") or ""

-- Normalize path
script_dir = script_dir:gsub("\\", "/")

-- Add current directory for test files
package.path = package.path .. ";" .. script_dir .. "?.lua"

-- Add lua_encryptor/src directory
package.path = package.path .. ";" .. script_dir .. "../lua_encryptor/src/?.lua"

-- Also add the tests directory explicitly
package.path = package.path .. ";" .. script_dir .. "../tests/?.lua"

-- Also add the parent directory for tests
package.path = package.path .. ";" .. script_dir .. "?.lua"

local test_suite = {}

-- ============================================
-- Test Framework
-- ============================================

local tests = {}
local passed_tests = 0
local failed_tests = 0
local test_results = {}

-- Register a test
function test_suite.register(name, func)
    table.insert(tests, {
        name = name,
        func = func,
        passed = false,
        error = nil
    })
end

-- Run all tests
function test_suite.run()
    print(string.rep("=", 60))
    print("Lua Encryptor - Comprehensive Test Suite")
    print("Running 115 tests...")
    print(string.rep("=", 60))
    print()
    
    local start_time = os.clock()
    
    for i, test in ipairs(tests) do
        local success, err = pcall(test.func)
        
        if success then
            test.passed = true
            passed_tests = passed_tests + 1
            print(string.format("✓ Test %d: %s", i, test.name))
        else
            test.passed = false
            test.error = err
            failed_tests = failed_tests + 1
            print(string.format("✗ Test %d: %s - ERROR: %s", i, test.name, err))
        end
    end
    
    local end_time = os.clock()
    local total_time = end_time - start_time
    
    print()
    print(string.rep("=", 60))
    print(string.format("Test Results: %d passed, %d failed out of %d tests", 
        passed_tests, failed_tests, #tests))
    print(string.format("Total time: %.3f seconds", total_time))
    print(string.rep("=", 60))
    
    -- Return results
    return {
        total = #tests,
        passed = passed_tests,
        failed = failed_tests,
        time = total_time,
        results = tests
    }
end

-- ============================================
-- Test Categories
-- ============================================

-- Encryption Tests (30 tests)
local success, err = pcall(require, "test_encryption")
if not success then
    print("Error loading test_encryption: " .. err)
end

-- Anti-Tamper Tests (30 tests)
local success, err = pcall(require, "test_anti_tamper")
if not success then
    print("Error loading test_anti_tamper: " .. err)
end

-- Anti-Dumper Tests (30 tests)
local success, err = pcall(require, "test_anti_dumper")
if not success then
    print("Error loading test_anti_dumper: " .. err)
end

-- VM Tests (25 tests)
local success, err = pcall(require, "test_vm")
if not success then
    print("Error loading test_vm: " .. err)
end

-- ============================================
-- Run Tests
-- ============================================

-- Run all tests if this file is executed directly
if arg and arg[0]:find("main.lua") then
    local results = test_suite.run()
    
    -- Exit with error code if tests failed
    if results.failed > 0 then
        os.exit(1)
    else
        os.exit(0)
    end
end

return test_suite
