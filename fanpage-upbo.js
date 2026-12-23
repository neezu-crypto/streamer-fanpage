//  fanpage-upbo.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageUpbo()으로 필요한 함수·값을 넘겨준다.

import { getApp } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import { getDatabase, ref as dbRef, onValue } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';

let upboStates, uiCan, createStreamerEditVerificationPrompt, callUpbo, showToast, showFanPageModal, createProfileLinkEditor, callUpboSoop, $;
const app = {};
export function bindFanpageUpbo(deps) {
  ({ upboStates, uiCan, createStreamerEditVerificationPrompt, callUpbo, showToast, showFanPageModal, createProfileLinkEditor, callUpboSoop, $ } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

export function upboStateFor(streamerId) {
  if (!upboStates.has(streamerId)) {
    upboStates.set(streamerId, {
      loaded: false, loadingTopics: false, loadingTopic: false, saving: false,
      error: '', topics: [], canManage: false, activeTopicId: '', topic: null,
      viewers: [], viewerCount: 0, hasMore: false, nextCursor: '',
      topicsRequestId: 0, topicRequestId: 0,
      boardLoaded: false, loadingBoard: false, loadingMoreRecords: false, loadingMorePending: false,
      submitting: false, items: [], pending: [], records: [],
      requestDraft: { nickname: '', lines: [], activeLineId: '' },
      activeTab: 'records',
      pendingHasMore: false, pendingNextCursor: '', recordsHasMore: false, recordsNextCursor: '',
      boardRequestId: 0,
    });
  }
  return upboStates.get(streamerId);
}

function upboButton(label, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = `button ${className || ''}`.trim(); button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

export function renderUpboSection(page) {
  //  업보 정리(2026-12-07 개편): 팬 신청을 없애고 룰렛 당첨·직접 추가 업보의 진행 현황만 관리한다.
  const state = upboStateFor(page.streamer.id);
  const canManage = uiCan(state.canManage);
  const section = document.createElement('section'); section.id = 'upboSection'; section.className = 'content-card upbo-section';
  const heading = document.createElement('div'); heading.className = 'upbo-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'SUPPORT REWARDS';
  const title = document.createElement('h2'); title.textContent = '업보 정리';
  const subtitle = document.createElement('p'); subtitle.className = 'upbo-subtitle';
  if (canManage) subtitle.append('룰렛 당첨 업보가 자동으로 쌓여요. 해낸 업보는 ', Object.assign(document.createElement('b'), { textContent: '완료' }), '를 눌러 정리하세요.');
  else subtitle.textContent = '룰렛에 당첨된 업보와 진행 상황이에요.';
  copy.append(eyebrow, title, subtitle);
  const actions = document.createElement('div'); actions.className = 'upbo-heading-actions';
  if (canManage) {
    const add = upboButton('+ 업보 직접 추가', 'button-primary upbo-add-topic', () => openUpboAddRecord(page));
    const paste = upboButton('📋 위플랩 붙여넣기', 'upbo-add-topic', () => openUpboWeflabPaste(page));
    paste.disabled = state.saving;
    add.disabled = state.saving; actions.append(paste, add);
  } else {
    const editPrompt = createStreamerEditVerificationPrompt(page, '업보 관리');
    if (editPrompt) actions.append(editPrompt);
  }
  heading.append(copy, actions); section.append(heading);

  if (page.unverified === true) {
    actions.replaceChildren();
    const status = document.createElement('p'); status.className = 'upbo-status';
    status.textContent = '스트리머가 인증하면 업보 정리가 열려요.';
    section.append(status); return section;
  }
  if (!state.boardLoaded || state.loadingBoard) {
    const status = document.createElement('p'); status.className = 'upbo-status is-loading'; status.textContent = '업보 정리를 불러오고 있어요.';
    section.append(status); return section;
  }
  if (state.error) {
    const error = document.createElement('p'); error.className = 'upbo-status is-error'; error.textContent = state.error; section.append(error);
    if (!state.items.length && !state.records.length) return section;
  }
  //  방문자(2026-12-11, 숲 재심사): 후원자별 기록 없이 '대기' 업보를 항목별 합계로만 보여 준다
  if (!canManage) { section.append(renderUpboVisitorSummary(page, state)); return section; }
  const tabs = [
    { id: 'records', label: '📋 업보 현황' },
    { id: 'fans', label: '👥 팬별' },
    { id: 'items', label: '🎁 업보별' },
    ...(canManage ? [{ id: 'roulette', label: '🎡 룰렛 설정' }] : []),
  ];
  if (!tabs.some((tab) => tab.id === state.activeTab)) state.activeTab = 'records';
  // 팬별 업보가 마지막으로 본 뒤 바뀌었으면 '팬별' 버튼을 강조(2026-12-07). 처음 보는 기기는 지금을 기준으로 삼는다
  const fansLatest = state.records.reduce((max, record) => Math.max(max, Number(record.updatedAt) || 0), 0);
  const fansSeenKey = `streamerFanPageUpboFansSeen:${page.streamer.id}`;
  let fansSeen = 0; try { fansSeen = Number(localStorage.getItem(fansSeenKey)) || 0; } catch (_) {}
  const markFansSeen = () => { try { localStorage.setItem(fansSeenKey, String(fansLatest)); } catch (_) {} };
  if (!fansSeen || state.activeTab === 'fans') { if (fansLatest) markFansSeen(); fansSeen = fansLatest; }
  const fansUpdated = fansLatest > fansSeen;
  const tablist = document.createElement('div'); tablist.className = 'upbo-subtabs';
  tablist.setAttribute('role', 'tablist'); tablist.setAttribute('aria-label', '업보 정리 하위 메뉴');
  tabs.forEach((tab) => {
    const updated = tab.id === 'fans' && fansUpdated;
    const button = upboButton(tab.label, `upbo-subtab${state.activeTab === tab.id ? ' is-active' : ''}${updated ? ' has-update' : ''}`, () => {
      if (state.activeTab === tab.id) return;
      state.activeTab = tab.id;
      if (tab.id === 'fans') markFansSeen();
      if ((tab.id === 'fans' || tab.id === 'items') && canManage) loadUpboSummary(page.streamer.id);
      refreshUpboSection(page.streamer.id);
    });
    button.id = `upbo-tab-${tab.id}`; button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(state.activeTab === tab.id));
    button.setAttribute('aria-controls', `upbo-panel-${tab.id}`);
    if (updated) { button.title = '새로 바뀐 팬별 업보가 있어요'; button.setAttribute('aria-label', `${tab.label} (새 소식 있음)`); }
    tablist.append(button);
  });
  section.append(tablist);
  if (state.activeTab === 'records') section.append(renderUpboRecords(page, state));
  if (state.activeTab === 'fans') {
    const panel = document.createElement('section'); panel.className = 'upbo-subsection upbo-fans-panel';
    panel.id = 'upbo-panel-fans'; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', 'upbo-tab-fans');
    panel.append(renderUpboRecordGroups(page, state, state.records, 'fans'));
    section.append(panel);
  }
  if (state.activeTab === 'items') {
    const panel = document.createElement('section'); panel.className = 'upbo-subsection upbo-fans-panel';
    panel.id = 'upbo-panel-items'; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', 'upbo-tab-items');
    panel.append(renderUpboItemGroups(page, state));
    section.append(panel);
  }
  if (state.activeTab === 'roulette' && canManage) section.append(renderUpboRouletteSettings(page, state));
  return section;
}

function formatUpboDateTime(timestamp) {
  const date = new Date(Number(timestamp) || 0);
  return Number.isFinite(date.getTime()) && date.getTime() > 0
    ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : '';
}

// 업보 기록(2026-12-07 개편): 제공 상태(대기·진행 중·완료), 닉네임(아이디) 표기, 팬별·항목별 보기, 인증 글쓰기 링크
// 방문자용 업보 현황: 서버가 항목별로 합친 '대기' 개수만(닉네임·아이디·시각·요청 없음)
function renderUpboVisitorSummary(page, state) {
  const panel = document.createElement('section'); panel.className = 'upbo-subsection upbo-records-panel upbo-visitor-summary';
  const heading = document.createElement('h3'); heading.className = 'upbo-visitor-title'; heading.textContent = '⏳ 남은 업보';
  panel.append(heading);
  const rows = Array.isArray(state.pendingSummary) ? state.pendingSummary : [];
  if (!rows.length) {
    const empty = document.createElement('p'); empty.className = 'upbo-inline-empty'; empty.textContent = '지금 대기 중인 업보가 없어요.';
    panel.append(empty);
  } else {
    const list = document.createElement('div'); list.className = 'upbo-record-list';
    rows.forEach((row) => {
      const item = document.createElement('article'); item.className = 'upbo-record-row is-todo';
      const copy = document.createElement('div'); copy.className = 'upbo-record-copy';
      const name = document.createElement('strong'); name.textContent = row.name;
      const line = document.createElement('span'); line.className = 'upbo-name-line';
      const qty = document.createElement('span'); qty.className = 'upbo-qty'; qty.textContent = `×${Number(row.quantity).toLocaleString('ko-KR')}`;
      const chip = document.createElement('span'); chip.className = 'upbo-status-chip is-todo'; chip.textContent = '⏳ 대기';
      line.append(name, qty, chip); copy.append(line); item.append(copy);
      const boardUrl = (state.items.find((candidate) => candidate.id === row.itemId) || {}).boardUrl;
      if (boardUrl) { const actions = document.createElement('div'); actions.className = 'upbo-row-actions'; const link = upboBoardLink(boardUrl); link.textContent = '📷 인증글 게시판 ↗'; actions.append(link); item.append(actions); }
      list.append(item);
    });
    panel.append(list);
  }
  const note = document.createElement('p'); note.className = 'upbo-help';
  note.textContent = '후원자별 기록은 스트리머만 볼 수 있어요. 여기엔 항목별 대기 개수만 보여요.';
  panel.append(note);
  return panel;
}

const UPBO_STATUS_LABEL = { todo: '⏳ 대기', doing: '🔄 진행 중', done: '✅ 완료' };
function upboDonorLabel(entry) {
  const nickname = String(entry && entry.nickname || '');
  const fanId = String(entry && entry.fanId || '');
  return fanId ? `${nickname}(${fanId})` : nickname;
}
// 후원자 표시(2026-12-14): 프로필 사진 + 닉네임. 숲 아이디가 있으면 누르면 그 팬 방송국 글쓰기가 새 탭으로 열린다.
//  사진은 숲 공개 프로필 주소에서 바로 불러오고(저장 안 함), 없으면 첫 글자 동그라미로 둔다.
const UPBO_FAN_ID_RE = /^[a-z0-9_]{3,24}$/i;
function upboDonorNode(entry, { prefix = '' } = {}) {
  const wrap = document.createElement('span'); wrap.className = 'upbo-donor';
  const nickname = String(entry && entry.nickname || '');
  const fanId = String(entry && entry.fanId || '').trim().toLowerCase();
  const valid = UPBO_FAN_ID_RE.test(fanId);
  const avatar = document.createElement('span'); avatar.className = 'upbo-donor-avatar'; avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = (nickname || '?').slice(0, 1);
  if (valid) {
    const img = document.createElement('img'); img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
    const path = `/LOGO/${fanId.slice(0, 2)}/${fanId}/${fanId}.jpg`;
    const candidates = [`https://stimg.sooplive.com${path}`, `https://profile.img.sooplive.com${path}`];
    img.addEventListener('error', () => { candidates.shift(); if (candidates.length) img.src = candidates[0]; else img.remove(); });
    img.addEventListener('load', () => avatar.classList.add('has-image'));
    img.src = candidates[0];
    avatar.append(img);
  }
  const label = valid ? document.createElement('a') : document.createElement('span');
  label.className = 'upbo-donor-name'; label.textContent = `${prefix}${upboDonorLabel(entry)}`;
  if (valid) {
    label.href = `https://www.sooplive.com/station/${encodeURIComponent(fanId)}/post/write`;
    label.target = '_blank'; label.rel = 'noopener noreferrer';
    label.title = `${nickname}님 방송국 글쓰기 열기`;
  }
  wrap.append(avatar, label);
  return wrap;
}
function upboRecordBoardUrl(record, state) {
  if (record.boardUrl) return record.boardUrl;
  const item = state.items.find((candidate) => candidate.id === record.itemId);
  return item && item.boardUrl ? item.boardUrl : '';
}
function upboBoardLink(url) {
  const link = document.createElement('a'); link.className = 'button upbo-small-button upbo-board-link';
  link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = '📷 인증 글쓰기 ↗';
  return link;
}

const UPBO_FILTERS = [
  { id: 'open', label: '할 일 (대기+진행)', match: (r) => r.status !== 'done' },
  { id: 'todo', label: '⏳ 대기', match: (r) => r.status === 'todo' },
  { id: 'doing', label: '🔄 진행 중', match: (r) => r.status === 'doing' },
  { id: 'done', label: '✅ 완료', match: (r) => r.status === 'done' },
];

function renderUpboRecords(page, state) {
  const canManage = uiCan(state.canManage);
  const panel = document.createElement('section'); panel.className = 'upbo-subsection upbo-records-panel';
  panel.id = 'upbo-panel-records'; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', 'upbo-tab-records');
  state.recordSelected = state.recordSelected || new Set();
  if (!UPBO_FILTERS.some((filter) => filter.id === state.recordFilter)) state.recordFilter = 'open';
  let records = state.records;
  if (canManage && !state.recordLayout) { try { state.recordLayout = localStorage.getItem('upbo.recordLayout') === 'board' ? 'board' : 'list'; } catch (_) { state.recordLayout = 'list'; } }
  if (canManage) {
    const summary = document.createElement('div'); summary.className = 'upbo-summary'; summary.setAttribute('role', 'group'); summary.setAttribute('aria-label', '상태별로 보기');
    const more = state.recordsHasMore ? '+' : '';
    UPBO_FILTERS.forEach((filter) => {
      const card = document.createElement('button'); card.type = 'button';
      card.className = `upbo-summary-card${state.recordFilter === filter.id ? ' is-active' : ''}`;
      card.setAttribute('aria-pressed', String(state.recordFilter === filter.id));
      const count = document.createElement('b'); count.textContent = `${state.records.filter(filter.match).length}${more}`;
      card.append(count, filter.label);
      card.addEventListener('click', () => { state.recordFilter = filter.id; state.recordSelected.clear(); refreshUpboSection(page.streamer.id); });
      summary.append(card);
    });
    if (state.recordLayout !== 'board') panel.append(summary); // 보드 보기에선 칸 머리가 같은 역할이라 숨김
    records = records.filter(UPBO_FILTERS.find((filter) => filter.id === state.recordFilter).match);
  } else {
    const search = document.createElement('input'); search.type = 'search'; search.className = 'upbo-record-search';
    search.placeholder = '🔍 내 닉네임이나 숲 아이디로 찾기'; search.value = state.recordSearch || ''; search.maxLength = 40;
    search.setAttribute('aria-label', '닉네임이나 아이디로 찾기');
    search.addEventListener('input', () => {
      state.recordSearch = search.value;
      const list = panel.querySelector('.upbo-record-list-wrap');
      if (list) list.replaceWith(renderUpboRecordList(page, state, filterUpboRecordsBySearch(state), false));
    });
    panel.append(search);
    if (state.records.some((record) => record.status !== 'done' && upboRecordBoardUrl(record, state))) {
      const help = document.createElement('p'); help.className = 'upbo-help';
      help.append('📷 ', Object.assign(document.createElement('b'), { textContent: '인증글 쓰기' }), '를 누르면 스트리머 방송국 게시판 글쓰기로 바로 가요.');
      panel.append(help);
    }
    records = filterUpboRecordsBySearch(state);
  }
  if (state.statusUndo && state.statusUndo.until > Date.now() && canManage) {
    const undo = document.createElement('div'); undo.className = 'upbo-undo-bar';
    const text = document.createElement('span'); text.textContent = `${state.statusUndo.ids.length}개를 ${UPBO_STATUS_LABEL[state.statusUndo.status]}(으)로 바꿨어요.`;
    undo.append(text, upboButton('되돌리기', 'upbo-small-button', () => undoUpboStatus(page)));
    panel.append(undo);
  }
  if (canManage) {
    //  2026-12-18 보드 보기: 대기·진행 중·완료 3칸, 카드를 끌어 다른 칸에 놓거나 카드의 상태 고르기로 바꾼다
    const switcher = document.createElement('div'); switcher.className = 'upbo-layout-switch'; switcher.setAttribute('role', 'group'); switcher.setAttribute('aria-label', '보기 방식');
    [['list', '☰ 목록'], ['board', '▦ 보드']].forEach(([id, label]) => {
      const b = upboButton(label, `upbo-small-button${state.recordLayout === id ? ' is-active' : ''}`, () => {
        state.recordLayout = id; try { localStorage.setItem('upbo.recordLayout', id); } catch (_) { /* 저장 실패해도 보기만 바뀜 */ }
        refreshUpboSection(page.streamer.id);
      });
      b.setAttribute('aria-pressed', String(state.recordLayout === id)); switcher.append(b);
    });
    panel.append(switcher);
  }
  if (canManage && state.recordLayout === 'board') panel.append(renderUpboRecordBoard(page, state));
  else panel.append(renderUpboRecordList(page, state, records, canManage));
  if (state.recordsHasMore) {
    const moreButton = upboButton(state.loadingMoreRecords ? '불러오는 중…' : '이전 업보 더 보기', 'upbo-more-button', () => loadMoreUpboRecords(page.streamer.id));
    moreButton.disabled = state.loadingMoreRecords; panel.append(moreButton);
  }
  return panel;
}

const UPBO_BOARD_COLUMNS = [['todo', '⏳ 대기'], ['doing', '🔄 진행 중'], ['done', '✅ 완료']];
function renderUpboRecordBoard(page, state) {
  const board = document.createElement('div'); board.className = 'upbo-board';
  const move = (ids, status) => {
    const targets = ids.filter((id) => { const r = state.records.find((x) => x.id === id); return r && r.status !== status; });
    if (targets.length) setUpboRecordStatus(page, targets, status);
  };
  UPBO_BOARD_COLUMNS.forEach(([status, label]) => {
    const items = state.records.filter((record) => (record.status || 'todo') === status);
    const col = document.createElement('section'); col.className = `upbo-board-col is-${status}`; col.dataset.status = status;
    col.setAttribute('aria-label', `${label} ${items.length}개`);
    const head = document.createElement('header'); head.className = 'upbo-board-head';
    const title = document.createElement('b'); title.textContent = label;
    const count = document.createElement('span'); count.className = 'upbo-board-count'; count.textContent = `${items.length}${state.recordsHasMore ? '+' : ''}`;
    head.append(title, count); col.append(head);
    const lane = document.createElement('div'); lane.className = 'upbo-board-lane';
    if (!items.length) { const empty = document.createElement('p'); empty.className = 'upbo-board-empty'; empty.textContent = '여기로 끌어다 놓기'; lane.append(empty); }
    items.forEach((record) => {
      const card = document.createElement('article'); card.className = `upbo-record-row upbo-board-card is-${status}${state.recordSelected.has(record.id) ? ' is-selected' : ''}`;
      card.draggable = !state.saving; card.dataset.id = record.id;
      const select = document.createElement('select'); select.className = 'upbo-board-select'; select.disabled = state.saving;
      select.setAttribute('aria-label', `${record.itemName} 상태 바꾸기`);
      UPBO_BOARD_COLUMNS.forEach(([value, text]) => select.append(new Option(text, value, false, value === status)));
      select.addEventListener('change', () => {
        const ids = state.recordSelected.has(record.id) ? [...state.recordSelected] : [record.id];
        move(ids, select.value);
      });
      const top = document.createElement('div'); top.className = 'upbo-board-card-top';
      const box = document.createElement('input'); box.type = 'checkbox'; box.checked = state.recordSelected.has(record.id);
      box.setAttribute('aria-label', `${upboDonorLabel(record)} ${record.itemName} 선택`);
      box.addEventListener('change', () => { box.checked ? state.recordSelected.add(record.id) : state.recordSelected.delete(record.id); refreshUpboSection(page.streamer.id); });
      const name = document.createElement('strong'); name.textContent = record.itemName;
      //  2026-12-18 보드 다듬기: 이름이 윗줄 전체 폭을 쓰고, 개수는 2개 이상일 때만, 상태 고르기는 아래 줄로. 날짜는 짧게(12/18 15:17).
      top.append(box, name);
      if (record.quantity > 1) { const qty = document.createElement('span'); qty.className = 'upbo-qty'; qty.textContent = `×${record.quantity.toLocaleString('ko-KR')}`; top.append(qty); }
      const meta = document.createElement('small'); meta.className = 'upbo-record-meta upbo-board-card-meta';
      const at = new Date(record.status === 'done' && record.doneAt ? record.doneAt : record.approvedAt);
      const short = Number.isFinite(at.getTime()) ? `${at.getMonth() + 1}/${at.getDate()} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : '';
      const when = document.createElement('span'); when.className = 'upbo-board-card-when'; when.textContent = short; when.title = formatUpboDateTime(at.getTime());
      meta.append(upboDonorNode(record));
      const bottom = document.createElement('div'); bottom.className = 'upbo-board-card-bottom';
      bottom.append(meta, when, select);
      card.append(top, bottom);
      if (record.request) { const req = document.createElement('p'); req.className = 'upbo-record-request'; req.textContent = `📝 ${record.request}`; card.append(req); }
      card.addEventListener('dragstart', (event) => {
        const ids = state.recordSelected.has(record.id) ? [...state.recordSelected] : [record.id];
        event.dataTransfer.setData('text/x-upbo-ids', JSON.stringify(ids)); event.dataTransfer.effectAllowed = 'move';
        card.classList.add('is-dragging'); board.classList.add('is-dragging');
      });
      card.addEventListener('dragend', () => { card.classList.remove('is-dragging'); board.classList.remove('is-dragging'); });
      lane.append(card);
    });
    col.addEventListener('dragover', (event) => { if (event.dataTransfer.types.includes('text/x-upbo-ids')) { event.preventDefault(); col.classList.add('is-over'); } });
    col.addEventListener('dragleave', (event) => { if (!col.contains(event.relatedTarget)) col.classList.remove('is-over'); });
    col.addEventListener('drop', (event) => {
      event.preventDefault(); col.classList.remove('is-over');
      let ids = []; try { ids = JSON.parse(event.dataTransfer.getData('text/x-upbo-ids') || '[]'); } catch (_) { ids = []; }
      if (Array.isArray(ids)) move(ids.filter((id) => typeof id === 'string'), status);
    });
    col.append(lane); board.append(col);
  });
  //  2026-12-18 영역 드래그 선택(PC 마우스): 카드 바깥 빈 곳에서 끌면 사각형 안 카드가 선택된다. Shift/⌘/Ctrl을 누르면 기존 선택에 더한다.
  board.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || state.saving) return;
    if (event.target.closest('.upbo-board-card, select, input, button, a')) return;
    event.preventDefault();
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const startX = event.clientX; const startY = event.clientY;
    const rect = document.createElement('div'); rect.className = 'upbo-board-marquee'; document.body.append(rect);
    const cards = [...board.querySelectorAll('.upbo-board-card')];
    const base = additive ? new Set(state.recordSelected) : new Set();
    let hit = new Set(); let moved = false;
    const onMove = (e) => {
      const x1 = Math.min(startX, e.clientX); const y1 = Math.min(startY, e.clientY);
      const x2 = Math.max(startX, e.clientX); const y2 = Math.max(startY, e.clientY);
      if (!moved && x2 - x1 < 4 && y2 - y1 < 4) return;
      moved = true;
      Object.assign(rect.style, { left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
      hit = new Set();
      cards.forEach((card) => {
        const r = card.getBoundingClientRect();
        const inside = r.right > x1 && r.left < x2 && r.bottom > y1 && r.top < y2;
        if (inside) hit.add(card.dataset.id);
        card.classList.toggle('is-selected', inside || base.has(card.dataset.id));
      });
    };
    const onUp = () => {
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); rect.remove();
      if (!moved) { if (!additive && state.recordSelected.size) { state.recordSelected.clear(); refreshUpboSection(page.streamer.id); } return; }
      state.recordSelected = new Set([...base, ...hit]);
      refreshUpboSection(page.streamer.id);
    };
    addEventListener('pointermove', onMove); addEventListener('pointerup', onUp);
  });
  const help = document.createElement('p'); help.className = 'upbo-help upbo-board-help';
  help.textContent = '끌어서 옮기기 · 빈 곳을 드래그해 여러 개 선택(Shift로 추가) · 선택한 카드는 함께 옮겨져요';
  const wrap = document.createElement('div'); wrap.className = 'upbo-board-wrap'; wrap.append(board, help);
  return wrap;
}

function filterUpboRecordsBySearch(state) {
  const query = String(state.recordSearch || '').trim().toLowerCase();
  if (!query) return state.records;
  return state.records.filter((record) => record.nickname.toLowerCase().includes(query) || String(record.fanId || '').includes(query));
}

function renderUpboRecordList(page, state, records, canManage) {
  const wrap = document.createElement('div'); wrap.className = 'upbo-record-list-wrap';
  if (!records.length) {
    const empty = document.createElement('p'); empty.className = 'upbo-inline-empty';
    if (!state.records.length) empty.textContent = canManage ? '아직 등록된 업보가 없어요. 룰렛 당첨 업보가 여기에 쌓여요.' : '아직 등록된 업보가 없어요.';
    else if (!canManage) empty.textContent = '찾는 업보가 없어요. 닉네임이나 아이디를 확인해 주세요.';
    else empty.textContent = state.recordFilter === 'done' ? '완료한 업보가 아직 없어요.' : '이 상태의 업보가 없어요.';
    wrap.append(empty); return wrap;
  }
  const selected = records.filter((record) => state.recordSelected.has(record.id)).map((record) => record.id);
  if (canManage && selected.length) {
    const bulk = document.createElement('div'); bulk.className = 'upbo-bulk-bar';
    const all = document.createElement('label'); all.className = 'upbo-check';
    const allBox = document.createElement('input'); allBox.type = 'checkbox';
    allBox.checked = selected.length === records.length; allBox.indeterminate = selected.length < records.length;
    allBox.setAttribute('aria-label', '보이는 업보 모두 선택');
    allBox.addEventListener('change', () => {
      records.forEach((record) => (allBox.checked ? state.recordSelected.add(record.id) : state.recordSelected.delete(record.id)));
      refreshUpboSection(page.streamer.id);
    });
    all.append(allBox, document.createTextNode(` ${selected.length}개 선택됨`));
    const done = upboButton('✅ 선택한 업보 완료', 'upbo-small-button button-primary', () => setUpboRecordStatus(page, selected, 'done'));
    const clear = upboButton('선택 해제', 'upbo-small-button', () => { state.recordSelected.clear(); refreshUpboSection(page.streamer.id); });
    done.disabled = state.saving;
    bulk.append(all, done, clear); wrap.append(bulk);
  }
  const list = document.createElement('div'); list.className = 'upbo-record-list';
  // 같은 후원(룰렛 회전 묶음 spinId)으로 생긴 업보는 카드 한 장으로 묶는다(2026-12-11). 업보 이름을 주인공으로, 후원자·시각은 카드 머리에 한 번만
  const groups = [];
  records.forEach((record) => {
    const last = groups[groups.length - 1];
    if (record.spinId && last && last.spinId === record.spinId) last.records.push(record);
    else groups.push({ spinId: record.spinId || '', records: [record] });
  });
  const renderRow = (record, grouped) => {
    const row = document.createElement('article'); row.className = `upbo-record-row is-${record.status}${grouped ? ' is-grouped' : ''}`;
    if (canManage) {
      const box = document.createElement('input'); box.type = 'checkbox'; box.className = 'upbo-record-check';
      box.checked = state.recordSelected.has(record.id); box.setAttribute('aria-label', `${upboDonorLabel(record)} ${record.itemName} 선택`);
      box.addEventListener('change', () => { box.checked ? state.recordSelected.add(record.id) : state.recordSelected.delete(record.id); refreshUpboSection(page.streamer.id); });
      row.append(box);
    }
    const copy = document.createElement('div'); copy.className = 'upbo-record-copy';
    const nameLine = document.createElement('span'); nameLine.className = 'upbo-name-line';
    const name = document.createElement('strong'); name.className = 'upbo-item-title';
    name.textContent = record.itemName;
    const qty = document.createElement('span'); qty.className = 'upbo-qty'; qty.textContent = `×${record.quantity.toLocaleString('ko-KR')}`;
    const chip = document.createElement('span'); chip.className = `upbo-status-chip is-${record.status}`; chip.textContent = UPBO_STATUS_LABEL[record.status] || UPBO_STATUS_LABEL.todo;
    nameLine.append(name, qty, chip);
    copy.append(nameLine);
    if (!grouped) {
      const detail = document.createElement('small'); detail.className = 'upbo-record-meta';
      detail.append(upboDonorNode(record), ` · ${record.source === 'roulette' ? '🎡 룰렛' : record.source === 'weflab' ? '📋 위플랩' : '✍ 직접 추가'} · ${formatUpboDateTime(record.approvedAt)}`);
      copy.append(detail);
    }
    if (record.status === 'done' && record.doneAt) {
      const doneAt = document.createElement('small'); doneAt.className = 'upbo-record-meta'; doneAt.textContent = `${formatUpboDateTime(record.doneAt)} 완료`;
      copy.append(doneAt);
    }
    if (canManage && record.expiresAt && record.expiresAt - Date.now() < 14 * 86400000) {
      const warn = document.createElement('small'); warn.className = 'upbo-expiry-warn';
      warn.textContent = `🗑 ${formatUpboDateTime(record.expiresAt)}에 자동 삭제돼요${record.status === 'done' ? '' : ' (연장 가능)'}`;
      copy.append(warn);
    }
    if (record.request) {
      const req = document.createElement('p'); req.className = 'upbo-record-request';
      const label = document.createElement('b'); label.textContent = '📝 요청 ';
      req.append(label, record.request); req.title = '스트리머가 적은 상세 요청이에요';
      copy.append(req);
    }
    row.append(copy);
    const actions = document.createElement('div'); actions.className = 'upbo-row-actions';
    const boardUrl = upboRecordBoardUrl(record, state);
    if (canManage) {
      if (record.status !== 'done') actions.append(upboButton('완료', 'upbo-small-button upbo-done-button', () => setUpboRecordStatus(page, [record.id], 'done')));
      else actions.append(upboButton('완료 취소', 'upbo-small-button', () => setUpboRecordStatus(page, [record.id], 'todo')));
      actions.append(renderUpboRowMenu(page, record, boardUrl));
    }
    if (actions.childElementCount) row.append(actions);
    return row;
  };
  groups.forEach((group) => {
    if (!group.spinId || group.records.length < 2) { group.records.forEach((record) => list.append(renderRow(record, false))); return; }
    const first = group.records[0];
    const card = document.createElement('section'); card.className = 'upbo-spin-card';
    const head = document.createElement('header'); head.className = 'upbo-spin-head';
    const spins = group.records.reduce((sum, record) => sum + record.quantity, 0);
    const title = document.createElement('strong'); title.append('🎡 ', upboDonorNode(first));
    const meta = document.createElement('small'); meta.textContent = `업보 ${spins.toLocaleString('ko-KR')}개 · ${formatUpboDateTime(first.approvedAt)}`;
    head.append(title, meta);
    const open = group.records.filter((record) => record.status !== 'done').map((record) => record.id);
    if (canManage && open.length > 1) head.append(upboButton(`모두 완료 (${open.length})`, 'upbo-small-button upbo-done-button', () => setUpboRecordStatus(page, open, 'done')));
    card.append(head);
    const body = document.createElement('div'); body.className = 'upbo-spin-body';
    group.records.forEach((record) => body.append(renderRow(record, true)));
    card.append(body); list.append(card);
  });
  wrap.append(list); return wrap;
}

// 줄마다 ⋯ 메뉴: 상태 바꾸기·수정·삭제·인증글 링크
function renderUpboRowMenu(page, record, boardUrl) {
  const menu = document.createElement('details'); menu.className = 'upbo-row-menu';
  const summary = document.createElement('summary'); summary.className = 'button upbo-small-button'; summary.textContent = '⋯';
  summary.setAttribute('aria-label', `${record.itemName} 더 보기`);
  const list = document.createElement('div'); list.className = 'upbo-row-menu-list';
  const close = (fn) => () => { menu.open = false; fn(); };
  if (record.status === 'todo') list.append(upboButton('🔄 진행 중으로', '', close(() => setUpboRecordStatus(page, [record.id], 'doing'))));
  if (record.status === 'doing') list.append(upboButton('⏳ 대기로', '', close(() => setUpboRecordStatus(page, [record.id], 'todo'))));
  if (boardUrl) { const link = upboBoardLink(boardUrl); link.className = 'button'; link.textContent = '📷 인증글 게시판 열기 ↗'; list.append(link); }
  list.append(upboButton(record.request ? '📝 요청 고치기·지우기' : '📝 요청 적기', '', close(() => openUpboRequestEditor(page, record))));
  if (record.status !== 'done') {
    const extend = upboButton('⏰ 1년 연장', '', close(() => extendUpboRecords(page, [record.id])));
    extend.title = record.expiresAt ? `지금은 ${formatUpboDateTime(record.expiresAt)}에 자동 삭제돼요. 누르면 오늘부터 1년 보관해요.` : '오늘부터 1년 보관해요.';
    list.append(extend);
  }
  list.append(
    upboButton('✏️ 수정', '', close(() => openUpboSubmissionEditor(page, record, true))),
    upboButton('🗑 삭제', 'upbo-danger-button', close(() => deleteUpboRecord(page, record))),
  );
  menu.append(summary, list);
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    document.querySelectorAll('.upbo-row-menu[open]').forEach((other) => { if (other !== menu) other.open = false; });
  });
  return menu;
}

// 상세 요청(2026-12-08, 12-11 개편): 스트리머·관리자만 적고 보는 업보별 메모(숲 재심사 — 후원자별 기록 비공개)
function openUpboRequestEditor(page, record) {
  const state = upboStateFor(page.streamer.id);
  if (state.saving || !uiCan(state.canManage)) return;
  const dialog = document.createElement('dialog'); dialog.className = 'account-dialog upbo-editor-dialog';
  const form = document.createElement('form'); form.className = 'account-dialog-card upbo-editor-form';
  const heading = document.createElement('div'); heading.className = 'profile-editor-heading';
  const title = document.createElement('h2'); title.textContent = '📝 상세 요청';
  const close = upboButton('×', 'profile-settings-close', () => dialog.close()); close.setAttribute('aria-label', '상세 요청 닫기');
  heading.append(title, close);
  const target = document.createElement('p'); target.className = 'upbo-editor-note';
  target.textContent = `${upboDonorLabel(record)} · ${record.itemName} × ${record.quantity.toLocaleString('ko-KR')}`;
  const text = upboEditorField('원하는 방식', 'textarea', { maxlength: 300, rows: 4, placeholder: '예: 장발 A / 단발 B + 헤드셋 (안 되면 온마카세)' });
  text.field.value = record.request || '';
  const note = document.createElement('p'); note.className = 'upbo-editor-note';
  note.textContent = '스트리머·관리자만 보는 메모예요. 방송에서 들은 요청을 적어 두세요. 비우고 저장하면 지워져요.';
  const footer = document.createElement('div'); footer.className = 'profile-editor-footer upbo-editor-footer';
  const counter = document.createElement('small'); const count = () => { counter.textContent = `${text.field.value.length}/300`; }; count(); text.field.addEventListener('input', count);
  const buttons = document.createElement('div'); buttons.className = 'profile-editor-footer-actions';
  const cancel = upboButton('취소', '', () => dialog.close());
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = '저장';
  buttons.append(cancel, save); footer.append(counter, buttons);
  form.append(heading, target, text.label, note, footer);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true; save.textContent = '저장 중…'; state.saving = true;
    try {
      const result = (await callUpbo({ action: 'setRecordRequest', streamerId: page.streamer.id, recordId: record.id, text: text.field.value.trim() })).data;
      const index = state.records.findIndex((candidate) => candidate.id === record.id);
      if (index >= 0 && result && result.record) state.records[index] = { ...state.records[index], ...result.record };
      dialog.close();
      showToast(text.field.value.trim() ? '상세 요청을 저장했어요.' : '상세 요청을 지웠어요.');
    } catch (error) {
      showToast(error.message || '상세 요청을 저장하지 못했어요.');
    } finally {
      state.saving = false; save.disabled = false; save.textContent = '저장';
      refreshUpboSection(page.streamer.id);
    }
  });
  dialog.append(form); dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog); showFanPageModal(dialog);
}

function openUpboAddRecord(page) {
  const state = upboStateFor(page.streamer.id);
  if (!uiCan(state.canManage) || state.saving) return;
  const dialog = document.createElement('dialog'); dialog.className = 'account-dialog upbo-editor-dialog';
  const form = document.createElement('form'); form.className = 'account-dialog-card upbo-editor-form';
  const heading = document.createElement('div'); heading.className = 'profile-editor-heading';
  const title = document.createElement('h2'); title.textContent = '업보 직접 추가';
  const close = upboButton('×', 'profile-settings-close', () => dialog.close()); close.setAttribute('aria-label', '업보 추가 닫기');
  heading.append(title, close);
  const nickname = upboEditorField('후원자 닉네임', 'input', { type: 'text', maxlength: 40, required: true, autocomplete: 'off', placeholder: '예: 별빛팬' });
  const fanId = upboEditorField('숲 아이디 (선택)', 'input', { type: 'text', maxlength: 24, autocomplete: 'off', placeholder: '닉네임(아이디)로 표시돼요' });
  const listId = `upbo-item-names-${Date.now().toString(36)}`;
  const item = upboEditorField('업보 이름', 'input', { type: 'text', maxlength: 60, required: true, autocomplete: 'off', list: listId, placeholder: '목록에서 고르거나 새로 입력' });
  const datalist = document.createElement('datalist'); datalist.id = listId;
  state.items.forEach((candidate) => datalist.append(new Option(candidate.name)));
  item.label.append(datalist);
  const quantity = upboEditorField('수량', 'input', { type: 'number', min: 1, max: 1000000, step: 1, required: true, value: 1 });
  quantity.field.inputMode = 'numeric';
  const note = document.createElement('p'); note.className = 'upbo-editor-note'; note.textContent = '추가한 업보는 관리 화면에만 "✍ 직접 추가"로 보여요. 방문자에겐 항목별 대기 개수만 보여요.';
  const footer = document.createElement('div'); footer.className = 'profile-editor-footer upbo-editor-footer';
  const hint = document.createElement('small'); hint.textContent = '새 이름을 쓰면 업보 항목도 함께 만들어져요.';
  const buttons = document.createElement('div'); buttons.className = 'profile-editor-footer-actions';
  const cancel = upboButton('취소', '', () => dialog.close());
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = '추가';
  buttons.append(cancel, save); footer.append(hint, buttons);
  form.append(heading, nickname.label, fanId.label, item.label, quantity.label, note, footer);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || save.disabled) return;
    save.disabled = true; save.textContent = '추가 중…'; state.saving = true;
    try {
      await callUpbo({
        action: 'addRecord', streamerId: page.streamer.id,
        nickname: nickname.field.value.trim(), fanId: fanId.field.value.trim(),
        itemName: item.field.value.trim(), quantity: Number(quantity.field.value),
      });
      dialog.close();
      state.recordFilter = 'open';
      await loadUpboBoard(page.streamer.id);
      showToast('업보를 추가했어요.');
    } catch (error) {
      showToast(error.message || '업보를 추가하지 못했어요.');
    } finally {
      state.saving = false; save.disabled = false; save.textContent = '추가';
      refreshUpboSection(page.streamer.id);
    }
  });
  dialog.append(form); dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog); showFanPageModal(dialog);
}

//  2026-12-18 위플랩 붙여넣기: 위플랩 후원 목록에서 줄을 드래그해 복사→붙여넣으면 룰렛 당첨 결과를 업보로 한꺼번에 등록.
//  표(HTML)로 오면 줄 단위로, 글자만 오면 날짜·시각을 기준으로 끊어 읽는다. 룰렛 결과가 없는 줄·'꽝'은 건너뛴다.
export function parseWeflabUpboText(text) {
  const chunks = String(text || '').replace(/\r/g, '').split(/(?=\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}:\d{2})/);
  const rows = []; let skipped = 0;
  for (const chunk of chunks) {
    const when = chunk.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2}):(\d{2})/);
    if (!when) continue;
    const rest = chunk.slice(when[0].length);
    const who = rest.match(/^\s*([^\n\t]+?)\s*\(([A-Za-z0-9_]{3,24})\)/) || rest.match(/^\s*([^\n\t(]+?)\s*(?:\n|\t)/);
    const prize = [...rest.matchAll(/(?:\(\s*\d+(?:\.\d+)?\s*%\s*\)\s*)?([^\n\t]*?)\s*당첨/g)].pop();
    const itemName = prize ? prize[1].replace(/^\(\s*\d+(?:\.\d+)?\s*%\s*\)\s*/, '').replace(/\s+/g, ' ').trim() : '';
    if (!who || !itemName || /꽝|다음\s*기회/.test(itemName)) { skipped += 1; continue; }
    const at = Date.parse(`${when[1]}T${when[2].padStart(2, '0')}:${when[3]}:${when[4]}+09:00`);
    rows.push({ nickname: who[1].trim().slice(0, 40), fanId: (who[2] || '').toLowerCase(), itemName: itemName.slice(0, 60), at: Number.isFinite(at) ? at : 0 });
  }
  return { rows, skipped };
}
function weflabHtmlToText(html) {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const trs = [...doc.querySelectorAll('tr')];
    if (!trs.length) return '';
    //  칸 안의 줄바꿈(<br>·<div>)이 textContent에선 붙어 버리므로(예: 날짜+시각) 요소마다 뒤에 띄어쓰기를 넣는다
    doc.body.querySelectorAll('*').forEach((node) => { if (node.parentNode) node.after(' '); });
    return trs.map((tr) => [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()).join('\t')).join('\n');
  } catch (_) { return ''; }
}
function openUpboWeflabPaste(page) {
  const state = upboStateFor(page.streamer.id);
  if (!uiCan(state.canManage) || state.saving) return;
  const dialog = document.createElement('dialog'); dialog.className = 'account-dialog upbo-editor-dialog upbo-weflab-dialog';
  const form = document.createElement('form'); form.className = 'account-dialog-card upbo-editor-form';
  const heading = document.createElement('div'); heading.className = 'profile-editor-heading';
  const title = document.createElement('h2'); title.textContent = '위플랩에서 붙여넣기';
  const close = upboButton('×', 'profile-settings-close', () => dialog.close()); close.setAttribute('aria-label', '붙여넣기 닫기');
  heading.append(title, close);
  const guide = document.createElement('p'); guide.className = 'upbo-editor-note';
  guide.textContent = '위플랩 후원 목록에서 줄을 드래그해 복사(Ctrl+C / ⌘+C)한 뒤 아래 칸에 붙여넣으세요. 룰렛 당첨 결과만 업보로 등록하고, 이미 등록된 같은 줄은 건너뛰어요.';
  const box = document.createElement('textarea'); box.className = 'upbo-weflab-box'; box.rows = 5;
  box.placeholder = '여기에 붙여넣기 (또는 끌어다 놓기)'; box.setAttribute('aria-label', '위플랩 후원 목록 붙여넣기');
  const summary = document.createElement('p'); summary.className = 'upbo-weflab-summary'; summary.setAttribute('role', 'status');
  const list = document.createElement('div'); list.className = 'upbo-weflab-list';
  let parsed = { rows: [], skipped: 0 }; const picked = new Set();
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary';
  const render = () => {
    list.replaceChildren();
    parsed.rows.forEach((row, i) => {
      const line = document.createElement('label'); line.className = 'upbo-weflab-row';
      const check = document.createElement('input'); check.type = 'checkbox'; check.checked = picked.has(i);
      check.addEventListener('change', () => { if (check.checked) picked.add(i); else picked.delete(i); update(); });
      const when = document.createElement('small'); when.textContent = row.at ? formatUpboDateTime(row.at) : '';
      const who = document.createElement('span'); who.textContent = row.fanId ? `${row.nickname}(${row.fanId})` : row.nickname;
      const item = document.createElement('b'); item.textContent = row.itemName;
      line.append(check, when, who, item); list.append(line);
    });
    update();
  };
  const update = () => {
    summary.textContent = parsed.rows.length || parsed.skipped
      ? `업보 ${parsed.rows.length}개를 찾았어요${parsed.skipped ? ` · 룰렛 결과가 없거나 꽝인 ${parsed.skipped}줄은 건너뜀` : ''}`
      : '';
    save.textContent = picked.size ? `${picked.size}개 업보 등록` : '등록';
    save.disabled = !picked.size || state.saving;
  };
  const take = (html, text) => {
    const source = (html && weflabHtmlToText(html)) || text || '';
    parsed = parseWeflabUpboText(source);
    picked.clear(); parsed.rows.forEach((_, i) => picked.add(i));
    if (!parsed.rows.length) summary.textContent = '룰렛 당첨 줄을 찾지 못했어요. 위플랩 후원 목록의 줄을 드래그해 복사했는지 확인해 주세요.';
    render();
    if (!parsed.rows.length) summary.textContent = '룰렛 당첨 줄을 찾지 못했어요. 위플랩 후원 목록의 줄을 드래그해 복사했는지 확인해 주세요.';
  };
  box.addEventListener('paste', (event) => {
    const dt = event.clipboardData; if (!dt) return;
    event.preventDefault();
    const text = dt.getData('text/plain'); box.value = text;
    take(dt.getData('text/html'), text);
  });
  box.addEventListener('drop', (event) => {
    const dt = event.dataTransfer; if (!dt) return;
    event.preventDefault();
    const text = dt.getData('text/plain'); box.value = text;
    take(dt.getData('text/html'), text);
  });
  box.addEventListener('input', () => take('', box.value));
  const footer = document.createElement('div'); footer.className = 'profile-editor-footer upbo-editor-footer';
  const hint = document.createElement('small'); hint.textContent = `한 번에 ${300}줄까지 · 새 항목 이름은 업보 항목으로 함께 만들어져요.`;
  const buttons = document.createElement('div'); buttons.className = 'profile-editor-footer-actions';
  buttons.append(upboButton('취소', '', () => dialog.close()), save); footer.append(hint, buttons);
  const example = document.createElement('details'); example.className = 'upbo-weflab-example';
  const exampleSummary = document.createElement('summary'); exampleSummary.textContent = '복사 예시 보기';
  const exampleImg = document.createElement('img'); exampleImg.src = 'assets/upbo/weflab-copy-example.png'; exampleImg.loading = 'lazy'; exampleImg.decoding = 'async';
  exampleImg.alt = '위플랩 후원 목록에서 종류부터 룰렛 칸까지 여러 줄을 드래그해 선택한 예시 화면';
  const exampleNote = document.createElement('small'); exampleNote.textContent = '종류부터 룰렛 칸까지 줄을 드래그해 파랗게 선택한 뒤 복사하세요. (예시의 닉네임·아이디는 가렸어요)';
  example.append(exampleSummary, exampleImg, exampleNote);
  form.append(heading, guide, example, box, summary, list, footer);
  update();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    const rows = parsed.rows.filter((_, i) => picked.has(i));
    save.disabled = true; save.textContent = '등록 중…'; state.saving = true;
    try {
      const result = (await callUpbo({ action: 'importRecords', streamerId: page.streamer.id, rows })).data || {};
      dialog.close();
      state.recordFilter = 'open';
      await loadUpboBoard(page.streamer.id);
      showToast(`업보 ${Number(result.added) || 0}개를 등록했어요.${result.duplicates ? ` 이미 있던 ${result.duplicates}개는 건너뛰었어요.` : ''}`);
    } catch (error) {
      showToast(error.message || '업보를 등록하지 못했어요.');
      save.disabled = false; update();
    } finally {
      state.saving = false;
      refreshUpboSection(page.streamer.id);
    }
  });
  dialog.append(form); dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog); showFanPageModal(dialog);
  box.focus();
}

// 팬별·항목별: 관리자는 서버 요약(최근 2,000건), 방문자는 불러온 기록으로 묶는다
// 팬별 보기(2026-12-11 개편): 자체 필터(할 일·완료·전체), 팬마다 상태별 '개수'(수량) 칩, 펼치면 업보 줄을 상태 칩과 함께
const UPBO_FAN_FILTERS = [
  { id: 'open', label: '할 일 있는 팬' },
  { id: 'done', label: '완료만 있는 팬' },
  { id: 'all', label: '전체' },
];
function upboQtyChips(source) {
  const chips = document.createElement('span'); chips.className = 'upbo-qty-chips';
  [['todo', '⏳ 대기'], ['doing', '🔄 진행'], ['done', '✅ 완료']].forEach(([status, label]) => {
    const qty = Number(source[`${status}Qty`] ?? source[status]) || 0;
    if (!qty) return;
    const chip = document.createElement('span'); chip.className = `upbo-status-chip is-${status}`; chip.textContent = `${label} ${qty.toLocaleString('ko-KR')}`;
    chips.append(chip);
  });
  return chips;
}
function renderUpboRecordGroups(page, state, records, view) {
  const wrap = document.createElement('div'); wrap.className = 'upbo-group-list';
  const summary = uiCan(state.canManage) && state.summary && !state.summaryLoading ? state.summary : null;
  if (uiCan(state.canManage) && state.summaryLoading) {
    const loading = document.createElement('p'); loading.className = 'upbo-status is-loading'; loading.textContent = '팬별 업보를 불러오고 있어요.';
    wrap.append(loading); return wrap;
  }
  let groups;
  if (summary) {
    groups = summary.fans.map((fan) => ({ title: upboDonorLabel(fan), entry: fan, ...fan, rows: fan.items }));
  } else {
    const map = new Map();
    records.forEach((record) => {
      const key = record.fanId || `nick:${record.nickname}`;
      const group = map.get(key) || { title: upboDonorLabel(record), entry: { nickname: record.nickname, fanId: record.fanId }, todo: 0, doing: 0, done: 0, todoQty: 0, doingQty: 0, doneQty: 0, rowsMap: new Map() };
      group[record.status] += 1; group[`${record.status}Qty`] += record.quantity;
      const row = group.rowsMap.get(record.itemName) || { name: record.itemName, todo: 0, doing: 0, done: 0, todoQty: 0, doingQty: 0, doneQty: 0 };
      row[record.status] += 1; row[`${record.status}Qty`] += record.quantity; group.rowsMap.set(record.itemName, row);
      map.set(key, group);
    });
    groups = [...map.values()].map((group) => ({ ...group, rows: [...group.rowsMap.values()] }));
  }
  const openQty = (g) => (Number(g.todoQty) || 0) + (Number(g.doingQty) || 0);
  groups.sort((a, b) => openQty(b) - openQty(a));
  if (!UPBO_FAN_FILTERS.some((filter) => filter.id === state.fanFilter)) state.fanFilter = 'open';
  const counts = { open: groups.filter((g) => openQty(g) > 0).length, done: groups.filter((g) => !openQty(g) && g.done > 0).length, all: groups.length };
  const bar = document.createElement('div'); bar.className = 'upbo-fan-filter'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '팬 거르기');
  UPBO_FAN_FILTERS.forEach((filter) => {
    const button = upboButton(`${filter.label} ${counts[filter.id]}`, `upbo-small-button${state.fanFilter === filter.id ? ' is-active' : ''}`, () => { state.fanFilter = filter.id; refreshUpboSection(page.streamer.id); });
    button.setAttribute('aria-pressed', String(state.fanFilter === filter.id));
    bar.append(button);
  });
  wrap.append(bar);
  if (state.fanFilter === 'open') groups = groups.filter((g) => openQty(g) > 0);
  if (state.fanFilter === 'done') groups = groups.filter((g) => !openQty(g) && g.done > 0);
  if (!groups.length) {
    const empty = document.createElement('p'); empty.className = 'upbo-inline-empty'; empty.textContent = state.fanFilter === 'open' ? '할 일이 남은 팬이 없어요.' : '표시할 팬이 없어요.';
    wrap.append(empty); return wrap;
  }
  if (summary && summary.truncated) {
    const note = document.createElement('p'); note.className = 'upbo-import-note'; note.textContent = '최근 2,000건 기준 요약이에요.';
    wrap.append(note);
  }
  groups.forEach((group) => {
    const card = document.createElement('details'); card.className = 'upbo-group-card upbo-fan-card';
    const head = document.createElement('summary');
    const name = document.createElement('strong'); name.append(upboDonorNode(group.entry || group));
    head.append(name, upboQtyChips(group)); card.append(head);
    if (group.rows.length) {
      const list = document.createElement('div'); list.className = 'upbo-fan-items';
      [...group.rows].sort((a, b) => openQty(b) - openQty(a) || a.name.localeCompare(b.name, 'ko')).forEach((row) => {
        const line = document.createElement('div'); line.className = `upbo-fan-item${openQty(row) ? '' : ' is-done'}`;
        const label = document.createElement('span'); label.className = 'upbo-item-title'; label.textContent = row.name;
        line.append(label, upboQtyChips(row)); list.append(line);
      });
      card.append(list);
    }
    wrap.append(card);
  });
  return wrap;
}

// 업보별 보기(2026-12-11): 같은 업보를 누구에게 몇 개 해 줘야 하는지 — 반복 작업(예: 손편지 여러 장)을 한 번에 처리
function renderUpboItemGroups(page, state) {
  const wrap = document.createElement('div'); wrap.className = 'upbo-group-list';
  if (state.summaryLoading || !state.summary) {
    const loading = document.createElement('p'); loading.className = 'upbo-status is-loading'; loading.textContent = '업보별 목록을 불러오고 있어요.';
    if (!state.summaryLoading && !state.summary) loadUpboSummary(page.streamer.id);
    wrap.append(loading); return wrap;
  }
  const openQty = (g) => (Number(g.todoQty) || 0) + (Number(g.doingQty) || 0);
  const items = (state.summary.items || []).filter((item) => openQty(item) > 0);
  const help = document.createElement('p'); help.className = 'upbo-help';
  help.textContent = '남은 업보를 종류별로 모았어요. 펼치면 누구에게 몇 개 해 줘야 하는지 먼저 당첨된 순서로 보여요.';
  wrap.append(help);
  if (!items.length) {
    const empty = document.createElement('p'); empty.className = 'upbo-inline-empty'; empty.textContent = '남은 업보가 없어요.';
    wrap.append(empty); return wrap;
  }
  items.forEach((item) => {
    const card = document.createElement('details'); card.className = 'upbo-group-card upbo-fan-card';
    if (state.openItemCards && state.openItemCards.has(item.name)) card.open = true;
    card.addEventListener('toggle', () => { state.openItemCards = state.openItemCards || new Set(); card.open ? state.openItemCards.add(item.name) : state.openItemCards.delete(item.name); });
    const head = document.createElement('summary');
    const name = document.createElement('strong'); name.textContent = item.name;
    const people = document.createElement('small'); people.className = 'upbo-record-meta'; people.textContent = ` ${(item.fans || []).length}명`;
    name.append(people);
    head.append(name, upboQtyChips({ todoQty: item.todoQty, doingQty: item.doingQty })); card.append(head);
    const list = document.createElement('div'); list.className = 'upbo-fan-items';
    const allIds = [];
    (item.fans || []).forEach((fan) => {
      allIds.push(...(fan.recordIds || []));
      const line = document.createElement('div'); line.className = 'upbo-fan-item';
      const label = document.createElement('span'); label.className = 'upbo-item-title'; label.append(upboDonorNode(fan));
      const right = document.createElement('span'); right.className = 'upbo-qty-chips';
      right.append(upboQtyChips(fan));
      const done = upboButton('완료', 'upbo-small-button upbo-done-button', () => setUpboRecordStatus(page, fan.recordIds || [], 'done'));
      done.disabled = state.saving || !(fan.recordIds || []).length; done.title = `${upboDonorLabel(fan)}님의 ${item.name}을(를) 모두 완료해요`;
      right.append(done);
      line.append(label, right); list.append(line);
    });
    if (allIds.length > 1) {
      const all = upboButton(`이 업보 모두 완료 (${(item.fans || []).length}명)`, 'upbo-small-button upbo-done-button upbo-item-all', () => setUpboRecordStatus(page, allIds.slice(0, 100), 'done'));
      all.disabled = state.saving; list.append(all);
    }
    card.append(list); wrap.append(card);
  });
  return wrap;
}

async function loadUpboSummary(streamerId) {
  const state = upboStateFor(streamerId);
  if (state.summaryLoading) return;
  state.summaryLoading = true; refreshUpboSection(streamerId);
  try {
    state.summary = (await callUpbo({ action: 'loadFanSummary', streamerId })).data;
  } catch (error) {
    state.summary = null; showToast(error.message || '요약을 불러오지 못했어요.');
  } finally {
    state.summaryLoading = false; refreshUpboSection(streamerId);
  }
}

async function setUpboRecordStatus(page, recordIds, status, isUndo = false) {
  const state = upboStateFor(page.streamer.id);
  if (!uiCan(state.canManage) || state.saving || !recordIds.length) return;
  const previous = new Map(state.records.filter((record) => recordIds.includes(record.id)).map((record) => [record.id, record.status]));
  state.saving = true; refreshUpboSection(page.streamer.id);
  try {
    const result = (await callUpbo({ action: 'setRecordStatus', streamerId: page.streamer.id, recordIds, status })).data;
    const changed = new Set(result.recordIds || []);
    state.records.forEach((record) => {
      if (!changed.has(record.id)) return;
      record.status = status; record.doneAt = status === 'done' ? Number(result.doneAt) || Date.now() : 0;
      if (status === 'done') record.expiresAt = Number(result.doneExpiresAt) || 0;
      else record.expiresAt = Math.max(Number(record.approvedAt) || 0, Number(record.extendedAt) || 0) + 365 * 86400000;
    });
    state.recordSelected && state.recordSelected.clear();
    state.summary = null;
    if (!isUndo) {
      state.statusUndo = { ids: [...changed], status, previous, until: Date.now() + 10000 };
      setTimeout(() => { if (state.statusUndo && state.statusUndo.until <= Date.now()) { state.statusUndo = null; refreshUpboSection(page.streamer.id); } }, 10100);
    } else state.statusUndo = null;
  } catch (error) {
    showToast(error.message || '상태를 바꾸지 못했어요.');
  } finally {
    state.saving = false;
    if (state.recordView !== 'list' && uiCan(state.canManage)) loadUpboSummary(page.streamer.id);
    refreshUpboSection(page.streamer.id);
  }
}

// 자동 삭제 연장(2026-12-11): 대기·진행 중 업보를 오늘부터 1년 보관
async function extendUpboRecords(page, recordIds) {
  const state = upboStateFor(page.streamer.id);
  if (!uiCan(state.canManage) || state.saving || !recordIds.length) return;
  state.saving = true; refreshUpboSection(page.streamer.id);
  try {
    const result = (await callUpbo({ action: 'extendRecords', streamerId: page.streamer.id, recordIds })).data;
    const changed = new Set(result.recordIds || []);
    state.records.forEach((record) => { if (changed.has(record.id)) { record.extendedAt = Number(result.extendedAt) || Date.now(); record.expiresAt = Number(result.expiresAt) || 0; } });
    showToast(`${changed.size}개 업보를 ${formatUpboDateTime(result.expiresAt)}까지 보관해요.`);
  } catch (error) {
    showToast(error.message || '연장하지 못했어요.');
  } finally {
    state.saving = false; refreshUpboSection(page.streamer.id);
  }
}

async function undoUpboStatus(page) {
  const state = upboStateFor(page.streamer.id);
  const undo = state.statusUndo; if (!undo) return;
  state.statusUndo = null;
  const byStatus = new Map();
  undo.previous.forEach((status, id) => { if (!byStatus.has(status)) byStatus.set(status, []); byStatus.get(status).push(id); });
  for (const [status, ids] of byStatus) await setUpboRecordStatus(page, ids, status, true);
}

// 후원 룰렛 설정(2026-12-07): 룰렛 칸이 곧 업보 항목이다. 2026-12-14 숲 승인 — 방송을 연결하면 실제 후원이 반영된다.
function renderUpboRouletteSettings(page, state) {
  const panel = document.createElement('section'); panel.className = 'upbo-subsection upbo-roulette-panel';
  panel.id = 'upbo-panel-roulette'; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', 'upbo-tab-roulette');
  //  2026-12-14 정리: 설정을 ① 숲 연결 → ② 방송 화면 → ③ 룰렛 칸 → ④ 후원 개수 순서의 단계 카드로 보여 준다.
  //  사용법(2026-12-14 정식 공개): 핵심만 다섯 줄. 아직 연결 전이면 펼쳐서 보여 준다.
  const guide = document.createElement('details'); guide.className = 'upbo-guide';
  const soopNow = state.soop && state.soop.data;
  guide.open = !(soopNow && (soopNow.connected || soopNow.hasOverlay));
  const guideSum = document.createElement('summary'); guideSum.textContent = '📖 사용법 · 별풍선 후원이 오면 룰렛이 돌고, 당첨 업보가 자동으로 쌓여요';
  const guideList = document.createElement('ol');
  [
    ['칸·확률 정하기', ' — 위플랩 공개 룰렛을 가져오거나 직접 적고 저장해요(③·④).'],
    ['방송 켜고 숲 연결', ' — ①에서 팝업 동의. 24시간마다 끝나니 방송 때마다 다시 연동해요.'],
    ['OBS에 넣기', ' — ②에서 주소를 받으면 바로 복사돼요. 브라우저 소스 URL에 붙여 넣고 크기는 그대로 두세요. 후원이 없을 땐 투명해요.'],
    ['내 소리 듣기', " — 룰렛 소리는 방송 화면에서 나요. 내가 안 들리면 OBS에서 브라우저 소스 → 오디오 고급 속성 → 모니터링을 '모니터링과 출력'으로 바꿔요."],
    ['다른 룰렛은 끄기', ' — 위플랩 룰렛과 같이 켜면 결과가 달라져요. 위플랩 알림·TTS는 그대로 써도 돼요.'],
    ['업보 정리', " — 당첨 업보는 업보 현황 '대기'에 자동으로 쌓여요. 해낸 업보는 완료를 눌러요."],
  ].forEach(([b, t]) => { const li = document.createElement('li'); li.append(Object.assign(document.createElement('b'), { textContent: b }), t); guideList.append(li); });
  guide.append(guideSum, guideList);
  panel.append(guide);
  if (page.isStreamerOwner === true || app.isAdminUser === true) panel.append(renderUpboSoopCard(page, state));
  if (!state.rouletteLoaded) {
    if (!state.rouletteLoading) loadUpboRouletteConfig(page);
    const loading = document.createElement('p'); loading.className = 'upbo-status is-loading'; loading.textContent = '룰렛 설정을 불러오고 있어요.';
    panel.append(loading); return panel;
  }
  const draft = state.rouletteDraft;
  const rerender = () => refreshUpboSection(page.streamer.id);
  const top = document.createElement('div'); top.className = 'upbo-manager-actions';
  const hasLink = !!String(page.profile && page.profile.rouletteUrl || '').trim();
  //  링크가 없어도 버튼은 항상 누를 수 있다: 누르면 아래에 링크 등록 칸을 열고, 저장하면 바로 이어서 가져온다.
  const locked = hasLink && draft.autoSync === true;   // 위플랩 자동 맞춤: 칸·확률·단가는 위플랩이 기준
  const importButton = upboButton(state.importing ? '⏳ 위플랩에서 가져오는 중…' : (locked ? '↻ 위플랩 다시 확인' : '⬇ 위플랩에서 확률 가져오기'), 'upbo-small-button', () => {
    if (hasLink && locked) { state.rouletteLoaded = false; loadUpboRouletteConfig(page); return; }
    if (hasLink) { importUpboRouletteConfig(page); return; }
    if (!page.isOwner) { showToast('페이지 주인이 위플랩 공개 룰렛 링크를 먼저 등록해야 해요.'); return; }
    state.rouletteLinkOpen = true; rerender();
    setTimeout(() => document.querySelector('#upboSection .upbo-roulette-link input')?.focus(), 50);
  });
  importButton.disabled = state.saving;
  importButton.title = locked ? '위플랩 공개 룰렛을 지금 다시 읽어 바뀐 내용을 반영해요.' : '프로필의 위플랩 공개 링크에서 확률을 한 번 복사해요.';
  const preview = document.createElement('a'); preview.className = 'button upbo-small-button';
  preview.href = 'roulette-overlay.html?preview=1'; preview.target = '_blank'; preview.rel = 'noopener';
  preview.textContent = '▶ 방송 화면 미리보기';
  //  미리보기는 새 탭이라, 지금 화면의 룰렛 설정(위플랩 자동 맞춤 결과 포함)을 같은 출처 저장소로 넘긴다(공개 확률 정보만, 개인정보 없음)
  preview.addEventListener('click', () => {
    try {
      localStorage.setItem('upboRoulettePreview', JSON.stringify({
        at: Date.now(),
        groups: draft.groups.map((g) => ({ id: g.id, name: g.name, entries: g.entries.map((e) => ({ name: e.miss ? (e.name || '꽝') : e.name, percent: Number(e.percent) || 0, rare: typeof e.rare === 'boolean' ? e.rare : (Number(e.percent) > 0 && Number(e.percent) <= 5), miss: !!e.miss })) })),
        tiers: draft.tiers.map((t) => ({ count: t.count, spins: t.spins, groupId: t.groupId })),
      }));
    } catch (_) { /* 저장소를 못 쓰면 기본 예시로 열림 */ }
  });
  top.append(importButton, preview);
  const ruleStep = upboStep(3, '룰렛 칸 · 확률', locked ? '위플랩 룰렛과 자동으로 맞춰져요.' : '당첨되면 이 이름으로 업보가 등록돼요.');
  ruleStep.head.append(top); panel.append(ruleStep.box);
  if (!hasLink && state.rouletteLinkOpen && page.isOwner) {
    const box = document.createElement('div'); box.className = 'upbo-roulette-link';
    const hint = document.createElement('p'); hint.className = 'upbo-import-note';
    hint.textContent = '위플랩 공개 룰렛 링크를 등록하면 확률을 바로 가져와요. 링크 없이 아래에 직접 입력해도 돼요.';
    const editor = createProfileLinkEditor(page, 'rouletteUrl', {
      label: '위플랩 공개 룰렛 링크', placeholder: 'https://weflab.com/user/아이디',
      note: '위플랩 룰렛 공개 페이지 주소(weflab.com/user/…)를 붙여 넣어 주세요.', value: '', hasLink: false,
      onSaved: () => { state.rouletteLinkOpen = false; importUpboRouletteConfig(app.currentPage || page); },
    });
    box.append(hint, editor.element); panel.append(box);
  }
  if (hasLink) {
    const auto = document.createElement('label'); auto.className = 'upbo-check upbo-auto-sync';
    const autoBox = document.createElement('input'); autoBox.type = 'checkbox'; autoBox.checked = draft.autoSync === true;
    autoBox.addEventListener('change', () => { draft.autoSync = autoBox.checked; rerender(); });
    auto.append(autoBox, document.createTextNode(' 위플랩 자동 맞춤 — 위플랩에서 고치면 칸·확률·연차가 자동으로 바뀌어요'));
    panel.append(auto);
    const autoNote = document.createElement('p'); autoNote.className = 'upbo-import-note';
    autoNote.textContent = locked
      ? `칸·확률·단가는 위플랩에서 고쳐 주세요. 여기서는 희귀 표시·인증글 링크·'많이 후원해도 돌리기'만 바꿀 수 있어요.${draft.sourceUpdatedAt ? ` (위플랩 수정 ${draft.sourceUpdatedAt})` : ''}`
      : '자동 맞춤을 끄면 지금 설정을 직접 고칠 수 있어요. 위플랩이 바뀌어도 여기는 그대로예요.';
    panel.append(autoNote);
  }
  if (state.rouletteSyncNote) {
    const note = document.createElement('p'); note.className = 'upbo-import-note'; note.textContent = state.rouletteSyncNote; panel.append(note);
  }
  if (state.rouletteImportNote && !locked) {
    const note = document.createElement('p'); note.className = 'upbo-import-note'; note.textContent = state.rouletteImportNote; panel.append(note);
  }
  const multi = draft.groups.length > 1;
  draft.groups.forEach((group, groupIndex) => {
    const card = document.createElement('div'); card.className = 'upbo-roulette-group';
    const head = document.createElement('div'); head.className = 'upbo-roulette-group-head';
    const heading = document.createElement('strong');
    heading.textContent = multi ? `🎡 ${group.name}` : '🎡 룰렛 칸';
    const total = group.entries.reduce((sum, entry) => sum + Math.round((Number(entry.percent) || 0) * 100), 0) / 100;
    const sum = document.createElement('span'); sum.className = `upbo-roulette-sum${total === 100 ? '' : ' is-error'}`;
    sum.textContent = total === 100 ? '합계 100% ✓' : `합계 ${total}% — 100%로 맞춰 주세요`;
    head.append(heading, sum);
    if (total !== 100 && total > 0 && !locked) {
      head.append(upboButton('100%로 맞추기', 'upbo-small-button', () => {
        group.entries.forEach((entry) => { entry.percent = Math.round((Number(entry.percent) || 0) / total * 10000) / 100; });
        const diff = Math.round((100 - group.entries.reduce((a, e) => a + e.percent, 0)) * 100) / 100;
        const biggest = group.entries.reduce((a, e) => (e.percent > a.percent ? e : a), group.entries[0]);
        if (biggest) biggest.percent = Math.round((biggest.percent + diff) * 100) / 100;
        rerender();
      }));
    }
    if (multi && !locked) head.append(upboButton('🗑 이 룰렛 삭제', 'upbo-small-button upbo-danger-button', () => {
      draft.groups.splice(groupIndex, 1); draft.tiers = draft.tiers.filter((tier) => tier.groupId !== group.id); rerender();
    }));
    card.append(head);
    const cols = document.createElement('div'); cols.className = 'upbo-col-head';
    cols.innerHTML = '<span style="flex:1">업보 이름</span><span style="width:96px">확률</span><span style="width:150px">당첨 연출 · 인증글 링크</span>';
    card.append(cols);
    group.entries.forEach((entry, entryIndex) => {
      const row = document.createElement('div'); row.className = 'upbo-roulette-entry';
      const name = document.createElement('input'); name.type = 'text'; name.maxLength = 60; name.style.flex = '1';
      name.setAttribute('aria-label', '업보 이름');
      if (entry.miss) { name.value = '꽝 (업보 없음)'; name.disabled = true; } else {
        name.value = entry.name || ''; name.placeholder = '예: 애교 한 번'; name.disabled = locked;
        name.addEventListener('input', () => { entry.name = name.value; });
      }
      const percent = document.createElement('input'); percent.type = 'number'; percent.min = 0; percent.max = 100; percent.step = 0.01; percent.disabled = locked;
      percent.value = entry.percent ?? ''; percent.placeholder = '확률'; percent.setAttribute('aria-label', '확률(%)');
      percent.addEventListener('change', () => { entry.percent = percent.value === '' ? null : Number(percent.value); rerender(); });
      const unit = document.createElement('span'); unit.textContent = '%';
      if (entry.percent === null || entry.percent === undefined) row.classList.add('is-error');
      row.append(name, percent, unit);
      if (!entry.miss) {
        const rare = document.createElement('label'); rare.className = 'upbo-check'; rare.title = '당첨되면 큰 축하 소리와 금색 연출';
        const rareBox = document.createElement('input'); rareBox.type = 'checkbox';
        rareBox.checked = typeof entry.rare === 'boolean' ? entry.rare : (Number(entry.percent) > 0 && Number(entry.percent) <= 5);
        rareBox.addEventListener('change', () => { entry.rare = rareBox.checked; });
        rare.append(rareBox, document.createTextNode('✨희귀'));
        const link = upboButton(entry.boardUrl ? '📷 링크 있음' : '📷 + 링크', `upbo-small-button${entry.boardUrl ? ' button-primary' : ''}`, () => {
          entry.editingLink = !entry.editingLink; rerender();
        });
        link.title = '팬이 업보 인증글을 쓸 방송국 게시판 글쓰기 주소';
        const remove = upboButton('🗑', 'upbo-small-button', () => { group.entries.splice(entryIndex, 1); rerender(); });
        remove.setAttribute('aria-label', `${entry.name || '칸'} 삭제`);
        row.append(rare, link); if (!locked) row.append(remove);
      }
      card.append(row);
      if (!entry.miss && entry.editingLink) {
        const linkRow = document.createElement('div'); linkRow.className = 'upbo-roulette-entry upbo-roulette-link-row';
        const url = document.createElement('input'); url.type = 'url'; url.maxLength = 300; url.style.flex = '1';
        url.placeholder = 'https://www.sooplive.co.kr/… 게시판 글쓰기 주소'; url.value = entry.boardUrl || '';
        url.setAttribute('aria-label', `${entry.name || '칸'} 인증글 링크`);
        url.addEventListener('input', () => { entry.boardUrl = url.value.trim(); });
        linkRow.append(url, upboButton('확인', 'upbo-small-button', () => { entry.editingLink = false; rerender(); }));
        card.append(linkRow);
      }
    });
    if (!locked && group.entries.length < 50) card.append(upboButton('+ 칸 추가', 'upbo-small-button', () => {
      const missIndex = group.entries.findIndex((e) => e.miss);
      const fresh = { name: '', percent: 0, boardUrl: '' };
      if (missIndex >= 0) group.entries.splice(missIndex, 0, fresh); else group.entries.push(fresh);
      rerender();
    }));
    if (!locked && !group.entries.some((e) => e.miss)) card.append(upboButton('+ 꽝 칸 추가', 'upbo-small-button', () => { group.entries.push({ miss: true, name: '꽝', percent: 0 }); rerender(); }));
    panel.append(card);
  });
  // 단가표: 문장으로 읽히게
  const tierCard = document.createElement('div'); tierCard.className = 'upbo-roulette-group';
  const tierHead = document.createElement('div'); tierHead.className = 'upbo-roulette-group-head';
  const tierTitle = document.createElement('strong'); tierTitle.textContent = '몇 개 후원하면 몇 번 돌릴까요?';
  tierHead.append(tierTitle); tierCard.append(tierHead);
  draft.tiers.forEach((tier, tierIndex) => {
    const row = document.createElement('div'); row.className = 'upbo-roulette-entry';
    const count = document.createElement('input'); count.type = 'number'; count.min = 1; count.max = 100000; count.step = 1; count.value = tier.count; count.disabled = locked;
    count.setAttribute('aria-label', '별풍선 개수'); count.addEventListener('change', () => { tier.count = Number(count.value); });
    const spins = document.createElement('input'); spins.type = 'number'; spins.min = 1; spins.max = 100; spins.step = 1; spins.value = tier.spins; spins.disabled = locked;
    spins.setAttribute('aria-label', '돌리는 횟수'); spins.addEventListener('change', () => { tier.spins = Number(spins.value); });
    const t = (text) => Object.assign(document.createElement('span'), { textContent: text });
    row.append(t('별풍선'), count, t('개 후원하면'));
    if (multi) {
      const groupSelect = document.createElement('select'); groupSelect.setAttribute('aria-label', '돌릴 룰렛');
      draft.groups.forEach((group) => groupSelect.append(new Option(group.name, group.id)));
      groupSelect.value = tier.groupId; groupSelect.disabled = locked; groupSelect.addEventListener('change', () => { tier.groupId = groupSelect.value; });
      row.append(groupSelect);
    }
    row.append(spins, t('번 돌려요'));
    if (draft.tiers.length > 1 && !locked) row.append(upboButton('🗑', 'upbo-small-button', () => { draft.tiers.splice(tierIndex, 1); rerender(); }));
    tierCard.append(row);
  });
  if (!locked && draft.tiers.length < 20) tierCard.append(upboButton('+ 줄 추가', 'upbo-small-button', () => {
    const last = draft.tiers[draft.tiers.length - 1];
    draft.tiers.push({ count: last ? last.count * 10 : 33, spins: last ? last.spins * 10 + 1 : 1, groupId: draft.groups[0] ? draft.groups[0].id : '' }); rerender();
  }));
  const atLeast = document.createElement('label'); atLeast.className = 'upbo-check'; atLeast.style.marginTop = '4px';
  const atLeastBox = document.createElement('input'); atLeastBox.type = 'checkbox'; atLeastBox.checked = draft.matchMode === 'atLeast';
  atLeastBox.addEventListener('change', () => { draft.matchMode = atLeastBox.checked ? 'atLeast' : 'exact'; });
  atLeast.append(atLeastBox, document.createTextNode(' 적힌 개수보다 많이 후원해도 돌리기 (예: 100개 → 33개 줄 적용)'));
  tierCard.append(atLeast);
  while (ruleStep.box.nextSibling) ruleStep.body.append(ruleStep.box.nextSibling);
  const tierStep = upboStep(4, '몇 개 후원하면 몇 번 돌릴까요?', '별풍선 개수마다 룰렛을 돌리는 횟수예요.');
  tierTitle.remove(); tierStep.body.append(tierCard); panel.append(tierStep.box);
  const footer = document.createElement('div'); footer.className = 'upbo-manager-actions';
  const save = upboButton(state.saving ? '저장 중…' : '💾 설정 저장', 'button-primary upbo-small-button', () => saveUpboRouletteConfig(page));
  save.disabled = state.saving;
  const status = document.createElement('small'); status.textContent = '저장한 설정으로 룰렛이 돌아가요';
  footer.append(status, save); panel.append(footer);
  return panel;
}

function upboRouletteDraftFrom(config, items) {
  const byId = new Map((items || []).map((item) => [item.id, item]));
  const groups = Array.isArray(config && config.groups) && config.groups.length
    ? config.groups.map((group) => ({ ...group, entries: (group.entries || []).map((entry) => {
      const item = byId.get(entry.itemId);
      return { ...entry, name: item ? item.name : entry.name, boardUrl: item ? item.boardUrl || '' : entry.boardUrl || '' };
    }) }))
    : [{ id: 'g1', name: '기본 룰렛', entries: [{ name: '', percent: 50, boardUrl: '' }, { miss: true, name: '꽝', percent: 50 }] }];
  const tiers = Array.isArray(config && config.tiers) && config.tiers.length ? config.tiers : [{ count: 33, spins: 1, groupId: groups[0].id }];
  return { matchMode: config && config.matchMode === 'atLeast' ? 'atLeast' : 'exact', autoSync: !config || config.autoSync === true, sourceUpdatedAt: (config && config.sourceUpdatedAt) || '', groups, tiers };
}

async function loadUpboRouletteConfig(page) {
  const state = upboStateFor(page.streamer.id);
  state.rouletteLoading = true;
  try {
    const result = (await callUpbo({ action: 'loadRouletteConfig', streamerId: page.streamer.id })).data;
    state.rouletteDraft = upboRouletteDraftFrom(result.config, state.items);
    const sync = result.sync || {};
    state.rouletteSyncNote = sync.reason === 'stale' || sync.reason === 'error'
      ? `위플랩을 지금 읽지 못해 마지막으로 맞춘 설정을 보여 드려요.${sync.message ? ` (${sync.message})` : ''}` : '';
    if (sync.synced) { state.rouletteImportNote = ''; showToast('위플랩 룰렛 변경을 반영했어요.'); }
  } catch (error) {
    state.rouletteDraft = upboRouletteDraftFrom(null, state.items);
    showToast(error.message || '룰렛 설정을 불러오지 못했어요.');
  } finally {
    state.rouletteLoading = false; state.rouletteLoaded = true; refreshUpboSection(page.streamer.id);
  }
}

// 숲 방송 연결 카드(2026-12-07): 연결 상태, 연결/다시 연동하기, 해제. 숲 승인 전(스위치 꺼짐)에는 안내만 보인다.
// 토큰은 이 화면에 오지 않는다. 연결 완료 요청에는 숲이 돌려준 1회용 code만 쓴다.
function upboStep(num, titleText, descText) {
  const box = document.createElement('section'); box.className = 'upbo-step';
  const head = document.createElement('div'); head.className = 'upbo-step-head';
  const badge = document.createElement('span'); badge.className = 'upbo-step-num'; badge.textContent = String(num); badge.setAttribute('aria-hidden', 'true');
  const titles = document.createElement('div'); titles.className = 'upbo-step-titles';
  const title = document.createElement('h3'); title.textContent = titleText; titles.append(title);
  if (descText) titles.append(Object.assign(document.createElement('p'), { textContent: descText }));
  head.append(badge, titles);
  const body = document.createElement('div'); body.className = 'upbo-step-body';
  box.append(head, body);
  return { box, head, body };
}
function renderUpboSoopCard(page, state) {
  const box = document.createElement('div'); box.className = 'upbo-soop-steps';
  const sid = page.streamer.id;
  const soop = state.soop || (state.soop = { loading: false, loaded: false, data: null, busy: false });
  if (!soop.loaded && !soop.loading) {
    soop.loading = true;
    Promise.all([callUpboSoop({ action: 'status', streamerId: sid }), Promise.resolve(app.soopLoginReady()).catch(() => false)])
      .then(([res, seriesLogin]) => { soop.data = res.data || null; soop.seriesLogin = seriesLogin === true; if (soop.data && soop.seriesLogin) soop.data.sdkEnabled = true; })
      .catch(() => { soop.data = null; })
      .finally(() => { soop.loading = false; soop.loaded = true; refreshUpboSection(sid); });
  }
  const step1 = upboStep(1, '숲 방송 연결');
  const pill = document.createElement('span'); pill.className = 'upbo-soop-pill'; step1.head.append(pill);
  const text = document.createElement('p'); text.className = 'upbo-soop-text';
  const actions = document.createElement('div'); actions.className = 'upbo-manager-actions';
  const d = soop.data;
  pill.textContent = '확인 중';
  if (!soop.loaded) text.textContent = '연결 상태를 확인하고 있어요.';
  else if (!d || !d.sdkEnabled) text.textContent = '숲 후원 연동 심사가 끝나면 여기서 방송을 연결할 수 있어요.';
  else if (d.connected) {
    const left = Math.max(0, Math.round((d.expiresAt - Date.now()) / 3600000));
    pill.textContent = d.series ? `● 연결됨 · ${Math.max(1, Math.ceil(left / 24))}일 남음` : `● 연결됨 · ${left}시간 남음`; pill.classList.add('is-on');
    text.textContent = d.series ? '방송 화면이나 온이유 게임을 쓰면 14일로 다시 늘어나요. 해제하면 두 곳의 연동이 함께 끝나요.' : '24시간마다 끝나요. 끝나면 여기서 다시 연동해 주세요.';
    step1.box.classList.add('is-connected');
    if (page.isStreamerOwner === true || app.isAdminUser === true) actions.append(upboButton('연결 해제', 'upbo-small-button upbo-danger-button', () => upboSoopAction(page, state, 'disconnect')));
  } else {
    const reasons = { expired: d.series ? '14일 동안 쓰지 않아 연결이 끝났어요.' : '연결 시간(24시간)이 끝났어요.', 'refresh-rejected': '숲에서 연결이 해제됐거나 만료됐어요.', revoked: '숲에서 연결이 해제됐어요.', disconnect: '연결을 해제했어요.', 'verification-revoked': '스트리머 인증이 해제돼 연결을 끝냈어요.' };
    pill.textContent = d.ended ? '연결 끝남' : '연결 안 됨'; pill.classList.add('is-off');
    text.textContent = d.ended ? `${reasons[d.endReason] || '연결이 끝났어요.'} 다시 연동하면 방송 화면 주소는 그대로 쓸 수 있어요.` : soop.seriesLogin ? '방송 중에 SOOP으로 한 번 로그인하면 별풍선 후원으로 룰렛이 돌아가요. 연결은 마지막 갱신부터 14일 동안 유지돼요.' : '방송을 연결하면 별풍선 후원으로 룰렛이 돌아가요. 연결은 24시간 동안 유지돼요.';
    if (page.isStreamerOwner === true) actions.append(upboButton(d.ended ? '🔄 다시 연동하기' : '숲 방송 연결하기', 'upbo-small-button upbo-primary-button', () => (soop.seriesLogin ? app.openSoopLogin() : startUpboSoopConsent(page, state))));
    else actions.append(Object.assign(document.createElement('small'), { textContent: '스트리머 본인 계정으로만 연결할 수 있어요.' }));
  }
  //  방송 화면(OBS) 주소: 키 원문은 발급 직후 이 화면 메모리에서만 보여 준다(서버엔 해시만). 새로 받으면 예전 주소는 멈춘다.
  const step2 = upboStep(2, '방송 화면 (OBS)');
  const overlay = step2.body; overlay.classList.add('upbo-soop-overlay');
  if (soop.loaded && d && d.sdkEnabled && page.isStreamerOwner === true) {
    const pill2 = document.createElement('span'); pill2.className = `upbo-soop-pill ${d.hasOverlay ? 'is-on' : 'is-off'}`;
    pill2.textContent = d.hasOverlay ? '● 주소 있음' : '주소 없음'; step2.head.append(pill2);
    const label = document.createElement('p'); label.className = 'upbo-soop-text';
    label.textContent = d.hasOverlay ? 'OBS 브라우저 소스에 넣은 주소를 그대로 쓰면 돼요. 크기는 기본값 그대로 두세요.' : '주소를 받으면 바로 복사돼요. OBS 브라우저 소스 URL에 붙여 넣어 주세요.';
    overlay.append(label);
    overlay.append(Object.assign(document.createElement('small'), { className: 'upbo-soop-sound-tip', textContent: "🔊 소리가 나한테 안 들리면: OBS 오디오 고급 속성 → 이 브라우저 소스 모니터링을 '모니터링과 출력'으로" }));
    if (soop.overlayUrl) {
      //  2026-12-14 주소 원문은 화면에 그리지 않는다(방송 화면 노출 방지). 받자마자 복사하고, 실패하면 복사 버튼만 둔다.
      const done = Object.assign(document.createElement('strong'), { className: 'upbo-soop-copied', textContent: soop.overlayCopied ? '✅ 복사 완료 · OBS 브라우저 소스 URL에 붙여 넣어 주세요' : '주소를 받았어요. 아래 버튼으로 복사해 주세요.' });
      const copy = upboButton(soop.overlayCopied ? '다시 복사' : '주소 복사', 'upbo-small-button', () => copyUpboOverlayUrl(page, state));
      const note = Object.assign(document.createElement('small'), { textContent: '주소는 이 화면을 닫으면 다시 볼 수 없어요. 주소가 새면 새로 받으면 예전 주소는 바로 멈춰요.' });
      overlay.append(done, copy, note);
    }
    const row = document.createElement('div'); row.className = 'upbo-manager-actions';
    row.append(upboButton(d.hasOverlay ? '주소 새로 받기' : '방송 화면 주소 받기', 'upbo-small-button', () => issueUpboOverlay(page, state)));
    if (d.hasOverlay) row.append(upboButton('주소 폐기', 'upbo-small-button upbo-danger-button', () => { soop.overlayUrl = ''; upboSoopAction(page, state, 'revokeOverlay'); }));
    overlay.append(row);
  }
  //  관리자: 방송 화면 연동 점검 기록(단계·코드만, 시청자 정보 없음)
  if (app.isAdminUser === true && soop.loaded && d && d.sdkEnabled) {
    const diagBox = document.createElement('details'); diagBox.className = 'upbo-soop-diag';
    const sum = document.createElement('summary'); sum.textContent = '🛠 연동 점검 기록(관리자)';
    const list = document.createElement('ol');
    diagBox.addEventListener('toggle', () => {
      if (!diagBox.open || list.childElementCount) return;
      list.textContent = '불러오는 중…';
      callUpboSoop({ action: 'diagnostics', streamerId: sid }).then((res) => {
        list.textContent = '';
        const entries = (res.data && res.data.entries) || [];
        if (!entries.length) list.textContent = '기록이 없어요.';
        for (const e of entries.slice(0, 100)) {
          const li = document.createElement('li');
          li.textContent = `${new Date(e.at).toLocaleString('ko-KR')} · ${e.event}${e.detail ? ` ${JSON.stringify(e.detail)}` : ''}`;
          list.append(li);
        }
      }).catch((error) => { list.textContent = error.message || '불러오지 못했어요.'; });
    });
    diagBox.append(sum, list);
    overlay.append(diagBox);
  }
  step1.body.append(text, actions);
  box.append(step1.box);
  if (overlay.childElementCount) box.append(step2.box);
  box.querySelectorAll('button').forEach((b) => { if (soop.busy) b.disabled = true; });
  return box;
}
async function issueUpboOverlay(page, state) {
  const soop = state.soop; if (soop.busy) return;
  if (soop.data && soop.data.hasOverlay && !confirm('새 주소를 받으면 OBS에 넣어 둔 예전 주소는 바로 멈춰요. 새로 받을까요?')) return;
  soop.busy = true; refreshUpboSection(page.streamer.id);
  try {
    const { key } = (await callUpboSoop({ action: 'issueOverlay', streamerId: page.streamer.id })).data;
    soop.overlayUrl = new URL(`roulette-overlay.html#key=${key}`, location.href.split('#')[0].replace(/[?].*$/, '')).href;
    soop.overlayCopied = false;
    soop.loaded = false;
  } catch (error) { showToast(error.message || '주소를 받지 못했어요.'); }
  finally { soop.busy = false; }
  if (soop.overlayUrl) await copyUpboOverlayUrl(page, state); else refreshUpboSection(page.streamer.id);
}
async function copyUpboOverlayUrl(page, state) {
  const soop = state.soop; if (!soop.overlayUrl) return;
  try { await navigator.clipboard.writeText(soop.overlayUrl); soop.overlayCopied = true; showToast('방송 화면 주소를 복사했어요. 다른 사람에게 보여 주지 마세요.'); }
  catch (_) { soop.overlayCopied = false; showToast('자동 복사가 막혔어요. 주소 복사 버튼을 눌러 주세요.'); }
  refreshUpboSection(page.streamer.id);
}
async function upboSoopAction(page, state, action) {
  const soop = state.soop; if (soop.busy) return;
  soop.busy = true; refreshUpboSection(page.streamer.id);
  try { await callUpboSoop({ action, streamerId: page.streamer.id }); soop.loaded = false; }
  catch (error) { showToast(error.message || '처리하지 못했어요.'); }
  finally { soop.busy = false; refreshUpboSection(page.streamer.id); }
}
// 숲 동의는 같은 탭에서 이동한다. 숲은 등록된 Redirect URI(팬페이지 주소 https://neezu-crypto.github.io/streamer-fanpage/)로
// ?code=&state= 를 붙여 돌려보낸다. 돌아올 스트리머와 1회용 state는 이 탭 sessionStorage에만 잠깐 둔다(토큰 아님).
const UPBO_SOOP_RETURN_KEY = 'fanpage.upboSoopConsent';
//  2026-12-14 숲 동의는 팝업 창으로 연다(온이유와 같은 방식). 팝업이 막히면 같은 탭으로 이동한다.
//  빈 팝업을 클릭 즉시 열어(차단 방지) 같은 출처일 때 팝업의 sessionStorage에 state를 넣고 숲 주소로 보낸다.
//  팝업은 팬페이지로 돌아와 스스로 연결을 마친 뒤 BroadcastChannel로 결과를 알리고 닫힌다.
const UPBO_SOOP_POPUP_KEY = 'fanpage.upboSoopPopup';
const UPBO_SOOP_CHANNEL = 'fanpage-upbo-soop';
function openUpboSoopPopup() {
  const width = 520, height = 720;
  const left = Math.max(0, Math.round((window.screenX || 0) + ((window.outerWidth || width) - width) / 2));
  const top = Math.max(0, Math.round((window.screenY || 0) + ((window.outerHeight || height) - height) / 2));
  try { return window.open('about:blank', 'fanpageUpboSoopConsent', `popup=yes,width=${width},height=${height},left=${left},top=${top}`); } catch (_) { return null; }
}
async function startUpboSoopConsent(page, state) {
  const soop = state.soop; if (soop.busy) return;
  const popup = openUpboSoopPopup();
  soop.busy = true; refreshUpboSection(page.streamer.id);
  const release = () => { soop.busy = false; soop.loaded = false; refreshUpboSection(page.streamer.id); };
  try {
    const res = (await callUpboSoop({ action: 'start', streamerId: page.streamer.id })).data;
    const pending = JSON.stringify({ sid: page.streamer.id, nonce: res.nonce, at: Date.now() });
    if (popup && !popup.closed) {
      try {
        popup.sessionStorage.setItem(UPBO_SOOP_RETURN_KEY, pending);
        popup.sessionStorage.setItem(UPBO_SOOP_POPUP_KEY, '1');
        popup.location.replace(res.authorizeUrl);
        //  팝업이 결과 없이 닫히면 버튼을 다시 쓸 수 있게 한다.
        const watch = window.setInterval(() => { if (popup.closed) { window.clearInterval(watch); release(); } }, 800);
        return;
      } catch (_) { try { popup.close(); } catch (__) { /* ignore */ } }
    }
    sessionStorage.setItem(UPBO_SOOP_RETURN_KEY, pending);
    location.href = res.authorizeUrl;
  } catch (error) {
    try { popup?.close(); } catch (_) { /* ignore */ }
    release();
    showToast(error.message || '숲 연결을 시작하지 못했어요.');
  }
}
if (typeof BroadcastChannel === 'function') {
  new BroadcastChannel(UPBO_SOOP_CHANNEL).addEventListener('message', (event) => {
    const d = event.data || {};
    if (!d.type || !d.sid) return;
    if (d.message) showToast(d.message);
    const st = upboStates.get(d.sid); if (st && st.soop) { st.soop.loaded = false; st.soop.busy = false; }
    refreshUpboSection(d.sid);
  });
}
const upboSoopInPopup = (() => { try { return sessionStorage.getItem(UPBO_SOOP_POPUP_KEY) === '1'; } catch (_) { return false; } })();
function closeUpboSoopPopup(type, sid, message) {
  try { sessionStorage.removeItem(UPBO_SOOP_POPUP_KEY); } catch (_) { /* ignore */ }
  try { const ch = new BroadcastChannel(UPBO_SOOP_CHANNEL); ch.postMessage({ type, sid, message }); ch.close(); } catch (_) { /* ignore */ }
  window.setTimeout(() => window.close(), 300);
}
// 숲에서 돌아온 경우: 주소창의 code·state를 바로 지우고, 로그인 확인 뒤 서버에 연결 완료를 요청한다.
const upboSoopReturn = (() => {
  const params = new URLSearchParams(location.search);
  const code = params.get('code'); const returnedState = params.get('state');
  const soopError = params.get('error');
  //  숲 동의 화면에서 취소하면 ?error=가 붙어 돌아온다(state는 있을 수도, 없을 수도 있다).
  let pending = null;
  try { pending = JSON.parse(sessionStorage.getItem(UPBO_SOOP_RETURN_KEY) || 'null'); } catch (_) {}
  if (soopError && (pending || returnedState)) {
    sessionStorage.removeItem(UPBO_SOOP_RETURN_KEY);
    ['error', 'error_description', 'state', 'code'].forEach((k) => params.delete(k));
    const sidBack = pending && /^[a-z0-9_-]{1,64}$/.test(pending.sid) ? pending.sid : '';
    const q = params.toString();
    history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}${sidBack ? `#/p/${encodeURIComponent(sidBack)}` : location.hash}`);
    return { error: '숲 연결 동의가 취소됐어요. 필요하면 업보 정리 > 룰렛 설정에서 다시 연동해 주세요.', immediate: true, sid: sidBack };
  }
  if (!code || !returnedState) return null;
  params.delete('code'); params.delete('state');
  const saved = pending;
  sessionStorage.removeItem(UPBO_SOOP_RETURN_KEY);
  const sid = saved && /^[a-z0-9_-]{1,64}$/.test(saved.sid) ? saved.sid : '';
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${sid ? `#/p/${encodeURIComponent(sid)}` : location.hash}`);
  if (!sid || saved.nonce !== returnedState || Date.now() - Number(saved.at) > 10 * 60 * 1000) return { error: '숲 연결 요청이 만료됐거나 다른 창에서 시작됐어요. 업보 정리 > 룰렛 설정에서 다시 연동해 주세요.', sid };
  return { sid, code, nonce: saved.nonce };
})();
let upboSoopReturnHandled = false;
export function finishUpboSoopReturn(user) {
  if (!upboSoopReturn || upboSoopReturnHandled) return;
  const sidOf = () => upboSoopReturn.sid || '';
  if (upboSoopReturn.immediate) {
    upboSoopReturnHandled = true;
    if (upboSoopInPopup) closeUpboSoopPopup('cancelled', sidOf() || 'unknown', upboSoopReturn.error);
    else showToast(upboSoopReturn.error);
    return;
  }
  if (!user) return;
  upboSoopReturnHandled = true;
  if (upboSoopReturn.error) {
    if (upboSoopInPopup) closeUpboSoopPopup('failed', sidOf() || 'unknown', upboSoopReturn.error);
    else showToast(upboSoopReturn.error);
    return;
  }
  const { sid, code, nonce } = upboSoopReturn;
  showToast('숲 방송 연결을 마무리하고 있어요…');
  let message = '';
  callUpboSoop({ action: 'status', streamerId: sid })
    .then((res) => {
      if (!res.data || !res.data.sdkEnabled) { message = '숲 연동이 아직 열리지 않아 연결 정보를 저장하지 않았어요.'; return null; }
      return callUpboSoop({ action: 'complete', streamerId: sid, code, nonce }).then(() => true);
    })
    .then((done) => { if (done) message = '숲 방송을 연결했어요. 업보 정리 > 룰렛 설정에서 확인할 수 있어요.'; })
    .catch((error) => { message = error.message || '숲 연결을 완료하지 못했어요. 다시 연동해 주세요.'; })
    .finally(() => {
      if (upboSoopInPopup) { closeUpboSoopPopup('done', sid, message); return; }
      if (message) showToast(message);
      const st = upboStates.get(sid); if (st && st.soop) st.soop.loaded = false; refreshUpboSection(sid);
    });
}

async function importUpboRouletteConfig(page) {
  const state = upboStateFor(page.streamer.id);
  if (state.saving) return;
  state.saving = true; state.importing = true; refreshUpboSection(page.streamer.id);
  try {
    const result = (await callUpbo({ action: 'importRouletteConfig', streamerId: page.streamer.id })).data;
    const draft = result.draft || { groups: [], tiers: [] };
    if (!draft.groups.length) throw new Error('숲에서 쓰는 위플랩 룰렛을 찾지 못했어요.');
    state.rouletteDraft = { ...upboRouletteDraftFrom({ groups: draft.groups, tiers: draft.tiers }, state.items), matchMode: state.rouletteDraft.matchMode };
    const notes = [`룰렛 ${draft.groups.length}개를 가져왔어요. 저장해야 반영돼요.`];
    const missing = draft.groups.reduce((n, g) => n + g.entries.filter((e) => e.percent === null).length, 0);
    if (missing) notes.push(`확률이 비어 있는 칸 ${missing}개를 채워 주세요.`);
    if (draft.skippedGroups) notes.push(`숲이 아닌 플랫폼 룰렛 ${draft.skippedGroups}개는 뺐어요.`);
    notes.push('위플랩 확률을 바꾸면 여기서 다시 가져와야 해요.');
    state.rouletteImportNote = notes.join(' ');
    showToast(`위플랩 룰렛 ${draft.groups.length}개를 가져왔어요. 저장해야 반영돼요.`);
  } catch (error) {
    showToast(error.message || '위플랩 확률을 가져오지 못했어요.');
  } finally {
    state.saving = false; state.importing = false; refreshUpboSection(page.streamer.id);
    if (state.rouletteImportNote) setTimeout(() => document.querySelector('#upboSection .upbo-import-note')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  }
}

async function saveUpboRouletteConfig(page) {
  const state = upboStateFor(page.streamer.id);
  if (state.saving) return;
  state.saving = true; refreshUpboSection(page.streamer.id);
  try {
    const config = {
      enabled: false, matchMode: state.rouletteDraft.matchMode, autoSync: state.rouletteDraft.autoSync === true, tiers: state.rouletteDraft.tiers,
      groups: state.rouletteDraft.groups.map((group) => ({
        id: group.id, name: group.name,
        entries: group.entries.map(({ editingLink, ...entry }) => entry),
      })),
    };
    const result = (await callUpbo({ action: 'saveRouletteConfig', streamerId: page.streamer.id, config })).data;
    if (Array.isArray(result.items)) state.items = result.items;
    state.rouletteDraft = upboRouletteDraftFrom(result.config, state.items);
    state.rouletteImportNote = '';
    showToast('룰렛 설정을 저장했어요.');
  } catch (error) {
    showToast(error.message || '룰렛 설정을 저장하지 못했어요.');
  } finally {
    state.saving = false; refreshUpboSection(page.streamer.id);
  }
}

function refreshUpboSection(streamerId) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) return;
  const section = $('upboSection');
  if (section) section.replaceWith(renderUpboSection(app.currentPage));
}

//  2026-12-14 실시간 갱신(스트리머·관리자만): 서버가 준 비공개 키 경로의 readyAt(방송 화면 룰렛 연출이 끝나는 시각)을 구독해,
//  그 시각이 지나면 업보 현황을 조용히 다시 불러온다. 경로엔 시각만 있고 개인정보는 없다. 탭이 숨어 있으면 돌아올 때 불러온다.
let upboLive = { key: '', sid: '', off: null, timer: 0, pending: false };
function watchUpboLive(streamerId, liveKey) {
  if (!/^[0-9a-f]{32}$/.test(String(liveKey || ''))) return;
  if (upboLive.key === liveKey && upboLive.sid === streamerId) return;
  stopUpboLive();
  upboLive.key = liveKey; upboLive.sid = streamerId;
  let first = true;
  const fanDb = getDatabase(getApp(), 'https://streamer-fanpage-rtdb.firebaseio.com');
  upboLive.off = onValue(dbRef(fanDb, `streamerFanPageUpboLive/${liveKey}`), (snap) => {
    if (first) { first = false; return; }   // 구독 시작 때 받은 예전 값은 무시한다
    const readyAt = Number(snap.val() && snap.val().readyAt) || 0;
    if (!readyAt) return;
    clearTimeout(upboLive.timer);
    upboLive.timer = setTimeout(() => runUpboLiveRefresh(streamerId), Math.min(10 * 60 * 1000, Math.max(0, readyAt - Date.now()) + 600));
  }, () => {});
}
function stopUpboLive() {
  if (upboLive.off) { try { upboLive.off(); } catch (_) { /* ignore */ } }
  clearTimeout(upboLive.timer);
  upboLive = { key: '', sid: '', off: null, timer: 0, pending: false };
}
function runUpboLiveRefresh(streamerId) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) { stopUpboLive(); return; }
  if (document.hidden) { upboLive.pending = true; return; }
  upboLive.pending = false;
  loadUpboBoard(streamerId, 'initial', { silent: true });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && upboLive.pending && upboLive.sid) runUpboLiveRefresh(upboLive.sid); });

export async function loadUpboBoard(streamerId, pageType = 'initial', { silent = false } = {}) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) return;
  if (app.currentPage.unverified === true) return; // 미인증 팬페이지는 업보 신청이 닫혀 있다
  const state = upboStateFor(streamerId);
  if (state.loadingBoard || state.loadingMoreRecords || state.loadingMorePending) return;
  if (pageType === 'records' && (state.loadingMoreRecords || !state.recordsHasMore)) return;
  if (pageType === 'pending' && (state.loadingMorePending || !state.pendingHasMore)) return;
  const requestId = ++state.boardRequestId;
  state.error = '';
  if (pageType === 'initial' && !silent) { state.loadingBoard = true; state.error = ''; }
  //  조용한 갱신은 저장 중이거나 입력 중(업보 칸에 커서)이면 3초 뒤로 미룬다(입력 내용·커서를 잃지 않게).
  if (silent && (state.saving || document.activeElement?.closest?.('#upboSection input, #upboSection textarea, #upboSection select'))) {
    clearTimeout(upboLive.timer); upboLive.timer = setTimeout(() => runUpboLiveRefresh(streamerId), 3000); return;
  }
  if (pageType === 'records') state.loadingMoreRecords = true;
  if (pageType === 'pending') state.loadingMorePending = true;
  refreshUpboSection(streamerId);
  try {
    const result = (await callUpbo({
      action: 'loadBoard', streamerId,
      recordCursor: pageType === 'records' ? state.recordsNextCursor : '',
      pendingCursor: pageType === 'pending' ? state.pendingNextCursor : '',
    })).data;
    if (!app.currentPage || app.currentPage.streamer.id !== streamerId || requestId !== state.boardRequestId) return;
    state.canManage = result.canManage === true;
    if (state.canManage && result.liveKey) watchUpboLive(streamerId, result.liveKey);
    if (pageType === 'initial') {
      state.items = Array.isArray(result.items) ? result.items : [];
      state.records = Array.isArray(result.records) ? result.records : [];
      state.pendingSummary = Array.isArray(result.pendingSummary) ? result.pendingSummary : [];
      state.recordsHasMore = result.recordsHasMore === true;
      state.recordsNextCursor = result.recordsNextCursor || '';
      state.pending = Array.isArray(result.pending) ? result.pending : [];
      state.pendingHasMore = result.pendingHasMore === true;
      state.pendingNextCursor = result.pendingNextCursor || '';
      state.boardLoaded = true;
    } else if (pageType === 'records') {
      state.records = [...state.records, ...(result.records || [])];
      state.recordsHasMore = result.recordsHasMore === true;
      state.recordsNextCursor = result.recordsNextCursor || '';
    } else {
      state.pending = [...state.pending, ...(result.pending || [])];
      state.pendingHasMore = result.pendingHasMore === true;
      state.pendingNextCursor = result.pendingNextCursor || '';
    }
  } catch (error) {
    if (!app.currentPage || app.currentPage.streamer.id !== streamerId || requestId !== state.boardRequestId) return;
    state.boardLoaded = true;
    state.error = error.message || '업보 정리를 불러오지 못했어요.';
  } finally {
    if (requestId === state.boardRequestId) {
      state.loadingBoard = false;
      state.loadingMoreRecords = false;
      state.loadingMorePending = false;
      if (app.currentPage && app.currentPage.streamer.id === streamerId) refreshUpboSection(streamerId);
    }
  }
}

function loadMoreUpboRecords(streamerId) { return loadUpboBoard(streamerId, 'records'); }
function openUpboSubmissionEditor(page, entry, isRecord = false) {
  const state = upboStateFor(page.streamer.id);
  if (!uiCan(state.canManage) || state.saving) return;
  const dialog = document.createElement('dialog'); dialog.className = 'account-dialog upbo-editor-dialog';
  const form = document.createElement('form'); form.className = 'account-dialog-card upbo-editor-form';
  const heading = document.createElement('div'); heading.className = 'profile-editor-heading';
  const title = document.createElement('h2'); title.textContent = isRecord ? '확정 기록 수정' : '신청 검토 및 등록';
  const close = upboButton('×', 'profile-settings-close', () => dialog.close()); close.setAttribute('aria-label', '신청 검토 닫기');
  heading.append(title, close);
  const nickname = upboEditorField('닉네임', 'input', { type: 'text', maxlength: 40, required: true, value: entry.nickname, autocomplete: 'off' });
  const fanId = upboEditorField('숲 아이디 (선택)', 'input', { type: 'text', maxlength: 24, value: entry.fanId || '', autocomplete: 'off', placeholder: '닉네임(아이디)로 표시' });
  const boardUrl = isRecord ? upboEditorField('인증 글쓰기 링크 (선택)', 'input', { type: 'url', maxlength: 300, value: entry.boardUrl || '', autocomplete: 'off', placeholder: 'https://www.sooplive.co.kr/… (비우면 항목 링크 사용)' }) : null;
  const item = upboEditorField('항목', 'select');
  const choices = [...state.items];
  if (!choices.some((candidate) => candidate.id === entry.itemId)) {
    choices.push({ id: entry.itemId, name: entry.itemName, description: '기존 신청 항목', active: false });
  }
  choices.forEach((candidate) => {
    const option = document.createElement('option'); option.value = candidate.id;
    option.textContent = `${candidate.name}${candidate.active ? '' : ' (기존 항목)'}`;
    item.field.append(option);
  });
  item.field.value = entry.itemId;
  const quantity = upboEditorField('수량', 'input', { type: 'number', min: 1, max: 1000000, step: 1, required: true, value: entry.quantity });
  quantity.field.inputMode = 'numeric';
  const note = document.createElement('p'); note.className = 'upbo-editor-note';
  note.textContent = isRecord
    ? '수정 내용은 공개된 확정 기록에 반영됩니다.'
    : entry.requestNotes
      ? `팬 요청사항: ${entry.requestNotes}`
      : '팬 요청사항이 없습니다. 승인하면 팬페이지의 공개 업보 기록에 등록됩니다.';
  const footer = document.createElement('div'); footer.className = 'profile-editor-footer upbo-editor-footer';
  const hint = document.createElement('small'); hint.textContent = isRecord ? '공개 기록 수정' : `신청 시각 ${formatUpboDateTime(entry.submittedAt)}`;
  const actions = document.createElement('div'); actions.className = 'profile-editor-footer-actions';
  const cancel = upboButton('취소', '', () => dialog.close());
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = isRecord ? '수정 저장' : '승인 후 등록';
  actions.append(cancel, save); footer.append(hint, actions); form.append(heading, nickname.label, fanId.label, item.label, quantity.label, ...(boardUrl ? [boardUrl.label] : []), note, footer);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || save.disabled) return;
    save.disabled = true; save.textContent = isRecord ? '저장 중…' : '등록 중…'; state.saving = true;
    try {
      if (isRecord) {
        await callUpbo({
          action: 'saveRecord', streamerId: page.streamer.id, recordId: entry.id,
          nickname: nickname.field.value.trim(), fanId: fanId.field.value.trim(), boardUrl: boardUrl.field.value.trim(),
          itemId: item.field.value, quantity: Number(quantity.field.value),
        });
      } else {
        await callUpbo({
          action: 'approveRequest', streamerId: page.streamer.id, requestId: entry.id,
          nickname: nickname.field.value.trim(), fanId: fanId.field.value.trim(),
          itemId: item.field.value, quantity: Number(quantity.field.value),
        });
      }
      dialog.close();
      await loadUpboBoard(page.streamer.id);
      showToast(isRecord ? '확정 기록을 수정했어요.' : '신청을 승인해 공개 기록에 등록했어요.');
    } catch (error) {
      showToast(error.message || '업보 기록을 저장하지 못했어요.');
    } finally {
      state.saving = false; save.disabled = false;
      refreshUpboSection(page.streamer.id);
    }
  });
  dialog.append(form); dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog); showFanPageModal(dialog);
}

async function deleteUpboRecord(page, entry) {
  const state = upboStateFor(page.streamer.id);
  if (!uiCan(state.canManage) || state.saving || !confirm(`“${entry.nickname} · ${entry.itemName}” 확정 기록을 삭제할까요?`)) return;
  state.saving = true; refreshUpboSection(page.streamer.id);
  try {
    await callUpbo({ action: 'deleteRecord', streamerId: page.streamer.id, recordId: entry.id });
    await loadUpboBoard(page.streamer.id); showToast('확정 기록을 삭제했어요.');
  } catch (error) { showToast(error.message || '확정 기록을 삭제하지 못했어요.'); }
  finally { state.saving = false; refreshUpboSection(page.streamer.id); }
}

function upboEditorField(labelText, tagName, attributes = {}) {
  const label = document.createElement('label'); label.className = 'profile-editor-field'; label.append(document.createTextNode(labelText));
  const field = document.createElement(tagName);
  Object.entries(attributes).forEach(([key, value]) => field.setAttribute(key, String(value)));
  label.append(field); return { label, field };
}
