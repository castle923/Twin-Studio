[CmdletBinding()]
param(
    [ValidateSet('Check','Build','Open','Play','Benchmark')][string]$Action = 'Check',
    [string]$Scene,
    [string]$Engine,
    [ValidateSet('High','Epic')][string]$Quality = 'High',
    [ValidateRange(300,60000)][int]$Frames = 1200,
    [ValidateRange(0,30000)][int]$Warmup = 300
)
$ErrorActionPreference = 'Stop'
$project = Join-Path $PSScriptRoot 'DigitalTwin.uproject'
$marker = Join-Path $PSScriptRoot 'Saved\DigitalTwin\current.json'
$tools = Join-Path $PSScriptRoot 'Tools'
if (-not $Scene -and $Action -in @('Build','Check')) {
    $Scene = Join-Path $PSScriptRoot '..\scenes\kitchen.json'
}
if ($Scene) {
    $Scene = (Resolve-Path -LiteralPath $Scene).ProviderPath
    if (-not (Test-Path -LiteralPath $Scene -PathType Leaf) -or [IO.Path]::GetExtension($Scene) -ne '.json') {
        throw 'Provide a scene JSON file.'
    }
}

function Resolve-TwinEditor {
    param([string]$Requested)
    $candidates = @()
    if ($Requested) {
        $candidates += $Requested
    } else {
        if ($env:UE_ROOT) { $candidates += $env:UE_ROOT }
        $manifest = Join-Path $env:ProgramData 'Epic\UnrealEngineLauncher\LauncherInstalled.dat'
        if (Test-Path -LiteralPath $manifest) {
            $inventory = Get-Content -Raw -LiteralPath $manifest -Encoding UTF8 | ConvertFrom-Json
            $candidates += @($inventory.InstallationList | Where-Object { $_.AppName -match '^UE_5\.' } |
                Sort-Object { [version]($_.AppName -replace '^UE_', '' -replace '[^0-9.].*$', '') } -Descending |
                ForEach-Object { $_.InstallLocation })
        }
        $keys = 'HKLM:\SOFTWARE\EpicGames\Unreal Engine','HKLM:\SOFTWARE\WOW6432Node\EpicGames\Unreal Engine'
        foreach ($key in $keys) {
            $candidates += @(Get-ChildItem -LiteralPath $key -ErrorAction SilentlyContinue |
                Where-Object { $_.PSChildName -match '^5\.[0-9]+$' } |
                Sort-Object { [version]$_.PSChildName } -Descending | ForEach-Object { $_.GetValue('InstalledDirectory') })
        }
        foreach ($dir in @('D:\Epic Games','D:\Unreal','D:\UnrealEngine','D:\','C:\Program Files\Epic Games')) {
            $candidates += @(Get-ChildItem -Directory -LiteralPath $dir -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -match '^UE_5\.[0-9]+$' } |
                Sort-Object { [version]$_.Name.Substring(3) } -Descending | ForEach-Object { $_.FullName })
        }
    }
    foreach ($dir in $candidates) {
        if (-not $dir) { continue }
        $exe = if ([IO.Path]::GetFileName($dir) -eq 'UnrealEditor.exe') { $dir }
               else { [IO.Path]::Combine($dir, 'Engine\Binaries\Win64\UnrealEditor.exe') }
        if (Test-Path -LiteralPath $exe -PathType Leaf) { return (Resolve-Path -LiteralPath $exe).ProviderPath }
    }
}

function Start-TwinEditor {
    param([string[]]$Options, [switch]$Background)
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $editor
    $info.UseShellExecute = $false
    $info.WorkingDirectory = $PSScriptRoot
    $info.Arguments = '"' + $project + '" ' + ($Options -join ' ')
    if ($Background) {
        $info.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
        $info.CreateNoWindow = $true
    }
    if ($Scene) { $info.EnvironmentVariables['TWIN_INPUT'] = $Scene }
    $info.EnvironmentVariables['TWIN_RUN'] = $runId
    return [System.Diagnostics.Process]::Start($info)
}

function Wait-TwinEditor {
    param([System.Diagnostics.Process]$Job, [int]$Minutes)
    if (-not $Job.WaitForExit($Minutes * 60000)) {
        throw "Editor PID $($Job.Id) still running after $Minutes min. Check $log. No process was terminated."
    }
    if ($Job.ExitCode -ne 0) { throw "UE exited with code $($Job.ExitCode). Check $log" }
}

$editor = Resolve-TwinEditor $Engine
if ($Action -eq 'Check') {
    & python.exe -B (Join-Path $tools 'check_scene.py') $Scene
    if ($LASTEXITCODE -ne 0) { throw 'Scene validation failed.' }
    if ($editor) { Write-Host "Editor located: $editor" }
    else { Write-Host 'UnrealEditor.exe not found. Only the layout was checked.' }
    return
}
if (-not $editor) { throw 'Unreal Editor was not found. Install UE 5.x or use -Engine with its root directory.' }
$runId = [guid]::NewGuid().ToString('N')
$logDir = Join-Path $PSScriptRoot 'Saved\Logs'
[void][IO.Directory]::CreateDirectory($logDir)
$log = Join-Path $logDir ("Twin-$Action-$runId.log")
$base = @('-NoSplash', '-NoSourceControl', '-dx12', ('-abslog="' + $log + '"'))
Write-Host "Using $editor"
Write-Host "Log: $log"
if ($Action -eq 'Build') {
    $py = Join-Path $PSScriptRoot 'Content\Python\build_interior.py'
    $opts = $base + @('-unattended', '-nosound', ('-ExecutePythonScript="' + $py + '"'))
    $job = Start-TwinEditor -Options $opts -Background
    Wait-TwinEditor -Job $job -Minutes 90
}
if (-not (Test-Path -LiteralPath $marker)) { throw "No built map. Use -Action Build. Check $log" }
$status = Get-Content -LiteralPath $marker -Raw -Encoding UTF8 | ConvertFrom-Json
if ($Action -eq 'Build' -and $status.runId -ne $runId) { throw "The previous map was preserved. This build did not finish. Check $log" }
$map = $status.map
if ($map -notmatch '^/Game/DigitalTwin/Room_[a-f0-9]{12}(_[0-9]+)?$') { throw 'Invalid map marker.' }
$level = Join-Path $PSScriptRoot ('Content\' + $map.Substring(6).Replace('/','\') + '.umap')
if (-not (Test-Path -LiteralPath $level -PathType Leaf)) { throw 'Map asset missing. Run Build first.' }
if ($Scene -and (Get-FileHash -LiteralPath $Scene -Algorithm SHA256).Hash -ne $status.sceneSha256) {
    throw 'Plan changed or this map is for a different plan. Use -Action Build with the desired -Scene.'
}
Write-Host "Map: $map  Engine at build: $($status.engine)"
if ($Action -eq 'Build') { $status; return }
if ($Action -eq 'Open') {
    [void](Start-TwinEditor -Options (@($map) + $base))
    return
}
$qualityLevel = if ($Quality -eq 'High') { 2 } else { 3 }
$commands = @("sg.ViewDistanceQuality $qualityLevel","sg.AntiAliasingQuality $qualityLevel",
    "sg.ShadowQuality $qualityLevel","sg.GlobalIlluminationQuality $qualityLevel",
    "sg.ReflectionQuality $qualityLevel","sg.PostProcessQuality $qualityLevel",
    "sg.TextureQuality $qualityLevel","sg.EffectsQuality $qualityLevel",
    "sg.FoliageQuality $qualityLevel","sg.ShadingQuality $qualityLevel",
    'r.DynamicRes.OperationMode 0','r.ScreenPercentage 100','r.VSync 0','t.MaxFPS 0')
$opts = @($map,'-game','-ResX=1920','-ResY=1080','-NoVSync') + $base
if ($Action -eq 'Play') {
    $commands += @('stat fps')
    $opts += @('-windowed', ('-ExecCmds="' + ($commands -join ',') + '"'))
    [void](Start-TwinEditor -Options $opts)
    return
}
$python = (Get-Command python.exe -ErrorAction Stop).Source
$profiler = Join-Path $PSScriptRoot 'Saved\Profiling\CSV'
$known = @(Get-ChildItem -LiteralPath $profiler -File -Filter '*.csv' -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty FullName)
$total = $Frames + $Warmup
$commands += @("csvprofile frames=$total")
$opts += @('-fullscreen','-ForceRes','-NoSound','-unattended','-csvCompression=0',
    '-ExitAfterCsvProfiling', ('-ExecCmds="' + ($commands -join ',') + '"'))
Write-Host "UE 1920x1080 $Quality - requested $Frames frames following $Warmup warmup frames. Keep the game in focus."
$job = Start-TwinEditor -Options $opts
Wait-TwinEditor -Job $job -Minutes 30
$captures = @(Get-ChildItem -LiteralPath $profiler -File -Filter '*.csv' | Where-Object { $_.FullName -notin $known })
if ($captures.Count -ne 1) { throw "Expected one new CSV. Found $($captures.Count). Check $log" }
$csvPath = $captures[0].FullName
& $python -B (Join-Path $tools 'summarize.py') $csvPath --warmup $Warmup --frames $Frames --quality $Quality --log $log --map $map
if ($LASTEXITCODE -ne 0) { throw "Could not verify the capture. Review $csvPath and $log." }
