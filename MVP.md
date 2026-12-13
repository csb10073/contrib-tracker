# MVP 계획 — contrib-tracker 1단계

> 작성일: 2026-12-12 · 전체 설계는 [PLAN.md](PLAN.md) 참고
> 목표 기간: **하루** (만들기 + 사용 + 결과 확인)

## 1. MVP의 목적

**"hook 기록 + git 기록 → 보고서 초안"이라는 핵심 흐름이 실제로 작동하고 쓸 만한지** 하루 안에 확인한다.

확인할 질문 (hook 기록의 존재 이유 — PLAN.md 0장 원칙 2 — 를 검증하는 것이 핵심):
1. hook이 4개 이벤트를 빠짐없이, 작업을 방해하지 않고 기록하는가?
2. 요청 원문(코드 생략·마스킹 후)이 "이 사람이 어떤 생각으로 했는지"를 보여주기에 충분한가?
3. 요청 ↔ 커밋 연결이 제대로 되는가?
4. hook 기록이 git만으로는 안 보이는 **노력과 과정, AI 활용 방식**을 실제로 드러내는가?
5. 보고서 초안이 교수님께 낼 만한 모양인가?

하루로 확인할 수 **없는** 것 (S5 실전 테스트에서 확인): 한 학기 분량에서의 서술 품질, 로그 누락·비대·merge 문제, 작업 시간 산식의 적절성.

---

## 2. 범위

### 포함
| 기능 | 내용 |
|---|---|
| 플러그인 뼈대 | `.claude-plugin/plugin.json`, `hooks/hooks.json` |
| hook 기록 (`record.js`) | SessionStart/End, UserPromptSubmit, PostToolUse(Edit·MultiEdit·Write·Bash) |
| 팀원 구분 | `.contrib/team.json`의 이메일 → 팀원 ID, 미등록은 `_unregistered.jsonl` |
| 요청 원문 처리 | 원문 전체 기록, 코드 블록·30줄 이상 붙여넣기 생략, 기본 마스킹 패턴, 8000자 상한 |
| 명령 기록 | Bash 명령 전체 (마스킹) |
| opt-in·안전 | `.contrib/team.json` 없으면 기록 안 함, 실패 시 `errors.log` + exit 0 |
| 지표 계산 (`collect.js`) | git 지표, 산출물 집계, hook 지표(세션·작업 시간·요청 수), 기본 제외 목록 |
| 요청 ↔ 커밋 연결 | PLAN.md 6.2 알고리즘 |
| 노력·AI 활용 지표 | PLAN.md 6.3: 커밋별 작업 시간·요청 수·테스트 실행 수, 고노력 소변경·저노력 대변경 표시, 요청 유형 분류, AI 편집 비율(추정) |
| `/contrib-report` | `--since`/`--until`, 초안 `reports/draft-YYYY-MM-DD.md` 생성 (PLAN.md 6.6의 1~8, 10번 섹션 — 노력과 과정·AI 활용 방식 포함) |

### 제외 (2단계로 미룸)
| 기능 | MVP에서의 대체 |
|---|---|
| `/contrib-init` | `team.json`·`config.json`을 템플릿 복사로 직접 작성 |
| pre-commit 자동 stage | 로그 파일을 직접 `git add` |
| 교차 검증·실제 작업자 확인·로그 변조 탐지·대규모 변경 표시 | 없음 |
| `--feedback`, `--final`, 서명란 | 없음 (초안까지만) |
| `config.local.json`, `redactPatterns` | 팀 공통 `config.json`만 |
| settings.json 설치 권장, marketplace | `claude --plugin-dir ./contrib-tracker`로 로컬 로드 |

---

## 3. 파일 목록

```
contrib-tracker/
├── .claude-plugin/plugin.json
├── hooks/hooks.json
├── scripts/
│   ├── record.js
│   ├── collect.js
│   └── lib/{identity,redact,condense,config,log}.js
├── skills/contrib-report/SKILL.md
├── templates/{team.json,config.json,report.md}
└── test/                      # node --test
    ├── redact.test.js
    ├── condense.test.js
    ├── identity.test.js
    └── collect.test.js        # 작은 fixture 저장소로 연결·집계 확인
```

예상 규모: `record.js` + lib 약 250줄, `collect.js` 약 300줄, SKILL.md 1개.

---

## 4. 하루 일정

| 시간 | 할 일 | 산출물 / 확인 |
|---|---|---|
| **09–10** | 플러그인 뼈대, hooks.json에 "stdin을 파일로 덤프"하는 임시 스크립트 연결 → 실제 hook 페이로드 수집 | 이벤트별 실제 JSON 샘플 (PLAN 열린 질문 1·2 해소) |
| **10–12** | `record.js` + identity·condense·redact·log, 단위 테스트 | 4개 이벤트가 스키마대로 기록, 마스킹·코드 생략 테스트 통과 |
| **13–15** | `collect.js`: git 지표, 산출물, hook 지표, 작업 시간, 요청↔커밋 연결, 노력·AI 활용 지표 | fixture 저장소에서 기대 JSON 출력 |
| **15–16** | `/contrib-report` SKILL.md + `report.md` 템플릿 | collect.js JSON → 초안 생성 |
| **16–18** | **실사용 테스트** (아래 5장) | 테스트 저장소의 실제 로그·커밋 |
| **18–19** | 보고서 초안 생성·평가, 결과 정리 | `reports/draft-*.md` + 평가 메모 → 2단계 우선순위 결정 |

---

## 5. 실사용 테스트 시나리오

테스트 저장소 하나에 가상 팀원 3명을 `team.json`에 등록하고 `git config user.email`을 바꿔 가며 작업한다. (가능하면 실제 팀원 1~2명 참여)

| 팀원 | 시나리오 | 확인 포인트 |
|---|---|---|
| A (Claude Code 사용) | 설계·제약을 담은 요청으로 기능 2개 구현 → 커밋. 작은 버그 하나를 오래(60분+) 디버깅하며 테스트 반복 → 소규모 커밋. 코드 블록을 붙여 넣은 요청 1회, API 키처럼 보이는 문자열 포함 요청 1회 | 요청↔커밋 연결, 고노력 소변경 표시, 요청 유형 "설계 지시"·"디버깅" 분류, 코드 생략, 마스킹 |
| B (Claude Code 사용) | 짧은 요청("이거 고쳐줘")으로 수정, 요청 1개로 대량 코드 생성 → 커밋, 시도했지만 커밋하지 않은 작업 1건, 세션 중 30분 이상 방치 | 의도가 약한 요청의 서술, 저노력 대변경 표시, 미연결 요청 처리, 작업 시간 산식 |
| C (Claude Code 미사용) | 터미널에서 직접 회의록 `.md`와 `.pptx` 파일 커밋 (커밋 메시지에 이유 기재) | git만으로 보고서 포함, 산출물 집계, 커밋 메시지 기반 서술 |
| 공통 | 미등록 이메일로 세션 1회, lock 파일 커밋 1회 | `_unregistered.jsonl` 경고, 제외 규칙 |

---

## 6. 완료 기준

- [ ] 4개 hook 이벤트가 모두 기록되고, 작업 중 지연·오류 메시지가 없다 (`errors.log` 0건)
- [ ] `.contrib/team.json`이 없는 저장소에서는 아무것도 기록되지 않는다
- [ ] 요청 원문에서 코드 블록이 `[코드 N줄 생략]`으로 바뀌고, 테스트 키가 `[REDACTED]` 처리된다
- [ ] 팀원 A의 커밋마다 연결된 요청이 1개 이상 붙는다
- [ ] 팀원 C가 hook 기록 없이도 지표·산출물·서술에 포함된다
- [ ] 팀원 C의 커밋이 "직접 작업 (과정 기록 없음)"으로 표시되고, 작업 시간이 0으로 나오지 않는다
- [ ] lock 파일은 줄 수에서 빠지고, `.pptx`는 산출물로 집계된다
- [ ] A의 디버깅 커밋에 "고노력 소변경", B의 생성 커밋에 "저노력 대변경"이 표시된다
- [ ] AI 활용 방식 섹션에서 A와 B의 요청 유형 차이가 대표 요청 인용과 함께 드러난다
- [ ] 보고서 초안에 지표 표, 팀원별 기여·의도 서술(근거 커밋·요청 인용), 노력과 과정, AI 활용 방식, 산출물 목록, 타임라인, 산출 방법 및 한계가 들어 있다

## 7. MVP 이후 판단할 것

테스트 결과를 보고 다음을 결정한다.
- 요청 원문이 의도 파악에 충분했나? → 코드 생략 기준(30줄)·상한(8000자) 조정 여부
- 요청↔커밋 연결 정확도 → 알고리즘 보완 필요 여부
- 노력 표시 기준값(60분/20줄/500줄/10분)과 요청 유형 분류가 실제와 맞았나
- 보고서 서술에 넣을 로그 양 (PLAN 열린 질문 6)
- 2단계(S1~S5) 중 무엇부터 할지
