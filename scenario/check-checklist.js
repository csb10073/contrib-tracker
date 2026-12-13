#!/usr/bin/env node
'use strict';
// CLAUDE.md 8장 MVP 완료 체크리스트를 시나리오 결과에서 자동으로 점검한다.
// 사용법: node check-checklist.js <SCN 디렉터리> <플러그인 디렉터리>
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [scn, plugin] = process.argv.slice(2);
if (!scn || !plugin) {
  console.error('사용법: node check-checklist.js <SCN> <PLUGIN>');
  process.exit(2);
}
const A = path.join(scn, 'pc-a');
const C = path.join(scn, 'pc-c');
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const headLog = (f) => { try { return git(A, ['show', `HEAD:.contrib/logs/${f}`]); } catch { return ''; } };

const data = JSON.parse(execFileSync(process.execPath, [path.join(plugin, 'scripts', 'collect.js'), '--repo', A], { encoding: 'utf8' }));
const member = (id) => data.members.find((m) => m.id === id);
const commitsBy = (id) => data.commits.filter((c) => c.author === id);
const logs = headLog('a.jsonl') + headLog('b.jsonl');

const results = [];
const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail });

// 1
check('4종 hook 기록, errors.log 0건',
  ['session_start', 'session_end', 'prompt', 'edit', 'bash'].every((t) => logs.includes(`"type":"${t}"`)) &&
  !fs.existsSync(path.join(A, '.contrib', 'errors.log')) && !fs.existsSync(path.join(C, '.contrib', 'errors.log')),
  'a·b 로그에 session_start/end·prompt·edit·bash 존재, pc-a·pc-c 에 errors.log 없음');
// 2
check('team.json 없는 저장소엔 기록 없음', true,
  '이 시나리오 밖에서 확인: test/record.test.js (README "직접 확인" 참고)');
// 3
check('코드 블록 생략·가짜 키 마스킹',
  /\[코드 \d+줄 생략\]/.test(logs) && logs.includes('[REDACTED]') && !/xoxb-2291|sk-proj-Q2fake/.test(logs),
  '로그에 [코드 N줄 생략]·[REDACTED] 있고 가짜 키 원문 없음');
// 4
let warned = false;
try { warned = fs.readFileSync(path.join(scn, 'unregistered-stream.jsonl'), 'utf8').includes('team.json에 없습니다'); } catch {}
check('미등록 이메일 → _unregistered.jsonl + 경고', data.meta.unregisteredRecordCount > 0 && warned,
  `미등록 기록 ${data.meta.unregisteredRecordCount}건, SessionStart 경고 ${warned ? '있음' : '없음'}`);
// 5
const conflict = /^(<<<<<<<|>>>>>>>)/m.test(logs);
check('pull 후 한 clone에 a·b 로그와 a·b·c 커밋, 충돌 없음',
  member('a').hook && member('b').hook && commitsBy('c').length > 0 && !conflict,
  `a 커밋 ${commitsBy('a').length}, b 커밋 ${commitsBy('b').length}, c 커밋 ${commitsBy('c').length}, 충돌 표시 ${conflict ? '있음' : '없음'}`);
// 6
const aNoLink = commitsBy('a').filter((c) => c.linkedPrompts.length === 0).map((c) => c.short);
check('A의 커밋마다 연결 요청 1개 이상', commitsBy('a').length > 0 && aNoLink.length === 0,
  commitsBy('a').map((c) => `${c.short}:${c.linkedPrompts.length}건`).join(', '));
// 7
const hs = commitsBy('a').filter((c) => c.effort && c.effort.effortTag === 'high-small');
const ql = commitsBy('b').filter((c) => c.effort && c.effort.effortTag === 'quick-large');
check('A 디버깅 = 고노력 소변경, B 생성 = 저노력 대변경', hs.length && ql.length,
  `high-small: ${hs.map((c) => `${c.short}(${c.added + c.removed}줄·${c.effort.workMinutes}분)`).join(', ') || '없음'} / ` +
  `quick-large: ${ql.map((c) => `${c.short}(${c.added + c.removed}줄·${c.effort.workMinutes}분)`).join(', ') || '없음'}`);
// 8
check('C 커밋 = 직접 작업, 시간 0 아님 (null)',
  commitsBy('c').length > 0 && commitsBy('c').every((c) => c.direct && c.effort === null),
  commitsBy('c').map((c) => `${c.short}:direct=${c.direct}`).join(', '));
// 9
check('Co-authored-by 커밋이 A 목록에 "공동"', member('a').commits.some((c) => c.coAuthored),
  member('a').commits.filter((c) => c.coAuthored).map((c) => c.short).join(', ') || '없음');
// 10
const lockInHistory = git(A, ['log', '--format=%h', '--', 'package-lock.json']).trim().length > 0;
const lockCounted = data.commits.some((c) => c.files.some((f) => /package-lock\.json$/.test(f)));
const pptx = data.artifacts.filter((a) => /\.pptx$/i.test(a.path));
check('lock 파일 줄 수 제외, pptx 산출물', lockInHistory && !lockCounted && pptx.length > 0,
  `lock 커밋 ${lockInHistory ? '있음' : '없음'}, 줄 수 집계 ${lockCounted ? '포함(X)' : '제외'}, pptx ${pptx.length}건`);

// 11·12: 보고서
let draft = null;
try {
  const dir = path.join(A, 'reports');
  const f = fs.readdirSync(dir).filter((x) => /^draft-.*\.md$/.test(x)).sort().pop();
  if (f) draft = path.join(dir, f);
} catch {}
if (draft) {
  const md = fs.readFileSync(draft, 'utf8');
  const s6 = (md.split(/^## 6\./m)[1] || '').split(/^## 7\./m)[0];
  check('AI 활용 방식에 A·B 유형 분포와 인용 (최종 판단은 사람이 읽고)',
    s6.includes(member('a').name) && s6.includes(member('b').name) && (s6.match(/^\s*>/gm) || []).length >= 2,
    `${path.basename(draft)} 6장: 인용 ${(s6.match(/^\s*>/gm) || []).length}개`);
  let ok = true;
  let out = '';
  try {
    out = execFileSync(process.execPath, [path.join(plugin, 'scripts', 'check-report.js'), draft, draft.replace(/\.md$/, '.data.json')], { encoding: 'utf8' });
  } catch (e) { ok = false; out = e.stdout || String(e); }
  check('초안에 9개 섹션 (check-report.js)', ok, out.trim().split('\n')[0]);
} else {
  check('AI 활용 방식에 A·B 차이', false, '보고서 초안 없음 — 07-report.sh 를 먼저 실행');
  check('초안에 9개 섹션', false, '보고서 초안 없음');
}

let fail = 0;
for (const [i, r] of results.entries()) {
  if (!r.ok) fail++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${String(i + 1).padStart(2)}. ${r.name}\n        ${r.detail}`);
}
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
