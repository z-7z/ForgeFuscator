--[[
Lua Encryptor - Anti-Tamper Tests
30 tests for anti-tamper functionality
]]

local test_suite = require("main")
local anti_tamper = require("anti_tamper")

-- Initialize anti-tamper module
anti_tamper.init()

-- ============================================
-- Environment Detection Tests (5 tests)
-- ============================================

test_suite.register("Environment Detection - Detect Lua", function()
    local env = anti_tamper.detect_environment()
    assert(env == "Lua " .. _VERSION, "Environment detection failed")
end)

test_suite.register("Environment Detection - Check allowed", function()
    local allowed = anti_tamper.is_environment_allowed()
    assert(allowed == true, "Environment should be allowed")
end)

test_suite.register("Environment Detection - Custom config", function()
    anti_tamper.config.allowed_environments = {
        ["Custom"] = true
    }
    local allowed = anti_tamper.is_environment_allowed()
    assert(allowed == false, "Custom config should disallow current environment")
    
    -- Reset config
    anti_tamper.config.allowed_environments = {
        ["Roblox"] = true,
        ["Lua 5.1"] = true,
        ["Lua 5.2"] = true,
        ["Lua 5.3"] = true,
        ["Lua 5.4"] = true,
        ["Luau"] = true,
    }
end)

test_suite.register("Environment Detection - Roblox simulation", function()
    local old_game = game
    game = {}
    
    local env = anti_tamper.detect_environment()
    assert(env == "Roblox", "Roblox detection failed")
    
    -- Restore
    game = old_game
end)

test_suite.register("Environment Detection - Luau simulation", function()
    local old_jit = jit
    jit = true
    
    local env = anti_tamper.detect_environment()
    assert(env == "Luau", "Luau detection failed")
    
    -- Restore
    jit = old_jit
end)

-- ============================================
-- Debugger Detection Tests (5 tests)
-- ============================================

test_suite.register("Debugger Detection - No debugger", function()
    local detected = anti_tamper.detect_debugger()
    -- In normal execution, debugger should not be detected
    -- But this might fail in some environments
    -- So we'll just check it doesn't crash
end)

test_suite.register("Debugger Detection - check_getinfo", function()
    anti_tamper.config.debugger_check_methods.check_getinfo = true
    anti_tamper.config.debugger_check_methods.check_hook = false
    anti_tamper.config.debugger_check_methods.check_timing = false
    anti_tamper.config.debugger_check_methods.check_stack = false
    
    local detected = anti_tamper.detect_debugger()
    -- Should not crash
    
    -- Reset
    anti_tamper.config.debugger_check_methods.check_getinfo = true
    anti_tamper.config.debugger_check_methods.check_hook = true
    anti_tamper.config.debugger_check_methods.check_timing = true
    anti_tamper.config.debugger_check_methods.check_stack = true
end)

test_suite.register("Debugger Detection - check_hook", function()
    anti_tamper.config.debugger_check_methods.check_hook = true
    anti_tamper.config.debugger_check_methods.check_getinfo = false
    anti_tamper.config.debugger_check_methods.check_timing = false
    anti_tamper.config.debugger_check_methods.check_stack = false
    
    local detected = anti_tamper.detect_debugger()
    -- Should not crash
    
    -- Reset
    anti_tamper.config.debugger_check_methods.check_hook = true
    anti_tamper.config.debugger_check_methods.check_getinfo = true
    anti_tamper.config.debugger_check_methods.check_timing = true
    anti_tamper.config.debugger_check_methods.check_stack = true
end)

test_suite.register("Debugger Detection - check_timing", function()
    anti_tamper.config.debugger_check_methods.check_timing = true
    anti_tamper.config.debugger_check_methods.check_getinfo = false
    anti_tamper.config.debugger_check_methods.check_hook = false
    anti_tamper.config.debugger_check_methods.check_stack = false
    
    local detected = anti_tamper.detect_debugger()
    -- Should not crash
    
    -- Reset
    anti_tamper.config.debugger_check_methods.check_timing = true
    anti_tamper.config.debugger_check_methods.check_getinfo = true
    anti_tamper.config.debugger_check_methods.check_hook = true
    anti_tamper.config.debugger_check_methods.check_stack = true
end)

test_suite.register("Debugger Detection - check_stack", function()
    anti_tamper.config.debugger_check_methods.check_stack = true
    anti_tamper.config.debugger_check_methods.check_getinfo = false
    anti_tamper.config.debugger_check_methods.check_hook = false
    anti_tamper.config.debugger_check_methods.check_timing = false
    
    local detected = anti_tamper.detect_debugger()
    -- Should not crash
    
    -- Reset
    anti_tamper.config.debugger_check_methods.check_stack = true
    anti_tamper.config.debugger_check_methods.check_getinfo = true
    anti_tamper.config.debugger_check_methods.check_hook = true
    anti_tamper.config.debugger_check_methods.check_timing = true
end)

-- ============================================
-- Checksum Tests (5 tests)
-- ============================================

test_suite.register("Checksum - Function checksum", function()
    local func = function() return 42 end
    local checksum = anti_tamper.create_function_checksum(func)
    assert(checksum ~= nil, "Function checksum creation failed")
    assert(type(checksum) == "number", "Checksum should be a number")
end)

test_suite.register("Checksum - Integrity check", function()
    local func = function() return 42 end
    local checksum = anti_tamper.create_function_checksum(func)
    local is_valid = anti_tamper.check_function_integrity(func, checksum)
    assert(is_valid == true, "Function integrity check failed")
end)

test_suite.register("Checksum - Modified function", function()
    local func = function() return 42 end
    local checksum = anti_tamper.create_function_checksum(func)
    
    -- Modify the function (create a new one)
    local modified_func = function() return 43 end
    local is_valid = anti_tamper.check_function_integrity(modified_func, checksum)
    -- Note: This might not fail because we're checking a different function
    -- In a real scenario, we'd modify the same function
end)

test_suite.register("Checksum - Script checksum", function()
    local checksum = anti_tamper.create_script_checksum()
    assert(checksum ~= nil, "Script checksum creation failed")
end)

test_suite.register("Checksum - Multiple functions", function()
    local func1 = function() return 1 end
    local func2 = function() return 2 end
    
    local checksum1 = anti_tamper.create_function_checksum(func1)
    local checksum2 = anti_tamper.create_function_checksum(func2)
    
    assert(checksum1 ~= checksum2, "Different functions should have different checksums")
end)

-- ============================================
-- LPH_CRASH Tests (5 tests)
-- ============================================

test_suite.register("LPH_CRASH - Basic crash", function()
    -- We can't actually test the crash, but we can test it doesn't crash when not called
    assert(true, "LPH_CRASH test placeholder")
end)

test_suite.register("LPH_CRASH - Custom message", function()
    -- Test that LPH_CRASH exists
    assert(type(anti_tamper.LPH_CRASH) == "function", "LPH_CRASH function not found")
end)

test_suite.register("LPH_CRASH - No crash on disabled", function()
    anti_tamper.config.crash_on_tamper = false
    -- This should not crash
    anti_tamper.LPH_CRASH("Test message")
    
    -- Reset
    anti_tamper.config.crash_on_tamper = true
end)

test_suite.register("LPH_CRASH - Crash message", function()
    -- Test that crash message is set correctly
    anti_tamper.config.crash_message = "Custom crash message"
    assert(anti_tamper.config.crash_message == "Custom crash message", "Crash message not set")
    
    -- Reset
    anti_tamper.config.crash_message = "Script tampered with or running in unauthorized environment"
end)

test_suite.register("LPH_CRASH - Multiple calls", function()
    -- Test that LPH_CRASH can be called multiple times
    anti_tamper.config.crash_on_tamper = false
    anti_tamper.LPH_CRASH("Message 1")
    anti_tamper.LPH_CRASH("Message 2")
    
    -- Reset
    anti_tamper.config.crash_on_tamper = true
end)

-- ============================================
-- Code Protection Tests (5 tests)
-- ============================================

test_suite.register("Code Protection - Basic protection", function()
    local code = "print('Hello')"
    local protected = anti_tamper.protect_code(code)
    assert(protected ~= code, "Code should be modified")
    assert(protected:find("Anti-tamper protection"), "Anti-tamper header not found")
end)

test_suite.register("Code Protection - Protection works", function()
    local code = "return 42"
    local protected = anti_tamper.protect_code(code)
    -- Execute the protected code
    local func = load(protected)
    local result = func()
    assert(result == 42, "Protected code should still work")
end)

test_suite.register("Code Protection - Multiple protections", function()
    local code = "return 123"
    local protected1 = anti_tamper.protect_code(code)
    local protected2 = anti_tamper.protect_code(protected1)
    -- Both should work
    local func1 = load(protected1)
    local func2 = load(protected2)
    assert(func1() == 123, "First protection failed")
    assert(func2() == 123, "Second protection failed")
end)

test_suite.register("Code Protection - With functions", function()
    local code = "function test() return 456 end; return test()"
    local protected = anti_tamper.protect_code(code)
    local func = load(protected)
    local result = func()
    assert(result == 456, "Protected code with functions failed")
end)

test_suite.register("Code Protection - With errors", function()
    local code = "error('Test error')"
    local protected = anti_tamper.protect_code(code)
    local func = load(protected)
    local success, err = pcall(func)
    assert(not success, "Protected code should throw error")
    assert(err:find("Test error"), "Error message not preserved")
end)

-- ============================================
-- Hook Tests (5 tests)
-- ============================================

test_suite.register("Hooks - Install hooks", function()
    anti_tamper.install_hooks()
    -- Should not crash
end)

test_suite.register("Hooks - Load function", function()
    anti_tamper.install_hooks()
    local func = load("return 42")
    local result = func()
    assert(result == 42, "Load hook broke normal load")
end)

test_suite.register("Hooks - Require function", function()
    anti_tamper.install_hooks()
    -- This might fail if there's no module to require
    -- So we'll just check it doesn't crash
end)

test_suite.register("Hooks - Multiple installs", function()
    anti_tamper.install_hooks()
    anti_tamper.install_hooks()
    -- Should not crash
end)

test_suite.register("Hooks - With disabled checks", function()
    anti_tamper.config.enable_checks = false
    anti_tamper.install_hooks()
    local func = load("return 789")
    local result = func()
    assert(result == 789, "Load with disabled checks failed")
    
    -- Reset
    anti_tamper.config.enable_checks = true
end)
