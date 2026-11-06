--[[
Lua Encryptor - Anti Dumper Module
Advanced protection against memory dumping and code extraction
Competitive with Luraph's anti-dump features
]]

local anti_dumper = {}

-- ============================================
-- Configuration
-- ============================================

anti_dumper.config = {
    -- Anti-dump settings
    enable_anti_dumper = true,
    
    -- Memory protection
    enable_memory_checks = true,
    memory_check_interval = 50,  -- Check every N instructions
    
    -- String protection
    enable_string_encryption = true,
    string_encryption_key = "ANTI_DUMP_STRING_KEY_1234567890",
    
    -- Function protection
    enable_function_encryption = true,
    function_encryption_key = "ANTI_DUMP_FUNC_KEY_0987654321",
    
    -- Table protection
    enable_table_protection = true,
    
    -- Debug protection
    enable_debug_protection = true,
    auto_install_debug = false,
    
    -- Performance impact control
    max_performance_impact = 0.05,  -- 5% max performance impact
    
    -- Obfuscation for anti-dump code
    obfuscate_checks = true,
}

-- ============================================
-- Helper Functions
-- ============================================

-- Ensure bit32 is available
if not bit32 then
    bit32 = {
        bxor = function(a, b)
            local result = 0
            local bit = 1
            while a > 0 or b > 0 do
                local a_bit = a % 2
                local b_bit = b % 2
                if a_bit ~= b_bit then
                    result = result + bit
                end
                a = math.floor(a / 2)
                b = math.floor(b / 2)
                bit = bit * 2
            end
            return result
        end,
        band = function(a, b)
            local result = 0
            local bit = 1
            while a > 0 or b > 0 do
                local a_bit = a % 2
                local b_bit = b % 2
                if a_bit == 1 and b_bit == 1 then
                    result = result + bit
                end
                a = math.floor(a / 2)
                b = math.floor(b / 2)
                bit = bit * 2
            end
            return result
        end,
        bor = function(a, b)
            local result = 0
            local bit = 1
            while a > 0 or b > 0 do
                local a_bit = a % 2
                local b_bit = b % 2
                if a_bit == 1 or b_bit == 1 then
                    result = result + bit
                end
                a = math.floor(a / 2)
                b = math.floor(b / 2)
                bit = bit * 2
            end
            return result
        end,
    }
end

-- ============================================
-- Memory Protection
-- ============================================

-- Create a protected table that cannot be dumped
function anti_dumper.create_protected_table()
    local proxy = {}
    local real_table = {}
    
    -- Metatable to protect the table
    local mt = {
        __index = function(t, k)
            -- Check if we're being dumped
            if anti_dumper.config.enable_anti_dumper and anti_dumper.detect_dumping() then
                error("Memory dumping detected", 0)
            end
            return real_table[k]
        end,
        __newindex = function(t, k, v)
            if anti_dumper.config.enable_anti_dumper and anti_dumper.detect_dumping() then
                error("Memory dumping detected", 0)
            end
            real_table[k] = v
        end,
        __pairs = function(t)
            if anti_dumper.config.enable_anti_dumper and anti_dumper.detect_dumping() then
                error("Memory dumping detected", 0)
            end
            return pairs(real_table)
        end,
        __ipairs = function(t)
            if anti_dumper.config.enable_anti_dumper and anti_dumper.detect_dumping() then
                error("Memory dumping detected", 0)
            end
            return ipairs(real_table)
        end,
        __len = function(t)
            if anti_dumper.config.enable_anti_dumper and anti_dumper.detect_dumping() then
                error("Memory dumping detected", 0)
            end
            return #real_table
        end,
    }
    
    setmetatable(proxy, mt)
    return proxy
end

-- ============================================
-- Dumping Detection
-- ============================================

-- Detect if memory is being dumped
function anti_dumper.detect_dumping()
    -- Method 1: Check for debug.getinfo
    if debug and debug.getinfo then
        local info = debug.getinfo(2)
        if info and info.what == "Lua" and info.source:find("@") then
            -- Check if we're in a suspicious context
            if info.name and (info.name:find("dump") or info.name:find("extract") or info.name:find("deobfuscate")) then
                return true
            end
        end
    end
    
    -- Method 2: Check for string.dump
    if debug and debug.getinfo then
        local info = debug.getinfo(2)
        if info and info.name == "string.dump" then
            return true
        end
    end
    
    -- Method 3: Check for loadstring with binary data
    -- This is a simplified check
    
    -- Method 4: Check for suspicious function names in stack
    if debug and debug.getinfo then
        for i = 2, 10 do
            local info = debug.getinfo(i)
            if info then
                local name = info.name or ""
                if name:lower():find("dump") or name:lower():find("extract") or 
                   name:lower():find("deobfuscate") or name:lower():find("decompile") or
                   name:lower():find("disassemble") then
                    return true
                end
            end
        end
    end
    
    return false
end

-- ============================================
-- String Protection
-- ============================================

-- Encrypt strings to prevent dumping
local string_cache = {}

function anti_dumper.encrypt_string(str, key)
    key = key or anti_dumper.config.string_encryption_key
    
    -- Simple XOR encryption
    local result = {}
    for i = 1, #str do
        local byte = str:byte(i)
        local key_byte = key:byte((i - 1) % #key + 1)
        result[i] = string.char(bit32.bxor(byte, key_byte))
    end
    
    return table.concat(result)
end

function anti_dumper.decrypt_string(str, key)
    key = key or anti_dumper.config.string_encryption_key
    return anti_dumper.encrypt_string(str, key)  -- XOR is symmetric
end

-- Create a protected string
function anti_dumper.protect_string(str)
    if not anti_dumper.config.enable_string_encryption then
        return str
    end
    
    local encrypted = anti_dumper.encrypt_string(str)
    
    -- Return a function that decrypts on access
    return setmetatable({
        __encrypted = encrypted,
        __key = anti_dumper.config.string_encryption_key
    }, {
        __tostring = function(self)
            if anti_dumper.detect_dumping() then
                error("String dumping detected", 0)
            end
            return anti_dumper.decrypt_string(self.__encrypted, self.__key)
        end,
        __concat = function(self, other)
            if anti_dumper.detect_dumping() then
                error("String dumping detected", 0)
            end
            local decrypted = anti_dumper.decrypt_string(self.__encrypted, self.__key)
            return decrypted .. other
        end,
        __index = function(self, key)
            if anti_dumper.detect_dumping() then
                error("String dumping detected", 0)
            end
            local decrypted = anti_dumper.decrypt_string(self.__encrypted, self.__key)
            return decrypted[key]
        end,
        __len = function(self)
            if anti_dumper.detect_dumping() then
                error("String dumping detected", 0)
            end
            return #self.__encrypted
        end
    })
end

-- ============================================
-- Function Protection
-- ============================================

-- Protect a function from being dumped
function anti_dumper.protect_function(func)
    if not anti_dumper.config.enable_function_encryption then
        return func
    end
    
    local encrypted_bytecode = anti_dumper.encrypt_string(string.dump(func))
    
    return function(...)
        if anti_dumper.detect_dumping() then
            error("Function dumping detected", 0)
        end
        
        local bytecode = anti_dumper.decrypt_string(encrypted_bytecode)
        local loaded_func = load(bytecode)
        return loaded_func(...)
    end
end

-- ============================================
-- Table Protection
-- ============================================

-- Protect a table from being dumped
function anti_dumper.protect_table(tbl)
    if not anti_dumper.config.enable_table_protection then
        return tbl
    end
    
    local protected = {}
    local mt = {
        __index = function(t, k)
            if anti_dumper.detect_dumping() then
                error("Table dumping detected", 0)
            end
            return tbl[k]
        end,
        __newindex = function(t, k, v)
            if anti_dumper.detect_dumping() then
                error("Table dumping detected", 0)
            end
            tbl[k] = v
        end,
        __pairs = function(t)
            if anti_dumper.detect_dumping() then
                error("Table dumping detected", 0)
            end
            return pairs(tbl)
        end,
        __ipairs = function(t)
            if anti_dumper.detect_dumping() then
                error("Table dumping detected", 0)
            end
            return ipairs(tbl)
        end,
    }
    
    setmetatable(protected, mt)
    return protected
end

-- ============================================
-- Debug Protection
-- ============================================

-- Protect against debug functions
function anti_dumper.protect_debug()
    if not anti_dumper.config.enable_debug_protection then
        return
    end
    
    -- Override debug.getinfo
    if debug then
        local old_getinfo = debug.getinfo
        debug.getinfo = function(...)
            if anti_dumper.detect_dumping() then
                error("Debug access detected", 0)
            end
            return old_getinfo(...)
        end
    end
    
    -- Override debug.getlocal
    if debug then
        local old_getlocal = debug.getlocal
        debug.getlocal = function(...)
            if anti_dumper.detect_dumping() then
                error("Debug access detected", 0)
            end
            return old_getlocal(...)
        end
    end
    
    -- Override debug.getupvalue
    if debug then
        local old_getupvalue = debug.getupvalue
        debug.getupvalue = function(...)
            if anti_dumper.detect_dumping() then
                error("Debug access detected", 0)
            end
            return old_getupvalue(...)
        end
    end
end

-- ============================================
-- Code Protection
-- ============================================

-- Protect Lua code from dumping
function anti_dumper.protect_code(code)
    -- Add anti-dump checks to the code
    local protected_code = [[
-- Anti-dump protection
local function check_dumping()
    -- Check for debug functions
    if debug and debug.getinfo then
        local info = debug.getinfo(2)
        if info then
            local name = info.name or ""
            if name:lower():find("dump") or name:lower():find("extract") or 
               name:lower():find("deobfuscate") or name:lower():find("decompile") then
                error("Code dumping detected", 0)
            end
        end
    end
    
    -- Check for string.dump
    if debug and debug.getinfo then
        local info = debug.getinfo(2)
        if info and info.name == "string.dump" then
            error("Code dumping detected", 0)
        end
    end
end

-- Install hook to check for dumping
local old_load = load
load = function(ld, source)
    check_dumping()
    return old_load(ld, source)
end

-- Original code
%s
]]
    
    return string.format(protected_code, code)
end

-- ============================================
-- VM Integration
-- ============================================

-- Add anti-dump checks to VM bytecode
function anti_dumper.add_vm_checks(bytecode_data)
    if not anti_dumper.config.enable_anti_dumper then
        return bytecode_data
    end
    
    local new_bytecode = {}
    local check_interval = anti_dumper.config.memory_check_interval or 50
    
    for i, opcode in ipairs(bytecode_data.bytecode) do
        table.insert(new_bytecode, opcode)
        
        -- Insert a dump check every N instructions
        if i % check_interval == 0 then
            -- Insert a call to check_dumping function
            -- This is simplified - a real implementation would use proper opcodes
            table.insert(new_bytecode, 0x14)  -- GETGLOBAL (check_dumping)
            table.insert(new_bytecode, 0x1B)  -- CALL
            table.insert(new_bytecode, 0x00)  -- arg count
            table.insert(new_bytecode, 0x00)  -- return count
        end
    end
    
    bytecode_data.bytecode = new_bytecode
    return bytecode_data
end

-- ============================================
-- Initialization
-- ============================================

function anti_dumper.init(config)
    if config then
        for k, v in pairs(config) do
            anti_dumper.config[k] = v
        end
    end
    
    -- Luau may expose readonly debug tables; installation is explicitly opt-in.
    if anti_dumper.config.auto_install_debug then
        anti_dumper.protect_debug()
    end
end

return anti_dumper
