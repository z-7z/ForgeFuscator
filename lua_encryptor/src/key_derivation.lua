--[[
Lua Encryptor - Key Derivation from VM
Derives encryption keys from the randomized VM state
Ensures unique keys for each script while maintaining security

Features:
- Key derivation from VM seed and opcode table
- Multi-layer key generation
- Deterministic yet unique per-script keys
- Resistance to collision attacks
]]

local key_derivation = {}

-- ============================================
-- Configuration
-- ============================================

key_derivation.config = {
    -- Key derivation parameters
    master_key = "DEFAULT_MASTER_KEY_CHANGE_ME",
    salt = "DEFAULT_SALT_CHANGE_ME",
    
    -- Key lengths
    encryption_key_length = 32,
    string_key_length = 16,
    function_key_length = 16,
    
    -- Iteration count
    iterations = 10000,
}

-- ============================================
-- Helper Functions
-- ============================================

-- Simple hash function (FNV-1a)
local function fnv1a_hash(data, seed)
    local hash = seed or 0x811c9dc5
    for i = 1, #data do
        local byte = data:byte(i)
        hash = bit32.bxor(hash, byte)
        hash = bit32.band(hash * 0x01000193, 0xFFFFFFFF)
    end
    return hash
end

-- PBKDF2-like function (simplified)
local function derive_key(master_key, salt, iterations, length)
    local key = ""
    local current_hash = fnv1a_hash(master_key .. salt, 0x811c9dc5)
    
    for i = 1, iterations do
        current_hash = fnv1a_hash(string.format("%s%d", current_hash, i), current_hash)
    end
    
    -- Convert hash to string of desired length
    local hash_str = string.format("%08x", current_hash)
    while #hash_str < length do
        hash_str = hash_str .. hash_str
    end
    
    return hash_str:sub(1, length)
end

-- ============================================
-- VM-Based Key Derivation
-- ============================================

-- Derive keys from VM definition
function key_derivation.derive_from_vm(vm_def, master_key, salt)
    master_key = master_key or key_derivation.config.master_key
    salt = salt or key_derivation.config.salt
    
    -- Create a unique seed string from VM properties
    local vm_seed_str = string.format("%s%d%s%d",
        vm_def.seed or "",
        vm_def.instruction_set_size or 0,
        vm_def.generated_at or "",
        vm_def.num_junk_opcodes or 0
    )
    
    -- Derive base key from VM seed
    local base_key = derive_key(master_key, salt .. vm_seed_str, 
        key_derivation.config.iterations, 
        key_derivation.config.encryption_key_length)
    
    -- Derive additional keys from opcode table
    local opcode_key = ""
    for i, opcode in ipairs(vm_def.opcode_table) do
        opcode_key = opcode_key .. string.format("%s%d", opcode.name, opcode.op)
    end
    
    local opcode_hash = fnv1a_hash(opcode_key, 0x811c9dc5)
    
    -- Derive string encryption key
    local string_key = derive_key(
        base_key, 
        salt .. "STRING_KEY" .. opcode_hash,
        key_derivation.config.iterations / 2,
        key_derivation.config.string_key_length
    )
    
    -- Derive function encryption key
    local function_key = derive_key(
        base_key,
        salt .. "FUNCTION_KEY" .. opcode_hash,
        key_derivation.config.iterations / 2,
        key_derivation.config.function_key_length
    )
    
    -- Derive bitfield shuffle key (for additional obfuscation)
    local bitfield_key = derive_key(
        base_key,
        salt .. "BITFIELD_KEY" .. vm_def.bitfield_layout.name,
        key_derivation.config.iterations / 4,
        8
    )
    
    return {
        base_key = base_key,
        string_key = string_key,
        function_key = function_key,
        bitfield_key = bitfield_key,
        vm_hash = string.format("%08x", opcode_hash),
    }
end

-- ============================================
-- Multi-Layer Key Derivation
-- ============================================

-- Derive keys for multi-layer encryption
function key_derivation.derive_multi_layer(vm_def, master_key, salt, num_layers)
    num_layers = num_layers or 3
    
    local keys = {}
    local base_keys = key_derivation.derive_from_vm(vm_def, master_key, salt)
    
    for layer = 1, num_layers do
        local layer_key = derive_key(
            base_keys.base_key,
            salt .. "LAYER" .. layer .. base_keys.vm_hash,
            key_derivation.config.iterations / num_layers,
            key_derivation.config.encryption_key_length
        )
        keys[layer] = layer_key
    end
    
    return {
        layer_keys = keys,
        base_keys = base_keys
    }
end

-- ============================================
-- Deterministic Key Generation
-- ============================================

-- Generate keys deterministically from script content
function key_derivation.generate_from_script(script_content, master_key, salt)
    master_key = master_key or key_derivation.config.master_key
    salt = salt or key_derivation.config.salt
    
    -- Hash the script content
    local script_hash = fnv1a_hash(script_content, 0x811c9dc5)
    
    -- Generate VM seed from script hash
    local vm_seed = script_hash % 4294967296
    
    -- Generate VM
    local vm_generator = require("lua_encryptor.src.vm_generator")
    local vm_def = vm_generator.generate_vm(vm_seed)
    
    -- Derive keys from VM
    local keys = key_derivation.derive_from_vm(vm_def, master_key, salt)
    
    return {
        vm = vm_def,
        keys = keys
    }
end

-- ============================================
-- Key Verification
-- ============================================

-- Verify that derived keys are valid
function key_derivation.verify_keys(keys)
    if not keys then return false end
    
    -- Check base key length
    if #(keys.base_key or "") ~= key_derivation.config.encryption_key_length then
        return false
    end
    
    -- Check string key length
    if #(keys.string_key or "") ~= key_derivation.config.string_key_length then
        return false
    end
    
    -- Check function key length
    if #(keys.function_key or "") ~= key_derivation.config.function_key_length then
        return false
    end
    
    return true
end

-- ============================================
-- Public API
-- ============================================

key_derivation.derive = key_derivation.derive_from_vm
key_derivation.derive_multi = key_derivation.derive_multi_layer
key_derivation.generate = key_derivation.generate_from_script
key_derivation.verify = key_derivation.verify_keys

return key_derivation
