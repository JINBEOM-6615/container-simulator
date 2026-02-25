'use strict';
// 엑셀 파일 파싱 서비스

const XLSX = require('xlsx');
const path = require('path');

/**
 * 엑셀 파일을 읽어 품목 배열로 변환
 * 1~4행: 설명 (무시)
 * 5행~: 실제 데이터
 * 컬럼: A=품목명, B=가로(mm), C=세로(mm), D=높이(mm), E=수량, F=중량(kg), G=우선순위(선택)
 */
function parseExcel(filePath) {
  let workbook;
  try {
    workbook = XLSX.readFile(filePath);
  } catch (e) {
    throw new Error(`엑셀 파일을 읽을 수 없습니다: ${e.message}`);
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error('시트를 찾을 수 없습니다.');

  // 5행(인덱스4)부터 읽기 (header:1 → 배열로)
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  const items = [];
  const errors = [];
  const warnings = [];

  for (let i = 4; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every(v => v === null || v === '')) continue; // 빈 행 무시

    const rowNum = i + 1;
    const skuName   = String(row[0] || '').trim();
    const wMm       = parseFloat(row[1]);
    const dMm       = parseFloat(row[2]);
    const hMm       = parseFloat(row[3]);
    const qty       = parseInt(row[4], 10);
    const weightKg  = parseFloat(row[5]);
    const priority  = row[6] !== null && row[6] !== '' ? parseInt(row[6], 10) : 99;

    if (!skuName) { errors.push(`${rowNum}행: 품목명이 없습니다.`); continue; }
    if (isNaN(wMm) || wMm <= 0)      { errors.push(`${rowNum}행 [${skuName}]: 가로(mm)가 유효하지 않습니다.`); continue; }
    if (isNaN(dMm) || dMm <= 0)      { errors.push(`${rowNum}행 [${skuName}]: 세로(mm)가 유효하지 않습니다.`); continue; }
    if (isNaN(hMm) || hMm <= 0)      { errors.push(`${rowNum}행 [${skuName}]: 높이(mm)가 유효하지 않습니다.`); continue; }
    if (isNaN(qty) || qty <= 0)       { errors.push(`${rowNum}행 [${skuName}]: 수량이 유효하지 않습니다.`); continue; }
    if (isNaN(weightKg) || weightKg < 0) { errors.push(`${rowNum}행 [${skuName}]: 중량(kg)이 유효하지 않습니다.`); continue; }

    items.push({ skuName, wMm, dMm, hMm, qty, weightKg, priority });
  }

  if (errors.length > 0) {
    throw new Error('데이터 오류:\n' + errors.join('\n'));
  }

  // 중복 SKU 병합
  const merged = mergeDuplicateSKUs(items, warnings);

  return { items: merged, warnings };
}

/**
 * 동일 SKU명 병합
 * - 치수 불일치 → 오류
 * - 중량 불일치 → 경고 (평균 사용)
 */
function mergeDuplicateSKUs(items, warnings) {
  const map = new Map();

  for (const item of items) {
    const key = item.skuName;
    if (!map.has(key)) {
      map.set(key, { ...item });
      continue;
    }

    const existing = map.get(key);

    // 치수 불일치 검사
    if (existing.wMm !== item.wMm || existing.dMm !== item.dMm || existing.hMm !== item.hMm) {
      throw new Error(
        `품목 [${key}]: 치수가 불일치합니다. ` +
        `기존 ${existing.wMm}×${existing.dMm}×${existing.hMm} vs ` +
        `신규 ${item.wMm}×${item.dMm}×${item.hMm}. ` +
        `같은 품목명이라면 치수가 동일해야 합니다.`
      );
    }

    // 중량 불일치 경고
    if (Math.abs(existing.weightKg - item.weightKg) > 0.1) {
      warnings.push(
        `품목 [${key}]: 중량 불일치 (${existing.weightKg}kg vs ${item.weightKg}kg). 평균값 사용.`
      );
      existing.weightKg = (existing.weightKg + item.weightKg) / 2;
    }

    // 수량 합산, 우선순위는 낮은 값 유지
    existing.qty += item.qty;
    existing.priority = Math.min(existing.priority, item.priority);
  }

  return Array.from(map.values());
}

/**
 * 품목 배열 → 요약 통계 계산
 */
function summarizeItems(items) {
  const { calcCBM, CONSTANTS } = require('../utils/math');

  let totalCBM = 0;
  let totalWeight = 0;
  let longAxisCount = 0;
  let heavyCount = 0;

  for (const it of items) {
    const cbm = calcCBM(it.wMm, it.dMm, it.hMm) * it.qty;
    const weight = it.weightKg * it.qty;
    totalCBM += cbm;
    totalWeight += weight;

    const maxDim = Math.max(it.wMm, it.dMm, it.hMm);
    if (maxDim > CONSTANTS.LONG_AXIS_MM) longAxisCount += it.qty;
    if (it.weightKg > CONSTANTS.HEAVY_WEIGHT_KG) heavyCount += it.qty;
  }

  const totalQty = items.reduce((s, it) => s + it.qty, 0);
  const heavyShare = totalQty > 0 ? heavyCount / totalQty : 0;

  return {
    skuCount: items.length,
    totalQty,
    totalCBM: Math.round(totalCBM * 100) / 100,
    totalWeight: Math.round(totalWeight * 10) / 10,
    longAxisCount,
    heavyCount,
    heavyShare: Math.round(heavyShare * 1000) / 10, // 퍼센트
  };
}

module.exports = { parseExcel, summarizeItems };
