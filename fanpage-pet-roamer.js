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
const STALE_SLEEP_MS = 6 * 60 * 60 * 1000; // 오래된 요약의 '자는 중'은 믿지 않는다
const INTERACTIVE = 'h1,h2,h3,a,button,input,textarea,select,label,summary,iframe,video,[role="button"],[role="tab"],[contenteditable="true"]';

const media = (query) => window.matchMedia(query).matches;
const reduced = () => media('(prefers-reduced-motion: reduce)');
const mobile = () => media('(max-width: 720px)');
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

function createWalker({ pet, index, createMongsil, onCare, onHide }) {
  const petName = pet.nickname || '다마고치';
  const host = document.createElement('div'); host.className = 'fanpage-pet';
  const button = document.createElement('button'); button.type = 'button'; button.className = 'fanpage-pet-hit';
  button.setAttribute('aria-label', `${petName} 쓰다듬기`);
  const shadow = document.createElement('span'); shadow.className = 'fanpage-pet-shadow';
  const body = document.createElement('span'); body.className = 'fanpage-pet-body';
  button.append(shadow, body);
  const bubble = document.createElement('div'); bubble.className = 'fanpage-pet-bubble'; bubble.hidden = true;
  const title = document.createElement('strong'); title.textContent = petName;
  const care = document.createElement('button'); care.type = 'button'; care.textContent = '돌보러 가기';
  const hide = document.createElement('button'); hide.type = 'button'; hide.textContent = '숨기기'; hide.setAttribute('aria-label', `돌아다니는 펫 숨기기`);
  bubble.append(title, care, hide);
  host.append(bubble, button); document.body.append(host);

  const calm = reduced();
  const api = createMongsil(body, { color: pet.color || 'cream', reduced: calm, wear: pet.wear || null });
  api.setLowPower?.(true);

  let size = 0; let x = 0; let y = 0; let facing = 1;
  let target = null; let dragging = null; let away = false; let stopped = false;
  let condition = 'ok'; let frame = 0; let last = 0; let restTimer = 0; let bubbleTimer = 0; let scrollTimer = 0;

  const bounds = () => {
    const top = Math.max(0, document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0);
    return { minY: Math.min(top + 6, innerHeight / 2), maxX: Math.max(0, document.documentElement.clientWidth - size), maxY: Math.max(0, innerHeight - size - 10) };
  };
  const place = () => {
    host.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    body.style.transform = facing < 0 ? 'scaleX(-1)' : '';
  };
  const canWalk = () => !stopped && !away && !document.hidden && !dragging && !calm && bubble.hidden && !api.isSleeping?.() && ['ok', 'low'].includes(condition);
  // 쉬는 자리가 버튼·링크·제목을 덮는지(펫 자신은 빼고) 확인한다.
  const coversControl = (px, py) => [[0.5, 0.5], [0.2, 0.35], [0.8, 0.35], [0.2, 0.85], [0.8, 0.85]].some(([fx, fy]) => {
    const under = document.elementsFromPoint(px + size * fx, py + size * fy).find((node) => !node.closest('.fanpage-pet'));
    return !!under?.closest(INTERACTIVE);
  });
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

  function openBubble() {
    halt(); bubble.hidden = false;
    const width = bubble.offsetWidth; const left = clamp(x + size / 2 - width / 2, 8, Math.max(8, document.documentElement.clientWidth - width - 8));
    bubble.style.left = `${left - x}px`;
    bubble.classList.toggle('is-below', y < bubble.offsetHeight + 12);
    keepBubble();
  }
  function keepBubble() { clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { if (bubble.contains(document.activeElement) || bubble.matches(':hover')) keepBubble(); else closeBubble(); }, 4500); }
  function closeBubble() { clearTimeout(bubbleTimer); if (bubble.hidden) return; bubble.hidden = true; rest(1200); }
  care.addEventListener('click', () => { closeBubble(); onCare(); });
  hide.addEventListener('click', onHide);
  host.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !bubble.hidden) { closeBubble(); button.focus(); } });

  // 짧게 누르면 쓰다듬기, 끌면 옮기기. 이동·놓기는 window에서 pointerId로 받는다.
  let skipClick = false;
  function onMove(event) {
    if (!dragging || event.pointerId !== dragging.id) return;
    const dx = event.clientX - dragging.sx; const dy = event.clientY - dragging.sy;
    if (!dragging.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      dragging.moved = true; bubble.hidden = true; host.classList.add('is-dragging'); api.hold?.('놀람', 60, { quiet: true });
    }
    const b = bounds(); const nextX = clamp(dragging.ox + dx, 0, b.maxX);
    if (Math.abs(nextX - x) > 1) facing = nextX > x ? 1 : -1;
    x = nextX; y = clamp(dragging.oy + dy, b.minY, b.maxY); place();
  }
  function onUp(event) {
    if (!dragging || event.pointerId !== dragging.id) return;
    const moved = dragging.moved; dragging = null; host.classList.remove('is-dragging');
    window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
    if (moved) { skipClick = true; setTimeout(() => { skipClick = false; }, 0); api.play?.('놀기', { hop: !calm, seconds: 1.6 }); }
    rest(moved ? REST_MS[1] : 1500);
  }
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || dragging) return;
    halt(); dragging = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: x, oy: y, moved: false };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
  });
  button.addEventListener('click', (event) => {
    if (skipClick) return;
    // 자는 펫·아픈 펫은 깨우거나 뛰게 하지 않고 말풍선만 연다. 서버에 돌봄으로 기록하지 않는다.
    if (!api.isSleeping?.() && ['ok', 'low'].includes(condition)) {
      api.play?.('쓰다듬 받음', { hop: !calm, seconds: 1.8 });
      if (event.clientX || event.clientY) api.heartAt?.(event.clientX, event.clientY);
    }
    openBubble();
  });

  function layout() {
    size = mobile() ? 64 : 92; host.style.setProperty('--pet-size', `${size}px`);
    const b = bounds(); x = clamp(x, 0, b.maxX); y = clamp(y, b.minY, b.maxY); place();
  }
  const onResize = () => { halt(); bubble.hidden = true; layout(); rest(800); };
  // 스크롤이 멈췄을 때 버튼을 덮고 있으면 곧 비켜 준다.
  const onScroll = () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(() => { if (!target && canWalk() && coversControl(x, y)) rest(300); }, 250); };
  const sync = () => {
    const quiet = away || document.hidden;
    host.hidden = away; api.setPaused?.(quiet);
    if (quiet) { halt(); clearTimeout(bubbleTimer); bubble.hidden = true; } else if (!target && !restTimer) rest(1200);
  };
  addEventListener('resize', onResize); addEventListener('scroll', onScroll, { passive: true }); document.addEventListener('visibilitychange', sync);

  function update(next) {
    if (next.wear) api.setWear?.(next.wear);
    const cond = next.condition === 'hospital' ? 'low' : next.condition || 'ok';
    if (cond !== condition) { condition = cond; api.setCondition?.(cond); }
    if (next.sleeping && !api.isSleeping?.()) { halt(); api.sleep?.(); } else if (!next.sleeping && api.isSleeping?.()) api.wakeUp?.();
    if (!canWalk()) halt(); else if (!target && !restTimer) rest(1500);
  }
  size = mobile() ? 64 : 92;
  { const b = bounds(); x = b.maxX * clamp(0.72 - index * 0.28, 0, 1); y = b.maxY; }
  layout(); update(pet);
  return {
    petId: pet.petId, update,
    setAway(on) { away = on; sync(); },
    destroy() {
      stopped = true; halt(); clearTimeout(bubbleTimer); clearTimeout(scrollTimer);
      removeEventListener('resize', onResize); removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
      api.destroy?.(); host.remove();
    },
  };
}

// openCare: 다마고치 탭 열기, toast: 안내 문구
export function createPetRoamer({ openCare, toast }) {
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
      pet, index, createMongsil, onCare: openCare,
      onHide: () => { setHidden(true); toast('펫을 숨겼어요. 다마고치 탭에서 다시 부를 수 있어요.'); },
    }));
    walkers.forEach((walker) => walker.setAway(home));
  }
  const quietly = (promise) => promise.catch((error) => console.warn('돌아다니는 펫을 불러오지 못했어요:', error.message || error));
  return {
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
}
