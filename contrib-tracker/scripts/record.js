#!/usr/bin/env node
'use strict';
// hook 진입점. stdin JSON의 hook_event_name으로 분기해 .contrib/logs/<id>.jsonl 에 한 줄 append.
// 원칙: 절대 사용자를 막지 않는다 — 모든 예외를 잡고 항상 exit 0.
const fs = require('fs');
const path = require('path');
const { findRoot, loadTeam, resolveMember, gitEmail } = require('./lib/identity');
const { loadConfig } = require('./lib/config');
const { condense, hardCap } = require('./lib/condense');
const { redact } = require('./lib/redact');
const { appendRecord, logError } = require('./lib/log');

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);

function countLines(s) {
  if (typeof s !== 'string' || s === '') return 0;
  const n = s.split('\n').length;
  return s.endsWith('\n') ? n - 1 : n;
}

// structuredPatch: [{ lines: ['+..', '-..', ' ..'] }]
function countPatch(patch) {
  if (!Array.isArray(patch) || patch.length === 0) return null;
  let added = 0;
  let removed = 0;
  for (const h of patch) {
    for (const l of (h && h.lines) || []) {
      if (l.startsWith('+')) added++;
      else if (l.startsWith('-')) removed++;
    }
  }
  return { added, removed };
}

function editLineCounts(tool, input, response) {
  input = input || {};
  response = response || {};
  const fromPatch = countPatch(response.structuredPatch);
  if (tool === 'Write') {
    if (fromPatch) return fromPatch; // 덮어쓰기: 실제 diff
    if (response.type === 'create' || response.originalFile === null) {
      return { added: countLines(input.content), removed: 0 };
    }
    return { added: countLines(input.content), removed: null }; // 이전 내용 모름
  }
  if (fromPatch) return fromPatch;
  const edits = tool === 'MultiEdit' && Array.isArray(input.edits) ? input.edits : [input];
  let added = 0;
  let removed = 0;
  let known = false;
  for (const e of edits) {
    if (!e || (typeof e.old_string !== 'string' && typeof e.new_string !== 'string')) continue;
    known = true;
    added += countLines(e.new_string);
    removed += countLines(e.old_string);
  }
  return known ? { added, removed } : { added: null, removed: null };
}

function relPath(root, file) {
  if (!file) return null;
  const abs = path.resolve(root, file);
  return path.relative(root, abs).split(path.sep).join('/');
}

// 테스트 전용: 시나리오 검증에서 시간 경과를 흉내 내기 위한 시계 오프셋(ms).
function now() {
  const off = Number(process.env.CONTRIB_TRACKER_CLOCK_OFFSET_MS || 0) || 0;
  return new Date(Date.now() + off).toISOString();
}

function processPrompt(raw, cfg) {
  const len = typeof raw === 'string' ? raw.length : 0;
  if (cfg.prompt.mode === 'none') return { len, collapsed: 0 };
  const c = condense(raw || '', { collapsePasteLines: cfg.prompt.collapsePasteLines });
  const text = hardCap(redact(c.text), cfg.prompt.hardCapChars);
  return { text, len, collapsed: c.collapsed };
}

function exitCodeOf(payload) {
  if (payload.hook_event_name === 'PostToolUse') {
    const r = payload.tool_response || {};
    for (const k of ['exit_code', 'exitCode', 'returnCode', 'code']) {
      if (Number.isInteger(r[k])) return r[k];
    }
    return 0; // PostToolUse는 성공(exit 0)일 때만 온다 (실패는 PostToolUseFailure)
  }
  const m = /exit code\s*(-?\d+)/i.exec(String(payload.error || ''));
  return m ? Number(m[1]) : null;
}

// 페이로드 → 레코드의 이벤트별 필드. 기록 대상이 아니면 null.
function eventFields(payload, root, cfg) {
  const ev = payload.hook_event_name;
  if (ev === 'SessionStart') return { type: 'session_start', source: payload.source ?? null };
  if (ev === 'SessionEnd') return { type: 'session_end', reason: payload.reason ?? null };
  if (ev === 'UserPromptSubmit') return { type: 'prompt', ...processPrompt(payload.prompt, cfg) };
  if (ev === 'PostToolUse' || ev === 'PostToolUseFailure') {
    const tool = payload.tool_name;
    const input = payload.tool_input || {};
    if (ev === 'PostToolUse' && EDIT_TOOLS.has(tool)) {
      const { added, removed } = editLineCounts(tool, input, payload.tool_response);
      return { type: 'edit', tool, path: relPath(root, input.file_path), added, removed };
    }
    if (SHELL_TOOLS.has(tool)) {
      const rec = { type: 'bash', cmd: redact(String(input.command ?? '')) };
      if (tool !== 'Bash') rec.tool = tool;
      const code = exitCodeOf(payload);
      if (code !== null) rec.exitCode = code;
      return rec;
    }
  }
  return null;
}

function handle(payload, opts = {}) {
  const root = findRoot(payload.cwd || process.cwd());
  if (!root) return { written: false, root: null }; // opt-in: team.json 없는 저장소는 기록 안 함
  try {
    const cfg = loadConfig(root);
    const team = loadTeam(root);
    const email = (opts.gitEmail || gitEmail)(root);
    const member = resolveMember(team, email);
    const fields = eventFields(payload, root, cfg);
    let output = null;
    if (!member && payload.hook_event_name === 'SessionStart') {
      output = {
        systemMessage:
          `[contrib-tracker] git user.email(${email || '미설정'})이 .contrib/team.json에 없습니다. ` +
          '이 세션 기록은 .contrib/logs/_unregistered.jsonl 에 쌓이며 보고서에 팀원 기여로 잡히지 않습니다. team.json에 이메일을 등록하세요.',
      };
    }
    if (!fields) return { written: false, root, output };
    const record = { v: 1, ts: now(), member, email, session: payload.session_id ?? null, ...fields };
    const file = appendRecord(root, member, record);
    return { written: true, root, file, record, output };
  } catch (e) {
    logError(root, payload.hook_event_name, e);
    return { written: false, root, error: e };
  }
}

function main() {
  let payload = null;
  try {
    payload = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch (e) {
    try {
      const root = findRoot(process.cwd());
      if (root) logError(root, 'stdin', e);
    } catch {}
    return;
  }
  try {
    const res = handle(payload);
    if (res.output) process.stdout.write(JSON.stringify(res.output));
  } catch (e) {
    try {
      const root = findRoot(payload.cwd || process.cwd());
      if (root) logError(root, payload.hook_event_name, e);
    } catch {}
  }
}

if (require.main === module) {
  try { main(); } catch {}
  process.exitCode = 0;
}

module.exports = { handle, eventFields, editLineCounts, countLines, countPatch, relPath, processPrompt };
