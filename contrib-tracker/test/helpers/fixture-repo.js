'use strict';
// collect.js 테스트용 git 저장소를 스크립트로 만든다. 날짜·작성자·내용을 고정해 해시까지 결정적.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const TEAM = {
  project: '테스트 프로젝트',
  members: [
    { id: 'a', name: '에이', emails: ['a@test.local'] },
    { id: 'b', name: '비', emails: ['b@test.local', 'B.dev@Test.local'] },
    { id: 'c', name: '씨', emails: ['c@test.local'] },
  ],
};

const T = (s) => new Date(`${s}+09:00`).toISOString(); // KST → UTC ISO

function lines(n, prefix = 'line') {
  return Array.from({ length: n }, (_, i) => `${prefix} ${i}`).join('\n') + '\n';
}

function rec(member, session, ts, type, extra = {}) {
  return { v: 1, ts: T(ts), member, email: member ? `${member}@test.local` : 'x@else.local', session, type, ...extra };
}

const LOGS = {
  a: [
    // 기능 구현 (A1)
    rec('a', 's1', '2026-12-01T10:00:00', 'session_start', { source: 'startup' }),
    rec('a', 's1', '2026-12-01T10:01:00', 'prompt', { text: '로그인 기능 구현해줘. 과제 요구사항 3번 때문에 실패 5회면 계정을 잠가야 해.\n[코드 12줄 생략]', len: 400, collapsed: 1 }),
    rec('a', 's1', '2026-12-01T10:03:00', 'edit', { tool: 'Write', path: 'src/auth.js', added: 40, removed: 0 }),
    rec('a', 's1', '2026-12-01T10:05:00', 'bash', { cmd: 'npm test', exitCode: 0 }),
    rec('a', 's1', '2026-12-01T10:06:00', 'session_end', { reason: 'other' }),
    // 디버깅 (A2): 65분, 테스트 3회, 2줄 변경
    rec('a', 's2', '2026-12-01T13:00:00', 'session_start', { source: 'startup' }),
    rec('a', 's2', '2026-12-01T13:00:30', 'prompt', { text: '로그인 테스트가 가끔 실패해. 원인 찾아줘', len: 22, collapsed: 0 }),
    rec('a', 's2', '2026-12-01T13:02:00', 'bash', { cmd: 'npm test', exitCode: 1 }),
    rec('a', 's2', '2026-12-01T13:20:00', 'prompt', { text: '잠금 시각 비교하는 부분에 로그를 더 찍어봐', len: 24, collapsed: 0 }),
    rec('a', 's2', '2026-12-01T13:22:00', 'bash', { cmd: 'npm test -- --grep lock', exitCode: 1 }),
    rec('a', 's2', '2026-12-01T13:45:00', 'prompt', { text: '타임존 차이 때문인 것 같아. UTC로 비교하도록 고쳐줘', len: 30, collapsed: 0 }),
    rec('a', 's2', '2026-12-01T13:50:00', 'edit', { tool: 'Edit', path: 'src/auth.js', added: 2, removed: 1 }),
    rec('a', 's2', '2026-12-01T14:05:00', 'bash', { cmd: 'npm test', exitCode: 0 }),
    rec('a', 's2', '2026-12-01T14:06:00', 'session_end', { reason: 'other' }),
  ],
  b: [
    rec('b', 's3', '2026-12-02T09:00:00', 'session_start', { source: 'startup' }),
    rec('b', 's3', '2026-12-02T09:01:00', 'prompt', { text: '대시보드 페이지 전부 만들어줘', len: 15, collapsed: 0 }),
    rec('b', 's3', '2026-12-02T09:04:00', 'edit', { tool: 'Write', path: 'src/dashboard.js', added: 800, removed: 0 }),
    rec('b', 's3', '2026-12-02T09:30:00', 'prompt', { text: '이거 고쳐줘', len: 6, collapsed: 0 }),
    rec('b', 's3', '2026-12-02T09:31:00', 'edit', { tool: 'Edit', path: 'src/dashboard.js', added: 1, removed: 1 }),
    // 40분 방치 후 커밋하지 않은 시도
    rec('b', 's3', '2026-12-02T10:11:00', 'prompt', { text: '차트 라이브러리 바꿔서 실험해봐', len: 16, collapsed: 0 }),
    rec('b', 's3', '2026-12-02T10:12:00', 'edit', { tool: 'Write', path: 'src/experiment.js', added: 10, removed: 0 }),
    rec('b', 's3', '2026-12-02T10:13:00', 'session_end', { reason: 'other' }),
  ],
  _unregistered: [
    rec(null, 's9', '2026-12-04T11:00:00', 'session_start', { source: 'startup' }),
    rec(null, 's9', '2026-12-04T11:01:00', 'prompt', { text: '안녕', len: 2, collapsed: 0 }),
  ],
};

function buildFixtureRepo() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ct-collect-')));
  const g = (args, env = {}) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, ...env },
  });
  const write = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  };
  const commit = (who, email, kst, msg) => {
    const date = `${kst}+09:00`;
    g(['add', '-A']);
    g(['commit', '-q', '-m', msg], {
      GIT_AUTHOR_NAME: who, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: who, GIT_COMMITTER_EMAIL: email, GIT_COMMITTER_DATE: date,
    });
  };
  g(['init', '-q', '-b', 'main']);
  g(['config', 'commit.gpgsign', 'false']);

  write('.contrib/team.json', JSON.stringify(TEAM, null, 2) + '\n');
  write('.contrib/config.json', fs.readFileSync(path.join(__dirname, '..', '..', 'templates', 'config.json'), 'utf8'));
  write('README.md', '# 테스트 프로젝트\n');
  commit('A', 'a@test.local', '2026-11-30T09:00:00', '프로젝트 초기 설정');

  write('src/auth.js', lines(40, 'auth'));
  write('package-lock.json', lines(500, 'lock'));
  commit('A', 'a@test.local', '2026-12-01T10:10:00', '로그인 기능 구현\n\n실패 5회 잠금 (요구사항 3번)');

  write('src/auth.js', lines(39, 'auth') + 'fixed 1\nfixed 2\n');
  commit('A', 'a@test.local', '2026-12-01T14:10:00', '잠금 시각 비교를 UTC로 수정');

  write('src/dashboard.js', lines(800, 'dash'));
  commit('B', 'b.dev@test.local', '2026-12-02T09:08:00', '대시보드 페이지 추가');

  write('src/dashboard.js', lines(799, 'dash') + 'patched\n');
  commit('B', 'b@test.local', '2026-12-02T10:20:00', '대시보드 버그 수정');

  write('docs/meeting-1203.md', lines(30, '회의'));
  write('docs/발표.pptx', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 1, 2, 3, 0, 0xff]));
  commit('C', 'c@test.local', '2026-12-03T16:00:00',
    '중간발표 회의록과 발표 자료 추가\n\n발표 구조를 팀과 합의한 내용을 정리함\n\nCo-authored-by: A <A@test.local>');

  write('README.md', '# 테스트 프로젝트\n\n외부인이 고친 줄\n');
  commit('X', 'x@else.local', '2026-12-04T11:30:00', 'README 수정');

  write('docs/final.pdf', Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 0xff]));
  commit('C', 'c@test.local', '2026-12-08T10:00:00', '최종 보고서 PDF 추가');

  for (const [id, recs] of Object.entries(LOGS)) {
    write(`.contrib/logs/${id}.jsonl`, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
  commit('A', 'a@test.local', '2026-12-09T09:00:00', '작업 로그 동기화');
  return dir;
}

module.exports = { buildFixtureRepo, TEAM };
