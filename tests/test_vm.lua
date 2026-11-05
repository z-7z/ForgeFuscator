--[[
Lua Encryptor - VM Tests
25 tests for virtual machine functionality
]]

local test_suite = require("main")
local vm = require("vm")

-- Initialize VM module
vm.init()

-- ============================================
-- VM Configuration Tests (5 tests)
-- ============================================

test_suite.register("VM - Module initialization", function()
    assert(vm ~= nil, "VM module not loaded")
end)

test_suite.register("VM - Config exists", function()
    assert(vm.config ~= nil, "VM config not found")
end)

test_suite.register("VM - Instruction set exists", function()
    assert(vm.config.instruction_set ~= nil, "Instruction set not found")
    assert(vm.config.instruction_set["PUSH"] ~= nil, "PUSH opcode not found")
end)

test_suite.register("VM - Opcode names exist", function()
    assert(vm.config.opcode_names ~= nil, "Opcode names not found")
end)

test_suite.register("VM - bit32 available", function()
    assert(bit32 ~= nil, "bit32 not available")
end)

-- ============================================
-- VM State Tests (5 tests)
-- ============================================

test_suite.register("VM - Create VM state", function()
    local state = vm.VMState.new()
    assert(state ~= nil, "Failed to create VM state")
end)

test_suite.register("VM - VM state has stack", function()
    local state = vm.VMState.new()
    assert(state.stack ~= nil, "VM state stack not found")
end)

test_suite.register("VM - VM state has program counter", function()
    local state = vm.VMState.new()
    assert(state.pc ~= nil, "VM state program counter not found")
    assert(state.pc == 1, "Program counter should start at 1")
end)

test_suite.register("VM - VM state has bytecode", function()
    local state = vm.VMState.new()
    assert(state.bytecode ~= nil, "VM state bytecode not found")
end)

test_suite.register("VM - VM state has constants", function()
    local state = vm.VMState.new()
    assert(state.constants ~= nil, "VM state constants not found")
end)

-- ============================================
-- Bytecode Generation Tests (5 tests)
-- ============================================

test_suite.register("VM - Generate instruction set", function()
    local instruction_set = vm.generate_instruction_set()
    assert(instruction_set ~= nil, "Failed to generate instruction set")
    assert(instruction_set.instruction_set ~= nil, "Instruction set missing")
    assert(instruction_set.opcode_names ~= nil, "Opcode names missing")
end)

test_suite.register("VM - Compile to bytecode", function()
    local code = "print('Hello')"
    local bytecode = vm.compile_to_bytecode(code)
    assert(bytecode ~= nil, "Failed to compile to bytecode")
    assert(bytecode.bytecode ~= nil, "Bytecode missing")
    assert(bytecode.constants ~= nil, "Constants missing")
end)

test_suite.register("VM - Compile empty code", function()
    local code = ""
    local bytecode = vm.compile_to_bytecode(code)
    assert(bytecode ~= nil, "Failed to compile empty code")
end)

test_suite.register("VM - Compile code with function", function()
    local code = "function test() return 42 end"
    local bytecode = vm.compile_to_bytecode(code)
    assert(bytecode ~= nil, "Failed to compile code with function")
end)

test_suite.register("VM - Compile code with variables", function()
    local code = "local x = 10; local y = 20"
    local bytecode = vm.compile_to_bytecode(code)
    assert(bytecode ~= nil, "Failed to compile code with variables")
end)

-- ============================================
-- Bytecode Encryption Tests (5 tests)
-- ============================================

test_suite.register("VM - Encrypt bytecode", function()
    local code = "print('Hello')"
    local bytecode = vm.compile_to_bytecode(code)
    local encrypted = vm.encrypt_bytecode(bytecode)
    assert(encrypted ~= nil, "Failed to encrypt bytecode")
end)

test_suite.register("VM - Decrypt bytecode", function()
    local code = "print('Hello')"
    local bytecode = vm.compile_to_bytecode(code)
    local encrypted = vm.encrypt_bytecode(bytecode)
    local decrypted = vm.decrypt_bytecode(encrypted)
    assert(decrypted ~= nil, "Failed to decrypt bytecode")
end)

test_suite.register("VM - Encrypt with custom key", function()
    local code = "print('Hello')"
    local bytecode = vm.compile_to_bytecode(code)
    local key = "custom_key_123"
    local encrypted = vm.encrypt_bytecode(bytecode, key)
    assert(encrypted ~= nil, "Failed to encrypt bytecode with custom key")
end)

test_suite.register("VM - Decrypt with custom key", function()
    local code = "print('Hello')"
    local bytecode = vm.compile_to_bytecode(code)
    local key = "custom_key_123"
    local encrypted = vm.encrypt_bytecode(bytecode, key)
    local decrypted = vm.decrypt_bytecode(encrypted, key)
    assert(decrypted ~= nil, "Failed to decrypt bytecode with custom key")
end)

test_suite.register("VM - Encrypt/decrypt roundtrip", function()
    local code = "return 42"
    local bytecode = vm.compile_to_bytecode(code)
    local encrypted = vm.encrypt_bytecode(bytecode)
    local decrypted = vm.decrypt_bytecode(encrypted)
    -- Check that bytecode is the same
    assert(#decrypted.bytecode == #bytecode.bytecode, "Bytecode length changed after encryption/decryption")
end)

-- ============================================
-- Full Encryption Pipeline Tests (5 tests)
-- ============================================

test_suite.register("VM - Full encryption pipeline", function()
    local code = "print('Hello')"
    local encrypted = vm.encrypt_lua_code(code)
    assert(encrypted ~= nil, "Full encryption pipeline failed")
    assert(encrypted ~= code, "Code should be encrypted")
end)

test_suite.register("VM - Encrypted code execution", function()
    local code = "return 42"
    local encrypted = vm.encrypt_lua_code(code)
    local func = load(encrypted)
    local result = func()
    assert(result == 42, "Encrypted code execution failed")
end)

test_suite.register("VM - Encrypt with custom key", function()
    local code = "return 123"
    local key = "my_custom_key"
    local encrypted = vm.encrypt_lua_code(code, key)
    assert(encrypted ~= nil, "Encryption with custom key failed")
end)

test_suite.register("VM - Full pipeline with function", function()
    local code = "function test() return 456 end; return test()"
    local encrypted = vm.encrypt_lua_code(code)
    local func = load(encrypted)
    local result = func()
    assert(result == 456, "Full pipeline with function failed")
end)

test_suite.register("VM - Full pipeline with variables", function()
    local code = "local x = 10; local y = 20; return x + y"
    local encrypted = vm.encrypt_lua_code(code)
    local func = load(encrypted)
    local result = func()
    assert(result == 30, "Full pipeline with variables failed")
end)
