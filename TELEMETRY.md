# Twin Studio에 실시간 값 보내기

## 이 PC의 CPU로 연결 확인하기

1. `Start.cmd`로 로컬 서버와 편집기를 열고 생산 공장을 선택합니다.
2. 화면에서 설비 ID를 확인합니다. 기본 공장의 첫 생산 설비는 `machine1`, 첫 로봇은 `robot1`입니다.
3. **화면 표시 및 데이터**에서 **외부 데이터**를 켭니다. 숫자도 보려면 **가동률 표시**를 켭니다.
4. 프로젝트 폴더의 PowerShell에서 아래 명령을 실행합니다. 선택한 ID가 다르면 `machine1`을 바꿉니다.

```powershell
node scripts/telemetry.mjs cpu machine1
```

2초마다 이 PC 전체의 CPU 사용률을 해당 ID로 보냅니다. 첫 전송은 두 번째 표본을 얻은 뒤에 이뤄집니다. `Ctrl+C`로 멈추세요. 새 값이 10초 동안 오지 않으면 편집기가 해당 설비의 **화면상 동작**을 멈춥니다. 다른 장비에는 값을 보내지 않습니다.

CPU 모드의 숫자는 장비에 연결된 실제 센서 수치와 구별해야 합니다. Node.js `os.cpus()`로 읽은 모든 논리 프로세서의 시간 변화를 합산해 `100 × (전체 증분 − 유휴 증분) ÷ 전체 증분`을 계산합니다. 0%면 `idle`, 그 외에는 `running`으로 보냅니다. 온도와 고장 여부는 추정하지 않습니다.

```powershell
# 1초 간격으로 세 번 보낸 뒤 자동 종료
node scripts/telemetry.mjs cpu robot1 --interval 1000 --count 3

# 동일 PC에서 서버가 다른 포트를 쓰는 경우
node scripts/telemetry.mjs cpu machine1 --port 47832
```

`--interval`은 밀리초 단위로 250~9,000을 지원합니다. 포트는 `--port`, `TWIN_PORT` 환경 변수, 기본값 `47831` 순으로 결정합니다. 이 도구는 같은 컴퓨터의 `127.0.0.1`에만 연결하고 리디렉션을 따르지 않습니다.

## 센서 출력 연결하기

측정 프로그램에서 **한 줄에 JSON 하나**를 표준 출력으로 보내면 `stdin` 모드가 순서대로 전달합니다. 센서 프로그램에서 로그를 내보낼 때는 표준 오류 채널을 사용하세요. 이 도구에는 특정 제어기나 센서의 통신 드라이버가 포함되어 있지 않습니다.

다음 명령은 연결 확인용 예시 값 한 건을 전송합니다.

```powershell
'{"id":"machine1","state":"running","utilization":76.5,"temperature":41.2}' | node scripts/telemetry.mjs stdin
```

여러 장비의 측정값도 한 번에 전송할 수 있습니다.

```powershell
'{"devices":[{"id":"robot1","state":"idle","utilization":0},{"id":"robot2","state":"fault","utilization":0,"temperature":58}]}' | node scripts/telemetry.mjs stdin
```

기존 측정 프로그램의 파일명이 `read-sensors.py`라면 다음과 같이 파이프로 연결합니다. 직접 작성하거나 장비에서 제공받은 프로그램 경로로 바꿔 사용하세요.

```powershell
python -u .\read-sensors.py | node scripts/telemetry.mjs stdin
```

| 필드 | 값 |
|---|---|
| `id` | 화면과 대소문자까지 일치하는 영문·숫자·`_`·`-` 조합 1~64자. `__proto__`, `constructor`, `prototype`은 사용하지 않습니다. |
| `state` | `running` 가동, `idle` 대기, `fault` 고장 |
| `utilization` | 0~100의 숫자, 단위는 % |
| `temperature` | 생략하거나 `null`로 보낼 수 있는 숫자, −273.15~5,000 °C |

한 줄은 최대 128,000바이트, `devices` 배열은 1~320개입니다. 같은 ID가 여러 번 있으면 마지막 값이 반영됩니다. 잘못된 줄은 전송하지 않고 행 번호를 표시한 뒤 다음 줄을 처리합니다. 오류가 한 번이라도 발생하면 종료 코드는 1입니다. 서버에 연결할 수 없거나 서버가 거부하면 즉시 중단합니다.

## HTTP로 직접 보내기

같은 PC의 프로그램에서 `http://127.0.0.1:47831/api/telemetry`에 `Content-Type: application/json`으로 POST할 수 있습니다. 로컬 스크립트의 요청에는 `Origin`, `Sec-Fetch-Site`를 붙이지 않습니다. 응답의 `accepted`는 반영한 고유 ID 수입니다. 화면상 장비와 일치하는지는 편집기에서도 확인하세요.

```powershell
Invoke-RestMethod -Method Get -Uri http://127.0.0.1:47831/api/telemetry
```

조회 결과에는 서버 시각 `now`와 ID별 마지막 수신 시각 `time`이 유닉스 밀리초로 들어 있습니다. 서버는 최근 값을 메모리에만 유지합니다. 5분이 지난 항목은 다음 조회 또는 갱신 시 정리되고 서버를 닫으면 모두 사라집니다. 외부 데이터 스위치는 화면 표시를 제어하므로 전송도 중지하려면 CLI를 종료하세요. 이 도구는 장비로 명령을 보내지 않습니다.
