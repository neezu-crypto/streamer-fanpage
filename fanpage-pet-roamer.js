// 팬페이지를 돌아다니는 다마고치 펫(2026-12-22).
// - 분양받은 펫이 있는 팬페이지에서만 보인다. 다마고치 탭에서는 자기 방에 있으므로 숨긴다.
// - 데이터: 이미 공개된 펫 요약 한 경로를 REST로 1번 읽는다(callable·실시간 구독 없음, 이 탭에서 10분 기억).
//   다마고치 탭에서 분양·돌봄을 하면 그때 받은 응답을 그대로 이어받는다(추가 호출 없음).
// - 펫 그림·CSS는 상점 모듈을 쓰고, 펫이 있을 때만 받는다.
// - 이동은 경과 시간 기준. 쉬는 동안·탭 숨김·동작 줄이기에서는 이동 프레임을 돌리지 않는다.
const SHOP_BASE = 'https://neezu-crypto.github.io/streamer-game-series-shop/';
const SHOP_V = '?v=20261202-ribbon1'; // tamagotchi-care-view.js의 SHOP_V와 맞춘다(같은 파일을 두 번 받지 않게)
const PUBLIC_URL = 'https://streamer-fanpage-rtdb.firebaseio.com/streamerFanPageTamagotchiPublic';
const CACHE_KEY = 'fanpagePetPublic.v1';
const HIDE_KEY = 'fanpagePetHidden.v1';
const CACHE_MS = 10 * 60 * 1000;
const WALK_SPEED = 40; // px/초
const REST_MS = [2500, 7000];
const RING_REACH = 130; // 펫 중심에서 돌봄 버튼 바깥까지(fanpage-pet-care.js RING과 맞춘다)
const PANEL_TOP = 68; // 펫 중심에서 상태 카드 위쪽까지(CSS와 맞춘다)
const OPEN_SIZE = 132; // 펼쳤을 때 펫 폭(문지르기 쉽게 키운다)
const PANEL_HEIGHT = 104; // 상태 카드의 기본 높이(글이 길면 실제 높이로 다시 맞춘다)
const LEAVE_PX = 80; // 버튼·카드 바깥으로 마우스가 이만큼 벗어나면 접는다
const LEAVE_MS = 600; // 잠깐 벗어났다 돌아오는 것은 봐준다
const IDLE_MS = 8000; // 펫 관련 동작이 없을 때 접는 시간
const PENDING_KEY = 'fanpagePetCarePending.v1'; // 로그인 뒤 이어 할 돌봄(10분)
const STALE_SLEEP_MS = 6 * 60 * 60 * 1000; // 오래된 요약의 '자는 중'은 믿지 않는다
const INTERACTIVE = 'h1,h2,h3,a,button,input,textarea,select,label,summary,iframe,video,[role="button"],[role="tab"],[contenteditable="true"]';

const media = (query) => window.matchMedia(query).matches;
const reduced = () => media('(prefers-reduced-motion: reduce)');
const mobile = () => media('(max-width: 720px)');
const petSize = () => (mobile() ? 64 : 92);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const between = ([min, max]) => min + Math.random() * (max - min);

function readStore(store, key) { try { return JSON.parse(store().getItem(key) || '{}') || {}; } catch { return {}; } }
function writeStore(store, key, value) { try { store().setItem(key, JSON.stringify(value)); } catch { /* 저장 못 해도 동작 */ } }
const session = () => sessionStorage;
const local = () => localStorage;

export function petsFromSummary(summary, now = Date.now()) {
  const pets = summary && summary.pets && typeof summary.pets === 'object' ? summary.pets : {};
  const fresh = now - (Number(summary?.at) || 0) < STALE_SLEEP_MS;
  return Object.entries(pets).filter(([, pet]) => pet && typeof pet === 'object')
    .map(([petId, pet]) => ({ ...pet, petId, sleeping: pet.sleeping === true && fresh }))
    .sort((a, b) => (Number(a.adoptedAt) || 0) - (Number(b.adoptedAt) || 0) || a.petId.localeCompare(b.petId));
}
export const inHospital = (pet, now = Date.now()) => pet.condition === 'hospital' && !(Number(pet.hospitalUntil) > 0 && Number(pet.hospitalUntil) <= now);

async function readPets(streamerId) {
  const all = readStore(session, CACHE_KEY);
  const hit = all[streamerId];
  if (hit && Date.now() - hit.t < CACHE_MS) return petsFromSummary(hit.v);
  const response = await fetch(`${PUBLIC_URL}/${encodeURIComponent(streamerId)}.json`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const value = await response.json();
  // '펫 없음'은 기억하지 않는다(다른 탭에서 분양받고 돌아오면 바로 보이게).
  if (value?.pets) { all[streamerId] = { t: Date.now(), v: value }; writeStore(session, CACHE_KEY, all); }
  return petsFromSummary(value);
}
function forgetPets(streamerId) {
  const all = readStore(session, CACHE_KEY);
  if (all[streamerId]) { delete all[streamerId]; writeStore(session, CACHE_KEY, all); }
}

let petModule = null;
function loadPetModule() {
  if (!document.querySelector('link[data-tg-shop-css]')) {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.dataset.tgShopCss = '1';
    link.href = `${SHOP_BASE}tamagotchi.css${SHOP_V}`; document.head.append(link);
  }
  petModule ||= import(`${SHOP_BASE}tamagotchi-pet.js${SHOP_V}`).catch((error) => { petModule = null; throw error; });
  return petModule;
}

function createWalker({ pet, index, createMongsil, care: careOptions, onHide, onOpen }) {
  const petName = pet.nickname || '다마고치';
  const host = document.createElement('div'); host.className = 'fanpage-pet';
  const button = document.createElement('button'); button.type = 'button'; button.className = 'fanpage-pet-hit';
  button.setAttribute('aria-label', `${petName} 돌보기`); button.setAttribute('aria-expanded', 'false');
  const shadow = document.createElement('span'); shadow.className = 'fanpage-pet-shadow';
  const body = document.createElement('span'); body.className = 'fanpage-pet-body';
  button.append(shadow, body); host.append(button); document.body.append(host);

  const calm = reduced();
  const api = createMongsil(body, { color: pet.color || 'cream', reduced: calm, wear: pet.wear || null });
  api.setLowPower?.(true);

  let size = 0; let x = 0; let y = 0; let facing = 1;
  let target = null; let dragging = null; let away = false; let stopped = false; let open = false; let care = null;
  let condition = 'ok'; let resting = false; let moved = false; // moved: 방문자가 직접 옮긴 자리는 지킨다
  let frame = 0; let last = 0; let restTimer = 0; let idleTimer = 0; let scrollTimer = 0; let glideTimer = 0;

  const bounds = () => {
    const top = Math.max(0, document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0);
    return { minY: Math.min(top + 6, innerHeight / 2), maxX: Math.max(0, document.documentElement.clientWidth - size), maxY: Math.max(0, innerHeight - size - 10) };
  };
  const place = () => {
    host.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    body.style.transform = facing < 0 ? 'scaleX(-1)' : '';
  };
  // 짧게 미끄러지듯 옮긴다(동작 줄이기면 바로).
  function glide(nextX, nextY) {
    if (Math.hypot(nextX - x, nextY - y) < 1) return;
    x = nextX; y = nextY;
    if (!calm) { host.classList.add('is-gliding'); clearTimeout(glideTimer); glideTimer = setTimeout(() => host.classList.remove('is-gliding'), 450); }
    place();
  }
  const well = () => !api.isSleeping?.() && ['ok', 'low'].includes(condition);
  const canWalk = () => !stopped && !away && !document.hidden && !dragging && !calm && !open && well();
  // 쉬는 자리가 버튼·링크·제목을 덮는지(펫 자신은 빼고) 확인한다.
  const coversControl = (px, py) => [[0.5, 0.5], [0.2, 0.35], [0.8, 0.35], [0.2, 0.85], [0.8, 0.85]].some(([fx, fy]) => {
    const under = document.elementsFromPoint(px + size * fx, py + size * fy).find((node) => !node.closest('.fanpage-pet'));
    return !!under?.closest(INTERACTIVE);
  });
  // 아프거나 자는 펫(동작 줄이기 포함)은 왼쪽 아래 구석에서 쉰다. 구석의 버튼을 덮으면 옆으로 한 칸씩 비킨다.
  function goCorner() {
    if (moved || open) return;
    const b = bounds(); const first = 10 + index * (size + 6);
    const spots = [0, 1, 2].map((step) => Math.min(b.maxX, first + step * (size + 6)));
    glide(spots.find((spot) => !coversControl(spot, b.maxY)) ?? spots[0], b.maxY);
  }
  function rest(ms = between(REST_MS)) {
    target = null; clearTimeout(restTimer); restTimer = 0;
    if (canWalk()) restTimer = setTimeout(() => { restTimer = 0; if (canWalk()) setOff(); }, ms);
  }
  function setOff() {
    const b = bounds(); const reach = Math.min(420, Math.max(b.maxX, 160) * 0.6);
    let next = null;
    for (let i = 0; i < 10; i += 1) {
      const spot = { x: clamp(x + (Math.random() * 2 - 1) * reach, 0, b.maxX), y: clamp(y + (Math.random() * 2 - 1) * reach * 0.6, b.minY, b.maxY) };
      if (Math.hypot(spot.x - x, spot.y - y) < 40) continue;
      next = spot;
      if (!coversControl(spot.x, spot.y)) break;
    }
    if (!next) { rest(); return; }
    target = next; facing = next.x >= x ? 1 : -1;
    api.hold?.('산책', Math.hypot(next.x - x, next.y - y) / WALK_SPEED + 0.2, { quiet: true });
    last = performance.now(); if (!frame) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (!target || !canWalk()) return;
    if (mobile() && now - last < 32) { frame = requestAnimationFrame(tick); return; }
    const step = WALK_SPEED * Math.min(0.1, Math.max(0, now - last) / 1000); last = now;
    const dx = target.x - x; const dy = target.y - y; const distance = Math.hypot(dx, dy);
    if (distance <= step) { ({ x, y } = target); place(); rest(); return; }
    x += dx / distance * step; y += dy / distance * step; place();
    frame = requestAnimationFrame(tick);
  }
  function halt() { target = null; clearTimeout(restTimer); restTimer = 0; if (frame) cancelAnimationFrame(frame); frame = 0; }
  function settle(ms) { if (calm || !well()) goCorner(); else rest(ms); }

  // ---------- 돌봄 버튼 펼치기 ----------
  // 버튼이 항상 같은 모양으로 펼쳐지도록, 화면 끝에 있으면 펫이 안쪽으로 조금 옮겨 온다.
  function makeRoom() {
    const b = bounds(); const half = size / 2; const side = RING_REACH - half + 6;
    const below = PANEL_TOP - half + Math.max(PANEL_HEIGHT, host.querySelector('.fanpage-pet-panel')?.offsetHeight || 0);
    glide(clamp(x, side, Math.max(side, b.maxX - side)), clamp(y, Math.min(b.minY + side, b.maxY), Math.max(b.minY, b.maxY - below)));
  }
  async function openCare(pendingKind = '') {
    if (open || stopped) return;
    open = true; halt(); onOpen(); facing = 1; place(); api.setLowPower?.(mobile()); host.classList.add('is-open'); button.setAttribute('aria-expanded', 'true');
    makeRoom(); if (well()) api.play?.('기쁨', { hop: !calm, seconds: 1 });
    watchLeaving(true); keepOpen();
    try {
      const { createPetCare } = await import('./fanpage-pet-care.js?v=20261222-adopt2');
      if (stopped) return;
      care ||= createPetCare({ host, pet, petApi: api, calm, ...careOptions(pet, closeCare), onHide, onActivity: keepOpen, onLayout: () => { if (open) makeRoom(); } });
      if (!open) { care.close(); return; }
      await care.open(pendingKind);
      if (open) makeRoom();
    } catch (error) { console.warn('돌봄 버튼을 불러오지 못했어요:', error.message || error); closeCare(); }
  }
  function closeCare() {
    if (!open) return;
    open = false; api.setLowPower?.(true); clearTimeout(idleTimer); watchLeaving(false);
    if (host.contains(document.activeElement) && document.activeElement !== button) button.focus({ preventScroll: true });
    host.classList.remove('is-open'); button.setAttribute('aria-expanded', 'false'); care?.close(); settle(1200);
  }
  const onOutside = (event) => { if (!host.contains(event.target)) closeCare(); };
  function keepOpen() {
    clearTimeout(idleTimer);
    if (open) idleTimer = setTimeout(() => { if (pressing) keepOpen(); else closeCare(); }, IDLE_MS); // 누르고 있는 동안은 접지 않는다
  }
  // 마우스가 버튼·카드 둘레에서 멀어지면 접는다(터치는 바깥 누르기·시간으로만). 한 번도 들어온 적 없는 마우스는 무시한다(키보드로 연 경우).
  let pressing = false; let mouseInside = false; let leaveTimer = 0;
  const stayInside = () => { mouseInside = true; clearTimeout(leaveTimer); leaveTimer = 0; };
  const startLeaving = () => { if (mouseInside && !pressing && !leaveTimer) leaveTimer = setTimeout(() => { leaveTimer = 0; closeCare(); }, LEAVE_MS); };
  function onMouse(event) {
    if (event.pointerType !== 'mouse') return;
    const cx = x + size / 2; const cy = y + size / 2;
    const bottom = PANEL_TOP + Math.max(PANEL_HEIGHT, host.querySelector('.fanpage-pet-panel')?.offsetHeight || 0);
    const dx = Math.max(0, Math.abs(event.clientX - cx) - RING_REACH);
    const dy = Math.max(0, cy - RING_REACH - event.clientY, event.clientY - cy - bottom);
    if (Math.hypot(dx, dy) <= LEAVE_PX) stayInside(); else startLeaving();
  }
  const onPress = (event) => { if (host.contains(event.target)) { pressing = true; keepOpen(); } };
  const onRelease = () => { if (pressing) { pressing = false; keepOpen(); } };
  function watchLeaving(on) {
    const act = on ? 'addEventListener' : 'removeEventListener';
    document[act]('pointerdown', onOutside, true);
    window[act]('pointermove', onMouse, { passive: true }); document.documentElement[act]('mouseleave', startLeaving);
    window[act]('pointerdown', onPress, true); window[act]('pointerup', onRelease, true); window[act]('pointercancel', onRelease, true); window[act]('blur', onRelease);
    clearTimeout(leaveTimer); leaveTimer = 0; pressing = false; mouseInside = false;
  }
  host.addEventListener('keydown', (event) => { keepOpen(); if (event.key === 'Escape' && open) { closeCare(); button.focus(); } });

  // 짧게 누르면 돌봄 버튼, 끌면 옮기기. 이동·놓기는 window에서 pointerId로 받는다.
  let skipClick = false;
  function onMove(event) {
    if (!dragging || event.pointerId !== dragging.id) return;
    const dx = event.clientX - dragging.sx; const dy = event.clientY - dragging.sy;
    if (!dragging.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      dragging.moved = true; closeCare(); host.classList.remove('is-gliding'); host.classList.add('is-dragging'); if (well()) api.hold?.('놀람', 60, { quiet: true });
    }
    const b = bounds(); const nextX = clamp(dragging.ox + dx, 0, b.maxX);
    if (Math.abs(nextX - x) > 1) facing = nextX > x ? 1 : -1;
    x = nextX; y = clamp(dragging.oy + dy, b.minY, b.maxY); place();
  }
  function dropPointer() { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); }
  function onUp(event) {
    if (!dragging || event.pointerId !== dragging.id) return;
    const dragged = dragging.moved; dragging = null; host.classList.remove('is-dragging'); dropPointer();
    if (dragged) { moved = true; skipClick = true; setTimeout(() => { skipClick = false; }, 0); if (well()) api.play?.('놀기', { hop: !calm, seconds: 1.6 }); }
    rest(dragged ? REST_MS[1] : 1500);
  }
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || dragging) return;
    halt(); dragging = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: x, oy: y, moved: false };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
  });
  button.addEventListener('click', () => { if (skipClick) return; if (open) closeCare(); else void openCare(); });

  function layout() {
    size = petSize(); host.style.setProperty('--pet-size', `${size}px`); host.style.setProperty('--open-scale', (OPEN_SIZE / size).toFixed(3));
    const b = bounds(); x = clamp(x, 0, b.maxX); y = clamp(y, b.minY, b.maxY); place();
  }
  const onResize = () => { halt(); layout(); if (open) makeRoom(); else settle(800); };
  // 스크롤이 멈췄을 때 버튼을 덮고 있으면 곧 비켜 준다.
  const onScroll = () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(() => { if (!target && canWalk() && coversControl(x, y)) rest(300); }, 250); };
  const sync = () => {
    const quiet = away || document.hidden;
    host.hidden = away; api.setPaused?.(quiet);
    if (quiet) { halt(); if (away) closeCare(); } else if (!open && !target && !restTimer) settle(1200);
  };
  addEventListener('resize', onResize); addEventListener('scroll', onScroll, { passive: true }); document.addEventListener('visibilitychange', sync);

  function update(next) {
    if (next.wear) api.setWear?.(next.wear);
    const cond = next.condition === 'hospital' ? 'low' : next.condition || 'ok';
    if (cond !== condition) { condition = cond; api.setCondition?.(cond); }
    if (next.sleeping && !api.isSleeping?.()) { halt(); api.sleep?.(); } else if (!next.sleeping && api.isSleeping?.()) api.wakeUp?.();
    const nowResting = calm || !well();
    if (nowResting && !resting) { halt(); moved = false; goCorner(); }
    resting = nowResting;
    if (!canWalk()) halt(); else if (!target && !restTimer) rest(1500);
  }
  size = petSize();
  { const b = bounds(); x = b.maxX * clamp(0.72 - index * 0.28, 0, 1); y = b.maxY; }
  layout(); update(pet); host.classList.remove('is-gliding');
  return {
    petId: pet.petId, update, openCare, closeCare,
    setAway(on) { away = on; sync(); },
    destroy() {
      stopped = true; halt(); [idleTimer, scrollTimer, glideTimer].forEach(clearTimeout); watchLeaving(false);
      removeEventListener('resize', onResize); removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', sync);
      dropPointer(); care?.destroy(); api.destroy?.(); host.remove();
    },
  };
}

// openCare: 다마고치 탭 열기, toast: 안내 문구, callCare: 돌봄 callable, hasAccount·openLogin: 로그인 확인·창
export function createPetRoamer({ openCare, toast, callCare, hasAccount, openLogin }) {
  let streamerId = ''; let pets = []; let walkers = []; let home = false; let token = 0;
  const hidden = () => readStore(local, HIDE_KEY).off === true;
  function setHidden(off) { writeStore(local, HIDE_KEY, off ? { off: true } : {}); renderRecall(); void draw(); }
  // 숨겼을 때만 다마고치 탭에 다시 부르는 버튼을 둔다.
  function renderRecall() {
    document.querySelector('.fanpage-pet-recall')?.remove();
    if (!hidden() || !pets.length) return;
    const section = document.getElementById('tamagotchiSection'); if (!section) return;
    const recall = document.createElement('button'); recall.type = 'button'; recall.className = 'button fanpage-pet-recall'; recall.textContent = '🐾 펫이 페이지를 돌아다니게 하기';
    recall.addEventListener('click', () => { setHidden(false); toast('이제 다른 탭에서 펫이 돌아다녀요.'); });
    section.append(recall);
  }
  function clear() { walkers.forEach((walker) => walker.destroy()); walkers = []; }
  async function draw() {
    const my = ++token;
    const visible = hidden() ? [] : pets.filter((pet) => !inHospital(pet)).slice(0, mobile() ? 1 : 3);
    const same = visible.length === walkers.length && visible.every((pet, i) => pet.petId === walkers[i].petId);
    if (same) { visible.forEach((pet, i) => walkers[i].update(pet)); return; }
    clear();
    if (!visible.length) return;
    const { createMongsil } = await loadPetModule();
    if (my !== token) return;
    walkers = visible.map((pet, index) => createWalker({
      pet, index, createMongsil, care: careOptions, onOpen: () => walkers.forEach((walker) => { if (walker.petId !== pet.petId) walker.closeCare(); }),
      onHide: () => { setHidden(true); toast('펫을 숨겼어요. 다마고치 탭에서 다시 부를 수 있어요.'); },
    }));
    walkers.forEach((walker) => walker.setAway(home));
    resumePending();
  }
  // 펫 하나의 돌봄 연결: 응답은 돌아다니는 펫에도 바로 반영한다.
  function careOptions(pet, closeCare) {
    const id = streamerId;
    return {
      hasAccount,
      call: async (payload) => (await callCare({ streamerId: id, ...payload })).data,
      onResult: (data) => roamer.onCare(id, pet.petId, data),
      onMore: () => { closeCare(); openCare(); },
      needLogin: (kind) => {
        try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ id, petId: pet.petId, kind, at: Date.now() })); } catch { /* 이어 하기만 안 됨 */ }
        closeCare(); openLogin();
      },
    };
  }
  function resumePending() {
    const pending = readStore(session, PENDING_KEY);
    if (!pending.kind || pending.id !== streamerId || home || !hasAccount()) return;
    const walker = walkers.find((item) => item.petId === pending.petId); if (!walker) return;
    try { sessionStorage.removeItem(PENDING_KEY); } catch { /* 무시 */ }
    if (Date.now() - pending.at < CACHE_MS) void walker.openCare(pending.kind);
  }
  const quietly = (promise) => promise.catch((error) => console.warn('돌아다니는 펫을 불러오지 못했어요:', error.message || error));
  const roamer = {
    refreshAuth: resumePending,
    // 같은 페이지를 다시 그릴 때는 다시 읽지 않는다.
    show(nextId) {
      const id = String(nextId || '').toLowerCase();
      if (id === streamerId) { renderRecall(); return; }
      this.hide(); streamerId = id;
      if (!/^[a-z0-9_-]{1,64}$/.test(id)) return;
      const start = () => { if (streamerId === id) void quietly(readPets(id).then((list) => { if (streamerId === id && !pets.length) { pets = list; renderRecall(); return draw(); } })); };
      if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 3000 }); else setTimeout(start, 1200);
    },
    hide() { token += 1; streamerId = ''; pets = []; clear(); renderRecall(); },
    setHome(on) { home = on; walkers.forEach((walker) => walker.setAway(on)); },
    // 다마고치 탭이 받은 펫 목록(분양 직후 포함)
    onPets(id, list) {
      if (String(id).toLowerCase() !== streamerId || !Array.isArray(list)) return;
      const known = new Map(pets.map((pet) => [pet.petId, pet]));
      if (list.length !== pets.length || list.some((pet) => !known.has(pet.petId))) forgetPets(streamerId);
      pets = list.map((pet) => ({ ...known.get(pet.petId), petId: pet.petId, nickname: pet.nickname, color: pet.color, adoptedAt: pet.adoptedAt }));
      renderRecall(); void quietly(draw());
    },
    // 돌봄 응답(상태·잠·꾸미기)
    onCare(id, petId, data) {
      const pet = String(id).toLowerCase() === streamerId && data ? pets.find((item) => item.petId === petId) : null;
      if (!pet || !data.condition) return;
      Object.assign(pet, { condition: data.condition, sleeping: data.sleeping === true, hospitalUntil: Number(data.hospitalUntil) || 0 });
      if (data.shop) pet.wear = data.shop.equipped || {};
      void quietly(draw());
    },
  };
  return roamer;
}
