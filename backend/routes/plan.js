'use strict';
// 플래너 라우트 - 컨테이너 추천 및 적재 시뮬레이션

const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

const { runPlanner } = require('../services/planner');
const { generateExplanation } = require('../services/explain');
const { db } = require('../db');

/**
 * POST /api/plan
 * 품목 배열을 받아 Top3 플랜 시뮬레이션 실행
 * Body: { runId, items }
 */
router.post('/', (req, res) => {
  const { runId, items } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: '품목 목록이 필요합니다.' });
  }

  try {
    // runId가 없거나 runs 테이블에 없으면 자동 생성
    let effectiveRunId = runId;
    if (!effectiveRunId) {
      effectiveRunId = uuidv4();
    }
    const existingRun = db.prepare('SELECT id FROM runs WHERE id = ?').get(effectiveRunId);
    if (!existingRun) {
      const totalCBMEst = items.reduce((s, it) => {
        const cbm = (it.wMm || 0) * (it.dMm || 0) * (it.hMm || 0) / 1e9;
        return s + cbm * (it.qty || 1);
      }, 0);
      const totalWeightEst = items.reduce((s, it) => s + (it.weightKg || 0) * (it.qty || 1), 0);
      db.prepare(`INSERT INTO runs (id, items_json, total_cbm, total_weight) VALUES (?, ?, ?, ?)`)
        .run(effectiveRunId, JSON.stringify(items), Math.round(totalCBMEst * 100) / 100, Math.round(totalWeightEst * 10) / 10);
    }

    // 플래너 실행
    const plannerResult = runPlanner(items);
    const { topPlans, allPlans, totalCBM, totalWeight } = plannerResult;

    // 각 플랜에 대한 설명 생성
    const enrichedPlans = topPlans.map(plan => ({
      ...plan,
      explanations: generateExplanation(plan, items, 'internal'),
    }));

    // DB에 플랜 저장
    const savedPlanIds = [];
    for (const plan of enrichedPlans) {
      const planId = uuidv4();
      savedPlanIds.push(planId);

      db.prepare(`INSERT INTO plans
        (id, run_id, rank, container_type, container_qty, score, utilization, floor_coverage,
         stability, cog_json, front_ratio, placements_json, warnings_json, instructions_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        planId,
        effectiveRunId,
        plan.rank,
        plan.containerType,
        plan.containerQty,
        plan.score || 0,
        plan.stats?.avgUtilization || 0,
        plan.stats?.avgFloorCoverage || 0,
        plan.stats?.avgSupportRatio || 0,
        JSON.stringify(plan.containerResults?.map(cr => cr.cog) || []),
        plan.stats?.maxFrontRatio || 0,
        JSON.stringify(plan.containerResults?.map(cr => cr.placements) || []),
        JSON.stringify(plan.warnings || []),
        JSON.stringify(plan.containerResults?.flatMap(cr => cr.instructions || []) || [])
      );

      plan.planId = planId;
    }

    res.json({
      success: true,
      topPlans: enrichedPlans,
      allPlans,
      totalCBM,
      totalWeight,
    });
  } catch (err) {
    console.error('Plan error:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/plan/:planId
 * 저장된 플랜 조회
 */
router.get('/:planId', (req, res) => {
  const plan = db.prepare('SELECT * FROM plans WHERE id = ?').get(req.params.planId);
  if (!plan) return res.status(404).json({ error: '플랜을 찾을 수 없습니다.' });

  res.json({
    ...plan,
    cog: JSON.parse(plan.cog_json || '{}'),
    placements: JSON.parse(plan.placements_json || '[]'),
    warnings: JSON.parse(plan.warnings_json || '[]'),
    instructions: JSON.parse(plan.instructions_json || '[]'),
  });
});

module.exports = router;
