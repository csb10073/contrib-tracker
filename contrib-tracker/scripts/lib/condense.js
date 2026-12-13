'use strict';
// 요청 원문에서 코드 블록·긴 붙여넣기를 생략 표시로 바꾼다. 사람이 쓴 문장은 보존한다.

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * @param {string} text
 * @param {{collapsePasteLines?: number}} [opts]
 * @returns {{text: string, collapsed: number}}
 */
function condense(text, opts = {}) {
  const pasteLines = opts.collapsePasteLines || 30;
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let collapsed = 0;

  // 1) 펜스 코드 블록 → [코드 N줄 생략]  (닫히지 않은 펜스는 끝까지)
  const stage1 = [];
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE_RE.exec(lines[i]);
    if (!m) { stage1.push({ line: lines[i] }); continue; }
    const marker = m[1][0];
    const len = m[1].length;
    const closeRe = new RegExp(`^ {0,3}\\${marker}{${len},}\\s*$`);
    let j = i + 1;
    while (j < lines.length && !closeRe.test(lines[j])) j++;
    const n = Math.min(j, lines.length) - (i + 1);
    stage1.push({ line: `[코드 ${n}줄 생략]`, marker: true });
    collapsed++;
    i = j; // 닫는 펜스(또는 끝)까지 건너뜀
  }

  // 2) 펜스 밖, 빈 줄로 구분된 연속 블록이 pasteLines줄 이상 → [붙여넣기 N줄 생략]
  let run = [];
  const flush = () => {
    if (run.length >= pasteLines) {
      out.push(`[붙여넣기 ${run.length}줄 생략]`);
      collapsed++;
    } else {
      out.push(...run);
    }
    run = [];
  };
  for (const item of stage1) {
    if (item.marker || item.line.trim() === '') {
      flush();
      out.push(item.line);
    } else {
      run.push(item.line);
    }
  }
  flush();

  return { text: out.join('\n'), collapsed };
}

// 생략 표시를 뺀, 사람이 쓴 글자 수
const MARKER_RE = /\[(?:코드|붙여넣기) \d+줄 생략\]|…\[이하 생략\]/g;
function humanChars(text) {
  if (typeof text !== 'string') return null;
  return text.replace(MARKER_RE, '').replace(/\s+/g, ' ').trim().length;
}

function hardCap(text, max) {
  if (!max || text.length <= max) return text;
  return text.slice(0, max) + '…[이하 생략]';
}

module.exports = { condense, humanChars, hardCap };
