'use strict';
// 리포트 HTML 생성 서비스

const { CONTAINER_TYPES, CONSTANTS } = require('../utils/math');

/**
 * 전체 리포트 HTML 생성
 */
function generateReport(params) {
  const { run = {}, items = [], topPlans = [], costResult = null, explanations = [], mode = 'internal' } = params;
  const isCustomer = mode === 'customer';
  const bestPlan = topPlans[0];
  const now = new Date().toLocaleString('ko-KR');
  const totalCBM = items.reduce(function(s, it) {
    return s + (it.wMm * it.dMm * it.hMm / 1e9) * it.qty;
  }, 0).toFixed(2);
  const totalWeight = items.reduce(function(s, it) { return s + it.weightKg * it.qty; }, 0).toFixed(1);

  const css = getCSS();
  const header = buildHeader(run, isCustomer, now);
  const sec1 = buildSection1(items, bestPlan, totalCBM, totalWeight);
  const sec2 = buildSection2(items);
  const sec3 = buildSection3(topPlans);
  const sec4 = buildSection4(bestPlan, mode);
  const sec5 = buildSection5(bestPlan);
  const sec6 = buildSection6(explanations, bestPlan);
  const sec7 = buildSection7(costResult);
  const sec8 = buildSection8();
  const warnings = buildWarnings(bestPlan);
  const footer = buildFooter(now, isCustomer);

  return '<!DOCTYPE html>\n<html lang="ko">\n<head>\n<meta charset="UTF-8">\n<title>컨테이너 적재 시뮬레이션 보고서</title>\n' +
    css + '\n</head>\n<body>\n<div class="page">\n' +
    header + sec1 + sec2 + sec3 + sec4 + sec5 + sec6 + sec7 + sec8 + warnings + footer +
    '\n</div>\n</body>\n</html>';
}

function getCSS() {
  return '<style>\n' +
    '* { box-sizing: border-box; margin: 0; padding: 0; }\n' +
    'body { font-family: \'Malgun Gothic\', sans-serif; font-size: 13px; color: #1a1a2e; background: #fff; }\n' +
    '.page { max-width: 900px; margin: 0 auto; padding: 30px 40px; }\n' +
    'h1 { font-size: 22px; color: #16213e; border-bottom: 3px solid #0f3460; padding-bottom: 10px; margin-bottom: 20px; }\n' +
    'h2 { font-size: 16px; color: #0f3460; background: #f0f4ff; padding: 8px 12px; border-left: 4px solid #0f3460; margin: 24px 0 12px; }\n' +
    'h3 { font-size: 14px; color: #16213e; margin: 16px 0 8px; }\n' +
    '.meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }\n' +
    '.meta-item { background: #f8f9ff; border: 1px solid #e0e4f0; border-radius: 6px; padding: 10px 14px; }\n' +
    '.meta-item .label { font-size: 11px; color: #666; margin-bottom: 4px; }\n' +
    '.meta-item .value { font-size: 15px; font-weight: 700; color: #0f3460; }\n' +
    'table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 12px; }\n' +
    'th { background: #0f3460; color: #fff; padding: 8px 10px; text-align: left; }\n' +
    'td { padding: 7px 10px; border-bottom: 1px solid #e8ecf0; }\n' +
    'tr:nth-child(even) td { background: #f8f9ff; }\n' +
    '.badge { display: inline-block; padding: 3px 10px; border-radius: 12px; font-size: 11px; font-weight: 700; }\n' +
    '.badge-A { background: #22c55e; color: #fff; } .badge-B { background: #f59e0b; color: #fff; } .badge-C { background: #ef4444; color: #fff; }\n' +
    '.plan-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin: 12px 0; }\n' +
    '.plan-card { border: 2px solid #e0e4f0; border-radius: 8px; padding: 16px; }\n' +
    '.plan-card.best { border-color: #0f3460; background: #f0f4ff; }\n' +
    '.stat-row { display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px solid #f0f0f0; }\n' +
    '.stat-row .name { color: #555; } .stat-row .val { font-weight: 600; }\n' +
    '.instruction-block { background: #fffbf0; border: 1px solid #fbbf24; border-radius: 6px; padding: 12px 16px; margin: 8px 0; }\n' +
    '.note { font-size: 11px; color: #666; font-style: italic; margin-top: 4px; }\n' +
    '.warning-box { background: #fff5f5; border: 1px solid #fca5a5; border-radius: 6px; padding: 10px 14px; margin: 8px 0; color: #991b1b; font-size: 12px; }\n' +
    '.cost-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }\n' +
    '.cost-breakdown { background: #f8f9ff; border-radius: 6px; padding: 14px; }\n' +
    '.negotiate-item { background: #f0fff4; border: 1px solid #86efac; border-radius: 6px; padding: 12px; margin: 8px 0; }\n' +
    '.negotiate-item h4 { color: #166534; margin-bottom: 6px; }\n' +
    '.footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e0e0e0; font-size: 11px; color: #888; text-align: center; }\n' +
    '.progress-bar { background: #e0e4f0; border-radius: 4px; height: 10px; overflow: hidden; margin: 4px 0; }\n' +
    '.progress-fill { height: 100%; border-radius: 4px; background: #0f3460; }\n' +
    '@media print { body { font-size: 11px; } .page { padding: 15px; } }\n' +
    '</style>';
}

function buildHeader(run, isCustomer, now) {
  var authorInfo = '';
  if (!isCustomer) {
    authorInfo = '<div style="font-size:11px; color:#888; text-align:right;">모드: <strong>내부용</strong><br>생성: ' + now +
      (run.author ? '<br>작성자: ' + esc(run.author) : '') +
      (run.department ? '<br>부서: ' + esc(run.department) : '') + '</div>';
  } else {
    authorInfo = '<div style="font-size:11px; color:#888; text-align:right;">생성일: ' + now +
      (run.customer ? '<br>고객사: <strong>' + esc(run.customer) + '</strong>' : '') +
      (run.project ? '<br>프로젝트: ' + esc(run.project) : '') + '</div>';
  }
  return '<div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">' +
    '<div><div style="font-size:11px; color:#666; margin-bottom:4px;">컨테이너 적재 시뮬레이션 시스템</div>' +
    '<h1>컨테이너 적재 시뮬레이션 &amp; 운임/리스크 비교 보고서</h1></div>' +
    authorInfo + '</div>';
}

function buildSection1(items, bestPlan, totalCBM, totalWeight) {
  var metaItems = [
    metaCard('총 품목 수 (SKU)', items.length + '종'),
    metaCard('총 부피', totalCBM + ' CBM'),
    metaCard('총 중량', totalWeight + ' kg'),
  ];
  if (bestPlan) {
    metaItems.push(metaCard('추천 컨테이너', bestPlan.containerType + ' × ' + bestPlan.containerQty + '대'));
    metaItems.push(metaCard('평균 적재율', (bestPlan.stats && bestPlan.stats.avgUtilization || 0) + '%'));
    metaItems.push(metaCard('완적률', (bestPlan.stats && bestPlan.stats.completionRate || 0) + '%'));
  }
  return '<h2>1. 요약</h2><div class="meta-grid">' + metaItems.join('') + '</div>';
}

function metaCard(label, value) {
  return '<div class="meta-item"><div class="label">' + esc(label) + '</div><div class="value">' + esc(String(value)) + '</div></div>';
}

function buildSection2(items) {
  var rows = items.map(function(it, idx) {
    var cbm = (it.wMm * it.dMm * it.hMm / 1e9).toFixed(4);
    var isLong = Math.max(it.wMm, it.dMm, it.hMm) > CONSTANTS.LONG_AXIS_MM;
    var isHeavy = it.weightKg > CONSTANTS.HEAVY_WEIGHT_KG;
    var flags = (isLong ? ' <span style="color:#dc2626;font-size:10px">장축</span>' : '') +
                (isHeavy ? ' <span style="color:#9333ea;font-size:10px">중량</span>' : '');
    return '<tr><td>' + (idx+1) + '</td><td><strong>' + esc(it.skuName) + '</strong>' + flags + '</td>' +
      '<td>' + it.wMm + '</td><td>' + it.dMm + '</td><td>' + it.hMm + '</td>' +
      '<td>' + it.qty + '</td><td>' + it.weightKg + '</td>' +
      '<td>' + (it.weightKg * it.qty).toFixed(1) + '</td>' +
      '<td>' + cbm + '</td>' +
      '<td>' + (it.priority >= 99 ? '-' : it.priority) + '</td></tr>';
  });
  var totalQty = items.reduce(function(s,it){return s+it.qty;}, 0);
  var totalCBM = items.reduce(function(s,it){return s+(it.wMm*it.dMm*it.hMm/1e9)*it.qty;}, 0).toFixed(2);
  var totalW = items.reduce(function(s,it){return s+it.weightKg*it.qty;}, 0).toFixed(1);
  return '<h2>2. 입력 품목 요약</h2>' +
    '<table><tr><th>#</th><th>품목명</th><th>가로(mm)</th><th>세로(mm)</th><th>높이(mm)</th>' +
    '<th>수량</th><th>중량(kg)</th><th>총중량(kg)</th><th>CBM/개</th><th>우선순위</th></tr>' +
    rows.join('') +
    '<tr style="background:#f0f4ff; font-weight:700;"><td>합계</td><td colspan="3"></td><td></td>' +
    '<td>' + totalQty + '</td><td></td><td>' + totalW + '</td><td>' + totalCBM + '</td><td></td></tr>' +
    '</table>';
}

function buildSection3(topPlans) {
  if (!topPlans || topPlans.length === 0) return '<h2>3. 플랜 비교 (3개 안)</h2><p style="color:#888;">플랜 정보 없음</p>';

  var rankLabels = ['추천 플랜', '비용 절감형', '안정성 우선형'];
  var rankColors = ['#0f3460', '#457b9d', '#6c757d'];

  var cards = topPlans.map(function(plan, i) {
    var s = plan.stats || {};
    var rows = [
      sRow('바닥 커버', (s.avgFloorCoverage || 0) + '%'),
      sRow('지지율', (s.avgSupportRatio || 0) + '%'),
      sRow('완적률', (s.completionRate || 0) + '%'),
      sRow('전반부 중량', (s.maxFrontRatio || 0) + '%'),
    ].join('');
    return '<div class="plan-card' + (plan.rank===1?' best':'') + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
      '<span class="badge" style="background:' + rankColors[i] + ';color:white;">' + esc(plan.rankLabel||rankLabels[i]) + '</span>' +
      '<span style="font-size:11px;color:#666;">점수: ' + (plan.score||0).toFixed(1) + '</span></div>' +
      '<div style="font-size:18px;font-weight:700;color:#0f3460;">' + esc(plan.containerType) + ' × ' + plan.containerQty + '대</div>' +
      '<div style="font-size:32px;font-weight:700;color:#0f3460;">' + (s.avgUtilization||0) + '%</div>' +
      '<div style="font-size:11px;color:#666;">평균 적재율</div>' +
      '<div style="margin-top:10px;">' + rows + '</div>' +
      '<div style="margin-top:8px;font-size:11px;color:#555;">' + esc(plan.rankReason||'') + '</div></div>';
  });

  var tableRows = topPlans.map(function(plan, i) {
    var s = plan.stats || {};
    return '<tr><td><span class="badge" style="background:' + rankColors[i] + ';color:white;">' + esc(plan.rankLabel||rankLabels[i]) + '</span></td>' +
      '<td>' + esc(plan.containerType) + '</td><td>' + plan.containerQty + '</td>' +
      '<td>' + (s.avgUtilization||0) + '%</td><td>' + (s.avgFloorCoverage||0) + '%</td>' +
      '<td>' + (s.avgSupportRatio||0) + '%</td><td>' + (s.completionRate||0) + '%</td>' +
      '<td>' + (s.maxFrontRatio||0) + '%</td></tr>';
  });

  return '<h2>3. 플랜 비교 (3개 안)</h2>' +
    '<div class="plan-grid">' + cards.join('') + '</div>' +
    '<table><tr><th>구분</th><th>컨테이너</th><th>대수</th><th>적재율</th>' +
    '<th>바닥커버</th><th>지지율</th><th>완적률</th><th>전반부중량</th></tr>' +
    tableRows.join('') + '</table>';
}

function buildSection4(bestPlan, mode) {
  if (!bestPlan) return '';
  var isInternal = mode === 'internal';
  var s = bestPlan.stats || {};

  var html = '<h2>4. 추천 플랜 상세</h2><h3>컨테이너 정보</h3>' +
    '<div class="meta-grid">' +
    metaCard('타입', bestPlan.containerType) +
    metaCard('대수', bestPlan.containerQty + '대') +
    metaCard('전략', bestPlan.strategy || '-') +
    '</div>';

  if (bestPlan.containerResults) {
    bestPlan.containerResults.forEach(function(cr, idx) {
      var cs = cr.stats || {};
      var barW = cs.utilization || 0;
      html += '<h3>컨테이너 ' + (idx+1) + '호</h3><div style="margin:8px 0;">';
      html += sRow('적재 품목 수', (cs.placedCount||0) + '개');
      html += sRow('적재율', cs.utilization + '%');
      html += sRow('적재 중량', (cs.placedWeight||0) + ' kg / ' + (cs.maxPayload||0) + ' kg');
      html += sRow('바닥 커버리지', (cs.floorCoverage||0) + '%');
      html += sRow('평균 지지율', (cs.avgSupportRatio||0) + '%');
      html += sRow('전반부 중량 비율', (cr.frontRatio||0) + '%');
      html += '</div>';
      if (isInternal && cr.cog) {
        html += '<div style="font-size:12px;color:#555;margin:4px 0;">CoG: x=' + Math.round(cr.cog.x||0) +
          'mm, y=' + Math.round(cr.cog.y||0) + 'mm, z=' + Math.round(cr.cog.z||0) + 'mm</div>';
      }
      if (cr.warnings && cr.warnings.length > 0) {
        cr.warnings.forEach(function(w) {
          html += '<div class="warning-box">⚠️ ' + esc(w) + '</div>';
        });
      }
    });
  }
  return html;
}

function buildSection5(bestPlan) {
  if (!bestPlan || !bestPlan.containerResults) return '';
  var html = '<h2>5. 작업자 적재 지시서</h2>';
  html += '<div style="background:#fffbf0;border:1px solid #fde68a;border-radius:6px;padding:10px 14px;margin-bottom:8px;font-size:12px;">';
  html += '<strong>📋 적재 기본 규칙:</strong> 오른쪽 벽부터 → 안쪽(뒷벽)부터 → 문쪽 10% 마지막 | 같은 SKU 몰아서 배치 | 중량물 바닥 우선 | 장축품 길이 방향 배치</div>';

  bestPlan.containerResults.forEach(function(cr, idx) {
    html += '<h3>▶ 컨테이너 ' + (idx+1) + '호 작업 지시</h3>';
    if (cr.instructions && cr.instructions.length > 0) {
      cr.instructions.forEach(function(inst) {
        html += '<div class="instruction-block">';
        html += '<span style="font-weight:700;color:#d97706;margin-right:8px;">STEP ' + inst.step + '</span>';
        html += '<strong>' + esc(inst.action) + '</strong>';
        if (inst.position) {
          html += '<div class="note">📍 배치 위치: ' + esc(inst.position) + '</div>';
        }
        if (inst.notes && inst.notes.length > 0) {
          inst.notes.forEach(function(n) {
            html += '<div class="note">→ ' + esc(n) + '</div>';
          });
        }
        html += '</div>';
      });
    } else {
      html += '<p style="color:#888;">지시서 정보 없음</p>';
    }
  });
  return html;
}

function buildSection6(explanations, bestPlan) {
  var html = '<h2>6. 안정성 분석</h2>';
  var stabSection = (explanations || []).find(function(s) { return s.title && s.title.indexOf('안정성') >= 0; });

  if (stabSection) {
    html += '<div style="display:flex;align-items:center;gap:16px;margin-bottom:12px;">';
    html += '<div style="text-align:center;"><div class="badge badge-' + (stabSection.grade||'A') + '" style="font-size:24px;padding:12px 20px;">' + (stabSection.grade||'A') + '</div>';
    html += '<div style="font-size:12px;margin-top:4px;">' + esc(stabSection.gradeLabel||'') + '</div></div>';
    html += '<div style="flex:1;white-space:pre-line;font-size:12px;">' + esc(stabSection.content||'') + '</div></div>';
  }

  if (bestPlan && bestPlan.containerResults) {
    bestPlan.containerResults.forEach(function(cr, idx) {
      if (cr.airbagRecommendations && cr.airbagRecommendations.length > 0) {
        html += '<h3>컨테이너 ' + (idx+1) + '호 에어백 권고</h3>';
        html += '<table><tr><th>위치</th><th>설명</th><th>수량</th></tr>';
        cr.airbagRecommendations.forEach(function(a) {
          html += '<tr><td>' + esc(a.location) + '</td><td>' + esc(a.description) + '</td><td>' + a.qty + '개</td></tr>';
        });
        html += '</table>';
      }
    });
  }
  return html;
}

function buildSection7(costResult) {
  if (!costResult) return '<h2>7. 비용 / 협상 포인트</h2><p style="color:#888;font-size:12px;">비용 정보가 입력되지 않았습니다. 비용 계산 탭에서 운임을 입력하세요.</p>';

  var b = costResult.breakdown || {};
  var html = '<h2>7. 비용 / 협상 포인트</h2><div class="cost-grid">';

  // 비용 내역
  html += '<div class="cost-breakdown"><h3>비용 내역 (' + esc(costResult.currency||'USD') + ')</h3><table>';
  html += '<tr><th>항목</th><th>금액</th></tr>';
  var items = [
    ['기본 운임 (×' + costResult.containerQty + '대)', b.baseFreight],
    ['BAF (유류 할증)', b.baf],
    ['CAF (통화 할증)', b.caf],
    ['THC', b.thc],
    ['문서비', b.docFee],
    ['내륙운송비', b.inlandTransport],
    ['보험료', b.insurance],
  ];
  items.forEach(function(item) {
    if (item[1] > 0) {
      html += '<tr><td>' + esc(item[0]) + '</td><td>$' + (item[1]||0).toFixed(2) + '</td></tr>';
    }
  });
  html += '<tr style="background:#f0f4ff;"><td><strong>소계</strong></td><td><strong>$' + (b.subtotal||0).toFixed(2) + '</strong></td></tr>';
  html += '<tr><td>리스크 비용 (' + ((costResult.riskRatio||0)*100).toFixed(0) + '%)</td><td>$' + (b.riskCost||0).toFixed(2) + '</td></tr>';
  html += '<tr style="background:#0f3460;color:white;"><td><strong>총 비용</strong></td><td><strong>$' + (costResult.total||0).toFixed(2) + '</strong></td></tr>';
  html += '</table></div>';

  // 단위 비용
  html += '<div class="cost-breakdown"><h3>단위 비용</h3>';
  html += sRow('CBM당 비용', '$' + (costResult.perCBM||0).toFixed(2) + ' / CBM');
  html += sRow('kg당 비용', '$' + (costResult.perKg||0).toFixed(4) + ' / kg');
  html += sRow('컨테이너당 비용', '$' + (costResult.perContainer||0).toFixed(2) + ' / 컨테이너');
  html += sRow('리스크 반영 총비용', '$' + (costResult.totalWithRisk||0).toFixed(2));

  if (costResult.comparisons && costResult.comparisons.length > 0) {
    html += '<h3 style="margin-top:12px;">대안 비교</h3>';
    costResult.comparisons.forEach(function(c) {
      var diffStr = (c.diff >= 0 ? '+' : '') + '$' + (c.diff||0).toFixed(2);
      html += sRow(esc(c.containerType) + ' ×' + c.containerQty, '$' + (c.total||0).toFixed(2) + ' (' + diffStr + ')');
    });
  }
  html += '</div></div>';

  if (costResult.negotiationPoints && costResult.negotiationPoints.length > 0) {
    html += '<h3>협상 포인트</h3>';
    costResult.negotiationPoints.forEach(function(np) {
      html += '<div class="negotiate-item"><h4>💡 ' + esc(np.title) + '</h4>';
      html += '<div style="white-space:pre-line;font-size:12px;">' + esc(np.text) + '</div></div>';
    });
  }
  return html;
}

function buildSection8() {
  return '<h2>8. 3D 적재 시각화</h2>' +
    '<div style="background:#f0f4ff;border-radius:8px;padding:20px;text-align:center;color:#555;">' +
    '<div style="font-size:40px;margin-bottom:10px;">📦</div>' +
    '<div style="font-size:14px;font-weight:600;margin-bottom:6px;">3D 시각화는 웹 인터페이스에서 확인하세요</div>' +
    '<div style="font-size:12px;">시뮬레이터 메인 화면 → [3D 시각화] 탭에서 인터랙티브 3D 뷰어를 이용할 수 있습니다.</div>' +
    '<div style="font-size:12px;margin-top:6px;color:#888;">기능: 적재 순서 재생 · 무게중심(CoG) 표시 · 중량 히트맵 · hover 품목 정보</div>' +
    '</div>';
}

function buildWarnings(bestPlan) {
  if (!bestPlan || !bestPlan.warnings || bestPlan.warnings.length === 0) return '';
  var html = '<h2>주의 사항</h2>';
  bestPlan.warnings.forEach(function(w) {
    html += '<div class="warning-box">⚠️ ' + esc(w) + '</div>';
  });
  return html;
}

function buildFooter(now, isCustomer) {
  return '<div class="footer">' +
    '<div>본 보고서는 컨테이너 적재 시뮬레이션 시스템에 의해 자동 생성되었습니다.</div>' +
    '<div>실제 적재 시 현장 상황에 따라 조정이 필요할 수 있습니다. 생성일시: ' + now + '</div>' +
    (!isCustomer ? '<div style="margin-top:4px;color:#aaa;">내부용 - 외부 배포 시 고객 모드로 재생성</div>' : '') +
    '</div>';
}

// 헬퍼: stat-row
function sRow(name, val) {
  return '<div class="stat-row"><span class="name">' + esc(String(name)) + '</span><span class="val">' + esc(String(val)) + '</span></div>';
}

// 헬퍼: HTML 이스케이프
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { generateReport };
