'use strict';
// .contrib/config.json 을 읽어 기본값(templates/config.json)과 병합한다.
const fs = require('fs');
const path = require('path');

const DEFAULTS = Object.freeze({
  prompt: { mode: 'full', collapsePasteLines: 30, hardCapChars: 8000 },
  exclude: [
    '**/package-lock.json', '**/yarn.lock', '**/pnpm-lock.yaml', '**/poetry.lock',
    'dist/**', 'build/**', 'node_modules/**', '.contrib/**',
  ],
  artifacts: [
    '**/*.{ppt,pptx,key,pdf,doc,docx,hwp,hwpx,xls,xlsx}',
    '**/*.{png,jpg,jpeg,gif,svg,fig,mp4}',
  ],
  idleGapMinutes: 30,
  effort: { highMinutes: 60, smallLines: 20, largeLines: 500, quickMinutes: 10 },
});

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// 객체는 한 단계씩 병합, 배열·원시값은 사용자 값이 대체한다.
function merge(base, over) {
  if (!isPlainObject(over)) return structuredClone(base);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over)) {
    out[k] = isPlainObject(v) && isPlainObject(base[k]) ? merge(base[k], v) : structuredClone(v);
  }
  return out;
}

function loadConfig(root) {
  let user = null;
  try {
    user = JSON.parse(fs.readFileSync(path.join(root, '.contrib', 'config.json'), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  return merge(DEFAULTS, user);
}

module.exports = { DEFAULTS, loadConfig, merge };
