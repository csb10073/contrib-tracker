'use strict';
// JSONL append, errors.log 기록.
const fs = require('fs');
const path = require('path');

function logFile(root, memberId) {
  return path.join(root, '.contrib', 'logs', `${memberId || '_unregistered'}.jsonl`);
}

function appendRecord(root, memberId, record) {
  const file = logFile(root, memberId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(record) + '\n', 'utf8');
  return file;
}

function logError(root, event, err) {
  try {
    const file = path.join(root, '.contrib', 'errors.log');
    const stack = err && err.stack ? err.stack : String(err);
    fs.appendFileSync(file, `${new Date().toISOString()}\t${event || '?'}\t${stack.replace(/\r?\n/g, '\n\t')}\n`, 'utf8');
  } catch {
    // 오류 기록 실패도 무시 (hook은 절대 사용자를 막지 않는다)
  }
}

module.exports = { logFile, appendRecord, logError };
