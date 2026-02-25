'use strict';
// 비용 계산 라우트

const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

const { calculateCost } = require('../services/costing');
const { db } = require('../db');

/**
 * POST /api/cost
 * 비용 계산
 * Body: { planId, planInfo, costInput, comparePlans }
 */
router.post('/', (req, res) => {
  const { planId, planInfo, costInput, comparePlans = [] } = req.body;

  if (!planInfo || !costInput) {
    return res.status(400).json({ error: '플랜 정보와 비용 입력이 필요합니다.' });
  }

  try {
    const result = calculateCost(costInput, planInfo, comparePlans);

    // DB 저장
    const costId = uuidv4();
    if (planId) {
      db.prepare(`INSERT INTO costs (id, plan_id, input_json, result_json) VALUES (?, ?, ?, ?)`).run(
        costId, planId, JSON.stringify(costInput), JSON.stringify(result)
      );
    }

    res.json({ success: true, costId, result });
  } catch (err) {
    console.error('Cost error:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/cost/:costId
 * 저장된 비용 결과 조회
 */
router.get('/:costId', (req, res) => {
  const cost = db.prepare('SELECT * FROM costs WHERE id = ?').get(req.params.costId);
  if (!cost) return res.status(404).json({ error: '비용 정보를 찾을 수 없습니다.' });

  res.json({
    ...cost,
    input: JSON.parse(cost.input_json || '{}'),
    result: JSON.parse(cost.result_json || '{}'),
  });
});

module.exports = router;
