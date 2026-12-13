#!/usr/bin/env bash
# 6단계: 팀원 C (Claude Code 없이 직접 작업, 다른 컴퓨터 pc-c)
#  - 회의록 .md, 발표 자료 .pptx 를 이유를 적은 메시지로 커밋, 하나에 Co-authored-by: A
#  - push 전에 git pull 로 A·B 작업과 합류 (merge)
set -e
source "$(dirname "$0")/lib.sh"
C="$SCN/pc-c"
as_member "$C" c@test.local "씨"
advance 300   # 같은 날 저녁
cd "$C"
mkdir -p docs
cat > docs/meeting-2026-12-11.md <<'EOF'
# 3차 회의록 (2026-12-11)

참석: 에이, 비, 씨

## 결정 사항
1. 자정을 넘기는 심야 스터디 지원: 에이가 수정한 분류 기준(시작 30분 전보다 이르면 다음 날 도착)을 그대로 쓴다.
2. 대시보드와 내보내기 페이지는 샘플 데이터로 시연하고, 실제 데이터 연동은 최종 발표 이후로 미룬다.
3. 슬랙 결석 알림은 토큰을 저장소에 넣지 않는다. `.env.example`만 유지.

## 발표 준비
- 중간 발표 자료는 씨가 만들고, 기능 시연 부분은 에이와 함께 구성한다.
- 발표 시간 10분: 문제 정의 2분, 기능 시연 5분, 한계와 계획 3분.

## 다음 할 일
- 에이: 경계값 테스트 보강
- 비: 대시보드 정렬 기능 정리
- 씨: 최종 보고서 초안
EOF
commit_as "$C" "3차 회의록 추가

자정 넘김 기준, 시연 범위, 토큰 관리 방식을 팀이 합의한 근거를 남기기 위해 정리함" 2>&1 | grep -v "LF will"

advance 90
# 발표 자료 (PowerPoint에서 만든 파일이라고 가정한 바이너리)
# 내용은 집계에 쓰이지 않으므로 zip 시그니처로 시작하는 작은 바이너리로 대신한다 (OS 무관)
node -e "require('fs').writeFileSync('docs/중간발표.pptx', Buffer.concat([Buffer.from([0x50,0x4b,0x03,0x04]), require('crypto').randomBytes(2048)]))"
commit_as "$C" "중간 발표 자료 추가

회의에서 정한 10분 구성(문제 정의/시연/한계)에 맞춰 작성. 기능 시연 슬라이드는 에이와 함께 구성함

Co-authored-by: 에이 <a@test.local>" 2>&1 | grep -v "LF will"

advance 10
GIT_AUTHOR_DATE="$(simnow)" GIT_COMMITTER_DATE="$(simnow)" git pull -q --no-rebase --no-edit origin main
git push -q origin main
git log --oneline --graph -6 | cat
echo "[c] done, pushed"
