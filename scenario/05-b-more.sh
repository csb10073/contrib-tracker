#!/usr/bin/env bash
# 5단계: 팀원 B 추가 작업. 4단계 결과를 보고 이어서 한다 (이력은 되돌리지 않음).
#  - 4단계 대량 생성은 478줄로 저노력 대변경 기준(500줄)에 못 미쳤다 → 600명 분으로 한 번 더 요청 1개 대량 생성
#  - 4단계 "소수점 고쳐줘"는 고칠 곳이 없어 편집 없이 끝났다 → 짧은 요청으로 실제 수정 1건
set -e
source "$(dirname "$0")/lib.sh"
A="$SCN/pc-a"
advance 60
as_member "$A" b@test.local "비"

ask "$A" "출석 기록 내보내기 페이지를 public/export.html 한 파일로 전부 만들어줘. 샘플 데이터는 코드로 생성하지 말고 학생 600명 분을 배열에 한 줄에 한 명씩 직접 적어줘." > "$SCN/sid_b3"
advance 2
commit_as "$A" "출석 기록 내보내기 페이지 추가" 2>&1 | grep -v "LF will"

advance 20
ask "$A" "대시보드 제목 '스터디 출석 현황'으로 바꿔줘" > "$SCN/sid_b4"
advance 3
commit_as "$A" "대시보드 제목 변경" 2>&1 | grep -v "LF will"
(cd "$A" && git push -q origin main)
echo "[b-more] done, pushed"
