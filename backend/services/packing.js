'use strict';
// 3D 컨테이너 적재 엔진 (현장 재현 기반)

const {
  CONSTANTS,
  CONTAINER_TYPES,
  calcCBM,
  calcCoG,
  calcFrontWeightRatio,
  getPossibleOrientations,
} = require('../utils/math');

const { LONG_AXIS_MM, HEAVY_WEIGHT_KG, SUPPORT_THRESHOLD,
        DOOR_ZONE_RATIO, FLOOR_COVERAGE_TARGET, HEIGHTMAP_RESOLUTION,
        FRONT_WEIGHT_MAX } = CONSTANTS;

// ── 높이맵 클래스 ───────────────────────────────────────
class HeightMap {
  constructor(W, D, res = HEIGHTMAP_RESOLUTION) {
    this.W = W;
    this.D = D;
    this.res = res;
    this.cols = Math.ceil(W / res);
    this.rows = Math.ceil(D / res);
    // [row][col] = height (mm)
    this.map = Array.from({ length: this.rows }, () => new Float32Array(this.cols));
  }

  /** 영역(x, y, w, d)의 최대 높이 */
  getMaxHeight(x, y, w, d) {
    const c0 = Math.max(0, Math.floor(x / this.res));
    const r0 = Math.max(0, Math.floor(y / this.res));
    const c1 = Math.min(this.cols, Math.ceil((x + w) / this.res));
    const r1 = Math.min(this.rows, Math.ceil((y + d) / this.res));
    let maxH = 0;
    for (let r = r0; r < r1; r++)
      for (let c = c0; c < c1; c++)
        if (this.map[r][c] > maxH) maxH = this.map[r][c];
    return maxH;
  }

  /** 영역의 지지율 계산 (itemZ 높이에 있는 셀 비율) */
  getSupportRatio(x, y, w, d, itemZ) {
    if (itemZ <= 0) return 1.0; // 바닥은 항상 100% 지지
    const c0 = Math.max(0, Math.floor(x / this.res));
    const r0 = Math.max(0, Math.floor(y / this.res));
    const c1 = Math.min(this.cols, Math.ceil((x + w) / this.res));
    const r1 = Math.min(this.rows, Math.ceil((y + d) / this.res));
    let total = 0, supported = 0;
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        total++;
        if (Math.abs(this.map[r][c] - itemZ) < 2) supported++; // 2mm 허용
      }
    }
    return total > 0 ? supported / total : 0;
  }

  /** 높이 설정 (아이템 배치 후) */
  setHeight(x, y, w, d, h) {
    const c0 = Math.max(0, Math.floor(x / this.res));
    const r0 = Math.max(0, Math.floor(y / this.res));
    const c1 = Math.min(this.cols, Math.ceil((x + w) / this.res));
    const r1 = Math.min(this.rows, Math.ceil((y + d) / this.res));
    for (let r = r0; r < r1; r++)
      for (let c = c0; c < c1; c++)
        if (this.map[r][c] < h) this.map[r][c] = h;
  }

  /** 바닥 커버리지 계산 */
  getFloorCoverage(containerH) {
    let covered = 0;
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        if (this.map[r][c] > 0) covered++;
    return covered / (this.rows * this.cols);
  }
}

// ── 적재 후보 위치 생성 ───────────────────────────────
/** extreme-points + 열(column) 기반 후보 위치 생성 */
function generateCandidates(placements, containerW, containerD, containerH, doorZoneY) {
  const candidates = new Set();

  // 초기 위치: 뒷벽-오른쪽-바닥
  candidates.add(serializePos(0, 0, 0));

  for (const p of placements) {
    // 아이템 오른쪽 (x+w 방향)
    candidates.add(serializePos(p.x + p.placedW, p.y, p.z));
    // 아이템 앞쪽 (y+d 방향)
    candidates.add(serializePos(p.x, p.y + p.placedD, p.z));
    // 아이템 위 (z+h 방향)
    candidates.add(serializePos(p.x, p.y, p.z + p.placedH));
    // 코너 조합
    candidates.add(serializePos(p.x + p.placedW, p.y, p.z + p.placedH));
    candidates.add(serializePos(p.x, p.y + p.placedD, p.z + p.placedH));
    candidates.add(serializePos(p.x + p.placedW, p.y + p.placedD, p.z));
  }

  return Array.from(candidates).map(s => deserializePos(s));
}

function serializePos(x, y, z) { return `${Math.round(x)},${Math.round(y)},${Math.round(z)}`; }
function deserializePos(s) {
  const [x, y, z] = s.split(',').map(Number);
  return { x, y, z };
}

// ── 충돌 검사 ─────────────────────────────────────────
function hasCollision(placements, nx, ny, nz, nw, nd, nh) {
  for (const p of placements) {
    const ox = Math.max(0, Math.min(nx + nw, p.x + p.placedW) - Math.max(nx, p.x));
    const oy = Math.max(0, Math.min(ny + nd, p.y + p.placedD) - Math.max(ny, p.y));
    const oz = Math.max(0, Math.min(nz + nh, p.z + p.placedH) - Math.max(nz, p.z));
    if (ox > 1 && oy > 1 && oz > 1) return true;
  }
  return false;
}

// ── 위치 점수 계산 ─────────────────────────────────────
function scorePosition(x, y, z, pw, pd, ph, containerW, containerD, skuName, placements, doorZoneY) {
  let score = 0;

  // 1. 뒤쪽 우선 (y 작을수록 좋음)
  score -= y / containerD * 30;

  // 2. 오른쪽 우선 (x 클수록 좋음 - 오른쪽 벽부터)
  score -= (containerW - x - pw) / containerW * 20;

  // 3. 바닥 우선 (z 작을수록 좋음)
  score -= z / 2697 * 15;

  // 4. SKU 클러스터링 (같은 SKU 인접 시 보너스)
  for (const p of placements) {
    if (p.skuName === skuName) {
      const dist = Math.sqrt(
        Math.pow(x - p.x, 2) + Math.pow(y - p.y, 2) + Math.pow(z - p.z, 2)
      );
      if (dist < Math.max(pw, pd) * 2) {
        score += 10 / (1 + dist / 1000);
      }
    }
  }

  // 5. 문쪽 영역 패널티
  if (y + pd > doorZoneY) score -= 50;

  return score;
}

// ── 메인 적재 함수 ────────────────────────────────────
/**
 * @param {Array} items  - 품목 배열 [{skuName, wMm, dMm, hMm, qty, weightKg, priority}]
 * @param {string} containerType - '20ft'|'40ft'|'40HC'
 * @param {Object} options - { skuSubset: Map<skuName, qty> } (미지정시 전체)
 * @returns {Object} 적재 결과
 */
function runPacking(items, containerType, options = {}) {
  const container = CONTAINER_TYPES[containerType];
  if (!container) throw new Error(`알 수 없는 컨테이너 타입: ${containerType}`);

  const { innerW: CW, innerL: CD, innerH: CH, maxPayload } = container;
  const doorZoneY = CD * (1 - DOOR_ZONE_RATIO);

  // ── 1. 아이템 전개 (qty만큼 개별 아이템으로) ──────────
  let expandedItems = [];
  for (const item of items) {
    const qty = options.skuSubset ? (options.skuSubset.get(item.skuName) || 0) : item.qty;
    for (let i = 0; i < qty; i++) {
      expandedItems.push({ ...item, itemIdx: expandedItems.length });
    }
  }

  // ── 2. 정렬 (적재 순서 결정) ─────────────────────────
  // 우선순위: 장축 > 중량물 > 우선순위 필드 > 부피
  expandedItems.sort((a, b) => {
    const aIsLong = Math.max(a.wMm, a.dMm, a.hMm) > LONG_AXIS_MM;
    const bIsLong = Math.max(b.wMm, b.dMm, b.hMm) > LONG_AXIS_MM;
    if (aIsLong !== bIsLong) return bIsLong - aIsLong;

    const aHeavy = a.weightKg > HEAVY_WEIGHT_KG;
    const bHeavy = b.weightKg > HEAVY_WEIGHT_KG;
    if (aHeavy !== bHeavy) return bHeavy - aHeavy;

    if (a.priority !== b.priority) return a.priority - b.priority;

    const aVol = a.wMm * a.dMm * a.hMm;
    const bVol = b.wMm * b.dMm * b.hMm;
    return bVol - aVol;
  });

  // ── 3. 문쪽 아이템 분리 (lookahead: 바닥 커버 80% 후 배치) ──
  // 현재는 모든 아이템을 일반 순서로 처리하고, 문쪽 영역은 마지막에 채움
  const mainItems = [];
  const doorItems = [];
  // 간단히 가벼운 소량 아이템을 문쪽에 배치
  for (const it of expandedItems) {
    if (it.weightKg <= HEAVY_WEIGHT_KG && Math.max(it.wMm, it.dMm, it.hMm) <= 500) {
      doorItems.push(it);
    } else {
      mainItems.push(it);
    }
  }
  // 실제 배치 순서: mainItems 먼저, doorItems 나중
  const orderedItems = [...mainItems, ...doorItems];

  // ── 4. 배치 실행 ──────────────────────────────────────
  const heightMap = new HeightMap(CW, CD);
  const placements = [];
  const unplaced = [];
  const warnings = [];
  let totalWeight = 0;

  for (const item of orderedItems) {
    const orientations = getPossibleOrientations(item, CH);
    let bestPlacement = null;
    let bestScore = -Infinity;

    const candidates = generateCandidates(placements, CW, CD, CH, doorZoneY);

    for (const { x: cx, y: cy, z: cz } of candidates) {
      for (const [pw, pd, ph] of orientations) {
        // 컨테이너 경계 검사
        if (cx + pw > CW || cy + pd > CD || cz + ph > CH) continue;

        // 실제 배치 높이: 이 위치의 최대 높이 위
        const baseZ = heightMap.getMaxHeight(cx, cy, pw, pd);
        const itemZ = baseZ;
        if (itemZ + ph > CH) continue; // 높이 초과

        // 충돌 검사
        if (hasCollision(placements, cx, cy, itemZ, pw, pd, ph)) continue;

        // 지지율 검사
        const supportRatio = heightMap.getSupportRatio(cx, cy, pw, pd, itemZ);
        if (itemZ > 0 && supportRatio < SUPPORT_THRESHOLD) continue;

        // 중량 제한 사전 검사
        if (totalWeight + item.weightKg > maxPayload) {
          warnings.push(`[${item.skuName}]: 중량 초과로 배치 불가 (현재 ${totalWeight.toFixed(0)}kg + ${item.weightKg}kg > ${maxPayload}kg)`);
          break;
        }

        const score = scorePosition(cx, cy, itemZ, pw, pd, ph, CW, CD, item.skuName, placements, doorZoneY);

        if (score > bestScore) {
          bestScore = score;
          bestPlacement = { x: cx, y: cy, z: itemZ, placedW: pw, placedD: pd, placedH: ph };
        }
      }
    }

    if (bestPlacement) {
      const p = {
        ...item,
        ...bestPlacement,
        totalWeight: item.weightKg,
        supportRatio: heightMap.getSupportRatio(
          bestPlacement.x, bestPlacement.y, bestPlacement.placedW, bestPlacement.placedD, bestPlacement.z
        ),
        isLongAxis: Math.max(item.wMm, item.dMm, item.hMm) > LONG_AXIS_MM,
        isHeavy: item.weightKg > HEAVY_WEIGHT_KG,
        placementOrder: placements.length + 1,
      };
      heightMap.setHeight(p.x, p.y, p.placedW, p.placedD, p.z + p.placedH);
      placements.push(p);
      totalWeight += item.weightKg;
    } else {
      unplaced.push(item);
    }
  }

  // ── 5. 덩치(dunnage) 생성 ────────────────────────────
  const dunnages = generateDunnage(placements, heightMap, CW, CD, CH);

  // ── 6. 통계 계산 ──────────────────────────────────────
  const placedVolume = placements.reduce((s, p) => s + p.placedW * p.placedD * p.placedH, 0);
  const containerVolume = CW * CD * CH;
  const utilization = placedVolume / containerVolume;
  const floorCoverage = heightMap.getFloorCoverage(CH);
  const cog = calcCoG(placements);
  const frontRatio = calcFrontWeightRatio(placements, CD);

  // 안정성 점수 계산
  const avgSupport = placements.length > 0
    ? placements.reduce((s, p) => s + (p.supportRatio || 1), 0) / placements.length
    : 1;

  // 에어백 권고 계산
  const airbagRecommendations = calcAirbagRecommendations(placements, CW, CD, CH);

  // 작업지시 생성
  const instructions = generateInstructions(placements, container, unplaced);

  // 중량 불균형 경고
  if (frontRatio > FRONT_WEIGHT_MAX) {
    warnings.push(`전반부(문쪽) 중량 비율 ${(frontRatio * 100).toFixed(1)}%가 기준(${FRONT_WEIGHT_MAX * 100}%)을 초과합니다. 적재 순서 재검토 필요.`);
  }

  return {
    containerType,
    placements,
    dunnages,
    unplaced,
    stats: {
      utilization: Math.round(utilization * 1000) / 10,  // 퍼센트
      floorCoverage: Math.round(floorCoverage * 1000) / 10,
      placedCount: placements.length,
      totalCount: expandedItems.length,
      placedWeight: Math.round(totalWeight * 10) / 10,
      maxPayload,
      weightUtilization: Math.round(totalWeight / maxPayload * 1000) / 10,
      avgSupportRatio: Math.round(avgSupport * 1000) / 10,
    },
    cog,
    frontRatio: Math.round(frontRatio * 1000) / 10,
    airbagRecommendations,
    warnings,
    instructions,
  };
}

// ── 덩치(dunnage) 생성 ───────────────────────────────
function generateDunnage(placements, heightMap, CW, CD, CH) {
  const dunnages = [];
  const res = HEIGHTMAP_RESOLUTION;

  // 적재된 아이템들이 있는 Y 범위에서 빈 X 공간을 dunnage로 채움
  if (placements.length === 0) return dunnages;

  const maxY = Math.max(...placements.map(p => p.y + p.placedD));

  // Y 슬라이스별로 X 방향 빈 공간 찾기
  for (let row = 0; row < Math.ceil(maxY / res); row++) {
    const y = row * res;
    for (let col = 0; col < Math.ceil(CW / res); col++) {
      const x = col * res;
      const h = heightMap.map[row] ? (heightMap.map[row][col] || 0) : 0;
      if (h > 0 && h < CH * 0.3) {
        // 낮은 높이의 공간 → dunnage 후보
        // 주변 아이템과의 갭 확인
        const neighborH = [
          row > 0 ? (heightMap.map[row-1][col] || 0) : 0,
          row < heightMap.rows-1 ? (heightMap.map[row+1][col] || 0) : 0,
          col > 0 ? (heightMap.map[row][col-1] || 0) : 0,
          col < heightMap.cols-1 ? (heightMap.map[row][col+1] || 0) : 0,
        ].filter(v => v > 0);
        if (neighborH.length > 0) {
          const avgNeighborH = neighborH.reduce((s,v) => s+v, 0) / neighborH.length;
          if (avgNeighborH - h > 200) { // 200mm 이상 갭
            dunnages.push({
              type: 'dunnage',
              x, y, z: h,
              placedW: res, placedD: res, placedH: Math.min(avgNeighborH - h, 200),
            });
          }
        }
      }
    }
  }

  return dunnages.slice(0, 50); // 최대 50개
}

// ── 에어백 권고 ──────────────────────────────────────
function calcAirbagRecommendations(placements, CW, CD, CH) {
  const recs = [];
  if (placements.length === 0) return recs;

  const maxY = Math.max(...placements.map(p => p.y + p.placedD));
  const emptyFront = CD - maxY;

  if (emptyFront > 300) {
    recs.push({
      location: '전방 공간',
      description: `문쪽 빈 공간(${(emptyFront / 1000).toFixed(2)}m)에 에어백 충전 권고`,
      qty: Math.ceil(emptyFront / 600),
    });
  }

  // 측면 갭 계산
  const maxX = Math.max(...placements.map(p => p.x + p.placedW));
  const sideGap = CW - maxX;
  if (sideGap > 200) {
    recs.push({
      location: '측면 공간',
      description: `좌측 빈 공간(${(sideGap / 1000).toFixed(2)}m)에 에어백 또는 패드 충전 권고`,
      qty: Math.ceil(maxY / 1200),
    });
  }

  return recs;
}

// ── 작업자 적재 지시서 생성 ──────────────────────────
function generateInstructions(placements, container, unplaced) {
  const instructions = [];
  let step = 1;

  if (placements.length === 0) {
    return [{ step: 1, action: '적재 가능한 품목이 없습니다.', items: [] }];
  }

  // 배치 순서대로 그룹핑
  const ordered = [...placements].sort((a, b) => a.placementOrder - b.placementOrder);

  // SKU별 첫 배치 찾기
  const skuFirstStep = new Map();
  let currentSku = null;
  let currentGroup = null;

  for (const p of ordered) {
    if (p.skuName !== currentSku) {
      if (currentGroup) instructions.push(currentGroup);
      currentSku = p.skuName;
      currentGroup = {
        step: step++,
        skuName: p.skuName,
        action: `[${p.skuName}] 적재 시작`,
        isHeavy: p.isHeavy,
        isLongAxis: p.isLongAxis,
        position: `x:${Math.round(p.x/10)}cm, y(뒤→앞):${Math.round(p.y/10)}cm, z:${Math.round(p.z/10)}cm`,
        items: [p],
        notes: [],
      };
      if (p.isHeavy) currentGroup.notes.push('⚠️ 중량물 - 바닥 우선 배치, 2인 이상 작업');
      if (p.isLongAxis) currentGroup.notes.push('📏 장축 품목 - 컨테이너 길이 방향으로 배치');
      if (p.z === 0) currentGroup.notes.push('바닥 1단 배치');
    } else {
      currentGroup.items.push(p);
    }
  }
  if (currentGroup) instructions.push(currentGroup);

  // 마무리 지시
  if (unplaced.length > 0) {
    instructions.push({
      step: step++,
      action: '⚠️ 미적재 품목 확인',
      items: unplaced,
      notes: [`${unplaced.length}개 품목이 공간 부족으로 적재되지 않았습니다. 추가 컨테이너 또는 플랜 재검토 필요.`],
    });
  }

  instructions.push({
    step: step++,
    action: '적재 완료 - 도어 잠금 및 씰 확인',
    items: [],
    notes: ['에어백 상태 최종 점검', '총 중량 재확인 후 선하증권 기재'],
  });

  return instructions;
}

module.exports = { runPacking, HeightMap };
