param([ValidateSet('Open','Benchmark','Check','Play')][string]$Action='Check')
$ErrorActionPreference='Stop'
$root=Split-Path -Path $PSScriptRoot -Parent
$runner=Join-Path $root 'Unreal\Run.ps1'
$scene=Join-Path $root 'scenes\current.json'
if (!(Test-Path -LiteralPath $scene)){ $scene=Join-Path $root 'scenes\kitchen.json' }
Write-Host "설계 파일 $scene"
& $runner -Action Check -Scene $scene
if ($Action -eq 'Check'){return}
try {
    & $runner -Action Build -Scene $scene
    if ($Action -eq 'Benchmark') {
        foreach ($tier in 'High','Epic') {
            Write-Host "FHD $tier 측정 중에는 언리얼 창을 전면에 유지해 주세요."
            & $runner -Action Benchmark -Quality $tier -Scene $scene
        }
        Write-Host '결과는 Unreal\Saved\Profiling\CSV 폴더에 있습니다.'
    } else {
        & $runner -Action $Action -Scene $scene
    }
} catch {
    if ($_.Exception.Message -like '*Unreal Editor was not found*') {
        Write-Host 'Epic Games Launcher에서 Unreal Engine 5를 먼저 설치해 주세요. 런처만 설치된 경우 편집기를 실행할 수 없습니다.' -ForegroundColor Yellow
    }
    throw
}
