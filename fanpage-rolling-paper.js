//  fanpage-rolling-paper.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageRollingPaper()으로 필요한 함수·값을 넘겨준다.
import { drainRollingPaperStickerMoveQueue } from './rolling-paper-sticker-moves.mjs?v=20261030-sticker-drag-queue';

let rollingPaperStates, $, createStreamerEditVerificationPrompt, uiCan, ensureAuthReady, hasRecognizedFanpageAccount, loadPublicFanPageFile, callRollingPaper, showToast, fanFileOrCall, DAY_MS, callGalleryUploadTarget, callGalleryUploadPrepare, callGalleryImageRegister, callGallery, requireFanLoginUi;
const app = {};
export function bindFanpageRollingPaper(deps) {
  ({ rollingPaperStates, $, createStreamerEditVerificationPrompt, uiCan, ensureAuthReady, hasRecognizedFanpageAccount, loadPublicFanPageFile, callRollingPaper, showToast, fanFileOrCall, DAY_MS, callGalleryUploadTarget, callGalleryUploadPrepare, callGalleryImageRegister, callGallery, requireFanLoginUi } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

export function rollingPaperStateFor(streamerId) {
  let state = rollingPaperStates.get(streamerId);
  if (!state) {
    state = {
      topics: [], topicsLoaded: false, topicsLoading: false, topicError: '', showTopicForm: false, creatingTopic: false,
      activeTopicId: '', composeTopicId: '', entriesByTopic: new Map(), loadedTopicIds: new Set(), loadingTopicId: '',
      entryError: '', canDelete: false, canManageTopics: false, submitting: false,
      galleryItems: null, galleryLoading: false, galleryError: '', galleryOpen: false, galleryHasMore: false,
      galleryNextOffset: 0, galleryTotalCount: 0, selectedGalleryImage: null,
      stickers: [], stickersLoaded: false, stickersLoading: false, stickerError: '', ownStickerId: '',
      canPlaceSticker: false, canManageStickers: false, stickerChoices: [], stickerPaletteOpen: false,
      selectedStickerEmoji: '', stickerPlacing: false, stickerActionMenuOpen: false,
      showHiddenStickers: false, selectedStickerMenuId: '', movingStickerId: '', draggingStickerId: '',
      stickerMoveOriginal: null,
      savingSticker: false, stickerMoveQueue: new Map(), stickerMovePromise: null,
    };
    rollingPaperStates.set(streamerId, state);
  }
  return state;
}

export function renderRollingPaperSection(page) {
  const streamerId = page.streamer.id;
  const state = rollingPaperStateFor(streamerId);
  const activeTopic = state.topics.find((topic) => topic.id === state.activeTopicId);
  const entries = state.entriesByTopic.get(state.activeTopicId) || [];
  const totalCount = state.topics.reduce((sum, topic) => sum + (Number(topic.count) || 0), 0);

  const section = document.createElement('section');
  section.className = 'rolling-paper-section content-card';
  section.id = 'rollingPaperSection';

  const heading = document.createElement('div'); heading.className = 'rolling-paper-heading';
  const headingCopy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'ROLLING PAPER';
  const title = document.createElement('h2'); title.textContent = activeTopic?.title || '롤링페이퍼';
  const subtitle = document.createElement('p'); subtitle.className = 'rolling-paper-subtitle';
  subtitle.textContent = activeTopic
    ? page.isStreamerOwner
      ? '팬들이 남긴 응원 메시지를 확인해 보세요.'
      : '닉네임은 선택 사항이에요. 비워 두면 익명으로 표시돼요.'
    : page.isStreamerOwner
      ? '주제를 선택해 팬들이 남긴 응원 메시지를 확인해 보세요.'
      : state.composeTopicId
        ? '카드 안에 바로 마음을 적어 등록해 보세요.'
        : '주제를 선택해 카드 안에서 응원 메시지를 남겨 보세요.';
  headingCopy.append(eyebrow, title, subtitle);
  const actions = document.createElement('div'); actions.className = 'rolling-paper-heading-actions';
  const count = document.createElement('span'); count.className = 'rolling-paper-count';
  count.textContent = `${(activeTopic ? Number(activeTopic.count) || 0 : totalCount).toLocaleString('ko-KR')}개`;
  const refresh = document.createElement('button'); refresh.type = 'button'; refresh.className = 'button rolling-paper-refresh';
  const loading = activeTopic ? state.loadingTopicId === activeTopic.id : state.topicsLoading;
  refresh.textContent = loading ? '불러오는 중…' : '↻ 새로고침';
  refresh.disabled = loading;
  refresh.addEventListener('click', () => {
    const tasks = [loadRollingPaperStickers(page, true)];
    tasks.push(activeTopic ? loadRollingPaperEntries(page, activeTopic.id, true) : loadRollingPaperTopics(page, true));
    void Promise.all(tasks);
  });
  actions.append(count);
  if (activeTopic && !page.isStreamerOwner) {
    const composerOpen = state.composeTopicId === activeTopic.id;
    const composeToggle = document.createElement('button'); composeToggle.type = 'button';
    composeToggle.className = 'button button-primary rolling-paper-topic-compose';
    composeToggle.textContent = composerOpen ? '작성 닫기' : '메시지 남기기';
    composeToggle.setAttribute('aria-expanded', String(composerOpen));
    composeToggle.addEventListener('click', () => {
      state.composeTopicId = composerOpen ? '' : activeTopic.id;
      state.entryError = '';
      state.selectedGalleryImage = null;
      refreshRollingPaperSection(streamerId);
      if (!composerOpen) requestAnimationFrame(() => $('rollingPaperSection')?.querySelector('textarea[name="message"]')?.focus({ preventScroll: true }));
    });
    actions.append(composeToggle);
  }
  const topicManagementPrompt = createStreamerEditVerificationPrompt(
    page, activeTopic ? `${activeTopic.title} 롤링페이퍼 주제` : '롤링페이퍼 주제 관리',
  );
  if (topicManagementPrompt) actions.append(topicManagementPrompt);
  if (activeTopic && activeTopic.id !== 'general' && page.isOwner && uiCan(state.canManageTopics)) {
    const deleteTopic = document.createElement('button'); deleteTopic.type = 'button';
    deleteTopic.className = 'button rolling-paper-topic-delete'; deleteTopic.textContent = '주제 삭제';
    deleteTopic.addEventListener('click', () => deleteRollingPaperTopic(page, activeTopic, deleteTopic));
    actions.append(deleteTopic);
  }
  actions.append(refresh);
  heading.append(headingCopy, actions);
  section.append(heading);
  section.append(renderRollingPaperStickerBoard(page, state));
  if (!state.stickersLoaded && !state.stickersLoading && !state.stickerError) void loadRollingPaperStickers(page);

  if (!activeTopic) {
    const status = document.createElement('p'); status.className = 'rolling-paper-status';
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    const loadingTopics = state.topicsLoading || (!state.topicsLoaded && !state.topicError);
    if (loadingTopics) { status.textContent = '롤링페이퍼 주제를 불러오고 있어요.'; status.classList.add('is-loading'); }
    else if (state.topicError) { status.textContent = state.topicError; status.classList.add('is-error'); }
    if (loadingTopics || state.topicError) section.append(status);
    const grid = document.createElement('div'); grid.className = 'rolling-paper-topic-grid';
    if (state.topicsLoaded && !state.topicsLoading && !state.topicError && !state.topics.length) {
      const empty = document.createElement('p'); empty.className = 'rolling-paper-empty';
      empty.textContent = '아직 주제가 없어요.'; grid.append(empty);
    }
    state.topics.forEach((topic, index) => {
      const isComposing = state.composeTopicId === topic.id;
      const card = document.createElement('article'); card.className = 'rolling-paper-topic-card';
      card.classList.toggle('is-composing', isComposing);
      const decoration = document.createElement('span'); decoration.className = 'rolling-paper-topic-decoration';
      decoration.setAttribute('aria-hidden', 'true'); decoration.textContent = ['✦', '♡', '✿'][index % 3];
      const topicTitle = document.createElement('strong'); topicTitle.className = 'rolling-paper-topic-title'; topicTitle.textContent = topic.title;
      const topicCount = document.createElement('span'); topicCount.className = 'rolling-paper-topic-count';
      topicCount.textContent = `메시지 ${Number(topic.count || 0).toLocaleString('ko-KR')}개`;
      const cardHeading = document.createElement('div'); cardHeading.className = 'rolling-paper-topic-card-heading';
      cardHeading.append(decoration, topicTitle, topicCount);
      const cardActions = document.createElement('div'); cardActions.className = 'rolling-paper-topic-card-actions';
      if (!page.isStreamerOwner) {
        const composeToggle = document.createElement('button'); composeToggle.type = 'button';
        composeToggle.className = 'button button-primary rolling-paper-topic-compose';
        composeToggle.textContent = isComposing ? '작성 닫기' : '메시지 바로 남기기';
        composeToggle.setAttribute('aria-expanded', String(isComposing));
        composeToggle.addEventListener('click', () => {
          state.composeTopicId = isComposing ? '' : topic.id;
          state.entryError = '';
          state.selectedGalleryImage = null;
          refreshRollingPaperSection(streamerId);
          if (!isComposing) requestAnimationFrame(() => $('rollingPaperSection')?.querySelector('textarea[name="message"]')?.focus({ preventScroll: true }));
        });
        cardActions.append(composeToggle);
      }
      const topicEditPrompt = createStreamerEditVerificationPrompt(page, `${topic.title} 롤링페이퍼 주제`);
      if (topicEditPrompt) cardActions.append(topicEditPrompt);
      if (topic.id !== 'general' && page.isOwner && uiCan(state.canManageTopics)) {
        const deleteTopic = document.createElement('button'); deleteTopic.type = 'button';
        deleteTopic.className = 'button rolling-paper-topic-delete'; deleteTopic.textContent = '주제 삭제';
        deleteTopic.addEventListener('click', () => deleteRollingPaperTopic(page, topic, deleteTopic));
        cardActions.append(deleteTopic);
      }
      const viewEntries = document.createElement('button'); viewEntries.type = 'button';
      viewEntries.className = 'button rolling-paper-topic-view'; viewEntries.textContent = '메시지 보기';
      viewEntries.setAttribute('aria-label', '받은 메시지 보기');
      viewEntries.addEventListener('click', () => {
        state.activeTopicId = topic.id;
        state.composeTopicId = '';
        state.entryError = '';
        state.selectedGalleryImage = null;
        state.galleryOpen = false;
        refreshRollingPaperSection(streamerId);
        void loadRollingPaperEntries(page, topic.id);
      });
      cardActions.append(viewEntries);
      card.append(cardHeading, cardActions);
      if (isComposing && !page.isStreamerOwner) {
        card.append(createRollingPaperComposer(page, topic.id, cardActions));
        if (state.entryError) {
          const composerError = document.createElement('p'); composerError.className = 'rolling-paper-status is-error';
          composerError.setAttribute('role', 'status'); composerError.textContent = state.entryError; card.append(composerError);
        }
      }
      grid.append(card);
    });
    if (page.isOwner) {
      const addCard = document.createElement('article');
      addCard.className = 'rolling-paper-topic-card rolling-paper-topic-add-card';
      if (state.showTopicForm) {
        addCard.classList.add('is-topic-form-open');
        const addTitle = document.createElement('strong');
        addTitle.className = 'rolling-paper-topic-title'; addTitle.textContent = '새 주제 만들기';
        const topicForm = document.createElement('form'); topicForm.className = 'rolling-paper-topic-form rolling-paper-topic-add-form';
        const topicTitle = document.createElement('input'); topicTitle.id = 'rollingPaperTopicTitle'; topicTitle.name = 'title';
        topicTitle.type = 'text'; topicTitle.maxLength = 32; topicTitle.required = true;
        topicTitle.placeholder = '예: 100일 롤링페이퍼, 생일 축하'; topicTitle.setAttribute('aria-label', '새 롤링페이퍼 주제');
        topicTitle.disabled = state.creatingTopic;
        const formActions = document.createElement('div'); formActions.className = 'rolling-paper-topic-add-form-actions';
        const topicSubmit = document.createElement('button'); topicSubmit.type = 'submit';
        topicSubmit.className = 'button button-primary'; topicSubmit.textContent = state.creatingTopic ? '만드는 중…' : '주제 페이지 만들기';
        topicSubmit.disabled = state.creatingTopic;
        const cancelTopic = document.createElement('button'); cancelTopic.type = 'button';
        cancelTopic.className = 'button rolling-paper-topic-add-cancel'; cancelTopic.textContent = '취소';
        cancelTopic.disabled = state.creatingTopic;
        cancelTopic.addEventListener('click', () => {
          state.showTopicForm = false; state.topicError = '';
          refreshRollingPaperSection(streamerId);
        });
        formActions.append(topicSubmit, cancelTopic);
        topicForm.append(topicTitle, formActions);
        topicForm.addEventListener('submit', (event) => {
          event.preventDefault();
          if (topicForm.reportValidity() && !topicSubmit.disabled) createRollingPaperTopic(page, topicTitle, topicSubmit);
        });
        addCard.append(addTitle, topicForm);
      } else {
        const addTopic = document.createElement('button'); addTopic.type = 'button';
        addTopic.className = 'button button-primary rolling-paper-topic-add-card-button'; addTopic.textContent = '+ 주제 추가';
        addTopic.setAttribute('aria-label', '새 롤링페이퍼 주제 추가');
        addTopic.addEventListener('click', () => {
          state.showTopicForm = true; state.topicError = '';
          refreshRollingPaperSection(streamerId);
          requestAnimationFrame(() => $('rollingPaperTopicTitle')?.focus());
        });
        addCard.append(addTopic);
      }
      grid.append(addCard);
    }
    section.append(grid);
    return section;
  }

  const back = document.createElement('button'); back.type = 'button'; back.className = 'button rolling-paper-back';
  back.textContent = '← 주제 목록'; back.addEventListener('click', () => {
    state.activeTopicId = '';
    state.entryError = '';
    refreshRollingPaperSection(streamerId);
  });
  section.insertBefore(back, heading);

  if (!page.isStreamerOwner && state.composeTopicId === activeTopic.id) {
    section.append(createRollingPaperComposer(page, activeTopic.id, null, true));
  }

  const status = document.createElement('p'); status.className = 'rolling-paper-status';
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  if (state.loadingTopicId === activeTopic.id) { status.textContent = '롤링페이퍼를 불러오고 있어요.'; status.classList.add('is-loading'); }
  else if (state.entryError) { status.textContent = state.entryError; status.classList.add('is-error'); }
  if (state.loadingTopicId === activeTopic.id || state.entryError) section.append(status);

  const list = document.createElement('div'); list.className = 'rolling-paper-list';
  if (state.loadingTopicId !== activeTopic.id && !state.entryError && !entries.length) {
    const empty = document.createElement('p'); empty.className = 'rolling-paper-empty';
    empty.textContent = page.isStreamerOwner ? '아직 메시지가 없어요.' : '아직 메시지가 없어요. 첫 번째로 마음을 남겨 보세요.'; list.append(empty);
  } else if (state.loadingTopicId !== activeTopic.id && entries.length) {
    entries.forEach((entry) => {
      const item = document.createElement('article'); item.className = 'rolling-paper-entry';
      const itemHeading = document.createElement('div'); itemHeading.className = 'rolling-paper-entry-heading';
      const author = document.createElement('strong'); author.className = 'rolling-paper-entry-author';
      author.textContent = `✦ ${entry.nickname || '익명'}`;
      const date = document.createElement('time'); date.className = 'rolling-paper-entry-date';
      date.dateTime = new Date(entry.createdAt).toISOString();
      date.textContent = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' }).format(entry.createdAt);
      itemHeading.append(author, date);
      if (state.canDelete) {
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button rolling-paper-delete';
        remove.textContent = '삭제'; remove.setAttribute('aria-label', '롤링페이퍼 메시지 삭제');
        remove.addEventListener('click', () => deleteRollingPaperEntry(page, activeTopic.id, entry, remove)); itemHeading.append(remove);
      }
      const entryEditPrompt = createStreamerEditVerificationPrompt(page, '응원 메시지');
      if (entryEditPrompt) itemHeading.append(entryEditPrompt);
      if (entry.galleryImage?.url) {
        const galleryFrame = document.createElement('div'); galleryFrame.className = 'rolling-paper-entry-polaroid';
        const galleryImage = document.createElement('img'); galleryImage.className = 'rolling-paper-entry-image';
        galleryImage.src = entry.galleryImage.url; galleryImage.alt = '스트리머 갤러리에서 선택한 이미지';
        galleryImage.loading = 'lazy'; galleryFrame.append(galleryImage); item.append(galleryFrame);
      }
      item.append(itemHeading);
      if (entry.content) {
        const content = document.createElement('p'); content.className = 'rolling-paper-entry-content'; content.textContent = entry.content; item.append(content);
      }
      list.append(item);
    });
  }
  section.append(list);
  if (!state.loadedTopicIds.has(activeTopic.id) && state.loadingTopicId !== activeTopic.id) void loadRollingPaperEntries(page, activeTopic.id);
  return section;
}

export function rollingPaperStickerHiddenKey(streamerId) {
  return `streamerFanPageRollingPaperStickersHidden:${streamerId}`;
}

export function rollingPaperStickersAreHidden(streamerId) {
  try { return localStorage.getItem(rollingPaperStickerHiddenKey(streamerId)) === '1'; } catch (_) { return false; }
}

export function rollingPaperHiddenStickerIds(streamerId) {
  try {
    const value = JSON.parse(localStorage.getItem(`streamerFanPageRollingPaperHiddenStickerIds:${streamerId}`) || '[]');
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)).slice(0, 250) : []);
  } catch (_) { return new Set(); }
}

export function saveRollingPaperHiddenStickerIds(streamerId, ids) {
  try { localStorage.setItem(`streamerFanPageRollingPaperHiddenStickerIds:${streamerId}`, JSON.stringify([...ids].slice(0, 250))); } catch (_) { /* Keep the board usable when browser storage is unavailable. */ }
}

function rollingPaperStickerPosition(board, clientX, clientY) {
  const bounds = board.getBoundingClientRect();
  const x = Math.max(4, Math.min(96, ((clientX - bounds.left) / Math.max(1, bounds.width)) * 100));
  const y = Math.max(4, Math.min(96, ((clientY - bounds.top) / Math.max(1, bounds.height)) * 100));
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}

export function cancelRollingPaperStickerMove(page, stickerId) {
  const state = rollingPaperStateFor(page.streamer.id);
  const original = state.stickerMoveOriginal;
  const sticker = state.stickers.find((item) => item.id === stickerId);
  if (original && original.id === stickerId && sticker) {
    sticker.x = original.x; sticker.y = original.y;
  }
  state.stickerMoveOriginal = null;
  state.movingStickerId = ''; state.draggingStickerId = '';
  refreshRollingPaperSection(page.streamer.id);
}

function renderRollingPaperStickerBoard(page, state) {
  const streamerId = page.streamer.id;
  const section = document.createElement('section'); section.className = 'rolling-paper-sticker-panel';
  const toolbar = document.createElement('div'); toolbar.className = 'rolling-paper-sticker-toolbar';
  const summary = document.createElement('div'); summary.className = 'rolling-paper-sticker-summary';
  const title = document.createElement('strong'); title.textContent = '응원 스티커';
  const count = document.createElement('span');
  count.textContent = state.stickersLoading && !state.stickersLoaded ? '불러오는 중' : `${state.stickers.length}개`;
  summary.append(title, count); toolbar.append(summary);
  const stickerEditPrompt = createStreamerEditVerificationPrompt(page, '응원 스티커 위치');
  if (stickerEditPrompt) toolbar.append(stickerEditPrompt);
  const hidden = rollingPaperStickersAreHidden(streamerId);
  const storedHiddenStickerIds = rollingPaperHiddenStickerIds(streamerId);
  const availableStickerIds = new Set(state.stickers.map((sticker) => sticker.id));
  const hiddenStickerIds = new Set([...storedHiddenStickerIds].filter((id) => availableStickerIds.has(id)));
  if (state.stickerPlacing) {
    const placementHint = document.createElement('p'); placementHint.className = 'rolling-paper-sticker-hint is-floating';
    placementHint.textContent = `${state.selectedStickerEmoji} 붙일 위치를 화면에서 누르세요. 취소는 오른쪽 스티커 버튼에서 할 수 있어요.`;
    section.append(placementHint);
  } else if (state.movingStickerId) {
    const moveHint = document.createElement('p'); moveHint.className = 'rolling-paper-sticker-hint is-floating';
    moveHint.textContent = '노란 테두리 스티커를 드래그하세요. 취소하려면 Esc를 누르세요.';
    section.append(moveHint);
  } else if (state.showHiddenStickers && hiddenStickerIds.size) {
    const restoreHint = document.createElement('p'); restoreHint.className = 'rolling-paper-sticker-hint is-floating';
    restoreHint.textContent = '흐리게 표시된 숨김 스티커를 누르고 “다시 표시”를 선택하세요.';
    section.append(restoreHint);
  }
  if (state.stickerError) {
    const error = document.createElement('p'); error.className = 'rolling-paper-sticker-hint is-error'; error.textContent = state.stickerError;
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button rolling-paper-sticker-action';
    retry.textContent = '다시 불러오기'; retry.disabled = state.stickersLoading;
    retry.addEventListener('click', () => { void loadRollingPaperStickers(page, true); });
    section.append(error, retry);
  }

  const board = document.createElement('div'); board.className = 'rolling-paper-sticker-board';
  board.setAttribute('role', 'group'); board.setAttribute('aria-label', '응원 스티커 보드');
  board.classList.toggle('is-hidden', hidden);
  board.classList.toggle('is-placing', state.stickerPlacing);
  if (!hidden) {
    const liveBoardBounds = $('rollingPaperSection')?.querySelector('.rolling-paper-sticker-board')?.getBoundingClientRect();
    state.stickers.forEach((sticker) => {
      const hiddenForViewer = hiddenStickerIds.has(sticker.id);
      if (hiddenForViewer && !state.showHiddenStickers) return;
      const item = document.createElement('div'); item.className = 'rolling-paper-sticker';
      const canMove = uiCan(state.canManageStickers) && state.movingStickerId === sticker.id;
      const menuOpen = state.selectedStickerMenuId === sticker.id;
      item.classList.toggle('is-movable', canMove);
      item.classList.toggle('is-menu-open', menuOpen);
      item.classList.toggle('is-viewer-hidden', hiddenForViewer);
      item.classList.toggle('is-own', sticker.id === state.ownStickerId);
      item.classList.toggle('is-dragging', sticker.id === state.draggingStickerId);
      item.dataset.stickerId = sticker.id;
      item.style.left = `${sticker.x}%`; item.style.top = `${sticker.y}%`;
      const menuCenterX = liveBoardBounds ? liveBoardBounds.left + liveBoardBounds.width * sticker.x / 100 : window.innerWidth / 2;
      const menuCenterY = liveBoardBounds ? liveBoardBounds.top + liveBoardBounds.height * sticker.y / 100 : window.innerHeight / 2;
      const menuWidth = Math.max(120, Math.min(190, window.innerWidth - 28));
      const menuActionCount = 1 + (uiCan(state.canManageStickers) ? 1 : 0)
        + (uiCan(state.canManageStickers) || sticker.id === state.ownStickerId ? 1 : 0);
      const menuHeight = menuActionCount * 43 + 14;
      item.dataset.menuSide = menuCenterX + 28 + menuWidth > window.innerWidth - 8 ? 'left' : 'right';
      const menuWouldOverflowBottom = menuCenterY + 35 + menuHeight > window.innerHeight - 8;
      const menuWouldOverflowTop = menuCenterY - 35 - menuHeight < 8;
      item.dataset.menuVertical = menuWouldOverflowBottom && !menuWouldOverflowTop ? 'above' : 'below';
      const trigger = document.createElement('button'); trigger.type = 'button';
      trigger.className = 'rolling-paper-sticker-trigger'; trigger.textContent = sticker.emoji;
      trigger.setAttribute('aria-label', `${sticker.emoji} 응원 스티커 메뉴 열기${sticker.id === state.ownStickerId ? ', 내가 붙인 스티커' : ''}${hiddenForViewer ? ', 내 화면에서 숨김' : ''}`);
      trigger.setAttribute('aria-haspopup', 'menu'); trigger.setAttribute('aria-expanded', String(menuOpen));
      trigger.title = canMove ? '드래그해 위치를 옮기세요. 취소하려면 Esc를 누르세요.' : '스티커 작업 보기';
      item.append(trigger);
      const contextMenu = document.createElement('div'); contextMenu.className = 'rolling-paper-sticker-context-menu';
      contextMenu.setAttribute('role', 'menu'); contextMenu.setAttribute('aria-label', '스티커 작업');
      contextMenu.hidden = !menuOpen;
      const addContextAction = (label, action, primary = false) => {
        const button = document.createElement('button'); button.type = 'button';
        button.className = `rolling-paper-sticker-context-action${primary ? ' is-primary' : ''}`;
        button.setAttribute('role', 'menuitem'); button.textContent = label;
        button.disabled = state.savingSticker;
        button.addEventListener('click', (event) => { event.stopPropagation(); action(button); });
        contextMenu.append(button);
      };
      addContextAction(hiddenForViewer ? '다시 표시' : '내 화면에서 숨기기', () => {
        const updated = rollingPaperHiddenStickerIds(streamerId);
        if (hiddenForViewer) updated.delete(sticker.id); else updated.add(sticker.id);
        saveRollingPaperHiddenStickerIds(streamerId, updated);
        state.selectedStickerMenuId = '';
        if (hiddenForViewer && !updated.size) state.showHiddenStickers = false;
        refreshRollingPaperSection(streamerId);
      });
      if (uiCan(state.canManageStickers)) {
        if (canMove) {
          addContextAction('이동 취소', () => cancelRollingPaperStickerMove(page, sticker.id));
        } else {
          addContextAction('위치 옮기기', () => {
            state.movingStickerId = sticker.id;
            state.stickerMoveOriginal = { id: sticker.id, x: sticker.x, y: sticker.y };
            state.selectedStickerMenuId = ''; state.showHiddenStickers = false;
            refreshRollingPaperSection(streamerId);
          }, true);
        }
      }
      if (uiCan(state.canManageStickers) || sticker.id === state.ownStickerId) {
        addContextAction(sticker.id === state.ownStickerId ? '내 스티커 떼기' : '스티커 삭제', (button) => {
          state.selectedStickerMenuId = '';
          void deleteRollingPaperStickerFromBoard(page, sticker.id, button);
        });
      }
      item.append(contextMenu);
      trigger.addEventListener('click', (event) => {
        event.stopPropagation();
        if (state.stickerPlacing && !state.savingSticker) {
          const position = rollingPaperStickerPosition(board, event.clientX, event.clientY);
          state.selectedStickerMenuId = '';
          void addRollingPaperStickerToBoard(page, state.selectedStickerEmoji, position);
          return;
        }
        if (state.draggingStickerId === sticker.id || trigger.dataset.dragMoved === '1') {
          trigger.dataset.dragMoved = '0'; return;
        }
        state.selectedStickerMenuId = menuOpen ? '' : sticker.id;
        state.stickerActionMenuOpen = false;
        refreshRollingPaperSection(streamerId);
      });
      if (canMove) {
        trigger.addEventListener('pointerdown', (event) => {
          if (state.savingSticker && !state.stickerMovePromise) return;
          event.preventDefault();
          try { trigger.setPointerCapture(event.pointerId); } catch (_) { /* pointer capture may not be available */ }
          state.draggingStickerId = sticker.id;
          trigger.dataset.pointerId = String(event.pointerId);
          trigger.dataset.dragMoved = '0';
          item.classList.add('is-dragging');
        });
        trigger.addEventListener('pointermove', (event) => {
          if (state.draggingStickerId !== sticker.id || trigger.dataset.pointerId !== String(event.pointerId)) return;
          const position = rollingPaperStickerPosition(board, event.clientX, event.clientY);
          if (Math.abs(position.x - sticker.x) + Math.abs(position.y - sticker.y) > 0.2) trigger.dataset.dragMoved = '1';
          sticker.x = position.x; sticker.y = position.y;
          item.style.left = `${position.x}%`; item.style.top = `${position.y}%`;
        });
        const finishDrag = (event) => {
          if (state.draggingStickerId !== sticker.id || trigger.dataset.pointerId !== String(event.pointerId)) return;
          if (event.type === 'pointerup') {
            const bounds = board.getBoundingClientRect();
            const droppedInside = event.clientX >= bounds.left && event.clientX <= bounds.right
              && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
            if (!droppedInside) {
              try { if (trigger.hasPointerCapture(event.pointerId)) trigger.releasePointerCapture(event.pointerId); } catch (_) { /* capture may already be released */ }
              cancelRollingPaperStickerMove(page, sticker.id);
              return;
            }
            const position = rollingPaperStickerPosition(board, event.clientX, event.clientY);
            if (Math.abs(position.x - sticker.x) + Math.abs(position.y - sticker.y) > 0.2) trigger.dataset.dragMoved = '1';
            sticker.x = position.x; sticker.y = position.y;
            item.style.left = `${position.x}%`; item.style.top = `${position.y}%`;
          } else {
            try { if (trigger.hasPointerCapture(event.pointerId)) trigger.releasePointerCapture(event.pointerId); } catch (_) { /* capture may already be released */ }
            cancelRollingPaperStickerMove(page, sticker.id);
            return;
          }
          const moved = trigger.dataset.dragMoved === '1';
          state.draggingStickerId = '';
          try { if (trigger.hasPointerCapture(event.pointerId)) trigger.releasePointerCapture(event.pointerId); } catch (_) { /* capture may already be released */ }
          item.classList.remove('is-dragging');
          if (moved) void moveRollingPaperStickerOnBoard(page, sticker, item);
          else cancelRollingPaperStickerMove(page, sticker.id);
        };
        trigger.addEventListener('pointerup', finishDrag);
        trigger.addEventListener('pointercancel', finishDrag);
        trigger.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') {
            event.preventDefault(); cancelRollingPaperStickerMove(page, sticker.id); return;
          }
          if (state.savingSticker && !state.stickerMovePromise) return;
          const step = event.shiftKey ? 5 : 1;
          const next = { x: sticker.x, y: sticker.y };
          if (event.key === 'ArrowLeft') next.x -= step;
          else if (event.key === 'ArrowRight') next.x += step;
          else if (event.key === 'ArrowUp') next.y -= step;
          else if (event.key === 'ArrowDown') next.y += step;
          else return;
          event.preventDefault();
          if (!state.stickerMoveOriginal) state.stickerMoveOriginal = { id: sticker.id, x: sticker.x, y: sticker.y };
          sticker.x = Math.max(4, Math.min(96, next.x)); sticker.y = Math.max(4, Math.min(96, next.y));
          void moveRollingPaperStickerOnBoard(page, sticker, item);
        });
      }
      board.append(item);
    });
  }
  board.addEventListener('click', (event) => {
    if (!state.stickerPlacing || state.savingSticker) return;
    if (event.target.closest('.rolling-paper-sticker')) return;
    const position = rollingPaperStickerPosition(board, event.clientX, event.clientY);
    void addRollingPaperStickerToBoard(page, state.selectedStickerEmoji, position);
  });
  section.append(board);
  return section;
}

export async function loadRollingPaperStickers(page, force = false) {
  const streamerId = page.streamer.id;
  const state = rollingPaperStateFor(streamerId);
  if (state.stickersLoading || (state.stickersLoaded && !force)) return;
  state.stickersLoading = true; state.stickerError = '';
  refreshRollingPaperSection(streamerId);
  try {
    // 로그인하지 않은 방문자(익명)는 붙일 수 없으니 공개 목록 파일만 읽는다. 로그인·관리 계정은 서버에서 내 스티커 여부까지 받는다.
    await ensureAuthReady().catch(() => null);
    const viewerIsAnonymous = !hasRecognizedFanpageAccount();
    const shared = !force && viewerIsAnonymous && !page.canManage ? await loadPublicFanPageFile(streamerId, 'stickers', 10 * 60 * 1000) : null;
    const result = shared
      ? { stickers: shared.stickers, ownStickerId: '', canPlace: false, canManage: false, stickerChoices: shared.stickerChoices }
      : (await callRollingPaper({ action: 'list-stickers', streamerId })).data;
    state.stickers = Array.isArray(result.stickers) ? result.stickers : [];
    state.ownStickerId = typeof result.ownStickerId === 'string' ? result.ownStickerId : '';
    state.canPlaceSticker = result.canPlace === true;
    state.canManageStickers = result.canManage === true;
    state.stickerChoices = Array.isArray(result.stickerChoices) ? result.stickerChoices : [];
    state.stickersLoaded = true;
  } catch (error) {
    state.stickerError = error.message || '응원 스티커를 불러오지 못했어요.';
  } finally {
    state.stickersLoading = false;
    refreshRollingPaperSection(streamerId);
  }
}

async function addRollingPaperStickerToBoard(page, emoji, position) {
  const state = rollingPaperStateFor(page.streamer.id);
  if (state.savingSticker || !state.canPlaceSticker || !emoji) return;
  state.savingSticker = true; state.stickerError = '';
  refreshRollingPaperSection(page.streamer.id);
  try {
    const result = (await callRollingPaper({ action: 'add-sticker', streamerId: page.streamer.id, emoji, ...position })).data;
    state.stickers = Array.isArray(result.stickers) ? result.stickers : state.stickers;
    state.ownStickerId = result.ownStickerId || '';
    state.canPlaceSticker = result.canPlace === true;
    state.stickerPlacing = false; state.selectedStickerEmoji = ''; state.stickerPaletteOpen = false;
    state.stickersLoaded = true;
    showToast('응원 스티커를 붙였어요.');
  } catch (error) {
    state.stickerError = error.message || '스티커를 붙이지 못했어요.';
  } finally {
    state.savingSticker = false;
    refreshRollingPaperSection(page.streamer.id);
  }
}

async function moveRollingPaperStickerOnBoard(page, sticker, item) {
  const state = rollingPaperStateFor(page.streamer.id);
  if (!uiCan(state.canManageStickers) || (state.savingSticker && !state.stickerMovePromise)) return;
  state.stickerMoveQueue.set(sticker.id, { x: sticker.x, y: sticker.y });
  if (state.stickerMovePromise) return state.stickerMovePromise;

  state.savingSticker = true; state.stickerError = '';
  state.stickerMovePromise = (async () => {
    let latestResult = null;
    let reloadAfterFailure = false;
    let failureMessage = '';
    try {
      latestResult = await drainRollingPaperStickerMoveQueue(state.stickerMoveQueue, async (stickerId, position) => {
        const response = (await callRollingPaper({
          action: 'move-sticker', streamerId: page.streamer.id, stickerId, ...position,
        })).data;
        if (Array.isArray(response.stickers)) latestResult = response;
        return response;
      });
      state.stickers = Array.isArray(latestResult?.stickers) ? latestResult.stickers : state.stickers;
      showToast('스티커 위치를 옮겼어요.');
    } catch (error) {
      state.stickerMoveQueue.clear();
      failureMessage = error.message || '스티커를 옮기지 못했어요.';
      state.stickerError = failureMessage;
      reloadAfterFailure = true;
    } finally {
      state.savingSticker = false;
      state.stickerMovePromise = null;
      state.movingStickerId = '';
      state.stickerMoveOriginal = null;
      if (item) item.classList.remove('is-dragging');
      refreshRollingPaperSection(page.streamer.id);
      if (reloadAfterFailure) {
        void loadRollingPaperStickers(page, true).then(() => {
          state.stickerError = failureMessage;
          refreshRollingPaperSection(page.streamer.id);
        });
      }
    }
  })();
  refreshRollingPaperSection(page.streamer.id);
  return state.stickerMovePromise;
}

async function deleteRollingPaperStickerFromBoard(page, stickerId, button) {
  const state = rollingPaperStateFor(page.streamer.id);
  if (state.savingSticker || !confirm('이 스티커를 롤링페이퍼에서 뗄까요?')) return;
  state.savingSticker = true; state.stickerError = '';
  if (button) button.disabled = true;
  try {
    const result = (await callRollingPaper({ action: 'delete-sticker', streamerId: page.streamer.id, stickerId })).data;
    state.stickers = Array.isArray(result.stickers) ? result.stickers : [];
    state.ownStickerId = result.ownStickerId || '';
    state.canPlaceSticker = result.canPlace === true;
    showToast('스티커를 뗐어요.');
  } catch (error) {
    state.stickerError = error.message || '스티커를 떼지 못했어요.';
  } finally {
    state.savingSticker = false;
    refreshRollingPaperSection(page.streamer.id);
  }
}

function createRollingPaperComposer(page, topicId, imageActionSlot = null, isDetail = false) {
  const streamerId = page.streamer.id;
  const state = rollingPaperStateFor(streamerId);
  const form = document.createElement('form'); form.className = `rolling-paper-form${isDetail ? ' rolling-paper-form-detail' : ''}`;
  form.classList.toggle('has-gallery-picker', isDetail && state.galleryOpen);
  const galleryActions = document.createElement('div'); galleryActions.className = 'rolling-paper-image-actions';
  const chooseImage = document.createElement('button'); chooseImage.type = 'button';
  chooseImage.className = 'button rolling-paper-image-picker-toggle';
  chooseImage.textContent = state.galleryOpen ? '갤러리 닫기' : '▧ 갤러리 첨부';
  chooseImage.setAttribute('aria-label', state.galleryOpen ? '갤러리 닫기' : '갤러리 이미지 넣기');
  chooseImage.disabled = state.submitting;
  chooseImage.addEventListener('click', () => {
    state.galleryOpen = !state.galleryOpen;
    refreshRollingPaperSection(streamerId);
    if (state.galleryOpen && !state.galleryItems && !state.galleryLoading) void loadRollingPaperGallery(page);
  });
  if (imageActionSlot) imageActionSlot.append(chooseImage);
  else galleryActions.append(chooseImage);
  if (state.selectedGalleryImage) {
    const selected = document.createElement('div'); selected.className = 'rolling-paper-selected-image';
    const preview = document.createElement('img'); preview.src = state.selectedGalleryImage.thumbUrl; preview.alt = '선택한 갤러리 이미지';
    const selectedLabel = document.createElement('span'); selectedLabel.textContent = '이미지를 메시지에 함께 올려요.';
    const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'button'; clear.textContent = '제거';
    clear.addEventListener('click', () => { state.selectedGalleryImage = null; refreshRollingPaperSection(streamerId); });
    selected.append(preview, selectedLabel, clear); form.append(selected);
  }
  if (!imageActionSlot) form.append(galleryActions);

  if (state.galleryOpen) {
    const picker = document.createElement('div'); picker.className = 'rolling-paper-gallery-picker';
    if (state.galleryLoading && !state.galleryItems?.length) {
      const pickerStatus = document.createElement('p'); pickerStatus.className = 'rolling-paper-status loading-bar';
      pickerStatus.textContent = '갤러리 이미지를 불러오고 있어요.'; picker.append(pickerStatus);
    }
    if (state.galleryError) {
      const pickerError = document.createElement('p'); pickerError.className = 'rolling-paper-status is-error'; pickerError.textContent = state.galleryError;
      const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button'; retry.textContent = '다시 불러오기';
      retry.addEventListener('click', () => loadRollingPaperGallery(page, !!state.galleryItems?.length)); picker.append(pickerError, retry);
    } else if (!state.galleryItems?.length && !state.galleryLoading) {
      const emptyGallery = document.createElement('p'); emptyGallery.className = 'rolling-paper-status';
      emptyGallery.textContent = '선택할 수 있는 공개 갤러리 이미지가 없어요.'; picker.append(emptyGallery);
    }
    if (state.galleryItems?.length) {
      const galleryGrid = document.createElement('div'); galleryGrid.className = 'rolling-paper-gallery-grid';
      state.galleryItems.forEach((image) => {
        const imageButton = document.createElement('button'); imageButton.type = 'button'; imageButton.className = 'rolling-paper-gallery-image';
        const isSelected = state.selectedGalleryImage?.id === image.id;
        imageButton.classList.toggle('is-selected', isSelected); imageButton.setAttribute('aria-pressed', String(isSelected));
        imageButton.setAttribute('aria-label', `${image.categoryLabel || '갤러리'} 이미지 선택`);
        const thumbnail = document.createElement('img'); thumbnail.src = image.thumbUrl; thumbnail.alt = ''; thumbnail.loading = 'lazy';
        imageButton.append(thumbnail);
        imageButton.addEventListener('click', () => {
          state.selectedGalleryImage = { id: image.id, thumbUrl: image.thumbUrl };
          state.galleryOpen = false;
          refreshRollingPaperSection(streamerId);
        });
        galleryGrid.append(imageButton);
      });
      picker.append(galleryGrid);
    }
    if (state.galleryHasMore && !state.galleryError) {
      const more = document.createElement('button'); more.type = 'button'; more.className = 'button rolling-paper-gallery-more';
      const remaining = Math.max(0, state.galleryTotalCount - (state.galleryItems?.length || 0));
      more.textContent = state.galleryLoading ? '불러오는 중…' : `갤러리 이미지 더 보기 (${remaining.toLocaleString('ko-KR')}개 남음)`;
      more.disabled = state.galleryLoading;
      more.addEventListener('click', () => loadRollingPaperGallery(page, true)); picker.append(more);
    }
    form.append(picker);
  }

  const nicknameInput = document.createElement('input'); nicknameInput.type = 'text'; nicknameInput.name = 'nickname';
  nicknameInput.className = 'rolling-paper-nickname'; nicknameInput.maxLength = 20;
  nicknameInput.placeholder = '닉네임 (선택 · 비워 두면 익명)'; nicknameInput.setAttribute('aria-label', '닉네임 (선택)');
  nicknameInput.autocomplete = 'off'; nicknameInput.disabled = state.submitting;
  const textarea = document.createElement('textarea'); textarea.name = 'message'; textarea.maxLength = 300;
  textarea.rows = 3; textarea.setAttribute('aria-label', '롤링페이퍼 메시지');
  textarea.placeholder = state.selectedGalleryImage ? '이미지와 함께 전할 말을 적어 주세요. (선택)' : '응원이나 전하고 싶은 마음을 적어 주세요.';
  textarea.disabled = state.submitting;
  textarea.addEventListener('input', () => resizeRollingPaperTextarea(textarea));
  const formFooter = document.createElement('div'); formFooter.className = 'rolling-paper-form-footer';
  const note = document.createElement('small'); note.className = 'rolling-paper-note';
  note.textContent = '로그인한 팬만 남길 수 있어요. 닉네임은 입력하면 공개되고, 비워 두면 익명으로 표시돼요. 글은 최대 300자, 하루 최대 5개까지 남길 수 있어요.';
  const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'button button-primary';
  const needsLogin = !page.canManage && !hasRecognizedFanpageAccount();
  submit.textContent = state.submitting ? '등록 중…' : needsLogin ? '로그인하고 메시지 남기기' : '메시지 남기기'; submit.disabled = state.submitting;
  submit.dataset.fanLoginLabel = '메시지 남기기';
  formFooter.append(note, submit); form.append(nicknameInput, textarea, formFooter);
  resizeRollingPaperTextarea(textarea);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!textarea.value.trim() && !state.selectedGalleryImage) {
      textarea.setCustomValidity('메시지를 적거나 갤러리 이미지를 선택해 주세요.');
      textarea.reportValidity(); textarea.addEventListener('input', () => textarea.setCustomValidity(''), { once: true });
      return;
    }
    if (!submit.disabled) addRollingPaperEntry(page, nicknameInput, textarea, submit, topicId);
  });
  return form;
}

function resizeRollingPaperTextarea(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.max(textarea.scrollHeight, 88)}px`;
}

export async function loadRollingPaperTopics(page, force = false) {
  const streamerId = page.streamer.id;
  const state = rollingPaperStateFor(streamerId);
  if (state.topicsLoading || (state.topicsLoaded && !force)) return;
  state.topicsLoading = true; state.topicError = '';
  refreshRollingPaperSection(streamerId);
  try {
    const result = (await fanFileOrCall(streamerId, 'rolling-topics', DAY_MS,
      (file) => Array.isArray(file.topics) && { topics: file.topics, canDelete: false, canManageTopics: false },
      () => callRollingPaper({ action: 'list-topics', streamerId }))).data;
    state.topics = Array.isArray(result.topics) ? result.topics : [];
    state.canDelete = result.canDelete === true;
    state.canManageTopics = result.canManageTopics === true;
    state.topicsLoaded = true;
  } catch (error) {
    state.topicError = error.message || '롤링페이퍼 주제를 불러오지 못했어요.';
  } finally {
    state.topicsLoading = false;
    rollingPaperStates.set(streamerId, state);
    refreshRollingPaperSection(streamerId);
  }
}

async function loadRollingPaperEntries(page, topicId, force = false) {
  const streamerId = page.streamer.id;
  const state = rollingPaperStateFor(streamerId);
  if (state.loadingTopicId || (state.loadedTopicIds.has(topicId) && !force)) return;
  state.loadingTopicId = topicId; state.entryError = '';
  refreshRollingPaperSection(streamerId);
  try {
    const result = (await fanFileOrCall(streamerId, `rolling-t-${topicId}`, DAY_MS,
      (file) => file.rolling && { ...file.rolling, canDelete: false },
      () => callRollingPaper({ action: 'list', streamerId, topicId }))).data;
    state.entriesByTopic.set(topicId, Array.isArray(result.items) ? result.items : []);
    state.loadedTopicIds.add(topicId);
    state.topics = Array.isArray(result.topics) ? result.topics : state.topics;
    state.canDelete = result.canDelete === true;
  } catch (error) {
    state.entryError = error.message || '롤링페이퍼를 불러오지 못했어요.';
  } finally {
    state.loadingTopicId = '';
    rollingPaperStates.set(streamerId, state);
    refreshRollingPaperSection(streamerId);
  }
}

async function createRollingPaperTopic(page, input, button) {
  const state = rollingPaperStateFor(page.streamer.id);
  const title = input.value.replace(/\s+/g, ' ').trim();
  if (!title || state.creatingTopic) return;
  state.creatingTopic = true; state.topicError = '';
  button.disabled = true; button.textContent = '만드는 중…'; input.disabled = true;
  try {
    const result = (await callRollingPaper({ action: 'create-topic', streamerId: page.streamer.id, title })).data;
    state.topics = Array.isArray(result.topics) ? result.topics : state.topics;
    state.canManageTopics = result.canManageTopics === true;
    state.canDelete = result.canDelete === true;
    state.topicsLoaded = true; state.showTopicForm = false; state.creatingTopic = false;
    if (result.topic?.id) {
      state.activeTopicId = '';
      state.composeTopicId = result.topic.id;
      state.loadedTopicIds.delete(result.topic.id);
    }
    refreshRollingPaperSection(page.streamer.id);
    if (result.topic?.id) requestAnimationFrame(() => $('rollingPaperSection')?.querySelector('textarea[name="message"]')?.focus({ preventScroll: true }));
    showToast('새 롤링페이퍼 페이지를 만들었어요.');
  } catch (error) {
    state.creatingTopic = false; state.topicError = error.message || '주제를 만들지 못했어요.';
    refreshRollingPaperSection(page.streamer.id);
  }
}

//  PPT 자유 장 사진 올리기(2026-11-24): 방송표와 같은 갤러리 업로드 경로로 내 팬페이지 갤러리(기타)에 공개 등록하고,
//  슬라이드에는 공개 썸네일 주소만 넣는다(원본은 갤러리 정책대로 비공개).
export async function uploadIntroDeckGalleryImage(page, file, onStatus = () => {}) {
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  if (!file || !allowed.has(file.type)) throw new Error('jpg/png/webp/gif 이미지만 올릴 수 있어요.');
  if (file.size <= 0 || file.size > 15 * 1024 * 1024) throw new Error('이미지 용량은 15MB 이하여야 해요.');
  onStatus('갤러리 형식의 썸네일을 만드는 중…');
  const thumb = await new Promise((resolve, reject) => {
    const image = new Image(); const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const width = image.naturalWidth; const height = image.naturalHeight;
      const scale = Math.min(1, 480 / Math.max(width, height));
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? resolve({ blob, width, height }) : reject(new Error('썸네일 생성에 실패했어요.'))), 'image/jpeg', 0.82);
    };
    image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('이미지를 읽을 수 없어요.')); };
    image.src = objectUrl;
  });
  onStatus('갤러리 저장 공간을 준비하는 중…');
  const target = (await callGalleryUploadTarget({ streamerId: page.streamer.id, view: 'upload-target' })).data;
  const prepared = (await callGalleryUploadPrepare({ contentType: file.type, fileSize: file.size, thumbFileSize: thumb.blob.size })).data;
  onStatus('사진을 갤러리에 올리는 중…');
  const imagePut = await fetch(prepared.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  if (!imagePut.ok) throw new Error(`원본 업로드에 실패했어요 (${imagePut.status}).`);
  const thumbPut = await fetch(prepared.thumbUploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: thumb.blob });
  if (!thumbPut.ok) throw new Error(`썸네일 업로드에 실패했어요 (${thumbPut.status}).`);
  onStatus('갤러리에 등록하는 중…');
  const registered = (await callGalleryImageRegister({
    imageId: prepared.imageId, key: prepared.key, thumbKey: prepared.thumbKey,
    streamerId: target.streamerId, streamerName: target.streamerName, category: 'etc',
    width: thumb.width, height: thumb.height,
  })).data;
  if (!registered?.imageId || !registered?.thumbUrl) throw new Error('갤러리 등록 결과를 확인하지 못했어요.');
  return { id: registered.imageId, url: registered.thumbUrl };
}

async function loadRollingPaperGallery(page, append = false) {
  const state = rollingPaperStateFor(page.streamer.id);
  if (state.galleryLoading) return;
  state.galleryLoading = true; state.galleryError = '';
  refreshRollingPaperSection(page.streamer.id);
  try {
    const offset = append ? state.galleryNextOffset : 0;
    const result = (await callGallery({ streamerId: page.streamer.id, view: 'rolling-paper-picker', offset })).data;
    const nextItems = Array.isArray(result.items) ? result.items.filter((item) => item && item.id && item.thumbUrl) : [];
    state.galleryItems = append ? [...(state.galleryItems || []), ...nextItems] : nextItems;
    state.galleryNextOffset = Number(result.nextOffset) || state.galleryItems.length;
    state.galleryTotalCount = Number(result.totalCount) || state.galleryItems.length;
    state.galleryHasMore = result.hasMore === true;
    if (!state.galleryItems.length) state.galleryError = result.linked === false ? '연결된 스트리머 갤러리를 찾지 못했어요.' : '';
  } catch (error) {
    state.galleryError = error.message || '갤러리 이미지를 불러오지 못했어요.';
  } finally {
    state.galleryLoading = false;
    refreshRollingPaperSection(page.streamer.id);
  }
}

async function addRollingPaperEntry(page, nicknameInput, textarea, button, topicId = '') {
  const streamerId = page.streamer.id;
  const state = rollingPaperStateFor(streamerId);
  topicId = topicId || state.activeTopicId;
  const content = textarea.value.trim();
  if ((!content && !state.selectedGalleryImage) || state.submitting || !topicId) return;
  if (!requireFanLoginUi(page.canManage)) return;
  const nickname = nicknameInput.value.trim();
  state.submitting = true; state.entryError = '';
  button.disabled = true; button.textContent = '등록 중…'; nicknameInput.disabled = true; textarea.disabled = true;
  try {
    const galleryImage = state.selectedGalleryImage
      ? { id: state.selectedGalleryImage.id, url: state.selectedGalleryImage.thumbUrl }
      : null;
    const result = (await callRollingPaper({ action: 'add', streamerId, topicId, nickname, content, galleryImage })).data;
    state.entriesByTopic.set(topicId, Array.isArray(result.items) ? result.items : []);
    state.loadedTopicIds.add(topicId);
    state.topics = Array.isArray(result.topics) ? result.topics : state.topics;
    state.canDelete = result.canDelete === true; state.submitting = false; state.selectedGalleryImage = null; state.entryError = '';
    state.activeTopicId = topicId; state.composeTopicId = ''; state.galleryOpen = false;
    nicknameInput.value = ''; textarea.value = '';
    refreshRollingPaperSection(streamerId);
    showToast('메시지를 롤링페이퍼에 남겼어요.');
  } catch (error) {
    state.submitting = false; state.entryError = error.message || '메시지를 등록하지 못했어요.';
    refreshRollingPaperSection(streamerId);
  }
}

async function deleteRollingPaperEntry(page, topicId, entry, button) {
  const state = rollingPaperStateFor(page.streamer.id);
  if (!state.canDelete || button.disabled || !window.confirm('이 롤링페이퍼 메시지를 삭제할까요?')) return;
  button.disabled = true; button.textContent = '삭제 중…';
  try {
    const result = (await callRollingPaper({ action: 'delete', streamerId: page.streamer.id, topicId, entryId: entry.id })).data;
    state.entriesByTopic.set(topicId, Array.isArray(result.items) ? result.items : []);
    state.loadedTopicIds.add(topicId);
    state.topics = Array.isArray(result.topics) ? result.topics : state.topics;
    state.canDelete = result.canDelete === true;
    refreshRollingPaperSection(page.streamer.id);
    showToast('롤링페이퍼 메시지를 삭제했어요.');
  } catch (error) {
    showToast(error.message || '메시지를 삭제하지 못했어요.');
    button.disabled = false; button.textContent = '삭제';
  }
}

async function deleteRollingPaperTopic(page, topic, button) {
  const state = rollingPaperStateFor(page.streamer.id);
  if (!page.isOwner || !uiCan(state.canManageTopics) || button.disabled
    || !window.confirm(`“${topic.title}” 주제와 그 안의 메시지를 모두 삭제할까요? 삭제 후에는 복구할 수 없어요.`)) return;
  button.disabled = true; button.textContent = '삭제 중…';
  try {
    const result = (await callRollingPaper({ action: 'delete-topic', streamerId: page.streamer.id, topicId: topic.id })).data;
    state.topics = Array.isArray(result.topics) ? result.topics : state.topics.filter((item) => item.id !== topic.id);
    state.topicsLoaded = true;
    state.entriesByTopic.delete(topic.id);
    state.loadedTopicIds.delete(topic.id);
    if (state.activeTopicId === topic.id) state.activeTopicId = '';
    if (state.composeTopicId === topic.id) state.composeTopicId = '';
    state.selectedGalleryImage = null; state.galleryOpen = false; state.entryError = '';
    state.canDelete = result.canDelete === true;
    state.canManageTopics = result.canManageTopics === true;
    refreshRollingPaperSection(page.streamer.id);
    showToast('롤링페이퍼 주제와 메시지를 삭제했어요.');
  } catch (error) {
    showToast(error.message || '주제를 삭제하지 못했어요.');
    button.disabled = false; button.textContent = '주제 삭제';
  }
}

export function refreshRollingPaperSection(streamerId) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) return;
  const section = $('rollingPaperSection');
  if (!section) return;
  const previousTextarea = section.querySelector('textarea[name="message"]');
  const previousNickname = section.querySelector('input[name="nickname"]');
  const previousTopicInput = section.querySelector('input[name="title"]');
  const keepTextareaFocus = document.activeElement === previousTextarea;
  const keepNicknameFocus = document.activeElement === previousNickname;
  const keepTopicInputFocus = document.activeElement === previousTopicInput;
  const nextSection = renderRollingPaperSection(app.currentPage);
  const nextTextarea = nextSection.querySelector('textarea[name="message"]');
  const nextNickname = nextSection.querySelector('input[name="nickname"]');
  const nextTopicInput = nextSection.querySelector('input[name="title"]');
  if (previousTextarea && nextTextarea) {
    nextTextarea.value = previousTextarea.value;
    resizeRollingPaperTextarea(nextTextarea);
    if (keepTextareaFocus) nextTextarea.focus({ preventScroll: true });
  }
  if (previousNickname && nextNickname) {
    nextNickname.value = previousNickname.value;
    if (keepNicknameFocus) nextNickname.focus({ preventScroll: true });
  }
  if (previousTopicInput && nextTopicInput) {
    nextTopicInput.value = previousTopicInput.value;
    if (keepTopicInputFocus) nextTopicInput.focus({ preventScroll: true });
  }
  section.replaceWith(nextSection);
  $('fanPageView')?._syncRollingPaperStickerQuickTools?.();
}
