--[[
Lua Encryptor - Package Initialization
Loads all modules
]]

-- Load encryption module
local encryption = require("lua_encryptor.src.encryption")

-- Load VM module
local vm = require("lua_encryptor.src.vm")

-- Load anti-tamper module
local anti_tamper = require("lua_encryptor.src.anti_tamper")

-- Load anti-dumper module
local anti_dumper = require("lua_encryptor.src.anti_dumper")

-- Load control flow module
local control_flow = require("lua_encryptor.src.control_flow")

-- Load VM generator module
local vm_generator = require("lua_encryptor.src.vm_generator")

-- Load key derivation module
local key_derivation = require("lua_encryptor.src.key_derivation")

-- Initialize all modules
encryption.init()
vm.init()
anti_tamper.init()
anti_dumper.init()

-- Return all modules
return {
    encryption = encryption,
    vm = vm,
    vm_generator = vm_generator,
    key_derivation = key_derivation,
    anti_tamper = anti_tamper,
    anti_dumper = anti_dumper,
    control_flow = control_flow,
}
