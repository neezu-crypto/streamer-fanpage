//  fanpage-broadcast.js — SOOP 방송 정보 연동(2027-01-02, SOOP 승인 전까지 스위치 꺼짐).
//  스트리머 본인이 동의하면 공식 API로 방송 상태·다시보기·방송국 정보를 본인 팬페이지에 보여 준다.
//  토큰은 이 화면에 오지 않는다. SOOP이 돌려준 1회용 code만 서버에 한 번 넘긴다.
let callBroadcast, loadPublicFile, showToast, onChange;
const app = {};
const states = new Map();
const PENDING_KEY = 'fanpage.broadcastPending';
const RETURN_KEY = 'fanpage.broadcastReturn';
const CHANNEL = 'fanpage-broadcast';
const PENDING_MS = 10 * 60 * 1000;
let openForStreamers = null; // 공개 파일로 확인한 스위치(null: 아직 모름)
let pendingConsent = null;

export function bindFanpageBroadcast(deps) {
  ({ callBroadcast, loadPublicFile, showToast, onChange } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text) n.textContent = text; return n; };
function button(label, className, onClick) { const b = el('button', `button ${className || ''}`.trim(), label); b.type = 'button'; b.addEventListener('click', onClick); return b; }
function stateFor(sid) {
  if (!states.has(sid)) states.set(sid, { loaded: false, loading: false, busy: false, agreed: false, open: false, error: '', data: null, config: null });
  return states.get(sid);
}
const sooplImage = (value) => { try { const u = new URL(value); return u.protocol === 'https:' && /(^|\.)sooplive\.(com|co\.kr)$/.test(u.hostname) ? u.href : ''; } catch (_) { return ''; } };

// 방송국 정보(누구에게나 보임)
export function renderBroadcastStation(station) {
  if (!station || !station.nickname) return null;
  const box = el('div', 'broadcast-station');
  const src = sooplImage(station.profileImage);
  if (src) { const img = el('img'); img.src = src; img.alt = ''; img.loading = 'lazy'; img.addEventListener('error', () => img.remove(), { once: true }); box.append(img); }
  const copy = el('div'); copy.append(el('strong', '', station.nickname));
  const last = /^\d{4}-\d{2}-\d{2}/.exec(station.lastBroadAt || '');
  copy.append(el('span', '', `애청자 ${Number(station.fanCount || 0).toLocaleString('ko-KR')}명${last ? ` · 최근 방송 ${last[0].replaceAll('-', '.')}` : ''}`));
  box.append(copy);
  return box;
}

function redraw(sid) {
  const old = document.getElementById('broadcastManager');
  const page = app.currentPage;
  if (!page || page.streamer.id !== sid) return;
  const next = renderBroadcastManager(page);
  if (old && next) old.replaceWith(next); else if (old) old.remove();
  else if (next) document.querySelector('#liveSection .live-content')?.append(next);
}
async function load(sid) {
  const state = stateFor(sid); if (state.loading) return;
  state.loading = true; state.error = '';
  try {
    const [status, config] = await Promise.all([
      callBroadcast({ action: 'status', streamerId: sid }),
      app.isAdminUser === true ? callBroadcast({ action: 'getConfig' }) : Promise.resolve({ data: null }),
    ]);
    state.data = status.data; state.config = config.data;
  } catch (error) { state.error = error.message || '연결 상태를 불러오지 못했어요.'; }
  finally { state.loading = false; state.loaded = true; redraw(sid); }
}
async function checkOpen(sid) {
  openForStreamers = false;
  const file = await loadPublicFile('_library', 'broadcast-config', Number.MAX_SAFE_INTEGER);
  openForStreamers = !!(file && file.open === true);
  if (openForStreamers) redraw(sid);
}

const END_REASONS = {
  expired: '14일 동안 갱신되지 않아 연결이 끝났어요.', 'refresh-rejected': 'SOOP에서 연결이 해제됐거나 만료됐어요.',
  disconnect: '연결을 해제했어요.', 'verification-revoked': '스트리머 인증이 해제돼 연결을 끝냈어요.',
};
// 스트리머 본인(스위치가 공개일 때)과 관리자에게만 보인다. 펼칠 때만 서버를 부른다.
export function renderBroadcastManager(page) {
  const sid = page.streamer.id; const isOwner = page.isStreamerOwner === true; const isAdmin = app.isAdminUser === true;
  if (!isOwner && !isAdmin) return null;
  if (!isAdmin) { if (openForStreamers === null) checkOpen(sid); if (openForStreamers !== true) return null; }
  const state = stateFor(sid);
  const box = el('details', 'broadcast-manager'); box.id = 'broadcastManager'; box.open = state.open;
  box.append(el('summary', '', 'SOOP 방송 정보 연동'));
  const body = el('div', 'broadcast-manager-body'); box.append(body);
  box.addEventListener('toggle', () => { state.open = box.open; if (box.open && !state.loaded && !state.loading) load(sid); });
  if (!state.loaded) { body.append(el('p', '', '연결 상태를 확인하고 있어요.')); return box; }
  if (state.error) { body.append(el('p', '', state.error), button('다시 확인', '', () => { state.loaded = false; load(sid); redraw(sid); })); return box; }
  const d = state.data || {};
  if (d.connected) {
    const days = Math.max(1, Math.ceil((Number(d.expiresAt) - Date.now()) / 86400000));
    body.append(el('strong', 'broadcast-on', `● 연결됨 · ${days}일 남음`), el('p', '', '팬페이지에 방문이 있으면 14일로 다시 늘어나요. 해제하면 토큰과 이 연동으로 저장한 정보를 삭제해요.'));
    body.append(button('연결 해제', 'broadcast-danger', () => { if (confirm('방송 정보 연동을 해제할까요? 이 연동으로 받은 다시보기 목록도 삭제돼요.')) run(sid, 'disconnect'); }));
  } else {
    if (d.endReason) body.append(el('p', '', END_REASONS[d.endReason] || '연결이 끝났어요.'));
    if (!d.available) body.append(el('p', '', 'SOOP 승인 후 오픈 예정이에요.'));
    else if (!isOwner) body.append(el('p', '', '스트리머 본인 계정으로만 연결할 수 있어요.'));
    else {
      const list = el('ul');
      for (const line of ['이용 정보: 방송 상태, 다시보기 목록, 방송국 정보(닉네임·이미지·애청자 수·최근 방송일)', '이용 목적: 내 팬페이지에 표시. 팬페이지 방문자에게 공개돼요.', '보관: 연결을 유지하는 동안. 연결용 토큰은 마지막 갱신부터 최대 14일', '다시보기는 연결한 뒤의 방송부터 추가돼요.', '방송을 켠 상태에서 연결해 주세요.']) list.append(el('li', '', line));
      const label = el('label', 'broadcast-agree'); const check = el('input'); check.type = 'checkbox'; check.checked = state.agreed;
      label.append(check, el('span', '', '위 내용을 확인했고 동의합니다.'));
      const policy = el('a', '', '개인정보 처리방침'); policy.href = 'privacy.html#soop-broadcast'; policy.target = '_blank'; policy.rel = 'noopener';
      const go = button('SOOP에서 연결하기', 'button-primary', () => startConsent(sid)); go.disabled = !check.checked;
      check.addEventListener('change', () => { state.agreed = check.checked; go.disabled = !check.checked || state.busy; });
      body.append(list, label, policy, go);
    }
  }
  if (isAdmin && state.config) body.append(renderConfig(sid, state));
  if (state.busy) body.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  return box;
}
function renderConfig(sid, state) {
  const form = el('form', 'broadcast-config'); const c = state.config;
  form.append(el('strong', '', '관리자 스위치'));
  const field = (type, text, value) => { const label = el('label'); const input = el('input'); input.type = type; if (type === 'checkbox') input.checked = value; else { input.value = value; input.maxLength = 128; input.autocomplete = 'off'; } label.append(...(type === 'checkbox' ? [input, el('span', '', text)] : [el('span', '', text), input])); form.append(label); return input; };
  const enabled = field('checkbox', '연동 켜기', c.enabled); const adminOnly = field('checkbox', '관리자만 시험', c.adminOnly); const clientId = field('text', 'Client ID', c.clientId);
  const save = el('button', 'button', '저장'); save.type = 'submit'; form.append(save);
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); if (state.busy) return;
    if (enabled.checked && !adminOnly.checked && !confirm('방송 정보 연동을 모든 인증 스트리머에게 공개할까요?')) return;
    state.busy = true; save.disabled = true;
    try {
      const result = (await callBroadcast({ action: 'setConfig', enabled: enabled.checked, adminOnly: adminOnly.checked, clientId: clientId.value.trim() })).data;
      showToast(result.published ? '저장했어요.' : '스위치는 저장했지만 스트리머 메뉴 표시 파일을 쓰지 못했어요.');
      state.loaded = false;
    } catch (error) { showToast(error.message || '저장하지 못했어요.'); }
    finally { state.busy = false; if (!state.loaded) load(sid); redraw(sid); }
  });
  return form;
}

async function run(sid, action, extra = {}) {
  const state = stateFor(sid); if (state.busy) return false;
  state.busy = true; redraw(sid);
  try {
    await callBroadcast({ action, streamerId: sid, ...extra });
    showToast(action === 'complete' ? '방송 정보를 연결했어요.' : '연결을 해제했어요.');
    return true;
  } catch (error) { showToast(error.message || '처리하지 못했어요.'); return false; }
  finally { state.busy = false; state.loaded = false; state.agreed = false; load(sid); redraw(sid); onChange(sid); }
}
// 팝업으로 SOOP 동의 화면을 연다. 팝업이 막히면 같은 탭으로 이동했다가 돌아온다.
async function startConsent(sid) {
  const state = stateFor(sid); if (state.busy) return;
  let popup = null; try { popup = window.open('about:blank', 'fanpageBroadcastConsent', 'popup=yes,width=520,height=720'); } catch (_) { popup = null; }
  state.busy = true; redraw(sid);
  const release = () => { state.busy = false; redraw(sid); };
  try {
    const { nonce, authorizeUrl } = (await callBroadcast({ action: 'start', streamerId: sid })).data;
    const pending = { sid, nonce, at: Date.now() };
    if (popup && !popup.closed) {
      pendingConsent = pending;
      popup.location.replace(authorizeUrl);
      const watch = window.setInterval(() => { if (!popup.closed) return; window.clearInterval(watch); window.setTimeout(() => { if (pendingConsent === pending) { pendingConsent = null; release(); } }, 1000); }, 800);
      return;
    }
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    location.href = authorizeUrl;
  } catch (error) { try { popup?.close(); } catch (_) { /* ignore */ } release(); showToast(error.message || '연결을 시작하지 못했어요.'); }
}
function finish(pending, result) {
  const state = stateFor(pending.sid); state.busy = false;
  if (result.error) { showToast('SOOP 연결 동의가 취소됐어요.'); redraw(pending.sid); return; }
  if (!result.code || result.state !== pending.nonce || Date.now() - pending.at > PENDING_MS) { showToast('연결 요청이 만료됐어요. 다시 연결해 주세요.'); redraw(pending.sid); return; }
  run(pending.sid, 'complete', { code: result.code, nonce: pending.nonce });
}
if (typeof BroadcastChannel === 'function') {
  const channel = new BroadcastChannel(CHANNEL);
  channel.addEventListener('message', (event) => {
    const d = event.data || {};
    //  다른 탭의 요청은 건드리지 않는다(state가 같은 탭만 처리).
    if (!pendingConsent || (d.state !== pendingConsent.nonce && !(d.error && !d.state))) return;
    const pending = pendingConsent; pendingConsent = null;
    channel.postMessage({ received: d.state || 'error' });
    finish(pending, d);
  });
}
// 같은 탭으로 돌아온 경우: 콜백 화면이 남긴 1회용 결과를 로그인 확인 뒤 한 번만 처리한다.
export function finishBroadcastReturn(user) {
  if (!user) return;
  let pending = null; let result = null;
  try {
    result = JSON.parse(sessionStorage.getItem(RETURN_KEY) || 'null'); if (!result) return;
    pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
    sessionStorage.removeItem(RETURN_KEY); sessionStorage.removeItem(PENDING_KEY);
  } catch (_) { return; }
  if (pending && /^[a-z0-9_-]{1,64}$/.test(String(pending.sid))) finish(pending, result);
}
