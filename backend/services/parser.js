'use strict';
// 엑셀 파일 파싱 서비스

const XLSX = require('xlsx');

/**
 * 숫자 파싱 헬퍼 - 쉼표/공백/문자열 처리
 */
function parseNum(val) {
  if (val === null || val === undefined || val === '') return NaN;
  if (typeof val === 'number') return val;
  // 쉼표(천단위 구분자), 공백 제거 후 파싱
  return parseFloat(String(val).replace(/,/g, '').trim());
}

/**
 * 엑셀 파일을 읽어 품목 배열로 변환
 * 1~4행: 설명 (무시)
 * 5행~: 실제 데이터
 * 컬럼: A=품목명, B=가로(mm), C=세로(mm), D=높이(mm), E=수량, F=중량(kg), G=우선순위(선택)
 */
function parseExcel(filePath) {
  console.log(`[PARSER] 파싱 시작: ${filePath}`);

  let workbook;
  try {
    workbook = XLSX.readFile(filePath);
  } catch (e) {
    console.error(`[PARSER] 파일 읽기 실패: ${e.message}`);
    throw new Error(`엑셀 파일을 읽을 수 없습니다: ${e.message}`);
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error('시트를 찾을 수 없습니다.');

  // 5행(인덱스4)부터 읽기 (header:1 → 2D 배열)
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
  console.log(`[PARSER] 시트 읽기 완료: 시트명="${sheetName}", 전체 ${rows.length}행`);
  console.log(`[PARSER] 5행(index4) 샘플: ${JSON.stringify(rows[4])}`);

  // ── 헤더행 자동 감지 (구버전 템플릿 호환) ──────────────────
  // row 5(index 4)의 B열(가로)이 숫자가 아니면 → 컬럼 헤더로 판단하고 한 행 건너뜀
  let startIdx = 4;
  if (rows.length > 4) {
    const r5 = rows[4];
    if (r5 && isNaN(parseNum(r5[1])) && String(r5[0] || '').trim() !== '') {
      console.log(`[PARSER] 5행이 컬럼 헤더로 감지됨 (B열="${r5[1]}" 비숫자) → 6행부터 읽기`);
      startIdx = 5;
    }
  }

  const items = [];
  const errors = [];
  const warnings = [];
  let sampleLogged = 0;

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 1;

    // 완전히 빈 행이거나 A열이 비어있으면 종료 (이후 데이터 없음으로 간주)
    if (!row || row.every(v => v === null || v === '')) {
      console.log(`[PARSER] ${rowNum}행: 완전 빈 행 → 데이터 종료`);
      break;
    }

    const skuName = String(row[0] || '').trim();
    if (!skuName) {
      console.log(`[PARSER] ${rowNum}행: A열(품목명) 비어있음 → 데이터 종료`);
      break; // A열 비면 종료
    }

    const wMm      = parseNum(row[1]);
    const dMm      = parseNum(row[2]);
    const hMm      = parseNum(row[3]);
    const qty      = Math.round(parseNum(row[4]));
    const weightKg = parseNum(row[5]);
    const priority = (row[6] !== null && row[6] !== undefined && row[6] !== '')
      ? Math.round(parseNum(row[6]))
      : 99;

    // 샘플 로그 (처음 3개 행)
    if (sampleLogged < 3) {
      console.log(`[PARSER] ${rowNum}행 샘플: skuName="${skuName}" wMm=${wMm} dMm=${dMm} hMm=${hMm} qty=${qty} weightKg=${weightKg} priority=${priority}`);
      sampleLogged++;
    }

    // 유효성 검사
    if (isNaN(wMm) || wMm <= 0)         { errors.push(`${rowNum}행 [${skuName}]: 가로(mm)가 유효하지 않습니다 (입력값: "${row[1]}")`); continue; }
    if (isNaN(dMm) || dMm <= 0)         { errors.push(`${rowNum}행 [${skuName}]: 세로(mm)가 유효하지 않습니다 (입력값: "${row[2]}")`); continue; }
    if (isNaN(hMm) || hMm <= 0)         { errors.push(`${rowNum}행 [${skuName}]: 높이(mm)가 유효하지 않습니다 (입력값: "${row[3]}")`); continue; }
    if (isNaN(qty) || qty <= 0)          { errors.push(`${rowNum}행 [${skuName}]: 수량이 유효하지 않습니다 (입력값: "${row[4]}")`); continue; }
    if (isNaN(weightKg) || weightKg < 0) { errors.push(`${rowNum}행 [${skuName}]: 중량(kg)이 유효하지 않습니다 (입력값: "${row[5]}")`); continue; }

    items.push({ skuName, wMm, dMm, hMm, qty, weightKg, priority });
  }

  console.log(`[PARSER] 행 파싱 완료: 유효 ${items.length}개, 오류 ${errors.length}개`);

  if (errors.length > 0) {
    console.error(`[PARSER] 파싱 오류 목록:\n${errors.join('\n')}`);
    throw new Error('데이터 오류:\n' + errors.join('\n'));
  }

  if (items.length === 0) {
    throw new Error('5행 이후에 유효한 품목 데이터가 없습니다. 템플릿 형식을 확인하세요.');
  }

  // 중복 SKU 병합
  const merged = mergeDuplicateSKUs(items, warnings);
  console.log(`[PARSER] 파싱 완료: ${merged.length}종 품목, 경고 ${warnings.length}개`);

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
