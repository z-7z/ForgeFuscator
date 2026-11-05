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

-- Initialize all modules
encryption.init()
vm.init()
anti_tamper.init()
anti_dumper.init()

-- Return all modules
return {
    encryption = encryption,
    vm = vm,
    anti_tamper = anti_tamper,
    anti_dumper = anti_dumper,
}
