-- Makes a file of each clip, in the Resolve that Relay started. Run by resolve.ts.
-- The timecode and frame rate stay the camera's, because each is rendered as an individual clip.

local PROJECT = "Relay Proxies"
local INDIVIDUAL_CLIPS = 0
local START_SECONDS = 180
local BUSY = "busy"

local job = dofile(os.getenv("RELAY_JOB"))

io.stdout:setvbuf("no")

local function say(...)
  io.write(table.concat({ "RELAY", ... }, "\t") .. "\n")
end

local function sleep(seconds)
  os.execute("/bin/sleep " .. seconds)
end

-- Stops with a reason for people
local function must(value, problem)
  if not value then error(problem, 0) end
  return value
end

-- Scripts reach any Resolve that is open, so look before every try. Only the one without a window
-- is Relay's; a person's is never touched.
local function isRelaysOpen()
  local list, isOpen, isPersons = io.popen("/bin/ps -axo args="), false, false
  for line in list:lines() do
    if line:find("/Contents/MacOS/Resolve", 1, true) then
      if line:find("-nogui", 1, true) then isOpen = true else isPersons = true end
    end
  end
  list:close()
  if isPersons then error(BUSY, 0) end
  return isOpen
end

local function connect()
  for _ = 1, START_SECONDS / 2 do
    local resolve = isRelaysOpen() and Resolve()
    local manager = resolve and resolve:GetProjectManager()
    if manager then return resolve, manager end
    sleep(2)
  end
  error("Resolve didn't start. Open it once yourself to see if it asks for something.", 0)
end

-- Never the cloud library. Returns the one that was open, to put it back.
local function openLocalLibrary(manager)
  local before = manager:GetCurrentDatabase()
  if before and before.DbType == "Disk" then return nil end
  for _, library in ipairs(manager:GetDatabaseList() or {}) do
    if library.DbType == "Disk" then
      must(manager:SetCurrentDatabase(library), "Resolve couldn't open its local library.")
      return before
    end
  end
  error("Resolve has no local library on this Mac.", 0)
end

local function openProject(manager)
  manager:GotoRootFolder()
  local project = manager:LoadProject(PROJECT) or manager:CreateProject(PROJECT)
  return must(project, "Resolve couldn't open the project " .. PROJECT .. ".")
end

-- The clips Resolve can read, in order
local function importClips(pool)
  pool:SetCurrentFolder(pool:GetRootFolder())
  local clips = {}
  for number, clip in ipairs(job.clips) do
    local found = pool:ImportMedia({ clip.sequence or clip.file })
    if found and found[1] and found[1]:GetClipProperty("Type") == "Audio" then
      say("skipped", number)
      pool:DeleteClips({ found[1] })
    elseif found and found[1] then
      table.insert(clips, { number = number, media = found[1], folder = clip.folder })
    else
      say("failed", number, "Resolve can't read the camera file")
    end
  end
  return clips
end

-- One after another on a new timeline
local function placeClips(project, pool, clips)
  local timeline = must(pool:CreateEmptyTimeline("Relay " .. os.time()), "Resolve couldn't make a timeline.")
  project:SetCurrentTimeline(timeline)
  for _, clip in ipairs(clips) do
    must(pool:AppendToTimeline({ clip.media }), "Resolve couldn't put a clip on the timeline.")
  end
  local items = timeline:GetItemListInTrack("video", 1) or {}
  must(#items == #clips, "Resolve left a clip out of the timeline.")
  table.sort(items, function(a, b) return a:GetStart() < b:GetStart() end)
  for i, item in ipairs(items) do
    clips[i].markIn, clips[i].markOut = item:GetStart(), item:GetEnd() - 1
  end
  return timeline
end

-- Each clip has a folder of its own, so its file can't be mistaken for another's
local function addJobs(project, clips)
  local ids = {}
  for _, clip in ipairs(clips) do
    must(project:LoadRenderPreset(job.preset), "Render preset \"" .. job.preset .. "\" isn't in Resolve's local library.")
    project:SetCurrentRenderMode(INDIVIDUAL_CLIPS)
    must(project:SetRenderSettings({
      TargetDir = clip.folder,
      CustomName = "clip",
      SelectAllFrames = false,
      MarkIn = clip.markIn,
      MarkOut = clip.markOut,
    }), "Resolve refused the render settings.")
    clip.job = must(project:AddRenderJob(), "Resolve didn't add a render job.")
    table.insert(ids, clip.job)
  end
  return ids
end

local function statusOf(project, clip)
  local status = project:GetRenderJobStatus(clip.job) or {}
  return status.JobStatus or "Unknown"
end

local ENDED = { Complete = true, Failed = true, Cancelled = true }

local function waitForRenders(project, clips)
  local quiet = 0 -- looks in a row without any rendering
  while quiet < 5 do
    sleep(2)
    local ended = 0
    for _, clip in ipairs(clips) do
      if ENDED[statusOf(project, clip)] then ended = ended + 1 end
    end
    say("progress", ended)
    if ended == #clips then return end
    quiet = project:IsRenderingInProgress() and 0 or quiet + 1
  end
end

local function filesIn(folder)
  local quoted = "'" .. folder:gsub("'", "'\\''") .. "'"
  local list, files = io.popen("/bin/ls " .. quoted), {}
  for name in list:lines() do table.insert(files, folder .. "/" .. name) end
  list:close()
  return files
end

local function problemWith(project, clip, files)
  local status = statusOf(project, clip)
  if status ~= "Complete" then return "Resolve says: " .. status end
  if #files == 0 then return "Resolve didn't write a file" end
  if #files > 1 then return "The preset makes more than one file" end
  -- Resolve only links a proxy that matches its clip
  if not clip.media:LinkProxyMedia(files[1]) then
    return "Its timecode, frame rate or length isn't the same as the camera file's"
  end
end

local function report(project, clips)
  for _, clip in ipairs(clips) do
    local files = filesIn(clip.folder)
    local problem = problemWith(project, clip, files)
    if problem then say("failed", clip.number, problem) else say("made", clip.number, files[1]) end
  end
end

-- Only what this run added
local function tidy(project, pool, made)
  for _, clip in ipairs(made.clips or {}) do
    if clip.job then project:DeleteRenderJob(clip.job) end
  end
  if made.timeline then pool:DeleteTimelines({ made.timeline }) end
  local media = {}
  for _, clip in ipairs(made.clips or {}) do table.insert(media, clip.media) end
  if #media > 0 then pool:DeleteClips(media) end
end

local function makeFiles(project)
  local pool, made = project:GetMediaPool(), {}
  local ok, problem = pcall(function()
    made.clips = importClips(pool)
    if #made.clips == 0 then return end
    made.timeline = placeClips(project, pool, made.clips)
    must(project:StartRendering(addJobs(project, made.clips), false), "Resolve didn't start rendering.")
    waitForRenders(project, made.clips)
    report(project, made.clips)
  end)
  pcall(tidy, project, pool, made)
  if not ok then error(problem, 0) end
end

local resolve, manager, before
local ok, problem = pcall(function()
  resolve, manager = connect()
  before = openLocalLibrary(manager)
  local project = openProject(manager)
  local made, why = pcall(makeFiles, project)
  manager:SaveProject()
  manager:CloseProject(project)
  if not made then error(why, 0) end
end)
if before and before.DbType then pcall(function() manager:SetCurrentDatabase(before) end) end
if ok then say("finished") elseif problem == BUSY then say("busy") else say("error", tostring(problem)) end
if resolve then pcall(function() resolve:Quit() end) end
