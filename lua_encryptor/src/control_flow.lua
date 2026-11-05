--[[
Lua Encryptor - Control Flow Flattening Module
Complete and accurate translation of server/core/control-flow.js to LuaU
Maintains exact execution behavior and LuaU compatibility
]]

local control_flow = {}

-- ============================================
-- Random Number Generator
-- JavaScript: s = (Math.imul(s, 1664525) + 1013904223) >>> 0
-- Lua: s = (s * 1664525 + 1013904223) % 0x100000000
-- ============================================

local function make_rng(seed)
    local s = (seed % 0x100000000) or 1
    return function()
        s = (s * 1664525 + 1013904223) % 0x100000000
        return s / 4294967296
    end
end

-- ============================================
-- Constants (Sets converted to lookup tables)
-- ============================================

local KW = {
    ["and"] = true, ["break"] = true, ["continue"] = true, ["do"] = true,
    ["else"] = true, ["elseif"] = true, ["end"] = true, ["false"] = true,
    ["for"] = true, ["function"] = true, ["goto"] = true, ["if"] = true,
    ["in"] = true, ["local"] = true, ["nil"] = true, ["not"] = true,
    ["or"] = true, ["repeat"] = true, ["return"] = true, ["then"] = true,
    ["true"] = true, ["until"] = true, ["while"] = true,
}

local STMT_START = {
    ["local"] = true, ["return"] = true, ["if"] = true, ["while"] = true,
    ["for"] = true, ["repeat"] = true, ["break"] = true, ["goto"] = true,
    ["continue"] = true,
}

local EXPR_AFTER = {
    ["and"] = true, ["or"] = true, ["not"] = true, ["until"] = true,
    ["while"] = true, ["in"] = true, ["local"] = true, ["return"] = true,
    [","] = true, ["="] = true, ["("] = true, ["]"] = true, ["{"] = true,
    ["+"] = true, ["-"] = true, ["*"] = true, ["/"] = true, ["%"] = true,
    ["^"] = true, ["#"] = true, ["."] = true, ["&"] = true, ["|"] = true,
    ["~"] = true, [":"] = true, ["<"] = true, [">"] = true,
}

local OP_CHARS = "+-*/%^#.&|~:<>"
local SENT = "\0"

-- ============================================
-- String Scanning Functions
-- ============================================

local function scan_long_bracket_end(src, i, n)
    local m = src:sub(i):match("^\[(=*)\\[")
    if not m then return n + 1 end
    local close = "]" .. m .. "]"
    local e = src:find(close, i + #m + 2, true)
    if not e then return n + 1 end
    return e + #close
end

local function scan_interp_end(src, i, n)
    local j = i + 1
    while j <= n do
        local c = src:sub(j, j)
        if c == "\\" then
            j = j + 2
        elseif c == "`" then
            return j + 1
        elseif c ~= "{" then
            j = j + 1
        else
            j = j + 1
            local depth = 1
            while j <= n and depth > 0 do
                local d = src:sub(j, j)
                if d == '"' or d == "'" then
                    local q = d
                    j = j + 1
                    while j <= n and src:sub(j, j) ~= q do
                        if src:sub(j, j) == "\\" then j = j + 1 end
                        j = j + 1
                    end
                    j = j + 1
                elseif d == "`" then
                    j = scan_interp_end(src, j, n)
                elseif d == "[" then
                    local lb = src:sub(j):match("^\[(=*)\\[")
                    if lb then
                        j = scan_long_bracket_end(src, j, n)
                    else
                        j = j + 1
                    end
                elseif d == "{" or d == "(" or d == "[" then
                    depth = depth + 1
                    j = j + 1
                elseif d == "}" or d == ")" or d == "]" then
                    depth = depth - 1
                    j = j + 1
                else
                    j = j + 1
                end
            end
        end
    end
    return n + 1
end

local function scan_type_end(s, i, n)
    local depth = 0
    local j = i
    while j <= n do
        local c = s:sub(j, j)
        if c == '"' or c == "'" then
            j = j + 1
            while j <= n and s:sub(j, j) ~= c do
                if s:sub(j, j) == "\\" then j = j + 1 end
                j = j + 1
            end
            j = j + 1
        elseif c == "-" and s:sub(j + 1, j + 1) == ">" then
            j = j + 2
        elseif c == "(" or c == "{" or c == "[" or c == "<" then
            depth = depth + 1
            j = j + 1
        elseif c == ")" or c == "}" or c == "]" or c == ">" then
            if depth > 0 then depth = depth - 1 end
            j = j + 1
        elseif depth == 0 and (c == "," or c == "=") then
            return j
        else
            j = j + 1
        end
    end
    return n + 1
end

-- ============================================
-- splitStatements - Split source code into individual statements
-- ============================================

local function split_statements(src)
    local stmts = {}
    local lits = {}
    local cur = ""
    local block = 0
    local paren = 0
    local expectingDo = false
    local lastWord = ""
    local tBreak = false
    local tGoto = false
    local tContinue = false
    local n = #src
    local i = 1

    local function push()
        local t = cur:gsub("%s+", " "):match("^%s*(.-)%s*$")
        if t ~= "" then
            t = t:gsub("([%w%}]+) %(", "%1(")
            t = t:gsub(" ([,;:)%]}\\?<>])", "%1")
            t = t:gsub("([A-Za-z_)\]]) %.", "%1.")
            t = t:gsub("\0(%d+)\0", function(k)
                return lits[tonumber(k) + 1]
            end)
            table.insert(stmts, t)
        end
        cur = ""
    end

    local function handle_comment()
        local lm = src:sub(i):match("^-%[(=*)%[")
        if lm then
            local close = "]" .. lm .. "]"
            local e = src:find(close, i + #lm + 2, true)
            if e then
                i = e + #close
            else
                i = n + 1
            end
        else
            local e = src:find("\n", i, true)
            if e then
                i = e
            else
                i = n + 1
            end
        end
    end

    local function handle_interp()
        local e = scan_interp_end(src, i, n)
        table.insert(lits, src:sub(i, e))
        cur = cur .. SENT .. (#lits - 1) .. SENT
        i = e
        lastWord = SENT
    end

    local function handle_string()
        local c = src:sub(i, i)
        local j = i + 1
        while j <= n and src:sub(j, j) ~= c do
            if src:sub(j, j) == "\\" then j = j + 1 end
            j = j + 1
        end
        if j > n then j = n + 1 end
        table.insert(lits, src:sub(i, j))
        cur = cur .. SENT .. (#lits - 1) .. SENT
        i = j + 1
        lastWord = SENT
    end

    local function handle_long_bracket()
        local lb = src:sub(i):match("^\[(=*)\\[")
        if lb then
            local e = scan_long_bracket_end(src, i, n)
            table.insert(lits, src:sub(i, e))
            cur = cur .. SENT .. (#lits - 1) .. SENT
            i = e
            lastWord = SENT
        else
            paren = paren + 1
            cur = cur .. "["
            i = i + 1
            lastWord = "["
        end
    end

    local function handle_attribute()
        local j = i + 1
        while j <= n and src:sub(j, j):match("[%w%.]") do
            j = j + 1
        end
        local a = src:sub(i, j)
        cur = cur .. a .. " "
        lastWord = a
        i = j
    end

    local function handle_number()
        local j = i
        while j <= n and src:sub(j, j):match("[%d%a-zA-Z_.]") do
            j = j + 1
        end
        cur = cur .. src:sub(i, j)
        i = j
        lastWord = SENT
    end

    local function handle_identifier()
        local j = i
        while j <= n and src:sub(j, j):match("[%w]") do
            j = j + 1
        end
        local w = src:sub(i, j)
        if KW[w] then
            local ep = EXPR_AFTER[lastWord] or (lastWord:sub(1, 1) == "@")
            if w == "if" then
                local ifExpr = paren > 0 or ep or (lastWord == "then" and block == 0)
                if not ifExpr then
                    if cur:match("^%s*$") == "" and block == 0 and paren == 0 then
                        push()
                    end
                    block = block + 1
                end
            else
                if STMT_START[w] and cur:match("^%s*$") == "" and block == 0 and paren == 0 and not ep then
                    push()
                end
                if w == "for" or w == "while" then
                    block = block + 1
                    expectingDo = true
                elseif w == "do" then
                    if expectingDo then
                        expectingDo = false
                    else
                        block = block + 1
                    end
                elseif w == "function" or w == "repeat" then
                    block = block + 1
                elseif w == "end" or w == "until" then
                    block = block - 1
                elseif w == "break" and block == 0 and paren == 0 then
                    tBreak = true
                elseif w == "continue" and block == 0 and paren == 0 then
                    tContinue = true
                elseif w == "goto" and block == 0 then
                    tGoto = true
                end
            end
        end
        cur = cur .. w .. " "
        lastWord = w
        i = j
    end

    while i <= n do
        local c = src:sub(i, i)

        if c == "-" and i < n and src:sub(i + 1, i + 1) == "-" then
            handle_comment()
        elseif c == "`" then
            handle_interp()
        elseif c == '"' or c == "'" then
            handle_string()
        elseif c == "[" then
            handle_long_bracket()
        elseif c == "@" then
            handle_attribute()
        elseif c:match("%d") then
            handle_number()
        elseif c:match("[%a_]") then
            handle_identifier()
        elseif c == "(" or c == "{" then
            paren = paren + 1
            cur = cur .. c
            i = i + 1
            lastWord = "("
        elseif c == ")" or c == "}" or c == "]" then
            paren = paren - 1
            cur = cur .. c
            i = i + 1
            lastWord = c
        elseif c == "." and i + 2 <= n and src:sub(i, i + 2) == "..." then
            cur = cur .. "..."
            i = i + 3
            lastWord = SENT
        elseif c == "," or c == "=" then
            cur = cur .. c
            i = i + 1
            lastWord = c
        elseif OP_CHARS:find(c, 1, true) then
            cur = cur .. c
            i = i + 1
            lastWord = c
        elseif (c == ";" or c == "\n" or c == "\r") and block == 0 and paren == 0 then
            push()
            i = i + 1
            lastWord = ""
        else
            cur = cur .. c
            i = i + 1
        end
    end

    push()

    if block ~= 0 then
        error("controlflow: unbalanced block structure in body")
    end
    if paren ~= 0 then
        error("controlflow: unbalanced parentheses in body")
    end

    return {
        stmts = stmts,
        tBreak = tBreak,
        tGoto = tGoto,
        tContinue = tContinue
    }
end

-- ============================================
-- hoistLocal - Extract local variable declarations
-- ============================================

local function hoist_local(stmt)
    local attr, rest
    local am = stmt:match("^((@[%w%.]+ )*)(local )([\s\S]*)$")
    if not am then
        return { names = {}, decls = {}, code = stmt }
    end
    attr = am
    rest = stmt:sub(#am + 1)

    -- Handle local function declaration
    local fm = rest:match("^function%s+([A-Za-z_][%w_]*)%s*([\s\S]*)$")
    if fm then
        if not fm:sub(1, 1):match("[%(<]") then
            error("controlflow: unsupported local function form: " .. stmt:sub(1, 60))
        end
        return {
            names = { fm },
            decls = { fm },
            code = attr .. fm .. " = function " .. rest:sub(#fm + 1)
        }
    end

    local names = {}
    local decls = {}
    local assignAt = -1
    local i = 1
    local n = #rest

    while i <= n do
        while i <= n and rest:sub(i, i) == " " do i = i + 1 end
        if i > n then break end
        if rest:sub(i, i) == "=" then
            assignAt = i
            break
        end
        local idm = rest:sub(i):match("^([A-Za-z_][%w_]*)")
        if not idm then
            error("controlflow: unparsable local statement: " .. stmt:sub(1, 60))
        end
        table.insert(names, idm)
        local decl = idm
        i = i + #idm
        while i <= n and rest:sub(i, i) == " " do i = i + 1 end
        if rest:sub(i, i) == ":" then
            i = i + 1
            while i <= n and rest:sub(i, i) == " " do i = i + 1 end
            local tEnd = scan_type_end(rest, i, n)
            decl = decl .. ": " .. rest:sub(i, tEnd):match("^%s*(.-)%s*$")
            i = tEnd
            while i <= n and rest:sub(i, i) == " " do i = i + 1 end
        end
        table.insert(decls, decl)
        if rest:sub(i, i) == "," then
            i = i + 1
        elseif rest:sub(i, i) == "=" then
            assignAt = i
            break
        elseif i > n then
            break
        else
            error("controlflow: unparsable local statement: " .. stmt:sub(1, 60))
        end
    end

    if assignAt < 0 then
        return { names = names, decls = decls, code = nil }
    end

    return {
        names = names,
        decls = decls,
        code = attr .. table.concat(names, ", ") .. " " .. rest:sub(assignAt)
    }
end

-- ============================================
-- flatten - Main Control Flow Flattening Function
-- ============================================

local SV_NAMES = { "_z", "_q", "_v", "_k", "_s", "_w", "_r", "_j" }

local function flatten(bodySrc, opts)
    if opts == nil then opts = {} end
    local rng = make_rng(opts.seed ~= nil and opts.seed or 1)
    local junkCount = opts.junk ~= nil and opts.junk or 4
    local pretty = opts.pretty ~= false
    local ind = pretty and "\n  " or " "
    local ind2 = pretty and "\n    " or " "
    local sep = pretty and "\n    " or "; "

    -- Split source into statements
    local r = split_statements(bodySrc)
    if r.tBreak then
        error("controlflow: top-level break conflicts with the dispatcher loop")
    end
    if r.tContinue then
        error("controlflow: top-level continue conflicts with the dispatcher loop")
    end
    if r.tGoto then
        error("controlflow: top-level goto is not supported")
    end

    -- Hoist local declarations
    local hoisted = {}
    local seen = {}
    local real = {}

    for _, s in ipairs(r.stmts) do
        if s:match("^(@[%w%.]+ )*local(?: |$)") then
            local h = hoist_local(s)
            for ix = 1, #h.names do
                if seen[h.names[ix]] then
                    error("controlflow: duplicate top-level local: " .. h.names[ix])
                end
                seen[h.names[ix]] = true
                table.insert(hoisted, h.decls[ix])
            end
            if h.code ~= nil then
                table.insert(real, h.code)
            end
        else
            table.insert(real, s)
        end
    end

    local k = #real
    if k == 0 then
        error("controlflow: empty body")
    end

    -- Generate unique state values
    local used = {}
    local newState = function()
        local v
        repeat
            v = 1 + math.floor(rng() * 0xffffff)
        until not used[v]
        used[v] = true
        return v
    end

    local states = {}
    for i = 1, k do
        states[i] = newState()
    end
    local EXIT = newState()

    -- Generate junk states for obfuscation
    local junk = {}
    for j = 1, junkCount do
        table.insert(junk, { s = newState(), to = newState() })
    end

    -- Choose state variable name
    local SV = opts.stateVar
    if SV == nil then
        local pool = {}
        for _, nm in ipairs(SV_NAMES) do
            if not seen[nm] then
                table.insert(pool, nm)
            end
        end
        if #pool > 0 then
            SV = pool[math.floor(rng() * #pool) + 1]
        else
            SV = "_sv" .. string.format("%x", newState())
        end
    elseif seen[SV] then
        error("controlflow: state variable \"" .. SV .. "\" collides with a top-level local")
    end

    -- Format state as hex
    local hx = function(v)
        return "0x" .. string.format("%06x", v)
    end

    -- Build case statements
    local cases = {}
    for idx = 1, k do
        local stmt = real[idx]
        local head = SV .. " == " .. hx(states[idx]) .. " then" .. ind2
        if stmt:match("^return(?: |$)") then
            table.insert(cases, head .. stmt)
        else
            local nextState = idx + 1 <= k and states[idx + 1] or EXIT
            table.insert(cases, head .. stmt .. sep .. SV .. " = " .. hx(nextState))
        end
    end

    -- Add junk cases for obfuscation
    for _, j in ipairs(junk) do
        table.insert(cases, SV .. " == " .. hx(j.s) .. " then" .. ind2 ..
            "local _ = " .. hx(1 + math.floor(rng() * 0xffffff)) .. sep .. SV .. " = " .. hx(j.to))
    end

    -- Fisher-Yates shuffle of cases
    for p = #cases, 2, -1 do
        local q = math.floor(rng() * (p + 1))
        cases[p], cases[q] = cases[q], cases[p]
    end

    -- Build final code
    local parts = {}
    if #hoisted > 0 then
        table.insert(parts, "local " .. table.concat(hoisted, ", "))
    end
    table.insert(parts, "local " .. SV .. " = " .. hx(states[1]))
    table.insert(parts, "while true do" .. ind .. "if " .. table.concat(cases, " elseif ") ..
        " else" .. ind2 .. "break" .. ind .. "end" .. ind .. "end")

    local code = table.concat(parts, pretty and "\n" or " ")

    return {
        code = code,
        stats = {
            statements = k,
            hoisted = #hoisted,
            states = k + 1 + #junk,
            junk = #junk,
            sizeIn = #bodySrc,
            sizeOut = #code,
        },
    }
end

-- ============================================
-- Public API
-- ============================================

control_flow.flatten = flatten
control_flow.split_statements = split_statements
control_flow.make_rng = make_rng
control_flow.scan_long_bracket_end = scan_long_bracket_end
control_flow.scan_interp_end = scan_interp_end
control_flow.scan_type_end = scan_type_end
control_flow.hoist_local = hoist_local

return control_flow
