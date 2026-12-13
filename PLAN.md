# 팀플 기여도 기록·보고서 플러그인 계획서

> 작성일: 2026-12-12 · 상태: 계획 (구현 전) · 가칭: `contrib-tracker`
> MVP 범위와 하루 일정은 [MVP.md](MVP.md) 참고

Claude Code hook이 팀원별 작업 과정을 저장소 안에 자동으로 기록하고, skill이 그 기록과 git 기록을 합쳐 교수님 제출용 기여도 보고서를 만들어 주는 Claude Code 플러그인.

---

## 0. 핵심 원칙

1. **기여는 커밋된 결과물로만 인정한다.** 코드, 문서, PPT, 회의록 등 저장소에 커밋된 것이 기여의 근거다. 결과물이 남지 않는 일(회의, 아이디어 논의, 조율)도 회의록·정리 문서로 작성해 커밋하도록 팀에 안내한다.
2. **hook 기록은 git이 못 보여주는 것을 보완하는 맥락 자료다.** 구체적으로 세 가지 용도:
   - **노력과 과정**: 줄 수로 드러나지 않는 노력 (예: 5줄 버그 수정에 3시간·테스트 15회 vs 요청 1개로 2000줄 생성)
   - **AI 활용 방식**: 누가 설계·판단하고 Claude를 이끌었는지 vs 결과만 받았는지 — 과제의 AI 사용 설명 근거
   - **실제 작업자 확인**: 대리 커밋·squash merge로 커밋 작성자와 실제 작업자가 다른 경우 식별
3. **점수·순위를 매기지 않는다.** 지표 표와 근거 있는 서술만 제공하고 판단은 읽는 사람에게 맡긴다.

---

## 1. 목표와 범위

### 목표
- 팀원이 Claude Code로 작업할 때 **별도 조작 없이** 작업 과정(세션, 요청, 파일 수정, 명령 실행)이 기록된다.
- 보고서에서 **요청 ↔ 커밋을 연결**해 각 결과물이 어떤 의도로 만들어졌는지 보여준다.
- 코드뿐 아니라 PPT·PDF·이미지 같은 **산출물**도 기여로 집계한다.
- hook 기록과 git 기록을 교차 검증해 **근거가 있는** 기여도 보고서(한국어 Markdown, 격식체)를 만든다.
- 보고서는 **초안 → 팀원 확인·보충 → 확정** 절차를 거쳐 팀 전원이 동의한 문서가 된다.

### 하지 않는 것 (Non-goals)
- 기여도 **단일 점수·백분율·순위** 산출
- 커밋되지 않은 작업의 **자기 신고 기록** (직접 기록 기능 없음 — 원칙 1)
- 외부 서버·DB 전송 (모든 데이터는 저장소 안에)
- GitHub API·`gh` 사용 (PR·리뷰·Issue 미수집). 모든 git 정보는 **로컬 `git log`**로만 읽는다 — 로그인·토큰·네트워크 불필요
- 해시 체인·서명 같은 강한 위변조 방지 (교차 검증으로 대체)
- PDF 변환, 공백·포매팅 전용 변경의 정밀 필터링 (후속 과제)

---

## 2. 전체 구조

### 2.1 플러그인 디렉터리

```
contrib-tracker/
├── .claude-plugin/
│   └── plugin.json                 # 플러그인 메타데이터
├── hooks/
│   └── hooks.json                  # SessionStart/End, UserPromptSubmit, PostToolUse 등록
├── scripts/
│   ├── record.js                   # hook 진입점 (hook_event_name으로 분기)
│   ├── collect.js                  # 보고서용 지표 계산·요청↔커밋 연결 (결정적, JSON 출력)
│   ├── feedback.js                 # 보고서 초안에 대한 팀원 피드백 기록
│   ├── init.js                     # /contrib-init 실제 작업
│   └── lib/
│       ├── identity.js             # git email → 팀원 ID 해석
│       ├── redact.js               # 민감정보 마스킹
│       ├── condense.js             # 요청 원문에서 코드 블록·긴 붙여넣기 생략
│       ├── config.js               # .contrib/config.json 로드 + 기본값
│       └── log.js                  # JSONL append, errors.log 기록
├── skills/
│   ├── contrib-init/SKILL.md       # 초기 설정
│   └── contrib-report/SKILL.md     # 보고서 초안·피드백·확정본
└── templates/
    ├── team.json                   # 팀원 목록 템플릿
    ├── config.json                 # 기본 설정
    ├── pre-commit                  # git pre-commit hook
    ├── CONTRIBUTING-guide.md       # 팀 규칙 안내 (결과물 커밋, 커밋 메시지에 이유)
    └── report.md                   # 보고서 골격
```

- 모든 스크립트는 **Node.js 표준 라이브러리만** 사용 (외부 패키지 0개).
- hook 명령은 `node "${CLAUDE_PLUGIN_ROOT}/scripts/record.js"` 형태.

### 2.2 프로젝트 저장소에 생기는 것

```
<팀 프로젝트>/
├── .claude/settings.json           # extraKnownMarketplaces + enabledPlugins (커밋)
├── .contrib/
│   ├── team.json                   # 팀원 목록 (커밋)
│   ├── config.json                 # 팀 설정 (커밋)
│   ├── config.local.json           # 개인 설정, 예: 요청 원문 끄기 (gitignore)
│   ├── GUIDE.md                    # 팀 규칙 안내 (커밋)
│   ├── logs/<memberId>.jsonl       # 팀원별 기록 (커밋)
│   └── errors.log                  # hook 실패 로그 (gitignore)
├── .gitattributes                  # .contrib/logs/*.jsonl merge=union
└── reports/
    ├── draft-YYYY-MM-DD.md         # 초안
    └── contribution-YYYY-MM-DD.md  # 확정본
```

### 2.3 데이터 흐름

```
[팀원 Claude Code 세션]
   │  hook 이벤트 (stdin JSON)
   ▼
record.js ─► identity (git email → team.json) ─► redact / condense ─► append
   │                                                         │
   │                                     .contrib/logs/<id>.jsonl
   ▼                                                         │
(실패 시 errors.log, 항상 exit 0)                              │
                                                             ▼
[git commit] ── pre-commit hook이 본인 로그 파일 자동 stage ──► 원격 저장소
  (코드·문서·PPT·회의록 등 결과물 + 로그)                         │
                                                             │
[/contrib-report] ◄── 모든 팀원 로그 + git log ◄───────────────┘
   │
   ├─ collect.js : 지표·산출물 집계 + 요청↔커밋 연결 + 교차검증 → JSON
   └─ Claude     : JSON을 읽고 의도·기여 서술 작성 → reports/draft-*.md
                      │
        팀원 /contrib-report --feedback (이의·보충)
                      │
        /contrib-report --final → reports/contribution-*.md (서명란 포함)
```

### 2.4 기록이 모이는 흐름 (팀 단위)

hook 기록은 각자 컴퓨터에만 남는 것이 아니라 **저장소 안**(`.contrib/logs/`)에 쌓이고, 결과물과 **같은 커밋으로 GitHub에 올라간다.** 따라서 별도의 "합치기" 단계가 없다.

```
[김OO 컴퓨터]                              [이OO 컴퓨터]
코드 수정 + Claude와 대화                    PPT 작업 + Claude와 대화
   │ hook이 기록                                │ hook이 기록
   ▼                                          ▼
.contrib/logs/kim.jsonl                    .contrib/logs/lee.jsonl
   │                                          │
git commit (코드 + kim.jsonl 같이)            git commit (PPT + lee.jsonl 같이)
git push                                    git push
   │                                          │
   └──────────────►  GitHub 저장소  ◄───────────┘
                    ├─ src/... (코드)
                    ├─ docs/발표.pptx
                    └─ .contrib/logs/
                         ├─ kim.jsonl
                         └─ lee.jsonl
                          │
                      git pull  (누구든)
                          ▼
              [보고서 만드는 사람 컴퓨터]
              모든 팀원의 커밋 + 모든 팀원의 hook 기록
                          │
                   /contrib-report
                          ▼
              팀 전체 보고서 1개
```

- **로그도 결과물과 함께 커밋된다**: 2단계부터는 pre-commit hook이 본인 로그 파일을 자동으로 stage한다 (MVP에서는 직접 `git add`).
- **`git pull` 한 번이면 전원의 커밋과 hook 기록이 한 컴퓨터에 모인다.** git 정보는 로컬 `git log`로, hook 기록은 `.contrib/logs/*.jsonl`로 읽는다.
- **충돌 없음**: 로그 파일이 팀원별로 분리되어 있어 동시에 push해도 서로 겹치지 않는다. 같은 사람이 여러 컴퓨터에서 작업해 생기는 충돌은 `merge=union`으로 처리한다.
- **보고서는 팀 전체 1개**: 각자 자기 보고서를 만드는 방식이 아니다. 한 사람이 `/contrib-report`를 실행하면 팀원 전원이 포함된 보고서가 만들어지고, 팀원 전원이 확인·서명한 뒤 제출한다.
- **주의 — push하지 않은 기록은 빠진다**: 보고서 생성 전 "모든 팀원이 push했는지 확인하세요" 안내를 띄운다.

---

## 3. 데이터 포맷

### 3.1 `.contrib/team.json`

```json
{
  "project": "웹프로그래밍 팀 프로젝트",
  "members": [
    { "id": "kim", "name": "김OO", "emails": ["kim@gachon.ac.kr", "kim.dev@gmail.com"] },
    { "id": "lee", "name": "이OO", "emails": ["lee@gachon.ac.kr"] }
  ]
}
```

- `id`는 로그 파일명이 되므로 `[a-z0-9_-]+`만 허용.
- 이메일 매칭은 대소문자 무시. git 커밋 author 매칭에도 같은 표를 사용.

### 3.2 `.contrib/config.json` (팀 공통) / `config.local.json` (개인)

```json
{
  "prompt": { "mode": "full", "collapseCodeBlocks": true, "collapsePasteLines": 30, "hardCapChars": 8000 },
  "exclude": [
    "**/package-lock.json", "**/yarn.lock", "**/pnpm-lock.yaml", "**/poetry.lock",
    "dist/**", "build/**", "node_modules/**", ".contrib/**"
  ],
  "artifacts": [
    "**/*.{ppt,pptx,key,pdf,doc,docx,hwp,hwpx,xls,xlsx}",
    "**/*.{png,jpg,jpeg,gif,svg,fig,mp4}"
  ],
  "largeChangeThreshold": 1000,
  "idleGapMinutes": 30,
  "crossCheckWindowDays": 7,
  "redactPatterns": [],
  "effort": { "highMinutes": 60, "smallLines": 20, "largeLines": 500, "quickMinutes": 10 }
}
```

- `prompt.mode`: `"full"`(기본, 원문 전체 + 코드 생략) | `"none"`(원문 미기록, 길이만). 개인이 `config.local.json`에서 `"none"`으로 끌 수 있다.
- `exclude`: 지표에서 완전히 제외 (lock 파일, 빌드 결과물 등).
- `artifacts`: 줄 수 대신 **산출물**(파일 수·커밋 내역)로 집계하는 바이너리·문서 파일.
- 팀이 모든 항목을 수정할 수 있다.

### 3.3 로그 레코드 (JSONL, 1줄 = 1이벤트)

공통 필드:

| 필드 | 설명 |
|---|---|
| `v` | 스키마 버전 (`1`) |
| `ts` | ISO-8601 시각 (UTC) |
| `member` | 팀원 ID (미등록이면 `null`) |
| `email` | 해석에 쓰인 git email |
| `session` | Claude Code `session_id` |
| `type` | 아래 이벤트 타입 |

이벤트 타입별 필드:

| `type` | 출처 | 추가 필드 |
|---|---|---|
| `session_start` | SessionStart | `source` (startup/resume/clear 등) |
| `session_end` | SessionEnd | `reason` |
| `prompt` | UserPromptSubmit | `text`(마스킹 + 코드 생략, mode=none이면 생략), `len`(원문 길이), `collapsed`(생략한 블록 수) |
| `edit` | PostToolUse(Edit/MultiEdit/Write) | `tool`, `path`(저장소 기준 상대경로), `added`, `removed` |
| `bash` | PostToolUse(Bash) | `cmd`(마스킹된 전체 명령), `exitCode`(가능 시) |
| `report_feedback` | /contrib-report --feedback | `draft`(대상 초안 파일), `text` |

예시:

```json
{"v":1,"ts":"2026-12-12T05:30:40Z","member":"kim","email":"kim@gachon.ac.kr","session":"abc123","type":"prompt","text":"로그인 실패 5회면 계정 잠그는 기능 넣어줘. 과제 보안 요구사항 3번 때문에 필요해. 지금 코드는\n[코드 42줄 생략]\n여기서 시작하면 될 듯","len":1830,"collapsed":1}
{"v":1,"ts":"2026-12-12T05:31:02Z","member":"kim","email":"kim@gachon.ac.kr","session":"abc123","type":"edit","tool":"Edit","path":"src/api/auth.ts","added":24,"removed":3}
```

---

## 4. Hook 명세

### 4.1 등록 (`hooks/hooks.json`)

| 이벤트 | matcher | 동작 |
|---|---|---|
| `SessionStart` | — | `session_start` 기록 + 미등록 email·Node 문제 시 경고 메시지 |
| `SessionEnd` | — | `session_end` 기록 |
| `UserPromptSubmit` | — | `prompt` 기록 |
| `PostToolUse` | `Edit\|MultiEdit\|Write\|Bash` | `edit` 또는 `bash` 기록 |

`Stop` 이벤트는 기록하지 않는다 (빈도 대비 정보량이 낮음).

### 4.2 `record.js` 동작 원칙
1. **opt-in**: `cwd`에서 위로 올라가며 `.contrib/team.json`을 찾는다. 없으면 아무것도 하지 않고 종료한다 (user 범위로 설치해도 다른 프로젝트에는 기록하지 않음).
2. **절대 막지 않음**: 모든 예외를 잡아 `.contrib/errors.log`에 남기고 **항상 exit 0**. 목표 실행시간 < 100ms.
3. **신원 해석**: `git config user.email` → `team.json` 매칭. 미등록이면 `member: null`, `logs/_unregistered.jsonl`에 기록하고 SessionStart에서 "team.json에 이메일을 등록하세요" 경고.
4. **append**: `fs.appendFileSync` 한 줄 단위 기록.
5. **경로 정규화**: 저장소 루트 기준 상대경로, 구분자 `/` 통일 (Windows 대응).

### 4.3 줄 수 계산
- **Edit/MultiEdit**: `tool_response`의 patch 정보가 있으면 사용, 없으면 `old_string`/`new_string` 줄 수 차이로 근사.
- **Write**: 새 파일이면 `added = 내용 줄 수`. 기존 파일 덮어쓰기는 이전 내용을 모르면 `removed: null`.
- 정확한 수치는 git 지표가 기준이고, hook 줄 수는 보조 지표다.

### 4.4 요청 원문 처리 (`condense.js` → `redact.js`)
처리 순서: **코드 생략 → 마스킹 → 안전 상한 절단**

1. **코드 생략** (`condense.js`)
   - 펜스 코드 블록(```` ``` ````…```` ``` ````)은 `[코드 N줄 생략]`으로 치환.
   - 펜스 없이 붙여 넣은 긴 블록(연속 `collapsePasteLines`(30)줄 이상)도 `[붙여넣기 N줄 생략]`으로 치환.
   - 사람이 직접 쓴 설명 문장은 전부 보존한다 — 의도 파악의 핵심 자료.
2. **마스킹** (`redact.js`): `prompt.text`와 `bash.cmd`에 적용. 기본 패턴:
   - 주요 API 키 형식 (`sk-…`, `ghp_…`, `github_pat_…`, `AKIA…`, `xox[bp]-…`, `AIza…`)
   - `Authorization: Bearer …`, `password=…`, `token=…`, `secret=…`, `api[_-]?key=…` 류의 값
   - URL 내 자격증명 (`https://user:pass@…`), PEM 개인키 블록
   - 40자 이상 고엔트로피 문자열
   - 일치 부분은 `[REDACTED]`로 치환. 팀이 `redactPatterns`로 추가 가능.
3. **안전 상한**: 처리 후에도 `hardCapChars`(8000자)를 넘으면 그 지점에서 자르고 `…[이하 생략]` 표시 (로그 비대 방지용 최후 수단).

---

## 5. 명령 / Skill 명세

### 5.1 `/contrib-init`
처음 1회, 팀원 한 명이 실행하고 결과를 커밋한다.
1. Node.js 존재·버전 확인 (없으면 설치 안내 후 중단).
2. `.contrib/team.json` 생성: 대화로 팀원 이름·이메일 입력 (`git log`의 author 목록을 제안).
3. `.contrib/config.json`, `.contrib/GUIDE.md`, `.gitattributes`(`merge=union`), `.gitignore` 항목(`config.local.json`, `errors.log`) 추가.
4. `.claude/settings.json`에 marketplace·플러그인 활성화 항목 추가.
5. git pre-commit hook 설치 (5.3).
6. 팀원 안내문 출력:
   - 무엇이 기록되며, 저장소에 커밋되어 팀원 전원이 볼 수 있다는 점 (요청 원문 포함)
   - **팀 규칙**: 기여는 커밋된 결과물로만 인정됨 → 회의·자료조사·외부 툴 작업도 회의록·정리 문서·내보낸 파일로 커밋할 것, 커밋 메시지에 작업 이유를 적을 것

다른 팀원이 clone 후 실행하면 2~4단계는 건너뛰고 **자기 pre-commit hook 설치와 이메일 등록 확인만** 한다.

### 5.2 `/contrib-report [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--feedback "내용"] [--final]`
1. `git pull` 권장 메시지 (최신 로그 확보).
2. `node collect.js --since … --until …` 실행 → 지표·산출물·요청↔커밋 연결·교차검증 결과 JSON (6장).
3. Claude가 JSON을 읽고 팀원별 **주요 기여와 의도** 서술 작성.
   - 각 기여는 근거 커밋(해시·날짜)과 연결된 요청을 인용한다.
   - 요청 기록이 없는 커밋(Claude Code 미사용, 원문 기록 끔)은 커밋 메시지로만 의도를 서술하고 그 사실을 밝힌다.
   - 추측하지 않으며, 지표를 서열화하는 표현을 쓰지 않는다.
4. 모드별 동작:
   - 기본: `reports/draft-YYYY-MM-DD.md` 작성
   - `--feedback "…"`: 최신 초안에 대한 `report_feedback` 레코드를 본인 로그에 기록 (커밋되어 누가 언제 남겼는지 확인 가능)
   - `--final`: 최신 초안 + 이후 `report_feedback` 반영 → `reports/contribution-YYYY-MM-DD.md`. 반영한 피드백 목록과 팀원별 서명란 포함. 피드백 중 커밋 근거로 확인되지 않는 주장은 "근거 미확인"으로 표시.

### 5.3 git pre-commit hook (`templates/pre-commit`)
- 본인 이메일로 팀원 ID를 해석해 `.contrib/logs/<id>.jsonl`을 `git add`.
- 기존 pre-commit hook(husky 등)이 있으면 덮어쓰지 않고 **체인 호출**.
- 실패해도 커밋을 막지 않는다 (exit 0). Windows는 Git for Windows의 sh로 실행.

---

## 6. 보고서

### 6.1 지표 (collect.js가 결정적으로 계산)

| 구분 | 지표 |
|---|---|
| git (코드·텍스트) | 커밋 수, 추가/삭제 줄 수(제외 규칙 적용), 수정 파일 수, 활동일 수, 주요 디렉터리 |
| 산출물 | `artifacts` 패턴 파일의 추가·수정 건수, 파일 목록(경로·커밋·날짜) |
| hook | 세션 수, 작업 시간(아래 산식), 요청 수, 수정 파일 수, 실행 명령 수(테스트·빌드 등 분류) |

**작업 시간 산식**: 한 세션 안에서 연속된 이벤트 간격이 `idleGapMinutes`(30분)를 넘으면 그 구간은 제외. SessionEnd가 누락된 세션은 마지막 이벤트까지만 계산.

### 6.2 요청 ↔ 커밋 연결
각 커밋에 대해 그 결과물을 만든 요청을 찾아 붙인다.
1. 커밋 C(author = 팀원 M)가 바꾼 파일 집합 F를 구한다.
2. M의 `edit` 이벤트 중 경로가 F에 속하고, 시각이 **C 직전 그 파일을 건드린 M의 커밋 이후 ~ C 이전**인 것을 모은다.
3. 그 edit들이 속한 세션에서, 각 edit 직전의 `prompt`들을 C의 "연결된 요청"으로 붙인다.
4. 결과: `commit → [요청들]`, `요청 → [커밋들]` 양방향 표. 보고서 서술은 이 표를 근거로 "이 결과물은 이런 의도로 만들어졌다"를 쓴다.
5. 연결되지 않은 요청(커밋으로 이어지지 않은 시도)은 별도 집계만 하고 기여로 서술하지 않는다 (원칙 1).

### 6.3 노력과 과정 / AI 활용 방식
**노력 지표 (collect.js, 커밋 단위)** — 6.2 연결 결과를 이용:
- 커밋별 연결된 세션의 작업 시간, 요청 수, 테스트·빌드 실행 수, 같은 파일 수정 반복 횟수
- **"고노력 소변경"** 표시: 작업 시간 ≥ 60분이면서 변경 ≤ 20줄 (디버깅·조사형 작업)
- **"저노력 대변경"** 표시: 변경 ≥ 500줄이면서 작업 시간 ≤ 10분 (생성·복사형 작업)
- 기준값은 config(`effort.*`)로 조정 가능. 표시는 사실 기술이며 평가가 아니다.
- **직접 작업 커밋**: 연결된 hook 기록이 하나도 없는 커밋(IDE·PowerPoint 등에서 직접 만든 결과물)은 "직접 작업"으로 분류한다. 작업 시간·요청 수는 **0이 아니라 "직접 작업 (과정 기록 없음)"**으로 표시하고, 고노력/저노력 표시 대상에서 제외한다. "기록이 없다"와 "일을 안 했다"를 구분하기 위함이다.

**AI 활용 지표 (collect.js, 팀원 단위)**:
- 요청 수, 요청당 사람이 쓴 글자 수(코드 생략분 제외)
- Claude가 편집한 줄 수(hook `edit`) vs 커밋된 줄 수 → **AI 편집 비율(추정)**. Claude 밖에서 직접 쓴 코드는 hook에 안 잡히므로 "추정"으로 명시
- Claude Code 미사용·원문 기록 끔 팀원은 "해당 없음"

**AI 활용 서술 (Claude, 팀원 단위)**:
- 팀원의 요청을 유형별로 분류: 설계·요구사항 지시 / 구현 요청 / 디버깅 / 설명·학습 요청 / 리뷰 요청
- 유형별 대표 요청을 원문 인용 (2~3개)
- "어떤 판단을 본인이 내리고 무엇을 Claude에 맡겼는지"를 서술. 우열 표현은 쓰지 않는다.

### 6.4 제외·보정 규칙
- `exclude` 파일은 모든 집계에서 제외.
- `artifacts` 파일은 줄 수 집계에서 빼고 산출물로 집계.
- 한 커밋의 줄 수(제외 적용 후)가 `largeChangeThreshold`를 넘으면 지표에 포함하되 **"대규모 변경"**으로 별도 표시.
- 머지 커밋은 줄 수 집계에서 제외.
- **공동 작성자**: 커밋 메시지의 `Co-authored-by:` 트레일러(GitHub squash merge 시 자동 추가)를 읽어 team.json으로 매칭하고, 해당 커밋을 공동 작성자 모두의 기여로 함께 표시한다 (줄 수는 나누지 않고 "공동" 표시).

### 6.5 교차 검증
| 검사 | 방법 | 보고서 표시 |
|---|---|---|
| hook↔git 일치 | `edit` 경로가 `crossCheckWindowDays` 안에 그 팀원 커밋에 포함됐는지 | 팀원별 일치율, 낮으면 "근거 불일치" 주석 |
| 실제 작업자 | 커밋 C(author M)의 파일을 C 직전 기간에 **다른 팀원 N**의 세션이 편집했고 M의 편집 기록은 없는 경우 | "실제 작업자가 N일 가능성" **참고** 주석 (squash merge·대리 커밋 식별). 단, 그 기간에 M의 hook 기록이 아예 없으면 M의 **직접 작업**으로 보고 표시하지 않는다 |
| 로그 변조 | `git log -p -- .contrib/logs/`에서 삭제·수정된 줄(append 아닌 변경) 탐지 | "로그 수정 이력" 경고 + 커밋 해시 |
| 타인 로그 수정 | `<id>.jsonl`을 다른 팀원이 커밋에서 수정했는지 | 경고 |
| 미등록 활동 | `_unregistered.jsonl`, team.json에 없는 커밋 author | "미매칭 활동" 목록 |

불일치는 곧 부정이 아니므로(되돌린 실험, 대리 커밋 등) 판단 없이 **사실만 표시**한다.

### 6.6 보고서 구성 (`templates/report.md`)
1. 표지 정보: 프로젝트명, 기간, 작성일, 상태(초안/확정)
2. 프로젝트 개요 (README·커밋 이력 기반)
3. 팀원별 지표 표
4. 팀원별 주요 기여와 의도 (서술, 근거 커밋 + 연결된 요청 인용)
5. **노력과 과정** (6.3 노력 지표: 고노력 소변경·저노력 대변경 사례, 커밋별 작업 시간·시도 횟수)
6. **AI 활용 방식** (6.3 AI 활용 지표·서술: 팀원별 요청 유형 분포, 대표 요청 인용, AI 편집 비율(추정))
7. 산출물 목록 (PPT·문서·이미지 등, 작성자·커밋·날짜)
8. 기간별 타임라인 (주 단위 주요 사건)
9. 대규모 변경 / 교차 검증 결과 (실제 작업자 주석 포함)
10. 산출 방법 및 한계 (지표 정의, 제외 규칙, "커밋된 결과물만 인정" 원칙, hook 기록이 없는 팀원, AI 편집 비율이 추정치인 이유, **직접 작업한 결과물은 커밋으로만 확인되며 작업 시간은 측정되지 않는다는 점**)
11. (확정본만) 반영된 피드백 목록, 팀원 확인 서명란

```
| 팀원 | 확인 | 서명 | 날짜 |
|------|------|------|------|
| 김OO | ☐ 내용을 확인했습니다 | | |
```

---

## 7. 배포와 설치

### 7.1 공개 단계
| 단계 | 시점 | 저장소 | 설치 가능 대상 |
|---|---|---|---|
| **비공개** | MVP ~ S5 실전 테스트 | GitHub 비공개 저장소 | 저장소 접근 권한이 있는 우리 팀원 |
| **공개** | S5 완료 후 (마스킹·기록 누락 문제 해소 확인) | 같은 저장소를 공개로 전환 | Claude Code 사용자 누구나 |

공개 전 준비:
- `LICENSE` (MIT)
- README: 설치 방법, 기록되는 내용, **개인정보 안내** (요청 원문이 팀 저장소에 커밋됨, 팀 저장소가 공개면 원문도 공개됨), 팀 규칙 (결과물 커밋, 커밋 메시지에 이유, `Co-authored-by`)
- 예시·템플릿에서 특정 학교·과목 흔적 제거 (일반 예시 이메일 사용)
- 보고서 언어는 한국어 기본, 다른 언어는 이후 `config.language`로 추가 (공개 시점 필수 아님)
- 공개되는 것은 **플러그인 코드뿐**이며, 각 팀의 기록·보고서는 그 팀의 저장소에만 있다.

### 7.2 설치
- 플러그인 저장소를 marketplace(`.claude-plugin/marketplace.json`)로 구성.
- 팀 프로젝트의 `.claude/settings.json`:
  ```json
  {
    "extraKnownMarketplaces": {
      "contrib-tracker": { "source": { "source": "github", "repo": "<owner>/contrib-tracker" } }
    },
    "enabledPlugins": { "contrib-tracker@contrib-tracker": true }
  }
  ```
- 팀원 온보딩: clone → Claude Code 실행·플러그인 설치 수락 → `/contrib-init`(pre-commit 설치, 이메일 확인) → `.contrib/GUIDE.md` 읽기.
- Claude Code 미사용 팀원: `git config user.email`을 team.json에 등록된 것으로 맞추고 결과물을 커밋하면 git 지표로 보고서에 포함된다 (요청 기록·의도 연결은 없음).

---

## 8. 구현 단계

**1단계 MVP** — 범위·하루 일정·검증 기준은 [MVP.md](MVP.md).

**2단계 이후** (MVP 결과를 보고 우선순위 조정)

| 단계 | 내용 | 완료 기준 |
|---|---|---|
| S1 설정 자동화 | /contrib-init, pre-commit 자동 stage, GUIDE.md, .gitattributes | 새 저장소에서 init 후 커밋하면 로그가 함께 커밋됨, 기존 husky hook 체인 동작 |
| S2 검증 | 교차 검증, 로그 변조 탐지, 대규모 변경 표시 | fixture 저장소에서 기대 결과와 일치 (스냅샷 테스트) |
| S3 확인 절차 | --feedback, --final 확정본, 서명란 | 피드백이 확정본에 반영·목록화됨 |
| S4 설정·배포 | config.local.json, redactPatterns, settings.json 설치 권장, marketplace | 다른 PC에서 저장소 열면 설치 제안됨 |
| S5 실전 테스트 | 실제 팀 2~3인으로 1주간 사용 | Windows/macOS 각 1명 이상, errors.log 0건 또는 원인 해소 |

테스트는 `node --test`(표준 테스트 러너)로 작성, 외부 의존성 없음.

---

## 9. 위험 요소와 열린 질문

### 위험 요소
| 위험 | 영향 | 대응 |
|---|---|---|
| 팀원이 플러그인·pre-commit 미설치 | 요청·과정 기록 누락 | init 안내, 보고서 "산출 방법 및 한계"에 hook 기록 없는 팀원 명시 (git 지표는 정상 집계) |
| 결과물을 커밋하지 않는 팀원 | 기여가 보고서에 안 나옴 | GUIDE.md·init 안내로 규칙 공지, 초안 확인 단계에서 보완 커밋 유도 |
| 요청 원문 노출 (사적인 말, 실수로 넣은 개인정보) | 팀원 거부감, 기록 끄기 | 동의 안내, 마스킹, 코드 생략, 개인별 끄기 옵션 |
| 마스킹 누락 | 비밀값이 커밋됨 | 기본 패턴 + 팀 패턴, 발견 시 키 회전 안내 |
| hook 입력 스키마 변경 | 기록 실패 | 방어적 파싱, errors.log, 스키마 버전 필드 |
| SessionEnd 미발생 | 세션 시간 왜곡 | 마지막 이벤트 기준 계산 |
| 로그 비대·merge 충돌 | 저장소 비대, 충돌 | 팀원별 파일, `merge=union`, 코드 생략 + 8000자 상한 |

### 열린 질문 (구현 중 확인)
1. `PostToolUse`의 `tool_response`에 Edit/Write patch 정보가 어떤 형태로 오는지 (줄 수 정확도). MVP 오전에 실제 페이로드로 확인.
2. `SessionEnd` hook의 실행 시간 제한 여부.
3. ~~squash merge 시 author 합쳐짐~~ → `Co-authored-by` 트레일러로 공동 작성자 집계 (6.4). 남은 확인: 트레일러의 이메일이 GitHub noreply 주소(`…@users.noreply.github.com`)로 들어오는 경우 → team.json `emails`에 noreply 주소도 등록하도록 안내.
4. 페어 프로그래밍·대리 커밋은 커밋 메시지에 `Co-authored-by:`를 직접 적는 팀 규칙으로 처리 (GUIDE.md에 안내).
5. 요청↔커밋 연결에서 rebase·amend로 커밋 시각이 바뀌는 경우의 처리 (author date 기준 사용 예정).
6. 보고서 작성 시 Claude에 넣을 로그 양 — 원문 전체가 길어지므로 커밋별 연결 요청만 넣을지, 팀원별 요약을 먼저 만들지 (컨텍스트 한도).
7. 플러그인 정식 이름과 배포 저장소 위치.
