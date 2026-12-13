#!/usr/bin/env bash
# 8단계: CLAUDE.md 8장 체크리스트 자동 점검
source "$(dirname "$0")/lib.sh"
node "$SCENARIO_DIR/check-checklist.js" "$SCN" "$PLUGIN"
