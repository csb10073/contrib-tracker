#!/usr/bin/env node
'use strict';
// 보고서용 지표 계산 → stdout JSON.
// 결정적: 같은 커밋 상태(HEAD)와 같은 인자면 항상 같은 출력. 현재 시각·절대 경로를 쓰지 않는다.
// 입력은 모두 HEAD 기준: git log, HEAD의 .contrib/{team,config}.json, HEAD의 .contrib/logs/*.jsonl
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ID_RE } = require('./lib/identity');
const { DEFAULTS, merge } = require('./lib/config');
const { compile } = require('./lib/glob');
const { humanChars } = require('./lib/condense');

const DAY = 86400000;

// ---------------------------------------------------------------- git 읽기

function git(repo, args) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: repo, encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
}

function showHead(repo, rel) {
  try {
    return git(repo, ['show', `HEAD:${rel}`]);
  } catch {
    return null;
  }
}

function unquotePath(p) {
  if (!p.startsWith('"') || !p.endsWith('"')) return p;
  const body = p.slice(1, -1);
  const bytes = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== '\\') { bytes.push(...Buffer.from(c, 'utf8')); continue; }
    const n = body[++i];
    if (/[0-7]/.test(n)) { bytes.push(parseInt(body.substr(i, 3), 8)); i += 2; continue; }
    const map = { n: 10, t: 9, r: 13, '"': 34, '\\': 92, a: 7, b: 8, f: 12, v: 11 };
    bytes.push(map[n] ?? n.charCodeAt(0));
  }
  return Buffer.from(bytes).toString('utf8');
}

const CO_RE = /^co-authored-by:\s*(.*?)\s*<([^>]+)>\s*$/gim;

function readCommits(repo) {
  const fmt = '%x1e%H%x1f%h%x1f%ae%x1f%an%x1f%aI%x1f%B%x1f';
  const out = git(repo, ['log', '--no-merges', '--no-renames', '--numstat', '--summary', `--format=${fmt}`, 'HEAD']);
  const commits = [];
  for (const chunk of out.split('\x1e')) {
    if (!chunk.trim()) continue;
    const [hash, short, email, name, date, message, rest] = chunk.split('\x1f');
    const files = new Map(); // path → {added, removed, status}
    for (const line of (rest || '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const ns = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
      if (ns) {
        const p = unquotePath(ns[3]);
        files.set(p, {
          added: ns[1] === '-' ? null : Number(ns[1]),
          removed: ns[2] === '-' ? null : Number(ns[2]),
          status: 'modified',
        });
        continue;
      }
      const sm = /^\s*(create|delete) mode \d+ (.+)$/.exec(line);
      if (sm) {
        const f = files.get(unquotePath(sm[2]));
        if (f) f.status = sm[1] === 'create' ? 'added' : 'deleted';
      }
    }
    const msg = (message || '').replace(/\r\n/g, '\n').trim();
    const coAuthors = [];
    for (const m of msg.matchAll(CO_RE)) coAuthors.push({ name: m[1], email: m[2].trim() });
    const [subject, ...bodyLines] = msg.split('\n');
    const body = bodyLines.filter((l) => !/^co-authored-by:/i.test(l)).join('\n').trim();
    commits.push({ hash, short, email, name, date, ms: Date.parse(date), subject: subject || '', body, coAuthors, files });
  }
  // 오래된 것부터: author date 순 (같으면 git log 역순). 브랜치·머지가 있으면 git log 순서는 시각순이 아니다.
  return commits
    .map((c, i) => ({ c, i: -i }))
    .sort((x, y) => x.c.ms - y.c.ms || x.i - y.i)
    .map((x) => x.c);
}

// ---------------------------------------------------------------- 시간 유틸

function offsetMinutes(iso) {
  const m = /([+-])(\d\d):(\d\d)$/.exec(iso);
  if (!m) return 0; // Z
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

function offsetString(min) {
  const s = min < 0 ? '-' : '+';
  const a = Math.abs(min);
  return `${s}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

function localDate(ms, off) {
  return new Date(ms + off * 60000).toISOString().slice(0, 10);
}

function weekStart(ms, off) {
  const d = new Date(ms + off * 60000);
  const dow = (d.getUTCDay() + 6) % 7; // 월=0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow)).toISOString().slice(0, 10);
}

function round1(x) {
  return x === null ? null : Math.round(x * 10) / 10;
}

// 이벤트 목록(시각순)에서 간격 ≤ idle 인 것만 합산 → 분
function activeMinutes(events, idleMs) {
  let sum = 0;
  for (let i = 1; i < events.length; i++) {
    const gap = events[i].ms - events[i - 1].ms;
    if (gap > 0 && gap <= idleMs) sum += gap;
  }
  return sum / 60000;
}

// ---------------------------------------------------------------- 분류

function bashCategory(cmd) {
  const c = String(cmd || '');
  if (/\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bnode\s+--test\b|\b(?:pytest|jest|vitest|mocha|phpunit|rspec)\b|\bgo\s+test\b|\bcargo\s+test\b|\bpython\d?(?:\.exe)?\s+-m\s+(?:pytest|unittest)\b|\b(?:mvn|gradlew?)\s+(?:\S+\s+)*test\b|\bdotnet\s+test\b|\bctest\b/i.test(c)) return 'test';
  if (/\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?build\b|\btsc\b|\bmake\b|\bcmake\b|\bcargo\s+build\b|\bgo\s+build\b|\b(?:mvn|gradlew?)\b|\bwebpack\b|\bvite\s+build\b|\bjavac\b|\bgcc\b|\bg\+\+|\bclang\b|\bdotnet\s+build\b/i.test(c)) return 'build';
  if (/^\s*git\b/i.test(c)) return 'git';
  return 'other';
}

// ---------------------------------------------------------------- 메인 계산

function collect(repoArg, opts = {}) {
  const repo = git(repoArg, ['rev-parse', '--show-toplevel']).trim();
  const head = git(repo, ['rev-parse', 'HEAD']).trim();

  const teamText = showHead(repo, '.contrib/team.json');
  if (!teamText) throw new Error('HEAD에 .contrib/team.json 이 없습니다. team.json을 커밋하세요.');
  const team = JSON.parse(teamText);
  for (const m of team.members || []) {
    if (!ID_RE.test(m.id)) throw new Error(`team.json: 잘못된 id ${m.id}`);
  }
  const cfgText = showHead(repo, '.contrib/config.json');
  const cfg = merge(DEFAULTS, cfgText ? JSON.parse(cfgText) : null);
  const isExcluded = compile(cfg.exclude);
  const isArtifact = compile(cfg.artifacts);
  const idleMs = cfg.idleGapMinutes * 60000;

  const members = team.members.map((m) => ({ id: m.id, name: m.name || m.id }));
  const memberIds = new Set(members.map((m) => m.id));
  const byEmail = new Map();
  for (const m of team.members) for (const e of m.emails || []) byEmail.set(String(e).trim().toLowerCase(), m.id);
  const who = (email) => byEmail.get(String(email || '').trim().toLowerCase()) || null;

  // ---- 커밋
  const all = readCommits(repo);
  if (all.length === 0) throw new Error('커밋이 없습니다.');
  // HEAD가 머지 커밋일 수 있으므로 --no-merges 목록이 아니라 HEAD 자체에서 읽는다
  const [headShort, headDate] = git(repo, ['log', '-1', '--format=%h%x1f%aI', 'HEAD']).trim().split('\x1f');
  const tz = offsetMinutes(headDate); // 기간·날짜 계산 기준 시간대 = HEAD author date의 오프셋

  const commits = all.map((c, idx) => {
    const files = [];
    const artifactFiles = [];
    let added = 0;
    let removed = 0;
    for (const [p, f] of [...c.files.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
      if (isExcluded(p)) continue;
      if (isArtifact(p)) { artifactFiles.push({ path: p, status: f.status }); continue; }
      files.push(p);
      added += f.added || 0;
      removed += f.removed || 0;
    }
    const author = who(c.email);
    const coAuthors = [];
    const unregisteredCoAuthors = [];
    for (const ca of c.coAuthors) {
      const id = who(ca.email);
      if (id && id !== author && !coAuthors.includes(id)) coAuthors.push(id);
      else if (!id) unregisteredCoAuthors.push(ca.email);
    }
    return {
      idx, hash: c.hash, short: c.short, date: c.date, ms: c.ms, author, authorName: c.name, authorEmail: c.email,
      coAuthors, unregisteredCoAuthors, subject: c.subject, body: c.body,
      added, removed, files, artifactFiles,
      allFiles: [...files, ...artifactFiles.map((a) => a.path)],
      excludedOnly: files.length === 0 && artifactFiles.length === 0,
    };
  });

  // ---- 기간
  const sinceMs = opts.since ? Date.parse(`${opts.since}T00:00:00${offsetString(tz)}`) : -Infinity;
  const untilMs = opts.until ? Date.parse(`${opts.until}T00:00:00${offsetString(tz)}`) + DAY : Infinity;
  const inPeriod = (ms) => ms >= sinceMs && ms < untilMs;
  const periodCommits = commits.filter((c) => inPeriod(c.ms));

  // ---- hook 로그 (HEAD에 커밋된 것만)
  let logFiles = [];
  try {
    logFiles = git(repo, ['ls-tree', '-r', '--name-only', 'HEAD', '--', '.contrib/logs'])
      .split(/\r?\n/).filter((f) => f.endsWith('.jsonl')).sort();
  } catch {}
  const events = [];
  let invalidLogLines = 0;
  let unregisteredRecordCount = 0;
  for (const f of logFiles) {
    const text = showHead(repo, f) || '';
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      let r;
      try { r = JSON.parse(line); } catch { invalidLogLines++; return; }
      const ms = Date.parse(r && r.ts);
      if (!r || !Number.isFinite(ms)) { invalidLogLines++; return; }
      if (!r.member || !memberIds.has(r.member)) { unregisteredRecordCount++; return; }
      events.push({ ...r, ms, _file: f, _line: i });
    });
  }
  // merge=union 으로 줄 순서가 섞여도 같은 결과가 나오도록 정렬
  events.sort((a, b) => a.ms - b.ms || (a._file < b._file ? -1 : a._file > b._file ? 1 : 0) || a._line - b._line);
  events.forEach((e, i) => { e.id = i; });

  const sessions = new Map(); // `${member}\0${session}` → events (시각순)
  for (const e of events) {
    const k = `${e.member}\0${e.session}`;
    if (!sessions.has(k)) sessions.set(k, []);
    sessions.get(k).push(e);
  }
  const sessionOf = (e) => sessions.get(`${e.member}\0${e.session}`);

  // M, path → edits
  const editsBy = new Map();
  for (const e of events) {
    if (e.type !== 'edit' || !e.path) continue;
    const k = `${e.member}\0${e.path}`;
    if (!editsBy.has(k)) editsBy.set(k, []);
    editsBy.get(k).push(e);
  }

  // ---- 요청 ↔ 커밋 연결 (전체 이력에 대해 계산, 출력은 기간 내만)
  // 직전 커밋: M이 참여(author/공동)한 커밋 중 그 파일을 건드린 C 이전 커밋
  const touched = new Map(); // `${M}\0${path}` → [commit ms...] (오래된 순)
  const linkInfo = new Map(); // commit idx → {edits, prompts}
  for (const c of commits) {
    const parts = [c.author, ...c.coAuthors].filter((m) => m && memberIds.has(m));
    const linkedEdits = new Map();
    if (!c.excludedOnly) {
      const end = c.ms + 999; // author date는 초 단위
      for (const m of parts) {
        for (const p of c.allFiles) {
          const k = `${m}\0${p}`;
          const prevList = touched.get(k) || [];
          const start = prevList.length ? prevList[prevList.length - 1] + 999 : -Infinity;
          for (const e of editsBy.get(k) || []) if (e.ms > start && e.ms <= end) linkedEdits.set(e.id, e);
        }
      }
    }
    for (const m of parts) {
      for (const p of c.allFiles) {
        const k = `${m}\0${p}`;
        if (!touched.has(k)) touched.set(k, []);
        touched.get(k).push(c.ms);
      }
    }
    // 각 edit → 같은 세션에서 그 edit 직전 요청 + 직전 edit 이후의 요청들
    const prompts = new Map();
    for (const e of linkedEdits.values()) {
      const ses = sessionOf(e);
      const pos = ses.indexOf(e);
      let lastPrompt = null;
      for (let i = pos - 1; i >= 0; i--) {
        const x = ses[i];
        if (x.type === 'prompt') {
          if (!lastPrompt) lastPrompt = x;
          prompts.set(x.id, x);
        } else if (x.type === 'edit' && lastPrompt) {
          break; // 직전 edit 에 도달 (단, 직전 요청 하나는 항상 포함)
        }
      }
    }
    linkInfo.set(c.idx, {
      edits: [...linkedEdits.values()].sort((a, b) => a.id - b.id),
      prompts: [...prompts.values()].sort((a, b) => a.id - b.id),
    });
  }
  const linkedPromptIds = new Set();
  for (const li of linkInfo.values()) for (const p of li.prompts) linkedPromptIds.add(p.id);

  // ---- 노력 지표 (커밋별)
  function effortOf(c) {
    const li = linkInfo.get(c.idx);
    if (li.edits.length === 0) {
      return { direct: true, workMinutes: null, promptCount: null, editCount: null, testRuns: null, buildRuns: null, effortTag: null };
    }
    const bySession = new Map();
    for (const x of [...li.edits, ...li.prompts]) {
      const k = `${x.member}\0${x.session}`;
      if (!bySession.has(k)) bySession.set(k, []);
      bySession.get(k).push(x);
    }
    let minutes = 0;
    let testRuns = 0;
    let buildRuns = 0;
    for (const [k, items] of [...bySession.entries()].sort()) {
      const ses = sessions.get(k);
      const startMs = Math.min(...items.map((x) => x.ms));
      const lastEdit = Math.max(...items.filter((x) => x.type === 'edit').map((x) => x.ms));
      // 마지막 연결 edit 이 속한 턴의 끝(다음 요청 직전)까지, 커밋 시각을 넘지 않게
      const next = ses.find((x) => x.type === 'prompt' && x.ms > lastEdit);
      const endMs = Math.min(next ? next.ms - 1 : Infinity, c.ms + 999);
      const span = ses.filter((x) => x.ms >= startMs && x.ms <= Math.max(endMs, lastEdit));
      minutes += activeMinutes(span, idleMs);
      for (const x of span) {
        if (x.type !== 'bash') continue;
        const cat = bashCategory(x.cmd);
        if (cat === 'test') testRuns++;
        else if (cat === 'build') buildRuns++;
      }
    }
    const lines = c.added + c.removed;
    const ef = cfg.effort;
    let effortTag = null;
    if (minutes >= ef.highMinutes && lines <= ef.smallLines) effortTag = 'high-small';
    else if (lines >= ef.largeLines && minutes <= ef.quickMinutes) effortTag = 'quick-large';
    return {
      direct: false, workMinutes: round1(minutes), promptCount: li.prompts.length, editCount: li.edits.length,
      testRuns, buildRuns, effortTag,
    };
  }

  const outCommits = periodCommits.filter((c) => !c.excludedOnly).map((c) => {
    const li = linkInfo.get(c.idx);
    const effort = effortOf(c);
    const o = {
      hash: c.hash, short: c.short, date: c.date, author: c.author,
      authorName: c.author ? undefined : c.authorName,
      authorEmail: c.author ? undefined : c.authorEmail,
      coAuthors: c.coAuthors, subject: c.subject, body: c.body,
      added: c.added, removed: c.removed, files: c.files, artifacts: c.artifactFiles,
      direct: effort.direct,
      effort: effort.direct ? null : {
        workMinutes: effort.workMinutes, promptCount: effort.promptCount, editCount: effort.editCount,
        testRuns: effort.testRuns, buildRuns: effort.buildRuns, effortTag: effort.effortTag,
      },
      linkedPrompts: li.prompts.map((p) => ({
        member: p.member, ts: p.ts, session: p.session, text: p.text ?? null, len: p.len ?? null, collapsed: p.collapsed ?? 0,
      })),
    };
    if (c.unregisteredCoAuthors.length) o.unregisteredCoAuthors = c.unregisteredCoAuthors;
    return o;
  });

  // ---- 팀원별 지표
  const periodEvents = events.filter((e) => inPeriod(e.ms));
  const outMembers = members.map(({ id, name }) => {
    const authored = periodCommits.filter((c) => !c.excludedOnly && c.author === id);
    const coAuth = periodCommits.filter((c) => !c.excludedOnly && c.coAuthors.includes(id));
    const fileSet = new Set();
    const days = new Set();
    const dirs = new Map();
    let added = 0;
    let removed = 0;
    let artifactChanges = 0;
    for (const c of authored) {
      added += c.added;
      removed += c.removed;
      days.add(localDate(c.ms, tz));
      for (const p of c.allFiles) fileSet.add(p);
      artifactChanges += c.artifactFiles.length;
      for (const p of c.files) {
        const f = all[c.idx].files.get(p);
        const d = p.includes('/') ? p.split('/')[0] : '.';
        const cur = dirs.get(d) || { dir: d, lines: 0, files: new Set() };
        cur.lines += (f.added || 0) + (f.removed || 0);
        cur.files.add(p);
        dirs.set(d, cur);
      }
    }
    const topDirs = [...dirs.values()]
      .map((d) => ({ dir: d.dir, lines: d.lines, files: d.files.size }))
      .sort((a, b) => b.lines - a.lines || b.files - a.files || (a.dir < b.dir ? -1 : 1))
      .slice(0, 3);

    // hook 지표
    const mine = periodEvents.filter((e) => e.member === id);
    let hook = null;
    if (mine.length) {
      const ses = new Map();
      for (const e of mine) {
        if (!ses.has(e.session)) ses.set(e.session, []);
        ses.get(e.session).push(e);
      }
      let minutes = 0;
      for (const list of ses.values()) minutes += activeMinutes(list, idleMs);
      const bash = { total: 0, test: 0, build: 0, git: 0, other: 0 };
      for (const e of mine) if (e.type === 'bash') { bash.total++; bash[bashCategory(e.cmd)]++; }
      const edited = new Set(mine.filter((e) => e.type === 'edit' && e.path && !isExcluded(e.path)).map((e) => e.path));
      hook = {
        sessions: ses.size,
        workMinutes: round1(minutes),
        prompts: mine.filter((e) => e.type === 'prompt').length,
        editedFiles: edited.size,
        bash,
      };
    }

    // AI 활용 지표
    let ai = null;
    if (hook) {
      const prompts = mine.filter((e) => e.type === 'prompt');
      const hc = prompts.map((p) => humanChars(p.text)).filter((x) => x !== null);
      const linkedEdits = new Map();
      for (const c of authored) {
        for (const e of linkInfo.get(c.idx).edits) {
          if (e.member === id && c.files.includes(e.path)) linkedEdits.set(e.id, e);
        }
      }
      const aiAdded = [...linkedEdits.values()].reduce((s, e) => s + (e.added || 0), 0);
      ai = {
        prompts: prompts.length,
        avgHumanChars: hc.length ? round1(hc.reduce((a, b) => a + b, 0) / hc.length) : null,
        aiEditedLines: aiAdded,
        committedAddedLines: added,
        aiEditRatio: added > 0 ? Math.min(1, Math.round((aiAdded / added) * 100) / 100) : null,
      };
    }

    const commitRefs = periodCommits
      .filter((c) => !c.excludedOnly && (c.author === id || c.coAuthors.includes(id)))
      .map((c) => ({ short: c.short, coAuthored: c.author !== id }));

    return {
      id, name,
      git: {
        commits: authored.length, coAuthoredCommits: coAuth.length, added, removed,
        filesChanged: fileSet.size, activeDays: days.size, topDirs, artifactChanges,
      },
      hook, ai,
      commits: commitRefs,
      directCommits: outCommits.filter((c) => c.author === id && c.direct).map((c) => c.short),
      unlinkedPromptCount: hook ? mine.filter((e) => e.type === 'prompt' && !linkedPromptIds.has(e.id)).length : 0,
    };
  });

  // ---- 산출물
  const artifacts = [];
  for (const c of periodCommits) {
    for (const a of c.artifactFiles) {
      artifacts.push({
        path: a.path, status: a.status, author: c.author, authorName: c.author ? undefined : c.authorName,
        coAuthors: c.coAuthors, commit: c.short, date: localDate(c.ms, tz),
      });
    }
  }

  // ---- 타임라인 (주 단위, 월요일 시작)
  const weeks = new Map();
  for (const c of outCommits) {
    const ms = Date.parse(c.date);
    const w = weekStart(ms, tz);
    if (!weeks.has(w)) weeks.set(w, { weekStart: w, commits: [], byMember: {} });
    const wk = weeks.get(w);
    wk.commits.push(c.short);
    const key = c.author || '(미등록)';
    wk.byMember[key] = (wk.byMember[key] || 0) + 1;
  }
  const timeline = [...weeks.values()].sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));

  // ---- 메타
  const lastHookTs = {};
  for (const { id } of members) {
    const mine = events.filter((e) => e.member === id);
    lastHookTs[id] = mine.length ? mine[mine.length - 1].ts : null;
  }
  const unreg = new Map();
  for (const c of periodCommits) {
    if (c.author) continue;
    const k = c.authorEmail.toLowerCase();
    const cur = unreg.get(k) || { email: c.authorEmail, name: c.authorName, commits: 0 };
    cur.commits++;
    unreg.set(k, cur);
  }
  const firstMs = periodCommits.length ? periodCommits[0].ms : null;
  const lastMs = periodCommits.length ? periodCommits[periodCommits.length - 1].ms : null;

  return {
    meta: {
      schema: 1,
      project: team.project || null,
      headCommit: head,
      headShort,
      period: {
        since: opts.since || (firstMs !== null ? localDate(firstMs, tz) : null),
        until: opts.until || (lastMs !== null ? localDate(lastMs, tz) : null),
        timezone: offsetString(tz),
        sinceGiven: Boolean(opts.since), untilGiven: Boolean(opts.until),
      },
      lastHookTs,
      unregisteredAuthors: [...unreg.values()].sort((a, b) => (a.email < b.email ? -1 : 1)),
      unregisteredRecordCount,
      invalidLogLines,
      excludedOnlyCommits: periodCommits.filter((c) => c.excludedOnly).map((c) => c.short),
      unlinkedPromptCount: periodEvents.filter((e) => e.type === 'prompt' && !linkedPromptIds.has(e.id)).length,
      config: { idleGapMinutes: cfg.idleGapMinutes, effort: cfg.effort, exclude: cfg.exclude, artifacts: cfg.artifacts, promptMode: cfg.prompt.mode },
    },
    members: outMembers,
    commits: outCommits,
    artifacts,
    timeline,
  };
}

// ---------------------------------------------------------------- CLI

function parseArgs(argv) {
  const o = { repo: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} 값이 없습니다`);
      return v;
    };
    if (a === '--repo') o.repo = val();
    else if (a === '--since') o.since = val();
    else if (a === '--until') o.until = val();
    else if (a.startsWith('--since=')) o.since = a.slice(8);
    else if (a.startsWith('--until=')) o.until = a.slice(8);
    else if (a.startsWith('--repo=')) o.repo = a.slice(7);
    else if (a === '-h' || a === '--help') o.help = true;
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  for (const k of ['since', 'until']) {
    if (o[k] !== undefined && !/^\d{4}-\d\d-\d\d$/.test(o[k])) throw new Error(`--${k}는 YYYY-MM-DD 형식이어야 합니다`);
  }
  return o;
}

if (require.main === module) {
  try {
    const o = parseArgs(process.argv.slice(2));
    if (o.help) {
      process.stdout.write('사용법: node collect.js --repo <path> [--since YYYY-MM-DD] [--until YYYY-MM-DD]\n');
    } else {
      if (!fs.existsSync(o.repo)) throw new Error(`저장소가 없습니다: ${o.repo}`);
      const res = collect(path.resolve(o.repo), o);
      process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    }
  } catch (e) {
    process.stderr.write(`collect.js: ${e.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { collect, bashCategory, activeMinutes, readCommits, unquotePath, parseArgs };
