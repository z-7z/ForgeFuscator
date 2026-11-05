--[[
Comprehensive tests for Control Flow Flattening module
Tests all functions and edge cases
]]

local control_flow = require("./lua_encryptor/src/control_flow")

local tests = {}
local passed = 0
local failed = 0

local function assert_equal(actual, expected, testName)
    if actual == expected then
        passed = passed + 1
        print("✓ " .. testName)
    else
        failed = failed + 1
        print("✗ " .. testName .. " - Expected: " .. tostring(expected) .. ", Got: " .. tostring(actual))
    end
end

local function assert_error(func, testName)
    local ok, err = pcall(func)
    if not ok then
        passed = passed + 1
        print("✓ " .. testName .. " (error as expected)")
    else
        failed = failed + 1
        print("✗ " .. testName .. " - Expected error but got none")
    end
end

local function assert_contains(str, substr, testName)
    if str:find(substr, 1, true) then
        passed = passed + 1
        print("✓ " .. testName)
    else
        failed = failed + 1
        print("✗ " .. testName .. " - String does not contain: " .. substr)
    end
end

-- ============================================
-- Test make_rng
-- ============================================

print("\n=== Testing make_rng ===")

local rng1 = control_flow.make_rng(42)
local v1 = rng1()
local v2 = rng1()
assert_equal(type(v1) == "number" and v1 >= 0 and v1 <= 1, true, "make_rng returns number in [0,1]")
assert_equal(type(v2) == "number" and v2 >= 0 and v2 <= 1, true, "make_rng returns number in [0,1] (2nd call)")

local rng2 = control_flow.make_rng(42)
local v3 = rng2()
assert_equal(v1 == v3, true, "make_rng with same seed produces same sequence")

-- ============================================
-- Test scan_long_bracket_end
-- ============================================

print("\n=== Testing scan_long_bracket_end ===")

local src1 = "local x = [=[hello]=]"
local pos1 = control_flow.scan_long_bracket_end(src1, 13, #src1)
assert_equal(pos1, 23, "scan_long_bracket_end with [=[...]=]")

local src2 = "local x = [====[hello]====]"
local pos2 = control_flow.scan_long_bracket_end(src2, 13, #src2)
assert_equal(pos2, 27, "scan_long_bracket_end with [====[...]====]")

local src3 = "local x = [=[unclosed"
local pos3 = control_flow.scan_long_bracket_end(src3, 13, #src3)
assert_equal(pos3, #src3 + 1, "scan_long_bracket_end with unclosed bracket returns n")

-- ============================================
-- Test scan_type_end
-- ============================================

print("\n=== Testing scan_type_end ===")

local type1 = "number"
local pos = control_flow.scan_type_end(type1, 1, #type1)
assert_equal(pos, #type1 + 1, "scan_type_end with simple type")

local type2 = "{number, string}"
local pos2 = control_flow.scan_type_end(type2, 1, #type2)
assert_equal(pos2, #type2 + 1, "scan_type_end with union type")

local type3 = "(number) -> string"
local pos3 = control_flow.scan_type_end(type3, 1, #type3)
assert_equal(pos3, #type3 + 1, "scan_type_end with function type")

-- ============================================
-- Test split_statements
-- ============================================

print("\n=== Testing split_statements ===")

-- Test simple statements
local simple1 = "local x = 1"
local result1 = control_flow.split_statements(simple1)
assert_equal(#result1.stmts, 1, "split_statements: single local assignment")
assert_equal(result1.stmts[1], "local x = 1", "split_statements: content matches")

-- Test multiple statements
local simple2 = "local x = 1 local y = 2"
local result2 = control_flow.split_statements(simple2)
assert_equal(#result2.stmts, 2, "split_statements: multiple statements")

-- Test with semicolons
local simple3 = "local x = 1; local y = 2"
local result3 = control_flow.split_statements(simple3)
assert_equal(#result3.stmts, 2, "split_statements: with semicolons")

-- Test with newlines
local simple4 = "local x = 1\nlocal y = 2"
local result4 = control_flow.split_statements(simple4)
assert_equal(#result4.stmts, 2, "split_statements: with newlines")

-- Test if statement
local if1 = "if x > 0 then print(x) end"
local result5 = control_flow.split_statements(if1)
assert_equal(#result5.stmts, 1, "split_statements: if statement")

-- Test for loop
local for1 = "for i = 1, 10 do print(i) end"
local result6 = control_flow.split_statements(for1)
assert_equal(#result6.stmts, 1, "split_statements: for loop")

-- Test while loop
local while1 = "while x < 10 do x = x + 1 end"
local result7 = control_flow.split_statements(while1)
assert_equal(#result7.stmts, 1, "split_statements: while loop")

-- Test function
local func1 = "function f(x) return x * 2 end"
local result8 = control_flow.split_statements(func1)
assert_equal(#result8.stmts, 1, "split_statements: function")

-- Test comments
local comment1 = "-- this is a comment\nlocal x = 1"
local result9 = control_flow.split_statements(comment1)
assert_equal(#result9.stmts, 1, "split_statements: with line comment")

local comment2 = "--[[ multi\nline\ncomment ]]\nlocal x = 1"
local result10 = control_flow.split_statements(comment2)
assert_equal(#result10.stmts, 1, "split_statements: with block comment")

-- Test strings
local str1 = "local x = 'hello'"
local result11 = control_flow.split_statements(str1)
assert_equal(#result11.stmts, 1, "split_statements: with string")

local str2 = "local x = [[multi\nline\nstring]]"
local result12 = control_flow.split_statements(str2)
assert_equal(#result12.stmts, 1, "split_statements: with multiline string")

-- Test break/continue detection
local break1 = "break"
local result13 = control_flow.split_statements(break1)
assert_equal(result13.tBreak, true, "split_statements: detects break")

local continue1 = "continue"
local result14 = control_flow.split_statements(continue1)
assert_equal(result14.tContinue, true, "split_statements: detects continue")

local goto1 = "goto label"
local result15 = control_flow.split_statements(goto1)
assert_equal(result15.tGoto, true, "split_statements: detects goto")

-- ============================================
-- Test hoist_local
-- ============================================

print("\n=== Testing hoist_local ===")

-- Test simple local
local local1 = "local x = 1"
local h1 = control_flow.hoist_local(local1)
assert_equal(#h1.names, 1, "hoist_local: simple local has 1 name")
assert_equal(h1.names[1], "x", "hoist_local: name is 'x'")
assert_equal(h1.code, "local x = 1", "hoist_local: code preserved")

-- Test multiple locals
local local2 = "local x, y = 1, 2"
local h2 = control_flow.hoist_local(local2)
assert_equal(#h2.names, 2, "hoist_local: multiple locals")
assert_equal(h2.names[1], "x", "hoist_local: first name")
assert_equal(h2.names[2], "y", "hoist_local: second name")

-- Test local without assignment
local local3 = "local x"
local h3 = control_flow.hoist_local(local3)
assert_equal(#h3.names, 1, "hoist_local: local without assignment")
assert_equal(h3.code, nil, "hoist_local: no code for declaration only")

-- Test local function
local local4 = "local function f(x) return x end"
local h4 = control_flow.hoist_local(local4)
assert_equal(#h4.names, 1, "hoist_local: local function")
assert_equal(h4.names[1], "f", "hoist_local: function name")

-- Test with attributes
local local5 = "@private local x = 1"
local h5 = control_flow.hoist_local(local5)
assert_equal(#h5.names, 1, "hoist_local: with attribute")

-- ============================================
-- Test flatten
-- ============================================

print("\n=== Testing flatten ===")

-- Test simple body
local body1 = "local x = 1\nprint(x)"
local flat1 = control_flow.flatten(body1)
assert_contains(flat1.code, "while true do", "flatten: contains while loop")
assert_contains(flat1.code, "break", "flatten: contains break")
assert_equal(flat1.stats.statements, 2, "flatten: correct statement count")

-- Test with return
local body2 = "return 42"
local flat2 = control_flow.flatten(body2)
assert_contains(flat2.code, "return 42", "flatten: preserves return")

-- Test multiple statements
local body3 = "local x = 1\nlocal y = 2\nprint(x + y)"
local flat3 = control_flow.flatten(body3)
assert_equal(flat3.stats.statements, 3, "flatten: multiple statements")

-- Test with local hoisting
local body4 = "local x = 1\nlocal y = x + 1\nprint(y)"
local flat4 = control_flow.flatten(body4)
assert_equal(flat4.stats.hoisted, 2, "flatten: hoists locals")

-- Test with options
local body5 = "local x = 1"
local flat5 = control_flow.flatten(body5, { seed = 123, junk = 2, pretty = true })
assert_equal(flat5.stats.junk, 2, "flatten: respects junk option")

-- Test with custom state variable
local body6 = "local x = 1"
local flat6 = control_flow.flatten(body6, { stateVar = "_custom" })
assert_contains(flat6.code, "_custom", "flatten: uses custom state var")

-- Test error on break
local body7 = "break"
assert_error(function() control_flow.flatten(body7) end, "flatten: errors on top-level break")

-- Test error on continue
local body8 = "continue"
assert_error(function() control_flow.flatten(body8) end, "flatten: errors on top-level continue")

-- Test error on goto
local body9 = "goto label"
assert_error(function() control_flow.flatten(body9) end, "flatten: errors on top-level goto")

-- Test error on empty body
local body10 = ""
assert_error(function() control_flow.flatten(body10) end, "flatten: errors on empty body")

-- Test with if statement
local body11 = "if x > 0 then print(x) end"
local flat11 = control_flow.flatten(body11)
assert_equal(flat11.stats.statements, 1, "flatten: handles if statement")

-- Test with for loop
local body12 = "for i = 1, 10 do print(i) end"
local flat12 = control_flow.flatten(body12)
assert_equal(flat12.stats.statements, 1, "flatten: handles for loop")

-- Test with while loop
local body13 = "while x < 10 do x = x + 1 end"
local flat13 = control_flow.flatten(body13)
assert_equal(flat13.stats.statements, 1, "flatten: handles while loop")

-- Test with function
local body14 = "function f(x) return x * 2 end"
local flat14 = control_flow.flatten(body14)
assert_equal(flat14.stats.statements, 1, "flatten: handles function")

-- Test with comments
local body15 = "-- comment\nlocal x = 1"
local flat15 = control_flow.flatten(body15)
assert_equal(flat15.stats.statements, 1, "flatten: handles comments")

-- Test with strings
local body16 = "local x = 'hello'\nprint(x)"
local flat16 = control_flow.flatten(body16)
assert_equal(flat16.stats.statements, 2, "flatten: handles strings")

-- Test with multiline strings
local body17 = "local x = [[multi\nline]]\nprint(x)"
local flat17 = control_flow.flatten(body17)
assert_equal(flat17.stats.statements, 2, "flatten: handles multiline strings")

-- Test with long bracket strings
local body18 = "local x = [=[long]=]\nprint(x)"
local flat18 = control_flow.flatten(body18)
assert_equal(flat18.stats.statements, 2, "flatten: handles long bracket strings")

-- Test with attributes
local body19 = "@private local x = 1\nprint(x)"
local flat19 = control_flow.flatten(body19)
assert_equal(flat19.stats.statements, 2, "flatten: handles attributes")

-- Test with type annotations (Luau)
local body20 = "local x: number = 1\nprint(x)"
local flat20 = control_flow.flatten(body20)
assert_equal(flat20.stats.statements, 2, "flatten: handles type annotations")

-- ============================================
-- Test Luau-specific features
-- ============================================

print("\n=== Testing Luau-specific features ===")

-- Test string interpolation
local body21 = "local x = 1\nlocal y = `value: {x}`\nprint(y)"
local flat21 = control_flow.flatten(body21)
assert_equal(flat21.stats.statements, 3, "flatten: handles string interpolation")

-- Test nested type annotations
local body22 = "local x: {number} = {1, 2, 3}"
local flat22 = control_flow.flatten(body22)
assert_equal(flat22.stats.statements, 1, "flatten: handles nested type annotations")

-- Test function types
local body23 = "local f: (number) -> number = function(x) return x * 2 end"
local flat23 = control_flow.flatten(body23)
assert_equal(flat23.stats.statements, 1, "flatten: handles function types")

-- ============================================
-- Test Edge Cases
-- ============================================

print("\n=== Testing Edge Cases ===")

-- Test deeply nested blocks
local body24 = "if x then if y then if z then print(1) end end end"
local flat24 = control_flow.flatten(body24)
assert_equal(flat24.stats.statements, 1, "flatten: handles deeply nested blocks")

-- Test multiple returns
local body25 = "if x then return 1 elseif y then return 2 else return 3 end"
local flat25 = control_flow.flatten(body25)
assert_equal(flat25.stats.statements, 1, "flatten: handles multiple returns")

-- Test complex expressions
local body26 = "local x = (1 + 2) * (3 - 4) / 5"
local flat26 = control_flow.flatten(body26)
assert_equal(flat26.stats.statements, 1, "flatten: handles complex expressions")

-- Test tables
local body27 = "local t = {a = 1, b = 2}\nprint(t.a)"
local flat27 = control_flow.flatten(body27)
assert_equal(flat27.stats.statements, 2, "flatten: handles tables")

-- Test varargs
local body28 = "local function f(...) return ... end"
local flat28 = control_flow.flatten(body28)
assert_equal(flat28.stats.statements, 1, "flatten: handles varargs")

-- ============================================
-- Summary
-- ============================================

print("\n" .. string.rep("=", 50))
print("Test Results:")
print("  Passed: " .. passed)
print("  Failed: " .. failed)
print("  Total:  " .. (passed + failed))
print(string.rep("=", 50))

if failed > 0 then
    os.exit(1)
end

return {
    passed = passed,
    failed = failed,
    total = passed + failed
}
