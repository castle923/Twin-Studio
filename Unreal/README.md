# 언리얼에서 공간을 열고 FPS 측정하기

이 폴더는 UE5용 콘텐츠 전용 프로젝트입니다. 웹 편집기의 v1 JSON을 에디터에서 한 번 읽어 별도 레벨로 저장합니다. C++ 빌드와 외부 가구 파일은 필요하지 않습니다. 기본 입력은 [월넛 주방](../scenes/kitchen.json)입니다.

**먼저 `Build`를 실행하세요.** `.uproject`만 열면 빈 시작 맵이 보입니다. `Build`가 끝나면 `Open`으로 생성한 레벨을 열거나 `Play`로 탐색할 수 있습니다.

## 준비와 실행

프로젝트 최상위 폴더에서 PowerShell 7(`pwsh.exe`)으로 실행합니다. `Check`와 결과 집계에는 로컬 Python 3.10 이상이 필요합니다. `Build`는 UE5 에디터에 포함된 Python을 사용합니다. 프로젝트에는 Python Editor Script Plugin과 Editor Scripting Utilities가 활성화되어 있습니다.

```powershell
# 언리얼이 없어도 실행할 수 있는 도면·좌표 검사
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Check
python.exe -B .\Unreal\Tools\test_offline.py

# 언리얼 에디터를 설치한 후, 같은 프로젝트가 열려 있지 않을 때 레벨 생성
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Build

# 생성된 레벨을 편집기로 열기
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Open

# 편집기와 다른 실행 창을 닫은 뒤, 게임 모드에서 직접 둘러보기
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Play
```

기본 비행 시점에서 마우스로 둘러보고 W·A·S·D로 이동합니다. `Play`는 FPS 표시를 요청합니다. 탐색을 종료할 때는 해당 창에서 Alt+F4를 사용하세요. 편집기에서는 월드 아웃라이너의 `Architecture`, `Furniture`, `Models`, `Terrain`, `Lighting`, `Tour` 폴더에서 개별 부품을 선택할 수 있습니다.

설치 경로를 찾지 못했거나 여러 버전이 있다면 `-Engine`에 사용할 설치 폴더를 지정하세요. 다음은 경로 예시입니다.

```powershell
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Build -Engine 'D:\Epic Games\UE_5.8' -Scene '.\scenes\kitchen.json'
```

지원하는 자동 검색 위치에는 Epic Games Launcher의 설치 목록, Windows 레지스트리, `D:\Epic Games`, `D:\Unreal`, `D:\UnrealEngine`, `C:\Program Files\Epic Games` 아래의 `UE_5.x` 폴더가 있습니다. `UE_ROOT` 환경 변수도 읽습니다. 여러 버전을 설치했다면 `Open`, `Play`, `Benchmark`에도 같은 `-Engine`을 지정하세요.

## 장면을 바꿀 때

웹에서 저장한 현재 공간은 아래처럼 지정합니다. 첫 번째 명령은 에디터 없이 배치와 외부 모델 대체 여부를 확인합니다.

```powershell
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Check -Scene '.\scenes\current.json'
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Build -Scene '.\scenes\current.json'
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Open -Scene '.\scenes\current.json'
```

| 공간 | 레벨 구성 |
|---|---|
| 주방, 사무실, 카페, 로비, 사용자 공간 | 벽체·개구부·바닥·등기구·가구와 시작 시점 |
| 생산 공장, 물류 창고, 지하철 역사 | 큰 바닥 구획, 천장 보, 고천장용 조명, 설비를 내려다보는 시점 |
| 캠핑장, 도시 | 지형, 외부 대기와 일광, 부지 전체를 보는 상공 시점 |

`environment`가 빠진 기존 JSON은 주방으로 읽습니다. `openRoof: true`를 지정하면 건물 외벽과 천장 없이 야외 지면을 만듭니다. 캠핑장과 도시에서는 기본으로 켜집니다. 직육면체·원기둥·구를 조합한 `assembly`는 최대 64개 부품의 좌표, 회전, 색과 비율을 반영합니다. 공장 로봇, 컨베이어, 차량과 전동차 등은 정지된 편집용 모형입니다.

**외부 GLB 모델은 언리얼 레벨에 형상 그대로 들어가지 않습니다.** `asset`은 치수와 위치를 유지하는 상자에 `GLB PROXY`라고 표시합니다. `Check`의 `proxyGroups` 목록과 언리얼 아웃라이너의 `GLB_Proxy` 폴더에서 해당 항목을 확인할 수 있습니다. 측정된 FPS에도 대체 모형의 부하가 반영됩니다. 장면당 웹 항목은 최대 320개이며 변환된 도형이 24,000개를 넘으면 더 작은 구역으로 나눠야 합니다.

웹에서 저장한 JSON을 `-Scene`에 지정해 다시 `Build`합니다. 기본 6.6 × 5.6 × 2.85m 주방은 가구 등 15개 항목을 360개 기본 도형과 7개 포인트 라이트로 구성합니다. 재질은 색·거칠기·금속성·발광 강도를 조절할 수 있는 인스턴스입니다. 가구는 부품별 메시를 묶어 표현하고 창밖은 단순한 배경 모형으로 처리합니다.

- 치수는 cm이며 `x, y`는 바닥면 중심이고 `z`는 물체 하단입니다. `rot`은 평면도에서 시계 방향 각도입니다.
- 창과 문은 가장 가까운 벽을 분할해 개구부를 냅니다. 문짝은 고정입니다. 싱크 수전과 식탁 장식 등 일부 세부 요소는 자체 모형입니다.
- 레벨은 `Unreal/Content/DigitalTwin/Room_*.umap`에 새 이름으로 저장합니다. 이미 생성된 레벨은 덮어쓰지 않습니다. 여러 레벨이 같은 마감 재질을 공유할 수 있습니다.
- `Open`, `Play`, `Benchmark`는 `Unreal/Saved/DigitalTwin/current.json`의 마지막 성공 레벨을 사용합니다. 각 명령에 `-Scene`을 함께 주면 파일 해시를 비교해 다른 도면으로 만든 레벨을 잘못 여는 일을 방지합니다.
- 웹에서의 변경은 재생성할 때 반영됩니다. 언리얼에서 수정한 내용은 웹으로 역전송되지 않습니다. 언리얼 변환기는 저장된 도면만 사용하고 자체 사진 분석과 VR 헤드셋 연동은 제공하지 않습니다.

## 동일한 위치에서 FHD 성능 비교

첫 실행에서는 셰이더 준비 시간이 길 수 있습니다. `Play`에서 조명과 재질이 안정화된 후 창을 닫고, 다른 3D 작업을 멈춘 상태에서 아래 두 명령을 한 번에 하나씩 실행하세요. 측정 중에는 게임을 앞에 두고 시점과 창 크기를 그대로 둡니다.

```powershell
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Benchmark -Quality High
pwsh.exe -NoProfile -File .\Unreal\Run.ps1 -Action Benchmark -Quality Epic
```

실행기는 에디터의 `-game` 모드로 해당 레벨을 시작합니다. 요청 조건은 DX12, 렌더 해상도 1920×1080, 화면 비율 100%, VSync·FPS 제한 해제, 동적 해상도 끄기, 소프트웨어 Lumen입니다. 장면을 이동하면서 측정하거나 패키징한 실행 파일의 성능은 달라질 수 있습니다.

각 실행에서 Unreal CSV Profiler가 1,500프레임을 수집하도록 설정합니다. 첫 300프레임은 제외합니다. 필요하면 `-Warmup 600 -Frames 1800` 등으로 조정하세요.

- 원본과 집계 결과는 `Unreal/Saved/Profiling/CSV/`의 `*.csv`와 `*.summary.json`에 저장됩니다.
- 평균 FPS는 1,000을 측정 구간의 평균 프레임 시간(ms)으로 나눈 값입니다. 1% low는 가장 느린 1% 프레임의 평균 시간에 같은 계산을 적용합니다. `p95FrameMs`, `p99FrameMs`가 크면 일부 프레임의 지연이 큽니다.
- 집계기는 새 CSV 1개, 올바른 맵의 로딩 로그, 유효한 `FrameTime`, 필요한 프레임 수를 확인합니다. 품질과 해상도는 **요청 설정**입니다. 출력된 `loggedViewportOrTargetSizes`는 엔진 로그에서 찾은 크기이며 실제 표시 해상도가 불확실할 때는 로그와 디스플레이 설정을 함께 확인하세요.
- 로딩 또는 집계에 실패했다면 `Unreal/Saved/Logs/Twin-*.log`에서 `DigitalTwin failed`, `LogPython`, `LoadMap`, `CSV`를 확인하세요. 명령이 시간 제한을 넘겨도 실행 중인 프로세스를 강제 종료하지 않습니다.

## 검증 범위와 기술 문서

오프라인 검사는 방·가구의 좌표, 조명 수, 개구부, 조립체 좌표 변환, 외부 모델 대체, 입력 오류, 합성 CSV 집계를 확인합니다. Node.js와 웹 모듈이 있으면 9가지 추가 환경의 실제 웹 배치도 함께 검사합니다. 실제 언리얼 실행과 FPS는 `Build` 및 `Benchmark`가 해당 PC에서 성공한 뒤 확인할 수 있습니다.

[에디터 Python 실행 방식](https://dev.epicgames.com/documentation/en-us/unreal-engine/scripting-the-unreal-editor-using-python)과 [UE 명령줄 옵션](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-command-line-arguments-reference)은 Epic 공식 문서를 참조하세요.
