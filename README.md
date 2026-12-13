# contrib-tracker

팀 프로젝트 **기여도 보고서**를 만들어 주는 Claude Code 플러그인입니다 (MVP).

- **hook**이 팀원별 Claude Code 작업 과정(세션·요청·파일 편집·명령 실행)을 저장소 안 `.contrib/logs/<팀원>.jsonl`에 자동으로 기록합니다.
- **`/contrib-report` skill**이 그 기록과 로컬 `git log`를 합쳐 교수님 제출용 보고서 초안(`reports/draft-YYYY-MM-DD.md`, 한국어 격식체)을 씁니다.

원칙은 네 가지입니다.

1. 기여는 **커밋된 결과물**로만 인정합니다.
2. hook 기록은 git이 못 보여주는 **노력·과정, AI 활용 방식, 의도**를 보여주는 맥락 자료입니다.
3. 점수나 순위를 매기지 않고, 근거(커밋 해시·요청 인용)가 붙은 사실만 씁니다.
4. Claude Code를 안 쓴 팀원의 커밋은 "직접 작업 (과정 기록 없음)"으로 표시합니다. 기록이 없다는 것이 0을 뜻하지는 않습니다.

> 전체 설계는 [PLAN.md](PLAN.md), MVP 명세는 [CLAUDE.md](CLAUDE.md), 실사용 검증 결과는 [scenario/RESULT.md](scenario/RESULT.md)에 있습니다.

---

## 목차

1. [폴더 구성](#1-폴더-구성)
2. [준비물](#2-준비물)
3. [팀 저장소에서 사용하기](#3-팀-저장소에서-사용하기)
4. [혼자 시나리오 돌려 보기](#4-혼자-시나리오-돌려-보기) ← 처음이면 여기부터
5. [단위 테스트](#5-단위-테스트)
6. [알려진 한계](#6-알려진-한계)

---

## 1. 폴더 구성

```
contrib-tracker/                  # 이 저장소 (clone한 폴더)
├── contrib-tracker/              # 플러그인 본체 ← 3장의 <플러그인>은 이 폴더
│   ├── .claude-plugin/plugin.json
│   ├── hooks/hooks.json          # SessionStart/End, UserPromptSubmit, PostToolUse(Failure) → record.js
│   ├── scripts/
│   │   ├── record.js             # hook 진입점: 기록 한 줄 append (항상 exit 0)
│   │   ├── collect.js            # git + 로그 → 지표 JSON (결정적)
│   │   ├── check-report.js       # 보고서 초안 완료 조건 검사
│   │   └── lib/                  # identity, condense, redact, config, log, glob
│   ├── skills/contrib-report/SKILL.md
│   ├── templates/                # team.json, config.json, report.md, gitattributes, gitignore
│   └── test/                     # node --test (실제 hook 페이로드 fixture 포함)
├── scenario/                     # 혼자 해 보는 실사용 시나리오 (4장)
│   ├── run-all.sh                # 01~08 전체 실행
│   ├── 01-setup.sh … 08-check.sh
│   ├── lib.sh, check-checklist.js
│   ├── RESULT.md                 # 2026-12-12 실행 결과와 발견 사항
│   └── result/                   # 그때 생성된 보고서 초안·데이터·대화 기록
├── CLAUDE.md  MVP.md  PLAN.md
└── README.md
```

## 2. 준비물

| 항목 | 확인 방법 |
|---|---|
| Node.js 18 이상 | `node --version` |
| git | `git --version` |
| Claude Code CLI, 로그인된 상태 | `claude --version`, `claude auth status` (`"loggedIn": true`가 아니면 `claude auth login`) |
| (Windows) Git Bash | 시나리오 스크립트는 bash 스크립트입니다. Git for Windows에 포함되어 있습니다 |

외부 npm 패키지는 쓰지 않습니다 (`npm install` 불필요).

---

## 3. 팀 저장소에서 사용하기

MVP에는 `/contrib-init`이 없으므로 템플릿을 직접 복사합니다.

**⓪ 플러그인 받기** (팀원 각자, 팀 저장소 **밖**에)

```bash
git clone https://github.com/csb10073/contrib-tracker.git
```

아래 `<플러그인>`은 clone한 폴더 **안의** `contrib-tracker/` 폴더입니다. 예를 들어 `C:\Users\me\contrib-tracker`에 clone했다면 `<플러그인>` = `C:\Users\me\contrib-tracker\contrib-tracker`입니다. 저장소가 비공개라면 팀원을 GitHub 저장소의 Collaborator로 초대해야 clone할 수 있습니다.

명령은 bash 기준입니다. Windows에서는 Git Bash를 권장합니다. PowerShell에서도 ①의 명령이 동작하지만, `>>`로 만든 `.gitattributes`·`.gitignore`에 BOM과 CRLF가 붙습니다 (git은 그대로 인식합니다).

**① 설정 파일 넣기** (팀원 한 명이 한 번, 커밋해서 공유)

```bash
cd <팀 저장소>
mkdir -p .contrib
cp <플러그인>/templates/team.json   .contrib/team.json     # 팀원 id·이름·이메일을 고친다
cp <플러그인>/templates/config.json .contrib/config.json
cat <플러그인>/templates/gitattributes >> .gitattributes    # 로그 파일 merge=union
cat <플러그인>/templates/gitignore     >> .gitignore        # .contrib/errors.log
git add .contrib .gitattributes .gitignore && git commit -m "기여 기록 설정"
```

`team.json`의 `emails`에는 팀원마다 다음 두 가지를 **처음부터** 모두 넣습니다. `id`는 영문 소문자·숫자·`-`·`_`만 쓸 수 있습니다.

- 각자 컴퓨터의 `git config user.email` 값 (컴퓨터가 여러 대면 전부)
- GitHub noreply 주소 `숫자+아이디@users.noreply.github.com` (GitHub → Settings → Emails에서 확인). GitHub 웹에서 생긴 커밋, 즉 저장소를 만들 때의 Initial commit, 웹에서 파일 수정, squash merge 등은 이 주소로 기록됩니다. 빠지면 그 커밋이 보고서에 "미등록 작성자"로 나옵니다.

**② 플러그인을 켜고 평소처럼 작업**

```bash
claude --plugin-dir <플러그인>
```

- **세션을 열 때마다** `--plugin-dir`를 붙여야 합니다. 빠뜨리면 경고 없이 아무것도 기록되지 않습니다. 그 세션에서 Claude가 만든 결과물을 커밋하면 보고서에는 "직접 작업 (과정 기록 없음)"으로 나오고, 그 줄 수가 AI 편집 비율의 분모에만 더해져 비율이 실제보다 낮아집니다. 작업 후 `.contrib/logs/<내 id>.jsonl`이 늘었는지 가끔 확인하세요.
- `.contrib/team.json`이 있는 저장소에서만 기록합니다. 다른 프로젝트에는 아무것도 남기지 않습니다.
- 내 이메일이 team.json에 없으면 세션 시작 때 경고가 뜨고, 기록은 `.contrib/logs/_unregistered.jsonl`로 갑니다. 경고를 봤다면:
  1. 세션을 끝내고 team.json `emails`에 그 이메일을 추가해 커밋합니다. 다음 세션부터 내 로그 파일에 기록됩니다.
  2. 그 전에 쌓인 기록은 내 기록으로 **옮겨지지 않습니다**. `_unregistered.jsonl`도 커밋해 두면 보고서 9장에 "미등록 기록 N건"으로 밝혀집니다.

**③ 결과물과 내 로그를 같은 커밋에** (MVP는 자동 stage가 없음)

```bash
git add src/... .contrib/logs/<내 id>.jsonl
git commit -m "무엇을 왜 했는지"
git push
```

커밋 메시지에 **이유**를 적어 두면 보고서가 그것으로 의도를 서술합니다. 같이 한 작업은 커밋 메시지 끝에 `Co-authored-by: 이름 <이메일>`을 붙이면 공동 기여로 잡힙니다.

**④ 보고서 초안 만들기** (팀원 누구나)

```bash
git pull                      # 모든 팀원이 push 했는지 먼저 확인
claude --plugin-dir <플러그인>
> /contrib-report                         # 전체 기간
> /contrib-report --since 2026-11-01 --until 2026-12-15
```

`reports/draft-YYYY-MM-DD.md`(보고서)와 `reports/draft-YYYY-MM-DD.data.json`(근거 지표)이 생깁니다. **팀원 전원이 읽고 확인한 뒤** 제출하세요.

보고서를 만든 뒤 남는 것:

- **`reports/`**: 초안을 저장소에 커밋하면, 다음 보고서에서 그 줄 수가 커밋한 사람의 추가 줄로 잡힙니다. 커밋해서 공유하려면 먼저 `.contrib/config.json`의 `exclude`에 `"reports/**"`를 추가하세요. 커밋하지 않고 파일로 공유해도 됩니다.
- **내 로그 변경**: 보고서를 만든 세션도 `.contrib/logs/<내 id>.jsonl`에 기록됩니다. 다음 작업 커밋에 함께 넣으면 됩니다. 이 요청은 어떤 커밋에도 연결되지 않으므로 보고서 서술에는 쓰이지 않습니다.
- 보고서는 **HEAD에 커밋된 기록만** 읽습니다. 커밋하지 않은 로그나 pull하지 않은 팀원의 커밋은 반영되지 않습니다.

> **개인정보 안내**: 요청 원문(코드 블록은 `[코드 N줄 생략]`, API 키·비밀번호 형식은 `[REDACTED]`로 바뀐 뒤)과 실행한 명령이 저장소에 커밋되어 팀원 모두가 볼 수 있습니다. 저장소가 공개면 기록도 공개됩니다. 원문을 남기기 싫으면 `.contrib/config.json`에서 `"prompt": { "mode": "none" }`으로 바꾸세요 (글자 수만 기록).

---

## 4. 혼자 시나리오 돌려 보기

GitHub 계정이나 실제 팀원 없이, 한 컴퓨터에서 **가상 팀원 3명**으로 플러그인 전체 흐름을 확인합니다 ([CLAUDE.md](CLAUDE.md) 7장). 가상 팀원의 Claude Code 세션은 스크립트가 `claude -p`로 **실제로 실행**합니다.

### 4.1 무엇을 흉내 내나

```
remote.git  (GitHub 역할, bare 저장소)
 ├── pc-a   ← A와 B가 번갈아 쓰는 "컴퓨터" (git config user.email 로 팀원 전환)
 └── pc-c   ← C가 쓰는 "컴퓨터" (Claude Code 안 씀)
```

| 스크립트 | 누가 | 하는 일 | 확인하려는 것 |
|---|---|---|---|
| `01-setup.sh` | C | bare 원격 저장소 생성, `.contrib` 설정과 README를 직접 커밋해 push, `pc-a` clone | 직접 작업 커밋 |
| `02-a-features.sh` | A | 규칙·제약을 담은 요청으로 기능 2개 구현·커밋. 코드 블록을 붙인 요청, 가짜 슬랙 토큰·API 키가 든 요청. `npm install`로 lock 파일 생성 | 요청↔커밋 연결, `[코드 N줄 생략]`, `[REDACTED]`, lock 파일 제외 |
| `03-a-debug.sh` | A | 자정 넘김 버그를 한 세션에서 4번의 요청(재현 → 원인 → 기준 결정 → 수정)으로 약 66분 디버깅 후 소규모 커밋 | **고노력 소변경**, 디버깅 요청 분류 |
| `04-b.sh` | B | 요청 1개로 대시보드 대량 생성, 짧은 "고쳐줘" 요청, 40분 방치 후 커밋 안 할 실험. 미등록 이메일로 세션 1회 후 push | 30분 넘는 공백 제외, 미연결 요청, `_unregistered.jsonl`과 경고 |
| `05-b-more.sh` | B | 600명 분 샘플 데이터 페이지를 요청 1개로 생성(800줄 이상), 짧은 요청으로 제목 수정 후 push | **저노력 대변경** |
| `06-c.sh` | C | `pc-c`에서 회의록 `.md`, 발표 자료 `.pptx`를 이유를 적은 메시지로 커밋 (`Co-authored-by: 에이`), `git pull`로 합류 후 push | 산출물, 공동 작성, 머지 후 집계 |
| `07-report.sh` | A | `pc-a`에서 pull 후 `/contrib-report` 실행, `check-report.js`로 검사 | 보고서 9개 섹션·근거 |
| `08-check.sh` | — | CLAUDE.md 8장 체크리스트 12항목 자동 점검 | PASS/FAIL 표 |

**시간 흉내**: 60분 디버깅이나 40분 방치를 실제로 기다리지 않습니다. 스크립트가 "시뮬레이션 시계"(`$SCN/offset_ms`)를 들고 있다가 다음 두 곳에 같은 시각을 넣습니다.

- hook 기록: 테스트 전용 환경변수 `CONTRIB_TRACKER_CLOCK_OFFSET_MS`를 통해 시각을 밉니다.
- 커밋 시각: `GIT_AUTHOR_DATE`로 넣습니다.

시나리오는 4일 전 저녁부터 시작해 하루씩 진행합니다. 시각 말고는 Claude 세션·hook·git이 모두 실제로 동작합니다.

### 4.2 비용과 시간

- Claude 세션은 약 14회입니다. 가상 팀원은 `sonnet`, 보고서 생성은 `opus`를 씁니다. 사용량(요금)이 발생합니다.
- 전체 실행에 보통 **20~40분** 걸립니다. 보고서 생성이 가장 오래 걸립니다.
- 모델을 바꾸려면 `MODEL=haiku REPORT_MODEL=sonnet`처럼 환경변수를 줍니다. 다만 모델이 약하면 생성 분량이나 디버깅 흐름이 기준(500줄 이상, 20줄 이하)에 못 미칠 수 있습니다.

### 4.3 실행

테스트 저장소를 만들 **빈 디렉터리**를 `SCN`으로 지정합니다. 이 프로젝트 폴더 밖으로 잡으세요. `01-setup.sh`는 `$SCN` 안의 `remote.git`, `pc-a`, `pc-c`를 지우고 새로 만듭니다.

**Git Bash / macOS / Linux**

```bash
cd contrib-tracker               # clone한 이 저장소의 최상위 폴더
export SCN="$HOME/contrib-scenario"
bash scenario/run-all.sh
```

**Windows PowerShell에서 Git Bash 호출**

```powershell
$env:SCN = "$HOME\contrib-scenario"; & "C:\Program Files\Git\bin\bash.exe" scenario/run-all.sh
```

**Claude Code 안에서** (Claude에게 "README 4장대로 시나리오 실행해"라고 맡기는 경우)

위 Git Bash 명령을 그대로 쓰면 됩니다. 하위 세션을 방해하는 환경변수는 `lib.sh`가 지웁니다. 다만 20~40분이 걸려 일반 명령 제한 시간(기본 2분)을 넘기므로, **백그라운드로 실행하고 출력을 파일로 남기라고** 함께 요청하세요.

```bash
export SCN="$HOME/contrib-scenario" && bash scenario/run-all.sh > "$SCN.log" 2>&1
```

한 단계씩 보고 싶으면 차례대로 실행합니다. 순서를 지켜야 하며, 단계마다 결과를 확인할 수 있습니다.

```bash
export SCN="$HOME/contrib-scenario"
bash scenario/01-setup.sh
bash scenario/02-a-features.sh
bash scenario/03-a-debug.sh
bash scenario/04-b.sh
bash scenario/05-b-more.sh
bash scenario/06-c.sh
bash scenario/07-report.sh
bash scenario/08-check.sh
```

### 4.4 결과 확인

**① 자동 점검** (`08-check.sh`). 정상이면 이렇게 끝납니다 (2026-12-12 실행 결과):

```
PASS   1. 4종 hook 기록, errors.log 0건
PASS   3. 코드 블록 생략·가짜 키 마스킹
PASS   6. A의 커밋마다 연결 요청 1개 이상
        a7c8ad6:1건, 1283761:2건, d31e69a:4건
PASS   7. A 디버깅 = 고노력 소변경, B 생성 = 저노력 대변경
        high-small: d31e69a(16줄·67.8분) / quick-large: 82c5486(821줄·1.9분)
PASS   8. C 커밋 = 직접 작업, 시간 0 아님 (null)
...
12/12 통과
```

**② 보고서 읽기**: `$SCN/pc-a/reports/draft-YYYY-MM-DD.md`. 특히 다음을 직접 읽어 보세요.

- **4장 팀원별 기여**: 문장마다 커밋 해시나 요청 인용이 붙었는지
- **5장 노력과 과정**: A 디버깅 커밋의 "고노력 소변경", B 생성 커밋의 "저노력 대변경", C의 "직접 작업 (과정 기록 없음)"
- **6장 AI 활용 방식**: A(설계 지시·디버깅 위주, 긴 요청)와 B(구현 요청 위주, 짧은 요청)의 차이가 인용과 함께 드러나는지

예전 실행에서 만든 보고서는 [scenario/result/draft-2026-12-12.md](scenario/result/draft-2026-12-12.md)에서 미리 볼 수 있습니다.

**③ 원자료 들여다보기**

```bash
cd "$SCN/pc-a"
git log --format="%h %ad %ae %s" --date=format:"%m-%d %H:%M"   # 시뮬레이션 날짜로 찍힌 커밋
tail -n 5 .contrib/logs/a.jsonl                                   # hook 기록 (JSONL)
grep REDACTED .contrib/logs/a.jsonl                               # 마스킹된 요청
node <플러그인>/scripts/collect.js --repo . > /tmp/data.json      # 보고서가 쓰는 지표
cat "$SCN/transcript.md"                                          # 가상 팀원 요청과 Claude 응답 전체
```

### 4.5 직접 확인: team.json 없는 저장소에는 기록하지 않음

자동 점검 2번은 단위 테스트로 대신합니다. 실제 세션으로 확인하려면 다음을 실행합니다. 일반 터미널에서도, Claude Code 안(Claude에게 실행을 맡기거나 `!`로 직접 입력)에서도 그대로 동작하도록 한 블록으로 묶었습니다.

```bash
(
  # Claude Code 안에서 실행할 때만: 부모 세션의 환경변수가 하위 claude 인증을 방해할 수 있어 지운다 (4.6, 괄호 밖에는 영향 없음)
  [ -n "$CLAUDECODE" ] && unset $(env | grep -E '^(CLAUDE|ANTHROPIC|AI_AGENT)' | grep -v '^ANTHROPIC_API_KEY=' | cut -d= -f1)
  mkdir -p /tmp/noteam && cd /tmp/noteam && git init -q && echo hi > a.txt
  claude -p "a.txt 내용을 hello로 바꿔줘" --plugin-dir <플러그인> --permission-mode acceptEdits
  cat a.txt      # hello 로 바뀌었으면 세션이 실제로 동작한 것
  ls -a          # .contrib 가 생기지 않았으면 정상
)
```

### 4.6 결과가 기대와 다를 때

Claude의 응답은 실행할 때마다 달라서, 드물게 시나리오 조건 자체가 안 맞을 수 있습니다. 이때 FAIL은 플러그인 오류가 아니라 **조건 미달을 정확히 판정한 것**입니다. 실제로 2026-12-12 실행에서도 있었던 일입니다 ([RESULT.md](scenario/RESULT.md)).

| 증상 | 원인 | 해결 |
|---|---|---|
| 7번 FAIL, high-small 없음 | A의 수정이 20줄을 넘었거나 작업 시간이 60분 미만 | `03-a-debug.sh`의 `advance 22` 간격을 늘리거나 `01`부터 다시 |
| 7번 FAIL, quick-large 없음 | B 생성 결과가 500줄 미만 | `05-b-more.sh`의 "600명 분"을 더 크게 |
| B의 "고쳐줘" 커밋이 로그만 바뀜 | Claude가 고칠 곳이 없다고 판단 | 정상 동작입니다. collect.js가 "로그만 바꾼 커밋"으로 빼고 보고서 9장에 밝힙니다 |
| `Failed to authenticate` | CLI 로그인 만료 | `claude auth login` |
| `/contrib-report`가 `C:/Program Files/Git/contrib-report`로 바뀜 | Git Bash 경로 변환 | 스크립트는 `MSYS_NO_PATHCONV=1`로 막아 둠. 직접 칠 때도 이 변수를 붙이세요 |
| Claude Code 안에서 `claude -p`를 실행하면 하위 세션 인증 실패 | 부모 세션 환경변수(`CLAUDECODE` 등) 간섭 | 시나리오 스크립트는 `lib.sh`가 자동으로 지웁니다. 직접 칠 때는 4.5처럼 `unset` 줄을 같은 블록 맨 앞에 넣으세요. 그래도 안 되면 일반 터미널에서 실행하세요 |

중간 단계만 다시 돌리면 커밋이 쌓이므로, 깨끗하게 보려면 `01-setup.sh`부터 다시 실행하세요.

### 4.7 대화형으로 직접 해 보기

스크립트 대신 사람처럼 해 보고 싶다면, [CLAUDE.md](CLAUDE.md) 7장의 표대로 진행합니다.

- 저장소를 만들고 `git config user.email a@test.local`로 바꾼 뒤 `claude --plugin-dir <플러그인>`으로 대화합니다.
- 팀원을 바꿀 때는 **세션을 끝내고 이메일을 바꾼 뒤 새 세션**을 엽니다. hook은 이벤트마다 이메일을 읽기 때문에, 세션 중에 바꾸면 한 세션 기록이 두 파일로 갈라집니다.
- 이 방식에서는 시간 흉내가 없으므로 60분 디버깅은 실제로 60분이 걸립니다.

---

## 5. 단위 테스트

```bash
cd contrib-tracker
node --test "test/*.test.js"
```

32개 테스트가 다음을 확인합니다.

- 실제 hook 페이로드 9종의 기록 형식
- 코드 생략과 마스킹
- team.json이 없을 때 파일을 만들지 않는지
- fixture git 저장소에서 collect.js 스냅샷이 일치하는지, 두 번 실행해도 바이트까지 같은지
- HEAD가 머지 커밋인 경우

collect.js 출력 형식을 일부러 바꿨다면 `UPDATE_SNAPSHOT=1 node --test test/collect.test.js`로 스냅샷을 갱신합니다.

## 6. 알려진 한계

- `npm test | head`처럼 파이프로 실행한 명령은 실패해도 exit code가 0으로 기록됩니다. 테스트 실행 *횟수*는 영향이 없습니다.
- MultiEdit 도구는 현재 Claude Code 버전에 없어 실제 페이로드로 확인하지 못했습니다.
- AI 편집 비율은 추정치입니다. Claude가 쓴 뒤 사람이 고친 줄, Claude 밖에서 쓴 줄을 구분하지 못하므로 보고서에 항상 "(추정)"을 붙입니다.
- MVP 범위 밖(2단계): `/contrib-init`, pre-commit 자동 stage, 교차 검증·로그 변조 탐지, 피드백·확정본·서명란. [PLAN.md](PLAN.md) 8장 참고.
