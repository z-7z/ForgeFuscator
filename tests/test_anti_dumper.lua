--[[
Lua Encryptor - Anti-Dumper Tests
30 tests for anti-dumper functionality
]]

local test_suite = require("main")
local anti_dumper = require("anti_dumper")

-- Initialize anti-dumper module
anti_dumper.init()

-- ============================================
-- Basic Protection Tests (5 tests)
-- ============================================

test_suite.register("Anti-Dumper - Module initialization", function()
    assert(anti_dumper ~= nil, "Anti-dumper module not loaded")
end)

test_suite.register("Anti-Dumper - Config exists", function()
    assert(anti_dumper.config ~= nil, "Config not found")
end)

test_suite.register("Anti-Dumper - Enable/disable", function()
    anti_dumper.config.enable_anti_dumper = true
    assert(anti_dumper.config.enable_anti_dumper == true, "Enable failed")
    
    anti_dumper.config.enable_anti_dumper = false
    assert(anti_dumper.config.enable_anti_dumper == false, "Disable failed")
    
    -- Reset
    anti_dumper.config.enable_anti_dumper = true
end)

test_suite.register("Anti-Dumper - Detect dumping (no dump)", function()
    local detected = anti_dumper.detect_dumping()
    -- In normal execution, dumping should not be detected
    -- So this should return false
    assert(detected == false, "False positive on dumping detection")
end)

test_suite.register("Anti-Dumper - bit32 available", function()
    assert(bit32 ~= nil, "bit32 not available")
    assert(bit32.bxor ~= nil, "bit32.bxor not available")
end)

-- ============================================
-- Protected Table Tests (5 tests)
-- ============================================

test_suite.register("Anti-Dumper - Create protected table", function()
    local tbl = anti_dumper.create_protected_table()
    assert(tbl ~= nil, "Failed to create protected table")
end)

test_suite.register("Anti-Dumper - Protected table write", function()
    local tbl = anti_dumper.create_protected_table()
    tbl.test = "value"
    assert(tbl.test == "value", "Failed to write to protected table")
end)

test_suite.register("Anti-Dumper - Protected table read", function()
    local tbl = anti_dumper.create_protected_table()
    tbl.test = "value"
    local val = tbl.test
    assert(val == "value", "Failed to read from protected table")
end)

test_suite.register("Anti-Dumper - Protected table pairs", function()
    local tbl = anti_dumper.create_protected_table()
    tbl.a = 1
    tbl.b = 2
    
    local count = 0
    for k, v in pairs(tbl) do
        count = count + 1
    end
    assert(count == 2, "pairs on protected table failed")
end)

test_suite.register("Anti-Dumper - Protected table ipairs", function()
    local tbl = anti_dumper.create_protected_table()
    tbl[1] = "a"
    tbl[2] = "b"
    
    local count = 0
    for i, v in ipairs(tbl) do
        count = count + 1
    end
    assert(count == 2, "ipairs on protected table failed")
end)

-- ============================================
-- String Protection Tests (5 tests)
-- ============================================

test_suite.register("Anti-Dumper - Encrypt string", function()
    local str = "Test String"
    local key = "secret"
    local encrypted = anti_dumper.encrypt_string(str, key)
    assert(encrypted ~= str, "String should be encrypted")
end)

test_suite.register("Anti-Dumper - Decrypt string", function()
    local str = "Test String"
    local key = "secret"
    local encrypted = anti_dumper.encrypt_string(str, key)
    local decrypted = anti_dumper.decrypt_string(encrypted, key)
    assert(decrypted == str, "String decryption failed")
end)

test_suite.register("Anti-Dumper - Protect string", function()
    local str = "Protected String"
    local protected = anti_dumper.protect_string(str)
    assert(protected ~= nil, "Failed to protect string")
end)

test_suite.register("Anti-Dumper - Protected string tostring", function()
    local str = "Test String"
    local protected = anti_dumper.protect_string(str)
    local result = tostring(protected)
    assert(result == str, "Protected string tostring failed")
end)

test_suite.register("Anti-Dumper - Protected string concat", function()
    local str = "Hello"
    local protected = anti_dumper.protect_string(str)
    local result = protected .. " World"
    assert(result == "Hello World", "Protected string concat failed")
end)

-- ============================================
-- Function Protection Tests (5 tests)
-- ============================================

test_suite.register("Anti-Dumper - Protect function", function()
    local func = function() return 42 end
    local protected = anti_dumper.protect_function(func)
    assert(protected ~= nil, "Failed to protect function")
end)

test_suite.register("Anti-Dumper - Protected function call", function()
    local func = function() return 42 end
    local protected = anti_dumper.protect_function(func)
    local result = protected()
    assert(result == 42, "Protected function call failed")
end)

test_suite.register("Anti-Dumper - Protected function with args", function()
    local func = function(a, b) return a + b end
    local protected = anti_dumper.protect_function(func)
    local result = protected(10, 20)
    assert(result == 30, "Protected function with args failed")
end)

test_suite.register("Anti-Dumper - Protect function disabled", function()
    anti_dumper.config.enable_function_encryption = false
    local func = function() return 42 end
    local protected = anti_dumper.protect_function(func)
    assert(protected == func, "Function should not be protected when disabled")
    
    -- Reset
    anti_dumper.config.enable_function_encryption = true
end)

test_suite.register("Anti-Dumper - Protect multiple functions", function()
    local func1 = function() return 1 end
    local func2 = function() return 2 end
    
    local protected1 = anti_dumper.protect_function(func1)
    local protected2 = anti_dumper.protect_function(func2)
    
    assert(protected1() == 1, "First protected function failed")
    assert(protected2() == 2, "Second protected function failed")
end)

-- ============================================
-- Table Protection Tests (5 tests)
-- ============================================

test_suite.register("Anti-Dumper - Protect table", function()
    local tbl = {a = 1, b = 2}
    local protected = anti_dumper.protect_table(tbl)
    assert(protected ~= nil, "Failed to protect table")
end)

test_suite.register("Anti-Dumper - Protected table read", function()
    local tbl = {a = 1, b = 2}
    local protected = anti_dumper.protect_table(tbl)
    assert(protected.a == 1, "Protected table read failed")
    assert(protected.b == 2, "Protected table read failed")
end)

test_suite.register("Anti-Dumper - Protected table write", function()
    local tbl = {a = 1}
    local protected = anti_dumper.protect_table(tbl)
    protected.b = 2
    assert(protected.b == 2, "Protected table write failed")
    assert(tbl.b == 2, "Original table should be modified")
end)

test_suite.register("Anti-Dumper - Protect table disabled", function()
    anti_dumper.config.enable_table_protection = false
    local tbl = {a = 1}
    local protected = anti_dumper.protect_table(tbl)
    assert(protected == tbl, "Table should not be protected when disabled")
    
    -- Reset
    anti_dumper.config.enable_table_protection = true
end)

test_suite.register("Anti-Dumper - Protected table pairs", function()
    local tbl = {a = 1, b = 2, c = 3}
    local protected = anti_dumper.protect_table(tbl)
    
    local count = 0
    for k, v in pairs(protected) do
        count = count + 1
    end
    assert(count == 3, "Protected table pairs failed")
end)

-- ============================================
-- Debug Protection Tests (5 tests)
-- ============================================

test_suite.register("Anti-Dumper - Protect debug", function()
    anti_dumper.protect_debug()
    -- Should not crash
end)

test_suite.register("Anti-Dumper - Debug getinfo", function()
    anti_dumper.protect_debug()
    if debug and debug.getinfo then
        local info = debug.getinfo(1)
        assert(info ~= nil, "debug.getinfo should work")
    end
end)

test_suite.register("Anti-Dumper - Protect debug disabled", function()
    anti_dumper.config.enable_debug_protection = false
    anti_dumper.protect_debug()
    -- Should not crash
    
    -- Reset
    anti_dumper.config.enable_debug_protection = true
end)

test_suite.register("Anti-Dumper - Multiple debug protection", function()
    anti_dumper.protect_debug()
    anti_dumper.protect_debug()
    -- Should not crash
end)

test_suite.register("Anti-Dumper - Debug protection with checks", function()
    anti_dumper.config.enable_anti_dumper = false
    anti_dumper.protect_debug()
    if debug and debug.getinfo then
        local info = debug.getinfo(1)
        assert(info ~= nil, "debug.getinfo should work with disabled checks")
    end
    
    -- Reset
    anti_dumper.config.enable_anti_dumper = true
end)
