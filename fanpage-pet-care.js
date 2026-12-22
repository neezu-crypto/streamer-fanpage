// 돌아다니는 펫 둘레에 펼쳐지는 돌봄 버튼(2026-12-22). 펫을 처음 눌렀을 때만 받는다.
// 횟수 제한·묶음 전송은 다마고치 탭(tamagotchi-care-view.js)의 코드를 그대로 쓰고, 판정은 서버(Care)가 한다.
// 호출: 펼칠 때 상태 1번(1분 안에 다시 펼치면 생략), 돌본 내용은 6초씩 모아 1번.
import { ALLOWED, BAND_MID, BLOCK_TEXT, CARE_HINT, REASON_TEXT, SEND_EVERY_MS, SHOP_BASE, SHOP_V, STAT_EMOJI, STAT_ORDER, createQueue, createRateMirror } from './tamagotchi-care-view.js?v=20261222-adopt2';

const ORDER = ['pet', 'feed', 'groom', 'gem', 'play', 'bath', 'nap', 'talk', 'sing', 'dance', 'cheer']; // 산책은 걸은 거리가 필요해 다마고치 탭에서만
const MAX_TOOLS = 5;
const TAP_GAP_MS = 1000; // 서버의 톡 간격과 같다
const RUB_SCALE = 0.5;
const HOLD_UNIT_MS = 4000; // 서버: 4초 누르기 = 1회
const clampStat = (value) => Math.max(0, Math.min(100, value));
const STATUS_FRESH_MS = 60000;
export const RING = { radius: 100, arc: 216 };

// 버튼 n개를 펫 위쪽 부채꼴에 고르게 놓는다(중심 기준 좌표).
export function ringSpots(count, { radius = RING.radius, arc = RING.arc } = {}) {
  const step = count > 1 ? Math.min(arc / (count - 1), 46) : 0;
  return Array.from({ length: count }, (_, i) => {
    const rad = (-90 + (i - (count - 1) / 2) * step) * Math.PI / 180;
    return { x: Math.round(radius * Math.cos(rad)), y: Math.round(radius * Math.sin(rad)) };
  });
}
export function pickTools(learned, condition) {
  const allowed = ALLOWED[condition];
  return ORDER.filter((id) => learned.includes(id) && (!allowed || allowed.includes(id))).slice(0, MAX_TOOLS);
}

const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
let toolsPromise = null;
const loadTools = () => (toolsPromise ||= Promise.all([import(`${SHOP_BASE}tamagotchi-tools.js${SHOP_V}`), import(`${SHOP_BASE}tamagotchi-sound.js${SHOP_V}`)])
  .then(([toolModule, soundModule]) => ({ ...toolModule, ...soundModule })).catch((error) => { toolsPromise = null; throw error; }));

export function createPetCare({ host, pet, petApi, calm, call, hasAccount, needLogin, onMore, onHide, onResult, onActivity, onLayout }) {
  const ring = el('div', 'fanpage-pet-ring'); ring.setAttribute('role', 'group'); ring.setAttribute('aria-label', `${pet.nickname || '다마고치'} 돌보기`);
  const panel = el('div', 'fanpage-pet-panel');
  const head = el('div', 'fanpage-pet-head');
  const hide = el('button', '', '숨기기'); hide.type = 'button'; hide.setAttribute('aria-label', '돌아다니는 펫 숨기기'); hide.addEventListener('click', onHide);
  const mute = el('button', 'fanpage-pet-mute'); mute.type = 'button'; mute.hidden = true;
  mute.addEventListener('click', () => { onActivity(); sound.setEnabled(!sound.enabled()); renderSound(); });
  const renderSound = () => { const on = sound.enabled(); mute.textContent = on ? '🔊' : '🔇'; mute.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기'); };
  head.append(el('strong', '', pet.nickname || '다마고치'), mute, hide);
  const stats = el('div', 'fanpage-pet-stats'); stats.hidden = true; // 상태를 읽은 뒤에만 보인다
  const note = el('p', 'fanpage-pet-note'); note.setAttribute('role', 'status');
  panel.append(head, stats, note);
  // 도구가 닿는 자리: 펫을 덮는 투명한 원. 도구를 고른 동안만 포인터를 받는다.
  const stage = el('div', 'fanpage-pet-stage');
  ring.hidden = true; panel.hidden = true; stage.hidden = true;
  host.append(stage, ring, panel);

  const queue = createQueue(); const rate = createRateMirror(); const target = {}; const dials = new Map();
  let server = null; let loadedAt = 0; let tools = null; let sending = false; let sendTimer = 0; let toolCtl = null; let sound = null; let cursor = null; let lastTap = 0; let lastGain = 0; const gained = new Map(); let shownKey = ''; let destroyed = false;
  const say = (text) => { note.textContent = text; };

  for (const [key, label] of STAT_ORDER) {
    const dial = el('span', 'fanpage-pet-dial'); dial.setAttribute('role', 'img');
    const face = el('span', '', STAT_EMOJI[key]); face.setAttribute('aria-hidden', 'true'); dial.append(face);
    dials.set(key, { dial, label }); stats.append(dial);
  }
  function renderStats() {
    for (const [key, { dial, label }] of dials) {
      const value = target[key] ?? 50; const good = Math.round(key === 'fatigue' ? 100 - value : value);
      dial.style.setProperty('--p', String(good)); dial.dataset.level = good >= 60 ? 'good' : good >= 30 ? 'mid' : 'bad';
      dial.setAttribute('aria-label', `${label} ${Math.round(value)}`); dial.title = `${label} ${Math.round(value)}`;
    }
  }
  function apply(data) {
    server = data; loadedAt = Date.now();
    if (data.me?.daily) rate.syncDaily(data.me.daily, data.me.day || '');
    for (const [key] of STAT_ORDER) {
      const info = data.stats?.[key]; const mid = BAND_MID[info?.band] ?? 50;
      target[key] = Number.isFinite(info?.value) ? info.value : key === 'fatigue' ? 100 - mid : mid;
    }
    stats.hidden = false; renderStats(); renderRing(); onResult(data);
  }
  function ringButton(className, label, spot, onClick, icon) {
    const button = el('button', className); button.type = 'button';
    button.style.setProperty('--x', `${spot.x}px`); button.style.setProperty('--y', `${spot.y}px`);
    button.append(icon, el('span', '', label)); button.addEventListener('click', onClick); return button;
  }
  function renderRing() {
    const ids = server && tools ? pickTools(Array.isArray(server.learned) ? server.learned : [], server.condition) : [];
    const sick = ['sick', 'down'].includes(server?.condition);
    const key = `${ids.join()}|${sick}|${!!server}`;
    if (key === shownKey) return;
    shownKey = key;
    const spots = ringSpots(ids.length + 1);
    const more = el('i', '', sick ? '🩺' : '⋯'); more.setAttribute('aria-hidden', 'true');
    ring.replaceChildren(...ids.map((id, i) => {
      const icon = el('img'); icon.src = tools[id].src; icon.alt = ''; icon.draggable = false; icon.decoding = 'async';
      const button = ringButton('fanpage-pet-tool', tools[id].label.replace('하트 ', ''), spots[i], (event) => choose(id, event.detail === 0), icon); button.dataset.tool = id;
      if (id === 'gem') button.setAttribute('aria-label', '하트 보석 주기');
      return button;
    }), ringButton('fanpage-pet-tool is-more', sick ? '치료' : '더보기', spots[ids.length], onMore, more));
    ring.lastElementChild.setAttribute('aria-label', sick ? '다마고치 탭에서 치료하기' : '다마고치 탭에서 더 돌보기');
    renderSelected();
  }
  function floatText(text) {
    const chip = el('span', 'fanpage-pet-gain', text); chip.setAttribute('aria-hidden', 'true'); host.append(chip); setTimeout(() => chip.remove(), 1300);
  }

  // ---------- 도구를 들고 직접 돌보기 ----------
  // 문지르기·톡·누르고 있기 판정은 다마고치 탭과 같은 상점 도구 컨트롤러가 한다. 여기서는 결과를 기록하고 보여 준다.
  const gate = (kind, units) => rate.check(kind, units, target, Date.now());
  function record(id, units, mult, item) {
    queue.add(id, item);
    // 화면은 예측값으로 바로 반응하고, 서버 응답이 오면 그 값으로 맞춘다.
    for (const [key] of STAT_ORDER) {
      const diff = CARE_HINT[id]?.[key]; if (!diff) continue;
      const before = target[key] ?? 50; target[key] = clampStat(before + diff * mult);
      if (key !== 'fatigue' && diff > 0) gained.set(key, (gained.get(key) || 0) + target[key] - before);
    }
    renderStats(); showGain(); schedule();
  }
  function showGain() {
    const now = Date.now(); if (now - lastGain < 900) return;
    const parts = STAT_ORDER.filter(([key]) => (gained.get(key) || 0) >= 0.95).map(([key, label]) => `${label} +${Math.round(gained.get(key))}`);
    if (!parts.length) return;
    lastGain = now; gained.clear(); floatText(parts.slice(0, 2).join('  '));
  }
  function onTool(event) {
    const tool = tools[event.tool]; const id = event.tool;
    onActivity();
    if (event.type === 'select') { say((matchMedia('(pointer: coarse)').matches && tool.tipTouch) || tool.tip); cursor.firstElementChild.style.transformOrigin = id === 'bath' ? '50% 50%' : tool.hotspot.map((v) => `${v / 2.56}%`).join(' '); }
    if (event.type === 'phase') say(event.tip);
    if (event.type === 'dried') say(event.text);
    if (event.type === 'blocked') say(BLOCK_TEXT[event.condition] || '지금은 할 수 없어요.');
    if (event.type === 'limited') say(REASON_TEXT[event.reason] || '지금은 할 수 없어요.');
    if (event.type === 'act') { record(id, 1, rate.use(id, 1, Date.now()), { n: 1 }); say(tool.done); }
    if (event.type === 'hold') { const units = event.ms / HOLD_UNIT_MS; rate.use(id, units, Date.now(), { hold: true }); record(id, units, units, { holdMs: event.ms }); }
    if (event.type === 'select' || event.type === 'clear') renderSelected();
    if (event.type === 'select') onLayout(); // 목욕 단계 버튼이 생기면 카드가 길어진다
    if (event.type === 'clear') void flush();
  }
  function renderSelected() {
    const selected = toolCtl?.selected() || '';
    stage.classList.toggle('is-on', !!selected);
    ring.querySelectorAll('[data-tool]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.tool === selected)));
  }
  function setupTools(module) {
    tools = module.TOOLS; sound = module.createSound();
    toolCtl = module.createToolController({ stage, petApi, ignoreOutside: [ring, panel], reduced: calm, sound, onChange: onTool, gate });
    cursor = document.body.lastElementChild; cursor.classList.add('fanpage-pet-cursor');
    const steps = stage.querySelector('.tg-bath-steps'); if (steps) panel.append(steps); // 목욕 단계(샤워·수건·드라이기)는 카드 안에 둔다
    renderSound(); mute.hidden = false;
  }
  // 펫이 탭보다 작으므로 문지르기 1회로 치는 거리를 절반으로 줄인다. 도구 정보는 다마고치 탭과 함께 쓰므로 바로 되돌린다.
  function pickUp(id) {
    const tool = tools[id]; const original = tool.threshold;
    if (tool.mode === 'rub') tool.threshold = Math.round((original || 260) * RUB_SCALE);
    toolCtl.select(id);
    if (original === undefined) delete tool.threshold; else tool.threshold = original;
  }
  function choose(id, byKeyboard = false) {
    onActivity();
    if (!server || !toolCtl) return;
    if (byKeyboard) { tapOnce(id); return; }
    if (toolCtl.selected() === id) toolCtl.clear(); else { void flush(); pickUp(id); }
  }
  // 키보드로는 문지를 수 없으므로 버튼 한 번을 돌보기 한 번으로 친다.
  function tapOnce(id) {
    if (!hasAccount()) { needLogin(id); return; }
    const now = Date.now(); if (now - lastTap < TAP_GAP_MS) return;
    const allowed = ALLOWED[server.condition];
    if (allowed && !allowed.includes(id)) { say(BLOCK_TEXT[server.condition]); return; }
    const reason = gate(id, 1); if (reason) { say(REASON_TEXT[reason] || '지금은 할 수 없어요.'); return; }
    lastTap = now;
    if (id === 'nap') petApi.sleep?.(); else { petApi.play?.(tools[id].preset, { hop: false, seconds: 1.8 }); if (tools[id].fx) petApi.fx?.(tools[id].fx); }
    onTool({ type: 'act', tool: id });
  }
  // 로그인 전이면 돌보기가 시작되기 전에 로그인 창으로 잇는다(컨트롤러보다 먼저 받는다).
  stage.addEventListener('pointerdown', (event) => {
    onActivity(); if (hasAccount() || !toolCtl?.selected()) return;
    event.preventDefault(); event.stopImmediatePropagation(); needLogin(toolCtl.selected());
  }, true);
  stage.addEventListener('pointermove', () => onActivity());

  function schedule() { if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = 0; void flush(); }, SEND_EVERY_MS); }
  async function flush() {
    clearTimeout(sendTimer); sendTimer = 0;
    if (sending || !queue.size()) return;
    const batch = queue.take(); if (!batch.length) return;
    sending = true;
    try {
      const data = await call({ action: 'interact', petId: pet.petId, batch });
      if (destroyed) return;
      apply(data);
      if (data.result?.gems) say(`하트 보석 +${data.result.gems} 💎`);
      const blocked = Object.values(data.result?.blocked || {})[0];
      if (blocked) say(REASON_TEXT[blocked] || '지금은 할 수 없어요.');
    } catch (error) {
      if (error.code === 'functions/permission-denied') needLogin(batch[0].kind);
      else if (error.code === 'functions/unavailable') say(error.message || '점검 중이에요.');
      else if (!destroyed) { queue.putBack(batch); if (error.code !== 'functions/resource-exhausted') say('잠시 연결이 불안정해요. 다음에 다시 보낼게요.'); }
    } finally {
      sending = false;
      if (queue.size() && !destroyed) schedule();
    }
  }
  const onLeave = () => { if (document.hidden) void flush(); };
  const onPageHide = () => void flush();
  document.addEventListener('visibilitychange', onLeave); addEventListener('pagehide', onPageHide);

  return {
    flush,
    // kind: 로그인 뒤 이어서 들 도구. 없으면 바로 쓰다듬을 수 있게 쓰다듬기를 든다.
    async open(kind = '') {
      ring.hidden = false; panel.hidden = false; stage.hidden = false;
      const ready = () => {
        const ids = pickTools(server.learned || [], server.condition);
        const id = ids.includes(kind) ? kind : ids.includes('pet') ? 'pet' : '';
        if (id && !ring.hidden) pickUp(id);
        if (BLOCK_TEXT[server.condition]) say(BLOCK_TEXT[server.condition]);
        onActivity();
      };
      if (server && Date.now() - loadedAt < STATUS_FRESH_MS) { ready(); return; }
      if (!server) { say('어떻게 지내는지 보고 있어요…'); renderRing(); }
      try {
        const [module, data] = await Promise.all([loadTools(), call({ action: 'status', petId: pet.petId })]);
        if (destroyed) return;
        if (!toolCtl) setupTools(module);
        if (!queue.size() && !sending) apply(data);
        ready();
      } catch (error) { if (server && toolCtl) ready(); else say('지금은 상태를 볼 수 없어요. 다마고치 탭에서 다시 시도해 주세요.'); }
    },
    close() { toolCtl?.clear(); ring.hidden = true; panel.hidden = true; stage.hidden = true; void flush(); },
    destroy() {
      void flush(); destroyed = true; clearTimeout(sendTimer);
      document.removeEventListener('visibilitychange', onLeave); removeEventListener('pagehide', onPageHide);
      toolCtl?.destroy(); sound?.stopAll(); stage.remove(); ring.remove(); panel.remove();
    },
  };
}
