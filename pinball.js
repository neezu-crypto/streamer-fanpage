// 닉네임 핀볼(2026-12-14, 관리자 전용 시험 탭). docs/채팅참여_손들기_설계.md §4-2
// 흐름: 닉네임 수집 → 출발 칸에 공이 모임 → [시작] 단체 출발 → 장애물 → 섞는 통 → 골인 순서대로 순위.
// 공 개수로 맵 자동 선택, 1배속 기준 첫 골 ≈ 20초·마지막 골 ≈ 60초(pinball-engine.js).
// 인원·시간 제한 없음, 배속 1×/2×/4×. 닉네임은 이 화면 메모리에서만 쓰고 저장하지 않는다.
// '!손' 채팅 수집은 숲 답변 후 연결(지금은 직접 입력).
import { W, STEP, createRace } from './pinball-engine.js?v=20261214-pinball2';

const COLORS = ['#ff6b8b', '#ffb84d', '#ffe066', '#6fd08c', '#4dc3ff', '#8c7bff', '#ff8fd8', '#5ee0c8', '#ff9966', '#b0e057'];
const PHYSICS_BUDGET_MS = 9; // 60fps 방어: 한 프레임 물리 계산 상한

function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function parseNames(text) { return String(text || '').split(/[\n,]+/).map((s) => s.trim().slice(0, 12)).filter(Boolean); }

export function renderPinballSection() {
  const section = el('section', 'content-card pinball-card');
  section.id = 'pinballSection';
  const head = el('div', 'pinball-head');
  head.append(el('h3', '', '🎯 닉네임 핀볼'), el('p', 'pinball-sub', '관리자 시험용 · 공 개수에 맞는 맵이 자동으로 골라지고, 1배속 기준 첫 골 약 20초·마지막 골 약 1분에 끝나요. 닉네임은 저장하지 않아요.'));

  const input = el('textarea', 'pinball-input'); input.rows = 3; input.placeholder = '닉네임을 줄바꿈이나 쉼표로 넣어 주세요 (예: 유하띠, 온이유, 응원요정)';
  const addBtn = el('button', 'button button-primary', '공 추가'); addBtn.type = 'button';
  const sampleBtn = el('button', 'button', '예시 30명'); sampleBtn.type = 'button';
  const startBtn = el('button', 'button button-primary pinball-start', '▶ 시작'); startBtn.type = 'button';
  const resetBtn = el('button', 'button', '초기화'); resetBtn.type = 'button';
  const fullBtn = el('button', 'button', '⛶ 크게 보기'); fullBtn.type = 'button';
  const speedWrap = el('div', 'pinball-speed'); speedWrap.setAttribute('role', 'group'); speedWrap.setAttribute('aria-label', '배속');
  const speedBtns = [1, 2, 4].map((s) => { const b = el('button', 'button pinball-speed-btn', `${s}×`); b.type = 'button'; b.dataset.speed = String(s); speedWrap.append(b); return b; });
  const count = el('span', 'pinball-count', '0명');
  const controls = el('div', 'pinball-controls');
  const row1 = el('div', 'pinball-row'); row1.append(addBtn, sampleBtn, count);
  const row2 = el('div', 'pinball-row'); row2.append(startBtn, speedWrap, resetBtn, fullBtn);
  controls.append(input, row1, row2);
  const stage = el('div', 'pinball-stage');
  const canvas = el('canvas', 'pinball-canvas');
  stage.append(canvas);
  section.append(head, controls, stage);

  // ── 상태 ──
  let names = [];
  let race = createRace([]);
  let phase = 'collect'; // collect | race | done
  let speed = 1; let acc = 0; let camY = 0;
  let raf = 0; let last = 0; let visible = false;

  function rebuild() { race = createRace(names); race.balls.forEach((b, i) => { b.colorIndex = i % COLORS.length; }); }
  function addNames(list) {
    if (phase !== 'collect' || !list.length) return;
    names = names.concat(list); rebuild(); updateUi(); kick();
  }
  function updateUi() {
    count.textContent = `${names.length}명${names.length ? ` · 맵: ${race.map.name}` : ''}`;
    startBtn.disabled = phase !== 'collect' || names.length < 1;
    addBtn.disabled = sampleBtn.disabled = input.disabled = phase !== 'collect';
    speedBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed)));
  }
  function start() { if (phase !== 'collect' || !names.length) return; phase = 'race'; acc = 0; race.start(); updateUi(); kick(); }
  function reset() { names = []; rebuild(); phase = 'collect'; camY = 0; updateUi(); kick(); }

  // ── 그리기 ──
  const ctx = canvas.getContext('2d');
  function draw(dtReal) {
    const course = race.course;
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(rect.width)), ch = Math.max(1, Math.round(rect.height));
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1d1830'; ctx.fillRect(0, 0, cw, ch);
    const panelW = Math.min(260, cw * 0.32);
    const boardW = cw - panelW;
    const scale = Math.min(boardW / W, ch / 700);
    const viewH = ch / scale;
    const offX = (boardW - W * scale) / 2;
    const live = phase === 'collect' ? race.balls : race.live;
    // 선두 5명(정렬 없이 한 번 훑기)
    const leaders = [];
    for (const b of live) {
      if (leaders.length < 5) { leaders.push(b); leaders.sort((p, q) => q.y - p.y); }
      else if (b.y > leaders[4].y) { leaders[4] = b; leaders.sort((p, q) => q.y - p.y); }
    }
    // 카메라: 모으는 중엔 출발 칸, 경주 중엔 맨 앞 미완주 공(통 아래로는 내려가지 않음), 끝나면 골
    let target;
    if (phase === 'collect') target = course.startH - viewH * 0.85;
    else if (live.length) target = Math.min(leaders[0].y - viewH * 0.55, course.H - viewH);
    else target = course.H - viewH;
    target = Math.max(0, Math.min(course.H - viewH, target));
    const ease = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, dtReal * 4);
    camY += (target - camY) * ease;
    ctx.save(); ctx.translate(offX, 0); ctx.scale(scale, scale); ctx.translate(0, -camY);
    ctx.fillStyle = '#2a2342'; ctx.fillRect(0, 0, W, course.H);
    const t0 = camY - 40, t1 = camY + viewH + 40;
    // 섞는 통 표시
    ctx.fillStyle = 'rgba(94,224,200,.07)'; ctx.fillRect(0, course.bowlTop, W, course.gateY - course.bowlTop);
    // 골 줄
    ctx.fillStyle = '#ffe066'; ctx.fillRect(0, course.goalY, W, 4);
    ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('GOAL', W / 2, course.goalY + 34);
    ctx.lineCap = 'round';
    for (const s of course.segs) {
      if ((s.startGate || s.exitGate) && s.open) continue;
      if (Math.max(s.ay, s.by) < t0 || Math.min(s.ay, s.by) > t1) continue;
      ctx.strokeStyle = s.startGate ? '#ffb84d' : s.exitGate ? '#ff6b8b' : '#b9a8ff'; ctx.lineWidth = s.startGate || s.exitGate ? 6 : 5;
      ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
    }
    ctx.fillStyle = '#d9d0ff'; ctx.beginPath();
    for (const c of course.circles) { if (c.bumper || c.y < t0 || c.y > t1) continue; ctx.moveTo(c.x + c.r, c.y); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); }
    ctx.fill();
    for (const c of course.circles) {
      if (!c.bumper || c.y < t0 || c.y > t1) continue;
      if (c.flash) c.flash = Math.max(0, c.flash - dtReal);
      ctx.fillStyle = c.flash ? '#fff3a8' : '#ff6b8b'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#5ee0c8'; ctx.lineWidth = 8;
    for (const s of course.spinners) {
      if (s.cy < t0 - s.len || s.cy > t1 + s.len) continue;
      const hx = Math.cos(s.angle) * s.len / 2, hy = Math.sin(s.angle) * s.len / 2;
      ctx.beginPath(); ctx.moveTo(s.cx - hx, s.cy - hy); ctx.lineTo(s.cx + hx, s.cy + hy); ctx.stroke();
    }
    // 공: 화면 안만, 같은 색끼리 한 번에
    for (let ci = 0; ci < COLORS.length; ci += 1) {
      ctx.fillStyle = COLORS[ci]; ctx.beginPath();
      for (const b of live) { if (b.colorIndex !== ci || b.y < t0 || b.y > t1) continue; ctx.moveTo(b.x + b.r, b.y); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); }
      ctx.fill();
    }
    const showAll = names.length <= 12;
    const labeled = showAll ? live : phase === 'race' ? leaders : [];
    if (labeled.length) {
      ctx.textAlign = 'center'; ctx.lineWidth = 3 / scale; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.fillStyle = '#fff';
      for (const b of labeled) {
        if (b.y < t0 || b.y > t1) continue;
        ctx.font = `bold ${Math.max(10, Math.min(15, b.r * 1.4)) / Math.max(scale, 0.5)}px sans-serif`;
        ctx.strokeText(b.name, b.x, b.y - b.r - 3); ctx.fillText(b.name, b.x, b.y - b.r - 3);
      }
    }
    ctx.restore();
    // 순위표
    const px = boardW + 10, pw = panelW - 20;
    ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(boardW, 0, panelW, ch);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffe066'; ctx.font = 'bold 18px sans-serif';
    const fin = race.finished;
    ctx.fillText(phase === 'collect' ? `참가 ${names.length}명` : phase === 'done' ? '🏆 최종 순위' : `골인 ${fin.length} / ${names.length}`, px, 30);
    ctx.fillStyle = '#b9a8ff'; ctx.font = '12px sans-serif';
    ctx.fillText(names.length ? `맵: ${race.map.name}${phase === 'race' ? ` · ${Math.floor(race.time)}초` : ''}` : '', px, 48);
    const lineH = 24; const rows = Math.floor((ch - 66) / lineH);
    const count2 = phase === 'collect' ? names.length : fin.length;
    const startIdx = phase === 'race' ? Math.max(0, count2 - rows) : 0;
    ctx.font = '15px sans-serif';
    for (let i = startIdx; i < Math.min(count2, startIdx + rows); i += 1) {
      const yy = 72 + (i - startIdx) * lineH;
      ctx.fillStyle = phase !== 'collect' && i < 3 ? ['#ffd700', '#e0e0e0', '#e6a15a'][i] : '#e8e2ff';
      const label = phase === 'collect' ? names[i] : `${i + 1}. ${fin[i].name}`;
      ctx.fillText(label.length > 16 ? `${label.slice(0, 16)}…` : label, px, yy, pw);
    }
    if (speed > 1 && phase === 'race') { ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.fillText(`${speed}×`, 10, ch - 12); }
  }

  // ── 반복(경과 시간 기준, 화면 밖·탭 숨김이면 정지) ──
  function frame(now) {
    raf = 0;
    if (!visible || document.hidden || !section.isConnected) return;
    const dtReal = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (phase === 'race') {
      acc += dtReal * speed; let n = 0;
      // 60fps 방어: 배속만큼만(+여유) 계산하고, 물리가 9ms를 넘으면 화면을 끊지 않고 경주를 잠깐 느리게 한다
      const cap = Math.ceil(speed * 4) + 2; const tStart = performance.now();
      while (acc >= STEP && n < cap && (n < 2 || performance.now() - tStart < PHYSICS_BUDGET_MS)) { race.step(STEP); acc -= STEP; n += 1; }
      if (acc >= STEP) acc = 0;
      if (race.done()) { phase = 'done'; updateUi(); }
    }
    draw(dtReal);
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
  const io = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); if (visible) kick(); });
  io.observe(stage);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  window.addEventListener('resize', () => kick());

  addBtn.addEventListener('click', () => { const list = parseNames(input.value); if (!list.length) return; addNames(list); input.value = ''; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addBtn.click(); });
  sampleBtn.addEventListener('click', () => addNames(Array.from({ length: 30 }, (_, i) => `시청자${String(names.length + i + 1).padStart(2, '0')}`)));
  startBtn.addEventListener('click', start);
  resetBtn.addEventListener('click', reset);
  speedBtns.forEach((b) => b.addEventListener('click', () => { speed = Number(b.dataset.speed); updateUi(); }));
  fullBtn.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else stage.requestFullscreen?.(); });
  updateUi();
  section.__pinball = { addNames, start, reset, setSpeed: (s) => { speed = s; updateUi(); }, state: () => ({ phase, map: race.map.id, total: names.length, finished: race.finished.map((b) => b.name), raceTime: race.time }) };
  return section;
}
