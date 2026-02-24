'use strict';
// 입력 데이터 유효성 검사 서비스

const { CONTAINER_TYPES, CONSTANTS, calcCBM } = require('../utils/math');

/**
 * 품목 배열 전체 검사
 * 반환: { valid: bool, errors: [], warnings: [] }
 */
function validateItems(items) {
  const errors = [];
  const warnings = [];

  if (!Array.isArray(items) || items.length === 0) {
    errors.push('품목 목록이 비어있습니다.');
    return { valid: false, errors, warnings };
  }

  for (const item of items) {
    const { skuName, wMm, dMm, hMm, qty, weightKg } = item;

    // 컨테이너 최대 폭 초과 검사 (모든 타입 기준)
    const minContainerW = Math.min(...Object.values(CONTAINER_TYPES).map(c => c.innerW));
    const minContainerH = Math.min(...Object.values(CONTAINER_TYPES).map(c => c.innerH));
    const minContainerL = Math.min(...Object.values(CONTAINER_TYPES).map(c => c.innerL));

    const dims = [wMm, dMm, hMm].sort((a, b) => a - b); // 오름차순

    // 가장 작은 치수가 컨테이너 폭보다 크면 적재 불가
    if (dims[1] > minContainerW) {
      errors.push(`[${skuName}]: 폭(${dims[1]}mm)이 모든 컨테이너 내부폭(${minContainerW}mm)보다 큽니다. 적재 불가.`);
    }
    if (dims[0] > minContainerW) {
      errors.push(`[${skuName}]: 최소 치수(${dims[0]}mm)가 컨테이너 내부폭(${minContainerW}mm)보다 큽니다. 적재 불가.`);
    }
    if (Math.min(wMm, dMm, hMm) > minContainerH) {
      errors.push(`[${skuName}]: 최소 치수(${Math.min(wMm, dMm, hMm)}mm)가 컨테이너 높이(${minContainerH}mm)보다 큽니다. 적재 불가.`);
    }

    // 단품 CBM 경고 (매우 큰 품목)
    const singleCBM = calcCBM(wMm, dMm, hMm);
    if (singleCBM > 5) {
      warnings.push(`[${skuName}]: 단품 부피(${singleCBM.toFixed(2)} CBM)가 매우 큽니다. 적재 계획 확인 필요.`);
    }

    // 중량 경고
    if (weightKg > 1000) {
      warnings.push(`[${skuName}]: 단품 중량(${weightKg}kg)이 1톤 초과입니다. 중량물 처리 절차 확인 필요.`);
    }

    // 수량 경고
    if (qty > 10000) {
      warnings.push(`[${skuName}]: 수량(${qty}개)이 매우 많습니다. 확인 필요.`);
    }
  }

  // 전체 중량 검사
  const totalWeight = items.reduce((s, it) => s + it.weightKg * it.qty, 0);
  const maxContainerPayload = Math.max(...Object.values(CONTAINER_TYPES).map(c => c.maxPayload));
  if (totalWeight > maxContainerPayload * 10) {
    warnings.push(`전체 중량(${totalWeight.toFixed(0)}kg)이 매우 많습니다. 복수 컨테이너 또는 특수 운송 검토 필요.`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * 컨테이너 타입에 대한 아이템 적재 가능 여부 체크
 */
function checkItemFitability(item, containerType) {
  const c = CONTAINER_TYPES[containerType];
  if (!c) return { fits: false, reason: '알 수 없는 컨테이너 타입' };

  const { wMm, dMm, hMm } = item;
  const dims = [wMm, dMm, hMm].sort((a, b) => a - b);

  // 최소 치수가 컨테이너 폭 이하, 두 번째 치수가 컨테이너 폭 이하
  if (dims[0] > c.innerW) return { fits: false, reason: `최소 치수(${dims[0]}mm) > 컨테이너 폭(${c.innerW}mm)` };
  if (dims[1] > c.innerW && dims[1] > c.innerH) return { fits: false, reason: `치수가 컨테이너에 맞지 않음` };

  return { fits: true };
}

module.exports = { validateItems, checkItemFitability };
