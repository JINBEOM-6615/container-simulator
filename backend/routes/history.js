'use strict';
// 실행 이력 라우트

const express = require('express');
const router = express.Router();
const { db } = require('../db');

/**
 * GET /api/history
 * 실행 이력 목록 조회
 */
router.get('/', (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  const offset = parseInt(req.query.offset) || 0;

  const runs = db.prepare(`
    SELECT r.id, r.created_at, r.author, r.department, r.project, r.customer,
           r.total_cbm, r.total_weight,
           COUNT(DISTINCT p.id) as plan_count,
           COUNT(DISTINCT rp.id) as report_count
    FROM runs r
    LEFT JOIN plans p ON p.run_id = r.id
    LEFT JOIN reports rp ON rp.run_id = r.id
    GROUP BY r.id
    ORDER BY r.created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset);

  const total = db.prepare('SELECT COUNT(*) as cnt FROM runs').get().cnt;

  res.json({ runs, total, limit, offset });
});

/**
 * GET /api/history/:runId
 * 특정 실행 상세 조회
 */
router.get('/:runId', (req, res) => {
  const run = db.prepare('SELECT * FROM runs WHERE id = ?').get(req.params.runId);
  if (!run) return res.status(404).json({ error: '실행 기록을 찾을 수 없습니다.' });

  const plans = db.prepare(`
    SELECT id, rank, container_type, container_qty, score, utilization, floor_coverage, stability, front_ratio, created_at
    FROM plans WHERE run_id = ? ORDER BY rank
  `).all(req.params.runId);

  const reports = db.prepare(`
    SELECT id, mode, author, created_at FROM reports WHERE run_id = ? ORDER BY created_at DESC
  `).all(req.params.runId);

  res.json({
    ...run,
    items: JSON.parse(run.items_json || '[]'),
    plans,
    reports,
  });
});

/**
 * DELETE /api/history/:runId
 * 특정 실행 이력 삭제
 */
router.delete('/:runId', (req, res) => {
  const run = db.prepare('SELECT id FROM runs WHERE id = ?').get(req.params.runId);
  if (!run) return res.status(404).json({ error: '실행 기록을 찾을 수 없습니다.' });

  // 연관 데이터 삭제
  const planIds = db.prepare('SELECT id FROM plans WHERE run_id = ?').all(req.params.runId).map(p => p.id);
  for (const pid of planIds) {
    db.prepare('DELETE FROM costs WHERE plan_id = ?').run(pid);
  }
  db.prepare('DELETE FROM reports WHERE run_id = ?').run(req.params.runId);
  db.prepare('DELETE FROM plans WHERE run_id = ?').run(req.params.runId);
  db.prepare('DELETE FROM runs WHERE id = ?').run(req.params.runId);

  res.json({ success: true });
});

module.exports = router;
