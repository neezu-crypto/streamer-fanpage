// 닉네임 핀볼(2026-12-14, 관리자 전용 시험 탭). docs/채팅참여_손들기_설계.md §4-2
// 흐름: 닉네임 수집 → 출발 칸에 공이 모임 → [시작] 단체 출발 → 장애물 → 섞는 통 → 골인 순서대로 순위.
// 공 개수로 맵 자동 선택, 1배속 기준 첫 골 ≈ 20초·마지막 골 ≈ 60초(pinball-engine.js).
// 인원·시간 제한 없음, 배속 1×/2×/4×. 닉네임은 이 화면 메모리에서만 쓰고 저장하지 않는다.
// '!손' 채팅 모집(2026-12-15, 숲 답변 §9 반영): 모집 중 방송 화면에 '!손 입력 시 게임 등록 + 닉네임 방송 표시'를 먼저 안내.
// 중복 방지용 아이디는 이 화면 메모리(Set)에서만 쓰고 저장·전송하지 않는다. 숲 SDK 연결은 숲 확인 후(지금은 관리자 시험용 가상 채팅).
import { W, STEP, createRace } from './pinball-engine.js?v=20261215-bounce2';

const COLORS = ['#ff6b8b', '#ffb84d', '#ffe066', '#6fd08c', '#4dc3ff', '#8c7bff', '#ff8fd8', '#5ee0c8', '#ff9966', '#b0e057'];
const PHYSICS_BUDGET_MS = 9; // 60fps 방어: 한 프레임 물리 계산 상한

function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function parseNames(text) { return String(text || '').split(/[\n,]+/).map((s) => s.trim().slice(0, 12)).filter(Boolean); }

export function renderPinballSection() {
  const section = el('section', 'content-card pinball-card');
  section.id = 'pinballSection';
  const head = el('div', 'pinball-head');
  head.append(el('h3', '', '🎯 핀볼'), el('p', 'pinball-sub', '관리자 시험용 · 공 개수에 맞는 맵이 자동으로 골라지고, 1배속 기준 첫 골 약 20초·마지막 골 약 1분에 끝나요. 닉네임은 저장하지 않아요.'));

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
  // 채팅 '!손' 모집
  const recruit = el('div', 'pinball-recruit');
  const recruitBtn = el('button', 'button button-primary', "💬 '!손' 모집 시작"); recruitBtn.type = 'button';
  const recruitState = el('span', 'pinball-recruit-state', '모집 꺼짐');
  const fakeBtn = el('button', 'button', "시험: 가상 채팅 '!손' 5명"); fakeBtn.type = 'button';
  const recruitRow = el('div', 'pinball-row'); recruitRow.append(recruitBtn, recruitState, fakeBtn);
  const notice = el('p', 'pinball-notice', "모집을 켜면 방송 화면에 \"채팅에 !손을 입력하면 게임에 등록되고, 닉네임이 방송 화면에 표시돼요\" 안내가 먼저 나와요. 같은 시청자는 한 번만 등록돼요. 닉네임과 중복 확인용 아이디는 이 화면에서만 쓰고 서버에 저장하지 않으며, 화면을 닫거나 초기화하면 사라져요.");
  recruit.append(recruitRow, notice);
  controls.prepend(recruit);
  const stage = el('div', 'pinball-stage');
  const canvas = el('canvas', 'pinball-canvas');
  //  게임 중엔 설정 UI를 숨기고, 판 구석 ⚙ 버튼(또는 Esc)으로 잠깐 다시 연다(2026-12-18)
  const gearBtn = el('button', 'pinball-gear', '⚙'); gearBtn.type = 'button'; gearBtn.title = '설정 보이기/숨기기 (Esc)'; gearBtn.setAttribute('aria-label', '설정 보이기/숨기기');
  stage.append(canvas, gearBtn);
  section.append(head, controls, stage);

  // ── 상태 ──
  let names = [];
  let race = createRace([]);
  let phase = 'collect'; // collect | race | done
  let speed = 1; let acc = 0; let camY = 0;
  let raf = 0; let last = 0; let visible = false;
  let paused = false; let uiPeek = false;
  let recruiting = false; const chatIds = new Set(); let joinPops = [];

  function rebuild() { race = createRace(names); race.balls.forEach((b, i) => { b.colorIndex = i % COLORS.length; }); }
  function addNames(list) {
    if (phase !== 'collect' || !list.length) return;
    names = names.concat(list); rebuild(); updateUi(); kick();
  }
  // 채팅 한 줄 처리: 모집 중 + 정확히 '!손'만. 다른 채팅은 읽고 바로 버린다(저장·기록 없음).
  function onChat(msg) {
    if (!recruiting || phase !== 'collect' || !msg || String(msg.text || '').trim() !== '!손') return false;
    const id = String(msg.id || ''); const nick = String(msg.nickname || '').trim().slice(0, 12);
    if (!id || !nick || chatIds.has(id)) return false;
    chatIds.add(id); addNames([nick]); joinPops.push({ name: nick, t: 0 }); if (joinPops.length > 6) joinPops.shift();
    return true;
  }
  function setRecruiting(on) { recruiting = !!on && phase === 'collect'; updateUi(); kick(); }
  function updateUi() {
    recruitBtn.textContent = recruiting ? '모집 마감' : "💬 '!손' 모집 시작";
    recruitBtn.disabled = phase !== 'collect';
    recruitState.textContent = recruiting ? `모집 중 · ${chatIds.size}명 참여` : '모집 꺼짐';
    recruitState.classList.toggle('is-on', recruiting);
    fakeBtn.disabled = !recruiting;
    count.textContent = `${names.length}명${names.length ? ` · 맵: ${race.map.name}` : ''}`;
    startBtn.textContent = phase === 'race' ? (paused ? '▶ 계속' : '⏸ 일시정지') : phase === 'done' ? '↻ 다시' : '▶ 시작';
    startBtn.disabled = phase === 'collect' && names.length < 1;
    //  설정 UI: 모으는 중·끝난 뒤엔 보이고, 경주 중엔 숨김(⚙·Esc·일시정지로 잠깐 보기)
    const hideUi = phase === 'race' && !paused && !uiPeek;
    section.classList.toggle('is-racing', hideUi);
    gearBtn.hidden = phase !== 'race';
    addBtn.disabled = sampleBtn.disabled = input.disabled = phase !== 'collect';
    speedBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed)));
  }
  function start() {
    if (phase === 'race') { paused = !paused; uiPeek = false; updateUi(); kick(); return; }
    if (phase === 'done') { rebuild(); phase = 'collect'; camY = 0; }
    if (!names.length) return;
    recruiting = false; paused = false; uiPeek = false; phase = 'race'; acc = 0; race.start(); updateUi(); kick();
    stage.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function reset() { names = []; chatIds.clear(); joinPops = []; recruiting = false; rebuild(); phase = 'collect'; paused = false; uiPeek = false; camY = 0; updateUi(); kick(); }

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
    //  좁은 화면(모바일)은 순위표를 판 아래로 내린다
    const narrow = cw < 600;
    const panelW = narrow ? cw : Math.min(300, cw * 0.28);
    const panelH = narrow ? Math.min(170, ch * 0.3) : ch;
    const boardW = narrow ? cw : cw - panelW;
    //  '!손' 모집 안내는 판 바깥 위쪽 띠에 그린다(판을 가리지 않게)
    const bandH = recruiting ? Math.min(110, ch * 0.16) : 0;
    const bh2 = ch - bandH - (narrow ? panelH : 0);
    const scale = Math.min(boardW / W, bh2 / 700);
    const viewH = bh2 / scale;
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
    ctx.save(); ctx.beginPath(); ctx.rect(0, bandH, boardW, bh2); ctx.clip(); ctx.translate(offX, bandH); ctx.scale(scale, scale); ctx.translate(0, -camY);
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
      const fs = Math.max(10, Math.min(15, live[0]?.r * 1.4 || 12)) / Math.max(scale, 0.5);
      labeled.forEach((b, i) => {
        if (b.y < t0 || b.y > t1) return;
        //  출발 칸에서 붙어 있는 공은 이름이 겹치지 않게 위아래로 엇갈려 적는다
        const ly = b.y - b.r - 3 - (phase === 'collect' ? (i % 3) * fs * 1.1 : 0);
        ctx.font = `bold ${fs}px sans-serif`;
        ctx.strokeText(b.name, b.x, ly); ctx.fillText(b.name, b.x, ly);
      });
    }
    ctx.restore();
    // 순위표
    const panelX = narrow ? 0 : boardW, panelY = narrow ? ch - panelH : 0;
    const px = panelX + 10, pw = panelW - 20;
    ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.save(); ctx.translate(0, panelY);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffe066'; ctx.font = 'bold 18px sans-serif';
    const fin = race.finished;
    ctx.fillText(phase === 'collect' ? `참가 ${names.length}명` : phase === 'done' ? '🏆 최종 순위' : `골인 ${fin.length} / ${names.length}`, px, 30);
    ctx.fillStyle = '#b9a8ff'; ctx.font = '12px sans-serif';
    ctx.fillText(names.length ? `맵: ${race.map.name}${phase === 'race' ? ` · ${Math.floor(race.time)}초` : ''}` : '', px, 48);
    const lineH = 24; const rows = Math.max(1, Math.floor((panelH - 66) / lineH));
    const count2 = phase === 'collect' ? names.length : fin.length;
    const startIdx = phase === 'race' ? Math.max(0, count2 - rows) : 0;
    ctx.font = '15px sans-serif';
    for (let i = startIdx; i < Math.min(count2, startIdx + rows); i += 1) {
      const yy = 72 + (i - startIdx) * lineH;
      ctx.fillStyle = phase !== 'collect' && i < 3 ? ['#ffd700', '#e0e0e0', '#e6a15a'][i] : '#e8e2ff';
      const label = phase === 'collect' ? names[i] : `${i + 1}. ${fin[i].name}`;
      ctx.fillText(label.length > 16 ? `${label.slice(0, 16)}…` : label, px, yy, pw);
    }
    ctx.restore();
    // 모집 안내(방송 화면에 그대로 보임): '!손' 입력 시 등록 + 닉네임 표시를 먼저 알린다
    if (recruiting) {
      const bw = boardW - 24, bx = 12, by = 8, bh = bandH - 16, k = bh / 92;
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 16); ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = '#c2477a'; ctx.font = `bold ${Math.round(30 * k)}px sans-serif`;
      ctx.fillText('💬 채팅에 !손 입력하고 참여!', boardW / 2, by + 42 * k, bw - 24);
      ctx.fillStyle = '#5b4a66'; ctx.font = `${Math.round(15 * k)}px sans-serif`;
      ctx.fillText('입력하면 게임에 등록되고, 닉네임이 방송 화면에 표시돼요', boardW / 2, by + 72 * k, bw - 24);
      joinPops.forEach((p, i) => {
        p.t += dtReal; const a = Math.max(0, 1 - p.t / 3); if (!a) return;
        ctx.globalAlpha = a; ctx.fillStyle = '#ffe066'; ctx.font = 'bold 18px sans-serif';
        ctx.fillText(`🙋 ${p.name}님 참여!`, boardW / 2, by + bh + 30 + i * 24 - p.t * 8); ctx.globalAlpha = 1;
      });
      joinPops = joinPops.filter((p) => p.t < 3);
    }
    if (speed > 1 && phase === 'race') { ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.fillText(`${speed}×`, 10, ch - 12); }
  }

  // ── 반복(경과 시간 기준, 화면 밖·탭 숨김이면 정지) ──
  function frame(now) {
    raf = 0;
    if (!visible || document.hidden || !section.isConnected) return;
    const dtReal = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (phase === 'race' && !paused) {
      acc += dtReal * speed; let n = 0;
      // 60fps 방어: 배속만큼만(+여유) 계산하고, 물리가 9ms를 넘으면 화면을 끊지 않고 경주를 잠깐 느리게 한다
      const cap = Math.ceil(speed * 4) + 2; const tStart = performance.now();
      while (acc >= STEP && n < cap && (n < 2 || performance.now() - tStart < PHYSICS_BUDGET_MS)) { race.step(STEP); acc -= STEP; n += 1; }
      if (acc >= STEP) acc = 0;
      if (race.done()) { phase = 'done'; paused = false; uiPeek = false; updateUi(); }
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
  recruitBtn.addEventListener('click', () => setRecruiting(!recruiting));
  const FAKE = ['응원요정', '별빛팬', '구름사탕', '라임소다', '포근이', '새벽달', '말랑콩', '초코칩', '바닐라', '햇살한줌'];
  let fakeSeq = 0;
  fakeBtn.addEventListener('click', () => { for (let i = 0; i < 5; i += 1) { const k = fakeSeq++; const nick = k < FAKE.length ? FAKE[k] : `시청자${k + 1}`; setTimeout(() => onChat({ id: `fake_${k}`, nickname: nick, text: '!손' }), i * 450); } });
  startBtn.addEventListener('click', start);
  gearBtn.addEventListener('click', () => { uiPeek = !uiPeek; updateUi(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && phase === 'race' && section.isConnected && visible && !document.fullscreenElement) { uiPeek = !uiPeek; updateUi(); } });
  resetBtn.addEventListener('click', reset);
  speedBtns.forEach((b) => b.addEventListener('click', () => { speed = Number(b.dataset.speed); updateUi(); }));
  fullBtn.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else stage.requestFullscreen?.(); });
  updateUi();
  section.__pinball = { onChat, setRecruiting, addNames, start, reset, setSpeed: (s) => { speed = s; updateUi(); }, state: () => ({ phase, map: race.map.id, total: names.length, finished: race.finished.map((b) => b.name), raceTime: race.time }) };
  return section;
}
