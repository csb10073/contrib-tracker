#!/usr/bin/env node
'use strict';
// 보고서 초안이 5.6 완료 조건·5.7 섹션 구성을 지키는지 기계적으로 확인한다.
// 사용법: node check-report.js <draft.md> <data.json>   → 문제 목록, 없으면 exit 0
const fs = require('fs');

const SECTIONS = [
  [1, '표지'], [2, '프로젝트 개요'], [3, '팀원별 지표'], [4, '주요 기여'], [5, '노력과 과정'],
  [6, 'AI 활용'], [7, '산출물 목록'], [8, '타임라인'], [9, '산출 방법'],
];

const FORBIDDEN = /가장\s*(많이|적게|열심|중요|크게|활발)|핵심\s*인물|주도적|성실|불성실|\d+\s*위\b|순위|무임승차|뛰어난|우수한|기여도\s*\d+\s*%|AI가\s*\d+\s*%/;

function sectionsOf(md) {
  const out = new Map();
  const lines = md.split(/\r?\n/);
  let cur = null;
  for (const l of lines) {
    const m = /^##\s+(\d+)\.\s+(.*)$/.exec(l);
    if (m) { cur = Number(m[1]); out.set(cur, { title: m[2], lines: [] }); continue; }
    if (cur !== null) out.get(cur).lines.push(l);
  }
  return out;
}

// 빈 줄로 나뉜 블록 (목록 항목은 각각 하나의 블록)
function blocks(lines) {
  const res = [];
  let cur = [];
  const flush = () => { if (cur.length) res.push(cur); cur = []; };
  for (const l of lines) {
    if (!l.trim()) { flush(); continue; }
    if (/^\s*([-*]|\d+\.)\s+/.test(l) && !/^\s{2,}/.test(l)) flush();
    cur.push(l);
  }
  flush();
  return res;
}

function check(md, data) {
  const problems = [];
  const secs = sectionsOf(md);
  for (const [n, kw] of SECTIONS) {
    const s = secs.get(n);
    if (!s) problems.push(`섹션 ${n} (${kw}) 없음`);
    else if (!s.title.includes(kw)) problems.push(`섹션 ${n} 제목에 "${kw}" 없음: ${s.title}`);
  }
  if (md.includes('<!--')) problems.push('지침 주석(<!-- -->)이 남아 있음');
  if (md.includes('{{')) problems.push('{{ }} 자리 표시가 남아 있음');
  md.split(/\r?\n/).forEach((l, i) => {
    if (l.trim().startsWith('>')) return; // 요청 인용 안의 표현은 검사하지 않음
    const m = FORBIDDEN.exec(l);
    if (m) problems.push(`금지 표현 "${m[0]}" (${i + 1}행)`);
  });

  const text = (n) => (secs.get(n) ? secs.get(n).lines.join('\n') : '');
  const withCommits = new Set(data.commits.flatMap((c) => [c.author, ...c.coAuthors]).filter(Boolean));
  for (const m of data.members) {
    for (const n of [3, 4, 6]) if (!text(n).includes(m.name)) problems.push(`섹션 ${n}에 팀원 ${m.name} 없음`);
    if (withCommits.has(m.id) && !text(5).includes(m.name)) problems.push(`섹션 5에 팀원 ${m.name} 없음`);
  }

  const shorts = data.commits.map((c) => c.short);
  const s5 = text(5);
  for (const s of shorts) if (!s5.includes(s)) problems.push(`섹션 5 표에 커밋 ${s} 없음`);

  // 4장: 기여 서술 블록마다 커밋 해시 또는 요청 인용
  const hashRe = new RegExp(shorts.length ? shorts.join('|') : '(?!)');
  const s4 = secs.get(4) ? secs.get(4).lines : [];
  for (const b of blocks(s4)) {
    const joined = b.join('\n');
    if (/^#{3,}\s/.test(b[0]) && b.length === 1) continue; // 소제목
    if (b.every((l) => l.trim().startsWith('>'))) continue; // 인용 블록
    if (b.every((l) => l.trim().startsWith('|'))) continue; // 표
    if (/커밋된 결과물이 없습니다/.test(joined)) continue;
    if (hashRe.test(joined) || /^\s*>/m.test(joined)) continue;
    problems.push(`섹션 4 근거 없는 서술: "${joined.replace(/\s+/g, ' ').slice(0, 60)}…"`);
  }
  return problems;
}

if (require.main === module) {
  const [draft, json] = process.argv.slice(2);
  if (!draft || !json) {
    process.stderr.write('사용법: node check-report.js <draft.md> <data.json>\n');
    process.exit(2);
  }
  const problems = check(fs.readFileSync(draft, 'utf8'), JSON.parse(fs.readFileSync(json, 'utf8')));
  if (problems.length) {
    process.stdout.write(`문제 ${problems.length}건\n` + problems.map((p) => `- ${p}`).join('\n') + '\n');
    process.exit(1);
  }
  process.stdout.write('통과: 9개 섹션, 모든 팀원 등장, 4장 근거, 5장 커밋 표, 금지 표현 없음\n');
}

module.exports = { check, sectionsOf, blocks };
