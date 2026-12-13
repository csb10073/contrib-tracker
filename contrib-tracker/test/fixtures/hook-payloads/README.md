# 실제 hook 페이로드 (단계 0, Claude Code 2.1.325, Windows)

`claude -p --plugin-dir ./contrib-tracker`로 실제 세션을 돌려 stdin을 그대로 저장했다.

| 파일 | 이벤트 | 확인한 것 |
|---|---|---|
| session-start.json | SessionStart | `source: "startup"` |
| user-prompt-submit.json | UserPromptSubmit | `prompt`에 원문 |
| session-end.json | SessionEnd | `reason: "other"` (`-p` 종료 시) |
| post-tool-use-edit.json | PostToolUse Edit | `tool_response.structuredPatch[].lines`(`+`/`-` 접두) 있음 |
| post-tool-use-write-create.json | PostToolUse Write (새 파일) | `tool_response.type: "create"`, `structuredPatch: []` → 내용 줄 수로 계산 |
| post-tool-use-write-update.json | PostToolUse Write (덮어쓰기) | `type: "update"`, `structuredPatch` 있음 → 정확한 added/removed |
| post-tool-use-bash.json | PostToolUse Bash (성공) | exit code 필드 없음. 성공일 때만 PostToolUse가 온다 |
| post-tool-use-failure-bash.json | PostToolUseFailure Bash | 실패(exit≠0)는 PostToolUse가 아니라 이 이벤트. `error: "Exit code 3"` |
| post-tool-use-powershell.json | PostToolUse PowerShell | Windows에서 Bash 대신 쓰이는 명령 도구. 형태는 Bash와 같음 |

- **MultiEdit**: 이 버전에는 MultiEdit 도구가 없어 페이로드를 수집하지 못했다. `record.js`는 `tool_input.edits[]` 형태가 오면 처리하도록 방어적으로 구현했다.
- 실패한 Edit(문자열 없음)은 파일을 바꾸지 않으므로 기록하지 않는다.
