'use strict';
// 컨테이너 타입/대수 추천 플래너

const { CONTAINER_TYPES, containerCBM, CONSTANTS } = require('../utils/math');
const { runPacking } = require('./packing');

const CONTAINER_TYPE_KEYS = ['20ft', '40ft', '40HC'];

/**
 * 모든 후보 플랜을 시뮬레이션하고 Top3 반환
 * @param {Array} items - 품목 배열
 * @returns {Object} { topPlans: [...], allPlans: [...] }
 */
function runPlanner(items) {
  const totalCBM = items.reduce((s, it) => {
    const { calcCBM } = require('../utils/math');
    return s + calcCBM(it.wMm, it.dMm, it.hMm) * it.qty;
  }, 0);

  const totalWeight = items.reduce((s, it) => s + it.weightKg * it.qty, 0);

  const candidates = [];

  for (const cType of CONTAINER_TYPE_KEYS) {
    const cCBM = containerCBM(cType);
    const cPayload = CONTAINER_TYPES[cType].maxPayload;

    // CBM 기반 최소 대수
    const minByVolume = Math.ceil(totalCBM / (cCBM * 0.85)); // 85% 효율 가정
    // 중량 기반 최소 대수
    const minByWeight = Math.ceil(totalWeight / cPayload);
    const minQty = Math.max(1, minByVolume, minByWeight);

    // 최소 대수 ~ 최소+2대까지 시도
    for (let qty = minQty; qty <= minQty + 2; qty++) {
      // SKU 배분 전략 3가지 시도
      const strategies = getDistributionStrategies(items, cType, qty);

      for (const strategy of strategies) {
        try {
          const planResult = simulatePlan(items, cType, qty, strategy);
          planResult.strategy = strategy.name;
          candidates.push(planResult);
        } catch (e) {
          // 시뮬레이션 실패 무시
        }
      }
    }
  }

  if (candidates.length === 0) {
    throw new Error('유효한 적재 플랜을 생성할 수 없습니다.');
  }

  // 점수 계산 및 정렬
  const scored = candidates.map(plan => ({
    ...plan,
    score: calcPlanScore(plan),
  })).sort((a, b) => b.score - a.score);

  // 중복 제거 (같은 타입/대수/전략)
  const seen = new Set();
  const unique = scored.filter(p => {
    const key = `${p.containerType}-${p.containerQty}-${p.strategy}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Top 3 선정: 추천, 비용절감형, 안정성우선형
  const top3 = selectTop3(unique);

  return {
    topPlans: top3,
    allPlans: unique.slice(0, 10),
    totalCBM: Math.round(totalCBM * 100) / 100,
    totalWeight: Math.round(totalWeight * 10) / 10,
  };
}

// ── SKU 배분 전략 ─────────────────────────────────────
function getDistributionStrategies(items, containerType, qty) {
  if (qty === 1) {
    return [{ name: '단일컨테이너', distributions: [items.map(it => ({ skuName: it.skuName, qty: it.qty }))] }];
  }

  const strategies = [];

  // 전략 1: 균등 배분 (수량 기준)
  strategies.push({
    name: '균등배분',
    distributions: distributeEvenly(items, qty),
  });

  // 전략 2: CBM 기준 균등 배분
  strategies.push({
    name: 'CBM균등배분',
    distributions: distributeByCBM(items, qty),
  });

  // 전략 3: SKU별 분리 (SKU가 여러 개면 컨테이너별 SKU 분리)
  if (items.length >= qty) {
    strategies.push({
      name: 'SKU분리배분',
      distributions: distributeBySKU(items, qty),
    });
  }

  return strategies;
}

/** 수량 균등 배분 */
function distributeEvenly(items, qty) {
  const distributions = Array.from({ length: qty }, () => []);
  for (const item of items) {
    const perContainer = Math.floor(item.qty / qty);
    const remainder = item.qty % qty;
    for (let i = 0; i < qty; i++) {
      const q = perContainer + (i < remainder ? 1 : 0);
      if (q > 0) distributions[i].push({ skuName: item.skuName, qty: q });
    }
  }
  return distributions;
}

/** CBM 기준 균등 배분 */
function distributeByCBM(items, qty) {
  const { calcCBM } = require('../utils/math');
  const distributions = Array.from({ length: qty }, () => []);
  const containerCBMs = new Array(qty).fill(0);

  // 부피 내림차순 정렬
  const sorted = [...items].sort((a, b) =>
    calcCBM(b.wMm, b.dMm, b.hMm) * b.qty - calcCBM(a.wMm, a.dMm, a.hMm) * a.qty
  );

  for (const item of sorted) {
    // 가장 CBM이 적은 컨테이너에 배분
    let remaining = item.qty;
    while (remaining > 0) {
      const minIdx = containerCBMs.indexOf(Math.min(...containerCBMs));
      const toPlace = Math.min(remaining, Math.max(1, Math.ceil(remaining / qty)));
      distributions[minIdx].push({ skuName: item.skuName, qty: toPlace });
      containerCBMs[minIdx] += calcCBM(item.wMm, item.dMm, item.hMm) * toPlace;
      remaining -= toPlace;
    }
  }

  return distributions;
}

/** SKU별 분리 배분 */
function distributeBySKU(items, qty) {
  const distributions = Array.from({ length: qty }, () => []);
  const itemsPerContainer = Math.ceil(items.length / qty);

  for (let i = 0; i < items.length; i++) {
    const cIdx = Math.min(Math.floor(i / itemsPerContainer), qty - 1);
    distributions[cIdx].push({ skuName: items[i].skuName, qty: items[i].qty });
  }

  return distributions;
}

// ── 플랜 시뮬레이션 ────────────────────────────────────
function simulatePlan(items, containerType, qty, strategy) {
  const containerResults = [];
  const skuMap = new Map(items.map(it => [it.skuName, it]));

  for (let ci = 0; ci < qty; ci++) {
    const dist = strategy.distributions[ci] || [];
    if (dist.length === 0) continue;

    // 이 컨테이너에 배치할 SKU 수량 맵
    const skuSubset = new Map(dist.map(d => [d.skuName, d.qty]));

    // 해당 SKU만 추출
    const containerItems = items.filter(it => skuSubset.has(it.skuName) && skuSubset.get(it.skuName) > 0);

    if (containerItems.length === 0) continue;

    const result = runPacking(containerItems, containerType, { skuSubset });
    containerResults.push({ containerIdx: ci + 1, ...result });
  }

  if (containerResults.length === 0) {
    throw new Error('유효한 컨테이너 결과 없음');
  }

  // 전체 통계 집계
  const totalPlaced = containerResults.reduce((s, r) => s + r.stats.placedCount, 0);
  const totalItems = items.reduce((s, it) => s + it.qty, 0);
  const avgUtilization = containerResults.reduce((s, r) => s + r.stats.utilization, 0) / containerResults.length;
  const avgFloorCoverage = containerResults.reduce((s, r) => s + r.stats.floorCoverage, 0) / containerResults.length;
  const avgSupportRatio = containerResults.reduce((s, r) => s + r.stats.avgSupportRatio, 0) / containerResults.length;
  const maxFrontRatio = Math.max(...containerResults.map(r => r.frontRatio));
  const totalUnplaced = containerResults.reduce((s, r) => s + r.unplaced.length, 0);

  return {
    containerType,
    containerQty: containerResults.length,
    containerResults,
    stats: {
      avgUtilization: Math.round(avgUtilization * 10) / 10,
      avgFloorCoverage: Math.round(avgFloorCoverage * 10) / 10,
      avgSupportRatio: Math.round(avgSupportRatio * 10) / 10,
      totalPlaced,
      totalItems,
      completionRate: Math.round(totalPlaced / totalItems * 1000) / 10,
      maxFrontRatio: Math.round(maxFrontRatio * 10) / 10,
      unplacedCount: totalUnplaced,
    },
    warnings: containerResults.flatMap(r => r.warnings.map(w => `컨테이너${r.containerIdx}: ${w}`)),
  };
}

// ── 플랜 점수 계산 ─────────────────────────────────────
function calcPlanScore(plan) {
  const s = plan.stats;
  let score = 0;

  // 1. 적재율 (0~100 → 0~30점)
  score += (s.avgUtilization / 100) * 30;

  // 2. 바닥 커버리지 (0~100 → 0~15점)
  score += (s.avgFloorCoverage / 100) * 15;

  // 3. 안정성 (지지율, 0~100 → 0~15점)
  score += (s.avgSupportRatio / 100) * 15;

  // 4. 완적률 패널티 (미적재 품목 있으면 감점)
  score -= (s.unplacedCount / Math.max(s.totalItems, 1)) * 30;

  // 5. 대수 패널티 (많을수록 감점)
  score -= (plan.containerQty - 1) * 5;

  // 6. SKU 분할 패널티 (분산 배치 시 감점)
  // 전략별 패널티
  if (plan.strategy === 'SKU분리배분') score += 2; // 관리 용이성 보너스
  if (plan.strategy === 'CBM균등배분') score += 1;

  // 7. CoG 패널티 (전반부 과부하)
  if (s.maxFrontRatio > CONSTANTS.FRONT_WEIGHT_MAX * 100) {
    score -= (s.maxFrontRatio - CONSTANTS.FRONT_WEIGHT_MAX * 100) * 0.5;
  }

  // 8. 중량 불균형 패널티
  if (s.maxFrontRatio > 70) score -= 10;

  return Math.round(score * 100) / 100;
}

// ── Top3 선정 ────────────────────────────────────────
function selectTop3(plans) {
  if (plans.length === 0) return [];

  const top3 = [];

  // 1위: 최고 점수 (추천 플랜)
  const best = plans[0];
  top3.push({ ...best, rank: 1, rankLabel: '추천 플랜', rankReason: '적재율, 안정성, 완적률 종합 최우수' });

  // 2위: 비용절감형 (가장 적은 대수, 또는 가장 작은 컨테이너)
  const costEfficient = plans.find(p =>
    p !== best &&
    (p.containerQty < best.containerQty ||
     (p.containerQty === best.containerQty && containerSize(p.containerType) < containerSize(best.containerType)))
  ) || plans.find(p => p !== best);

  if (costEfficient) {
    top3.push({ ...costEfficient, rank: 2, rankLabel: '비용 절감형', rankReason: '운임 최소화를 위한 최적 대수/타입 선택' });
  }

  // 3위: 안정성 우선형 (지지율 최고, 전반부 중량 비율 최저)
  const safest = plans.find(p =>
    p !== best && p !== costEfficient &&
    (p.stats.avgSupportRatio > best.stats.avgSupportRatio ||
     p.stats.maxFrontRatio < best.stats.maxFrontRatio)
  ) || plans.find(p => p !== best && p !== costEfficient);

  if (safest) {
    top3.push({ ...safest, rank: 3, rankLabel: '안정성 우선형', rankReason: '화물 안전성 및 중량 균형 최적화' });
  }

  return top3;
}

function containerSize(type) {
  const sizes = { '20ft': 1, '40ft': 2, '40HC': 3 };
  return sizes[type] || 0;
}

module.exports = { runPlanner };
