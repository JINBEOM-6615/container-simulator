// 3D 렌더링 모듈 (Three.js)
'use strict';

const Renderer3D = (() => {
  let scene, camera, renderer, controls;
  let containerMesh = null;
  let itemMeshes = [];
  let dunnageMeshes = [];
  let cogMarker = null;
  let currentPlacements = [];
  let currentDunnages = [];
  let currentContainerDims = null;
  let isInitialized = false;
  let playbackIndex = 0;
  let isPlaying = false;
  let playbackTimer = null;
  let viewMode = 'normal';
  let raycaster, mouse;
  let hoveredMesh = null;

  // SKU별 색상 팔레트
  const skuColors = {};
  const colorPalette = [
    0x4e9af1, 0x5cb85c, 0xe8a838, 0xe85c5c, 0x9b59b6,
    0x1abc9c, 0x3498db, 0xe74c3c, 0x2ecc71, 0xf39c12,
    0x16a085, 0x8e44ad, 0x27ae60, 0xc0392b, 0xd35400,
    0x2980b9, 0x7f8c8d, 0x2c3e50, 0xf1c40f, 0x1abc9c,
  ];
  let colorIdx = 0;

  function getSkuColor(skuName, isHeavy, isLongAxis) {
    if (isHeavy) return 0x9333ea;    // 보라색: 중량물
    if (isLongAxis) return 0xdc2626; // 빨간색: 장축품
    if (!skuColors[skuName]) {
      skuColors[skuName] = colorPalette[colorIdx % colorPalette.length];
      colorIdx++;
    }
    return skuColors[skuName];
  }

  function init(canvasEl, width, height) {
    if (isInitialized) {
      renderer.setSize(width, height);
      return;
    }

    // THREE 로드 확인
    if (typeof THREE === 'undefined') {
      console.error('[Renderer3D] Three.js가 로드되지 않았습니다. CDN 차단 여부를 확인하세요.');
      return;
    }

    // 카메라 타겟 초기화 (THREE 로드 후)
    if (!target) target = new THREE.Vector3(3000, 1200, 6000);

    // 씬
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a1a);
    scene.fog = new THREE.Fog(0x0a0a1a, 15000, 50000);

    // 카메라
    camera = new THREE.PerspectiveCamera(50, width / height, 1, 100000);
    camera.position.set(8000, 6000, 8000);
    camera.lookAt(0, 0, 0);

    // 렌더러
    renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;

    // 조명
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(10000, 15000, 10000);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const dirLight2 = new THREE.DirectionalLight(0x8899ff, 0.3);
    dirLight2.position.set(-10000, 5000, -5000);
    scene.add(dirLight2);

    // 그리드
    const gridHelper = new THREE.GridHelper(30000, 30, 0x222244, 0x1a1a33);
    gridHelper.position.y = -10;
    scene.add(gridHelper);

    // 레이캐스터 (hover)
    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    // OrbitControls (간이 구현)
    setupOrbitControls(canvasEl);

    // 이벤트
    canvasEl.addEventListener('mousemove', onMouseMove);

    // 윈도우 리사이즈
    window.addEventListener('resize', () => {
      const c = canvasEl.parentElement;
      if (c) {
        const w = c.clientWidth;
        const h = c.clientHeight;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    });

    isInitialized = true;
    animate();
  }

  // ── 간이 OrbitControls ─────────────────────────────
  let isDragging = false, isRightDragging = false;
  let lastMouse = { x: 0, y: 0 };
  let spherical = { theta: Math.PI / 4, phi: Math.PI / 3, radius: 15000 };
  let target = null; // init() 내부에서 THREE 로드 후 초기화

  function setupOrbitControls(canvas) {
    canvas.addEventListener('mousedown', e => {
      if (e.button === 0) isDragging = true;
      if (e.button === 2) isRightDragging = true;
      lastMouse = { x: e.clientX, y: e.clientY };
    });

    canvas.addEventListener('mousemove', e => {
      const dx = e.clientX - lastMouse.x;
      const dy = e.clientY - lastMouse.y;

      if (isDragging) {
        spherical.theta -= dx * 0.005;
        spherical.phi = Math.max(0.1, Math.min(Math.PI - 0.1, spherical.phi + dy * 0.005));
        updateCamera();
      }
      if (isRightDragging) {
        const speed = spherical.radius * 0.001;
        const right = new THREE.Vector3();
        const up = new THREE.Vector3(0, 1, 0);
        const forward = new THREE.Vector3().subVectors(target, camera.position).normalize();
        right.crossVectors(forward, up).normalize();
        target.addScaledVector(right, -dx * speed);
        target.addScaledVector(up, dy * speed);
        updateCamera();
      }

      lastMouse = { x: e.clientX, y: e.clientY };
    });

    canvas.addEventListener('mouseup', () => { isDragging = false; isRightDragging = false; });
    canvas.addEventListener('mouseleave', () => { isDragging = false; isRightDragging = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    canvas.addEventListener('wheel', e => {
      spherical.radius = Math.max(2000, Math.min(50000, spherical.radius * (1 + e.deltaY * 0.001)));
      updateCamera();
    }, { passive: true });
  }

  function updateCamera() {
    const x = target.x + spherical.radius * Math.sin(spherical.phi) * Math.sin(spherical.theta);
    const y = target.y + spherical.radius * Math.cos(spherical.phi);
    const z = target.z + spherical.radius * Math.sin(spherical.phi) * Math.cos(spherical.theta);
    camera.position.set(x, y, z);
    camera.lookAt(target);
  }

  function resetCamera() {
    if (currentContainerDims) {
      const { W, D, H } = currentContainerDims;
      spherical = { theta: Math.PI / 4, phi: Math.PI / 3.5, radius: Math.max(W, D, H) * 2.5 };
      target = new THREE.Vector3(W / 2, H / 2, D / 2);
    } else {
      spherical = { theta: Math.PI / 4, phi: Math.PI / 3, radius: 15000 };
      target = new THREE.Vector3(3000, 1200, 6000);
    }
    updateCamera();
  }

  // ── 애니메이션 루프 ───────────────────────────────
  function animate() {
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
  }

  // ── hover 처리 ────────────────────────────────────
  function onMouseMove(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(itemMeshes);

    const infoEl = document.getElementById('viewer-info');
    if (intersects.length > 0) {
      const mesh = intersects[0].object;
      const ud = mesh.userData;

      if (hoveredMesh && hoveredMesh !== mesh) {
        hoveredMesh.material.emissive.setHex(0x000000);
      }
      mesh.material.emissive.setHex(0x334455);
      hoveredMesh = mesh;

      infoEl.style.display = 'block';
      document.getElementById('hover-sku').textContent = `📦 ${ud.skuName}`;
      document.getElementById('hover-dims').textContent = `치수: ${ud.wMm}×${ud.dMm}×${ud.hMm} mm`;
      document.getElementById('hover-weight').textContent = `중량: ${ud.weightKg} kg${ud.isHeavy ? ' ⚠️중량물' : ''}`;
      document.getElementById('hover-pos').textContent = `위치: x=${Math.round(ud.x/10)}cm, y=${Math.round(ud.y/10)}cm, z=${Math.round(ud.z/10)}cm`;
      document.getElementById('hover-order').textContent = `적재 순서: ${ud.placementOrder}번째`;
    } else {
      if (hoveredMesh) {
        hoveredMesh.material.emissive.setHex(0x000000);
        hoveredMesh = null;
      }
      infoEl.style.display = 'none';
    }
  }

  // ── 컨테이너 외형 생성 ─────────────────────────────
  function createContainer(W, D, H) {
    if (containerMesh) {
      scene.remove(containerMesh);
    }

    const group = new THREE.Group();

    // 컨테이너 바닥면
    const floorGeo = new THREE.BoxGeometry(W, 5, D);
    const floorMat = new THREE.MeshLambertMaterial({ color: 0x1a2a4a, opacity: 0.8, transparent: true });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(W/2, -2.5, D/2);
    group.add(floor);

    // 컨테이너 외곽선 (wireframe)
    const boxGeo = new THREE.BoxGeometry(W, H, D);
    const edges = new THREE.EdgesGeometry(boxGeo);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x4488cc, opacity: 0.6, transparent: true });
    const wireframe = new THREE.LineSegments(edges, lineMat);
    wireframe.position.set(W/2, H/2, D/2);
    group.add(wireframe);

    // 문쪽 표시 (앞면 반투명 패널)
    const doorGeo = new THREE.PlaneGeometry(W, H);
    const doorMat = new THREE.MeshBasicMaterial({
      color: 0x224488, opacity: 0.08, transparent: true, side: THREE.DoubleSide
    });
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(W/2, H/2, D);
    group.add(door);

    // "문" 텍스트 라인
    const doorLineGeo = new THREE.BoxGeometry(W, 5, 5);
    const doorLineMat = new THREE.MeshBasicMaterial({ color: 0xff8844 });
    const doorLine = new THREE.Mesh(doorLineGeo, doorLineMat);
    doorLine.position.set(W/2, H/2, D);
    group.add(doorLine);

    scene.add(group);
    containerMesh = group;
    currentContainerDims = { W, D, H };

    // 카메라 재조정
    resetCamera();
  }

  // ── 아이템 메시 생성 ──────────────────────────────
  function createItemMesh(p, visible = true) {
    const { x, y, z, placedW: pw, placedD: pd, placedH: ph,
            skuName, weightKg, isHeavy, isLongAxis, placementOrder,
            wMm, dMm, hMm } = p;

    const color = getSkuColor(skuName, isHeavy, isLongAxis);

    const geo = new THREE.BoxGeometry(pw - 4, ph - 4, pd - 4);
    const mat = new THREE.MeshLambertMaterial({
      color,
      opacity: viewMode === 'heatmap' ? 0.9 : 0.85,
      transparent: true,
      emissive: 0x000000,
    });

    if (viewMode === 'heatmap') {
      // 중량에 따른 색상 (파랑=가벼움, 빨강=무거움)
      const normalized = Math.min(weightKg / 100, 1);
      const r = Math.floor(normalized * 255);
      const b = Math.floor((1 - normalized) * 255);
      mat.color.setRGB(r / 255, 0.2, b / 255);
    }

    const mesh = new THREE.Mesh(geo, mat);
    // Three.js 좌표: x=x, y=z(높이), z=y(깊이)
    mesh.position.set(x + pw/2, z + ph/2, y + pd/2);
    mesh.visible = visible;

    mesh.userData = { skuName, weightKg, isHeavy, isLongAxis, placementOrder, x, y, z, wMm, dMm, hMm };

    // 엣지 추가
    const edges = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, opacity: 0.3, transparent: true });
    const edgeMesh = new THREE.LineSegments(edges, edgeMat);
    mesh.add(edgeMesh);

    scene.add(mesh);
    return mesh;
  }

  // ── 덩니지 메시 ───────────────────────────────────
  function createDunnageMesh(d) {
    const { x, y, z, placedW: pw, placedD: pd, placedH: ph } = d;
    const geo = new THREE.BoxGeometry(pw - 2, ph - 2, pd - 2);
    const mat = new THREE.MeshLambertMaterial({
      color: 0x8899cc,
      opacity: 0.25,
      transparent: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x + pw/2, z + ph/2, y + pd/2);
    scene.add(mesh);
    return mesh;
  }

  // ── CoG 마커 ──────────────────────────────────────
  function createCoGMarker(cog) {
    if (cogMarker) scene.remove(cogMarker);

    const group = new THREE.Group();

    // 구
    const sphereGeo = new THREE.SphereGeometry(150, 16, 16);
    const sphereMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.5 });
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    group.add(sphere);

    // 수직선
    const lineGeo = new THREE.CylinderGeometry(20, 20, cog.z || 1000, 8);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, opacity: 0.5, transparent: true });
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.y = -(cog.z || 1000) / 2;
    group.add(line);

    group.position.set(cog.x || 0, cog.z || 0, cog.y || 0);
    scene.add(group);
    cogMarker = group;
  }

  // ── 메인: 적재 결과 렌더링 ────────────────────────
  function renderPacking(containerResult, showDunnage = true) {
    clearScene();

    const ct = containerResult.containerType;
    const dims = {
      '20ft': { W: 2352, D: 5900, H: 2390 },
      '40ft': { W: 2352, D: 12034, H: 2390 },
      '40HC': { W: 2352, D: 12034, H: 2697 },
    }[ct] || { W: 2352, D: 5900, H: 2390 };

    createContainer(dims.W, dims.D, dims.H);

    currentPlacements = containerResult.placements || [];
    currentDunnages = containerResult.dunnages || [];

    // 전체 아이템 렌더링 (초기 전부 표시)
    itemMeshes = currentPlacements.map(p => createItemMesh(p, true));

    // 덩니지 렌더링
    if (showDunnage) {
      dunnageMeshes = currentDunnages.map(d => createDunnageMesh(d));
    }

    // CoG 마커
    if (containerResult.cog) {
      createCoGMarker(containerResult.cog);
    }

    // 안정성 배지 업데이트
    updateStabilityBadge(containerResult.stats);

    // 재생 초기화
    playbackIndex = currentPlacements.length;
    updatePlaybackUI();
  }

  function clearScene() {
    itemMeshes.forEach(m => scene.remove(m));
    dunnageMeshes.forEach(m => scene.remove(m));
    if (cogMarker) scene.remove(cogMarker);
    if (containerMesh) scene.remove(containerMesh);
    itemMeshes = [];
    dunnageMeshes = [];
    cogMarker = null;
    containerMesh = null;
    Object.keys(skuColors).forEach(k => delete skuColors[k]);
    colorIdx = 0;
  }

  // ── 재생 컨트롤 ────────────────────────────────────
  function togglePlayback() {
    isPlaying = !isPlaying;
    document.getElementById('btn-play').textContent = isPlaying ? '⏸ 일시정지' : '▶ 재생';
    if (isPlaying) {
      if (playbackIndex >= currentPlacements.length) {
        playbackIndex = 0;
        itemMeshes.forEach(m => m.visible = false);
      }
      playNext();
    } else {
      clearTimeout(playbackTimer);
    }
  }

  function playNext() {
    if (!isPlaying || playbackIndex >= currentPlacements.length) {
      isPlaying = false;
      document.getElementById('btn-play').textContent = '▶ 재생';
      return;
    }
    itemMeshes[playbackIndex].visible = true;
    playbackIndex++;
    updatePlaybackUI();
    playbackTimer = setTimeout(playNext, 400);
  }

  function playbackPrev() {
    isPlaying = false;
    clearTimeout(playbackTimer);
    document.getElementById('btn-play').textContent = '▶ 재생';
    if (playbackIndex > 0) {
      playbackIndex--;
      itemMeshes[playbackIndex].visible = false;
      updatePlaybackUI();
    }
  }

  function playbackNext() {
    isPlaying = false;
    clearTimeout(playbackTimer);
    document.getElementById('btn-play').textContent = '▶ 재생';
    if (playbackIndex < currentPlacements.length) {
      itemMeshes[playbackIndex].visible = true;
      playbackIndex++;
      updatePlaybackUI();
    }
  }

  function updatePlaybackUI() {
    const label = document.getElementById('playback-step-label');
    const progress = document.getElementById('playback-progress');
    if (label) label.textContent = `${playbackIndex} / ${currentPlacements.length}`;
    if (progress && currentPlacements.length > 0) {
      progress.style.width = (playbackIndex / currentPlacements.length * 100) + '%';
    }
  }

  // ── 뷰 모드 변경 ──────────────────────────────────
  function setViewMode(mode) {
    viewMode = mode;
    itemMeshes.forEach((mesh, idx) => {
      const p = currentPlacements[idx];
      if (!p) return;
      if (mode === 'heatmap') {
        const normalized = Math.min(p.weightKg / 100, 1);
        const r = normalized;
        const b = 1 - normalized;
        mesh.material.color.setRGB(r, 0.2, b);
        mesh.material.opacity = 0.9;
      } else if (mode === 'cog') {
        mesh.material.opacity = 0.5;
        mesh.material.color.setHex(getSkuColor(p.skuName, p.isHeavy, p.isLongAxis));
      } else {
        mesh.material.opacity = 0.85;
        mesh.material.color.setHex(getSkuColor(p.skuName, p.isHeavy, p.isLongAxis));
      }
    });

    if (cogMarker) cogMarker.visible = (mode === 'cog' || mode === 'normal');
  }

  function updateStabilityBadge(stats) {
    const container = document.getElementById('stability-badge-container');
    if (!container || !stats) return;
    const support = stats.avgSupportRatio || 100;
    const grade = support >= 95 ? 'A' : support >= 80 ? 'B' : 'C';
    const gradeLabel = { A: '최우수', B: '양호', C: '주의' }[grade];
    container.innerHTML = `
      <div style="background:rgba(0,0,0,0.6); border-radius:8px; padding:8px 12px; text-align:center;">
        <div class="stability-badge badge-${grade}" style="width:40px; height:40px; font-size:18px; margin:0 auto 4px;">
          ${grade}
        </div>
        <div style="color:white; font-size:11px;">${gradeLabel}</div>
        <div style="color:rgba(255,255,255,0.6); font-size:10px;">지지율 ${support}%</div>
      </div>
    `;
  }

  return {
    init,
    renderPacking,
    resetCamera,
    setViewMode,
    togglePlayback,
    playbackPrev,
    playbackNext,
    clearScene,
  };
})();
