-- Pemasang pembaca web untuk SUMMIT KIT.
-- Cara pakai: buka game di Roblox Studio (jangan sedang Play), tempel seluruh isi file ini di Command Bar, tekan Enter, lalu publish.
-- Aman dijalankan berulang: script yang sudah dipasang diperbarui, bukan digandakan.

local MODULE = [==[
-- Membaca pengaturan dari Kaii Summit Panel (DataStore KaiiWebConfig) dan menerapkannya ke modul pengaturan kit.
-- Kalau sebuah bagian dimatikan di web, nilai asli kit dipakai lagi.
local DataStoreService = game:GetService("DataStoreService")
local HttpService = game:GetService("HttpService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local ATTRIBUTE = "KaiiWebSummitJSON"
local WAIT_SERVER, WAIT_CLIENT = 8, 20

local Web = { Config = nil, Version = 0 }
local bound = {}
local state = "idle"

local function copy(v)
	if type(v) ~= "table" then return v end
	local out = {}
	for k, x in v do out[k] = copy(x) end
	return out
end

local function restore(t, d, key)
	t[key] = copy(d[key])
end

local function asset(id, default)
	return id and id > 0 and "rbxassetid://" .. string.format("%d", id) or default
end

local APPLY = {}

function APPLY.passes(t, d, c)
	local p = c.passes or {}
	local function pick(id, default) return id and id > 0 and id or default end
	t.VIPGamepassID = pick(p.vip, d.VIPGamepassID)
	t.VIPGiftProductID = pick(p.giftVip, d.VIPGiftProductID)
	t.Tool1GamepassID = pick(p.tool1, d.Tool1GamepassID)
	t.Tool2GamepassID = pick(p.tool2, d.Tool2GamepassID)
end

function APPLY.roles(t, d, c)
	local s = c.staff
	for role, default in d.Roles do
		local ids = default
		if s and s.on then
			ids = {}
			for _, u in s.roles and s.roles[role] or {} do table.insert(ids, u.id) end
		end
		local list = t.Roles[role]
		table.clear(list)
		for _, id in ids do table.insert(list, id) end
	end
end

function APPLY.checkpoint(t, d, c)
	restore(t, d, "AllowSkipCheckpoint")
	restore(t, d, "RewardSummits")
	restore(t, d, "Sounds")
	local k = c.checkpoint
	if not (k and k.on) then return end
	t.AllowSkipCheckpoint = k.allowSkip
	t.RewardSummits.Easy, t.RewardSummits.Hard = k.easy, k.hard
	t.Sounds.Checkpoint = asset(k.soundCheckpoint, d.Sounds.Checkpoint)
	t.Sounds.Summit = asset(k.soundSummit, d.Sounds.Summit)
end

function APPLY.donation(t, d, c)
	local o = c.donation
	t.GlobalMinimum = o and o.on and o.globalMinimum or d.GlobalMinimum
end

function APPLY.effects(t, d, c)
	local o = c.donation
	for _, name in { "Hammer", "Nuke", "BlackHole" } do
		restore(t, d, name)
		local e = o and o.on and o.effects and o.effects[name]
		if e then
			t[name].enabled, t[name].min, t[name].duration = e.enabled, e.min, e.duration
			t[name].max = e.max > 0 and e.max or math.huge
		end
	end
	restore(t, d, "Fireworks")
	if o and o.on then t.Fireworks.enabled = o.fireworks end
end

function APPLY.coil(t, d, c)
	local o = c.coil
	local on = o and o.on
	t.DefaultWalkSpeed = on and o.walk or d.DefaultWalkSpeed
	local speeds = on and { Coil = o.coil, Coil_Community = o.community, CoilVIP = o.vip } or {}
	for name, info in d.CoilLocations do
		t.CoilLocations[name].Speed = speeds[name] or info.Speed
		local place = game
		for part in string.gmatch(info.Path, "[^%.]+") do place = place and place:FindFirstChild(part) end
		for _, tool in place and place:GetChildren() or {} do
			if tool:IsA("Tool") and string.find(string.lower(tool.Name), "coil") then
				t.ToolSpeeds[tool.Name] = t.CoilLocations[name].Speed
			end
		end
	end
end

function APPLY.streamer(t, d, c)
	restore(t, d, "Runner")
	local s = c.streamer
	if not (s and s.on) then return end
	t.Runner.Cooldown, t.Runner.DefaultValue, t.Runner.MaxValue, t.Runner.AllowSpam = s.cooldown, s.defaultValue, s.maxValue, s.allowSpam
end

-- bagian isi game: hanya dipakai kit yang punya CommunityConfig, MusicData, StickerData, MenuConfig, LookConfig, DanceConfig, dan CarryConfig
function APPLY.community(t, d, c)
	local o = c.community
	t.GroupId = o and o.on and o.group and o.group > 0 and o.group or d.GroupId
end

function APPLY.music(t, d, c)
	local o = c.music
	local on = o and o.on
	local hidden, list = {}, {}
	for _, id in on and o.hidden or {} do hidden[string.format("rbxassetid://%d", id)] = true end
	for _, x in on and o.extra or {} do
		table.insert(list, { Name = x.name, Artist = x.artist, ID = string.format("rbxassetid://%d", x.id) })
	end
	for _, track in d.Tracks do
		if not hidden[track.ID] then table.insert(list, copy(track)) end
	end
	table.clear(t.Tracks)
	for _, track in #list > 0 and list or d.Tracks do table.insert(t.Tracks, copy(track)) end
end

function APPLY.stickers(t, d, c)
	restore(t, d, "Slots")
	local o = c.stickers
	if not (o and o.on) then return end
	for i, slot in t.Slots do
		local w = o.slots and o.slots[i]
		if w then
			if w.image > 0 then
				slot.ImageId = string.format("rbxthumb://type=Asset&id=%d&w=420&h=420", w.image)
				slot.Custom = true
			end
			slot.SoundId = asset(w.sound, slot.SoundId)
		end
	end
end

function APPLY.menu(t, d, c)
	local o = c.menu
	for key in d do t[key] = not (o and o.on and o[key] == false) end
end

function APPLY.look(t, d, c)
	local o = c.look
	local on = o and o.on
	t.Theme = on and o.theme or d.Theme
	t.AirControl = on and o.air or d.AirControl
end

-- race: hanya saat tidak ada balapan; kalau sedang berjalan, dipakai setelah RaceSystem:Reset()
function APPLY.race(t, d, c)
	local o = c.race
	local on = o and o.on
	local key = on and HttpService:JSONEncode(o) or "off"
	if key == (t.WebKey or "off") then return end
	if t.State ~= "Idle" then
		t.WebPending = true
		return
	end
	t.WebKey = key
	restore(t, d, "Settings")
	restore(t, d, "TeamList")
	t.Mode = on and o.mode or d.Mode
	local s = t.Settings
	if on then
		s.Speed, s.Laps, s.CountdownRegister, s.CountdownStart = o.speed, o.laps, o.register, o.countdown
		s.WinCount, s.LigaWinCount = o.winners, o.ligaWinners
		for i = 1, 20 do
			s.LigaPoints[i] = o.ligaPoints and o.ligaPoints[i] or 0
			s.TeamPoints[i] = o.teamPoints and o.teamPoints[i] or 0
		end
		if o.teams and #o.teams > 0 then t.TeamList = copy(o.teams) end
	end
	s.Points = s.LigaPoints
	for uid, team in t.TeamAssign do
		if not table.find(t.TeamList, team) then t.TeamAssign[uid] = nil end
	end
end

function APPLY.dance(t, d, c)
	local o = c.dance
	local on = o and o.on
	t.Sync = not (on and o.sync == false)
	t.Hidden = {}
	for _, id in on and o.hidden or {} do t.Hidden[string.format("%d", id)] = true end
	t.Extra = copy(on and o.extra or {})
end

function APPLY.carry(t, d, c)
	local o = c.carry
	local on = o and o.on
	for _, name in { "Piggyback", "BridalCarry", "GandenganKiri", "GandenganKanan" } do
		t[name] = not (on and o[name] == false)
	end
	t.Distance = on and o.distance or d.Distance
	t.Timeout = on and o.timeout or d.Timeout
end

local function apply(name)
	local b = bound[name]
	if not (b and Web.Config) then return end
	local ok, err = pcall(APPLY[name], b.t, b.d, Web.Config)
	if not ok then warn("[KaiiWebSummit] Bagian " .. name .. " gagal diterapkan: " .. tostring(err)) end
end

-- yang dikirim ke pemain: tanpa webhook Discord
local function publicJSON(config)
	local c = copy(config or {})
	c.discord = nil
	return HttpService:JSONEncode(c)
end

local function accept(value)
	if type(value) == "table" and type(value.config) == "table" and value.version ~= Web.Version then
		Web.Config, Web.Version = value.config, value.version
		for name in bound do apply(name) end
		ReplicatedStorage:SetAttribute(ATTRIBUTE, publicJSON(Web.Config))
		return true
	end
	return false
end

-- server: baca ulang DataStore. Hasil: berhasil dibaca, ada perubahan
function Web.Refresh()
	local ok, value = pcall(function() return DataStoreService:GetDataStore("KaiiWebConfig"):GetAsync("config") end)
	if not ok then return false, false end
	return true, accept(value)
end

local function fromAttribute()
	local json = ReplicatedStorage:GetAttribute(ATTRIBUTE)
	local ok, c = pcall(function() return HttpService:JSONDecode(json) end)
	if ok and type(c) == "table" then
		Web.Config = c
		for name in bound do apply(name) end
	end
end

local function load()
	if state == "idle" then
		state = "loading"
		if RunService:IsServer() then
			task.spawn(function()
				for attempt = 1, 3 do
					if Web.Refresh() then break end
					if attempt < 3 then task.wait(attempt) end
				end
				if not Web.Config then ReplicatedStorage:SetAttribute(ATTRIBUTE, "{}") end
				state = "ready"
			end)
		else
			ReplicatedStorage:GetAttributeChangedSignal(ATTRIBUTE):Connect(function()
				fromAttribute()
				state = "ready"
			end)
			if ReplicatedStorage:GetAttribute(ATTRIBUTE) then
				fromAttribute()
				state = "ready"
			end
		end
	end
	local started, limit = os.clock(), RunService:IsServer() and WAIT_SERVER or WAIT_CLIENT
	while state ~= "ready" and os.clock() - started < limit do task.wait(0.05) end
end

-- dipanggil di baris terakhir modul pengaturan kit
function Web.bind(name, t)
	if not RunService:IsRunning() then return t end
	bound[name] = { t = t, d = copy(t) }
	load()
	apply(name)
	return t
end

-- server saja: URL webhook Discord dari web, atau nil
function Web.webhook()
	if RunService:IsServer() then load() end
	local url = Web.Config and Web.Config.discord and Web.Config.discord.webhook
	return url ~= "" and url or nil
end

function Web.default(name)
	local b = bound[name]
	return b and copy(b.d) or nil
end

function Web.reapply(name)
	apply(name)
end

Web._apply = APPLY
Web._copy = copy
Web._publicJSON = publicJSON

return Web
]==]

local SERVER = [==[
-- Sisi server Kaii Summit Panel: cek pengaturan tiap menit, pengumuman, event summit, restart, dan laporan versi.
local VERSION = "v3" -- samakan dengan versi file di web induk

local DataStoreService = game:GetService("DataStoreService")
local HttpService = game:GetService("HttpService")
local MessagingService = game:GetService("MessagingService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local KaiiModule = ReplicatedStorage:WaitForChild("KaiiModule")
local Web = require(KaiiModule:WaitForChild("Kaii_Module"):WaitForChild("KaiiWebSummit"))
local Remotes = KaiiModule:WaitForChild("KaiiRemotes")
local Announce = Remotes:WaitForChild("AdminRemotes"):WaitForChild("ReceiveAnnouncement")
local Notify = Remotes:WaitForChild("NotificationEvent")
local Store = DataStoreService:GetDataStore("KaiiWebConfig")

local function announce(title, text, player)
	if player then Announce:FireClient(player, title, text, game.CreatorType == Enum.CreatorType.User and game.CreatorId or 0, "Admin")
	else Announce:FireAllClients(title, text, game.CreatorType == Enum.CreatorType.User and game.CreatorId or 0, "Admin") end
end

-- pengumuman dan sambutan
local lastText
local function announcement()
	local a = Web.Config and Web.Config.announcement
	return a and a.enabled and a.text ~= "" and a.text or nil
end
local function checkAnnouncement()
	local text = announcement()
	if text ~= lastText then
		lastText = text
		if text then announce("Announcement", text) end
	end
end
local function greet(player)
	task.wait(8)
	if not player.Parent then return end
	local welcome = Web.Config and Web.Config.game and Web.Config.game.welcome
	if welcome and welcome ~= "" then Notify:FireClient(player, welcome, Color3.new(1, 1, 1)) end
	local text = announcement()
	if text then
		task.wait(3)
		if player.Parent then announce("Announcement", text, player) end
	end
end

-- event bonus summit
local eventAt, running = 0, nil
local function setEvent(e)
	if type(e) ~= "table" or type(e.at) ~= "number" or e.at <= eventAt then return end
	eventAt = e.at
	local left = (tonumber(e["until"]) or 0) - os.time()
	local bonus = math.floor(tonumber(e.bonus) or 0)
	if bonus > 0 and left > 0 then
		local token = {}
		running = token
		_G.ActiveSummitEvent = bonus
		announce("GLOBAL EVENT", ("🎉 EVENT SUMMIT! Tambahan +%d Summit selama %d menit!"):format(bonus, math.ceil(left / 60)))
		task.delay(left, function()
			if running ~= token then return end
			running = nil
			_G.ActiveSummitEvent = 0
			announce("EVENT BERAKHIR", "Event Summit telah berakhir!")
		end)
	elseif running then
		running = nil
		_G.ActiveSummitEvent = 0
		announce("EVENT BERAKHIR", "Event Summit telah dihentikan!")
	end
end
local function readEvent()
	local ok, e = pcall(Store.GetAsync, Store, "event")
	if ok then setEvent(e) end
end

-- pesan langsung dari web
local restarting = false
local function onMessage(topic, fn)
	task.spawn(function()
		for attempt = 1, 4 do
			local ok = pcall(MessagingService.SubscribeAsync, MessagingService, topic, function(message)
				local good, data = pcall(HttpService.JSONDecode, HttpService, message.Data)
				if good and type(data) == "table" then fn(data) end
			end)
			if ok then return end
			task.wait(attempt * 5)
		end
		warn("[KaiiWebSummit] Tidak bisa berlangganan topik " .. topic)
	end)
end
onMessage("KaiiSummitEvent", setEvent)
onMessage("KaiiRestart", function(data)
	if restarting or RunService:IsStudio() then return end
	restarting = true
	local delay = math.clamp(tonumber(data.delay) or 30, 5, 120)
	announce("Announcement", ("Server akan restart dalam %d detik. Silakan masuk lagi setelahnya."):format(delay))
	task.wait(delay)
	local function kick(player) player:Kick("Server diperbarui. Silakan masuk lagi.") end
	Players.PlayerAdded:Connect(kick)
	for _, player in Players:GetPlayers() do kick(player) end
end)

-- laporan versi untuk menu "Rbxm File" di web
local function report()
	pcall(Store.UpdateAsync, Store, "kitStatus", function(old)
		local v, now = type(old) == "table" and old or {}, os.time()
		if RunService:IsStudio() then
			v.studio = { version = VERSION, at = now }
			return v
		end
		local servers = {}
		for id, t in type(v.servers) == "table" and v.servers or {} do
			if now - (tonumber(t) or 0) < 900 then servers[id] = t end
		end
		servers[game.JobId] = now
		v.version, v.placeId, v.at, v.servers = VERSION, game.PlaceId, now, servers
		return v
	end)
end

-- daftar gerakan bawaan untuk halaman "Dance" di web
local function reportDance()
	local assets = KaiiModule:FindFirstChild("KaiiAssets")
	local folder = assets and assets:FindFirstChild("Animations")
	if not (folder and KaiiModule.Kaii_Module:FindFirstChild("DanceConfig")) then return end
	local items, lines = {}, {}
	for _, tab in { "Dance", "Emote" } do
		for _, anim in folder:FindFirstChild(tab) and folder[tab]:GetChildren() or {} do
			local id = anim:IsA("Animation") and not anim:GetAttribute("KaiiWeb") and tonumber(string.match(anim.AnimationId, "%d+"))
			if id then table.insert(items, { id = id, name = anim.Name, tab = tab }) end
		end
	end
	table.sort(items, function(a, b)
		if a.name ~= b.name then return a.name < b.name end
		return a.id < b.id
	end)
	local function signature(list)
		table.clear(lines)
		for i, x in list do lines[i] = string.format("%d|%s|%s", x.id, x.name, x.tab) end
		return table.concat(lines, "\n")
	end
	local ok, old = pcall(Store.GetAsync, Store, "systemDance")
	if not ok or (type(old) == "table" and type(old.items) == "table" and signature(old.items) == signature(items)) then return end
	pcall(Store.SetAsync, Store, "systemDance", { version = os.time(), items = items })
end

-- ID group untuk JoinGroup (script itu sandbox, tidak boleh memuat modul)
local function shareGroup()
	local module = KaiiModule.Kaii_Module:FindFirstChild("CommunityConfig")
	if module then ReplicatedStorage:SetAttribute("KaiiCommunityGroup", require(module).GroupId) end
end
shareGroup()

-- daftar lagu bawaan untuk halaman "Musik" di web
local function reportMusic()
	local module = KaiiModule.Kaii_Module:FindFirstChild("MusicData")
	if not module then return end
	require(module)
	local base = Web.default and Web.default("music")
	if not base then return end
	local tracks = {}
	for _, track in base.Tracks do
		table.insert(tracks, { id = tonumber(string.match(track.ID, "%d+")), name = track.Name, playlist = track.Artist })
	end
	local ok, old = pcall(Store.GetAsync, Store, "systemMusic")
	if not ok or (type(old) == "table" and type(old.tracks) == "table" and HttpService:JSONEncode(old.tracks) == HttpService:JSONEncode(tracks)) then return end
	pcall(Store.SetAsync, Store, "systemMusic", { version = os.time(), tracks = tracks })
end

lastText = announcement() -- pemain yang masuk menerimanya lewat greet
Players.PlayerAdded:Connect(greet)
for _, player in Players:GetPlayers() do task.spawn(greet, player) end

task.wait(5) -- AdminServerSystem mengosongkan event saat mulai
readEvent()
report()
task.spawn(reportMusic)
task.spawn(reportDance)
local minutes = 0
while true do
	task.wait(60)
	minutes += 1
	Web.Refresh()
	shareGroup()
	checkAnnouncement()
	readEvent()
	if minutes % 5 == 0 then report() end
end
]==]

local REQ = 'require(game:GetService("ReplicatedStorage"):WaitForChild("KaiiModule"):WaitForChild("Kaii_Module"):WaitForChild("KaiiWebSummit"))'

-- mengubah isi modul pengaturan supaya nilainya melewati KaiiWebSummit.bind
local function patchConfig(source, name)
	if source:find("KaiiWebSummit", 1, true) then return source, "sudah terpasang" end
	local code = source:gsub("%s+$", "")
	local body, var = code:match("^(.*)\n%s*return%s+([%a_][%w_]*)$")
	if body then return body .. ("\nreturn %s.bind(%q, %s)\n"):format(REQ, name, var), "dipasang" end
	local n
	code, n = code:gsub("^return%s*{", "local Pengaturan = {", 1)
	if n == 1 and code:sub(-1) == "}" then return code .. ("\n\nreturn %s.bind(%q, Pengaturan)\n"):format(REQ, name), "dipasang" end
	return nil, "bentuk script tidak dikenali"
end
local function patchDiscord(source)
	if source:find("KaiiWebSummit", 1, true) then return source, "sudah terpasang" end
	local code, n = source:gsub("PostAsync%(WEBHOOK_URL,", function() return "PostAsync(" .. REQ .. ".webhook() or WEBHOOK_URL," end)
	if n == 0 then return nil, "bentuk script tidak dikenali" end
	return code, "dipasang"
end

local function install()
	local RS, SSS = game:GetService("ReplicatedStorage"), game:GetService("ServerScriptService")
	assert(not game:GetService("RunService"):IsRunning(), "Hentikan Play dulu.")
	local kit = assert(RS:FindFirstChild("KaiiModule"), "ReplicatedStorage.KaiiModule tidak ada. Pasang SUMMIT KIT dulu.")
	local mods = assert(kit:FindFirstChild("Kaii_Module"), "KaiiModule.Kaii_Module tidak ada.")
	local server = assert(SSS:FindFirstChild("KaiiServer"), "ServerScriptService.KaiiServer tidak ada.")
	local admin = assert(server:FindFirstChild("KaiiAdmin"), "KaiiServer.KaiiAdmin tidak ada.")
	local don = kit:FindFirstChild("KaiiDonation")
	local jobs = {
		{ mods:FindFirstChild("PengaturanPemilik"), "passes" }, { mods:FindFirstChild("OverheadConfig"), "roles" },
		{ mods:FindFirstChild("CheckpointConfig"), "checkpoint" }, { mods:FindFirstChild("DonationConfig"), "donation" },
		{ don and don:FindFirstChild("DonationEffectConfig"), "effects" }, { mods:FindFirstChild("CoilSpeedConfig"), "coil" },
		{ mods:FindFirstChild("StreamerConfig"), "streamer" }, { admin:FindFirstChild("DiscordWebhookSystem"), "discord" },
	}
	-- siapkan semua perubahan dulu; kalau ada yang tidak cocok, tidak ada yang diubah
	local writes = {}
	for _, job in jobs do
		local target, name = job[1], job[2]
		assert(target, "Script untuk bagian '" .. name .. "' tidak ditemukan. Tidak ada yang diubah.")
		local code, note
		if name == "discord" then code, note = patchDiscord(target.Source) else code, note = patchConfig(target.Source, name) end
		assert(code, target:GetFullName() .. ": " .. note .. ". Tidak ada yang diubah.")
		table.insert(writes, { target, code, note })
	end
	local function put(parent, class, name, source)
		local s = parent:FindFirstChild(name) or Instance.new(class)
		s.Name, s.Source, s.Parent = name, source, parent
	end
	local history = game:GetService("ChangeHistoryService")
	local recording = history:TryBeginRecording("KaiiWebSummit", "Pasang web SUMMIT KIT")
	put(mods, "ModuleScript", "KaiiWebSummit", MODULE)
	put(admin, "Script", "KaiiWebSummitServer", SERVER)
	for _, w in writes do
		if w[1].Source ~= w[2] then w[1].Source = w[2] end
		print("[KaiiWebSummit] " .. w[1].Name .. ": " .. w[3])
	end
	if recording then history:FinishRecording(recording, Enum.FinishRecordingOperation.Commit) end
	print("[KaiiWebSummit] Selesai. Coba Play, lalu publish game.")
end

if _G.KAII_SUMMIT_TES then return { MODULE = MODULE, SERVER = SERVER, patchConfig = patchConfig, patchDiscord = patchDiscord } end
install()
