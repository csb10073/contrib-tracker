#!/usr/bin/env bash
# 4단계: 팀원 B (Claude Code, 같은 컴퓨터 pc-a) — 짧은 요청, 요청 1개로 대량 생성, 커밋 안 한 시도, 30분 이상 방치
#        + 공통: 미등록 이메일 세션 1회. 끝나면 pc-a push.
set -e
source "$(dirname "$0")/lib.sh"
A="$SCN/pc-a"
advance 1000   # 다음 날 오전 (A 세션 종료 후 팀원 전환)
as_member "$A" b@test.local "비"

# --- 요청 1개로 대량 코드 생성
ask "$A" "출석 통계 대시보드 페이지를 public/dashboard.html 한 파일로 전부 만들어줘. 샘플 데이터는 코드로 생성하지 말고 학생 300명 분을 배열에 한 줄에 한 명씩 직접 적어줘." > "$SCN/sid_b1"
advance 3
commit_as "$A" "대시보드 페이지 추가" 2>&1 | grep -v "LF will"

# --- 짧은 요청으로 수정 → 40분 방치 → 커밋하지 않을 실험
advance 30
SID=$(ask "$A" "대시보드 출석률 소수점 너무 길게 나와. 고쳐줘")
echo "$SID" > "$SCN/sid_b2"
advance 40   # 자리 비움 (idleGapMinutes 30 초과)
ask "$A" "정렬 기능도 실험해봐. experiments/sort-demo.html 에 따로 만들어" "$SID" > /dev/null

# --- 공통: 미등록 이메일 세션 (경고 메시지 확인을 위해 hook 이벤트를 스트림으로 저장)
advance 15
as_member "$A" z@other.local "외부인"
(cd "$A" && env $UNSET MSYS_NO_PATHCONV=1 CONTRIB_TRACKER_CLOCK_OFFSET_MS="$(offset)" \
  timeout 600 claude -p "README 읽고 이 프로젝트를 한 줄로 요약해줘" --plugin-dir "$PLUGIN" --model "$MODEL" \
  --output-format stream-json --verbose --include-hook-events) > "$SCN/unregistered-stream.jsonl" 2>&1 || true
as_member "$A" b@test.local "비"

# B는 실험 파일을 커밋하지 않는다
advance 5
rm -rf "$A/experiments"
commit_as "$A" "대시보드 출석률 소수점 자리 수정" 2>&1 | grep -v "LF will"
(cd "$A" && git push -q origin main)
echo "[b] done, pushed"
