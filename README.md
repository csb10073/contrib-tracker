# contrib-tracker

팀 프로젝트 **기여도 보고서**를 만들어 주는 Claude Code 플러그인입니다 (MVP).

- **hook**이 팀원별 Claude Code 작업 과정(세션·요청·파일 편집·명령 실행)을 저장소 안 `.contrib/logs/<팀원>.jsonl`에 자동으로 기록합니다.
- **`/contrib-report` skill**이 그 기록과 로컬 `git log`를 합쳐 교수님 제출용 보고서 초안(`reports/draft-YYYY-MM-DD.md`, 한국어 격식체)을 씁니다.

> 전체 설계는 [PLAN.md](PLAN.md), MVP 명세는 [CLAUDE.md](CLAUDE.md), 실사용 검증 결과는 [scenario/RESULT.md](scenario/RESULT.md)에 있습니다.

## 목차

1. [기획 의도](#1-기획-의도)
2. [풀려는 문제](#2-풀려는-문제) — 대상, 문제, 원인, 해결책
3. [사용법](#3-사용법)
   - [3.1 준비물](#31-준비물)
   - [3.2 팀 저장소에서 사용하기](#32-팀-저장소에서-사용하기)
   - [3.3 문제가 생겼을 때](#33-문제가-생겼을-때)
   - [3.4 혼자 먼저 확인해 보기 (시나리오)](#34-혼자-먼저-확인해-보기-시나리오)
   - [3.5 단위 테스트](#35-단위-테스트)
4. [참고: 폴더 구성과 알려진 한계](#4-참고-폴더-구성과-알려진-한계)

---

## 1. 기획 의도

대학에서는 여러 수업에서 다양한 팀 프로젝트를 하고, 프로젝트가 끝나면 거의 항상 **팀원 평가**를 합니다. 그런데 이 평가는 대부분 "기여도 30%", "5점 만점에 4점"처럼 **숫자**로만 매깁니다.

- 숫자는 기억과 인상에 기대어 매기는 경우가 많아 **정확하지 않습니다**.
- 그 숫자가 어떤 근거로 나왔는지 **교수님이나 조교가 확인할 방법이 없습니다**.

그래서 평가에 **공정성**을 더하려면, 숫자 대신 누가 무엇을 했는지 **확인할 수 있는 근거**를 제시해 주는 도구가 필요하다고 생각했습니다. 특히 요즘은 팀 프로젝트에서 생성형 AI를 자주 활용하므로, **AI를 얼마나, 어떻게 활용했는지**도 근거를 가지고 평가할 수 있어야 합니다.

지금은 근거로 내밀 수 있는 것이 GitHub의 커밋 수와 줄 수 정도입니다. 그런데 생성형 AI가 들어오면서 이 줄 수는 노력을 더 보여주지 못하게 됐습니다.

- 요청 한 번으로 2,000줄이 생성될 수 있습니다.
- 반대로 5줄짜리 버그 수정에 3시간 동안 테스트를 15번 돌릴 수도 있습니다.
- git에는 둘 다 "커밋 1개"로만 남습니다. 누가 설계를 정하고 Claude를 이끌었는지, 결과만 받아 왔는지도 보이지 않습니다.

contrib-tracker는 **작업하는 순간의 과정을 자동으로 남기고, 그것을 커밋과 이어서 근거가 붙은 보고서 초안으로 만들자**는 생각에서 출발했습니다. 팀원은 평소처럼 Claude Code로 작업하고 커밋만 하면 됩니다. 별도로 일지를 쓰거나 버튼을 누를 필요가 없습니다.

평가에 쓰지 않더라도 남겨 둘 가치가 있습니다. 자신이 맡은 역할과 그 과정을 git에 커밋해 기록해 두고 보고서를 만들어 두면, 나중에 필요할 때 다시 볼 수 있습니다. 예를 들어 포트폴리오를 정리하거나, 면접에서 "이 프로젝트에서 무엇을 했는지" 설명하거나, 비슷한 문제를 다시 만났을 때 꺼내 볼 수 있습니다.

설계할 때 지킨 원칙은 다음과 같습니다.

1. **근거는 커밋이다.** 기여는 저장소에 커밋된 결과물(코드·문서·PPT·회의록)로만 인정합니다.
2. **hook 기록은 맥락이다.** git이 못 보여주는 **노력과 과정, AI 활용 방식, 의도**를 보완하는 자료로만 씁니다.
3. **사실만 표시한다.** 점수·백분율·순위를 매기지 않고, 커밋 해시와 요청 인용이 붙은 서술만 씁니다. 판단은 읽는 사람(팀원·교수님)에게 맡깁니다.
4. **"기록 없음"은 0이 아니다.** Claude Code를 쓰지 않은 팀원의 커밋은 "직접 작업 (과정 기록 없음)"으로 표시합니다.
5. **작업을 방해하지 않는다.** hook은 어떤 오류가 나도 사용자를 막지 않고(항상 exit 0), 외부 서버로 아무것도 보내지 않습니다. 모든 데이터는 팀 저장소 안에 있습니다.

---

## 2. 풀려는 문제

### 대상

- **Claude Code로 팀 프로젝트를 하는 학생 팀.** 코드를 쓰는 팀원, 발표 자료·회의록처럼 Claude Code 밖에서 작업하는 팀원이 섞여 있는 팀을 가정합니다.
- **보고서를 받는 교수님·조교.** 팀원별 기여와 AI 활용 방식을 근거와 함께 확인하고 싶은 사람입니다.

### 문제

| # | 문제 | 예 |
|---|---|---|
| 1 | 기여도 보고서가 **기억과 자기 신고**에 의존한다 | 학기 말에 "저는 백엔드를 맡았습니다"라고 쓰지만 근거가 없고, 팀원끼리 기억이 엇갈리면 분쟁이 된다 |
| 2 | git 지표(커밋 수·줄 수)가 **노력을 왜곡**한다 | AI로 한 번에 생성한 800줄이 3시간 디버깅한 15줄보다 커 보인다 |
| 3 | **AI 활용 방식**을 설명할 근거가 없다 | "AI를 보조 도구로 활용했다"는 한 줄 말고는 쓸 것이 없다 |
| 4 | 코드가 아닌 기여가 **줄 수에서 빠지거나 부풀려진다** | 발표 자료(`.pptx`)는 줄 수가 없고, lock 파일은 커밋 한 번에 수천 줄이 된다 |

### 원인

1. **git은 결과만 기록합니다.** 커밋에는 무엇이 바뀌었는지만 있고, 얼마나 걸렸는지, 몇 번 시도했는지, 왜 그렇게 했는지는 없습니다.
2. **생성형 AI 때문에 줄 수와 노력이 분리됐습니다.** 사람이 직접 쓰던 시절에는 줄 수가 대략 노력에 비례했지만, 지금은 그렇지 않습니다.
3. **AI와 나눈 대화는 개인 컴퓨터에만 남습니다.** 팀이 공유하지 못하고, 세션이 끝나면 사실상 사라집니다. 그래서 "누가 무엇을 판단했는지"를 나중에 보여줄 수 없습니다.
4. **보고서를 사후에 씁니다.** 작업하는 동안 기록하는 장치가 없어서, 끝난 뒤 기억으로 재구성할 수밖에 없습니다.

### 해결책

| 원인 | contrib-tracker가 하는 일 |
|---|---|
| 과정이 기록되지 않음 (1, 4) | Claude Code **hook**이 세션 시작·종료, 요청 원문, 파일 편집(추가·삭제 줄 수), 명령 실행(테스트·빌드 포함, 성공·실패)을 작업하는 그 순간 자동으로 기록합니다 |
| 대화가 개인 컴퓨터에만 남음 (3) | 기록은 **팀 저장소 안** `.contrib/logs/<팀원>.jsonl`에 쌓이고 결과물과 같은 커밋으로 공유됩니다. 팀원별 파일과 `merge=union` 설정으로 push/pull 때 충돌이 나지 않습니다 |
| 줄 수 ≠ 노력 (2) | `collect.js`가 커밋마다 연결된 작업 시간·요청 수·테스트 실행 수를 계산하고, **"고노력 소변경"**(60분 이상·20줄 이하), **"저노력 대변경"**(500줄 이상·10분 이하)을 사실로 표시합니다 |
| 의도를 알 수 없음 (1, 3) | **요청 ↔ 커밋 연결**: 커밋이 바꾼 파일을 편집한 기록을 찾아, 그 편집 직전의 요청을 커밋의 근거로 붙입니다. 요청을 설계 지시·구현 요청·디버깅·설명·리뷰로 분류해 AI 활용 방식을 원문 인용과 함께 보여줍니다 |
| 코드 아닌 기여 (문제 4) | `.pptx`·`.pdf`·이미지는 줄 수 대신 **산출물 목록**으로, lock 파일·빌드 결과는 **집계에서 제외**합니다. Claude Code 없이 한 커밋은 "직접 작업"으로 표시하고, `Co-authored-by:`로 공동 작업을 잡습니다 |
| 보고서를 사후에 기억으로 씀 (4) | **`/contrib-report`**가 위 지표와 근거로 보고서 초안 9개 섹션을 쓰고, `check-report.js`가 "모든 팀원 등장, 모든 주장에 근거"를 기계로 검사합니다. 팀원이 읽고 확인한 뒤 제출합니다 |

요청 원문은 기록 전에 **코드 블록을 `[코드 N줄 생략]`으로 줄이고, API 키·비밀번호 형식을 `[REDACTED]`로 가립니다.** 원문을 남기기 싫으면 글자 수만 기록하도록 끌 수 있습니다 (3.2 개인정보 안내).

**검증**: 가상 팀원 3명(설계형 A, 생성형 B, 직접 작업 C) 시나리오를 실제 Claude Code 세션으로 실행해 [CLAUDE.md](CLAUDE.md) 8장 체크리스트 12항목이 모두 통과했습니다 (2026-12-12, 12-13 두 번). A의 디버깅 커밋에 "고노력 소변경", B의 생성 커밋에 "저노력 대변경", C의 커밋에 "직접 작업"이 붙었고, 보고서 6장에서 A(설계 지시·디버깅 위주, 요청당 평균 약 190자)와 B(구현 요청 위주, 약 60자)의 차이가 인용과 함께 드러났습니다. 결과는 [scenario/RESULT.md](scenario/RESULT.md), 그때 만든 보고서는 [scenario/result/draft-2026-12-12.md](scenario/result/draft-2026-12-12.md)에 있습니다.

---

## 3. 사용법

### 3.1 준비물

| 항목 | 확인 방법 |
|---|---|
| Node.js 18 이상 | `node --version` |
| git | `git --version` |
| Claude Code CLI, 로그인된 상태 | `claude --version`, `claude auth status` (`"loggedIn": true`가 아니면 `claude auth login`) |
| (Windows) Git Bash | 아래 명령은 bash 기준입니다. Git for Windows에 포함되어 있습니다 |

외부 npm 패키지는 쓰지 않습니다 (`npm install` 불필요). GitHub API·토큰도 필요 없습니다. git 정보는 로컬 `git` 명령으로만 읽습니다.

### 3.2 팀 저장소에서 사용하기

MVP에는 설치 명령(`/contrib-init`)이 없으므로 템플릿을 직접 복사합니다. 순서는 ⓪ 플러그인 받기 → ① 설정 파일 넣기 → ② 작업 → ③ 커밋 → ④ 보고서입니다.

**⓪ 플러그인 받기** (팀원 각자, 팀 저장소 **밖**에)

```bash
git clone https://github.com/csb10073/contrib-tracker.git
```

아래 `<플러그인>`은 clone한 폴더 **안의** `contrib-tracker/` 폴더입니다. 예를 들어 `C:\Users\me\contrib-tracker`에 clone했다면 `<플러그인>` = `C:/Users/me/contrib-tracker/contrib-tracker`입니다.

- Git Bash에서는 경로를 **`/`로** 쓰세요. `C:\Users\me`처럼 역슬래시로 쓰면 bash가 역슬래시를 지워 `C:Usersme`가 됩니다.
- 저장소가 비공개라면 팀원을 GitHub 저장소의 Collaborator로 초대해야 clone할 수 있습니다.

**① 설정 파일 넣기** (팀원 한 명이 한 번, 커밋해서 공유)

```bash
cd <팀 저장소>
mkdir -p .contrib
cp <플러그인>/templates/team.json   .contrib/team.json     # 팀원 id·이름·이메일을 고친다
cp <플러그인>/templates/config.json .contrib/config.json
cat <플러그인>/templates/gitattributes >> .gitattributes    # 로그 파일 merge=union
cat <플러그인>/templates/gitignore     >> .gitignore        # .contrib/errors.log
git add .contrib .gitattributes .gitignore && git commit -m "기여 기록 설정"
git push
```

`.contrib/team.json`은 이런 모양입니다. 팀원 수만큼 `members`를 고칩니다.

```json
{
  "project": "프로젝트명",
  "members": [
    { "id": "kim", "name": "김OO", "emails": ["kim@example.com", "12345+kim@users.noreply.github.com"] },
    { "id": "lee", "name": "이OO", "emails": ["lee@example.com"] }
  ]
}
```

- `id`는 영문 소문자·숫자·`-`·`_`만 쓸 수 있습니다 (로그 파일 이름이 됩니다).
- `emails`에는 팀원마다 다음 두 가지를 **처음부터** 모두 넣습니다.
  - 각자 컴퓨터의 `git config user.email` 값 (컴퓨터가 여러 대면 전부)
  - GitHub noreply 주소 `숫자+아이디@users.noreply.github.com` (GitHub → Settings → Emails에서 확인). GitHub 웹에서 생긴 커밋, 즉 저장소를 만들 때의 Initial commit, 웹에서 파일 수정, squash merge 등은 이 주소로 기록됩니다. 빠지면 그 커밋이 보고서에 "미등록 작성자"로 나옵니다.

다른 팀원은 `git pull`로 이 설정을 받기만 하면 됩니다.

**② 플러그인을 켜고 평소처럼 작업** (팀원 각자)

```bash
cd <팀 저장소>
claude --plugin-dir <플러그인>
```

- **세션을 열 때마다** `--plugin-dir`를 붙여야 합니다. 빠뜨리면 경고 없이 아무것도 기록되지 않습니다. 그 세션에서 Claude가 만든 결과물을 커밋하면 보고서에는 "직접 작업 (과정 기록 없음)"으로 나오고, 그 줄 수가 AI 편집 비율의 분모에만 더해져 비율이 실제보다 낮아집니다. 작업 후 `.contrib/logs/<내 id>.jsonl`이 늘었는지 가끔 확인하세요.
- `.contrib/team.json`이 있는 저장소에서만 기록합니다. 다른 프로젝트에는 아무것도 남기지 않습니다.
- 내 이메일이 team.json에 없으면 세션 시작 때 경고가 뜨고, 기록은 `.contrib/logs/_unregistered.jsonl`로 갑니다. 경고를 봤다면:
  1. 세션을 끝내고 team.json `emails`에 그 이메일을 추가해 커밋합니다. 다음 세션부터 내 로그 파일에 기록됩니다.
  2. 그 전에 쌓인 기록은 내 기록으로 **옮겨지지 않습니다**. `_unregistered.jsonl`도 커밋해 두면 보고서 9장에 "미등록 기록 N건"으로 밝혀집니다.
- 한 컴퓨터를 여러 팀원이 쓴다면, 팀원을 바꿀 때 **세션을 끝내고** `git config user.email`을 바꾼 뒤 새 세션을 엽니다. 세션 중에 바꾸면 한 세션 기록이 두 파일로 갈라집니다.

**③ 결과물과 내 로그를 같은 커밋에** (MVP는 자동 stage가 없음)

```bash
git add src/... .contrib/logs/<내 id>.jsonl
git commit -m "무엇을 왜 했는지"
git push
```

- 로그 파일을 결과물과 **같은 커밋**에 넣어야 보고서가 "이 커밋은 이 요청들로 만들어졌다"를 연결합니다.
- 커밋 메시지에 **이유**를 적어 두면 보고서가 그것으로 의도를 서술합니다. Claude Code 없이 한 작업(발표 자료·회의록 등)은 특히 메시지가 유일한 근거입니다.
- 같이 한 작업은 커밋 메시지 끝에 `Co-authored-by: 이름 <이메일>`을 붙이면 공동 기여로 잡힙니다.
- 회의·아이디어 논의처럼 결과물이 남지 않는 일은 회의록·정리 문서로 써서 커밋해야 보고서에 나옵니다 (원칙 1).

**④ 보고서 초안 만들기** (팀원 누구나, 제출 전에)

```bash
git pull                      # 모든 팀원이 push 했는지 먼저 확인
claude --plugin-dir <플러그인>
> /contrib-report                         # 전체 기간
> /contrib-report --since 2026-11-01 --until 2026-12-15
```

`reports/draft-YYYY-MM-DD.md`(보고서)와 `reports/draft-YYYY-MM-DD.data.json`(근거 지표)이 생깁니다. 보고서는 다음 9개 섹션으로 되어 있습니다: 표지, 프로젝트 개요, 팀원별 지표 표, 팀원별 주요 기여와 의도, 노력과 과정, AI 활용 방식, 산출물 목록, 주 단위 타임라인, 산출 방법 및 한계. **팀원 전원이 읽고 확인한 뒤** 제출하세요.

보고서를 만든 뒤 알아 둘 것:

- **HEAD에 커밋된 기록만 읽습니다.** 커밋하지 않은 로그나 pull하지 않은 팀원의 커밋은 반영되지 않습니다.
- **`reports/`를 커밋하려면** 먼저 `.contrib/config.json`의 `exclude`에 `"reports/**"`를 추가하세요. 그러지 않으면 다음 보고서에서 초안의 줄 수가 커밋한 사람의 추가 줄로 잡힙니다. 커밋하지 않고 파일로 공유해도 됩니다.
- **보고서를 만든 세션도 기록됩니다.** `.contrib/logs/<내 id>.jsonl`이 바뀌어 있을 텐데, 다음 작업 커밋에 함께 넣으면 됩니다. 이 요청은 어떤 커밋에도 연결되지 않으므로 보고서 서술에는 쓰이지 않습니다.

> **개인정보 안내**: 요청 원문(코드 블록은 `[코드 N줄 생략]`, API 키·비밀번호 형식은 `[REDACTED]`로 바뀐 뒤)과 실행한 명령이 저장소에 커밋되어 팀원 모두가 볼 수 있습니다. 저장소가 공개면 기록도 공개됩니다. 원문을 남기기 싫으면 `.contrib/config.json`에서 `"prompt": { "mode": "none" }`으로 바꾸세요 (글자 수만 기록). 사용 전에 팀원 모두에게 이 점을 알리고 동의를 받으세요.

**Windows PowerShell에서 ①을 할 때**: 위 bash 명령도 대부분 동작하지만, Windows PowerShell 5.1의 `>>`는 파일을 UTF-16으로 써서 git이 `.gitattributes`를 못 읽을 수 있습니다. PowerShell에서는 다음처럼 인코딩을 지정하세요. 첫 줄의 따옴표 안에만 플러그인 경로를 넣습니다.

```powershell
$PLUGIN = "C:\Users\me\contrib-tracker\contrib-tracker"   # <플러그인> 경로로 바꾼다
cd <팀 저장소>
New-Item -ItemType Directory -Force .contrib | Out-Null
Copy-Item "$PLUGIN\templates\team.json"   .contrib\team.json
Copy-Item "$PLUGIN\templates\config.json" .contrib\config.json
Get-Content "$PLUGIN\templates\gitattributes" | Add-Content -Encoding utf8 .gitattributes
Get-Content "$PLUGIN\templates\gitignore"     | Add-Content -Encoding utf8 .gitignore
git add .contrib .gitattributes .gitignore; git commit -m "기여 기록 설정"; git push
```

### 3.3 문제가 생겼을 때

| 증상 | 원인 | 해결 |
|---|---|---|
| `.contrib/logs/`에 내 파일이 안 생긴다 | `--plugin-dir` 없이 세션을 열었거나, 팀 저장소 밖에서 실행 | 팀 저장소 안에서 `claude --plugin-dir <플러그인>`으로 새 세션 |
| 세션 시작 때 "team.json에 이메일을 등록하세요" | `git config user.email`이 team.json에 없음 | 3.2 ②의 경고 안내대로 이메일 추가 후 커밋 |
| 보고서에 내 커밋이 "미등록 작성자"로 나온다 | 그 커밋의 작성자 이메일(웹 커밋은 noreply 주소)이 team.json에 없음 | `git log --format="%h %ae %s"`로 이메일을 확인해 team.json에 추가·커밋 후 보고서 다시 생성 |
| Claude로 만든 커밋이 "직접 작업 (과정 기록 없음)"으로 나온다 | 그 세션에 `--plugin-dir`를 빠뜨렸거나, 로그 파일을 커밋하지 않음 | 로그 파일을 커밋했는지 확인. 이미 지나간 세션의 기록은 되살릴 수 없습니다 |
| 다른 팀원의 작업이 보고서에 없다 | 그 팀원이 push하지 않았거나 내가 pull하지 않음 | 팀원 push → `git pull` → 보고서 다시 생성 |
| 보고서가 오류 없이 이상하다 / 기록이 일부 빠진다 | hook 내부 오류 (hook은 사용자를 막지 않고 조용히 넘어감) | `.contrib/errors.log`를 확인 (커밋되지 않는 파일) |
| `Failed to authenticate` | CLI 로그인 만료 | `claude auth login` |

### 3.4 혼자 먼저 확인해 보기 (시나리오)

팀에 도입하기 전에, GitHub 계정이나 실제 팀원 없이 한 컴퓨터에서 **가상 팀원 3명**으로 전체 흐름을 볼 수 있습니다. 가상 팀원의 Claude Code 세션은 스크립트가 `claude -p`로 **실제로 실행**합니다.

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

**시간 흉내**: 60분 디버깅이나 40분 방치를 실제로 기다리지 않습니다. 스크립트가 "시뮬레이션 시계"를 들고 있다가 hook 기록(테스트 전용 환경변수 `CONTRIB_TRACKER_CLOCK_OFFSET_MS`)과 커밋 시각(`GIT_AUTHOR_DATE`)에 같은 시각을 넣습니다. 시각 말고는 Claude 세션·hook·git이 모두 실제로 동작합니다.

**비용과 시간**: Claude 세션 약 14회(가상 팀원 `sonnet`, 보고서 생성 `opus`)로 **사용량(요금)이 발생**하고, 보통 **20~40분** 걸립니다. 모델은 `MODEL=haiku REPORT_MODEL=sonnet`처럼 바꿀 수 있지만, 모델이 약하면 생성 분량이나 디버깅 흐름이 기준(500줄 이상, 20줄 이하)에 못 미칠 수 있습니다.

**실행**: 테스트 저장소를 만들 **빈 디렉터리**를 `SCN`으로 지정합니다. 이 프로젝트 폴더 밖으로 잡으세요. `01-setup.sh`는 `$SCN` 안의 `remote.git`, `pc-a`, `pc-c`를 지우고 새로 만듭니다.

Git Bash / macOS / Linux:

```bash
cd contrib-tracker               # clone한 이 저장소의 최상위 폴더
export SCN="$HOME/contrib-scenario"
bash scenario/run-all.sh
```

Windows PowerShell에서 Git Bash 호출:

```powershell
$env:SCN = "$HOME\contrib-scenario"; & "C:\Program Files\Git\bin\bash.exe" scenario/run-all.sh
```

Claude Code 안에서 (Claude에게 "README 3.4대로 시나리오 실행해"라고 맡기는 경우): 하위 세션을 방해하는 환경변수는 `scenario/lib.sh`가 지웁니다. 다만 20~40분이 걸려 일반 명령 제한 시간(기본 2분)을 넘기므로, **백그라운드로 실행하고 출력을 파일로 남기라고** 함께 요청하세요.

```bash
export SCN="$HOME/contrib-scenario" && bash scenario/run-all.sh > "$SCN.log" 2>&1
```

한 단계씩 보고 싶으면 `bash scenario/01-setup.sh`부터 `08-check.sh`까지 순서대로 실행합니다. 중간 단계만 다시 돌리면 커밋이 쌓이므로, 깨끗하게 보려면 `01-setup.sh`부터 다시 실행하세요.

**결과 확인**:

1. `08-check.sh`가 마지막에 `12/12 통과`를 출력하면 정상입니다.
2. 보고서 `$SCN/pc-a/reports/draft-YYYY-MM-DD.md`를 직접 읽어 보세요.
   - 4장: 문장마다 커밋 해시나 요청 인용이 붙었는지
   - 5장: A 디버깅 커밋의 "고노력 소변경", B 생성 커밋의 "저노력 대변경", C의 "직접 작업 (과정 기록 없음)"
   - 6장: A(설계 지시·디버깅 위주, 긴 요청)와 B(구현 요청 위주, 짧은 요청)의 차이가 인용과 함께 드러나는지
3. 원자료는 `$SCN/pc-a/.contrib/logs/a.jsonl`(hook 기록), `$SCN/transcript.md`(가상 팀원 요청과 Claude 응답 전체)에 있습니다.

**결과가 기대와 다를 때**: Claude의 응답은 실행할 때마다 달라서, 드물게 시나리오 조건 자체가 안 맞을 수 있습니다. 이때 FAIL은 플러그인 오류가 아니라 **조건 미달을 정확히 판정한 것**입니다.

| 증상 | 원인 | 해결 |
|---|---|---|
| 7번 FAIL, high-small 없음 | A의 수정이 20줄을 넘었거나 작업 시간이 60분 미만 | `03-a-debug.sh`의 `advance 22` 간격을 늘리거나 `01`부터 다시 |
| 7번 FAIL, quick-large 없음 | B 생성 결과가 500줄 미만 | `05-b-more.sh`의 "600명 분"을 더 크게 |
| B의 "고쳐줘" 커밋이 로그만 바뀜 | Claude가 고칠 곳이 없다고 판단 | 정상 동작입니다. collect.js가 "로그만 바꾼 커밋"으로 빼고 보고서 9장에 밝힙니다 |
| `/contrib-report`가 `C:/Program Files/Git/contrib-report`로 바뀜 | Git Bash 경로 변환 | 스크립트는 `MSYS_NO_PATHCONV=1`로 막아 둠. 직접 칠 때도 이 변수를 붙이세요 |
| Claude Code 안에서 `claude -p`를 실행하면 하위 세션 인증 실패 | 부모 세션 환경변수(`CLAUDECODE` 등) 간섭 | 시나리오 스크립트는 `lib.sh`가 자동으로 지웁니다. 직접 칠 때는 아래 블록처럼 `unset` 줄을 같은 블록 맨 앞에 넣으세요. 그래도 안 되면 일반 터미널에서 실행하세요 |

**team.json 없는 저장소에는 기록하지 않는지 직접 확인**: 시나리오의 자동 점검 2번은 단위 테스트로 대신합니다. 실제 세션으로 확인하려면 다음을 실행합니다. 일반 터미널에서도, Claude Code 안(Claude에게 실행을 맡기거나 `!`로 직접 입력)에서도 그대로 동작하도록 한 블록으로 묶었습니다.

```bash
(
  # Claude Code 안에서 실행할 때만: 부모 세션의 환경변수가 하위 claude 인증을 방해할 수 있어 지운다 (괄호 밖에는 영향 없음)
  [ -n "$CLAUDECODE" ] && unset $(env | grep -E '^(CLAUDE|ANTHROPIC|AI_AGENT)' | grep -v '^ANTHROPIC_API_KEY=' | cut -d= -f1)
  mkdir -p /tmp/noteam && cd /tmp/noteam && git init -q && echo hi > a.txt
  claude -p "a.txt 내용을 hello로 바꿔줘" --plugin-dir <플러그인> --permission-mode acceptEdits
  cat a.txt      # hello 로 바뀌었으면 세션이 실제로 동작한 것
  ls -a          # .contrib 가 생기지 않았으면 정상
)
```

스크립트 대신 사람처럼 대화하며 해 보고 싶다면 [CLAUDE.md](CLAUDE.md) 7장의 표대로 진행합니다. 이때는 시간 흉내가 없으므로 60분 디버깅은 실제로 60분이 걸립니다.

### 3.5 단위 테스트

```bash
cd contrib-tracker               # 이 저장소 안의 플러그인 폴더
node --test "test/*.test.js"
```

32개 테스트가 실제 hook 페이로드 9종의 기록 형식, 코드 생략과 마스킹, team.json이 없을 때 파일을 만들지 않는지, fixture git 저장소에서 collect.js 스냅샷이 일치하고 두 번 실행해도 바이트까지 같은지, HEAD가 머지 커밋인 경우를 확인합니다. collect.js 출력 형식을 일부러 바꿨다면 `UPDATE_SNAPSHOT=1 node --test test/collect.test.js`로 스냅샷을 갱신합니다.

---

## 4. 참고: 폴더 구성과 알려진 한계

```
contrib-tracker/                  # 이 저장소 (clone한 폴더)
├── contrib-tracker/              # 플러그인 본체 ← <플러그인>은 이 폴더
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
├── scenario/                     # 혼자 해 보는 실사용 시나리오 (3.4)
│   ├── run-all.sh, 01-setup.sh … 08-check.sh, lib.sh, check-checklist.js
│   ├── RESULT.md                 # 2026-12-12 실행 결과와 발견 사항
│   └── result/                   # 그때 생성된 보고서 초안·데이터·대화 기록
├── CLAUDE.md  MVP.md  PLAN.md    # MVP 명세, 하루 일정, 전체 설계
└── README.md
```

알려진 한계:

- **AI 편집 비율은 추정치입니다.** Claude가 쓴 뒤 사람이 고친 줄, Claude 밖에서 쓴 줄을 구분하지 못하므로 보고서에 항상 "(추정)"을 붙입니다.
- **직접 작업은 커밋으로만 확인됩니다.** Claude Code 밖에서 한 작업의 시간은 측정하지 않습니다 ("기록 없음"으로 표시).
- **기록을 위·변조할 수 있습니다.** 로그는 평범한 텍스트 파일이므로, MVP는 변조 탐지를 하지 않습니다. 보고서는 팀원 전원의 확인을 거쳐 제출하는 것을 전제로 합니다.
- `npm test | head`처럼 파이프로 실행한 명령은 실패해도 exit code가 0으로 기록됩니다. 테스트 실행 *횟수*는 영향이 없습니다.
- MultiEdit 도구는 현재 Claude Code 버전에 없어 실제 페이로드로 확인하지 못했습니다.
- MVP 범위 밖(2단계): `/contrib-init`, pre-commit 자동 stage, 교차 검증·실제 작업자 확인·로그 변조 탐지, 피드백·확정본·서명란. [PLAN.md](PLAN.md) 8장 참고.
