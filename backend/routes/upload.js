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
  if (!req.file) return res.status(400).json({ error: '파일이 업로드되지 않았습니다.' });

  try {
    const { items, warnings: parseWarnings } = parseExcel(req.file.path);
    const { valid, errors, warnings: valWarnings } = validateItems(items);

    if (!valid) {
      fs.unlinkSync(req.file.path);
      return res.status(422).json({ error: '품목 유효성 오류', details: errors });
    }

    const summary = summarizeItems(items);
    const runId = generateRunId();
    const itemsHash = hashItems(items);

    // 메타 정보 (선택)
    const { author, department, project, customer } = req.body;

    // DB 저장
    db.prepare(`INSERT INTO runs (id, author, department, project, customer, items_hash, items_json, total_cbm, total_weight)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      runId, author || null, department || null, project || null, customer || null,
      itemsHash, JSON.stringify(items), summary.totalCBM, summary.totalWeight
    );

    // 임시 파일 삭제
    fs.unlinkSync(req.file.path);

    res.json({
      runId,
      items,
      summary,
      warnings: [...parseWarnings, ...valWarnings],
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/upload/template
 * 엑셀 템플릿 다운로드
 */
router.get('/template', (req, res) => {
  const XLSX = require('xlsx');
  const wb = XLSX.utils.book_new();

  // 설명 행 (1~4행)
  const headerRows = [
    ['[컨테이너 적재 품목 입력 템플릿]', '', '', '', '', '', ''],
    ['1~4행은 설명입니다. 5행부터 실제 데이터를 입력하세요.', '', '', '', '', '', ''],
    ['단위: 가로/세로/높이=mm, 중량=kg, 수량=개', '', '', '', '', '', ''],
    ['우선순위: 1=최우선, 숫자가 작을수록 먼저 적재 (비워두면 자동)', '', '', '', '', '', ''],
    ['품목명', '가로(mm)', '세로(mm)', '높이(mm)', '수량', '중량(kg)', '우선순위(선택)'],
    // 예시 데이터
    ['박스A', 600, 400, 500, 10, 15, 1],
    ['박스B', 800, 600, 400, 5, 30, 2],
    ['박스C', 1800, 500, 600, 3, 45, 1],
  ];

  const ws = XLSX.utils.aoa_to_sheet(headerRows);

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
