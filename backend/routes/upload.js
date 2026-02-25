'use strict';
// 엑셀 업로드 라우트

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const router = express.Router();

const { parseExcel, summarizeItems } = require('../services/parser');
const { validateItems } = require('../services/validator');
const { db } = require('../db');
const { generateRunId, hashItems } = require('../utils/hash');

// 업로드 디렉터리
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    const ts = Date.now();
    cb(null, `upload_${ts}_${file.originalname}`);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.xlsx', '.xls'].includes(ext)) cb(null, true);
    else cb(new Error('xlsx 또는 xls 파일만 업로드 가능합니다.'));
  },
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

/**
 * POST /api/upload
 * 엑셀 파일 업로드 및 파싱
 */
router.post('/', upload.single('file'), async (req, res) => {
  // ── 단계 1: 파일 수신 확인 ──────────────────────────────
  console.log(`[UPLOAD] 요청 수신: Content-Type=${req.headers['content-type']}`);

  if (!req.file) {
    console.error('[UPLOAD] 파일 수신 실패: req.file가 없음');
    return res.status(400).json({
      error: '파일이 업로드되지 않았습니다. multipart/form-data 형식으로 "file" 필드를 전송하세요.',
      stage: '파일 수신',
    });
  }

  console.log(`[UPLOAD] 파일 수신 OK: ${req.file.originalname} (${req.file.size} bytes) → ${req.file.path}`);

  // ── 단계 2: 엑셀 파싱 ──────────────────────────────────
  let items, parseWarnings;
  try {
    console.log('[UPLOAD] 파싱 시작...');
    ({ items, warnings: parseWarnings } = parseExcel(req.file.path));
    console.log(`[UPLOAD] 파싱 완료: ${items.length}개 품목, 경고 ${parseWarnings.length}개`);
    if (items.length > 0) {
      console.log(`[UPLOAD] 파싱 샘플(최대 3개): ${JSON.stringify(items.slice(0, 3))}`);
    }
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    console.error(`[UPLOAD] 파싱 실패: ${err.message}`);
    return res.status(422).json({
      error: err.message,
      stage: '파싱',
    });
  }

  // ── 단계 3: 검증 ────────────────────────────────────────
  let valid, errors, valWarnings;
  try {
    console.log('[UPLOAD] 검증 시작...');
    ({ valid, errors, warnings: valWarnings } = validateItems(items));
    console.log(`[UPLOAD] 검증 완료: valid=${valid}, 오류=${errors.length}개, 경고=${valWarnings.length}개`);
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    console.error(`[UPLOAD] 검증 중 예외: ${err.message}`);
    return res.status(500).json({ error: err.message, stage: '검증' });
  }

  if (!valid) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    console.error(`[UPLOAD] 검증 실패: ${errors.join(', ')}`);
    return res.status(422).json({
      error: '품목 유효성 오류',
      details: errors,
      stage: '검증',
    });
  }

  // ── 단계 4: 요약 계산 ────────────────────────────────────
  let summary;
  try {
    summary = summarizeItems(items);
    console.log(`[UPLOAD] 요약: totalCBM=${summary.totalCBM}, totalWeight=${summary.totalWeight}, totalQty=${summary.totalQty}`);
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(500).json({ error: `요약 계산 오류: ${err.message}`, stage: '요약 계산' });
  }

  // ── 단계 5: DB 저장 ──────────────────────────────────────
  let runId;
  try {
    runId = generateRunId();
    const itemsHash = hashItems(items);
    const { author, department, project, customer } = req.body;

    console.log(`[UPLOAD] DB 저장 시작: runId=${runId}`);
    db.prepare(`INSERT INTO runs (id, author, department, project, customer, items_hash, items_json, total_cbm, total_weight)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      runId, author || null, department || null, project || null, customer || null,
      itemsHash, JSON.stringify(items), summary.totalCBM, summary.totalWeight
    );
    console.log(`[UPLOAD] DB 저장 완료: runId=${runId}`);
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    console.error(`[UPLOAD] DB 저장 실패: ${err.message}`);
    return res.status(500).json({ error: `DB 저장 오류: ${err.message}`, stage: 'DB 저장' });
  }

  // 임시 파일 삭제
  if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);

  console.log(`[UPLOAD] 전체 완료 → 응답 전송: ${items.length}종 품목`);
  res.json({
    runId,
    items,
    summary,
    warnings: [...parseWarnings, ...valWarnings],
  });
});

/**
 * GET /api/upload/template
 * 엑셀 템플릿 다운로드
 * ※ 1~4행: 설명, 5행~: 데이터 (컬럼 헤더 없음 - 설명행에 기재)
 */
router.get('/template', (req, res) => {
  const XLSX = require('xlsx');
  const wb = XLSX.utils.book_new();

  // 1~4행: 설명 (컬럼 정보 포함)
  // 5행~: 실제 예시 데이터 (파서가 5행부터 읽음)
  const rows = [
    // 행 1 (index 0): 제목
    ['[컨테이너 적재 품목 입력 템플릿] - 1~4행은 설명, 5행부터 품목 데이터 입력', '', '', '', '', '', ''],
    // 행 2 (index 1): 컬럼 설명
    ['컬럼 순서: A=품목명  B=가로(mm)  C=세로(mm)  D=높이(mm)  E=수량  F=중량(kg)  G=우선순위(선택)', '', '', '', '', '', ''],
    // 행 3 (index 2): 단위 설명
    ['단위: 가로/세로/높이=mm, 중량=kg, 수량=개 | 1~4행은 서버에서 자동으로 무시함', '', '', '', '', '', ''],
    // 행 4 (index 3): 우선순위 설명
    ['우선순위: 1=최우선, 숫자 작을수록 먼저 적재, 비워두면 자동(99) 설정. 아래 예시 삭제 후 실제 품목 입력', '', '', '', '', '', ''],
    // 행 5 (index 4): 첫 번째 데이터 행 ← 파서가 여기서부터 읽음
    ['박스A', 600, 400, 500, 10, 15, 1],
    ['박스B', 800, 600, 400, 5, 30, 2],
    ['박스C', 1800, 500, 600, 3, 45, 1],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // 컬럼 너비 설정
  ws['!cols'] = [
    { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 12 }, { wch: 14 }
  ];

  XLSX.utils.book_append_sheet(wb, ws, '품목입력');

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename*=UTF-8\'\'%EC%BB%A8%ED%85%8C%EC%9D%B4%EB%84%88_%EC%A0%81%EC%9E%AC_%ED%92%88%EB%AA%A9_%ED%85%9C%ED%94%8C%EB%A6%BF.xlsx');
  res.send(buffer);
});

module.exports = router;
