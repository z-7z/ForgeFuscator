--[[
Lua Encryptor - Anti-Tamper Module (Advanced)
Protection against code tampering and reverse engineering
Competitive with Luraph's anti-tamper features
Includes LPH_CRASH functionality
]]

local anti_tamper = {}

-- ============================================
-- Configuration
-- ============================================

anti_tamper.config = {
    -- Anti-tamper settings
    enable_checks = true,
    check_interval = 100,  -- How often to run checks (in instructions)
    
    -- Environment checks
    check_environment = true,
    allowed_environments = {
        ["Roblox"] = true,
        ["Lua 5.1"] = true,
        ["Lua 5.2"] = true,
        ["Lua 5.3"] = true,
        ["Lua 5.4"] = true,
        ["Luau"] = true,
    },
    
    -- Debugger detection
    detect_debugger = true,
    debugger_check_methods = {
        check_hook = true,
        check_getinfo = true,
        check_timing = true,
        check_stack = true,
    },
    
    -- Memory protection
    enable_memory_checks = true,
    memory_checksums = {},
    
    -- Crash on tamper
    crash_on_tamper = true,
    auto_install_hooks = false,
    crash_message = "Script tampered with or running in unauthorized environment",
    
    -- Obfuscation for anti-tamper code
    obfuscate_checks = true,
    
    -- Performance impact
    max_performance_impact = 0.1,  -- 10% max performance impact
    
    -- Tamper detection sensitivity
    sensitivity = "high",  -- low, medium, high
}

-- ============================================
-- LPH_CRASH Function (Like Luraph)
-- ============================================

-- Crash the script with a custom message
function anti_tamper.LPH_CRASH(message)
    message = message or anti_tamper.config.crash_message
    
    if anti_tamper.config.crash_on_tamper then
        -- Try multiple methods to crash
        -- Method 1: Error
        error(message, 0)
        
        -- Method 2: Infinite recursion (fallback)
        local function crash()
            crash()
        end
        crash()
    end
end

-- ============================================
-- Environment Detection
-- ============================================

-- Detect the current environment
function anti_tamper.detect_environment()
    local env = "Unknown"
    
    -- Check for Roblox
    if game then
        env = "Roblox"
    -- Check for Lua standalone
    elseif _VERSION then
        env = "Lua " .. _VERSION
    -- Check for Luau
    elseif jit then
        env = "Luau"
    -- Check for Node.js
    elseif process then
        env = "Node.js"
    end
    
    return env
end

-- Check if the environment is allowed
function anti_tamper.is_environment_allowed()
    local env = anti_tamper.detect_environment()
    return anti_tamper.config.allowed_environments[env] or false
end

-- ============================================
-- Debugger Detection (Advanced)
-- ============================================

-- Detect if a debugger is attached
function anti_tamper.detect_debugger()
    if not anti_tamper.config.detect_debugger then
        return false
    end
    
    -- Method 1: Check for debug library
    if anti_tamper.config.debugger_check_methods.check_getinfo and debug and debug.getinfo then
        local success, info = pcall(debug.getinfo, 1)
        if success and info then
            -- If we can get debug info, a debugger might be attached
            return true
        end
    end
    
    -- Method 2: Check for hook
    if anti_tamper.config.debugger_check_methods.check_hook and debug and debug.gethook then
        local hook = debug.gethook()
        if hook then
            return true
        end
    end
    
    -- Method 3: Timing attack (simple version)
    if anti_tamper.config.debugger_check_methods.check_timing then
        local start_time = os.clock()
        for i = 1, 10000 do
            -- Do nothing
        end
        local end_time = os.clock()
        
        -- If execution is too slow, a debugger might be attached
        if (end_time - start_time) > 0.01 then  -- 10ms for 10k iterations is too slow
            return true
        end
    end
    
    -- Method 4: Check stack for suspicious functions
    if anti_tamper.config.debugger_check_methods.check_stack and debug and debug.getinfo then
        for i = 2, 10 do
            local info = debug.getinfo(i)
            if info then
                local name = info.name or ""
                local source = info.source or ""
                
                -- Check for known debugger functions
                local debugger_patterns = {
                    "debug",
                    "hook",
                    "getinfo",
                    "getlocal",
                    "getupvalue",
                    "setmetatable",
                    "getmetatable",
                    "pcall",
                    "xpcall",
                    "loadstring",
                }
                
                for _, pattern in ipairs(debugger_patterns) do
                    if name:lower():find(pattern) or source:lower():find(pattern) then
                        return true
                    end
                end
            end
        end
    end
    
    return false
end

-- ============================================
-- Memory Protection
-- ============================================

-- Create a checksum for a function
function anti_tamper.create_function_checksum(func)
    local info = debug.getinfo(func)
    if not info then return nil end
    
    -- Get the function's bytecode
    local bytecode = string.dump(func)
    if not bytecode then return nil end
    
    -- Simple checksum
    local checksum = 0
    for i = 1, #bytecode do
        checksum = checksum + bytecode:byte(i)
    end
    
    return checksum
end

-- Check if a function has been modified
function anti_tamper.check_function_integrity(func, original_checksum)
    local current_checksum = anti_tamper.create_function_checksum(func)
    return current_checksum == original_checksum
end

-- Create checksum for the entire script
function anti_tamper.create_script_checksum()
    local checksum = 0
    
    -- Get all global functions
    for name, func in pairs(_G) do
        if type(func) == "function" then
            local func_checksum = anti_tamper.create_function_checksum(func)
            if func_checksum then
                checksum = checksum + func_checksum
            end
        end
    end
    
    return checksum
end

-- ============================================
-- Tamper Detection and Response
-- ============================================

-- Crash the script
function anti_tamper.crash()
    anti_tamper.LPH_CRASH()
end

-- Check for tampering
function anti_tamper.check_for_tampering()
    -- Check environment
    if anti_tamper.config.check_environment and not anti_tamper.is_environment_allowed() then
        anti_tamper.crash()
        return false
    end
    
    -- Check for debugger
    if anti_tamper.config.detect_debugger and anti_tamper.detect_debugger() then
        anti_tamper.crash()
        return false
    end
    
    -- Check memory integrity (if checksums are stored)
    if anti_tamper.config.enable_memory_checks and anti_tamper.config.memory_checksums then
        for func, checksum in pairs(anti_tamper.config.memory_checksums) do
            if not anti_tamper.check_function_integrity(func, checksum) then
                anti_tamper.crash()
                return false
            end
        end
    end
    
    return true
end

-- ============================================
-- Anti-Tamper Hooks
-- ============================================

-- Install anti-tamper hooks
function anti_tamper.install_hooks()
    if not anti_tamper.config.enable_checks then return end
    
    -- Hook function calls
    local old_load = load
    load = function(ld, source)
        -- Check for tampering before loading
        if not anti_tamper.check_for_tampering() then
            return nil
        end
        return old_load(ld, source)
    end
    
    -- Hook require
    local old_require = require
    require = function(module)
        -- Check for tampering before requiring
        if not anti_tamper.check_for_tampering() then
            return nil
        end
        return old_require(module)
    end
    
    -- Hook debug functions
    if debug then
        local old_getinfo = debug.getinfo
        debug.getinfo = function(...)
            if anti_tamper.detect_debugger() then
                anti_tamper.crash()
            end
            return old_getinfo(...)
        end
        
        local old_getlocal = debug.getlocal
        debug.getlocal = function(...)
            if anti_tamper.detect_debugger() then
                anti_tamper.crash()
            end
            return old_getlocal(...)
        end
        
        local old_getupvalue = debug.getupvalue
        debug.getupvalue = function(...)
            if anti_tamper.detect_debugger() then
                anti_tamper.crash()
            end
            return old_getupvalue(...)
        end
    end
end

-- ============================================
-- Code Generation with Anti-Tamper
-- ============================================

-- Generate anti-tamper protected code
function anti_tamper.protect_code(code)
    -- Add anti-tamper checks to the code
    local protected_code = [[
-- Anti-tamper protection (LPH_STYLE)
local function LPH_CRASH(msg)
    error(msg or "Script tampered with or running in unauthorized environment", 0)
end

local function LPH_CHECK_ENV()
    local env = "Unknown"
    if game then
        env = "Roblox"
    elseif _VERSION then
        env = "Lua " .. _VERSION
    elseif jit then
        env = "Luau"
    end
    
    local allowed = {
        ["Roblox"] = true,
        ["Lua 5.1"] = true,
        ["Lua 5.2"] = true,
        ["Lua 5.3"] = true,
        ["Lua 5.4"] = true,
        ["Luau"] = true,
    }
    
    if not allowed[env] then
        LPH_CRASH("Unauthorized environment")
    end
end

local function LPH_CHECK_DEBUGGER()
    if debug and debug.getinfo then
        local ok, info = pcall(debug.getinfo, 1)
        if ok and info then
            LPH_CRASH("Debugger detected")
        end
    end
    
    if debug and debug.gethook then
        local hook = debug.gethook()
        if hook then
            LPH_CRASH("Debug hook detected")
        end
    end
    
    -- Timing check
    local start = os.clock()
    for i = 1, 10000 do end
    if (os.clock() - start) > 0.01 then
        LPH_CRASH("Timing attack detected")
    end
end

-- Run checks
LPH_CHECK_ENV()
LPH_CHECK_DEBUGGER()

-- Original code
%s
]]
    
    return string.format(protected_code, code)
end

-- ============================================
-- Integration with VM
-- ============================================

-- Add anti-tamper checks to VM bytecode
function anti_tamper.add_vm_checks(bytecode_data)
    if not anti_tamper.config.enable_checks then
        return bytecode_data
    end
    
    local new_bytecode = {}
    local check_interval = anti_tamper.config.check_interval or 100
    
    for i, opcode in ipairs(bytecode_data.bytecode) do
        table.insert(new_bytecode, opcode)
        
        -- Insert a check every N instructions
        if i % check_interval == 0 then
            -- Insert a call to a check function
            -- This is simplified - a real implementation would use proper opcodes
            table.insert(new_bytecode, 0x14)  -- GETGLOBAL (check function)
            table.insert(new_bytecode, 0x1B)  -- CALL
            table.insert(new_bytecode, 0x00)  -- arg count
            table.insert(new_bytecode, 0x00)  -- return count
        end
    end
    
    bytecode_data.bytecode = new_bytecode
    return bytecode_data
end

-- ============================================
-- Obfuscation for Anti-Tamper Code
-- ============================================

-- Obfuscate anti-tamper code to make it harder to remove
function anti_tamper.obfuscate_checks()
    if not anti_tamper.config.obfuscate_checks then
        return
    end
    
    -- This would be implemented with string encryption
    -- and control flow obfuscation
end

-- ============================================
-- Initialization
-- ============================================

function anti_tamper.init(config)
    if config then
        for k, v in pairs(config) do
            anti_tamper.config[k] = v
        end
    end
    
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
        }
    end
    
    -- Hooks are opt-in because Luau/Roblox may expose readonly debug tables.
    if anti_tamper.config.auto_install_hooks then
        anti_tamper.install_hooks()
    end
    
    -- Create initial checksums
    if anti_tamper.config.enable_memory_checks then
        for name, func in pairs(_G) do
            if type(func) == "function" then
                local checksum = anti_tamper.create_function_checksum(func)
                if checksum then
                    anti_tamper.config.memory_checksums[func] = checksum
                end
            end
        end
    end
end

return anti_tamper
