#!/usr/bin/env bash
# 7단계: 팀원 A가 pc-a에서 최신 상태를 pull 한 뒤 /contrib-report 로 보고서 초안 생성
set -e
source "$(dirname "$0")/lib.sh"
A="$SCN/pc-a"
REPORT_MODEL="${REPORT_MODEL:-opus}"
as_member "$A" a@test.local "에이"
(cd "$A" && git pull -q --no-rebase --no-edit origin main)

(cd "$A" && env $UNSET MSYS_NO_PATHCONV=1 timeout 1500 claude -p "/contrib-report" --plugin-dir "$PLUGIN" --model "$REPORT_MODEL" \
  --permission-mode acceptEdits \
  --allowedTools "Bash(node:*)" "Bash(git:*)" "Bash(mkdir:*)" "Read" "Write" "Glob" "Skill(contrib-tracker:contrib-report)") \
  | tee "$SCN/report-run.txt"

DRAFT=$(ls -t "$A"/reports/draft-*.md | head -1)
echo
echo "[report] $DRAFT"
node "$PLUGIN/scripts/check-report.js" "$DRAFT" "${DRAFT%.md}.data.json"
