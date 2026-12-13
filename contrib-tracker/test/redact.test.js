'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { redact, looksSecret } = require('../scripts/lib/redact');

const R = '[REDACTED]';

test('키 형식 마스킹', () => {
  const cases = [
    'sk-proj-AbCdEf1234567890abcdefGHIJ',
    'sk-ant-api03-abcdefghijklmnop1234',
    'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345',
    'github_pat_11ABCDEFG0123456789_abcdefghijk',
    'AKIAIOSFODNN7EXAMPLE',
    'xoxb-1234567890-abcdefghij',
    'AIzaSyA1234567890abcdefghijklmnopqrstu',
  ];
  for (const k of cases) {
    const out = redact(`키는 ${k} 입니다`);
    assert.strictEqual(out, `키는 ${R} 입니다`, k);
  }
});

test('Bearer·key=value·URL 자격증명·PEM', () => {
  assert.strictEqual(
    redact('curl -H "Authorization: Bearer abc.def-ghi_jkl123" x'),
    `curl -H "Authorization: Bearer ${R}" x`,
  );
  assert.strictEqual(redact('password=hunter2 다음'), `password=${R} 다음`);
  assert.strictEqual(redact('API_KEY: "zz9xx"'), `API_KEY: "${R}"`);
  assert.strictEqual(redact('export TOKEN=abc123'), `export TOKEN=${R}`);
  assert.strictEqual(redact('git clone https://bob:s3cret@github.com/x/y'), `git clone https://${R}@github.com/x/y`);
  const pem = 'a\n-----BEGIN RSA PRIVATE KEY-----\nMIIEow\nabc\n-----END RSA PRIVATE KEY-----\nb';
  assert.strictEqual(redact(pem), `a\n${R}\nb`);
});

test('고엔트로피 토큰은 가리고, 평범한 문자열은 남긴다', () => {
  const secret = 'Zx8Kq2LmN9vB4cR7tY1uI6oP3aS5dF0gH2jK8lQw';
  assert.ok(looksSecret(secret));
  assert.strictEqual(redact(`값 ${secret}`), `값 ${R}`);
  // git 커밋 해시(40 hex)는 남긴다
  const sha = 'a3f1c9e2b7d4058e6f1a2b3c4d5e6f708192a3b4';
  assert.strictEqual(redact(`git show ${sha}`), `git show ${sha}`);
  // 경로·평범한 문장·짧은 단어
  const p = 'src/components/dashboard/widgets/ChartRenderer2.tsx';
  assert.strictEqual(redact(`cat ${p}`), `cat ${p}`);
  assert.strictEqual(redact('npm test -- --grep loginFailureLocksAccount'), 'npm test -- --grep loginFailureLocksAccount');
  assert.strictEqual(redact('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert.strictEqual(redact('로그인 실패 5회면 잠그는 기능 넣어줘. tokens: 5'), '로그인 실패 5회면 잠그는 기능 넣어줘. tokens: 5');
});
