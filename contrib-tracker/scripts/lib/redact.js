'use strict';
// 비밀값 마스킹. 일치 부분을 [REDACTED]로 바꾼다.
const R = '[REDACTED]';

// [정규식, 치환 함수 또는 문자열]  — 순서 중요: 블록 → 구조적 패턴 → 키 형식 → 엔트로피
const RULES = [
  // PEM 개인키 블록 (닫는 줄이 없으면 끝까지)
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, R],
  // URL 자격증명 scheme://user:pass@
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s:@\/'"]+:[^\s@\/'"]+@/gi, `$1${R}@`],
  // Authorization: Bearer xxx / Bearer xxx
  [/\b(Bearer\s+)[A-Za-z0-9._~+\/=-]{8,}/g, `$1${R}`],
  // key=value / key: value  (값만 가린다)
  [/\b((?:password|passwd|pwd|token|secret|api[_-]?key|access[_-]?key|client[_-]?secret)["']?\s*[=:]\s*["']?)(?!\[REDACTED\])[^\s'"`,;&]+/gi, `$1${R}`],
  // 키 형식
  [/\bsk-[A-Za-z0-9_-]{16,}/g, R],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, R],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, R],
  [/\bAKIA[0-9A-Z]{16}\b/g, R],
  [/\bxox[bpasr]-[A-Za-z0-9-]{10,}/g, R],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, R],
];

function entropy(s) {
  const freq = new Map();
  for (const ch of s) freq.set(ch, (freq.get(ch) || 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

// 40자 이상 고엔트로피 토큰인지. 임계값은 test/redact.test.js로 조정.
const HEX_RE = /^[0-9a-fA-F]+$/;
function looksSecret(tok) {
  if (tok.length < 40) return false;
  if (HEX_RE.test(tok)) {
    // 정확히 40자 hex는 git 커밋 해시로 보고 남긴다
    if (tok.length === 40) return false;
    return entropy(tok) >= 3.5;
  }
  // 경로처럼 보이는 것(짧은 세그먼트 3개 이상) 제외
  const segs = tok.split('/');
  if (segs.length >= 3 && segs.every((s) => s.length <= 24)) return false;
  const hasDigit = /\d/.test(tok);
  const hasUpper = /[A-Z]/.test(tok);
  const hasLower = /[a-z]/.test(tok);
  if (!(hasDigit && hasUpper && hasLower)) return false;
  return entropy(tok) >= 4.2;
}

const TOKEN_RE = /[A-Za-z0-9+\/=_-]{40,}/g;

function redact(text) {
  if (typeof text !== 'string' || text === '') return text;
  let out = text;
  for (const [re, rep] of RULES) out = out.replace(re, rep);
  out = out.replace(TOKEN_RE, (tok) => (looksSecret(tok) ? R : tok));
  return out;
}

module.exports = { redact, entropy, looksSecret };
