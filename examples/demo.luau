type Item = { name: string, score: number }
local function identity<T>(value: T): T
  return value
end
local total: number = 0
for _, value in {1, 2, 3, 4} do
  if value == 2 then continue end
  total += value
end
local item: Item = {name = identity("Luau"), score = total}
local status = if item.score == 8 then "ok" else "bad"
print(`{item.name}:{item.score}:{status}`)
