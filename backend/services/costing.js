'use strict';
// 비용/협상 계산 서비스

const { generateNegotiationPoints } = require('./explain');

/**
 * 운임 비용 계산
 * @param {Object} input - 비용 입력 파라미터
 * @param {Object} planInfo - 플랜 정보 (컨테이너 타입/대수/적재율)
 * @param {Array} comparePlans - 비교 플랜 비용 배열
 */
function calculateCost(input, planInfo, comparePlans = []) {
  const {
    freightPerContainer = 0, // 컨테이너당 기본 운임 (USD)
    thc = 0,                 // 터미널 처리 비용 (USD)
    docFee = 0,              // 문서비 (USD)
    bafPercent = 0,          // BAF 비율 (%)
    cafPercent = 0,          // CAF 비율 (%)
    inlandTransport = 0,     // 내륙운송비 (USD)
    insurancePercent = 0,    // 보험료 비율 (화물가치 대비 %)
    cargoValue = 0,          // 화물 가치 (USD)
    riskPercent = 0,         // 리스크 비용 비율 (%)
    currency = 'USD',
  } = input;

  const qty = planInfo.containerQty || 1;
  const totalCBM = planInfo.totalCBM || 0;
  const totalWeight = planInfo.totalWeight || 0;

  // 기본 운임
  const baseFreight = freightPerContainer * qty;

  // 부가 운임
  const baf = baseFreight * (bafPercent / 100);
  const caf = baseFreight * (cafPercent / 100);

  // 보험료
  const insurance = cargoValue * (insurancePercent / 100);

  // 소계
  const subtotal = baseFreight + baf + caf + thc + docFee + inlandTransport + insurance;

  // 리스크 비용
  const riskCost = subtotal * (riskPercent / 100);

  // 총비용
  const total = subtotal + riskCost;

  // 단위 비용
  const perCBM = totalCBM > 0 ? total / totalCBM : 0;
  const perKg = totalWeight > 0 ? total / totalWeight : 0;

  const result = {
    containerType: planInfo.containerType,
    containerQty: qty,
    currency,

    // 비용 분해
    breakdown: {
      baseFreight: round(baseFreight),
      baf: round(baf),
      caf: round(caf),
      thc: round(thc),
      docFee: round(docFee),
      inlandTransport: round(inlandTransport),
      insurance: round(insurance),
      subtotal: round(subtotal),
      riskCost: round(riskCost),
    },

    // 합계
    total: round(total),
    totalWithRisk: round(total),
    subtotalWithoutRisk: round(subtotal),

    // 단위 비용
    perCBM: round(perCBM, 4),
    perKg: round(perKg, 4),
    perContainer: round(total / qty),

    // 메타
    totalCBM,
    totalWeight,
    riskRatio: riskPercent / 100,
    utilization: planInfo.utilization || 0,
  };

  // 대안 비교
  if (comparePlans.length > 0) {
    result.comparisons = comparePlans.map(cp => {
      const cpTotal = calcSimpleCost(input, cp);
      return {
        containerType: cp.containerType,
        containerQty: cp.containerQty,
        total: round(cpTotal),
        diff: round(cpTotal - total),
        diffPercent: round((cpTotal - total) / total * 100),
      };
    });
    result.cheapestAlternative = result.comparisons.sort((a, b) => a.total - b.total)[0] || null;
  }

  // 협상 포인트 생성
  result.negotiationPoints = generateNegotiationPoints(result, result.comparisons || []);

  return result;
}

/** 간단 비용 계산 (비교용) */
function calcSimpleCost(input, planInfo) {
  const { freightPerContainer = 0, thc = 0, docFee = 0,
          bafPercent = 0, cafPercent = 0, inlandTransport = 0,
          insurancePercent = 0, cargoValue = 0, riskPercent = 0 } = input;

  const qty = planInfo.containerQty || 1;
  const baseFreight = freightPerContainer * qty;
  const baf = baseFreight * (bafPercent / 100);
  const caf = baseFreight * (cafPercent / 100);
  const insurance = cargoValue * (insurancePercent / 100);
  const subtotal = baseFreight + baf + caf + thc + docFee + inlandTransport + insurance;
  return subtotal * (1 + riskPercent / 100);
}

function round(v, n = 2) {
  const f = Math.pow(10, n);
  return Math.round(v * f) / f;
}

module.exports = { calculateCost };
