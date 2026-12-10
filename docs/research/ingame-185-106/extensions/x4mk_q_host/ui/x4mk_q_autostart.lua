-- PROTOTYPE (x4-modkit#185/#106): starts the x4mk_q_start gamestart from the main menu, one second in.
local ffi = require("ffi")
local C = ffi.C
ffi.cdef[[ const char* GetGameStartName(); ]]
local startat
local started = false
local function onUpdate()
	if started or getElapsedTime() < startat then return end
	started = true
	DebugError("[x4mk] autostart: starting gamestart x4mk_q_start")
	NewGame("x4mk_q_start")
end
local function init()
	if ffi.string(C.GetGameStartName()) ~= "startmenu" then return end
	startat = getElapsedTime() + 1
	SetScript("onUpdate", onUpdate)
end
init()
