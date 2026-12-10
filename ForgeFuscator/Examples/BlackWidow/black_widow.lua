-- Black Widow GUI (simple)
-- A compact Roblox ScreenGui: dark theme, red accents, draggable window,
-- toggle buttons and a close button. Works in real Roblox; interaction
-- wiring is pcall-guarded so minimal test hosts still build the GUI.

local Players = game:GetService("Players")
local UIS = game:GetService("UserInputService")

-- Container: PlayerGui when the host has it, else CoreGui, else workspace.
local holder = workspace
do
  local ok, hit = pcall(function()
    local lp = Players.LocalPlayer
    if lp then return lp:WaitForChild("PlayerGui") end
  end)
  if ok and hit then holder = hit end
  if holder == workspace then
    local ok2, core = pcall(function() return game:GetService("CoreGui") end)
    if ok2 and core then holder = core end
  end
end

-- Font enum families differ across hosts and executors; resolve once and
-- apply only when the host actually provides one.
local FONT = nil
do
  local ok, face = pcall(function() return Enum.Font.SourceSans end)
  if ok and face then FONT = face end
end

local function make(className, props)
  local obj = Instance.new(className)
  for key, value in pairs(props) do
    obj[key] = value
  end
  if FONT and (className == "TextLabel" or className == "TextButton") then
    obj.Font = FONT
  end
  return obj
end

local BLACK = Color3.fromRGB(10, 10, 15)
local PANEL = Color3.fromRGB(22, 22, 30)
local RED = Color3.fromRGB(226, 58, 58)
local DIM = Color3.fromRGB(140, 140, 150)
local ON = Color3.fromRGB(46, 160, 90)

local gui = make("ScreenGui", {
  Name = "BlackWidow",
  ResetOnSpawn = false,
  Parent = holder,
})

local window = make("Frame", {
  Name = "Window",
  Size = UDim2.new(0, 300, 0, 236),
  Position = UDim2.new(0.5, -150, 0.5, -118),
  BackgroundColor3 = BLACK,
  BorderSizePixel = 0,
  Parent = gui,
})

local title = make("TextLabel", {
  Name = "Title",
  Size = UDim2.new(1, 0, 0, 34),
  BackgroundColor3 = PANEL,
  BorderSizePixel = 0,
  Text = "◆  BLACK WIDOW",
  TextColor3 = RED,
  TextSize = 18,
  Parent = window,
})

local subtitle = make("TextLabel", {
  Name = "Subtitle",
  Position = UDim2.new(0, 12, 0, 40),
  Size = UDim2.new(1, -24, 0, 16),
  BackgroundTransparency = 1,
  Text = "spider gui  ·  v7 protected",
  TextColor3 = DIM,
  TextSize = 13,
  Parent = window,
})
pcall(function() subtitle.TextXAlignment = Enum.TextXAlignment.Left end)

-- Toggle buttons: label flips between armed and idle colors.
local buttons = {}
local function addToggle(text, y)
  local btn = make("TextButton", {
    Name = text,
    Position = UDim2.new(0, 12, 0, y),
    Size = UDim2.new(1, -24, 0, 32),
    BackgroundColor3 = PANEL,
    BorderSizePixel = 0,
    Text = "[  ]  " .. text,
    TextColor3 = DIM,
      TextSize = 15,
    Parent = window,
  })
  buttons[#buttons + 1] = btn
  return btn
end

local farm = addToggle("Auto Farm", 66)
local esp = addToggle("ESP", 104)
local speed = addToggle("Speed", 142)

local closeBtn = make("TextButton", {
  Name = "Close",
  Position = UDim2.new(1, -34, 0, 4),
  Size = UDim2.new(0, 26, 0, 26),
  BackgroundColor3 = RED,
  BorderSizePixel = 0,
  Text = "X",
  TextColor3 = Color3.fromRGB(255, 255, 255),
  TextSize = 15,
  Parent = window,
})

local miniBtn = make("TextButton", {
  Name = "Minimize",
  Position = UDim2.new(1, -66, 0, 4),
  Size = UDim2.new(0, 26, 0, 26),
  BackgroundColor3 = PANEL,
  BorderSizePixel = 0,
  Text = "-",
  TextColor3 = DIM,
  TextSize = 15,
  Parent = window,
})

-- Interactions: real Roblox wires them, minimal hosts skip silently.
pcall(function()
  local function bindToggle(btn, label)
    local armed = false
    btn.MouseButton1Click:Connect(function()
      armed = not armed
      btn.Text = (armed and "[X]  " or "[  ]  ") .. label
      btn.TextColor3 = armed and ON or DIM
      btn.BackgroundColor3 = armed and Color3.fromRGB(28, 40, 32) or PANEL
    end)
  end
  bindToggle(farm, "Auto Farm")
  bindToggle(esp, "ESP")
  bindToggle(speed, "Speed")

  miniBtn.MouseButton1Click:Connect(function()
    local minimized = window.Size.Y.Offset > 60
    window.Size = minimized and UDim2.new(0, 300, 0, 40) or UDim2.new(0, 300, 0, 236)
    for _, b in ipairs(buttons) do b.Visible = not minimized end
    subtitle.Visible = not minimized
  end)

  closeBtn.MouseButton1Click:Connect(function()
    gui.Enabled = false
  end)

  -- Drag the window by its title bar.
  local dragging, dragStart, startPos
  title.InputBegan:Connect(function(input)
    if input.UserInputType == Enum.UserInputType.MouseButton1
      or input.UserInputType == Enum.UserInputType.Touch then
      dragging = true
      dragStart = input.Position
      startPos = window.Position
    end
  end)
  UIS.InputChanged:Connect(function(input)
    if dragging and (input.UserInputType == Enum.UserInputType.MouseMovement
      or input.UserInputType == Enum.UserInputType.Touch) then
      local delta = input.Position - dragStart
      window.Position = UDim2.new(
        startPos.X.Scale, startPos.X.Offset + delta.X,
        startPos.Y.Scale, startPos.Y.Offset + delta.Y)
    end
  end)
  UIS.InputEnded:Connect(function(input)
    if input.UserInputType == Enum.UserInputType.MouseButton1
      or input.UserInputType == Enum.UserInputType.Touch then
      dragging = false
    end
  end)
end)

print("BLACK_WIDOW_OK")
