//  fanpage-comment-up.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageCommentUp()으로 필요한 함수·값을 넘겨준다.

let fanPageMemoryStates, callCommentUp, uiCan, requireFanLoginUi;
const app = {};
export function bindFanpageCommentUp(deps) {
  ({ fanPageMemoryStates, callCommentUp, uiCan, requireFanLoginUi } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

export function fanPageMemoryStateFor(streamerId) {
  let state = fanPageMemoryStates.get(streamerId);
  if (!state) {
    state = { saving: false, deletingId: '', memories: [], loaded: false, loading: false, error: '', revision: 0 };
    fanPageMemoryStates.set(streamerId, state);
  }
  return state;
}

function commentUpGoalInputs(entry = {}) {
  return [['goalRank', '목표 등수(선택)', 500, '예: 1'], ['goalUp', '목표 UP(선택)', 100000, '예: 500']].map(([key, label, max, hint]) => {
    const field = document.createElement('input'); field.type = 'number'; field.min = '1'; field.max = String(max); field.step = '1'; field.inputMode = 'numeric';
    field.className = 'comment-up-goal-input'; field.placeholder = `${label.replace('(선택)', '')} ${hint}`; field.setAttribute('aria-label', `${label}, 1~${max.toLocaleString('ko-KR')}`);
    if (entry[key]) field.value = String(entry[key]);
    return field;
  });
}

// 목표 게이지: UP은 현재/목표, 등수는 목표 안이면 100%, 아니면 목표/현재
function renderCommentUpGauge(kind, comment, goal, prev) {
  const wrap = document.createElement('div'); wrap.className = 'comment-up-gauge';
  const name = document.createElement('span'); name.className = 'comment-up-gauge-name'; name.textContent = kind === 'up' ? 'UP' : '등수';
  const track = document.createElement('div'); track.className = 'comment-up-gauge-track'; track.setAttribute('role', 'meter');
  const fill = document.createElement('div'); fill.className = 'comment-up-gauge-fill'; track.append(fill);
  const label = document.createElement('span'); label.className = 'comment-up-gauge-label';
  let ratio = 0; let text; let remain = '';
  if (!comment) { text = '아직 스트리머 댓글이 없어요'; wrap.classList.add('is-empty'); }
  else if (kind === 'up') {
    ratio = Math.min(comment.likes / goal, 1);
    text = `목표 ${goal.toLocaleString('ko-KR')} UP · ${Math.floor(ratio * 100)}%`; // 현재 값은 위 큰 숫자에 있다
    if (ratio < 1) remain = `${goal.toLocaleString('ko-KR')}까지 ${(goal - comment.likes).toLocaleString('ko-KR')} UP 남음`;
  } else {
    ratio = comment.rank <= goal ? 1 : goal / comment.rank;
    text = `목표 ${goal}위`;
    if (ratio < 1) remain = `${comment.rank - goal}계단 더 올라가면 달성`;
  }
  const pct = Math.round(ratio * 1000) / 10;
  track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100'); track.setAttribute('aria-valuenow', String(pct));
  track.setAttribute('aria-valuetext', [text, remain || (ratio >= 1 ? '달성' : '')].filter(Boolean).join(', '));
  track.setAttribute('aria-label', kind === 'up' ? '목표 UP 진행도' : '목표 등수 진행도');
  wrap.classList.toggle('is-high', ratio >= 0.5 && ratio < 1); wrap.classList.toggle('is-done', ratio >= 1);
  label.textContent = text;
  wrap.append(name, track, label);
  if (ratio >= 1) { const badge = document.createElement('span'); badge.className = 'comment-up-gauge-badge'; badge.textContent = '달성!'; wrap.append(badge); }
  else if (remain) { const small = document.createElement('small'); small.className = 'comment-up-gauge-remain'; small.textContent = remain; wrap.append(small); }
  // 이전 값에서 새 값으로 차오르기(모션 줄이기는 CSS에서 전환 제거)
  fill.style.width = `${(prev[kind] ?? 0) * 100}%`;
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${ratio * 100}%`; }));
  prev[kind] = ratio;
  return wrap;
}

// 댓글 QR(2026-11-22): 하이라이트 링크 QR 보기·저장·복사, 방송 주인은 오버레이에 고정 댓글 QR 띄우기
async function openCommentUpQrDialog({ page, entry, comments, overlayPanel, onChange }) {
  const { qrSvg, qrCard } = await import('./comment-up-qr.mjs?v=20261122-qr2');
  const base = String(entry.url).split('#')[0];
  const linkOf = (no) => `${base}#comment_noti${no}`;
  const state = overlayPanel?._state() || { id: '', qr: null };
  const pinnedHere = state.id === entry.id && state.qr && !state.qr.missing ? state.qr : null;
  let commentNo = pinnedHere && comments.some(c => c.id === pinnedHere.commentNo) ? pinnedHere.commentNo : comments[0]?.id;
  if (!commentNo) return;
  const dialog = document.createElement('dialog'); dialog.className = 'comment-up-qr-dialog'; dialog.setAttribute('aria-label', '댓글 QR 코드');
  const card = document.createElement('div'); card.className = 'comment-up-qr-card';
  const head = document.createElement('div'); head.className = 'comment-up-qr-head';
  const h = document.createElement('h3'); h.textContent = '댓글 QR 코드';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'comment-up-icon'; close.textContent = '×'; close.title = '닫기'; close.setAttribute('aria-label', 'QR 창 닫기');
  head.append(h, close);
  const pickWrap = document.createElement('label'); pickWrap.className = 'comment-up-qr-pick'; pickWrap.hidden = comments.length < 2;
  const pick = document.createElement('select'); pick.title = 'QR로 만들 내 댓글 고르기';
  comments.forEach((c, i) => { const o = document.createElement('option'); o.value = c.id; o.textContent = `${i === 0 ? '★ ' : ''}UP ${c.likes} · 공동 ${c.rank}위 댓글`; pick.append(o); });
  pick.value = commentNo; pickWrap.append('댓글 고르기 ', pick);
  const box = document.createElement('div'); box.className = 'comment-up-qr-box';
  const linkText = document.createElement('p'); linkText.className = 'comment-up-qr-link';
  const tools = document.createElement('div'); tools.className = 'comment-up-qr-tools';
  const save = document.createElement('button'); save.type = 'button'; save.className = 'button'; save.textContent = 'PNG 저장'; save.title = 'QR 코드를 그림 파일로 저장해요';
  const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'button'; copy.textContent = '링크 복사'; copy.title = '하이라이트 링크를 복사해요';
  const status = document.createElement('p'); status.className = 'comment-up-qr-status'; status.setAttribute('role', 'status');
  tools.append(save, copy);
  card.append(head, pickWrap, box, linkText, tools);
  const draw = () => { box.replaceChildren(qrSvg(linkOf(commentNo), { title: '댓글 하이라이트 링크 QR 코드' })); linkText.textContent = linkOf(commentNo); };
  pick.addEventListener('change', () => { commentNo = pick.value; draw(); renderOverlay(); });
  save.addEventListener('click', () => openCommentUpQrSaveDialog({ link: linkOf(commentNo), commentNo, qrCard, streamerName: page.streamer.nickname || page.streamer.name || '' }));
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(linkOf(commentNo)); status.textContent = '링크를 복사했어요.'; } catch (_) { status.textContent = '복사하지 못했어요. 링크를 길게 눌러 복사해 주세요.'; }
  });
  //  방송 오버레이(방송 주인 + 다마고치 분양 시에만 패널이 있다)
  const ov = document.createElement('fieldset'); ov.className = 'comment-up-qr-overlay';
  const legend = document.createElement('legend'); legend.textContent = '📺 방송 오버레이';
  const sizeLabel = document.createElement('label'); const size = document.createElement('select'); size.title = '오버레이에 보일 QR 크기';
  [['s', '작게'], ['m', '보통'], ['l', '크게']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; size.append(o); });
  size.value = pinnedHere?.size || 'm'; sizeLabel.append('크기 ', size);
  const on = document.createElement('button'); on.type = 'button'; on.className = 'button button-primary';
  const off = document.createElement('button'); off.type = 'button'; off.className = 'button'; off.textContent = '오버레이에서 내리기'; off.title = '방송 오버레이에서 QR을 내려요';
  const ovNote = document.createElement('p'); ovNote.className = 'comment-up-qr-status';
  const ovRow = document.createElement('div'); ovRow.className = 'comment-up-qr-tools'; ovRow.append(sizeLabel, on, off);
  ov.append(legend, ovRow, ovNote);
  function renderOverlay() {
    const cur = overlayPanel._state();
    const live = cur.id === entry.id && cur.qr && !cur.qr.missing ? cur.qr : null;
    const sameComment = live && live.commentNo === commentNo;
    on.textContent = live ? (sameComment ? 'QR 크기 바꾸기' : '이 댓글로 바꿔 띄우기') : '오버레이에 띄우기';
    on.title = '고른 댓글로 고정한 QR을 방송 오버레이에 띄워요';
    off.hidden = !(cur.id === entry.id && cur.qr);
    ovNote.textContent = live ? (sameComment ? '지금 이 댓글 QR을 띄우고 있어요. 댓글이 지워지면 다음 새로고침 때 자동으로 내려가요.' : '지금은 다른 댓글 QR을 띄우고 있어요.')
      : cur.id && cur.id !== entry.id ? '지금 오버레이는 다른 게시글을 보여 주고 있어요. 띄우면 이 게시글로 바뀌어요(순위·UP 표시 설정은 그대로).'
      : 'QR은 고른 댓글로 고정돼요. UP 순위가 바뀌어도 QR은 그대로예요.';
  }
  const send = async (payload, button) => {
    on.disabled = off.disabled = true; ovNote.textContent = '저장하고 있어요. 댓글을 확인하는 데 몇 초 걸릴 수 있어요.';
    try {
      const saved = (await callCommentUp({ action: 'qr', streamerId: page.streamer.id, id: entry.id, ...payload })).data.overlay;
      overlayPanel._apply(saved); onChange?.(saved.id === entry.id ? saved.qr || null : null); renderOverlay();
    } catch (error) { ovNote.textContent = error.message || '저장하지 못했어요.'; }
    finally { on.disabled = off.disabled = false; button.focus(); }
  };
  on.addEventListener('click', () => send({ on: true, commentNo, size: size.value }, on));
  off.addEventListener('click', () => send({ on: false }, off));
  if (overlayPanel) { card.append(ov); renderOverlay(); }
  else if (page.canManage) { const tip = document.createElement('p'); tip.className = 'comment-up-qr-status'; tip.textContent = '다마고치를 분양받으면 이 QR을 방송 오버레이에 띄울 수 있어요.'; card.append(tip); }
  card.append(status);
  dialog.append(card); document.body.append(dialog);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  draw(); dialog.showModal();
}

// QR PNG 저장 창(2026-11-22): 위·아래 문구를 직접 적고 미리보기를 보면서 내려받는다(문구는 저장하지 않음)
function openCommentUpQrSaveDialog({ link, commentNo, qrCard, streamerName }) {
  const dialog = document.createElement('dialog'); dialog.className = 'comment-up-qr-dialog comment-up-qr-save'; dialog.setAttribute('aria-label', 'QR 이미지 저장');
  const card = document.createElement('div'); card.className = 'comment-up-qr-card';
  const head = document.createElement('div'); head.className = 'comment-up-qr-head';
  const h = document.createElement('h3'); h.textContent = 'QR 이미지 저장';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'comment-up-icon'; close.textContent = '×'; close.title = '닫기'; close.setAttribute('aria-label', '저장 창 닫기');
  head.append(h, close);
  const field = (label, value, placeholder) => {
    const wrap = document.createElement('label'); wrap.className = 'comment-up-qr-field';
    const input = document.createElement('input'); input.type = 'text'; input.maxLength = 40; input.value = value; input.placeholder = placeholder; input.autocomplete = 'off';
    wrap.append(label, input); return [wrap, input];
  };
  const [topWrap, topInput] = field('위 문구 (선택)', streamerName ? `${streamerName} 댓글 UP 부탁해요!` : '', '예: 댓글 UP 부탁해요!');
  const [bottomWrap, bottomInput] = field('아래 문구 (선택)', '📱 찍고 UP 눌러 주세요!', '예: 찍고 UP 눌러 주세요!');
  const preview = document.createElement('div'); preview.className = 'comment-up-qr-preview'; preview.setAttribute('aria-label', '저장될 이미지 미리보기');
  const tools = document.createElement('div'); tools.className = 'comment-up-qr-tools';
  const download = document.createElement('button'); download.type = 'button'; download.className = 'button button-primary'; download.textContent = 'PNG 다운로드'; download.title = '미리보기 그대로 PNG 파일로 저장해요';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소'; cancel.title = '저장하지 않고 닫기';
  tools.append(cancel, download);
  card.append(head, topWrap, bottomWrap, preview, tools);
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  let canvas = null;
  const draw = () => { canvas = qrCard(link, { top: topInput.value, bottom: bottomInput.value, font }); preview.replaceChildren(canvas); };
  topInput.addEventListener('input', draw); bottomInput.addEventListener('input', draw);
  download.addEventListener('click', () => { const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = `comment-qr-${commentNo}.png`; a.click(); dialog.close(); });
  close.addEventListener('click', () => dialog.close()); cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.append(card); document.body.append(dialog);
  draw(); dialog.showModal(); topInput.focus();
}

// 댓글 UP 체크 → 다마고치 방송 오버레이 표시(게시글 하나, 순위·UP 선택). 오버레이 값은 이 화면에서 새로고침할 때만 바뀐다.
function renderCommentUpOverlayPanel(page, entries, overlay) {
  const panel = document.createElement('form'); panel.className = 'comment-up-overlay';
  const title = document.createElement('strong'); title.textContent = '방송 오버레이에 표시';
  const select = document.createElement('select'); select.setAttribute('aria-label', '오버레이에 표시할 게시글');
  const none = document.createElement('option'); none.value = ''; none.textContent = '표시 안 함'; select.append(none);
  const options = new Map();
  entries.forEach((entry, index) => {
    const option = document.createElement('option'); option.value = entry.id; option.textContent = `게시글 ${index + 1}`;
    select.append(option); options.set(entry.id, option);
  });
  select.value = overlay.id && options.has(overlay.id) ? overlay.id : '';
  const check = (label, on) => {
    const wrap = document.createElement('label'); const box = document.createElement('input'); box.type = 'checkbox'; box.checked = on;
    wrap.append(box, ` ${label}`); return [wrap, box];
  };
  const [rankLabel, rankBox] = check('순위', overlay.showRank !== false);
  const [upLabel, upBox] = check('UP 수', overlay.showUp !== false);
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = '저장';
  const note = document.createElement('p'); note.className = 'comment-up-overlay-note'; note.setAttribute('role', 'status');
  let checkedAt = Number(overlay.checkedAt) || 0;
  let qrState = overlay.qr || null; // QR은 오버레이와 같은 게시글에만 붙는다
  const describe = () => {
    if (!select.value) { note.textContent = '다마고치 방송 오버레이에 댓글 UP을 띄우지 않아요.'; return; }
    const qrText = qrState ? (qrState.missing ? ' · QR: 고정한 댓글이 없어 내려짐' : ' · QR 표시 중') : '';
    note.textContent = (checkedAt
      ? `마지막 갱신 ${new Date(checkedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · 이 화면에서 새로고침할 때만 오버레이도 바뀌어요.`
      : '아직 확인한 값이 없어요. 아래에서 그 게시글을 새로고침하면 오버레이에 나타나요.') + qrText;
  };
  const sync = () => { rankBox.disabled = upBox.disabled = !select.value; };
  let overlayId = overlay.id || '';
  function apply(saved) {
    overlayId = saved.id || ''; select.value = overlayId; rankBox.checked = saved.showRank !== false; upBox.checked = saved.showUp !== false;
    checkedAt = Number(saved.checkedAt) || 0; qrState = saved.qr || null; sync(); describe();
  }
  select.addEventListener('change', sync); sync(); describe();
  panel.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (select.value && !rankBox.checked && !upBox.checked && !(qrState && overlayId === select.value)) { note.textContent = '순위와 UP 수 중 하나 이상 골라 주세요.'; return; }
    save.disabled = true; note.textContent = '저장하고 있어요.';
    try {
      const saved = (await callCommentUp({ action: 'overlay', streamerId: page.streamer.id, id: select.value, showRank: rankBox.checked, showUp: upBox.checked })).data.overlay;
      apply(saved);
    } catch (error) { note.textContent = error.message || '저장하지 못했어요.'; }
    finally { save.disabled = false; }
  });
  panel._titled = (id, text) => { const option = options.get(id); if (option && text) option.textContent = text.slice(0, 40); };
  panel._checked = (at, qr) => { if (select.value) { checkedAt = at; qrState = qr || null; describe(); } };
  panel._state = () => ({ id: overlayId, qr: qrState });
  panel._apply = (saved) => apply(saved);
  const row = document.createElement('div'); row.className = 'comment-up-overlay-row';
  row.append(select, rankLabel, upLabel, save);
  panel.append(title, row, note);
  return panel;
}

//  미리보기 예시 카드(2026-11-23): 등록한 게시글이 없을 때 카드가 어떻게 보이는지 보여 준다. 실제 데이터·서버 호출 없음.
function renderCommentUpSampleCard(canManage) {
  const card = document.createElement('article'); card.className = 'comment-up-card comment-up-sample'; card.setAttribute('aria-label', '댓글 UP 카드 미리보기 예시');
  const badge = document.createElement('span'); badge.className = 'comment-up-sample-badge'; badge.textContent = '미리보기 예시';
  const head = document.createElement('div'); head.className = 'comment-up-card-head';
  const title = document.createElement('span'); title.className = 'comment-up-title'; title.textContent = '게시글 · 예시 방송국';
  head.append(title);
  const stat = (value, label) => { const box = document.createElement('div'); box.className = 'comment-up-stat'; const strong = document.createElement('strong'); strong.textContent = value; const small = document.createElement('small'); small.textContent = label; box.append(strong, small); return box; };
  const stats = document.createElement('div'); stats.className = 'comment-up-stats';
  const sample = { likes: 128, rank: 3, total: 245 };
  stats.append(stat('128', 'UP'), stat('3위', '공동 순위 · 댓글 245개'));
  const gauges = document.createElement('div'); gauges.className = 'comment-up-gauges';
  gauges.append(renderCommentUpGauge('up', sample, 200, {}), renderCommentUpGauge('rank', sample, 1, {}));
  const note = document.createElement('p'); note.className = 'comment-up-note';
  note.textContent = canManage ? '위에 SOOP 게시글 링크를 넣으면 이런 카드가 생겨요. 내 댓글의 UP 수와 순위, 목표까지 남은 양을 보여 줘요.' : '스트리머가 게시글을 등록하면 이런 카드로 댓글 UP과 순위를 볼 수 있어요.';
  card.append(badge, head, stats, gauges, note);
  return card;
}

export function renderCommentUpSection(page) {
  const section = document.createElement('section'); section.id = 'commentUpSection'; section.className = 'content-card comment-up-section';
  const note = document.createElement('p'); note.textContent = '공개·애청자 공개 게시글의 댓글을 확인합니다. 같은 UP 수는 공동 순위로 표시해요.';
  const form = document.createElement('form'); form.className = 'comment-up-form';
  const input = document.createElement('input'); input.type = 'url'; input.required = true; input.maxLength = 500; input.placeholder = 'SOOP 게시글 링크'; input.setAttribute('aria-label', 'SOOP 게시글 링크');
  const add = document.createElement('button'); add.type = 'submit'; add.className = 'button button-primary'; add.textContent = '게시글 추가';
  const [rankInput, upInput] = commentUpGoalInputs();
  form.append(input, rankInput, upInput, add); form.hidden = !page.isOwner;
  const status = document.createElement('p'); status.setAttribute('role', 'status');
  const list = document.createElement('div'); list.className = 'comment-up-list';
  section.append(note, form, status, list);
  let loaded = false; let loading = false;
  async function load() {
    if (loading) return; loading = true; status.textContent = '게시글을 불러오고 있어요.';
    try {
      const result = (await callCommentUp({ action: 'list', streamerId: page.streamer.id })).data;
      form.hidden = !uiCan(result.canManage); list.replaceChildren();
      const entries = Array.isArray(result.entries) ? result.entries : [];
      status.textContent = entries.length ? '' : '등록된 게시글이 없어요.';
      if (!entries.length) list.append(renderCommentUpSampleCard(uiCan(result.canManage)));
      const overlayPanel = uiCan(result.canManage) && result.overlay && entries.length ? renderCommentUpOverlayPanel(page, entries, result.overlay) : null;
      if (overlayPanel) list.append(overlayPanel);
      for (const entry of entries) {
        const card = document.createElement('article'); card.className = 'comment-up-card'; card.dataset.order = String(entries.indexOf(entry));
        //  카드 정리(2026-11-22): 제목 줄(링크·새로고침·관리 메뉴) → 큰 숫자 2개 → 목표 게이지 → UP 누르러 가기
        const stationOf = () => { try { return new URL(entry.url).pathname.split('/')[2] || ''; } catch (_) { return ''; } };
        const fallbackTitle = (visibility) => `${visibility === 'fan' ? '애청자 게시글' : '게시글'}${stationOf() ? ` · ${stationOf()}` : ''}`;
        const head = document.createElement('div'); head.className = 'comment-up-card-head';
        const link = document.createElement('a'); link.className = 'comment-up-title'; link.href = entry.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        //  애청자 게시글은 SOOP가 제목을 주지 않아 스트리머가 붙인 제목(customTitle)을 먼저 쓴다(2026-12-02)
        const titleOf = (soopTitle, visibility) => entry.customTitle || soopTitle || fallbackTitle(visibility);
        link.title = 'SOOP 원본 게시글을 새 창으로 열어요'; link.textContent = `${titleOf('', entry.visibility)} ↗`;
        let lastSoopTitle = '';
        const check = document.createElement('button'); check.type = 'button'; check.className = 'comment-up-icon';
        check.textContent = '↻';
        check.title = '원본 게시글의 전체 댓글을 다시 확인해요(로그인 필요)'; check.setAttribute('aria-label', '새로고침');
        head.append(link, check);
        const stats = document.createElement('div'); stats.className = 'comment-up-stats';
        const resultText = document.createElement('div'); resultText.className = 'comment-up-note'; resultText.setAttribute('role', 'status');
        const gauges = document.createElement('div'); gauges.className = 'comment-up-gauges';
        const others = document.createElement('details'); others.className = 'comment-up-others'; others.hidden = true;
        //  UP 누르러 가기: SOOP 게시글 주소 끝에 #comment_noti{댓글 번호}를 붙이면 그 댓글이 강조돼 열린다
        const goUp = document.createElement('a'); goUp.className = 'button button-primary comment-up-go'; goUp.target = '_blank'; goUp.rel = 'noopener noreferrer';
        goUp.textContent = 'UP 누르러 가기 ↗'; goUp.title = 'SOOP 게시글에서 이 스트리머 댓글을 강조해 새 창으로 열어요'; goUp.hidden = true;
        const qrButton = document.createElement('button'); qrButton.type = 'button'; qrButton.className = 'button comment-up-qr-open';
        qrButton.textContent = 'QR코드 생성'; qrButton.title = '이 댓글 하이라이트 링크를 QR 코드로 만들어요(방송 오버레이에 띄우기 가능)';
        const actions = document.createElement('div'); actions.className = 'comment-up-actions'; actions.hidden = true; actions.append(goUp, qrButton);
        const qrNote = document.createElement('p'); qrNote.className = 'comment-up-qr-note'; qrNote.hidden = true;
        const showQrNote = (qr) => {
          const mine = qr && overlayPanel?._state().id === entry.id;
          qrNote.hidden = !mine;
          qrNote.textContent = !mine ? '' : qr.missing ? '⚠ 오버레이 QR에 고정한 댓글을 찾지 못해 QR을 내렸어요. QR코드를 다시 만들어 주세요.' : '📺 방송 오버레이에 이 게시글 QR을 띄우고 있어요.';
          qrNote.classList.toggle('is-warn', !!(mine && qr.missing));
        };
        showQrNote(overlayPanel?._state().qr);
        qrButton.addEventListener('click', () => openCommentUpQrDialog({ page, entry, comments: [...(lastComments || [])].sort((a, b) => b.likes - a.likes), overlayPanel, onChange: showQrNote }));
        let lastComments = null; const prev = {};
        //  게이지·큰 숫자는 UP이 가장 많은 스트리머 댓글 하나 기준, 나머지 댓글은 접힌 목록
        function renderResult() {
          stats.replaceChildren(); gauges.replaceChildren(); others.replaceChildren();
          const comments = Array.isArray(lastComments) ? [...lastComments].sort((a, b) => b.likes - a.likes) : null;
          if (comments) resultText.textContent = comments.length ? '' : '이 스트리머가 작성한 댓글을 찾지 못했어요.';
          const best = comments?.[0];
          goUp.hidden = !(best && /^\d{1,20}$/.test(String(best.id || ''))); actions.hidden = goUp.hidden;
          if (!goUp.hidden) goUp.href = `${String(entry.url).split('#')[0]}#comment_noti${best.id}`;
          if (best) {
            const stat = (value, label) => { const box = document.createElement('div'); box.className = 'comment-up-stat'; const strong = document.createElement('strong'); strong.textContent = value; const small = document.createElement('small'); small.textContent = label; box.append(strong, small); return box; };
            stats.append(stat(best.likes.toLocaleString('ko-KR'), 'UP'), stat(`${best.rank}위`, `공동 순위 · 댓글 ${best.total.toLocaleString('ko-KR')}개`));
            if (entry.goalUp) gauges.append(renderCommentUpGauge('up', best, entry.goalUp, prev));
            if (entry.goalRank) gauges.append(renderCommentUpGauge('rank', best, entry.goalRank, prev));
          }
          //  목표를 정했고 모두 달성했으면 카드 전체를 강조
          const achieved = !!best && !!(entry.goalUp || entry.goalRank) && (!entry.goalUp || best.likes >= entry.goalUp) && (!entry.goalRank || best.rank <= entry.goalRank);
          card.classList.toggle('is-achieved', achieved);
          //  미달성 카드를 위로(같은 묶음 안에서는 등록 순서 유지, 방송 오버레이 칸은 맨 위 그대로)
          const cards = [...list.querySelectorAll(':scope > .comment-up-card')];
          cards.sort((a, b) => Number(a.classList.contains('is-achieved')) - Number(b.classList.contains('is-achieved')) || Number(a.dataset.order) - Number(b.dataset.order));
          if (cards.some((c, i) => list.querySelectorAll(':scope > .comment-up-card')[i] !== c)) list.append(...cards);
          others.hidden = !comments || comments.length < 2;
          if (!others.hidden) {
            const summary = document.createElement('summary'); summary.textContent = `그 밖의 내 댓글 ${comments.length - 1}개`; summary.title = '다른 스트리머 댓글의 UP과 순위 펼치기';
            others.append(summary);
            comments.slice(1).forEach(comment => { const row = document.createElement('p'); row.textContent = `UP ${comment.likes} · 공동 ${comment.rank}위`; others.append(row); });
          }
        }
        check.addEventListener('click', async () => {
          if (!requireFanLoginUi(page.canManage)) return;
          check.disabled = true; check.classList.add('is-busy'); if (!lastComments) resultText.textContent = '전체 댓글을 확인하고 있어요.';
          try {
            const result = (await callCommentUp({ action: 'check', streamerId: page.streamer.id, id: entry.id })).data;
            lastSoopTitle = result.title || '';
            link.textContent = `${titleOf(lastSoopTitle, result.visibility)} ↗`;
            lastComments = result.comments; renderResult();
            overlayPanel?._titled(entry.id, entry.customTitle || result.title);
            if (result.overlayCheckedAt) { overlayPanel?._checked(result.overlayCheckedAt, result.overlayQr || null); showQrNote(result.overlayQr || null); }
          } catch (error) { resultText.textContent = error.message || '댓글을 확인하지 못했어요.'; }
          finally { check.disabled = false; check.classList.remove('is-busy'); }
        });
        card.append(head, stats, gauges, resultText, others, qrNote, actions);
        if (uiCan(result.canManage)) {
          const menu = document.createElement('details'); menu.className = 'comment-up-menu';
          const menuSummary = document.createElement('summary'); menuSummary.className = 'comment-up-icon'; menuSummary.textContent = '⋯'; menuSummary.title = '목표 수정·삭제 메뉴'; menuSummary.setAttribute('aria-label', '게시글 관리 메뉴');
          const menuBox = document.createElement('div'); menuBox.className = 'comment-up-menu-box';
          const goalButton = document.createElement('button'); goalButton.type = 'button'; goalButton.textContent = '목표 수정'; goalButton.title = '목표 등수·UP 바꾸기';
          const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'is-danger'; remove.textContent = '삭제'; remove.title = '이 게시글을 목록에서 삭제';
          //  제목 수정은 제목 링크 바로 옆 연필 아이콘으로(2026-12-02, 메뉴에서 옮김)
          const titleButton = document.createElement('button'); titleButton.type = 'button'; titleButton.className = 'comment-up-icon comment-up-title-edit'; titleButton.textContent = '✎'; titleButton.title = '게시글 제목 수정'; titleButton.setAttribute('aria-label', '게시글 제목 수정');
          if (entry.visibility === 'fan') link.after(titleButton);
          menuBox.append(goalButton, remove); menu.append(menuSummary, menuBox); head.append(menu);
          //  제목은 카드 맨 위 제목 자리에서 바로 고친다(2026-12-02): 누르면 링크 자리에 입력칸, Enter 저장·Esc 취소
          const titleForm = document.createElement('form'); titleForm.className = 'comment-up-title-form'; titleForm.hidden = true;
          const titleInput = document.createElement('input'); titleInput.type = 'text'; titleInput.maxLength = 60; titleInput.placeholder = '게시글 제목 (비우면 기본 표시)'; titleInput.setAttribute('aria-label', '게시글 제목');
          const titleSave = document.createElement('button'); titleSave.type = 'submit'; titleSave.className = 'comment-up-icon comment-up-title-ok'; titleSave.textContent = '✓'; titleSave.title = '제목 저장'; titleSave.setAttribute('aria-label', '제목 저장');
          const titleCancel = document.createElement('button'); titleCancel.type = 'button'; titleCancel.className = 'comment-up-icon'; titleCancel.textContent = '✕'; titleCancel.title = '취소'; titleCancel.setAttribute('aria-label', '제목 수정 취소');
          const titleStatus = document.createElement('small'); titleStatus.className = 'comment-up-title-status'; titleStatus.setAttribute('role', 'status');
          titleForm.append(titleInput, titleSave, titleCancel, titleStatus);
          const editTitle = (on) => { titleForm.hidden = !on; link.hidden = on; titleButton.hidden = on; titleStatus.textContent = ''; if (on) { titleInput.value = entry.customTitle || ''; titleInput.focus(); titleInput.select(); } };
          titleButton.addEventListener('click', () => editTitle(true));
          titleCancel.addEventListener('click', () => editTitle(false));
          titleInput.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); editTitle(false); } });
          head.insertBefore(titleForm, link);
          titleForm.addEventListener('submit', async event => {
            event.preventDefault();
            titleSave.disabled = true; titleStatus.textContent = '저장하고 있어요.';
            try {
              const saved = (await callCommentUp({ action: 'title', streamerId: page.streamer.id, id: entry.id, title: titleInput.value })).data;
              entry.customTitle = saved.customTitle || '';
              link.textContent = `${titleOf(lastSoopTitle, entry.visibility)} ↗`;
              overlayPanel?._titled(entry.id, entry.customTitle || lastSoopTitle);
              editTitle(false);
            } catch (error) { titleStatus.textContent = error.message || '제목을 저장하지 못했어요.'; }
            finally { titleSave.disabled = false; }
          });
          document.addEventListener('click', event => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
          const goalForm = document.createElement('form'); goalForm.className = 'comment-up-goal-form'; goalForm.hidden = true;
          const [goalRank, goalUp] = commentUpGoalInputs(entry);
          const goalSave = document.createElement('button'); goalSave.type = 'submit'; goalSave.className = 'button button-primary'; goalSave.textContent = '목표 저장'; goalSave.title = '목표 저장하기';
          const goalStatus = document.createElement('span'); goalStatus.setAttribute('role', 'status');
          goalForm.append(goalRank, goalUp, goalSave, goalStatus);
          goalButton.addEventListener('click', () => { menu.open = false; goalForm.hidden = !goalForm.hidden; if (!goalForm.hidden) goalRank.focus(); });
          goalForm.addEventListener('submit', async event => {
            event.preventDefault(); if (!goalForm.reportValidity()) return;
            goalSave.disabled = true; goalStatus.textContent = '저장하고 있어요.';
            try {
              const saved = (await callCommentUp({ action: 'goal', streamerId: page.streamer.id, id: entry.id, goalRank: goalRank.value || null, goalUp: goalUp.value || null })).data;
              entry.goalRank = saved.goalRank; entry.goalUp = saved.goalUp;
              goalStatus.textContent = saved.goalRank || saved.goalUp ? '목표를 저장했어요.' : '목표를 해제했어요.';
              goalForm.hidden = true; renderResult();
            } catch (error) { goalStatus.textContent = error.message || '목표를 저장하지 못했어요.'; }
            finally { goalSave.disabled = false; }
          });
          remove.addEventListener('click', async () => {
            menu.open = false;
            if (!window.confirm('이 게시글을 목록에서 삭제할까요?')) return;
            remove.disabled = true;
            try { await callCommentUp({ action: 'delete', streamerId: page.streamer.id, id: entry.id }); loaded = false; await load(); }
            catch (error) { status.textContent = error.message || '삭제하지 못했어요.'; remove.disabled = false; }
          });
          card.insertBefore(goalForm, actions);
        }
        list.append(card);
        check.click();
      }
      loaded = true;
    } catch (error) { status.textContent = error.message || '게시글을 불러오지 못했어요.'; }
    finally { loading = false; }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (!form.reportValidity()) return;
    add.disabled = true; status.textContent = '게시글을 확인하고 있어요.';
    try {
      await callCommentUp({ action: 'add', streamerId: page.streamer.id, url: input.value, goalRank: rankInput.value || null, goalUp: upInput.value || null });
      input.value = ''; rankInput.value = ''; upInput.value = ''; loaded = false; await load();
    }
    catch (error) { status.textContent = error.message || '게시글을 추가하지 못했어요.'; }
    finally { add.disabled = false; }
  });
  section._load = () => { if (!loaded) void load(); };
  return section;
}
