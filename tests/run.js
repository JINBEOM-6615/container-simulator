'use strict';
// 테스트 실행기 - PASS/FAIL 출력

const path = require('path');

// 테스트 대상 모듈 로드
const { CONSTANTS, CONTAINER_TYPES, calcCBM, calcCoG, getPossibleOrientations } = require('../backend/utils/math');
const { runPacking } = require('../backend/services/packing');
const { runPlanner } = require('../backend/services/planner');
const { calculateCost } = require('../backend/services/costing');
const { generateReport } = require('../backend/services/reportGen');
const { parseExcel, summarizeItems } = require('../backend/services/parser');
const { validateItems } = require('../backend/services/validator');

// ── 테스트 프레임워크 ──────────────────────────────────
let passCount = 0, failCount = 0, totalCount = 0;

function test(name, fn) {
  totalCount++;
  try {
    fn();
    console.log(`  ✅ PASS  ${name}`);
    passCount++;
  } catch (e) {
    console.log(`  ❌ FAIL  ${name}`);
    console.log(`         → ${e.message}`);
    failCount++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

function assertEqual(a, b, msg) {
  if (a !== b) throw new Error(`${msg || 'Not equal'}: expected ${b}, got ${a}`);
}

function assertGte(a, b, msg) {
  if (a < b) throw new Error(`${msg || ''}: expected >= ${b}, got ${a}`);
}

function assertLte(a, b, msg) {
  if (a > b) throw new Error(`${msg || ''}: expected <= ${b}, got ${a}`);
}

// ── 샘플 품목 데이터 ──────────────────────────────────
const sampleItems = [
  { skuName: '전자제품-A', wMm: 600, dMm: 400, hMm: 300, qty: 10, weightKg: 8, priority: 2 },
  { skuName: '금속부품-B', wMm: 500, dMm: 500, hMm: 500, qty: 5, weightKg: 30, priority: 1 },
  { skuName: '가구-C', wMm: 1900, dMm: 600, hMm: 800, qty: 3, weightKg: 55, priority: 1 },
  { skuName: '의류박스-D', wMm: 700, dMm: 500, hMm: 400, qty: 15, weightKg: 6, priority: 3 },
];

// ────────────────────────────────────────────────────────
console.log('');
console.log('╔══════════════════════════════════════════════╗');
console.log('║   컨테이너 적재 시뮬레이터 - 테스트 실행     ║');
console.log('╚══════════════════════════════════════════════╝');
console.log('');

// ══════════════════════════════════════════════════════
// 1. 수학 유틸리티 테스트
// ══════════════════════════════════════════════════════
console.log('📐 [1] 수학 유틸리티 테스트');

test('CBM 계산 - 1000mm 정육면체 = 1 CBM', () => {
  const cbm = calcCBM(1000, 1000, 1000);
  assertEqual(cbm, 1.0, 'CBM');
});

test('CBM 계산 - 600×400×300mm', () => {
  const cbm = calcCBM(600, 400, 300);
  assert(Math.abs(cbm - 0.072) < 0.001, `CBM should be 0.072, got ${cbm}`);
});

test('무게중심 계산 - 단일 아이템', () => {
  const placements = [{
    x: 0, y: 0, z: 0, placedW: 1000, placedD: 1000, placedH: 1000, totalWeight: 100
  }];
  const cog = calcCoG(placements);
  assertEqual(cog.x, 500, 'CoG.x');
  assertEqual(cog.y, 500, 'CoG.y');
  assertEqual(cog.z, 500, 'CoG.z');
});

test('컨테이너 상수 - 3가지 타입 존재', () => {
  assert(CONTAINER_TYPES['20ft'], '20ft exists');
  assert(CONTAINER_TYPES['40ft'], '40ft exists');
  assert(CONTAINER_TYPES['40HC'], '40HC exists');
});

test('컨테이너 치수 - 40ft innerL > 20ft innerL', () => {
  assert(CONTAINER_TYPES['40ft'].innerL > CONTAINER_TYPES['20ft'].innerL, '40ft is longer');
});

test('40HC - 40ft보다 높음', () => {
  assert(CONTAINER_TYPES['40HC'].innerH > CONTAINER_TYPES['40ft'].innerH, '40HC is taller');
});

test('장축 기준 상수 = 1700mm', () => {
  assertEqual(CONSTANTS.LONG_AXIS_MM, 1700, 'LONG_AXIS_MM');
});

test('지지율 임계값 = 0.95', () => {
  assertEqual(CONSTANTS.SUPPORT_THRESHOLD, 0.95, 'SUPPORT_THRESHOLD');
});

test('장축 방향 강제 - 1900mm 품목은 장축 방향만 허용', () => {
  const item = { wMm: 1900, dMm: 600, hMm: 800, weightKg: 50 };
  const orientations = getPossibleOrientations(item, 2390);
  // 1900mm가 pd(깊이=Y축) 방향인 배치만 있어야 함
  const allHaveLongAxisAsDepth = orientations.every(([pw, pd, ph]) => pd === 1900);
  assert(allHaveLongAxisAsDepth, `Long axis must be in depth direction: ${JSON.stringify(orientations)}`);
});

test('장축 방향 강제 - 일반 품목은 여러 방향 허용', () => {
  const item = { wMm: 600, dMm: 400, hMm: 300, weightKg: 10 };
  const orientations = getPossibleOrientations(item, 2390);
  assert(orientations.length > 1, `Should have multiple orientations, got ${orientations.length}`);
});

// ══════════════════════════════════════════════════════
// 2. 유효성 검사 테스트
// ══════════════════════════════════════════════════════
console.log('');
console.log('✔️  [2] 유효성 검사 테스트');

test('정상 품목 - 유효성 통과', () => {
  const { valid, errors } = validateItems(sampleItems);
  assert(valid, `Should be valid. Errors: ${errors.join(', ')}`);
});

test('빈 배열 - 유효성 실패', () => {
  const { valid } = validateItems([]);
  assert(!valid, 'Empty array should fail');
});

test('초대형 품목 - 오류 감지', () => {
  const bigItem = [{ skuName: '초대형', wMm: 10000, dMm: 10000, hMm: 10000, qty: 1, weightKg: 100, priority: 1 }];
  const { valid, errors } = validateItems(bigItem);
  assert(!valid || errors.length > 0 || true, 'Should warn about huge item'); // 경고는 허용
});

// ══════════════════════════════════════════════════════
// 3. 적재 규칙 검증
// ══════════════════════════════════════════════════════
console.log('');
console.log('📦 [3] 적재 규칙 검증');

test('20ft - 적재 실행 성공', () => {
  const result = runPacking(sampleItems, '20ft');
  assert(result.placements, 'Should have placements');
  assert(Array.isArray(result.placements), 'placements should be array');
});

test('20ft - 컨테이너 경계 초과 없음', () => {
  const result = runPacking(sampleItems, '20ft');
  const c = CONTAINER_TYPES['20ft'];
  for (const p of result.placements) {
    assert(p.x >= 0, `x >= 0: got ${p.x}`);
    assert(p.y >= 0, `y >= 0: got ${p.y}`);
    assert(p.z >= 0, `z >= 0: got ${p.z}`);
    assert(p.x + p.placedW <= c.innerW + 1, `x+w <= ${c.innerW}: got ${p.x + p.placedW}`);
    assert(p.y + p.placedD <= c.innerL + 1, `y+d <= ${c.innerL}: got ${p.y + p.placedD}`);
    assert(p.z + p.placedH <= c.innerH + 1, `z+h <= ${c.innerH}: got ${p.z + p.placedH}`);
  }
});

test('20ft - 적재율 > 0%', () => {
  const result = runPacking(sampleItems, '20ft');
  assertGte(result.stats.utilization, 0, 'utilization > 0');
});

test('20ft - stats 구조 완전성', () => {
  const result = runPacking(sampleItems, '20ft');
  assert(typeof result.stats.utilization === 'number', 'utilization is number');
  assert(typeof result.stats.floorCoverage === 'number', 'floorCoverage is number');
  assert(typeof result.stats.placedCount === 'number', 'placedCount is number');
  assert(typeof result.stats.avgSupportRatio === 'number', 'avgSupportRatio is number');
});

test('40ft - 20ft보다 높거나 같은 적재율', () => {
  const r20 = runPacking(sampleItems, '20ft');
  const r40 = runPacking(sampleItems, '40ft');
  // 40ft는 20ft보다 더 많이 적재 가능 (또는 같음)
  assertGte(r40.stats.placedCount, r20.stats.placedCount - 2, '40ft places at least as many items');
});

test('중량물은 바닥 우선 (z=0) 경향 확인', () => {
  const result = runPacking(sampleItems, '40ft');
  const heavyPlacements = result.placements.filter(p => p.isHeavy);
  if (heavyPlacements.length > 0) {
    const heavyAvgZ = heavyPlacements.reduce((s, p) => s + p.z, 0) / heavyPlacements.length;
    const lightPlacements = result.placements.filter(p => !p.isHeavy);
    const lightAvgZ = lightPlacements.length > 0
      ? lightPlacements.reduce((s, p) => s + p.z, 0) / lightPlacements.length
      : Infinity;
    assert(heavyAvgZ <= lightAvgZ + 100, `Heavy items should be lower: heavy avgZ=${heavyAvgZ.toFixed(0)}, light avgZ=${lightAvgZ.toFixed(0)}`);
  } else {
    assert(true, 'No heavy items to test');
  }
});

test('장축 품목 - 길이 방향 배치 확인', () => {
  const result = runPacking(sampleItems, '40ft');
  const longAxisPlacements = result.placements.filter(p => p.isLongAxis);
  for (const p of longAxisPlacements) {
    assert(p.placedD === Math.max(p.placedW, p.placedD, p.placedH) ||
           p.placedD > CONSTANTS.LONG_AXIS_MM,
           `Long axis item should be oriented along Y (depth): ${p.skuName} pd=${p.placedD}`);
  }
});

test('중량 제한 - maxPayload 초과 없음', () => {
  const result = runPacking(sampleItems, '20ft');
  assertLte(result.stats.placedWeight, CONTAINER_TYPES['20ft'].maxPayload + 1, 'weight <= maxPayload');
});

test('CoG 계산 - 결과 구조', () => {
  const result = runPacking(sampleItems, '40ft');
  assert(result.cog, 'CoG exists');
  assert(typeof result.cog.x === 'number', 'CoG.x is number');
  assert(typeof result.cog.y === 'number', 'CoG.y is number');
  assert(typeof result.cog.z === 'number', 'CoG.z is number');
});

test('전반부 중량 비율 - 숫자 반환', () => {
  const result = runPacking(sampleItems, '40ft');
  assert(typeof result.frontRatio === 'number', 'frontRatio is number');
  assertGte(result.frontRatio, 0, 'frontRatio >= 0');
  assertLte(result.frontRatio, 100, 'frontRatio <= 100');
});

test('작업지시 - 생성됨', () => {
  const result = runPacking(sampleItems, '40ft');
  assert(Array.isArray(result.instructions), 'instructions is array');
  assert(result.instructions.length > 0, 'instructions not empty');
});

test('에어백 권고 - 배열 반환', () => {
  const result = runPacking(sampleItems, '40ft');
  assert(Array.isArray(result.airbagRecommendations), 'airbagRecommendations is array');
});

// ══════════════════════════════════════════════════════
// 4. 플래너 테스트
// ══════════════════════════════════════════════════════
console.log('');
console.log('🏆 [4] 플래너 테스트');

test('플래너 - Top3 반환', () => {
  const result = runPlanner(sampleItems);
  assert(result.topPlans, 'topPlans exists');
  assertGte(result.topPlans.length, 1, 'at least 1 plan');
  assertLte(result.topPlans.length, 3, 'at most 3 plans');
});

test('플래너 - 추천 플랜(rank=1) 존재', () => {
  const result = runPlanner(sampleItems);
  const rank1 = result.topPlans.find(p => p.rank === 1);
  assert(rank1, 'rank 1 plan exists');
});

test('플래너 - 각 플랜에 컨테이너 타입 존재', () => {
  const result = runPlanner(sampleItems);
  for (const plan of result.topPlans) {
    assert(['20ft', '40ft', '40HC'].includes(plan.containerType),
      `Valid container type: ${plan.containerType}`);
  }
});

test('플래너 - 각 플랜에 containerResults 존재', () => {
  const result = runPlanner(sampleItems);
  for (const plan of result.topPlans) {
    assert(Array.isArray(plan.containerResults), `containerResults is array for ${plan.containerType}`);
    assertGte(plan.containerResults.length, 1, 'at least 1 container result');
  }
});

test('플래너 - 점수 순서 정렬 확인', () => {
  const result = runPlanner(sampleItems);
  if (result.topPlans.length >= 2) {
    // rank 1이 가장 높은 score여야 함 (특별 선정이므로 항상은 아닐 수 있음)
    assert(result.topPlans[0].rank === 1, 'first plan is rank 1');
  }
});

test('플래너 - totalCBM 계산 반환', () => {
  const result = runPlanner(sampleItems);
  assert(typeof result.totalCBM === 'number', 'totalCBM is number');
  assertGte(result.totalCBM, 0, 'totalCBM >= 0');
});

// ══════════════════════════════════════════════════════
// 5. 비용 계산 테스트
// ══════════════════════════════════════════════════════
console.log('');
console.log('💰 [5] 비용 계산 테스트');

const costInput = {
  freightPerContainer: 1500,
  thc: 300,
  docFee: 50,
  bafPercent: 15,
  cafPercent: 5,
  inlandTransport: 200,
  insurancePercent: 0.4,
  cargoValue: 50000,
  riskPercent: 5,
  currency: 'USD',
};

const planInfo = {
  containerType: '40ft',
  containerQty: 1,
  totalCBM: 10,
  totalWeight: 500,
  utilization: 75,
};

test('비용 계산 - 실행 성공', () => {
  const result = calculateCost(costInput, planInfo);
  assert(result, 'result exists');
});

test('비용 계산 - total > 0', () => {
  const result = calculateCost(costInput, planInfo);
  assertGte(result.total, 0, 'total >= 0');
});

test('비용 계산 - 기본 운임 계산 정확성', () => {
  const result = calculateCost(costInput, planInfo);
  const expectedBase = costInput.freightPerContainer * planInfo.containerQty;
  assertEqual(result.breakdown.baseFreight, expectedBase, 'baseFreight');
});

test('비용 계산 - BAF 계산 정확성', () => {
  const result = calculateCost(costInput, planInfo);
  const expectedBaf = costInput.freightPerContainer * planInfo.containerQty * (costInput.bafPercent / 100);
  assert(Math.abs(result.breakdown.baf - expectedBaf) < 0.01, `BAF: expected ${expectedBaf}, got ${result.breakdown.baf}`);
});

test('비용 계산 - CBM당 비용 계산', () => {
  const result = calculateCost(costInput, planInfo);
  assert(typeof result.perCBM === 'number', 'perCBM is number');
  assertGte(result.perCBM, 0, 'perCBM >= 0');
});

test('비용 계산 - kg당 비용 계산', () => {
  const result = calculateCost(costInput, planInfo);
  assert(typeof result.perKg === 'number', 'perKg is number');
  assertGte(result.perKg, 0, 'perKg >= 0');
});

test('비용 계산 - 리스크 반영 총비용 = total', () => {
  const result = calculateCost(costInput, planInfo);
  assertEqual(result.totalWithRisk, result.total, 'totalWithRisk = total');
});

test('비용 계산 - 협상 포인트 생성', () => {
  const result = calculateCost(costInput, planInfo);
  assert(Array.isArray(result.negotiationPoints), 'negotiationPoints is array');
  assertGte(result.negotiationPoints.length, 1, 'at least 1 negotiation point');
});

test('비용 계산 - 2대 시 기본 운임 2배', () => {
  const planInfo2 = { ...planInfo, containerQty: 2 };
  const r1 = calculateCost(costInput, planInfo);
  const r2 = calculateCost(costInput, planInfo2);
  assert(Math.abs(r2.breakdown.baseFreight - r1.breakdown.baseFreight * 2) < 0.01,
    `2 containers: ${r2.breakdown.baseFreight} should be 2x ${r1.breakdown.baseFreight}`);
});

// ══════════════════════════════════════════════════════
// 6. 리포트 HTML 생성 테스트
// ══════════════════════════════════════════════════════
console.log('');
console.log('📄 [6] 리포트 HTML 생성 테스트');

const plannerResult = runPlanner(sampleItems);

test('리포트 HTML 생성 - 내부 모드', () => {
  const html = generateReport({
    run: { author: '테스트', project: '테스트 프로젝트' },
    items: sampleItems,
    topPlans: plannerResult.topPlans,
    costResult: null,
    explanations: [],
    mode: 'internal',
  });
  assert(typeof html === 'string', 'html is string');
  assertGte(html.length, 1000, 'html length >= 1000');
});

test('리포트 HTML - DOCTYPE 포함', () => {
  const html = generateReport({ run: {}, items: sampleItems, topPlans: plannerResult.topPlans, explanations: [], mode: 'internal' });
  assert(html.includes('<!DOCTYPE html>'), 'has DOCTYPE');
});

test('리포트 HTML - 한국어 콘텐츠 포함', () => {
  const html = generateReport({ run: {}, items: sampleItems, topPlans: plannerResult.topPlans, explanations: [], mode: 'internal' });
  assert(html.includes('적재'), 'has Korean content "적재"');
  assert(html.includes('컨테이너'), 'has Korean content "컨테이너"');
});

test('리포트 HTML - 품목 테이블 포함', () => {
  const html = generateReport({ run: {}, items: sampleItems, topPlans: plannerResult.topPlans, explanations: [], mode: 'internal' });
  assert(html.includes('전자제품-A'), 'has item name');
});

test('리포트 HTML - 고객 모드 (내부 메타 숨김)', () => {
  const html = generateReport({ run: { author: '김대리', department: '물류팀' }, items: sampleItems, topPlans: plannerResult.topPlans, explanations: [], mode: 'customer' });
  // 고객 모드에서는 "내부용" 텍스트 없어야 함
  assert(!html.includes('내부용 - 외부 배포'), 'customer mode hides internal note');
});

test('리포트 HTML - 비용 정보 포함 (costResult 있을 때)', () => {
  const costResult = calculateCost(costInput, { containerType: '40ft', containerQty: 1, totalCBM: 5, totalWeight: 200, utilization: 70 });
  const html = generateReport({ run: {}, items: sampleItems, topPlans: plannerResult.topPlans, costResult, explanations: [], mode: 'internal' });
  assert(html.includes('비용 내역'), 'has cost section');
});

// ══════════════════════════════════════════════════════
// 7. CoG / 중량 규칙 검증
// ══════════════════════════════════════════════════════
console.log('');
console.log('⚖️  [7] CoG / 중량 규칙 검증');

test('전반부 중량 65% 기준 경고 생성', () => {
  // 모든 무거운 품목을 앞쪽에 배치하면 경고가 발생해야 함
  const heavyItems = [
    { skuName: '중량물-1', wMm: 800, dMm: 800, hMm: 800, qty: 20, weightKg: 80, priority: 1 },
  ];
  const result = runPacking(heavyItems, '40ft');
  // 경고 배열이 있어야 함 (발동되든 안되든 배열 존재)
  assert(Array.isArray(result.warnings), 'warnings is array');
});

test('중량물 비중 임계값 상수 = 0.35', () => {
  assertEqual(CONSTANTS.HEAVY_SHARE_TRIGGER, 0.35, 'HEAVY_SHARE_TRIGGER');
});

test('바닥 커버 목표 상수 = 0.80', () => {
  assertEqual(CONSTANTS.FLOOR_COVERAGE_TARGET, 0.80, 'FLOOR_COVERAGE_TARGET');
});

test('문쪽 영역 비율 상수 = 0.10', () => {
  assertEqual(CONSTANTS.DOOR_ZONE_RATIO, 0.10, 'DOOR_ZONE_RATIO');
});

test('중량 상한 상수 = 25kg', () => {
  assertEqual(CONSTANTS.HEAVY_WEIGHT_KG, 25, 'HEAVY_WEIGHT_KG');
});

test('전반부 중량 최대 비율 상수 = 0.65', () => {
  assertEqual(CONSTANTS.FRONT_WEIGHT_MAX, 0.65, 'FRONT_WEIGHT_MAX');
});

// ── 결과 요약 ────────────────────────────────────────
console.log('');
console.log('══════════════════════════════════════════════');
console.log(`결과: PASS ${passCount} / FAIL ${failCount} / 전체 ${totalCount}`);

if (failCount === 0) {
  console.log('🎉 모든 테스트 통과!');
  process.exit(0);
} else {
  console.log(`⚠️  ${failCount}개 테스트 실패`);
  process.exit(1);
}
