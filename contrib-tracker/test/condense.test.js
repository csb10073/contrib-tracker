'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { condense, humanChars, hardCap } = require('../scripts/lib/condense');

test('펜스 코드 블록 생략, 설명 문장은 보존', () => {
  const t = '이 함수가 왜 느린지 봐줘\n```js\nfunction f() {\n  return 1;\n}\n```\n캐시를 쓰고 싶어';
  const r = condense(t);
  assert.strictEqual(r.text, '이 함수가 왜 느린지 봐줘\n[코드 3줄 생략]\n캐시를 쓰고 싶어');
  assert.strictEqual(r.collapsed, 1);
});

test('물결 펜스, 닫히지 않은 펜스, CRLF', () => {
  assert.strictEqual(condense('a\r\n~~~\r\nx\r\ny\r\n~~~\r\nb').text, 'a\n[코드 2줄 생략]\nb');
  assert.strictEqual(condense('a\n```\nx\ny').text, 'a\n[코드 2줄 생략]');
});

test('펜스 밖 긴 붙여넣기 생략, 짧은 블록은 유지', () => {
  const log = Array.from({ length: 35 }, (_, i) => `at line ${i}`).join('\n');
  const r = condense(`에러가 나:\n\n${log}\n\n원인 찾아줘`, { collapsePasteLines: 30 });
  assert.strictEqual(r.text, '에러가 나:\n\n[붙여넣기 35줄 생략]\n\n원인 찾아줘');
  assert.strictEqual(r.collapsed, 1);
  const short = Array.from({ length: 5 }, (_, i) => `줄 ${i}`).join('\n');
  assert.strictEqual(condense(short).text, short);
});

test('humanChars는 생략 표시를 빼고 센다', () => {
  assert.strictEqual(humanChars('고쳐줘\n[코드 30줄 생략]'), 3);
  assert.strictEqual(humanChars(undefined), null);
});

test('hardCap', () => {
  assert.strictEqual(hardCap('abcdef', 3), 'abc…[이하 생략]');
  assert.strictEqual(hardCap('abc', 3), 'abc');
});
