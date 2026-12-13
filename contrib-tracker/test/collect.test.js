'use strict';
// 스크립트로 만든 fixture 저장소에서 collect.js의 5.5 항목 1~8을 확인한다.
// 스냅샷 갱신: UPDATE_SNAPSHOT=1 node --test test/collect.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildFixtureRepo } = require('./helpers/fixture-repo');
const { bashCategory, activeMinutes, unquotePath, parseArgs } = require('../scripts/collect');

const COLLECT = path.join(__dirname, '..', 'scripts', 'collect.js');
const SNAP = path.join(__dirname, 'fixtures', 'collect-expected.json');

const repo = buildFixtureRepo();
const run = (...args) => execFileSync(process.execPath, [COLLECT, '--repo', repo, ...args], { encoding: 'utf8' });
const out = run();
const j = JSON.parse(out);
const commit = (subject) => j.commits.find((c) => c.subject === subject);
const member = (id) => j.members.find((m) => m.id === id);

test('스냅샷과 일치', () => {
  if (process.env.UPDATE_SNAPSHOT) fs.writeFileSync(SNAP, out);
  assert.deepStrictEqual(j, JSON.parse(fs.readFileSync(SNAP, 'utf8')));
});

test('두 번 실행한 결과가 바이트 단위로 같다', () => {
  assert.strictEqual(run(), out);
});

test('1. git 지표: lock 파일 제외, 이메일 별칭 매칭', () => {
  assert.strictEqual(commit('로그인 기능 구현').added, 40); // package-lock.json 500줄 제외
  assert.deepStrictEqual(member('b').git.commits, 2); // b.dev@test.local 도 b
  assert.strictEqual(member('b').git.added, 801);
  assert.strictEqual(member('a').git.activeDays, 2);
});

test('2. Co-authored-by → 공동 작성자 기여 목록', () => {
  const c = commit('중간발표 회의록과 발표 자료 추가');
  assert.deepStrictEqual(c.coAuthors, ['a']);
  assert.ok(member('a').commits.some((x) => x.short === c.short && x.coAuthored));
  assert.strictEqual(member('a').git.coAuthoredCommits, 1);
});

test('3. 산출물: pptx·pdf', () => {
  assert.deepStrictEqual(j.artifacts.map((a) => [a.path, a.author, a.status]), [
    ['docs/발표.pptx', 'c', 'added'], ['docs/final.pdf', 'c', 'added'],
  ]);
  assert.strictEqual(member('c').git.artifactChanges, 2);
});

test('4. hook 지표: 작업 시간은 30분 초과 간격 제외', () => {
  assert.deepStrictEqual(member('a').hook, { sessions: 2, workMinutes: 72, prompts: 4, editedFiles: 1, bash: { total: 4, test: 4, build: 0, git: 0, other: 0 } });
  assert.strictEqual(member('b').hook.workMinutes, 33); // 09:31→10:11 (40분) 제외
  assert.strictEqual(member('c').hook, null);
});

test('5. 요청 ↔ 커밋 연결', () => {
  assert.deepStrictEqual(commit('로그인 기능 구현').linkedPrompts.map((p) => p.text.slice(0, 9)), ['로그인 기능 구현']);
  assert.strictEqual(commit('잠금 시각 비교를 UTC로 수정').linkedPrompts.length, 3);
  assert.deepStrictEqual(commit('대시보드 버그 수정').linkedPrompts.map((p) => p.text), ['이거 고쳐줘']);
  assert.strictEqual(member('b').unlinkedPromptCount, 1); // 커밋하지 않은 실험
  assert.strictEqual(j.meta.unlinkedPromptCount, 1);
});

test('6. 노력 지표: 고노력 소변경 / 저노력 대변경 / 직접 작업', () => {
  const dbg = commit('잠금 시각 비교를 UTC로 수정');
  assert.strictEqual(dbg.effort.effortTag, 'high-small');
  assert.strictEqual(dbg.effort.testRuns, 3);
  assert.ok(dbg.effort.workMinutes >= 60);
  assert.strictEqual(commit('대시보드 페이지 추가').effort.effortTag, 'quick-large');
  const direct = commit('중간발표 회의록과 발표 자료 추가');
  assert.strictEqual(direct.direct, true);
  assert.strictEqual(direct.effort, null); // 0이 아니라 null
});

test('7. AI 활용 지표', () => {
  assert.strictEqual(member('a').ai.prompts, 4);
  assert.strictEqual(member('b').ai.avgHumanChars, 13);
  assert.ok(member('a').ai.aiEditRatio <= 1);
  assert.strictEqual(member('c').ai, null);
});

test('8. 메타', () => {
  assert.match(j.meta.headCommit, /^[0-9a-f]{40}$/);
  assert.deepStrictEqual(j.meta.unregisteredAuthors, [{ email: 'x@else.local', name: 'X', commits: 1 }]);
  assert.strictEqual(j.meta.unregisteredRecordCount, 2);
  assert.strictEqual(j.meta.lastHookTs.c, null);
  assert.deepStrictEqual(j.meta.excludedOnlyCommits.length, 1); // 로그만 바꾼 커밋
  assert.strictEqual(j.meta.period.timezone, '+09:00');
});

test('--since/--until 은 HEAD 시간대 기준 날짜로 자른다', () => {
  const k = JSON.parse(run('--since', '2026-12-02', '--until', '2026-12-03'));
  assert.deepStrictEqual(k.commits.map((c) => c.subject), ['대시보드 페이지 추가', '대시보드 버그 수정', '중간발표 회의록과 발표 자료 추가']);
  assert.strictEqual(k.members.find((m) => m.id === 'a').hook, null);
  assert.strictEqual(k.members.find((m) => m.id === 'a').git.coAuthoredCommits, 1);
});

test('HEAD가 머지 커밋이어도 기준 커밋은 HEAD, 커밋은 시각순 (실사용 테스트에서 발견)', () => {
  const os = require('os');
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ct-merge-')));
  const g = (args, date, who = 'a') => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
    cwd: d, encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: who, GIT_AUTHOR_EMAIL: `${who}@test.local`, GIT_COMMITTER_NAME: who,
      GIT_COMMITTER_EMAIL: `${who}@test.local`, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  });
  const w = (f, s) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); };
  g(['init', '-q', '-b', 'main']);
  w('.contrib/team.json', JSON.stringify({ members: [{ id: 'a', emails: ['a@test.local'] }, { id: 'c', emails: ['c@test.local'] }] }));
  w('x.txt', '1\n'); g(['add', '-A']); g(['commit', '-q', '-m', 'init'], '2026-12-01T10:00:00+09:00');
  g(['checkout', '-q', '-b', 'side']);
  w('side.txt', 's\n'); g(['add', '-A']); g(['commit', '-q', '-m', 'side (나중 시각)'], '2026-12-03T10:00:00+09:00', 'c');
  g(['checkout', '-q', 'main']);
  w('main.txt', 'm\n'); g(['add', '-A']); g(['commit', '-q', '-m', 'main (이른 시각)'], '2026-12-02T10:00:00+09:00');
  g(['merge', '-q', '--no-ff', '--no-edit', 'side'], '2026-12-04T10:00:00+09:00');
  const k = JSON.parse(execFileSync(process.execPath, [COLLECT, '--repo', d], { encoding: 'utf8' }));
  const headShort = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: d, encoding: 'utf8' }).trim();
  assert.strictEqual(k.meta.headShort, headShort);
  assert.deepStrictEqual(k.commits.map((c) => c.subject), ['init', 'main (이른 시각)', 'side (나중 시각)']);
});

test('보조 함수', () => {
  assert.strictEqual(bashCategory('cd web && npm run test'), 'test');
  assert.strictEqual(bashCategory('node --test test/'), 'test');
  assert.strictEqual(bashCategory('python -m pytest -k x'), 'test');
  assert.strictEqual(bashCategory('npm run build'), 'build');
  assert.strictEqual(bashCategory('git status'), 'git');
  assert.strictEqual(bashCategory('ls -la'), 'other');
  const ev = (m) => ({ ms: m * 60000 });
  assert.strictEqual(activeMinutes([ev(0), ev(10), ev(50), ev(60)], 30 * 60000), 20);
  assert.strictEqual(unquotePath('"a\\"b\\tc"'), 'a"b\tc');
  assert.strictEqual(unquotePath('"\\355\\225\\234.md"'), '한.md');
  assert.throws(() => parseArgs(['--since', '12/01']), /YYYY-MM-DD/);
});
