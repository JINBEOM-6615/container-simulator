'use strict';
// 수학 유틸리티 및 컨테이너 상수 정의

// ── 적재 규칙 상수 ──────────────────────────────────────
const CONSTANTS = {
  LONG_AXIS_MM: 1700,          // 장축 기준 (mm)
  HEAVY_WEIGHT_KG: 25,         // 중량물 기준 (kg)
  HEAVY_SHARE_TRIGGER: 0.35,   // 중량물 비중 임계값 (35%)
  FLOOR_COVERAGE_TARGET: 0.80, // 바닥 커버리지 목표 (80%)
  SUPPORT_THRESHOLD: 0.95,     // 지지율 임계값 (95%)
  DOOR_ZONE_RATIO: 0.10,       // 문쪽 비율 (10%)
  HEIGHTMAP_RESOLUTION: 100,   // 높이맵 해상도 (mm)
  FRONT_WEIGHT_MAX: 0.65,      // 전반부 최대 중량 비율 (65%)
};

// ── 컨테이너 내부 치수 ──────────────────────────────────
// 좌표계: x=좌우(0=좌벽), y=앞뒤(0=뒷벽, D=문), z=상하(0=바닥)
const CONTAINER_TYPES = {
  '20ft': {
    name: '20ft',
    label: '20피트 일반',
    innerL: 5900,   // 내부 길이 (mm) - y축
    innerW: 2352,   // 내부 폭 (mm)   - x축
    innerH: 2390,   // 내부 높이 (mm) - z축
    maxPayload: 28200, // 최대 적재 중량 (kg)
    teuFactor: 1,
  },
  '40ft': {
    name: '40ft',
    label: '40피트 일반',
    innerL: 12034,
    innerW: 2352,
    innerH: 2390,
    maxPayload: 26750,
    teuFactor: 2,
  },
  '40HC': {
    name: '40HC',
    label: '40피트 하이큐브',
    innerL: 12034,
    innerW: 2352,
    innerH: 2697,
    maxPayload: 26450,
    teuFactor: 2,
  },
};

/** CBM 계산 (mm³ → m³) */
function calcCBM(wMm, dMm, hMm) {
  return (wMm * dMm * hMm) / 1e9;
}

/** 컨테이너 내부 CBM */
function containerCBM(type) {
  const c = CONTAINER_TYPES[type];
  return calcCBM(c.innerW, c.innerL, c.innerH);
}

/** 소수점 n자리 반올림 */
function round(v, n = 2) {
  const f = Math.pow(10, n);
  return Math.round(v * f) / f;
}

/** 배열 평균 */
function avg(arr) {
  if (!arr.length) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

/** 무게 중심 계산 */
function calcCoG(placements) {
  let totalWeight = 0, wx = 0, wy = 0, wz = 0;
  for (const p of placements) {
    const w = p.totalWeight || 0;
    totalWeight += w;
    wx += (p.x + p.placedW / 2) * w;
    wy += (p.y + p.placedD / 2) * w;
    wz += (p.z + p.placedH / 2) * w;
  }
  if (totalWeight === 0) return { x: 0, y: 0, z: 0, frontRatio: 0 };
  return {
    x: wx / totalWeight,
    y: wy / totalWeight,
    z: wz / totalWeight,
  };
}

/** 전반부(문쪽) 중량 비율 계산 */
function calcFrontWeightRatio(placements, containerL) {
  const halfL = containerL / 2;
  let frontW = 0, totalW = 0;
  for (const p of placements) {
    const w = p.totalWeight || 0;
    totalW += w;
    // y > halfL이면 문쪽 전반부
    if (p.y + p.placedD / 2 > halfL) frontW += w;
  }
  return totalW > 0 ? frontW / totalW : 0;
}

/** 아이템 회전 후 가능한 배치 방향 목록 반환
 *  장축(>LONG_AXIS_MM) 아이템은 장축이 컨테이너 길이 방향(Y)으로만 배치
 */
function getPossibleOrientations(item, containerH) {
  const { wMm, dMm, hMm } = item;
  const dims = [wMm, dMm, hMm];
  const maxDim = Math.max(...dims);
  const isLongAxis = maxDim > CONSTANTS.LONG_AXIS_MM;

  const orientations = [];

  // 가능한 6가지 회전 (placedW=컨테이너x, placedD=컨테이너y, placedH=컨테이너z)
  const rotations = [
    [wMm, dMm, hMm],
    [dMm, wMm, hMm],
    [wMm, hMm, dMm],
    [hMm, wMm, dMm],
    [dMm, hMm, wMm],
    [hMm, dMm, wMm],
  ];

  for (const [pw, pd, ph] of rotations) {
    if (ph > containerH) continue; // 높이 초과
    if (isLongAxis) {
      // 장축이 반드시 컨테이너 길이(Y=pd) 방향이어야 함
      if (pd !== maxDim) continue;
    }
    // 중복 제거
    if (!orientations.find(o => o[0] === pw && o[1] === pd && o[2] === ph)) {
      orientations.push([pw, pd, ph]);
    }
  }

  // 배치 불가 시 원본 유지 (경고 발생)
  if (orientations.length === 0) {
    orientations.push([wMm, dMm, Math.min(hMm, containerH)]);
  }

  return orientations;
}

/** 사각형 겹침 면적 계산 (1D 겹침 × 1D 겹침) */
function overlapArea(ax, aw, bx, bw, ay, ad, by, bd) {
  const ox = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const oy = Math.max(0, Math.min(ay + ad, by + bd) - Math.max(ay, by));
  return ox * oy;
}

module.exports = {
  CONSTANTS,
  CONTAINER_TYPES,
  calcCBM,
  containerCBM,
  round,
  avg,
  calcCoG,
  calcFrontWeightRatio,
  getPossibleOrientations,
  overlapArea,
};
