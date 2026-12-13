# contrib-tracker — MVP PRD

팀 프로젝트 기여도 보고서용 Claude Code 플러그인. **hook**이 팀원별 Claude Code 작업 과정을 저장소 안 JSONL로 기록하고, **skill**이 그 기록과 로컬 git 기록을 합쳐 교수님 제출용 보고서 초안(한국어 Markdown, 격식체)을 만든다.

이 문서는 **MVP(1단계)만** 다룬다. MVP 범위 밖 기능을 건드리거나 설계 이유가 필요할 때만 [PLAN.md](PLAN.md)(전체 설계)를 읽는다. 하루 일정은 [MVP.md](MVP.md).

---

## 1. 원칙

1. **근거는 커밋이다.** 기여는 저장소에 커밋된 결과물(코드·문서·PPT·회의록)로만 인정한다. 커밋으로 이어지지 않은 작업은 기여로 서술하지 않는다.
2. **hook 기록은 맥락이다.** git이 못 보여주는 세 가지를 보완한다: **노력과 과정**(줄 수에 안 잡히는 시간·시도), **AI 활용 방식**(누가 설계·판단했는지), **의도**(요청 ↔ 커밋 연결).
3. **사실만 표시한다.** 점수·백분율 순위·우열 표현 없이, 지표 표와 근거(커밋 해시·요청 인용)가 붙은 서술만 쓴다.
4. **"기록 없음" ≠ 0.** hook 기록이 없는 커밋은 "직접 작업 (과정 기록 없음)"으로 표시한다.
5. **hook은 절대 사용자를 막지 않는다.** 모든 예외를 잡고 항상 exit 0.
6. **의존성 0.** Node.js 표준 라이브러리만 쓴다. 테스트는 `node --test`. GitHub API·`gh`·네트워크는 쓰지 않고 git 정보는 로컬 `git` 명령으로만 읽는다.

---

## 2. MVP 범위

| 포함 | 제외 (PLAN.md 2단계) |
|---|---|
| hook 4종 기록 (`record.js`) | `/contrib-init` (MVP는 템플릿을 직접 복사) |
| `team.json` 이메일 → 팀원 ID | pre-commit 자동 stage (MVP는 직접 `git add`) |
| 요청 원문: 코드 생략 + 마스킹 + 상한 | `config.local.json`, 사용자 정의 마스킹 패턴 |
| Bash 명령 기록 (마스킹) | 교차 검증·실제 작업자 확인·로그 변조 탐지·대규모 변경 표시 |
| `collect.js`: git 지표, 산출물, hook 지표, 요청↔커밋 연결, 노력·AI 활용 지표, 직접 작업 분류, `Co-authored-by` | `--feedback`, `--final`, 서명란, `--verify` |
| `/contrib-report` skill → 초안 생성 | settings.json 설치 권장, marketplace 배포 |

---

## 3. 파일 구조

플러그인은 이 저장소의 `contrib-tracker/`에 만든다.

```
contrib-tracker/
├── .claude-plugin/plugin.json
├── hooks/hooks.json
├── scripts/
│   ├── record.js            # hook 진입점, hook_event_name으로 분기
│   ├── collect.js           # 지표 계산 → JSON (결정적)
│   ├── check-report.js      # 초안이 5.6 완료 조건·5.7 섹션을 지키는지 기계 검사
│   └── lib/
│       ├── identity.js      # 저장소 루트·git email → 팀원 ID
│       ├── condense.js      # 코드 블록·긴 붙여넣기 생략
│       ├── redact.js        # 비밀값 마스킹
│       ├── config.js        # .contrib/config.json + 기본값 병합
│       ├── log.js           # JSONL append, errors.log
│       └── glob.js          # **, *, {a,b} 매처
├── skills/contrib-report/SKILL.md
├── templates/{team.json,config.json,report.md}
└── test/
    ├── fixtures/hook-payloads/   # 단계 0에서 수집한 실제 페이로드
    └── *.test.js
```

플러그인을 쓰는 팀 저장소에 생기는 것:

```
.contrib/team.json            # 커밋
.contrib/config.json          # 커밋
.contrib/logs/<id>.jsonl      # 커밋 (팀원별 파일 → 충돌 없음)
.contrib/logs/_unregistered.jsonl
.contrib/errors.log           # gitignore
.gitattributes                # .contrib/logs/*.jsonl merge=union
reports/draft-YYYY-MM-DD.md
```

---

## 4. 데이터 포맷

### 4.1 `.contrib/team.json`
```json
{
  "project": "프로젝트명",
  "members": [
    { "id": "kim", "name": "김OO", "emails": ["kim@example.com", "kim.dev@example.com"] }
  ]
}
```
- `id`는 `^[a-z0-9_-]+$` (로그 파일명).
- 이메일 매칭은 대소문자 무시. git author·`Co-authored-by` 매칭에도 같은 표를 쓴다.

### 4.2 `.contrib/config.json` (기본값 = `templates/config.json`)
```json
{
  "prompt": { "mode": "full", "collapsePasteLines": 30, "hardCapChars": 8000 },
  "exclude": [
    "**/package-lock.json", "**/yarn.lock", "**/pnpm-lock.yaml", "**/poetry.lock",
    "dist/**", "build/**", "node_modules/**", ".contrib/**"
  ],
  "artifacts": [
    "**/*.{ppt,pptx,key,pdf,doc,docx,hwp,hwpx,xls,xlsx}",
    "**/*.{png,jpg,jpeg,gif,svg,fig,mp4}"
  ],
  "idleGapMinutes": 30,
  "effort": { "highMinutes": 60, "smallLines": 20, "largeLines": 500, "quickMinutes": 10 }
}
```
- `prompt.mode`: `"full"` | `"none"`(text 생략, len만).
- `exclude`: 모든 집계에서 제외. `artifacts`: 줄 수 대신 산출물(건수·목록)로 집계.
- glob 매처는 직접 구현한다 (`**`, `*`, `{a,b}`만 지원하면 충분).

### 4.3 로그 레코드 (JSONL, 1줄 1이벤트)
공통: `v`(1), `ts`(ISO-8601 UTC), `member`(ID 또는 null), `email`, `session`, `type`.

| `type` | hook | 추가 필드 |
|---|---|---|
| `session_start` | SessionStart | `source` |
| `session_end` | SessionEnd | `reason` |
| `prompt` | UserPromptSubmit | `text`(처리 후), `len`(원문 길이), `collapsed`(생략 블록 수) |
| `edit` | PostToolUse Edit/MultiEdit/Write | `tool`, `path`(저장소 루트 기준, `/` 구분), `added`, `removed`(모르면 null) |
| `bash` | PostToolUse·PostToolUseFailure Bash/PowerShell | `cmd`(마스킹), `exitCode`(성공 0, 실패는 `error`의 "Exit code N"에서), `tool`(PowerShell일 때만) |

---

## 5. 구성요소 명세

### 5.1 `hooks/hooks.json`
SessionStart, SessionEnd, UserPromptSubmit, PostToolUse(matcher `Edit|MultiEdit|Write|Bash|PowerShell`), PostToolUseFailure(matcher `Bash|PowerShell`) 모두 `node "${CLAUDE_PLUGIN_ROOT}/scripts/record.js"`를 실행한다.

### 5.2 `record.js`
stdin JSON을 읽어 다음 순서로 처리한다.
1. `cwd`에서 위로 올라가며 `.contrib/team.json`을 찾는다. 없으면 즉시 exit 0 (**opt-in**: 다른 프로젝트는 기록하지 않음).
2. 그 디렉터리에서 `git config user.email` → team.json 매칭. 미매칭이면 `member: null`로 `_unregistered.jsonl`에 쓰고, SessionStart라면 "team.json에 이메일을 등록하세요" 메시지를 사용자에게 보여준다.
3. 이벤트별 레코드 생성 (4.3). 요청은 `condense → redact → hardCap` 순서.
4. `fs.appendFileSync`로 한 줄 append.
5. 어떤 예외든 `.contrib/errors.log`에 시각·이벤트·스택을 남기고 exit 0. 목표 실행시간 100ms 미만.

줄 수 (단계 0 실제 페이로드 기준, Claude Code 2.1.325 — `test/fixtures/hook-payloads/README.md`):
- Edit: `tool_response.structuredPatch[].lines`(`+`/`-` 접두)가 온다 → 그 줄 수로 계산. 없으면 `old_string`/`new_string` 줄 수.
- Write 새 파일: `tool_response.type: "create"`, `structuredPatch: []` → 내용 줄 수를 `added`, `removed: 0`.
- Write 덮어쓰기: `type: "update"`이고 `structuredPatch`가 온다 → 정확한 added/removed. patch가 없을 때만 `removed: null`.
- MultiEdit: 이 버전에는 도구가 없다. `tool_input.edits[]`가 오면 합산하도록 방어적으로만 구현.

exit code: Bash 성공 페이로드(PostToolUse)에는 exit code 필드가 **없다**. 실패(exit≠0)는 PostToolUse가 아니라 **PostToolUseFailure**로 오고 `error: "Exit code 3"` 형태다 → 두 이벤트를 모두 기록해야 실패한 테스트 실행이 빠지지 않는다. 단, `npm test | head`처럼 파이프로 실행하면 실패해도 성공(0)으로 온다. Windows에서는 Bash 대신 `PowerShell` 도구로도 명령이 실행되므로 matcher에 넣는다.

실행시간: git user.email은 `git config`를 실행하지 않고 `.git/config`·`~/.gitconfig`를 직접 읽는다(include 등 애매하면 git 실행). Windows 측정 중앙값 약 70ms.

테스트 전용: 환경변수 `CONTRIB_TRACKER_CLOCK_OFFSET_MS`만큼 `ts`를 민다 (실사용 시나리오에서 60분 디버깅·30분 방치를 기다리지 않고 흉내 내기 위함).

### 5.3 `condense.js`
- 펜스 코드 블록 → `[코드 N줄 생략]`
- 펜스 밖의 연속 `collapsePasteLines`줄 이상 블록(붙여넣은 로그·코드로 판단되는 덩어리) → `[붙여넣기 N줄 생략]`
- 사람이 쓴 설명 문장은 그대로 보존한다. 의도 파악의 핵심 자료다.

### 5.4 `redact.js`
`prompt.text`와 `bash.cmd`에 적용하고, 일치 부분을 `[REDACTED]`로 바꾼다.
- 키 형식: `sk-…`, `ghp_…`, `github_pat_…`, `AKIA[0-9A-Z]{16}`, `xox[bp]-…`, `AIza…`
- `Authorization: Bearer …`, `(password|passwd|token|secret|api[_-]?key)\s*[=:]\s*값`
- URL 자격증명 `scheme://user:pass@`, PEM `-----BEGIN … PRIVATE KEY-----` 블록
- 40자 이상 고엔트로피 토큰 (base64/hex 문자셋, 엔트로피 임계값은 테스트로 조정)

### 5.5 `collect.js`
CLI: `node collect.js --repo <path> [--since YYYY-MM-DD] [--until YYYY-MM-DD]` → stdout에 JSON. 같은 커밋 상태와 같은 인자면 **항상 같은 출력**이 나와야 한다 (정렬 고정, 현재 시각 미사용 — 생성 시각은 skill이 붙인다).

입력은 모두 HEAD 기준이다: `git log`, HEAD의 `.contrib/team.json`·`config.json`, HEAD에 커밋된 `.contrib/logs/*.jsonl` (작업 트리의 미커밋 로그는 읽지 않음 → 보고서를 만드는 세션 자신의 기록이 섞이지 않는다). 기간·날짜는 HEAD author date의 시간대로 계산한다.

git 읽기: `git log --no-merges --no-renames --numstat --summary --format=...` (author email, author date, hash, subject, body의 `Co-authored-by:` 트레일러).

계산 항목:
1. **git 지표** (팀원별): 커밋 수, 추가/삭제 줄(`exclude`·`artifacts` 제외), 수정 파일 수, 활동일 수, 상위 디렉터리.
2. **공동 작성자**: `Co-authored-by` 이메일을 team.json으로 매칭해 그 커밋을 공동 작성자의 기여 목록에도 넣고 `coAuthored: true`로 표시한다 (줄 수는 나누지 않음).
3. **산출물**: `artifacts` 파일의 추가·수정 건 목록 (경로, 작성자, 커밋, 날짜).
4. **hook 지표** (팀원별): 세션 수, 작업 시간, 요청 수, 편집 파일 수, Bash 명령 수(테스트·빌드·git·기타로 분류).
   - 작업 시간 = 세션별로 이벤트를 시각순 정렬하고, 인접 간격 중 `idleGapMinutes` 이하인 것만 합산. session_end 누락 세션도 같은 규칙.
5. **요청 ↔ 커밋 연결**: 커밋 C(author 또는 공동 작성자 M)의 파일 집합 F에 대해,
   - M의 `edit` 중 경로 ∈ F이고 시각이 (그 파일을 건드린 M의 직전 커밋 시각, C 시각] 구간인 것을 모은다.
   - 그 edit 각각에 대해 같은 세션에서 그 edit 직전의 `prompt`들을 C의 연결 요청으로 붙인다 (중복 제거, 시각순). "직전의 prompt들" = 그 edit 직전 요청 1개 + 같은 세션의 직전 edit 이후 요청들 (편집 없이 테스트·원인 분석만 한 디버깅 요청도 이어지는 수정 커밋에 연결된다).
   - 출력: `commits[].linkedPrompts`, 그리고 어떤 커밋에도 연결되지 않은 요청 수(`unlinkedPromptCount`, 서술에는 쓰지 않음).
6. **노력 지표** (커밋별): 연결된 edit들이 속한 세션 구간의 작업 시간, 연결 요청 수, 같은 구간의 테스트·빌드 실행 수.
   - 작업 시간 ≥ `highMinutes` 이고 변경 ≤ `smallLines` → `effortTag: "high-small"` (고노력 소변경)
   - 변경 ≥ `largeLines` 이고 작업 시간 ≤ `quickMinutes` → `effortTag: "quick-large"` (저노력 대변경)
   - 연결 hook 기록이 하나도 없으면 → `direct: true`, 작업 시간·요청 수는 `null` (0이 아님), effortTag 없음.
7. **AI 활용 지표** (팀원별): 요청 수, 요청당 사람이 쓴 글자 수 평균(생략 표시 제외), AI 편집 비율(추정) = (그 팀원 커밋에 **연결된** hook `edit.added` 합) ÷ 커밋 추가 줄 합 (커밋되지 않은 시도의 편집은 분자에서 뺀다 — 원칙 1) (둘 다 exclude·artifacts 제외, 1.0 초과 시 1.0). hook 기록 없는 팀원은 `null`.
8. **메타**: 기준 커밋(HEAD 해시), 기간, 팀원별 마지막 hook 기록 시각, 미등록 커밋 author 목록, `_unregistered.jsonl` 레코드 수.

### 5.6 `skills/contrib-report/SKILL.md`
사용자가 `/contrib-report [--since] [--until]`을 실행하면 skill이 수행하는 단계:
1. 사용자에게 "모든 팀원이 push했고 `git pull`을 했는지" 확인을 안내한다.
2. `collect.js`를 실행해 JSON을 얻는다.
3. 팀원별로 연결 요청을 읽고 요청을 유형으로 분류한다: 설계·요구사항 지시 / 구현 요청 / 디버깅 / 설명·학습 / 리뷰.
4. `templates/report.md` 골격을 채워 `reports/draft-YYYY-MM-DD.md`를 쓴다.
5. 완료 조건: team.json의 **모든 팀원**이 각 섹션에 등장하고, 기여 서술의 **모든 주장**에 커밋 해시(짧은 해시)나 요청 인용이 붙어 있다.

서술 규칙: 근거 없는 추측을 쓰지 않는다. 지표를 서열화하는 표현 대신 사실을 기술한다. 연결 요청이 없는 커밋은 커밋 메시지로만 의도를 서술하고 "과정 기록 없음"을 밝힌다.

### 5.7 `templates/report.md` 섹션
1. 표지: 프로젝트명, 기간, 작성일, 상태(초안), 생성자(git user.name), 기준 커밋, 팀원별 마지막 기록 시각
2. 프로젝트 개요 (README·커밋 이력 기반)
3. 팀원별 지표 표 (git / hook / 산출물)
4. 팀원별 주요 기여와 의도 (근거 커밋 + 연결 요청 인용)
5. 노력과 과정 (고노력 소변경·저노력 대변경 사례, 직접 작업 표시)
6. AI 활용 방식 (요청 유형 분포, 유형별 대표 요청 2~3개 원문 인용, AI 편집 비율(추정))
7. 산출물 목록
8. 기간별 타임라인 (주 단위)
9. 산출 방법 및 한계 — 반드시 포함: 지표 정의, 제외 규칙, "커밋된 결과물만 인정" 원칙, hook 기록 없는 팀원, AI 편집 비율이 추정인 이유, 직접 작업은 커밋으로만 확인되며 작업 시간은 측정되지 않는다는 점, GitHub Insights 수치와 다를 수 있는 이유(제외 규칙·기본 브랜치 차이)

---

## 6. 구현 순서

각 단계는 완료 조건을 만족해야 다음으로 넘어간다.

| 단계 | 할 일 | 완료 조건 |
|---|---|---|
| 0 | 플러그인 뼈대 + stdin을 파일로 덤프하는 임시 hook. `claude --plugin-dir ./contrib-tracker`로 실제 세션을 돌려 4종 이벤트 페이로드 수집 | `test/fixtures/hook-payloads/`에 이벤트별(Edit·MultiEdit·Write·Bash 각각) 실제 JSON 저장, `tool_response`의 patch·exit code 필드 유무를 이 문서 5.2에 반영 |
| 1 | `lib/*` + `record.js` | fixture를 stdin으로 넣는 테스트에서 4.3 스키마대로 기록됨, condense·redact 단위 테스트 통과, team.json 없는 디렉터리에서 파일 생성 0 |
| 2 | `collect.js` | 테스트용 git 저장소를 스크립트로 생성하는 fixture에서 5.5의 1~8 항목이 기대 JSON과 일치 (스냅샷), 두 번 실행 결과가 바이트 단위로 같음 |
| 3 | `SKILL.md` + `report.md` | fixture JSON으로 초안을 만들면 5.7의 9개 섹션과 5.6 완료 조건 충족 |
| 4 | 혼자 하는 실사용 테스트 (7장) | 8장 체크리스트 전부 통과 |

---

## 7. 혼자 테스트하는 법

GitHub 계정 없이 한 컴퓨터에서 가상 팀원 3명으로 테스트한다. 테스트 저장소는 이 프로젝트 밖(스크래치 디렉터리)에 만든다.

```bash
git init --bare remote.git            # GitHub 역할
git clone remote.git pc-a             # A, B가 쓰는 "컴퓨터"
git clone remote.git pc-c             # C가 쓰는 "컴퓨터"
# 각 clone에 .contrib/team.json(a/b/c@test.local), config.json, .gitattributes 배치
```

- 팀원 전환은 `git config user.email b@test.local`. **세션을 끝내고 바꾼 뒤 새 세션**을 연다 (hook은 이벤트마다 email을 읽으므로 세션 중 전환하면 한 세션이 두 파일로 갈라진다).
- 로그 파일은 결과물과 같은 커밋에 `git add`한다.

| 팀원 | 시나리오 |
|---|---|
| A (Claude Code) | 설계·제약을 담은 요청으로 기능 2개 구현·커밋. 작은 버그 하나를 60분 이상 디버깅하며 테스트 반복 후 소규모 커밋. 코드 블록 붙여넣은 요청 1회, 가짜 API 키 포함 요청 1회 |
| B (Claude Code) | "이거 고쳐줘" 같은 짧은 요청으로 수정. 요청 1개로 대량 코드 생성·커밋. 커밋하지 않은 시도 1건. 세션 중 30분 이상 방치 |
| C (직접 작업) | `pc-c`에서 Claude Code 없이 회의록 `.md`와 `.pptx`를 이유를 적은 메시지로 커밋. 커밋 하나에 `Co-authored-by: A <a@test.local>` 추가 |
| 공통 | 미등록 이메일로 세션 1회, lock 파일 커밋 1회. A·C가 각각 push 후 `git pull`로 합류 |

---

## 8. MVP 완료 체크리스트

실사용 테스트 결과(2026-12-12): 전 항목 통과. 근거·발견 사항은 [scenario/RESULT.md](scenario/RESULT.md).

- [x] 4종 hook이 모두 기록되고 작업 중 지연·오류 메시지가 없다 (`errors.log` 0건)
- [x] `.contrib/team.json`이 없는 저장소에는 아무것도 기록되지 않는다
- [x] 요청의 코드 블록이 `[코드 N줄 생략]`으로, 가짜 키가 `[REDACTED]`로 바뀐다
- [x] 미등록 이메일 세션이 `_unregistered.jsonl`에 쌓이고 경고가 뜬다
- [x] push/pull 후 한 clone에서 a·b·c 로그와 커밋이 모두 보이고 충돌이 없다
- [x] A의 커밋마다 연결 요청이 1개 이상 붙는다
- [x] A의 디버깅 커밋에 고노력 소변경, B의 생성 커밋에 저노력 대변경이 표시된다
- [x] C의 커밋이 "직접 작업 (과정 기록 없음)"으로 표시되고 작업 시간이 0으로 나오지 않는다
- [x] `Co-authored-by` 커밋이 A의 기여 목록에도 "공동"으로 나온다
- [x] lock 파일은 줄 수에서 빠지고 `.pptx`는 산출물로 집계된다
- [x] AI 활용 방식 섹션에서 A와 B의 요청 유형 차이가 대표 요청 인용과 함께 드러난다
- [x] 초안에 5.7의 9개 섹션이 모두 있다

---

## 9. 구현 전 사용자에게 확인할 것

- ~~표지의 생성 정보~~ → **확정 (2026-12-12)**: 표지에 생성자·기준 커밋·팀원별 마지막 기록 시각을 넣고, 보고서는 팀원 누구나 생성한다 (5.7의 1번 잠정안 그대로).
- ~~AI 편집 비율 유지 여부~~ → **확정 (2026-12-12)**: 실사용 테스트(A 0.99, B 1.00) 결과를 보고 **유지**하기로 했다. 항상 "(추정)"을 붙이고 9장에 추정인 이유를 적는 현재 방식 그대로.
