'use strict';
// 설명 엔진 - 고객/내부 모드별 한국어 설명 생성

const { CONSTANTS, CONTAINER_TYPES } = require('../utils/math');

/**
 * 플랜에 대한 설명 생성
 * @param {Object} plan - 플랜 결과
 * @param {Object} items - 품목 배열
 * @param {string} mode - 'internal' | 'customer'
 */
function generateExplanation(plan, items, mode = 'internal') {
  const sections = [];

  sections.push(explainContainerChoice(plan, items, mode));
  sections.push(explainLoadingRules(plan, items, mode));
  sections.push(explainStability(plan, mode));
  sections.push(explainCostSummary(plan, mode));

  return sections;
}

// ── 컨테이너 선택 이유 ─────────────────────────────────
function explainContainerChoice(plan, items, mode) {
  const ct = CONTAINER_TYPES[plan.containerType];
  const s = plan.stats;

  const totalCBM = items.reduce((sum, it) => {
    const { calcCBM } = require('../utils/math');
    return sum + calcCBM(it.wMm, it.dMm, it.hMm) * it.qty;
  }, 0).toFixed(2);

  const totalWeight = items.reduce((sum, it) => sum + it.weightKg * it.qty, 0).toFixed(0);

  if (mode === 'customer') {
    return {
      title: '컨테이너 선택 이유',
      content: [
        `총 화물 부피 ${totalCBM} CBM, 중량 ${totalWeight}kg를 기준으로 분석한 결과,`,
        `${ct.label}(${plan.containerType}) ${plan.containerQty}대가 가장 적합한 선택입니다.`,
        `이 구성으로 화물의 ${s.avgUtilization}%를 효율적으로 수납할 수 있습니다.`,
        plan.containerQty > 1
          ? `복수 컨테이너 사용으로 화물 안전성과 하역 효율을 동시에 확보합니다.`
          : `단일 컨테이너로 운송 비용을 최소화합니다.`,
      ].join(' '),
    };
  }

  // 내부 모드: 상세 수치 포함
  return {
    title: '컨테이너 선택 근거 (내부)',
    content: [
      `▸ 입력: 총 ${totalCBM} CBM / ${totalWeight}kg / SKU ${items.length}종`,
      `▸ 선택: ${plan.containerType} × ${plan.containerQty}대`,
      `  - 컨테이너 내부: ${ct.innerW}×${ct.innerL}×${ct.innerH}mm`,
      `  - 컨테이너 CBM: ${(ct.innerW * ct.innerL * ct.innerH / 1e9).toFixed(2)} CBM × ${plan.containerQty} = ${((ct.innerW * ct.innerL * ct.innerH / 1e9) * plan.containerQty).toFixed(2)} CBM`,
      `▸ 적재율: ${s.avgUtilization}% (목표: 80%+)`,
      `▸ 바닥 커버리지: ${s.avgFloorCoverage}% (목표: ${CONSTANTS.FLOOR_COVERAGE_TARGET * 100}%+)`,
      `▸ 미적재: ${s.unplacedCount}개 (완적률: ${s.completionRate}%)`,
      `▸ 전략: ${plan.strategy}`,
    ].join('\n'),
  };
}

// ── 적재 규칙 적용 설명 ────────────────────────────────
function explainLoadingRules(plan, items, mode) {
  const rulesFired = [];
  const details = [];

  // 장축 규칙 발동 여부
  const longAxisItems = items.filter(it => Math.max(it.wMm, it.dMm, it.hMm) > CONSTANTS.LONG_AXIS_MM);
  if (longAxisItems.length > 0) {
    rulesFired.push('장축 규칙');
    if (mode === 'internal') {
      details.push(`장축 규칙 발동: ${longAxisItems.map(it => it.skuName).join(', ')} - 최대 치수 > ${CONSTANTS.LONG_AXIS_MM}mm → 컨테이너 길이 방향 강제 배치`);
    } else {
      details.push(`일부 대형 화물은 컨테이너 길이 방향으로만 적재하여 안전성을 확보합니다.`);
    }
  }

  // 중량물 바닥 우선 규칙
  const heavyItems = items.filter(it => it.weightKg > CONSTANTS.HEAVY_WEIGHT_KG);
  if (heavyItems.length > 0) {
    rulesFired.push('중량물 바닥 우선');
    const heavyTotalQty = heavyItems.reduce((s, it) => s + it.qty, 0);
    const totalQty = items.reduce((s, it) => s + it.qty, 0);
    const heavyShare = (heavyTotalQty / totalQty * 100).toFixed(1);

    if (mode === 'internal') {
      details.push(`중량물 바닥 우선: ${heavyItems.length}종 SKU, ${heavyTotalQty}개(${heavyShare}%) - 단품 중량 > ${CONSTANTS.HEAVY_WEIGHT_KG}kg → 바닥 레이어 우선 배치`);
      if (parseFloat(heavyShare) > CONSTANTS.HEAVY_SHARE_TRIGGER * 100) {
        details.push(`⚠️ 중량물 비중 ${heavyShare}% > ${CONSTANTS.HEAVY_SHARE_TRIGGER * 100}% → 전반부 중량 집중 위험 모니터링`);
      }
    } else {
      details.push(`무거운 화물(${heavyTotalQty}개)을 바닥에 배치하여 무게중심을 낮추고 전도 위험을 줄입니다.`);
    }
  }

  // CoG/전반부 중량 경고
  const frontRatio = plan.stats?.maxFrontRatio || 0;
  if (frontRatio > CONSTANTS.FRONT_WEIGHT_MAX * 100) {
    rulesFired.push('전반부 중량 경고');
    if (mode === 'internal') {
      details.push(`⚠️ 전반부 중량 비율 ${frontRatio}% > 기준 ${CONSTANTS.FRONT_WEIGHT_MAX * 100}% - 재배치 검토`);
    } else {
      details.push(`화물 분산 배치로 운송 안전성을 확보합니다.`);
    }
  }

  if (details.length === 0) {
    details.push(mode === 'customer' ? '표준 적재 규칙이 적용되었습니다.' : '장축/중량 특이사항 없음. 표준 규칙 적용.');
  }

  return {
    title: '적재 규칙 적용',
    rulesFired,
    content: details.join('\n'),
  };
}

// ── 안정성 분석 ────────────────────────────────────────
function explainStability(plan, mode) {
  const s = plan.stats;
  const frontRatio = s?.maxFrontRatio || 0;
  const supportRatio = s?.avgSupportRatio || 100;

  // 안정성 등급 결정
  let grade = 'A';
  let gradeLabel = '최우수';
  if (supportRatio < 80 || frontRatio > 70) { grade = 'C'; gradeLabel = '주의 필요'; }
  else if (supportRatio < 90 || frontRatio > 60) { grade = 'B'; gradeLabel = '양호'; }

  if (mode === 'customer') {
    return {
      title: '안전성 분석',
      grade,
      gradeLabel,
      content: [
        `안전성 등급: ${grade}등급 (${gradeLabel})`,
        `✓ 화물의 ${supportRatio}%가 충분히 지지된 상태로 적재됩니다.`,
        frontRatio <= CONSTANTS.FRONT_WEIGHT_MAX * 100
          ? `✓ 무게 분포가 균형적으로 유지됩니다.`
          : `△ 전방 하중 집중이 있어 운전 시 주의가 필요합니다.`,
        `✓ 에어백 권고사항을 준수하면 해상 진동에도 안전합니다.`,
      ].join('\n'),
    };
  }

  return {
    title: '안정성 분석 (내부)',
    grade,
    gradeLabel,
    content: [
      `▸ 안정성 등급: ${grade} (${gradeLabel})`,
      `▸ 평균 지지율: ${supportRatio}% (기준: ${CONSTANTS.SUPPORT_THRESHOLD * 100}%+)`,
      `▸ 전반부 중량 비율: ${frontRatio}% (기준: ${CONSTANTS.FRONT_WEIGHT_MAX * 100}% 이하)`,
      `▸ 바닥 커버리지: ${s?.avgFloorCoverage || 0}% (목표: ${CONSTANTS.FLOOR_COVERAGE_TARGET * 100}%+)`,
      grade !== 'A' ? `⚠️ 안정성 개선 필요: 중량 재배분 또는 추가 컨테이너 검토` : `✓ 모든 안정성 기준 충족`,
    ].join('\n'),
  };
}

// ── 비용 비교 요약 ─────────────────────────────────────
function explainCostSummary(plan, mode) {
  if (mode === 'customer') {
    return {
      title: '비용 효율성',
      content: [
        `${plan.containerType} ${plan.containerQty}대 구성은 화물 부피 대비 최적의 운임을 제공합니다.`,
        `CBM당 운임을 최소화하면서 안전한 적재를 달성합니다.`,
        `상세 비용 분석은 비용/협상 포인트 섹션을 참조하세요.`,
      ].join('\n'),
    };
  }

  return {
    title: '비용 요약 (내부)',
    content: [
      `▸ 컨테이너 구성: ${plan.containerType} × ${plan.containerQty}대`,
      `▸ 적재율: ${plan.stats?.avgUtilization}% → 공간 효율성 ${plan.stats?.avgUtilization >= 80 ? '✓ 양호' : '△ 개선 필요'}`,
      `▸ 비용 상세 입력 후 운임 계산 탭에서 확인 가능`,
    ].join('\n'),
  };
}

/**
 * 협상용 문구 생성 (한국어)
 * @param {Object} costResult - 비용 계산 결과
 * @param {Array} comparePlans - 비교 플랜 배열
 */
function generateNegotiationPoints(costResult, comparePlans = []) {
  const points = [];

  points.push({
    title: '현재 구성의 경쟁력',
    text: `현재 제안된 ${costResult.containerType} ${costResult.containerQty}대 구성은 CBM당 $${costResult.perCBM?.toFixed(2)} 수준으로, ` +
          `업계 평균 대비 경쟁력 있는 운임입니다.`,
  });

  if (comparePlans.length > 0) {
    const cheaper = comparePlans.filter(p => p.totalCost < costResult.totalCost);
    if (cheaper.length > 0) {
      const saving = costResult.totalCost - cheaper[0].totalCost;
      points.push({
        title: '대안 비교',
        text: `대안 구성(${cheaper[0].containerType} ${cheaper[0].containerQty}대) 선택 시 약 $${saving.toFixed(0)} 절감 가능합니다. ` +
              `단, 적재율 차이(${cheaper[0].utilization}% vs ${costResult.utilization}%)를 고려해야 합니다.`,
      });
    }
  }

  points.push({
    title: '할인 협상 포인트',
    text: [
      `• 복수 컨테이너 동시 예약 시 운임 할인 요청 가능`,
      `• 장기 계약 체결 시 BAF/CAF 고정 조건 협상`,
      `• THC 면제 또는 할인 조건 확인 권장`,
      `• 보험료는 화물 가치의 0.3~0.5% 범위에서 재협상 가능`,
    ].join('\n'),
  });

  points.push({
    title: '리스크 대응',
    text: [
      `• 해상 운임 변동성(BAF) 고려 시 리스크 비용 ${(costResult.riskRatio * 100).toFixed(0)}% 반영 권장`,
      `• 분쟁 예방을 위해 적재 사진 및 시뮬레이션 결과 첨부`,
      `• 총 리스크 반영 비용: $${costResult.totalWithRisk?.toFixed(2) || 'N/A'}`,
    ].join('\n'),
  });

  return points;
}

module.exports = { generateExplanation, generateNegotiationPoints };
