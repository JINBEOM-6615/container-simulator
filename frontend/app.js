// 메인 앱 로직 v5
'use strict';
console.log('[APP] app.js v5 로드됨');

// ── 앱 상태 ───────────────────────────────────────────
const AppState = {
  mode: 'internal',        // 'internal' | 'customer'
  runId: null,
  items: [],
  topPlans: [],
  selectedPlanIdx: 0,
  selectedContainerIdx: 0,
  costResult: null,
  is3DReady: false,
};

const API = '/api';

// ── 초기화 ────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadHistory();
  restoreSessionData();
});

// ── 모드 전환 ─────────────────────────────────────────
function setMode(mode) {
  AppState.mode = mode;
  document.getElementById('btn-mode-internal').classList.toggle('active', mode === 'internal');
  document.getElementById('btn-mode-customer').classList.toggle('active', mode === 'customer');

  // 내부 전용 섹션 토글
  document.querySelectorAll('.internal-only').forEach(el => {
    el.style.display = mode === 'internal' ? '' : 'none';
  });

  UI.showAlert(mode === 'customer' ? '고객 제안용 모드로 전환되었습니다.' : '내부용 모드로 전환되었습니다.', 'info');
}

// ── 탭 전환 ───────────────────────────────────────────
function switchTab(tabName) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));

  const panel = document.querySelector(`.tab-panel#tab-${tabName}`);
  if (panel) panel.classList.add('active');

  const btn = Array.from(document.querySelectorAll('.tab-btn')).find(b => b.onclick?.toString().includes(tabName));
  if (btn) btn.classList.add('active');

  // 3D 뷰어 탭 진입 시 초기화
  if (tabName === 'viewer' && !AppState.is3DReady && AppState.topPlans.length > 0) {
    initViewer();
  }

  // 이력 탭 진입 시 새로고침
  if (tabName === 'history') loadHistory();

  // 탭 전환 시 맨 위로 스크롤
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── 세션 데이터 복원 ───────────────────────────────────
function restoreSessionData() {
  try {
    const savedPlans = sessionStorage.getItem('sim_topPlans');
    const savedItems = sessionStorage.getItem('sim_items');
    if (!savedPlans || !savedItems) return;

    const topPlans = JSON.parse(savedPlans);
    const items = JSON.parse(savedItems);
    if (!topPlans || topPlans.length === 0) return;

    AppState.topPlans = topPlans;
    AppState.items = items;

    // 품목 탭 복원
    document.getElementById('upload-result').classList.remove('hidden');
    document.getElementById('meta-card').style.display = '';
    UI.renderItemsTable(items);

    // 플랜 비교 복원
    renderPlanResults({ topPlans });

    // 배지 업데이트
    const badge = document.getElementById('plan-count-badge');
    if (badge) { badge.textContent = topPlans.length; badge.classList.remove('hidden'); }

    console.log('[RESTORE] 이전 시뮬레이션 결과 복원:', topPlans.length, '개 플랜');
  } catch (e) {
    console.warn('[RESTORE] 복원 실패:', e);
  }
}

// ── 파일 처리 ─────────────────────────────────────────
function handleDragOver(e) {
  e.preventDefault();
  document.getElementById('drop-zone').classList.add('dragover');
}

function handleDragLeave(e) {
  document.getElementById('drop-zone').classList.remove('dragover');
}

function handleDrop(e) {
  e.preventDefault();
  document.getElementById('drop-zone').classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file) uploadFile(file);
}

function handleFileSelect(e) {
  const file = e.target.files[0];
  if (file) uploadFile(file);
}

async function uploadFile(file) {
  const formData = new FormData();
  formData.append('file', file);

  // 작성자 정보 추가
  const author = document.getElementById('input-author')?.value;
  const dept = document.getElementById('input-dept')?.value;
  const project = document.getElementById('input-project')?.value;
  const customer = document.getElementById('input-customer')?.value;
  if (author) formData.append('author', author);
  if (dept) formData.append('department', dept);
  if (project) formData.append('project', project);
  if (customer) formData.append('customer', customer);

  // 에러 영역 초기화
  const errArea = document.getElementById('upload-error-area');
  if (errArea) errArea.innerHTML = '';

  console.log('[APP] 업로드 시작:', file.name, file.size, 'bytes');
  UI.showLoading('엑셀 파일 분석 중...');

  try {
    const res = await fetch(`${API}/upload`, { method: 'POST', body: formData });
    let data;
    try {
      data = await res.json();
    } catch (jsonErr) {
      throw new Error(`서버 응답 파싱 실패: ${jsonErr.message}`);
    }

    console.log('[APP] 서버 응답:', res.status, data);

    if (!res.ok) {
      // 단계별 실패 메시지 표시
      const stage = data.stage || '알 수 없는';
      const details = Array.isArray(data.details) ? data.details : [];
      const errMsg = `[${stage} 단계 실패] ${data.error || '업로드 실패'}`;
      console.error('[APP] 업로드 오류:', errMsg, details);

      if (errArea) {
        errArea.innerHTML = `
          <div class="alert alert-danger" style="margin-top:12px;">
            <strong>❌ 업로드 실패 — ${stage} 단계</strong><br>
            <span>${data.error || '알 수 없는 오류'}</span>
            ${details.length > 0 ? `<pre style="margin-top:8px; font-size:11px; white-space:pre-wrap; background:rgba(0,0,0,0.05); padding:8px; border-radius:4px;">${details.join('\n')}</pre>` : ''}
          </div>`;
      }
      throw new Error(errMsg);
    }

    // 성공 처리
    console.log('[APP] 파싱 성공:', data.items.length, '종 품목');
    AppState.runId = data.runId;
    AppState.items = data.items;

    document.getElementById('upload-result').classList.remove('hidden');
    document.getElementById('meta-card').style.display = '';
    UI.renderSummaryStats(data.summary);
    UI.renderItemsTable(data.items);

    const warnEl = document.getElementById('summary-warnings');
    if (warnEl) {
      warnEl.innerHTML = (data.warnings && data.warnings.length > 0)
        ? data.warnings.map(w => `<div class="alert alert-warning">⚠️ ${w}</div>`).join('')
        : '';
    }

    UI.showAlert(`✅ ${data.items.length}종 품목 로드 완료 (총 ${data.summary.totalQty}개, ${data.summary.totalCBM} CBM, ${data.summary.totalWeight} kg)`, 'success');
  } catch (err) {
    console.error('[APP] uploadFile 예외:', err);
    UI.showAlert(err.message, 'danger');
  } finally {
    UI.hideLoading();
  }
}

// ── 샘플 데이터 ────────────────────────────────────────
function loadSampleData() {
  AppState.items = [
    { skuName: '전자제품-A', wMm: 600, dMm: 400, hMm: 300, qty: 20, weightKg: 8, priority: 2 },
    { skuName: '금속부품-B', wMm: 500, dMm: 500, hMm: 500, qty: 10, weightKg: 35, priority: 1 },
    { skuName: '가구-C', wMm: 1900, dMm: 600, hMm: 800, qty: 4, weightKg: 55, priority: 1 },
    { skuName: '의류박스-D', wMm: 700, dMm: 500, hMm: 400, qty: 30, weightKg: 6, priority: 3 },
    { skuName: '기계부품-E', wMm: 800, dMm: 600, hMm: 700, qty: 8, weightKg: 45, priority: 1 },
  ];
  AppState.runId = 'sample-' + Date.now();

  document.getElementById('upload-result').classList.remove('hidden');
  document.getElementById('meta-card').style.display = '';

  const summary = {
    skuCount: AppState.items.length,
    totalQty: AppState.items.reduce((s, it) => s + it.qty, 0),
    totalCBM: parseFloat(AppState.items.reduce((s, it) =>
      s + (it.wMm * it.dMm * it.hMm / 1e9) * it.qty, 0).toFixed(2)),
    totalWeight: parseFloat(AppState.items.reduce((s, it) => s + it.weightKg * it.qty, 0).toFixed(1)),
    longAxisCount: AppState.items.filter(it => Math.max(it.wMm, it.dMm, it.hMm) > 1700).reduce((s, it) => s + it.qty, 0),
    heavyCount: AppState.items.filter(it => it.weightKg > 25).reduce((s, it) => s + it.qty, 0),
    heavyShare: 0,
  };
  summary.heavyShare = Math.round(summary.heavyCount / summary.totalQty * 100);

  UI.renderSummaryStats(summary);
  UI.renderItemsTable(AppState.items);
  UI.showAlert('샘플 데이터가 로드되었습니다. 시뮬레이션을 실행하세요.', 'info');
}

// ── 템플릿 다운로드 ────────────────────────────────────
function downloadTemplate() {
  window.location.href = `${API}/upload/template`;
}

// ── 시뮬레이션 실행 ────────────────────────────────────
async function runSimulation() {
  if (!AppState.items || AppState.items.length === 0) {
    UI.showAlert('품목을 먼저 입력하세요.', 'warning');
    return;
  }

  UI.showLoading('시뮬레이션 실행 중... (컨테이너 타입 3종 × 최대 3대수 분석)');
  const btn = document.getElementById('btn-run');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch(`${API}/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runId: AppState.runId, items: AppState.items }),
    });
    const data = await res.json();

    if (!res.ok) throw new Error(data.error || '시뮬레이션 실패');

    AppState.topPlans = data.topPlans;
    console.log('[SIM] 시뮬레이션 응답:', data.topPlans?.length, '개 플랜');

    // sessionStorage에 결과 저장 (서버 재시작 후 복원용)
    try {
      sessionStorage.setItem('sim_topPlans', JSON.stringify(data.topPlans));
      sessionStorage.setItem('sim_items', JSON.stringify(AppState.items));
    } catch (e) { /* 용량 초과 무시 */ }

    // 플랜 탭으로 먼저 이동한 후 렌더링 (탭이 보이는 상태에서 렌더링)
    switchTab('plan');
    renderPlanResults(data);

    // 배지 업데이트
    const badge = document.getElementById('plan-count-badge');
    if (badge) { badge.textContent = data.topPlans?.length || 0; badge.classList.remove('hidden'); }

    UI.showAlert(`시뮬레이션 완료! 상위 ${data.topPlans?.length || 0}개 플랜 생성됨`, 'success');
  } catch (err) {
    console.error('[SIM] 시뮬레이션 오류:', err);
    UI.showAlert(err.message, 'danger');
  } finally {
    UI.hideLoading();
    if (btn) btn.disabled = false;
  }
}

// ── 플랜 결과 렌더링 ──────────────────────────────────
function renderPlanResults(data) {
  const topPlans = data.topPlans;
  console.log('[PLAN] renderPlanResults 호출, topPlans:', topPlans?.length);

  const emptyEl = document.getElementById('plan-empty');
  const resultEl = document.getElementById('plan-result');

  if (!emptyEl || !resultEl) {
    console.error('[PLAN] plan-empty 또는 plan-result 요소를 찾을 수 없음');
    return;
  }

  if (!topPlans || topPlans.length === 0) {
    console.warn('[PLAN] topPlans가 비어있음');
    return;
  }

  // 인라인 스타일로 강제 표시 (CSS 클래스 문제 우회)
  emptyEl.style.display = 'none';
  emptyEl.classList.add('hidden');
  resultEl.style.display = 'block';
  resultEl.classList.remove('hidden');

  try { UI.renderPlanCards(topPlans, selectPlan); } catch(e) { console.error('[PLAN] renderPlanCards 오류:', e); }
  try { UI.renderPlanCompareTable(topPlans); } catch(e) { console.error('[PLAN] renderPlanCompareTable 오류:', e); }
  try { selectPlan(0); } catch(e) { console.error('[PLAN] selectPlan 오류:', e); }

  // 배지 업데이트
  const badge = document.getElementById('plan-count-badge');
  if (badge) { badge.textContent = topPlans.length; badge.classList.remove('hidden'); }

  console.log('[PLAN] 렌더링 완료. plan-result display:', resultEl.style.display);
}

// ── 플랜 선택 ─────────────────────────────────────────
function selectPlan(idx) {
  AppState.selectedPlanIdx = idx;
  AppState.selectedContainerIdx = 0;

  document.querySelectorAll('.plan-card').forEach((c, i) => {
    c.classList.toggle('selected', i === idx);
  });

  const plan = AppState.topPlans[idx];
  if (!plan) return;

  UI.renderSelectedPlan(plan, AppState.mode);
  UI.renderExplanations(plan.explanations || [], AppState.mode);

  // 3D 뷰어 초기화
  AppState.is3DReady = false;
}

// ── 3D 뷰어 초기화 ────────────────────────────────────
function initViewer() {
  const plan = AppState.topPlans[AppState.selectedPlanIdx];
  if (!plan || !plan.containerResults) {
    document.getElementById('viewer-empty').classList.remove('hidden');
    document.getElementById('viewer-main').classList.add('hidden');
    return;
  }

  document.getElementById('viewer-empty').classList.add('hidden');
  document.getElementById('viewer-main').classList.remove('hidden');

  const canvas = document.getElementById('three-canvas');
  const container = document.getElementById('viewer-container');
  Renderer3D.init(canvas, container.clientWidth, container.clientHeight);

  // 컨테이너 선택 버튼 렌더링
  renderContainerBtns(plan.containerResults.length);

  // 첫 번째 컨테이너 렌더링
  renderContainerView(0);
  AppState.is3DReady = true;
}

function renderContainerBtns(count) {
  const group = document.getElementById('container-btn-group');
  if (!group) return;
  group.innerHTML = Array.from({ length: count }, (_, i) => `
    <button class="btn ${i === 0 ? 'btn-primary' : 'btn-outline'} btn-sm" id="cbtn-${i}" onclick="renderContainerView(${i})">
      ${i + 1}호
    </button>
  `).join('');
}

function renderContainerView(containerIdx) {
  AppState.selectedContainerIdx = containerIdx;
  const plan = AppState.topPlans[AppState.selectedPlanIdx];
  if (!plan || !plan.containerResults) return;

  const cr = plan.containerResults[containerIdx];
  if (!cr) return;

  // 버튼 상태 업데이트
  document.querySelectorAll('[id^="cbtn-"]').forEach((btn, i) => {
    btn.className = `btn ${i === containerIdx ? 'btn-primary' : 'btn-outline'} btn-sm`;
  });

  Renderer3D.renderPacking(cr);
}

function viewContainer3D(containerIdx) {
  switchTab('viewer');
  setTimeout(() => {
    if (!AppState.is3DReady) initViewer();
    renderContainerView(containerIdx);
  }, 100);
}

function changeViewMode(mode) {
  Renderer3D.setViewMode(mode);
}

function resetCamera() {
  Renderer3D.resetCamera();
}

function togglePlayback() {
  Renderer3D.togglePlayback();
}

function playbackPrev() {
  Renderer3D.playbackPrev();
}

function playbackNext() {
  Renderer3D.playbackNext();
}

// ── 비용 계산 ──────────────────────────────────────────
async function calculateCost() {
  const plan = AppState.topPlans[AppState.selectedPlanIdx];
  if (!plan) {
    UI.showAlert('먼저 시뮬레이션을 실행하세요.', 'warning');
    return;
  }

  const costInput = {
    freightPerContainer: parseFloat(document.getElementById('c-freight')?.value) || 0,
    thc: parseFloat(document.getElementById('c-thc')?.value) || 0,
    docFee: parseFloat(document.getElementById('c-docfee')?.value) || 0,
    bafPercent: parseFloat(document.getElementById('c-baf')?.value) || 0,
    cafPercent: parseFloat(document.getElementById('c-caf')?.value) || 0,
    inlandTransport: parseFloat(document.getElementById('c-inland')?.value) || 0,
    insurancePercent: parseFloat(document.getElementById('c-insurance')?.value) || 0,
    cargoValue: parseFloat(document.getElementById('c-cargo-value')?.value) || 0,
    riskPercent: parseFloat(document.getElementById('c-risk')?.value) || 0,
    currency: document.getElementById('c-currency')?.value || 'USD',
  };

  const planInfo = {
    containerType: plan.containerType,
    containerQty: plan.containerQty,
    totalCBM: plan.stats ? AppState.topPlans.reduce((s, _) => s, plan.stats.avgUtilization || 0) : 0,
    totalWeight: 0,
    utilization: plan.stats?.avgUtilization || 0,
  };

  // CBM/중량 계산
  planInfo.totalCBM = AppState.items.reduce((s, it) =>
    s + (it.wMm * it.dMm * it.hMm / 1e9) * it.qty, 0);
  planInfo.totalWeight = AppState.items.reduce((s, it) => s + it.weightKg * it.qty, 0);

  // 대안 플랜 (비교용)
  const comparePlans = AppState.topPlans
    .filter((_, i) => i !== AppState.selectedPlanIdx)
    .map(p => ({ containerType: p.containerType, containerQty: p.containerQty }));

  UI.showLoading('비용 계산 중...');
  try {
    const res = await fetch(`${API}/cost`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planId: plan.planId,
        planInfo,
        costInput,
        comparePlans,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    AppState.costResult = data.result;
    UI.renderCostResult(data.result);
    UI.showAlert('비용 계산 완료!', 'success');
  } catch (err) {
    UI.showAlert(err.message, 'danger');
  } finally {
    UI.hideLoading();
  }
}

// ── 리포트 ────────────────────────────────────────────
async function previewReport() {
  if (AppState.topPlans.length === 0) {
    UI.showAlert('먼저 시뮬레이션을 실행하세요.', 'warning');
    return;
  }

  const mode = document.getElementById('report-mode-select')?.value || 'internal';
  const planIdx = parseInt(document.getElementById('report-plan-select')?.value || '0');
  const plan = AppState.topPlans[planIdx] || AppState.topPlans[0];

  const authorInfo = {
    author: document.getElementById('input-author')?.value,
    department: document.getElementById('input-dept')?.value,
    project: document.getElementById('input-project')?.value,
    customer: document.getElementById('input-customer')?.value,
  };

  UI.showLoading('리포트 생성 중...');
  try {
    const res = await fetch(`${API}/report/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: AppState.runId,
        items: AppState.items,
        topPlans: [plan],
        costResult: AppState.costResult,
        mode,
        authorInfo,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    const container = document.getElementById('report-frame-container');
    if (container) {
      container.innerHTML = '';
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'width:100%; height:800px; border:none;';
      container.appendChild(iframe);
      iframe.contentDocument.open();
      iframe.contentDocument.write(data.html);
      iframe.contentDocument.close();
    }

    UI.showAlert('리포트가 생성되었습니다.', 'success');
  } catch (err) {
    UI.showAlert(err.message, 'danger');
  } finally {
    UI.hideLoading();
  }
}

async function saveReport() {
  if (AppState.topPlans.length === 0) {
    UI.showAlert('먼저 시뮬레이션을 실행하세요.', 'warning');
    return;
  }

  const mode = document.getElementById('report-mode-select')?.value || 'internal';
  const planIdx = parseInt(document.getElementById('report-plan-select')?.value || '0');
  const plan = AppState.topPlans[planIdx] || AppState.topPlans[0];

  const authorInfo = {
    author: document.getElementById('input-author')?.value,
    department: document.getElementById('input-dept')?.value,
    project: document.getElementById('input-project')?.value,
    customer: document.getElementById('input-customer')?.value,
  };

  UI.showLoading('리포트 저장 중...');
  try {
    const res = await fetch(`${API}/report/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: AppState.runId,
        planId: plan.planId,
        items: AppState.items,
        topPlans: [plan],
        costResult: AppState.costResult,
        mode,
        authorInfo,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    UI.showAlert(`리포트 저장 완료! ID: ${data.reportId}`, 'success');
  } catch (err) {
    UI.showAlert(err.message, 'danger');
  } finally {
    UI.hideLoading();
  }
}

function printReport() {
  const iframe = document.querySelector('#report-frame-container iframe');
  if (iframe) {
    iframe.contentWindow.print();
  } else {
    UI.showAlert('미리보기를 먼저 생성하세요.', 'warning');
  }
}

// ── 이력 ──────────────────────────────────────────────
async function loadHistory() {
  try {
    const res = await fetch(`${API}/history`);
    const data = await res.json();
    UI.renderHistory(data.runs || []);
  } catch (err) {
    console.error('History load error:', err);
  }
}

async function loadHistoryRun(runId) {
  UI.showLoading('이력 불러오는 중...');
  try {
    const res = await fetch(`${API}/history/${runId}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    AppState.runId = runId;
    AppState.items = data.items;

    // 품목 탭으로 이동
    document.getElementById('upload-result').classList.remove('hidden');
    document.getElementById('meta-card').style.display = '';

    const summary = {
      skuCount: data.items.length,
      totalQty: data.items.reduce((s, it) => s + it.qty, 0),
      totalCBM: parseFloat((data.total_cbm || 0).toFixed(2)),
      totalWeight: parseFloat((data.total_weight || 0).toFixed(1)),
      longAxisCount: data.items.filter(it => Math.max(it.wMm, it.dMm, it.hMm) > 1700).reduce((s, it) => s + it.qty, 0),
      heavyShare: 0,
    };

    UI.renderSummaryStats(summary);
    UI.renderItemsTable(AppState.items);

    if (data.author) document.getElementById('input-author').value = data.author || '';
    if (data.project) document.getElementById('input-project').value = data.project || '';
    if (data.customer) document.getElementById('input-customer').value = data.customer || '';

    switchTab('upload');
    UI.showAlert('이력이 불러와졌습니다. 시뮬레이션을 다시 실행하세요.', 'info');
  } catch (err) {
    UI.showAlert(err.message, 'danger');
  } finally {
    UI.hideLoading();
  }
}

async function deleteHistoryRun(runId) {
  if (!confirm('이 이력을 삭제하시겠습니까?')) return;
  try {
    const res = await fetch(`${API}/history/${runId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('삭제 실패');
    UI.showAlert('이력이 삭제되었습니다.', 'success');
    loadHistory();
  } catch (err) {
    UI.showAlert(err.message, 'danger');
  }
}
