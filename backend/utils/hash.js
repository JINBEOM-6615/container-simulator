'use strict';
// 해시/ID 유틸리티

const { v4: uuidv4 } = require('uuid');

/** UUID 기반 실행 ID 생성 */
function generateRunId() {
  return uuidv4();
}

/** 간단한 문자열 해시 (FNV-1a 32bit) */
function hashString(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = (hash * 16777619) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** 아이템 배열로부터 결정론적 해시 생성 (중복 탐지용) */
function hashItems(items) {
  const normalized = items
    .map(it => `${it.skuName}|${it.wMm}|${it.dMm}|${it.hMm}|${it.qty}|${it.weightKg}`)
    .sort()
    .join(',');
  return hashString(normalized);
}

/** 타임스탬프 기반 파일명 생성 */
function timestampedName(prefix = 'report') {
  const now = new Date();
  const ts = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `${prefix}_${ts}`;
}

module.exports = { generateRunId, hashString, hashItems, timestampedName };
