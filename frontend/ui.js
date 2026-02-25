// UI 렌더링 모듈
'use strict';

const UI = (() => {

  /** 로딩 오버레이 표시/숨김 */
  function showLoading(text = '처리 중...') {
    const overlay = document.getElementById('loading-overlay');
    const textEl = document.getElementById('loading-text');
    if (textEl) textEl.textContent = text;
    if (overlay) overlay.style.display = 'flex';
  }

  function hideLoading() {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  /** 알림 메시지 표시 */
  function showAlert(message, type = 'info', container = 'body', duration = 4000) {
    const icons = { success: '✅', warning: '⚠️', danger: '❌', info: 'ℹ️' };
    const el = document.createElement('div');
    el.className = `alert alert-${type}`;
    el.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
    el.style.cssText = 'position:fixed; top:70px; right:20px; max-width:400px; z-index:9998; animation:fadeIn 0.2s;';

    document.body.appendChild(el);
    if (duration > 0) setTimeout(() => el.remove(), duration);
    return el;
  }

  /** 요약 통계 렌더링 */
  function renderSummaryStats(summary) {
    const statsEl = document.getElementById('summary-stats');
    if (!statsEl) return;

    const stats = [
      { label: 'SKU 종류', value: summary.skuCount, unit: '종' },
      { label: '총 수량', value: summary.totalQty, unit: '개' },
      { label: '총 부피', value: summary.totalCBM, unit: 'CBM' },
      { label: '총 중량', value: summary.totalWeight, unit: 'kg' },
      { label: '장축 품목', value: summary.longAxisCount, unit: '개', warn: summary.longAxisCount > 0 },
      { label: '중량물 비중', value: summary.heavyShare, unit: '%', warn: summary.heavyShare > 35 },
    ];

    statsEl.innerHTML = stats.map(s => `
      <div class="stat-card${s.warn ? '" style="border-color:#f59e0b;' : ''}">
        <div class="label">${s.label}</div>
        <div class="value${s.warn ? '" style="color:#d97706' : ''}">${s.value}</div>
        <div class="unit">${s.unit}</div>
      </div>
    `).join('');
  }

  /** 품목 테이블 렌더링 */
  function renderItemsTable(items) {
    const tbody = document.getElementById('items-tbody');
    if (!tbody) return;

    tbody.innerHTML = items.map((it, idx) => {
      const cbm = ((it.wMm * it.dMm * it.hMm) / 1e9).toFixed(4);
      const isLong = Math.max(it.wMm, it.dMm, it.hMm) > 1700;
      const isHeavy = it.weightKg > 25;
      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${it.skuName}</strong></td>
        <td>${it.wMm}</td>
        <td>${it.dMm}</td>
        <td>${it.hMm}</td>
        <td>${it.qty}</td>
        <td>${it.weightKg}</td>
        <td>${(it.weightKg * it.qty).toFixed(1)}</td>
        <td>${cbm}</td>
        <td>
          ${isHeavy ? '<span class="heavy-badge">중량물</span>' : ''}
          ${isLong  ? '<span class="long-badge">장축</span>' : ''}
        </td>
      </tr>`;
    }).join('');
  }

  /** 플랜 카드 렌더링 */
  function renderPlanCards(topPlans, onSelect) {
    const container = document.getElementById('plan-cards-container');
    if (!container) return;

    container.innerHTML = topPlans.map((plan, idx) => `
      <div class="plan-card rank-${plan.rank}" id="plan-card-${idx}" onclick="selectPlan(${idx})">
        <div class="rank-badge">${plan.rankLabel}</div>
        <div class="container-label">${plan.containerType} × ${plan.containerQty}대</div>
        <div style="margin-top:4px; font-size:11px; color:#666;">${plan.strategy || ''}</div>
        <div class="score-display" style="margin-top:8px;">${plan.stats?.avgUtilization || 0}%</div>
        <div class="score-label">평균 적재율</div>
        <div style="margin-top:12px;">
          ${metricRow('바닥 커버', plan.stats?.avgFloorCoverage + '%', plan.stats?.avgFloorCoverage >= 80)}
          ${metricRow('지지율', plan.stats?.avgSupportRatio + '%', plan.stats?.avgSupportRatio >= 95)}
          ${metricRow('완적률', plan.stats?.completionRate + '%', plan.stats?.completionRate >= 100)}
          ${metricRow('전반부 중량', plan.stats?.maxFrontRatio + '%', plan.stats?.maxFrontRatio <= 65)}
          ${metricRow('종합 점수', plan.score?.toFixed(1) || '-', true)}
        </div>
        ${plan.rank === 1 ? '<div style="margin-top:10px; font-size:11px; padding:6px 8px; background:#0f3460; color:white; border-radius:4px; text-align:center;">✨ 최우수 추천</div>' : ''}
        <div style="margin-top:8px; font-size:11px; color:#666;">${plan.rankReason || ''}</div>
      </div>
    `).join('');
  }

  function metricRow(name, val, good) {
    const color = good ? '#22c55e' : '#f59e0b';
    return `<div class="metric-row">
      <span class="name">${name}</span>
      <span class="val" style="color:${color};">${val}</span>
    </div>`;
  }

  /** 플랜 비교 테이블 렌더링 */
  function renderPlanCompareTable(topPlans) {
    const tbody = document.getElementById('plan-compare-tbody');
    if (!tbody) return;

    tbody.innerHTML = topPlans.map(plan => `<tr>
      <td><span class="plan-card rank-${plan.rank}" style="padding:3px 10px; display:inline-block; cursor:default;">${plan.rankLabel}</span></td>
      <td>${plan.containerType}</td>
      <td>${plan.containerQty}</td>
      <td>${plan.stats?.avgUtilization}%</td>
      <td>${plan.stats?.avgFloorCoverage}%</td>
      <td>${plan.stats?.avgSupportRatio}%</td>
      <td>${plan.stats?.completionRate}%</td>
      <td>${plan.stats?.maxFrontRatio}%</td>
      <td><strong>${plan.score?.toFixed(1) || '-'}</strong></td>
    </tr>`).join('');
  }

  /** 선택된 플랜 상세 렌더링 */
  function renderSelectedPlan(plan, mode) {
    const content = document.getElementById('selected-plan-content');
    if (!content) return;

    const isInternal = mode === 'internal';

    let html = `
      <div class="stat-grid">
        <div class="stat-card"><div class="label">컨테이너 타입</div><div class="value">${plan.containerType}</div></div>
        <div class="stat-card"><div class="label">대수</div><div class="value">${plan.containerQty}</div></div>
        <div class="stat-card"><div class="label">적재 전략</div><div class="value" style="font-size:13px;">${plan.strategy || '-'}</div></div>
        <div class="stat-card"><div class="label">평균 적재율</div><div class="value">${plan.stats?.avgUtilization}%</div></div>
        <div class="stat-card"><div class="label">바닥 커버</div><div class="value">${plan.stats?.avgFloorCoverage}%</div></div>
        <div class="stat-card"><div class="label">완적률</div><div class="value">${plan.stats?.completionRate}%</div></div>
      </div>
    `;

    // 컨테이너별 탭
    if (plan.containerResults && plan.containerResults.length > 0) {
      html += `<div style="margin-top:16px;">`;
      plan.containerResults.forEach((cr, idx) => {
        html += `
          <div style="margin-bottom:12px; padding:14px; background:#f8f9ff; border-radius:8px; border:1px solid #e0e4f0;">
            <div style="font-weight:700; color:#0f3460; margin-bottom:8px;">
              컨테이너 ${idx + 1}호
              <button class="btn btn-outline btn-sm" style="margin-left:10px;" onclick="viewContainer3D(${idx})">🧊 3D 보기</button>
            </div>
            <div class="stat-grid" style="grid-template-columns:repeat(4,1fr);">
              <div class="stat-card"><div class="label">적재 수량</div><div class="value">${cr.stats?.placedCount}</div><div class="unit">개</div></div>
              <div class="stat-card"><div class="label">적재율</div><div class="value">${cr.stats?.utilization}%</div></div>
              <div class="stat-card"><div class="label">적재 중량</div><div class="value">${cr.stats?.placedWeight}</div><div class="unit">kg</div></div>
              <div class="stat-card"><div class="label">미적재</div><div class="value" style="${cr.unplaced?.length > 0 ? 'color:#ef4444;' : ''}">${cr.unplaced?.length || 0}</div><div class="unit">개</div></div>
            </div>
            ${isInternal ? `
            <div style="margin-top:8px; font-size:12px; color:#555;">
              CoG: x=${cr.cog?.x ? Math.round(cr.cog.x) : '-'}mm, y=${cr.cog?.y ? Math.round(cr.cog.y) : '-'}mm, z=${cr.cog?.z ? Math.round(cr.cog.z) : '-'}mm
              | 전반부 중량: ${cr.frontRatio}%
              | 평균 지지율: ${cr.stats?.avgSupportRatio}%
            </div>` : ''}
            ${cr.warnings && cr.warnings.length > 0 ? cr.warnings.map(w => `<div class="alert alert-warning" style="margin-top:6px; padding:6px 10px; font-size:12px;">⚠️ ${w}</div>`).join('') : ''}
          </div>
        `;
      });
      html += '</div>';
    }

    content.innerHTML = html;
  }

  /** 설명 섹션 렌더링 */
  function renderExplanations(explanations, mode) {
    const content = document.getElementById('explanation-content');
    if (!content) return;

    content.innerHTML = explanations.map(section => `
      <div style="margin-bottom:14px; padding:14px; background:#f8f9ff; border-radius:8px; border-left:3px solid #0f3460;">
        <div style="font-weight:700; color:#0f3460; margin-bottom:6px;">
          ${section.rulesFired ? `${section.title} <span style="font-size:11px; color:#666;">(발동: ${section.rulesFired.join(', ')})</span>` : section.title}
        </div>
        <div style="font-size:12px; color:#333; white-space:pre-line;">${section.content}</div>
      </div>
    `).join('');
  }

  /** 작업 지시서 렌더링 */
  function renderInstructions(instructions) {
    const container = document.getElementById('selected-plan-content');
    if (!container) return;

    const instHtml = instructions.map(inst => `
      <div class="instruction-step">
        <div class="step-header">
          <div class="step-num">${inst.step}</div>
          <div class="step-action">${inst.action}
            ${inst.isHeavy ? '<span class="heavy-badge">중량물</span>' : ''}
            ${inst.isLongAxis ? '<span class="long-badge">장축</span>' : ''}
          </div>
        </div>
        ${inst.position ? `<div class="step-note">📍 배치 위치: ${inst.position}</div>` : ''}
        ${inst.notes ? inst.notes.map(n => `<div class="step-note">→ ${n}</div>`).join('') : ''}
      </div>
    `).join('');

    return instHtml;
  }

  /** 비용 결과 렌더링 */
  function renderCostResult(result) {
    const area = document.getElementById('cost-result-area');
    if (!area) return;

    area.innerHTML = `
      <div class="cost-result-grid">
        <div class="cost-result-card">
          <div class="label">총 비용</div>
          <div class="value">${result.currency} $${result.total?.toFixed(2)}</div>
          <div class="unit">리스크 포함 $${result.totalWithRisk?.toFixed(2)}</div>
        </div>
        <div class="cost-result-card" style="background:linear-gradient(135deg,#16803c,#166534);">
          <div class="label">CBM당 비용</div>
          <div class="value">$${result.perCBM?.toFixed(2)}</div>
          <div class="unit">/ CBM</div>
        </div>
        <div class="cost-result-card" style="background:linear-gradient(135deg,#7c3aed,#6d28d9);">
          <div class="label">kg당 비용</div>
          <div class="value">$${result.perKg?.toFixed(4)}</div>
          <div class="unit">/ kg</div>
        </div>
      </div>

      <div style="margin-top:14px;">
        <h3 style="font-size:13px; font-weight:700; color:#0f3460; margin-bottom:8px;">비용 세부 내역 (${result.currency})</h3>
        <table class="data-table">
          <tr><th>항목</th><th>금액</th><th>비율</th></tr>
          ${Object.entries({
            '기본 운임': result.breakdown?.baseFreight,
            'BAF (유류 할증)': result.breakdown?.baf,
            'CAF (통화 할증)': result.breakdown?.caf,
            'THC': result.breakdown?.thc,
            '문서비': result.breakdown?.docFee,
            '내륙운송비': result.breakdown?.inlandTransport,
            '보험료': result.breakdown?.insurance,
          }).map(([name, val]) => val > 0 ? `<tr>
            <td>${name}</td>
            <td>$${val?.toFixed(2)}</td>
            <td>${result.subtotalWithoutRisk > 0 ? ((val / result.subtotalWithoutRisk) * 100).toFixed(1) : 0}%</td>
          </tr>` : '').join('')}
          <tr style="background:#f0f4ff;"><td><strong>소계</strong></td><td colspan="2"><strong>$${result.breakdown?.subtotal?.toFixed(2)}</strong></td></tr>
          <tr><td>리스크 비용 (${(result.riskRatio * 100).toFixed(0)}%)</td><td colspan="2">$${result.breakdown?.riskCost?.toFixed(2)}</td></tr>
          <tr style="background:#0f3460; color:white;"><td><strong>최종 합계</strong></td><td colspan="2"><strong>$${result.total?.toFixed(2)}</strong></td></tr>
        </table>
      </div>

      ${result.comparisons && result.comparisons.length > 0 ? `
      <div style="margin-top:14px;">
        <h3 style="font-size:13px; font-weight:700; color:#0f3460; margin-bottom:8px;">대안 비교</h3>
        <table class="data-table">
          <tr><th>컨테이너</th><th>대수</th><th>총 비용</th><th>차이</th></tr>
          ${result.comparisons.map(c => `<tr>
            <td>${c.containerType}</td>
            <td>${c.containerQty}</td>
            <td>$${c.total?.toFixed(2)}</td>
            <td style="color:${c.diff > 0 ? '#ef4444' : '#22c55e'};">${c.diff > 0 ? '+' : ''}$${c.diff?.toFixed(2)} (${c.diffPercent?.toFixed(1)}%)</td>
          </tr>`).join('')}
        </table>
      </div>
      ` : ''}
    `;

    // 협상 포인트
    if (result.negotiationPoints && result.negotiationPoints.length > 0) {
      const negCard = document.getElementById('negotiation-card');
      const negContent = document.getElementById('negotiation-content');
      if (negCard) negCard.style.display = 'block';
      if (negContent) {
        negContent.innerHTML = result.negotiationPoints.map(np => `
          <div class="negotiate-item">
            <h4>💡 ${np.title}</h4>
            <div style="white-space:pre-line; font-size:12px;">${np.text}</div>
          </div>
        `).join('');
      }
    }
  }

  /** 이력 목록 렌더링 */
  function renderHistory(runs) {
    const list = document.getElementById('history-list');
    if (!list) return;

    if (!runs || runs.length === 0) {
      list.innerHTML = '<div class="text-center" style="padding:20px; color:#aaa;">저장된 이력이 없습니다.</div>';
      return;
    }

    list.innerHTML = runs.map(run => `
      <div class="history-item" onclick="loadHistoryRun('${run.id}')">
        <div>
          <div style="font-weight:600;">${run.project || '(프로젝트명 미입력)'} ${run.customer ? `- ${run.customer}` : ''}</div>
          <div class="meta">
            ${run.created_at} | 총 ${run.total_cbm?.toFixed(2) || 0} CBM, ${run.total_weight?.toFixed(0) || 0} kg
            | 플랜 ${run.plan_count}개, 리포트 ${run.report_count}개
            ${run.author ? `| 작성자: ${run.author}` : ''}
          </div>
        </div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-outline btn-sm" onclick="event.stopPropagation(); loadHistoryRun('${run.id}')">불러오기</button>
          <button class="btn btn-danger btn-sm" onclick="event.stopPropagation(); deleteHistoryRun('${run.id}')">삭제</button>
        </div>
      </div>
    `).join('');
  }

  return {
    showLoading, hideLoading, showAlert,
    renderSummaryStats, renderItemsTable,
    renderPlanCards, renderPlanCompareTable, renderSelectedPlan,
    renderExplanations, renderInstructions,
    renderCostResult, renderHistory,
  };
})();
