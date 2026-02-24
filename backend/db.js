'use strict';
// SQLite 데이터베이스 초기화 및 접근

const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = path.join(__dirname, '..', 'data', 'simulator.db');

// data 디렉터리 생성
const fs = require('fs');
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(DB_PATH);

// WAL 모드로 성능 향상
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

/** 테이블 초기화 */
function initDb() {
  db.exec(`
    -- 실행 기록 (엑셀 업로드 → 시뮬레이션 실행 단위)
    CREATE TABLE IF NOT EXISTS runs (
      id          TEXT PRIMARY KEY,
      created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      author      TEXT,          -- 작성자명 (선택)
      department  TEXT,          -- 부서 (선택)
      project     TEXT,          -- 프로젝트명 (선택)
      customer    TEXT,          -- 고객사명 (선택)
      items_hash  TEXT,          -- 입력 품목 해시
      items_json  TEXT NOT NULL, -- 입력 품목 전체 (JSON)
      total_cbm   REAL,
      total_weight REAL
    );

    -- 플랜 (컨테이너 타입 × 대수 조합별 시뮬레이션 결과)
    CREATE TABLE IF NOT EXISTS plans (
      id            TEXT PRIMARY KEY,
      run_id        TEXT NOT NULL REFERENCES runs(id),
      rank          INTEGER,       -- 1=추천, 2=비용절감, 3=안정성우선
      container_type TEXT NOT NULL,
      container_qty  INTEGER NOT NULL,
      score         REAL,
      utilization   REAL,
      floor_coverage REAL,
      stability     REAL,
      cog_json      TEXT,
      front_ratio   REAL,
      placements_json TEXT,        -- 각 컨테이너별 배치 결과 (JSON)
      warnings_json   TEXT,
      instructions_json TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    -- 비용 계산 결과
    CREATE TABLE IF NOT EXISTS costs (
      id            TEXT PRIMARY KEY,
      plan_id       TEXT NOT NULL REFERENCES plans(id),
      input_json    TEXT NOT NULL,  -- 입력 운임 파라미터 (JSON)
      result_json   TEXT NOT NULL,  -- 계산 결과 (JSON)
      created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    -- 저장된 리포트
    CREATE TABLE IF NOT EXISTS reports (
      id            TEXT PRIMARY KEY,
      run_id        TEXT NOT NULL REFERENCES runs(id),
      plan_id       TEXT,
      mode          TEXT NOT NULL DEFAULT 'internal', -- 'internal' | 'customer'
      html          TEXT NOT NULL,
      author        TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );
  `);
}

initDb();

module.exports = { db };
