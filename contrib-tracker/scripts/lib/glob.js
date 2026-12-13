'use strict';
// 최소 glob 매처: **, *, ?, {a,b}. 경로 구분자는 '/', 대소문자 무시.

function escapeRe(ch) {
  return /[.+^$()|[\]\\]/.test(ch) ? '\\' + ch : ch;
}

function globToRegExp(glob) {
  let re = '';
  let inBrace = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const prevSlash = i === 0 || glob[i - 1] === '/';
        const nextSlash = glob[i + 2] === '/';
        if (prevSlash && nextSlash) { re += '(?:.*/)?'; i += 2; continue; } // **/
        if (prevSlash && i + 2 === glob.length) { re += '.*'; i += 1; continue; } // 끝의 /**
        re += '.*'; i += 1; continue;
      }
      re += '[^/]*';
    } else if (c === '?') {
      re += '[^/]';
    } else if (c === '{') {
      inBrace++; re += '(?:';
    } else if (c === '}' && inBrace) {
      inBrace--; re += ')';
    } else if (c === ',' && inBrace) {
      re += '|';
    } else {
      re += escapeRe(c);
    }
  }
  return new RegExp('^' + re + '$', 'i');
}

function compile(globs) {
  const res = (globs || []).map(globToRegExp);
  return (p) => res.some((r) => r.test(p));
}

module.exports = { globToRegExp, compile };
