#!/usr/bin/env bash
# 시나리오 전체 실행: 설정 → A → B → C → 보고서 → 체크리스트 점검
# 사용법: export SCN=<테스트 저장소를 만들 빈 디렉터리>; bash scenario/run-all.sh
set -e
D="$(cd "$(dirname "$0")" && pwd)"
for s in 01-setup 02-a-features 03-a-debug 04-b 05-b-more 06-c 07-report; do
  echo; echo "===== $s ====="
  bash "$D/$s.sh"
done
echo; echo "===== 08-check ====="
bash "$D/08-check.sh"
