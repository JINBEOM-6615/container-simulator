// 차트 모듈 (Canvas API 기반 간이 차트)
'use strict';

const Charts = (() => {

  /**
   * 적재율 게이지 차트 (Canvas)
   */
  function drawGauge(canvas, value, label, color = '#0f3460') {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2, cy = h * 0.7, r = Math.min(w, h) * 0.38;
    const startAngle = Math.PI;
    const endAngle = 2 * Math.PI;
    const valueAngle = startAngle + (value / 100) * Math.PI;

    // 배경 호
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, endAngle);
    ctx.strokeStyle = '#e0e4f0';
    ctx.lineWidth = 16;
    ctx.stroke();

    // 값 호
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, valueAngle);
    ctx.strokeStyle = value >= 80 ? '#22c55e' : value >= 60 ? '#f59e0b' : '#ef4444';
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 값 텍스트
    ctx.fillStyle = '#1e293b';
    ctx.font = `bold ${Math.round(r * 0.5)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${value}%`, cx, cy - 8);

    // 라벨
    ctx.fillStyle = '#64748b';
    ctx.font = `${Math.round(r * 0.25)}px sans-serif`;
    ctx.fillText(label, cx, cy + r * 0.3);
  }

  /**
   * 수평 바 차트
   */
  function drawBarChart(canvas, data, title) {
    // data: [{label, value, max, color}]
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const padding = { top: 30, left: 120, right: 20, bottom: 10 };
    const chartW = w - padding.left - padding.right;
    const rowH = (h - padding.top - padding.bottom) / data.length;

    // 제목
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 18);

    data.forEach((item, i) => {
      const y = padding.top + i * rowH;
      const barH = rowH * 0.55;
      const barY = y + (rowH - barH) / 2;
      const maxVal = item.max || 100;
      const barW = (item.value / maxVal) * chartW;
      const color = item.color || '#0f3460';

      // 배경 바
      ctx.fillStyle = '#f0f4ff';
      ctx.fillRect(padding.left, barY, chartW, barH);

      // 값 바
      ctx.fillStyle = color;
      ctx.fillRect(padding.left, barY, barW, barH);

      // 라벨
      ctx.fillStyle = '#555';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(item.label, padding.left - 6, barY + barH / 2 + 4);

      // 값 텍스트
      ctx.fillStyle = '#333';
      ctx.textAlign = 'left';
      ctx.fillText(`${item.value}${item.unit || '%'}`, padding.left + barW + 4, barY + barH / 2 + 4);
    });
  }

  /**
   * 플랜 비교 레이더 차트
   */
  function drawRadarChart(canvas, plans) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2, cy = h / 2 + 10;
    const r = Math.min(w, h) * 0.33;
    const axes = ['적재율', '바닥커버', '지지율', '완적률', '중량균형'];
    const n = axes.length;
    const colors = ['rgba(15,52,96,0.4)', 'rgba(69,123,157,0.4)', 'rgba(108,117,125,0.4)'];
    const strokeColors = ['#0f3460', '#457b9d', '#6c757d'];

    // 배경 다각형들
    for (let ring = 1; ring <= 4; ring++) {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const angle = (2 * Math.PI * i / n) - Math.PI / 2;
        const x = cx + r * (ring / 4) * Math.cos(angle);
        const y = cy + r * (ring / 4) * Math.sin(angle);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = '#dde5f0';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 축 선
    for (let i = 0; i < n; i++) {
      const angle = (2 * Math.PI * i / n) - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
      ctx.strokeStyle = '#ccd5e0';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 축 라벨
      const lx = cx + (r + 18) * Math.cos(angle);
      const ly = cy + (r + 18) * Math.sin(angle);
      ctx.fillStyle = '#555';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(axes[i], lx, ly);
    }

    // 각 플랜 데이터
    plans.forEach((plan, pi) => {
      const values = [
        plan.stats?.avgUtilization || 0,
        plan.stats?.avgFloorCoverage || 0,
        plan.stats?.avgSupportRatio || 0,
        plan.stats?.completionRate || 0,
        100 - Math.min(plan.stats?.maxFrontRatio || 0, 100), // 균형: 100 - 전반부비율
      ];

      ctx.beginPath();
      values.forEach((v, i) => {
        const angle = (2 * Math.PI * i / n) - Math.PI / 2;
        const dist = r * (v / 100);
        const x = cx + dist * Math.cos(angle);
        const y = cy + dist * Math.sin(angle);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = colors[pi];
      ctx.fill();
      ctx.strokeStyle = strokeColors[pi];
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // 범례
    plans.forEach((plan, pi) => {
      const lx = 10, ly = 10 + pi * 18;
      ctx.fillStyle = strokeColors[pi];
      ctx.fillRect(lx, ly, 12, 12);
      ctx.fillStyle = '#333';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${plan.rankLabel}: ${plan.containerType}×${plan.containerQty}`, lx + 16, ly + 9);
    });
  }

  /**
   * 중량 분포 히스토그램
   */
  function drawWeightDistribution(canvas, placements, containerD) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!placements || placements.length === 0) return;

    const bins = 10;
    const binSize = containerD / bins;
    const weights = new Array(bins).fill(0);

    placements.forEach(p => {
      const binIdx = Math.min(Math.floor((p.y + p.placedD / 2) / binSize), bins - 1);
      weights[binIdx] += p.totalWeight || 0;
    });

    const maxW = Math.max(...weights);
    const padding = { top: 20, left: 40, right: 10, bottom: 30 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;
    const barW = chartW / bins;

    // 제목
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('중량 분포 (뒷벽→문)', w / 2, 13);

    // 기준선
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top + chartH);
    ctx.lineTo(padding.left + chartW, padding.top + chartH);
    ctx.stroke();

    weights.forEach((weight, i) => {
      const barH = maxW > 0 ? (weight / maxW) * chartH : 0;
      const x = padding.left + i * barW;
      const y = padding.top + chartH - barH;

      // 색: 앞쪽(문쪽) = 더 노란색
      const ratio = i / bins;
      const r = Math.floor(ratio * 200 + 55);
      const g = Math.floor((1 - ratio) * 150 + 50);
      ctx.fillStyle = `rgb(${r}, ${g}, 80)`;
      ctx.fillRect(x + 1, y, barW - 2, barH);
    });

    // X축 라벨
    ctx.fillStyle = '#64748b';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('뒷벽', padding.left + barW / 2, h - 5);
    ctx.fillText('문', padding.left + chartW - barW / 2, h - 5);
  }

  return { drawGauge, drawBarChart, drawRadarChart, drawWeightDistribution };
})();
