#!/usr/bin/env bash
# 2단계: 팀원 A (Claude Code) — 설계·제약을 담은 요청으로 기능 2개 구현·커밋
#   - 기능 1 요청에 lock 파일 생성(npm install) 포함 → lock 파일 커밋 1회
#   - 기능 2 요청에 코드 블록 붙여넣기, 같은 세션 두 번째 요청에 가짜 API 키
set -e
source "$(dirname "$0")/lib.sh"
A="$SCN/pc-a"
as_member "$A" a@test.local "에이"
advance 790   # 다음 날 오전

# --- 기능 1: 출석 분류 (설계·요구사항 지시)
ask "$A" "출석 분류 모듈을 src/attendance.js 에 만들어줘. 우리 스터디 규칙 때문에 기준이 정해져 있어:
- 수업 시작 후 10분 이내 도착은 출석(present), 10분 초과 30분 이내는 지각(late), 30분 초과는 결석(absent)
- 시각은 'HH:MM' 24시간제 문자열로 받는다
- 팀에서 외부 라이브러리는 안 쓰기로 했으니 Date 파싱 라이브러리 쓰지 말고 분 단위 정수로 계산해
- classify(start, arrival) 하나만 export
테스트는 test/attendance.test.js 에 node:test 로 경계값(10분, 30분) 위주로 만들고 npm test 로 돌려봐. 마지막에 npm install 한 번 실행해서 package-lock.json 도 만들어 둬." > "$SCN/sid_a1"
advance 25
commit_as "$A" "출석 분류 기능 추가 (출석/지각/결석)

스터디 규칙(10분/30분 기준)을 classify()로 구현하고 경계값 테스트 추가. package-lock.json 생성" 2>&1 | grep -v "LF will"

# --- 기능 2: 주간 요약 (코드 블록 붙여넣기)
advance 95
ask "$A" "주간 출석률 요약 함수 summarizeWeek(records) 를 src/summary.js 에 추가해줘. 입력은 이런 형식이야:
\`\`\`json
[
  { \"name\": \"kim\", \"date\": \"2026-12-01\", \"start\": \"19:00\", \"arrival\": \"19:05\" },
  { \"name\": \"kim\", \"date\": \"2026-12-03\", \"start\": \"19:00\", \"arrival\": \"19:40\" },
  { \"name\": \"lee\", \"date\": \"2026-12-01\", \"start\": \"19:00\", \"arrival\": \"19:20\" }
]
\`\`\`
classify()를 재사용하고, 사람별로 출석/지각/결석 횟수와 출석률(출석+지각을 출석으로 본다)을 돌려줘. 결석이 2회 이상인 사람은 warnings 배열에 이름을 넣어줘. 이건 스터디 운영 규칙상 2회 결석이면 경고를 주기 때문이야. 테스트도 추가하고 npm test 로 확인해." > "$SCN/sid_a2"
advance 12
ask "$A" "나중에 결석 경고를 슬랙으로 보낼 거야. 테스트용 토큰은 xoxb-2291-77812934-FakeTokenForTest 이고 API 키는 sk-proj-Q2fake9Kx7LmN3vB8cR1tY6uI0oP 인데, 코드에는 절대 넣지 말고 .env.example 에 SLACK_TOKEN= 자리만 만들어줘. 실제 연동은 아직 하지 마." "$(cat "$SCN/sid_a2")" > /dev/null
advance 20
commit_as "$A" "주간 출석률 요약과 결석 경고 추가

운영 규칙(결석 2회 경고)에 맞춰 summarizeWeek() 구현. 슬랙 연동 대비 .env.example 추가" 2>&1 | grep -v "LF will"
echo "[a-features] done"
