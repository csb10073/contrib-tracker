# MVP 실사용 테스트 결과 (2026-12-12)

CLAUDE.md 7장 시나리오를 **실제 Claude Code 세션**(`claude -p --plugin-dir ./contrib-tracker`, 모델 sonnet / 보고서 생성은 opus)으로 실행했다.
hook·git·push/pull·`/contrib-report`는 모두 실제로 동작했고, 시간만 시뮬레이션 시계로 흉내 냈다 (아래 "시간 흉내").

- 시나리오 스크립트: [01-setup.sh](01-setup.sh) → [02-a-features.sh](02-a-features.sh) → [03-a-debug.sh](03-a-debug.sh) → [04-b.sh](04-b.sh) → [05-b-more.sh](05-b-more.sh) → [06-c.sh](06-c.sh) → [07-report.sh](07-report.sh) → [08-check.sh](08-check.sh) (전체 실행 [run-all.sh](run-all.sh), 보조 함수 [lib.sh](lib.sh), 체크리스트 자동 점검 [check-checklist.js](check-checklist.js)). 실행 방법은 [README.md](../README.md) 3.4
- 결과물: [result/draft-2026-12-12.md](result/draft-2026-12-12.md) (생성된 보고서 초안), [result/draft-2026-12-12.data.json](result/draft-2026-12-12.data.json) (collect.js 출력), [result/git-log.txt](result/git-log.txt), [result/session-transcript.md](result/session-transcript.md) (가상 팀원이 보낸 요청과 Claude 응답)
- 테스트 저장소 위치(프로젝트 밖): 세션 스크래치 디렉터리 `scenario/` (`remote.git`, `pc-a`, `pc-c`)

## 시간 흉내

60분 디버깅·30분 방치를 실제로 기다리지 않기 위해, `record.js`가 테스트 전용 환경변수 `CONTRIB_TRACKER_CLOCK_OFFSET_MS`만큼 `ts`를 밀고, 커밋은 같은 시계로 `GIT_AUTHOR_DATE`를 찍었다. 한 세션을 `claude -p --resume <id>`로 이어 가며 요청 사이에 시계를 민다 (SessionStart `source: "resume"`, 같은 `session_id` 유지 확인). 시뮬레이션 기간: 2026-12-08 ~ 12-11.

## 8장 체크리스트

| 항목 | 결과 | 근거 |
|---|---|---|
| 4종 hook 기록, 지연·오류 없음 | 통과 | a 48줄·b 29줄·_unregistered 3줄 기록, `errors.log` 없음. record.js 실행 중앙값 약 70ms |
| team.json 없는 저장소엔 기록 없음 | 통과 | 단위 테스트 + 실제 세션(파일 수정·명령 실행) 후 생성 파일 0건 |
| 코드 블록 생략, 가짜 키 마스킹 | 통과 | `[코드 5줄 생략]`, `xoxb-…`·`sk-proj-…` → `[REDACTED]` (보고서 4장 인용에 그대로 나옴) |
| 미등록 이메일 → `_unregistered.jsonl` + 경고 | 통과 | z@other.local 세션 3건 기록, SessionStart hook이 `systemMessage` 경고 출력 (stream-json으로 확인) |
| push/pull 후 a·b 로그와 a·b·c 커밋이 한 clone에 모이고 충돌 없음 | 통과 | C가 pull(merge) 후 push, pc-a pull. 별도로 두 clone에서 같은 로그 파일에 append → `merge=union`으로 충돌 없이 두 줄 보존 확인. (C는 Claude Code를 쓰지 않아 로그 파일 없음) |
| A의 커밋마다 연결 요청 1개 이상 | 통과 | `a7c8ad6` 1건, `1283761` 2건, `d31e69a` 4건 |
| A 디버깅 = 고노력 소변경, B 생성 = 저노력 대변경 | 통과 | `d31e69a` 16줄·67.8분·요청 4건 → high-small / `82c5486` 821줄·1.9분 → quick-large |
| C 커밋 = "직접 작업 (과정 기록 없음)", 시간 0 아님 | 통과 | C 커밋 3건 `direct: true`, `effort: null`, 보고서에 "직접 작업 (과정 기록 없음)" |
| Co-authored-by 커밋이 A 목록에 "공동" | 통과 | `b7d366c`가 A의 `commits`에 `coAuthored: true`, 보고서 4장 "중간 발표 자료 (공동)" |
| lock 파일 제외, pptx 산출물 | 통과 | `a7c8ad6` +63 (package-lock.json 12줄 제외), `docs/중간발표.pptx` 산출물 1건 |
| A·B 요청 유형 차이가 인용과 함께 드러남 | 통과 | A: 설계 4·디버깅 2·구현 1 (요청당 190.7자), B: 구현 3 (61.2자), 각 유형 원문 인용 |
| 9개 섹션 | 통과 | `check-report.js` 통과 |

## 시나리오 진행 중 생긴 일 (그대로 기록)

1. **A 디버깅 1차 시도 폐기**: 요청 간격을 18·20·20분으로 잡아 측정 작업 시간이 59.4분 → 60분 기준 미달로 표시 없음 (코드 판단은 정확). 아직 push 전이라 테스트 저장소에서 되돌리고 22분 간격으로 재실행 → 67.8분.
2. **B 1차 대량 생성 478줄**: 300명 분 요청이 478줄(<500)이라 표시 없음 (정확). 강제 push로 되돌리려다 안전 hook에 막혀, 이력은 그대로 두고 600명 분으로 한 번 더 생성(`82c5486`, 821줄).
3. **B "소수점 고쳐줘"**: Claude가 고칠 곳이 없다고 답해 편집 없이 끝남 → 그 커밋(`c7d4e04`)은 로그 파일만 바뀌어 collect.js가 "로그만 바꾼 커밋"으로 집계에서 빼고 보고서 9장에 밝힘. 요청은 미연결 요청으로 집계(서술 제외).
4. 커밋하지 않은 실험(`experiments/sort-demo.html`)과 40분 방치는 B 세션에 기록됐고, 작업 시간에서 40분 공백이 빠짐.

## 발견해서 고친 것

| 발견 | 조치 |
|---|---|
| 실패한 Bash 명령은 PostToolUse가 아니라 **PostToolUseFailure**로 온다 (단계 0) | hooks.json에 PostToolUseFailure 추가, `error: "Exit code N"`에서 exitCode 추출 |
| Windows에서 명령이 **PowerShell** 도구로도 실행된다 | matcher에 PowerShell 추가, `tool: "PowerShell"` 기록 |
| record.js가 `git config` 실행 때문에 느릴 수 있음 | git config 파일 직접 읽기 (중앙값 약 70ms) |
| **HEAD가 머지 커밋이면 기준 커밋 짧은 해시가 틀림** (보고서 생성 중 Claude가 발견) | `git log -1 HEAD`에서 읽도록 수정, 커밋은 author date 순 정렬, 회귀 테스트 추가 |
| "한 파일로·600명 분" 같은 산출 형태 지정이 "설계 지시"로 분류됨 | SKILL.md 분류 기준에 "산출 형태만 정한 요청은 구현 요청" 명시 → 재생성 시 B 구현 3건 |
| Git Bash가 `/contrib-report`를 Windows 경로로 바꿈 (테스트 환경 문제) | 스크립트에서 `MSYS_NO_PATHCONV=1` |

## 남은 한계 (2단계 판단용)

- **파이프된 명령의 exit code**: `npm test 2>&1 | head`는 실패해도 exit 0으로 온다. 테스트 실행 *횟수*는 명령 문자열로 세므로 영향 없지만, 성공/실패 여부는 믿을 수 없다 (보고서에는 exit code를 쓰지 않음).
- **MultiEdit**: 현재 버전에 도구가 없어 실제 페이로드 미확보 (방어적 처리만).
- **AI 편집 비율**: A 0.99, B 1.00 — 두 팀원 모두 거의 1이라 구분력이 낮다. 사용자 결정으로 "(추정)" 표기와 9장 설명을 붙인 채 유지 (2026-12-12).
- **1분 미만 작업 시간**: Claude가 빠르게 끝낸 커밋은 0.2~0.4분으로 나온다. 보고서는 "1분 미만"으로 적었다.
- 하루 시나리오라 한 학기 분량의 로그 크기·서술 품질은 확인하지 못했다 (MVP.md 1장).
