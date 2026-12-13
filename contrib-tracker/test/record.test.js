'use strict';
// 단계 0에서 수집한 실제 페이로드를 stdin으로 record.js에 넣어 4.3 스키마를 확인한다.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const RECORD = path.join(__dirname, '..', 'scripts', 'record.js');
const FIX = path.join(__dirname, 'fixtures', 'hook-payloads');

function makeRepo({ team = true, email = 'a@test.local' } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ct-rec-')));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  if (email) execFileSync('git', ['config', 'user.email', email], { cwd: dir });
  if (team) {
    fs.mkdirSync(path.join(dir, '.contrib'));
    fs.writeFileSync(path.join(dir, '.contrib', 'team.json'), JSON.stringify({
      project: 't', members: [{ id: 'a', name: 'A', emails: ['A@test.local'] }],
    }));
  }
  return dir;
}

// 페이로드의 경로를 테스트 저장소로 바꿔서 실행
function run(dir, fixture, patch = {}) {
  const p = JSON.parse(fs.readFileSync(path.join(FIX, fixture), 'utf8'));
  const oldCwd = p.cwd;
  p.cwd = dir;
  if (p.tool_input && p.tool_input.file_path) {
    p.tool_input.file_path = path.join(dir, path.relative(oldCwd, p.tool_input.file_path));
  }
  Object.assign(p, patch);
  const r = spawnSync(process.execPath, [RECORD], { input: JSON.stringify(p), cwd: dir, encoding: 'utf8' });
  return r;
}

function readLog(dir, id = 'a') {
  const f = path.join(dir, '.contrib', 'logs', `${id}.jsonl`);
  return fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
}

test('실제 페이로드 9종이 4.3 스키마대로 기록된다', () => {
  const dir = makeRepo();
  const fixtures = [
    'session-start.json', 'user-prompt-submit.json', 'post-tool-use-write-create.json',
    'post-tool-use-edit.json', 'post-tool-use-write-update.json', 'post-tool-use-bash.json',
    'post-tool-use-failure-bash.json', 'post-tool-use-powershell.json', 'session-end.json',
  ];
  for (const f of fixtures) {
    const r = run(dir, f);
    assert.strictEqual(r.status, 0, f);
    assert.strictEqual(r.stdout, '', f); // 등록된 팀원이면 메시지 없음
  }
  const recs = readLog(dir);
  assert.strictEqual(recs.length, 9);
  for (const r of recs) {
    assert.strictEqual(r.v, 1);
    assert.match(r.ts, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    assert.strictEqual(r.member, 'a');
    assert.strictEqual(r.email, 'a@test.local');
    assert.ok(r.session);
  }
  const [ss, pr, wc, ed, wu, ba, bf, ps, se] = recs;
  assert.deepStrictEqual([ss.type, ss.source], ['session_start', 'startup']);
  assert.strictEqual(pr.type, 'prompt');
  assert.ok(pr.text.startsWith('Do these steps exactly'));
  assert.strictEqual(pr.collapsed, 0);
  assert.strictEqual(typeof pr.len, 'number');
  assert.deepStrictEqual(wc, { ...wc, type: 'edit', tool: 'Write', path: 'b.py', added: 3, removed: 0 });
  assert.deepStrictEqual(ed, { ...ed, type: 'edit', tool: 'Edit', path: 'a.py', added: 2, removed: 1 });
  assert.deepStrictEqual(wu, { ...wu, type: 'edit', tool: 'Write', path: 'b.py', added: 1, removed: 3 });
  assert.deepStrictEqual([ba.type, ba.cmd, ba.exitCode], ['bash', 'node -e "console.log(1)"', 0]);
  assert.deepStrictEqual([bf.type, bf.cmd, bf.exitCode], ['bash', 'node -e "process.exit(3)"', 3]);
  assert.deepStrictEqual([ps.type, ps.tool, ps.cmd], ['bash', 'PowerShell', 'Write-Output hi']);
  assert.deepStrictEqual([se.type, se.reason], ['session_end', 'other']);
  assert.ok(!fs.existsSync(path.join(dir, '.contrib', 'errors.log')));
});

test('요청 원문: 코드 생략 → 마스킹 → 상한', () => {
  const dir = makeRepo();
  const prompt = '로그인 잠금 기능 넣어줘. 키는 sk-proj-AbCdEf1234567890abcdefGHIJ 야\n```js\nconst a = 1;\nconst b = 2;\n```\n끝';
  run(dir, 'user-prompt-submit.json', { prompt });
  const [r] = readLog(dir);
  assert.strictEqual(r.text, '로그인 잠금 기능 넣어줘. 키는 [REDACTED] 야\n[코드 2줄 생략]\n끝');
  assert.strictEqual(r.len, prompt.length);
  assert.strictEqual(r.collapsed, 1);

  fs.writeFileSync(path.join(dir, '.contrib', 'config.json'), '{"prompt":{"hardCapChars":10}}');
  run(dir, 'user-prompt-submit.json', { prompt: '가'.repeat(50) });
  assert.strictEqual(readLog(dir)[1].text, '가'.repeat(10) + '…[이하 생략]');

  fs.writeFileSync(path.join(dir, '.contrib', 'config.json'), '{"prompt":{"mode":"none"}}');
  run(dir, 'user-prompt-submit.json', { prompt: '비밀 요청' });
  const last = readLog(dir)[2];
  assert.strictEqual(last.text, undefined);
  assert.strictEqual(last.len, 5);
});

test('Bash 명령도 마스킹된다', () => {
  const dir = makeRepo();
  run(dir, 'post-tool-use-bash.json', { tool_input: { command: 'curl -H "Authorization: Bearer abcdefgh12345678" https://x' } });
  assert.strictEqual(readLog(dir)[0].cmd, 'curl -H "Authorization: Bearer [REDACTED]" https://x');
});

test('team.json 없는 디렉터리에서는 파일을 하나도 만들지 않는다', () => {
  const dir = makeRepo({ team: false });
  const before = fs.readdirSync(dir).sort();
  for (const f of fs.readdirSync(FIX).filter((x) => x.endsWith('.json'))) {
    const r = run(dir, f);
    assert.strictEqual(r.status, 0);
    assert.strictEqual(r.stdout, '');
  }
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), before);
});

test('미등록 이메일은 _unregistered.jsonl + SessionStart 경고', () => {
  const dir = makeRepo({ email: 'stranger@test.local' });
  const r = run(dir, 'session-start.json');
  assert.strictEqual(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.match(out.systemMessage, /team\.json에 없습니다/);
  run(dir, 'user-prompt-submit.json');
  const recs = readLog(dir, '_unregistered');
  assert.strictEqual(recs.length, 2);
  assert.strictEqual(recs[0].member, null);
  assert.strictEqual(recs[0].email, 'stranger@test.local');
  assert.ok(!fs.existsSync(path.join(dir, '.contrib', 'logs', 'a.jsonl')));
});

test('깨진 입력·깨진 team.json에도 exit 0, errors.log에 기록', () => {
  const dir = makeRepo();
  const r1 = spawnSync(process.execPath, [RECORD], { input: 'not json', cwd: dir, encoding: 'utf8' });
  assert.strictEqual(r1.status, 0);
  fs.writeFileSync(path.join(dir, '.contrib', 'team.json'), '{broken');
  const r2 = run(dir, 'session-start.json');
  assert.strictEqual(r2.status, 0);
  const log = fs.readFileSync(path.join(dir, '.contrib', 'errors.log'), 'utf8');
  assert.match(log, /stdin/);
  assert.match(log, /SessionStart/);
});
