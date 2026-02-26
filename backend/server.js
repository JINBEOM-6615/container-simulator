'use strict';
// 컨테이너 적재 시뮬레이터 - 메인 서버

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// ── IP 접근 제한 (선택) ──────────────────────────────────
const ALLOWED_IPS = process.env.ALLOWED_IPS
  ? process.env.ALLOWED_IPS.split(',').map(ip => ip.trim())
  : null;

if (ALLOWED_IPS) {
  app.use((req, res, next) => {
    const clientIp = req.ip || req.connection.remoteAddress || '';
    const normalizedIp = clientIp.replace('::ffff:', ''); // IPv4-mapped IPv6
    const allowed = ALLOWED_IPS.some(allowedIp => normalizedIp.startsWith(allowedIp));
    if (!allowed) {
      return res.status(403).json({ error: `접근 거부: ${normalizedIp} 는 허용된 IP가 아닙니다.` });
    }
    next();
  });
  console.log(`[접근 제한] 허용 IP: ${ALLOWED_IPS.join(', ')}`);
}

// ── 미들웨어 ─────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 정적 파일 (프론트엔드) - HTML/JS/CSS 캐시 비활성화
app.use(express.static(path.join(__dirname, '..', 'frontend'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html') || filePath.endsWith('.js') || filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  },
}));

// ── API 라우트 ───────────────────────────────────────────
app.use('/api/upload',  require('./routes/upload'));
app.use('/api/plan',    require('./routes/plan'));
app.use('/api/cost',    require('./routes/cost'));
app.use('/api/report',  require('./routes/report'));
app.use('/api/history', require('./routes/history'));

// ── 헬스체크 ─────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: '컨테이너 적재 시뮬레이터',
    version: '1.0.0',
    time: new Date().toLocaleString('ko-KR'),
  });
});

// ── SPA 폴백 ─────────────────────────────────────────────
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API 경로를 찾을 수 없습니다.' });
  }
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// ── 에러 핸들러 ──────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err.message || '서버 오류가 발생했습니다.' });
});

// ── 서버 시작 ─────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('╔════════════════════════════════════════════════════╗');
  console.log('║     컨테이너 적재 시뮬레이터 시스템 v1.0           ║');
  console.log('╠════════════════════════════════════════════════════╣');
  console.log(`║  주소: http://localhost:${PORT}                      ║`);
  console.log('║  로그인 불필요 - 즉시 사용 가능                    ║');
  console.log('╚════════════════════════════════════════════════════╝');
  console.log('');
});

module.exports = app;
