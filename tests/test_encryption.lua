--[[
Lua Encryptor - Encryption Tests
30 tests for encryption functionality
]]

local test_suite = require("main")
local encryption = require("encryption")

-- Initialize encryption module
encryption.init()

-- ============================================
-- Basic XOR Encryption Tests (5 tests)
-- ============================================

test_suite.register("XOR Encryption - Basic string", function()
    local str = "Hello World"
    local key = "secret"
    local encrypted = encryption.encrypt_string(str, key)
    local decrypted = encryption.decrypt_string(encrypted, key)
    assert(decrypted == str, "XOR encryption failed")
end)

test_suite.register("XOR Encryption - Empty string", function()
    local str = ""
    local key = "secret"
    local encrypted = encryption.encrypt_string(str, key)
    local decrypted = encryption.decrypt_string(encrypted, key)
    assert(decrypted == str, "XOR encryption failed for empty string")
end)

test_suite.register("XOR Encryption - Long string", function()
    local str = string.rep("A", 1000)
    local key = "secret"
    local encrypted = encryption.encrypt_string(str, key)
    local decrypted = encryption.decrypt_string(encrypted, key)
    assert(decrypted == str, "XOR encryption failed for long string")
end)

test_suite.register("XOR Encryption - Unicode string", function()
    local str = "Hello 世界"
    local key = "secret"
    local encrypted = encryption.encrypt_string(str, key)
    local decrypted = encryption.decrypt_string(encrypted, key)
    assert(decrypted == str, "XOR encryption failed for unicode string")
end)

test_suite.register("XOR Encryption - Binary data", function()
    local str = string.char(0, 1, 2, 3, 255, 254, 253)
    local key = "secret"
    local encrypted = encryption.encrypt_string(str, key)
    local decrypted = encryption.decrypt_string(encrypted, key)
    assert(decrypted == str, "XOR encryption failed for binary data")
end)

-- ============================================
-- LPH_ENCSTR Tests (5 tests)
-- ============================================

test_suite.register("LPH_ENCSTR - Basic string", function()
    local str = "Test String"
    local encrypted = encryption.LPH_ENCSTR(str)
    local decrypted = encryption.LPH_DECSTR(encrypted)
    assert(decrypted == str, "LPH_ENCSTR failed")
end)

test_suite.register("LPH_ENCSTR - Empty string", function()
    local str = ""
    local encrypted = encryption.LPH_ENCSTR(str)
    local decrypted = encryption.LPH_DECSTR(encrypted)
    assert(decrypted == str, "LPH_ENCSTR failed for empty string")
end)

test_suite.register("LPH_ENCSTR - With custom key", function()
    local str = "Custom Key Test"
    local key = "my_custom_key"
    local encrypted = encryption.LPH_ENCSTR(str, key)
    local decrypted = encryption.LPH_DECSTR(encrypted, key)
    assert(decrypted == str, "LPH_ENCSTR with custom key failed")
end)

test_suite.register("LPH_ENCSTR - Special characters", function()
    local str = "!@#$%^&*()_+-=[]{}|;:,.<>?"
    local encrypted = encryption.LPH_ENCSTR(str)
    local decrypted = encryption.LPH_DECSTR(encrypted)
    assert(decrypted == str, "LPH_ENCSTR with special characters failed")
end)

test_suite.register("LPH_ENCSTR - Newlines and tabs", function()
    local str = "Line 1\nLine 2\tTabbed"
    local encrypted = encryption.LPH_ENCSTR(str)
    local decrypted = encryption.LPH_DECSTR(encrypted)
    assert(decrypted == str, "LPH_ENCSTR with newlines failed")
end)

-- ============================================
-- Code Encryption Tests (5 tests)
-- ============================================

test_suite.register("Code Encryption - Simple code", function()
    local code = "print('Hello')"
    local encrypted = encryption.encrypt_code(code)
    -- Execute the encrypted code
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Code encryption failed: " .. (err or ""))
end)

test_suite.register("Code Encryption - With variables", function()
    local code = "local x = 10; local y = 20; print(x + y)"
    local encrypted = encryption.encrypt_code(code)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Code encryption with variables failed: " .. (err or ""))
end)

test_suite.register("Code Encryption - With functions", function()
    local code = "function test() return 42 end; print(test())"
    local encrypted = encryption.encrypt_code(code)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Code encryption with functions failed: " .. (err or ""))
end)

test_suite.register("Code Encryption - LPH style", function()
    local code = "return 123"
    local encrypted = encryption.encrypt_code_lph(code)
    local func = load(encrypted)
    local result = func()
    assert(result == 123, "LPH style code encryption failed")
end)

test_suite.register("Code Encryption - With custom key", function()
    local code = "print('Custom Key')"
    local key = "my_custom_key_123"
    local encrypted = encryption.encrypt_code(code, key)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Code encryption with custom key failed: " .. (err or ""))
end)

-- ============================================
-- Multi-layer Encryption Tests (5 tests)
-- ============================================

test_suite.register("Multi-layer Encryption - 1 layer", function()
    local code = "print('Layer 1')"
    local encrypted = encryption.multi_layer_encrypt(code, 1)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Multi-layer encryption with 1 layer failed: " .. (err or ""))
end)

test_suite.register("Multi-layer Encryption - 2 layers", function()
    local code = "print('Layer 2')"
    local encrypted = encryption.multi_layer_encrypt(code, 2)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Multi-layer encryption with 2 layers failed: " .. (err or ""))
end)

test_suite.register("Multi-layer Encryption - 3 layers", function()
    local code = "print('Layer 3')"
    local encrypted = encryption.multi_layer_encrypt(code, 3)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Multi-layer encryption with 3 layers failed: " .. (err or ""))
end)

test_suite.register("Multi-layer Encryption - 5 layers", function()
    local code = "print('Layer 5')"
    local encrypted = encryption.multi_layer_encrypt(code, 5)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Multi-layer encryption with 5 layers failed: " .. (err or ""))
end)

test_suite.register("Multi-layer Encryption - 10 layers", function()
    local code = "print('Layer 10')"
    local encrypted = encryption.multi_layer_encrypt(code, 10)
    local func = load(encrypted)
    local success, err = pcall(func)
    assert(success, "Multi-layer encryption with 10 layers failed: " .. (err or ""))
end)

-- ============================================
-- Bytecode Encryption Tests (5 tests)
-- ============================================

test_suite.register("Bytecode Encryption - Simple function", function()
    local func = function() return 42 end
    local bytecode = string.dump(func)
    local encrypted = encryption.encrypt_bytecode(bytecode)
    local decrypted = encryption.decrypt_bytecode(encrypted)
    assert(decrypted == bytecode, "Bytecode encryption failed")
end)

test_suite.register("Bytecode Encryption - Function with args", function()
    local func = function(a, b) return a + b end
    local bytecode = string.dump(func)
    local encrypted = encryption.encrypt_bytecode(bytecode)
    local decrypted = encryption.decrypt_bytecode(encrypted)
    assert(decrypted == bytecode, "Bytecode encryption with args failed")
end)

test_suite.register("Bytecode Encryption - Function with upvalues", function()
    local x = 10
    local func = function() return x end
    local bytecode = string.dump(func)
    local encrypted = encryption.encrypt_bytecode(bytecode)
    local decrypted = encryption.decrypt_bytecode(encrypted)
    assert(decrypted == bytecode, "Bytecode encryption with upvalues failed")
end)

test_suite.register("Bytecode Encryption - Empty function", function()
    local func = function() end
    local bytecode = string.dump(func)
    local encrypted = encryption.encrypt_bytecode(bytecode)
    local decrypted = encryption.decrypt_bytecode(encrypted)
    assert(decrypted == bytecode, "Bytecode encryption for empty function failed")
end)

test_suite.register("Bytecode Encryption - Large function", function()
    local func = function()
        for i = 1, 100 do
            print(i)
        end
    end
    local bytecode = string.dump(func)
    local encrypted = encryption.encrypt_bytecode(bytecode)
    local decrypted = encryption.decrypt_bytecode(encrypted)
    assert(decrypted == bytecode, "Bytecode encryption for large function failed")
end)

-- ============================================
-- KDF Tests (5 tests)
-- ============================================

test_suite.register("KDF - Basic derivation", function()
    local master_key = "master_key"
    local derived = encryption.kdf(master_key)
    assert(#derived == 32, "KDF failed: wrong length")
end)

test_suite.register("KDF - With salt", function()
    local master_key = "master_key"
    local salt = "salt_value"
    local derived = encryption.kdf(master_key, salt)
    assert(#derived == 32, "KDF with salt failed")
end)

test_suite.register("KDF - With info", function()
    local master_key = "master_key"
    local info = "info_value"
    local derived = encryption.kdf(master_key, nil, info)
    assert(#derived == 32, "KDF with info failed")
end)

test_suite.register("KDF - Custom length", function()
    local master_key = "master_key"
    local derived = encryption.kdf(master_key, nil, nil, 16)
    assert(#derived == 16, "KDF with custom length failed")
end)

test_suite.register("KDF - Deterministic", function()
    local master_key = "master_key"
    local salt = "salt_value"
    local derived1 = encryption.kdf(master_key, salt)
    local derived2 = encryption.kdf(master_key, salt)
    assert(derived1 == derived2, "KDF is not deterministic")
end)
