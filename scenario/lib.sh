# 실사용 시나리오(CLAUDE.md 7장) 보조 함수. Git Bash에서 `source scenario/lib.sh`.
# 테스트 저장소는 프로젝트 밖 SCN 디렉터리에 만든다.
#
# 시간 흉내: 60분 디버깅·30분 방치를 실제로 기다리지 않기 위해 "시뮬레이션 시계"를 쓴다.
#   - record.js 는 테스트 전용 환경변수 CONTRIB_TRACKER_CLOCK_OFFSET_MS 만큼 ts 를 민다.
#   - 커밋은 GIT_AUTHOR_DATE/GIT_COMMITTER_DATE 를 같은 시계로 찍는다.
#   - advance N 으로 시계를 N분 앞으로 돌린다. Claude 세션 자체·hook·git은 모두 실제로 실행된다.

: "${SCN:?SCN(시나리오 디렉터리)을 먼저 지정하세요. 예: export SCN=\$HOME/contrib-scenario}"
mkdir -p "$SCN"
SCENARIO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# 플러그인 경로: 기본은 이 저장소의 contrib-tracker/ (Windows Git Bash면 C:/... 형태로 변환)
if [ -z "$PLUGIN" ]; then
  PLUGIN="$(cd "$SCENARIO_DIR/../contrib-tracker" && (pwd -W 2>/dev/null || pwd))"
fi
MODEL="${MODEL:-sonnet}"
OFFSET_FILE="$SCN/offset_ms"
# Claude Code 안에서 이 스크립트를 실행하면 부모 세션의 환경변수가 하위 claude 를 방해한다 → 그때만 지운다.
# (ANTHROPIC_API_KEY 는 남긴다)
UNSET=""
if [ -n "$CLAUDECODE" ]; then
  UNSET=$(env | grep -E "^(CLAUDE|ANTHROPIC|AI_AGENT)" | grep -v "^ANTHROPIC_API_KEY=" | cut -d= -f1 | sed 's/^/-u /' | tr '\n' ' ')
fi

offset() { cat "$OFFSET_FILE"; }
advance() { echo $(( $(offset) + $1 * 60000 )) > "$OFFSET_FILE"; echo "[clock] +$1분 → $(simnow)"; }
# 시뮬레이션 현재 시각 (KST, git 날짜 형식)
simnow() { OFF="$(offset)" node -e "const t=Date.now()+Number(process.env.OFF)+9*3600e3;console.log(new Date(t).toISOString().slice(0,19)+'+09:00')"; }

as_member() { # dir email name
  git -C "$1" config user.email "$2"; git -C "$1" config user.name "$3"
  echo "[member] $1 → $2"
}

# ask dir "prompt" [resume_session_id] → stdout: session_id, 응답은 $SCN/transcript.md 에 누적
ask() {
  local dir=$1 prompt=$2 resume=$3 out="$SCN/last.json"
  (cd "$dir" && env $UNSET MSYS_NO_PATHCONV=1 CONTRIB_TRACKER_CLOCK_OFFSET_MS="$(offset)" \
    timeout 900 claude -p "$prompt" ${resume:+--resume "$resume"} --plugin-dir "$PLUGIN" --model "$MODEL" \
    --permission-mode acceptEdits --allowedTools "Bash(node:*)" "Bash(npm:*)" --disallowedTools "Bash(git:*)" \
    --output-format json) > "$out" 2>"$SCN/last.err"
  node -e "
const fs=require('fs');const j=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));
fs.appendFileSync(process.argv[2],'\n## '+process.argv[3]+' '+(process.argv[5]||'(new)')+'\n> '+process.argv[4].replace(/\n/g,'\n> ')+'\n\n'+j.result+'\n');
console.log(j.session_id);" "$out" "$SCN/transcript.md" "$(simnow)" "$prompt" "$resume"
}

commit_as() { # dir "message"   — 작업 결과 + 본인 로그를 같은 커밋에
  local d; d=$(simnow)
  (cd "$1" && git add -A && GIT_AUTHOR_DATE="$d" GIT_COMMITTER_DATE="$d" git commit -q -m "$2" && git log -1 --format='[commit] %h %ae %ad %s' --date=iso)
}
