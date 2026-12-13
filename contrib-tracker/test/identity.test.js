'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findRoot, loadTeam, resolveMember } = require('../scripts/lib/identity');
const { globToRegExp, compile } = require('../scripts/lib/glob');
const { loadConfig } = require('../scripts/lib/config');

test('findRoot는 위로 올라가며 .contrib/team.json을 찾는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-id-'));
  fs.mkdirSync(path.join(dir, '.contrib'));
  fs.writeFileSync(path.join(dir, '.contrib', 'team.json'), '{"members":[]}');
  fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
  assert.strictEqual(findRoot(path.join(dir, 'a', 'b')), dir);
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-none-'));
  assert.strictEqual(findRoot(other), null);
});

test('이메일 매칭은 대소문자 무시, 잘못된 id는 거부', () => {
  const team = { members: [{ id: 'kim', name: '김', emails: ['Kim@Example.com', 'k2@x.io'] }] };
  assert.strictEqual(resolveMember(team, 'kim@example.COM'), 'kim');
  assert.strictEqual(resolveMember(team, 'k2@x.io'), 'kim');
  assert.strictEqual(resolveMember(team, 'nobody@x.io'), null);
  assert.strictEqual(resolveMember(team, null), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-bad-'));
  fs.mkdirSync(path.join(dir, '.contrib'));
  fs.writeFileSync(path.join(dir, '.contrib', 'team.json'), '{"members":[{"id":"Kim Bad"}]}');
  assert.throws(() => loadTeam(dir), /잘못된 id/);
});

test('git config 직접 읽기는 git 명령 결과와 같다', () => {
  const { execFileSync } = require('child_process');
  const { gitEmail, gitEmailFromFiles, readEmailFromConfig } = require('../scripts/lib/identity');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-git-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'B@Test.local'], { cwd: dir });
  fs.mkdirSync(path.join(dir, 'sub'));
  assert.strictEqual(gitEmailFromFiles(path.join(dir, 'sub')), 'B@Test.local');
  assert.strictEqual(gitEmail(dir), execFileSync('git', ['config', 'user.email'], { cwd: dir, encoding: 'utf8' }).trim());
  const f = path.join(dir, 'cfg');
  fs.writeFileSync(f, '[core]\n\tx = 1\n[user]\n\tname = A\n\temail = "q@w.e" # c\n');
  assert.strictEqual(readEmailFromConfig(f), 'q@w.e');
  fs.writeFileSync(f, '[includeIf "gitdir:~/w/"]\n\tpath = a\n');
  assert.strictEqual(readEmailFromConfig(f), undefined);
});

test('glob: **, *, {a,b}, 대소문자 무시', () => {
  const lock = compile(['**/package-lock.json', 'dist/**', '.contrib/**']);
  assert.ok(lock('package-lock.json'));
  assert.ok(lock('web/package-lock.json'));
  assert.ok(lock('dist/a/b.js'));
  assert.ok(lock('.contrib/logs/a.jsonl'));
  assert.ok(!lock('src/dist/a.js'));
  const art = compile(['**/*.{ppt,pptx,pdf}']);
  assert.ok(art('docs/발표.PPTX'));
  assert.ok(art('a.pdf'));
  assert.ok(!art('a.md'));
  assert.ok(globToRegExp('src/*.js').test('src/a.js'));
  assert.ok(!globToRegExp('src/*.js').test('src/x/a.js'));
});

test('config는 기본값과 병합된다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-cfg-'));
  assert.strictEqual(loadConfig(dir).idleGapMinutes, 30);
  fs.mkdirSync(path.join(dir, '.contrib'));
  fs.writeFileSync(path.join(dir, '.contrib', 'config.json'), '{"prompt":{"mode":"none"},"effort":{"highMinutes":5}}');
  const c = loadConfig(dir);
  assert.strictEqual(c.prompt.mode, 'none');
  assert.strictEqual(c.prompt.hardCapChars, 8000);
  assert.strictEqual(c.effort.highMinutes, 5);
  assert.strictEqual(c.effort.smallLines, 20);
});
