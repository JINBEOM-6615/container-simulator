'use strict';
// 리포트 생성/저장 라우트

const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

const { generateReport } = require('../services/reportGen');
const { generateExplanation } = require('../services/explain');
const { db } = require('../db');

/**
 * POST /api/report/generate
 * 리포트 HTML 생성 (저장 없음, 미리보기용)
 * Body: { runId, items, topPlans, costResult, mode, authorInfo }
 */
router.post('/generate', (req, res) => {
  const { runId, items = [], topPlans = [], costResult = null, mode = 'internal', authorInfo = {} } = req.body;

  try {
    // 설명 생성
    const explanations = topPlans.length > 0
      ? generateExplanation(topPlans[0], items, mode)
      : [];

    const html = generateReport({
      run: authorInfo,
      items,
      topPlans,
      costResult,
      explanations,
      mode,
    });

    res.json({ success: true, html });
  } catch (err) {
    console.error('Report generate error:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/report/save
 * 리포트 저장
 * Body: { runId, planId, items, topPlans, costResult, mode, authorInfo }
 */
router.post('/save', (req, res) => {
  const { runId, planId, items = [], topPlans = [], costResult = null, mode = 'internal', authorInfo = {} } = req.body;

  try {
    const explanations = topPlans.length > 0
      ? generateExplanation(topPlans[0], items, mode)
      : [];

    const html = generateReport({
      run: authorInfo,
      items,
      topPlans,
      costResult,
      explanations,
      mode,
    });

    const reportId = uuidv4();
    db.prepare(`INSERT INTO reports (id, run_id, plan_id, mode, html, author) VALUES (?, ?, ?, ?, ?, ?)`).run(
      reportId, runId || null, planId || null, mode, html, authorInfo.author || null
    );

    res.json({ success: true, reportId });
  } catch (err) {
    console.error('Report save error:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/report/:reportId
 * 저장된 리포트 HTML 반환
 */
router.get('/:reportId', (req, res) => {
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.reportId);
  if (!report) return res.status(404).json({ error: '리포트를 찾을 수 없습니다.' });

  if (req.query.html === '1') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(report.html);
  }

  res.json({
    id: report.id,
    runId: report.run_id,
    mode: report.mode,
    author: report.author,
    createdAt: report.created_at,
  });
});

module.exports = router;
