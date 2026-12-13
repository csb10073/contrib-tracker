---
name: contrib-report
description: 팀 프로젝트 기여도 보고서 초안을 만든다. .contrib/logs의 Claude Code 작업 기록과 로컬 git 기록을 합쳐 reports/draft-YYYY-MM-DD.md(한국어, 격식체)를 쓴다. "/contrib-report", "기여도 보고서", "팀원 기여 정리" 요청에 사용.
argument-hint: "[--since YYYY-MM-DD] [--until YYYY-MM-DD]"
allowed-tools: Bash(node:*), Bash(git:*), Read, Write, Glob
---

# /contrib-report — 기여도 보고서 초안

인자: `$ARGUMENTS` (`--since`·`--until`만 허용, 없으면 전체 기간)

플러그인 경로: `${CLAUDE_PLUGIN_ROOT}` (치환되지 않았다면 이 SKILL.md가 있는 디렉터리의 `../..`)

## 원칙 (반드시 지킨다)

1. **근거는 커밋이다.** 커밋된 결과물만 기여로 서술한다. 커밋에 연결되지 않은 요청은 서술하지 않는다.
2. **사실만 쓴다.** 점수·백분율 순위·"가장 많이"·"핵심 인물"·"주도적"·"성실한" 같은 우열·평가 표현을 쓰지 않는다. 지표 표와 근거가 붙은 서술만 쓴다.
3. **모든 주장에 근거를 붙인다.** 기여 서술의 문장마다 커밋 짧은 해시(`` `a1b2c3d` ``) 또는 요청 원문 인용(`> …`)이 있어야 한다.
4. **"기록 없음" ≠ 0.** hook 기록이 없는 팀원·커밋은 "기록 없음" 또는 "직접 작업 (과정 기록 없음)"으로 쓰고, 0분·0회로 쓰지 않는다.
5. **추측하지 않는다.** 데이터(JSON)·README·커밋 메시지에 없는 내용을 지어내지 않는다.

## 단계

### 1. 최신 상태 확인 안내
사용자에게 먼저 한 줄로 안내한다: "모든 팀원이 작업 로그(`.contrib/logs/*.jsonl`)를 포함해 push했고, 이 컴퓨터에서 `git pull`을 했는지 확인하세요. 기준 커밋에 포함된 기록만 반영됩니다."
대화형 세션이면 확인을 기다리지 말고 안내만 한 뒤 계속 진행한다 (사용자가 중단할 수 있다).

### 2. 지표 수집
저장소 루트에서 실행한다. 오늘 날짜(YYYY-MM-DD)는 `node -e "console.log(new Date().toLocaleDateString('sv'))"`로 얻는다.

```bash
mkdir -p reports
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" --repo . $ARGUMENTS > reports/draft-<오늘>.data.json
git config user.name
```

- 실패하면(예: team.json 미커밋) 오류 메시지를 사용자에게 그대로 보여주고 멈춘다.
- `reports/draft-<오늘>.data.json`을 Read로 읽는다. 크면 `members`, `commits`, `artifacts`, `timeline`, `meta` 순으로 나눠 읽는다.
- `README.md`가 있으면 읽는다 (프로젝트 개요용).

JSON 구조 요약:
- `meta`: `project`, `headShort`, `period{since,until,timezone}`, `lastHookTs{id:ts|null}`, `unregisteredAuthors[]`, `unregisteredRecordCount`, `excludedOnlyCommits[]`, `unlinkedPromptCount`, `config`
- `members[]`: `id`, `name`, `git{commits,coAuthoredCommits,added,removed,filesChanged,activeDays,topDirs[],artifactChanges}`, `hook{sessions,workMinutes,prompts,editedFiles,bash{total,test,build,git,other}}|null`, `ai{prompts,avgHumanChars,aiEditedLines,committedAddedLines,aiEditRatio}|null`, `commits[{short,coAuthored}]`, `directCommits[]`
- `commits[]`: `short`, `date`, `author`(id|null), `coAuthors[]`, `subject`, `body`, `added`, `removed`, `files[]`, `artifacts[]`, `direct`, `effort{workMinutes,promptCount,editCount,testRuns,buildRuns,effortTag}|null`, `linkedPrompts[{member,ts,text,len,collapsed}]`
- `artifacts[]`, `timeline[{weekStart,commits[],byMember}]`

### 3. 요청 유형 분류
팀원별로 `commits[].linkedPrompts` 중 그 팀원(`member`)의 요청을 하나씩 읽고 정확히 한 유형으로 분류한다.

| 유형 | 기준 |
|---|---|
| 설계·요구사항 지시 | 결과물이 **어떻게 동작해야 하는지**(규칙·기준값·제약·구조·판단 기준)를 사람이 정해 지시 ("~ 때문에 ~하게", "기준은 ~", "~는 쓰지 말고", "판단 기준을 내가 정할게") |
| 구현 요청 | 무엇을 만들거나 고칠지만 말하고 동작 방식은 맡김 ("~ 만들어줘", "이거 고쳐줘", "~로 바꿔줘"). 파일 이름·"한 파일로"·분량(예: 600명 분) 같은 **산출 형태만** 정한 요청도 여기에 넣는다 |
| 디버깅 | 오류·실패 원인 찾기, 로그 확인, 가설 검증 ("왜 실패해", "원인 찾아줘", "~ 때문인 것 같아") |
| 설명·학습 | 개념·코드 설명 요청 ("이게 뭐야", "설명해줘") |
| 리뷰 | 이미 있는 결과물 검토·개선점 요청 ("검토해줘", "리뷰해줘") |

같은 요청이 여러 커밋에 연결되면 한 번만 센다. 분류 근거가 애매하면 요청 원문에 더 가까운 쪽을 고르고, 표에는 건수만 쓴다.

### 4. 초안 작성
`${CLAUDE_PLUGIN_ROOT}/templates/report.md`를 Read로 읽고 그 골격(9개 섹션, 제목·번호 그대로)을 채워 `reports/draft-<오늘>.md`를 Write로 쓴다. 템플릿의 `<!-- -->` 지침을 따르고, 완성본에서는 지침 주석과 `{{…}}`를 모두 없앤다.

작성 규칙:
- 문체는 격식체(~합니다/~했습니다). 한국어.
- 시각은 `meta.period.timezone` 기준으로 변환해 `YYYY-MM-DD HH:mm`으로 쓴다.
- 작업 시간은 분 단위로 반올림해 "N시간 M분"으로 쓴다 (초 단위 금지). `null`이면 "기록 없음" 또는 "직접 작업 (과정 기록 없음)".
- 팀원은 `name`으로 부른다. 미등록 작성자(`author: null`) 커밋은 팀원 섹션에 넣지 않는다. 5장 표에는 넣되 팀원 칸에 "미등록 (이름)", 표시 칸에 "미등록 작성자 (집계 제외)"로 쓰고, 9장 "미등록 활동"에 적는다.
- 요청 인용은 원문 그대로(`[코드 N줄 생략]`·`[REDACTED]` 표시 포함) `>` 인용으로 쓰고, 200자가 넘으면 앞부분만 쓰고 `…`로 끝낸다. 인용 뒤에 근거 커밋 해시를 붙인다.
- 연결 요청이 없는 커밋은 커밋 메시지(제목·본문)로만 의도를 서술하고 "직접 작업 (과정 기록 없음)"을 밝힌다.
- `effortTag`: `high-small` → "고노력 소변경", `quick-large` → "저노력 대변경". 표시의 의미를 사실로만 설명한다 (예: "3줄 변경에 1시간 5분, 테스트 3회 실행").
- AI 편집 비율은 항상 "(추정)"을 붙이고 소수 둘째 자리 비율로 쓴다 (예: 0.98 (추정)). "AI가 98% 했다" 같은 문장으로 바꾸어 쓰지 않는다.
- 생성자 = `git config user.name` 결과. 작성일 = 오늘 날짜.

### 5. 완료 조건 확인
다음을 실행해 통과할 때까지 초안을 고친다.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/check-report.js" reports/draft-<오늘>.md reports/draft-<오늘>.data.json
```

검사 항목: 9개 섹션 존재, team.json의 **모든 팀원**이 3·4·6장에 등장, 4장 기여 서술의 모든 문장에 커밋 해시나 요청 인용, 5장 표에 기간 내 모든 커밋, 지침 주석·`{{` 잔재 없음, 금지 표현 없음.

### 6. 보고
사용자에게 초안 경로, 기준 커밋, 반영된 팀원별 마지막 기록 시각, 그리고 "팀원 전원이 초안을 확인한 뒤 제출하세요"를 짧게 알린다. 초안 전문을 대화에 다시 붙이지 않는다.
