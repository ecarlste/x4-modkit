local ffi = require("ffi")
local C = ffi.C
ffi.cdef[[
	const char* GetGameStartName();
]]

local gamestart = nil
local delay = 1
local startat
local started = false

local function onUpdate()
	if started or getElapsedTime() < startat then
		return
	end
	started = true
	NewGame(gamestart)
end

local function init()
	if gamestart == nil or ffi.string(C.GetGameStartName()) ~= "startmenu" then
		return
	end
	startat = getElapsedTime() + delay
	SetScript("onUpdate", onUpdate)
end

init()
