--[[
Lua Encryptor - Random VM Generator
Generates unique, randomized virtual machines for each script compilation
Inspired by Luraph v15+ VM randomization techniques

Features:
- Random opcode table for each build
- Random bitfield arrangement (op/A/B/C/D/E positions)
- Junk/dead instructions with realistic operands
- Random constant encoding (type order, padding, numbering)
- Per-script VM uniqueness
]]

local vm_generator = {}

-- ============================================
-- Configuration
-- ============================================

vm_generator.config = {
    -- Randomization seed (can be derived from script hash)
    seed = nil,
    
    -- Enable VM randomization
    enable_randomization = true,
    
    -- Enable junk opcodes
    enable_junk_opcodes = true,
    junk_opcode_ratio = 0.15, -- 15% of opcodes are junk
    
    -- Enable bitfield shuffling
    enable_bitfield_shuffle = true,
    
    -- Enable constant encoding randomization
    enable_constant_randomization = true,
    
    -- VM instruction set size
    instruction_set_size = 256,
}

-- ============================================
-- Random Number Generator (Seedable)
-- ============================================

local function make_rng(seed)
    local s = seed or os.time()
    return function()
        s = (s * 1664525 + 1013904223) % 4294967296
        return s / 4294967296
    end
end

-- ============================================
-- Opcode Table Generator
-- ============================================

-- Standard Lua/Luau opcodes (simplified set)
local STANDARD_OPCODES = {
    -- Basic operations
    {name = "MOVE", op = 0, format = "A B", desc = "Move value"},
    {name = "LOADK", op = 1, format = "A Bx", desc = "Load constant"},
    {name = "LOADBOOL", op = 2, format = "A B C", desc = "Load boolean"},
    {name = "LOADNIL", op = 3, format = "A B", desc = "Load nil"},
    {name = "GETUPVAL", op = 4, format = "A B", desc = "Get upvalue"},
    {name = "GETGLOBAL", op = 5, format = "A Bx", desc = "Get global"},
    {name = "GETTABLE", op = 6, format = "A B C", desc = "Get table"},
    {name = "SETGLOBAL", op = 7, format = "A Bx", desc = "Set global"},
    {name = "SETUPVAL", op = 8, format = "A B", desc = "Set upvalue"},
    {name = "SETTABLE", op = 9, format = "A B C", desc = "Set table"},
    {name = "NEWTABLE", op = 10, format = "A B C", desc = "New table"},
    
    -- Arithmetic
    {name = "ADD", op = 11, format = "A B C", desc = "Addition"},
    {name = "SUB", op = 12, format = "A B C", desc = "Subtraction"},
    {name = "MUL", op = 13, format = "A B C", desc = "Multiplication"},
    {name = "DIV", op = 14, format = "A B C", desc = "Division"},
    {name = "MOD", op = 15, format = "A B C", desc = "Modulo"},
    {name = "POW", op = 16, format = "A B C", desc = "Power"},
    {name = "UNM", op = 17, format = "A B", desc = "Unary minus"},
    
    -- Comparison
    {name = "EQ", op = 18, format = "A B C", desc = "Equal"},
    {name = "LT", op = 19, format = "A B C", desc = "Less than"},
    {name = "LE", op = 20, format = "A B C", desc = "Less or equal"},
    
    -- Logical
    {name = "TEST", op = 21, format = "A C", desc = "Test"},
    {name = "TESTSET", op = 22, format = "A B C", desc = "Test and set"},
    
    -- Jumps
    {name = "JMP", op = 23, format = "A sBx", desc = "Jump"},
    {name = "CALL", op = 24, format = "A B C", desc = "Call function"},
    {name = "TAILCALL", op = 25, format = "A B C", desc = "Tail call"},
    {name = "RETURN", op = 26, format = "A B", desc = "Return"},
    
    -- Special
    {name = "FORLOOP", op = 27, format = "A sBx", desc = "For loop"},
    {name = "FORPREP", op = 28, format = "A sBx", desc = "For prep"},
    {name = "TFORLOOP", op = 29, format = "A C", desc = "Table for loop"},
    {name = "VARARG", op = 30, format = "A B", desc = "Vararg"},
}

-- Junk opcodes (dead instructions that look real)
local JUNK_OPCODES = {
    {name = "NOOP", op = -1, format = "A", desc = "No operation"},
    {name = "XCHG", op = -1, format = "A B", desc = "Exchange registers"},
    {name = "PUSH", op = -1, format = "A", desc = "Push value"},
    {name = "POP", op = -1, format = "A", desc = "Pop value"},
    {name = "DUP", op = -1, format = "A", desc = "Duplicate value"},
    {name = "SWAP", op = -1, format = "A B", desc = "Swap values"},
    {name = "NOP2", op = -1, format = "A B C", desc = "No operation 2"},
    {name = "NOP3", op = -1, format = "A Bx", desc = "No operation 3"},
}

-- ============================================
-- Bitfield Shuffler
-- ============================================

-- Standard instruction format: op (8 bits), A (8 bits), B (8 bits), C (8 bits)
-- We can shuffle the positions of these fields

local BITFIELD_LAYOUTS = {
    -- Standard: op(0-7), A(8-15), B(16-23), C(24-31)
    {name = "standard", op = {0, 7}, A = {8, 15}, B = {16, 23}, C = {24, 31}},
    -- Shuffled 1: A, op, B, C
    {name = "shuffled1", op = {8, 15}, A = {0, 7}, B = {16, 23}, C = {24, 31}},
    -- Shuffled 2: B, A, op, C
    {name = "shuffled2", op = {16, 23}, A = {8, 15}, B = {0, 7}, C = {24, 31}},
    -- Shuffled 3: C, B, A, op
    {name = "shuffled3", op = {24, 31}, A = {16, 23}, B = {8, 15}, C = {0, 7}},
    -- Shuffled 4: op, C, B, A
    {name = "shuffled4", op = {0, 7}, A = {24, 31}, B = {16, 23}, C = {8, 15}},
    -- Shuffled 5: A, B, C, op
    {name = "shuffled5", op = {24, 31}, A = {0, 7}, B = {8, 15}, C = {16, 23}},
}

-- Generate a random bitfield layout
local function generate_bitfield_layout(rng)
    -- Create a copy of all layouts
    local layouts = {}
    for i, v in ipairs(BITFIELD_LAYOUTS) do
        layouts[i] = {name = v.name, op = {v.op[1], v.op[2]}, A = {v.A[1], v.A[2]}, B = {v.B[1], v.B[2]}, C = {v.C[1], v.C[2]}}
    end
    
    -- Shuffle and pick one
    for i = #layouts, 2, -1 do
        local j = math.floor(rng() * i) + 1
        layouts[i], layouts[j] = layouts[j], layouts[i]
    end
    
    return layouts[1]
end

-- ============================================
-- VM Generator
-- ============================================

function vm_generator.generate_vm(seed)
    local rng = make_rng(seed or os.time())
    
    -- Generate random opcode table
    local opcode_table = {}
    local reverse_opcode_map = {}
    
    -- Start with standard opcodes
    for _, opcode in ipairs(STANDARD_OPCODES) do
        opcode_table[#opcode_table + 1] = {
            name = opcode.name,
            format = opcode.format,
            desc = opcode.desc,
            is_junk = false
        }
    end
    
    -- Add junk opcodes
    if vm_generator.config.enable_junk_opcodes then
        local num_junk = math.floor(#STANDARD_OPCODES * vm_generator.config.junk_opcode_ratio)
        for i = 1, num_junk do
            local junk = JUNK_OPCODES[math.floor(rng() * #JUNK_OPCODES) + 1]
            opcode_table[#opcode_table + 1] = {
                name = junk.name,
                format = junk.format,
                desc = junk.desc,
                is_junk = true
            }
        end
    end
    
    -- Shuffle opcode table
    for i = #opcode_table, 2, -1 do
        local j = math.floor(rng() * i) + 1
        opcode_table[i], opcode_table[j] = opcode_table[j], opcode_table[i]
    end
    
    -- Assign opcode numbers
    for i, opcode in ipairs(opcode_table) do
        opcode.op = i - 1  -- 0-based
        reverse_opcode_map[opcode.name] = opcode.op
    end
    
    -- Generate random bitfield layout
    local bitfield_layout
    if vm_generator.config.enable_bitfield_shuffle then
        bitfield_layout = generate_bitfield_layout(rng)
    else
        bitfield_layout = BITFIELD_LAYOUTS[1]  -- Standard layout
    end
    
    -- Generate random constant encoding
    local constant_encoding = {
        -- Type order randomization
        type_order = {"nil", "boolean", "number", "string", "table", "function"},
        -- Shuffle type order
        type_shuffle = function()
            for i = #constant_encoding.type_order, 2, -1 do
                local j = math.floor(rng() * i) + 1
                constant_encoding.type_order[i], constant_encoding.type_order[j] = 
                    constant_encoding.type_order[j], constant_encoding.type_order[i]
            end
        end,
        -- Padding settings
        padding_enabled = rng() > 0.5,
        padding_byte = math.floor(rng() * 256),
        -- Number encoding
        number_format = rng() > 0.5 and "float" or "int",
    }
    
    if vm_generator.config.enable_constant_randomization then
        constant_encoding.type_shuffle()
    end
    
    -- Create VM definition
    local vm_def = {
        seed = seed,
        opcode_table = opcode_table,
        reverse_opcode_map = reverse_opcode_map,
        bitfield_layout = bitfield_layout,
        constant_encoding = constant_encoding,
        rng = rng,
        
        -- Metadata
        version = "1.0.0",
        generated_at = os.date("%Y-%m-%d %H:%M:%S"),
        instruction_set_size = #opcode_table,
        num_junk_opcodes = #opcode_table - #STANDARD_OPCODES,
    }
    
    return vm_def
end

-- ============================================
-- Instruction Encoder/Decoder
-- ============================================

function vm_generator.encode_instruction(vm, op_name, a, b, c, bx, sbx)
    local opcode = vm.reverse_opcode_map[op_name]
    if not opcode then
        error("Unknown opcode: " .. op_name)
    end
    
    local layout = vm.bitfield_layout
    local instruction = 0
    
    -- Encode opcode
    local op_value = opcode
    instruction = bit32.bor(instruction, bit32.lshift(op_value, layout.op[1]))
    
    -- Encode operands based on format
    local format = vm.opcode_table[opcode + 1].format
    
    if format:find("A") then
        local a_val = a or 0
        instruction = bit32.bor(instruction, bit32.lshift(a_val, layout.A[1]))
    end
    
    if format:find("B") then
        local b_val = b or 0
        instruction = bit32.bor(instruction, bit32.lshift(b_val, layout.B[1]))
    end
    
    if format:find("C") then
        local c_val = c or 0
        instruction = bit32.bor(instruction, bit32.lshift(c_val, layout.C[1]))
    end
    
    -- Handle Bx and sBx (18-bit values)
    if format:find("Bx") then
        local bx_val = bx or 0
        -- Bx occupies B and C fields (18 bits)
        local b_part = bit32.band(bit32.rshift(bx_val, 9), 0x1FF)
        local c_part = bit32.band(bx_val, 0x1FF)
        instruction = bit32.bor(instruction, bit32.lshift(b_part, layout.B[1]))
        instruction = bit32.bor(instruction, bit32.lshift(c_part, layout.C[1]))
    end
    
    if format:find("sBx") then
        local sbx_val = sbx or 0
        -- sBx is signed 18-bit (MAXARG_sBx = 131071)
        sbx_val = sbx_val + 131071  -- Convert to unsigned
        local b_part = bit32.band(bit32.rshift(sbx_val, 9), 0x1FF)
        local c_part = bit32.band(sbx_val, 0x1FF)
        instruction = bit32.bor(instruction, bit32.lshift(b_part, layout.B[1]))
        instruction = bit32.bor(instruction, bit32.lshift(c_part, layout.C[1]))
    end
    
    return instruction
end

function vm_generator.decode_instruction(vm, instruction)
    local layout = vm.bitfield_layout
    
    -- Extract opcode
    local op_shift = layout.op[1]
    local op_mask = bit32.lshift(0xFF, op_shift)
    local opcode = bit32.band(bit32.rshift(instruction, op_shift), 0xFF)
    
    local opcode_info = vm.opcode_table[opcode + 1]
    if not opcode_info then
        return {opcode = opcode, name = "UNKNOWN", is_junk = true}
    end
    
    local decoded = {
        opcode = opcode,
        name = opcode_info.name,
        format = opcode_info.format,
        is_junk = opcode_info.is_junk or false
    }
    
    -- Extract operands
    local A_shift = layout.A[1]
    local B_shift = layout.B[1]
    local C_shift = layout.C[1]
    
    decoded.A = bit32.band(bit32.rshift(instruction, A_shift), 0xFF)
    decoded.B = bit32.band(bit32.rshift(instruction, B_shift), 0xFF)
    decoded.C = bit32.band(bit32.rshift(instruction, C_shift), 0xFF)
    
    -- Handle Bx and sBx
    if opcode_info.format:find("Bx") then
        decoded.Bx = bit32.bor(
            bit32.lshift(bit32.band(decoded.B, 0x1FF), 9),
            bit32.band(decoded.C, 0x1FF)
        )
    end
    
    if opcode_info.format:find("sBx") then
        local sbx = bit32.bor(
            bit32.lshift(bit32.band(decoded.B, 0x1FF), 9),
            bit32.band(decoded.C, 0x1FF)
        )
        decoded.sBx = sbx - 131071  -- Convert to signed
    end
    
    return decoded
end

-- ============================================
-- Constant Encoder
-- ============================================

function vm_generator.encode_constant(vm, value, type_name)
    local encoding = vm.constant_encoding
    
    -- Find type index in shuffled order
    local type_index = -1
    for i, t in ipairs(encoding.type_order) do
        if t == type_name then
            type_index = i - 1
            break
        end
    end
    
    if type_index == -1 then
        type_index = 0  -- Default to first type
    end
    
    -- Encode based on type
    local encoded = {
        type = type_index,
        value = value
    }
    
    -- Apply padding if enabled
    if encoding.padding_enabled then
        encoded.padding = encoding.padding_byte
    end
    
    return encoded
end

-- ============================================
-- Public API
-- ============================================

vm_generator.generate = vm_generator.generate_vm
vm_generator.encode = vm_generator.encode_instruction
vm_generator.decode = vm_generator.decode_instruction
vm_generator.encode_constant = vm_generator.encode_constant

return vm_generator
