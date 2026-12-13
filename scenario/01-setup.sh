#!/usr/bin/env bash
# 1단계: GitHub 역할의 bare 저장소 + C가 초기 설정 커밋(Claude Code 없이) + A·B가 쓰는 pc-a clone
set -e
source "$(dirname "$0")/lib.sh"
rm -rf "$SCN"/remote.git "$SCN"/pc-a "$SCN"/pc-c "$SCN"/transcript.md
echo $(( -4 * 1440 * 60000 )) > "$OFFSET_FILE"   # 시뮬레이션 시계: 4일 전에서 시작
echo "[clock] start $(simnow)"

cd "$SCN" && git init -q --bare -b main remote.git && git clone -q remote.git pc-c 2>/dev/null
as_member "$SCN/pc-c" c@test.local "씨"
cd "$SCN/pc-c"
mkdir -p .contrib docs
cp "$PLUGIN/templates/config.json" .contrib/config.json
cp "$PLUGIN/templates/gitattributes" .gitattributes
printf '.contrib/errors.log\nnode_modules/\n' > .gitignore
cat > .contrib/team.json <<'EOF'
{
  "project": "스터디 출석 관리 도구",
  "members": [
    { "id": "a", "name": "에이", "emails": ["a@test.local"] },
    { "id": "b", "name": "비", "emails": ["b@test.local"] },
    { "id": "c", "name": "씨", "emails": ["c@test.local"] }
  ]
}
EOF
cat > README.md <<'EOF'
# 스터디 출석 관리 도구

스터디 모임의 출석·지각·결석을 기록하고 주간 출석률을 요약하는 Node.js 도구입니다.
생성형AI 고급 팀 프로젝트 (3인).

- 실행: Node.js 18 이상, 외부 라이브러리 없음
- 테스트: `npm test`
EOF
cat > package.json <<'EOF'
{
  "name": "study-attendance",
  "version": "0.1.0",
  "private": true,
  "scripts": { "test": "node --test" }
}
EOF
commit_as "$SCN/pc-c" "프로젝트 초기 설정: README, package.json, 기여 기록 설정(.contrib)

팀 회의에서 Node.js 표준 라이브러리만 쓰기로 정해서 의존성 없이 시작함" 2>&1 | grep -v "LF will"
git push -q origin main
cd "$SCN" && git clone -q remote.git pc-a
echo "[setup] done"
