'use strict';
// 저장소 루트 찾기, git email → 팀원 ID 해석.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ID_RE = /^[a-z0-9_-]+$/;

// cwd에서 위로 올라가며 .contrib/team.json 이 있는 디렉터리를 찾는다. 없으면 null.
function findRoot(start) {
  let dir = path.resolve(start || process.cwd());
  for (;;) {
    if (fs.existsSync(path.join(dir, '.contrib', 'team.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function loadTeam(root) {
  const team = JSON.parse(fs.readFileSync(path.join(root, '.contrib', 'team.json'), 'utf8'));
  if (!team || !Array.isArray(team.members)) throw new Error('team.json: members 배열이 없습니다');
  for (const m of team.members) {
    if (!m || typeof m.id !== 'string' || !ID_RE.test(m.id)) {
      throw new Error(`team.json: 잘못된 id ${JSON.stringify(m && m.id)} (^[a-z0-9_-]+$)`);
    }
  }
  return team;
}

// 소문자 이메일 → 팀원 ID 표
function emailMap(team) {
  const map = new Map();
  for (const m of team.members) {
    for (const e of m.emails || []) map.set(String(e).trim().toLowerCase(), m.id);
  }
  return map;
}

function resolveMember(team, email) {
  if (!email) return null;
  return emailMap(team).get(String(email).trim().toLowerCase()) || null;
}

// git config 파일에서 [user] email 을 읽는다. 해석이 애매하면(include 등) undefined → git 실행으로 대체.
function readEmailFromConfig(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return null; // 파일 없음
  }
  let section = '';
  let email = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#' || line[0] === ';') continue;
    const sec = /^\[\s*([^\]\s"]+)(?:\s+"[^"]*")?\s*\]\s*(.*)$/.exec(line);
    if (sec) {
      section = sec[1].toLowerCase();
      if (section === 'include' || section === 'includeif') return undefined;
      if (!sec[2]) continue;
    }
    if (/^\[/.test(line) && !sec) return undefined; // 이해 못 하는 형식
    if (section !== 'user') continue;
    const kv = /^email\s*=\s*(.*)$/i.exec(sec ? sec[2] : line);
    if (kv) {
      let v = kv[1].replace(/\s[#;].*$/, '').trim();
      if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
      email = v || null;
    }
  }
  return email;
}

function findGitDir(dir) {
  let d = path.resolve(dir);
  for (;;) {
    const g = path.join(d, '.git');
    try {
      const st = fs.statSync(g);
      if (st.isDirectory()) return g;
      const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(g, 'utf8'));
      if (m) return path.resolve(d, m[1].trim());
    } catch {}
    const parent = path.dirname(d);
    if (parent === d) return null;
    d = parent;
  }
}

// 우선순위: 저장소 .git/config > ~/.gitconfig > XDG. 못 찾거나 애매하면 undefined.
function gitEmailFromFiles(dir) {
  const env = process.env;
  if (env.GIT_DIR || env.GIT_CONFIG || env.GIT_CONFIG_GLOBAL || env.GIT_CONFIG_COUNT) return undefined;
  const gitDir = findGitDir(dir);
  if (!gitDir) return undefined;
  const home = env.HOME || env.USERPROFILE || require('os').homedir();
  const xdg = env.XDG_CONFIG_HOME ? path.join(env.XDG_CONFIG_HOME, 'git', 'config') : path.join(home, '.config', 'git', 'config');
  const files = [path.join(gitDir, 'config'), path.join(home, '.gitconfig'), xdg];
  // worktree면 공통 저장소 config도 본다
  try {
    const common = fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim();
    files.splice(1, 0, path.join(path.resolve(gitDir, common), 'config'));
  } catch {}
  for (const f of files) {
    const e = readEmailFromConfig(f);
    if (e === undefined) return undefined;
    if (e) return e;
  }
  return undefined; // system config 등 → git에 맡김
}

function gitEmail(dir) {
  const fast = gitEmailFromFiles(dir);
  if (fast) return fast;
  try {
    const out = execFileSync('git', ['config', 'user.email'], {
      cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
    });
    return out.trim() || null;
  } catch {
    return null; // user.email 미설정이면 git이 exit 1
  }
}

module.exports = { ID_RE, findRoot, loadTeam, emailMap, resolveMember, gitEmail, gitEmailFromFiles, readEmailFromConfig };
