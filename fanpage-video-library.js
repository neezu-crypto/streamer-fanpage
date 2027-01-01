//  fanpage-video-library.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageVideoLibrary()으로 필요한 함수·값을 넘겨준다.
import { openYouTubePlayer, NO_BROADCAST_YOUTUBE_CHANNELS, openVodPlayer } from './fanpage-video-player.js?v=20270102-soopterms1';

let videoLibraryStates, $, uiCan, showFanPageModal, callVideoLibrary, fanFileOrCall, showToast;
const app = {};
export function bindFanpageVideoLibrary(deps) {
  ({ videoLibraryStates, $, uiCan, showFanPageModal, callVideoLibrary, fanFileOrCall, showToast } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

export function videoLibraryStateFor(streamerId) {
  let state = videoLibraryStates.get(streamerId);
  if (!state) {
    state = {
      loaded: false, loading: false, saving: false, error: '', categories: [], items: [],
      categoryId: '', cursor: null, hasMore: false, canManage: false, isAdmin: false,
      channels: [], isInitialImporting: false, isSyncing: false, searchQuery: '', editingId: '', editingCategoryId: '', syncTimer: 0,
      searchMode: false, searchLoading: false, searchTimer: 0, searchRevision: 0, cinetySyncAt: 0, cinetySyncError: '',
    };
    videoLibraryStates.set(streamerId, state);
  }
  return state;
}

function refreshVideoLibrarySection(streamerId, options = {}) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) return;
  const section = $('videoLibrarySection');
  if (!section) return;
  const focusedSearch = options.preserveSearchFocus && section.contains(document.activeElement)
    && document.activeElement.matches('.video-library-search') ? document.activeElement : null;
  const selectionStart = focusedSearch ? focusedSearch.selectionStart : null;
  const selectionEnd = focusedSearch ? focusedSearch.selectionEnd : null;
  section.replaceWith(renderVideoLibrarySection(app.currentPage));
  if (focusedSearch) {
    const nextSearch = $('videoLibrarySection')?.querySelector('.video-library-search');
    nextSearch?.focus({ preventScroll: true });
    if (nextSearch && selectionStart !== null && selectionEnd !== null) {
      nextSearch.setSelectionRange(selectionStart, selectionEnd);
    }
  }
}

function videoLibraryCategorySelect(categories, selectedId, label) {
  const select = document.createElement('select');
  select.setAttribute('aria-label', label);
  categories.filter((category) => category.sourceType !== 'cinety').forEach((category) => {
    const option = document.createElement('option');
    option.value = category.id; option.textContent = category.name;
    option.selected = category.id === selectedId;
    select.append(option);
  });
  return select;
}

function openVideoLibraryAddDialog(page) {
  const state = videoLibraryStateFor(page.streamer.id);
  // 창을 연 채 카테고리를 추가해도 바로 고를 수 있게, 그릴 때마다 최신 카테고리 목록을 다시 읽는다.
  let editableCategories = state.categories.filter((category) => category.sourceType !== 'cinety');
  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog video-library-add-dialog';
  dialog.setAttribute('aria-labelledby', 'videoLibraryAddTitle');
  const card = document.createElement('div'); card.className = 'account-dialog-card video-library-add-dialog-card';
  dialog.append(card);
  let mode = 'choose';
  let feedback = '';
  let feedbackKind = 'success';

  const render = () => {
    editableCategories = state.categories.filter((category) => category.sourceType !== 'cinety');
    card.replaceChildren();
    const header = document.createElement('div'); header.className = 'video-library-add-dialog-heading';
    const headingCopy = document.createElement('div');
    const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'FAVORITES';
    const title = document.createElement('h2'); title.id = 'videoLibraryAddTitle'; title.textContent = '즐겨찾기 추가';
    const description = document.createElement('p'); description.className = 'video-library-add-dialog-description';
    description.textContent = mode === 'choose' ? '무엇을 추가할까요?' : ({
      category: '새 하위 카테고리를 만들어요.',
      video: 'YouTube 또는 SOOP 다시보기 링크를 등록해요.',
      flashgame: '플래시게임 페이지 링크를 등록하면 제목과 썸네일을 자동으로 가져와요.',
      channel: 'YouTube 채널의 공개 영상 전체 또는 재생목록 하나를 가져와요.',
    }[mode] || '즐겨찾기에 항목을 추가해요.');
    headingCopy.append(eyebrow, title, description);
    const close = document.createElement('button'); close.type = 'button'; close.className = 'button video-library-add-dialog-close';
    close.setAttribute('aria-label', '추가 창 닫기'); close.textContent = '×';
    close.addEventListener('click', () => dialog.close());
    header.append(headingCopy, close); card.append(header);

    if (mode !== 'choose') {
      const back = document.createElement('button'); back.type = 'button'; back.className = 'button video-library-add-dialog-back';
      back.textContent = '← 추가 종류 선택'; back.disabled = state.saving;
      back.addEventListener('click', () => { mode = 'choose'; feedback = ''; render(); });
      card.append(back);
    }

    if (feedback) {
      const status = document.createElement('p'); status.className = `video-library-add-dialog-status${feedbackKind === 'error' ? ' is-error' : ''}`;
      status.setAttribute('role', feedbackKind === 'error' ? 'alert' : 'status'); status.textContent = feedback;
      card.append(status);
    }

    if (mode === 'choose') {
      const options = document.createElement('div'); options.className = 'video-library-add-options';
      const addOption = (key, icon, label, note, disabled = false) => {
        const button = document.createElement('button'); button.type = 'button';
        button.className = 'video-library-add-option'; button.disabled = disabled || state.saving;
        const symbol = document.createElement('span'); symbol.className = 'video-library-add-option-icon'; symbol.setAttribute('aria-hidden', 'true'); symbol.textContent = icon;
        const copy = document.createElement('span'); copy.className = 'video-library-add-option-copy';
        const name = document.createElement('strong'); name.textContent = label;
        const detail = document.createElement('small'); detail.textContent = note;
        copy.append(name, detail); const arrow = document.createElement('span'); arrow.className = 'video-library-add-option-arrow'; arrow.setAttribute('aria-hidden', 'true'); arrow.textContent = '›';
        button.append(symbol, copy, arrow);
        if (!button.disabled) button.addEventListener('click', () => { mode = key; feedback = ''; render(); });
        options.append(button);
      };
      addOption('category', '▦', '카테고리', '영상을 주제별로 나눌 새 카테고리');
      addOption('video', '▶', '영상', editableCategories.length ? 'YouTube 또는 SOOP 다시보기 링크' : '먼저 직접 관리할 카테고리를 추가해 주세요.', !editableCategories.length);
      addOption('flashgame', '✦', '플래시게임', editableCategories.length ? '게임 페이지 제목과 썸네일을 자동으로 등록' : '먼저 직접 관리할 카테고리를 추가해 주세요.', !editableCategories.length);
      if (uiCan(state.isAdmin)) addOption('channel', '▣', 'YouTube 채널·재생목록', editableCategories.length ? '채널 전체 또는 재생목록의 공개 영상 가져오기' : '먼저 직접 관리할 카테고리를 추가해 주세요.', !editableCategories.length);
      card.append(options);
      if (!editableCategories.length) {
        const hint = document.createElement('p'); hint.className = 'video-library-add-dialog-hint';
        hint.textContent = '시네티 작품 카테고리는 자동으로 관리돼요. 개별 영상이나 YouTube 채널을 추가하려면 직접 관리할 카테고리를 먼저 만들어 주세요.'; card.append(hint);
      }
    } else if (mode === 'category') {
      const form = document.createElement('form'); form.className = 'video-library-add-dialog-form';
      const label = document.createElement('label'); label.className = 'video-library-add-dialog-field';
      label.textContent = '카테고리 이름';
      const input = document.createElement('input'); input.type = 'text'; input.name = 'name'; input.required = true; input.maxLength = 32;
      input.placeholder = '예: 리그 오브 레전드'; input.setAttribute('aria-label', '새 하위 카테고리 이름');
      label.append(input);
      const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'button button-primary';
      submit.disabled = state.saving; submit.textContent = state.saving ? '추가 중…' : '카테고리 추가';
      form.append(label, submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const name = input.value.trim();
        if (!name || state.saving || !form.reportValidity()) return;
        void submitVideoLibraryAdd(page, dialog, 'category-add', { name }, '카테고리를 추가했어요. 영상이나 채널도 이어서 등록할 수 있어요.', 'choose');
      });
      card.append(form);
      if (!state.saving) input.focus({ preventScroll: true });
    } else if (mode === 'video') {
      const form = document.createElement('form'); form.className = 'video-library-add-dialog-form';
      const categoryLabel = document.createElement('label'); categoryLabel.className = 'video-library-add-dialog-field'; categoryLabel.textContent = '카테고리';
      const category = videoLibraryCategorySelect(editableCategories, editableCategories.some((item) => item.id === state.categoryId)
        ? state.categoryId : editableCategories[0]?.id || '', '추가할 영상 카테고리');
      categoryLabel.append(category);
      const urlLabel = document.createElement('label'); urlLabel.className = 'video-library-add-dialog-field'; urlLabel.textContent = '영상 링크';
      const url = document.createElement('input'); url.type = 'url'; url.required = true; url.maxLength = 500;
      url.placeholder = 'YouTube 또는 SOOP 다시보기 링크'; url.setAttribute('aria-label', '등록할 영상 링크'); urlLabel.append(url);
      const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'button button-primary';
      submit.disabled = state.saving; submit.textContent = state.saving ? '등록 중…' : '영상 추가';
      form.append(categoryLabel, urlLabel, submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!form.reportValidity() || state.saving) return;
        void submitVideoLibraryAdd(page, dialog, 'video-add', { categoryId: category.value, url: url.value.trim() }, '영상을 추가했어요. 이 창에서 계속 등록할 수 있어요.', 'video');
      });
      card.append(form);
      if (!state.saving) url.focus({ preventScroll: true });
    } else if (mode === 'flashgame') {
      const form = document.createElement('form'); form.className = 'video-library-add-dialog-form';
      const categoryLabel = document.createElement('label'); categoryLabel.className = 'video-library-add-dialog-field'; categoryLabel.textContent = '카테고리';
      const category = videoLibraryCategorySelect(editableCategories, editableCategories.some((item) => item.id === state.categoryId)
        ? state.categoryId : editableCategories[0]?.id || '', '추가할 플래시게임 카테고리');
      categoryLabel.append(category);
      const urlLabel = document.createElement('label'); urlLabel.className = 'video-library-add-dialog-field'; urlLabel.textContent = '플래시게임 페이지 링크';
      const url = document.createElement('input'); url.type = 'url'; url.required = true; url.maxLength = 500;
      url.placeholder = 'https://apple.oshizi.com/ko/'; url.setAttribute('aria-label', '등록할 플래시게임 페이지 링크'); urlLabel.append(url);
      const titleLabel = document.createElement('label'); titleLabel.className = 'video-library-add-dialog-field'; titleLabel.textContent = '제목 (자동 수집 실패 시 선택 입력)';
      const title = document.createElement('input'); title.type = 'text'; title.maxLength = 120;
      title.placeholder = '페이지 제목을 직접 입력할 수 있어요'; title.setAttribute('aria-label', '플래시게임 제목'); titleLabel.append(title);
      const note = document.createElement('p'); note.className = 'video-library-add-dialog-hint';
      note.textContent = '지원 페이지: Oshizi, 플래시게임몰, 와플래시 게임 아카이브. 공개 페이지의 제목과 대표 이미지를 자동으로 표시합니다.';
      const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'button button-primary';
      submit.disabled = state.saving; submit.textContent = state.saving ? '정보 확인 중…' : '플래시게임 추가';
      form.append(categoryLabel, urlLabel, titleLabel, note, submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!form.reportValidity() || state.saving) return;
        void submitVideoLibraryAdd(page, dialog, 'flashgame-add', {
          categoryId: category.value, url: url.value.trim(), title: title.value.trim(),
        }, '플래시게임을 추가했어요. 이 창에서 계속 등록할 수 있어요.', 'flashgame');
      });
      card.append(form);
      if (!state.saving) url.focus({ preventScroll: true });
    } else if (mode === 'channel' && uiCan(state.isAdmin)) {
      const form = document.createElement('form'); form.className = 'video-library-add-dialog-form';
      const categoryLabel = document.createElement('label'); categoryLabel.className = 'video-library-add-dialog-field'; categoryLabel.textContent = '추가할 카테고리';
      const category = videoLibraryCategorySelect(editableCategories, editableCategories.some((item) => item.id === state.categoryId)
        ? state.categoryId : editableCategories[0]?.id || '', '가져올 영상 카테고리'); categoryLabel.append(category);
      const urlLabel = document.createElement('label'); urlLabel.className = 'video-library-add-dialog-field'; urlLabel.textContent = 'YouTube 채널 또는 재생목록 링크';
      const url = document.createElement('input'); url.type = 'url'; url.required = true; url.maxLength = 500;
      url.placeholder = '채널(@핸들) 또는 playlist?list= 링크'; url.setAttribute('aria-label', 'YouTube 채널 또는 재생목록 주소'); urlLabel.append(url);
      const note = document.createElement('p'); note.className = 'video-library-add-dialog-hint'; note.textContent = '채널은 공개 영상 전체, 재생목록은 그 목록의 공개 영상만 백그라운드에서 가져옵니다. 영상은 YouTube 퍼가기로 재생돼요.';
      const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'button button-primary';
      submit.disabled = state.saving; submit.textContent = state.saving ? '채널 확인 중…' : '채널 추가';
      form.append(categoryLabel, urlLabel, note, submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!form.reportValidity() || state.saving) return;
        void submitVideoLibraryAdd(page, dialog, 'channel-add', { categoryId: category.value, url: url.value.trim() }, '채널을 추가했어요. 전체 영상 가져오기를 시작했어요.', 'channel');
      });
      card.append(form);
      if (!state.saving) url.focus({ preventScroll: true });
    }
  };

  dialog._renderVideoLibraryAddDialog = render;
  dialog._setVideoLibraryAddMode = (value) => { mode = value; };
  dialog._setVideoLibraryAddFeedback = (message, kind = 'success') => { feedback = message; feedbackKind = kind; };
  render();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  const view = $('fanPageView');
  (view || document.body).append(dialog);
  showFanPageModal(dialog);
}

async function submitVideoLibraryAdd(page, dialog, action, payload, successMessage, nextMode) {
  const state = videoLibraryStateFor(page.streamer.id);
  if (state.saving) return;
  state.saving = true;
  dialog._setVideoLibraryAddMode?.(nextMode);
  dialog._setVideoLibraryAddFeedback?.('');
  dialog._renderVideoLibraryAddDialog?.();
  try {
    const result = (await callVideoLibrary({ action, ...payload })).data;
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) { dialog.close(); return; }
    if (action === 'category-add' && result?.category?.id) {
      state.categoryId = result.category.id;
      state.categories = [...state.categories.filter((category) => category.id !== result.category.id), result.category]
        .sort((left, right) => Number(left.sortOrder || 0) - Number(right.sortOrder || 0)
          || Number(left.createdAt || 0) - Number(right.createdAt || 0)
          || left.name.localeCompare(right.name, 'ko'));
    }
    state.loaded = false; state.error = '';
    await loadVideoLibrary(page, { refresh: true });
    if (!dialog.open) return;
    dialog._setVideoLibraryAddMode?.(nextMode);
    dialog._setVideoLibraryAddFeedback?.(successMessage, 'success');
  } catch (error) {
    dialog._setVideoLibraryAddMode?.(nextMode);
    dialog._setVideoLibraryAddFeedback?.(error.message || '추가하지 못했어요. 입력한 내용을 확인해 주세요.', 'error');
  } finally {
    state.saving = false;
    if (dialog.open && typeof dialog._renderVideoLibraryAddDialog === 'function') dialog._renderVideoLibraryAddDialog();
  }
}

export function renderVideoLibrarySection(page) {
  const state = videoLibraryStateFor(page.streamer.id);
  const section = document.createElement('section');
  section.className = 'video-library-section content-card';
  section.id = 'videoLibrarySection';

  const heading = document.createElement('div'); heading.className = 'video-library-heading';
  const copy = document.createElement('div');
  const count = document.createElement('span'); count.className = 'video-library-count';
  count.textContent = `${state.items.length.toLocaleString('ko-KR')}개 표시`;
  copy.append(count);
  const headingActions = document.createElement('div'); headingActions.className = 'video-library-heading-actions';
  if (uiCan(state.isAdmin)) {
    const add = document.createElement('button'); add.type = 'button'; add.className = 'button button-primary video-library-add-open';
    add.textContent = '＋ 추가하기'; add.disabled = state.saving || state.loading;
    add.addEventListener('click', () => openVideoLibraryAddDialog(page));
    headingActions.append(add);
  }
  const refresh = document.createElement('button'); refresh.type = 'button'; refresh.className = 'button video-library-refresh';
  refresh.disabled = state.loading || state.saving;
  refresh.textContent = state.loading ? '불러오는 중…' : '↻ 새로고침';
  refresh.addEventListener('click', () => loadVideoLibrary(page, { refresh: true }));
  headingActions.append(refresh);
  if (uiCan(state.isAdmin)) {
    const cinetyRefresh = document.createElement('button'); cinetyRefresh.type = 'button';
    cinetyRefresh.className = 'button video-library-cinety-refresh';
    cinetyRefresh.disabled = state.loading || state.saving;
    cinetyRefresh.textContent = '시네티 목록 갱신';
    cinetyRefresh.addEventListener('click', () => runVideoLibraryMutation(page, 'cinety-refresh', {}, '시네티 작품 목록을 갱신했어요.'));
    headingActions.append(cinetyRefresh);
  }
  heading.append(copy, headingActions); section.append(heading);

  const categoryBar = document.createElement('div'); categoryBar.className = 'video-library-categories';
  categoryBar.setAttribute('aria-label', '영상 카테고리');
  const allCategory = document.createElement('button'); allCategory.type = 'button';
  allCategory.className = `video-library-category${state.categoryId ? '' : ' is-active'}`;
  allCategory.textContent = '전체'; allCategory.setAttribute('aria-pressed', String(!state.categoryId));
  allCategory.addEventListener('click', () => selectVideoLibraryCategory(page, ''));
  categoryBar.append(allCategory);
  state.categories.forEach((category) => {
    const select = document.createElement('button'); select.type = 'button';
    select.className = `video-library-category${state.categoryId === category.id ? ' is-active' : ''}`;
    select.textContent = category.name; select.setAttribute('aria-pressed', String(state.categoryId === category.id));
    select.addEventListener('click', () => selectVideoLibraryCategory(page, category.id));
    categoryBar.append(select);
  });
  section.append(categoryBar);

  const selectedCategory = state.categories.find((category) => category.id === state.categoryId);
  if (uiCan(state.isAdmin) && selectedCategory && selectedCategory.sourceType !== 'cinety') {
    const categoryTools = document.createElement('div'); categoryTools.className = 'video-library-category-tools';
    const editorContent = document.createElement('div'); editorContent.className = 'video-library-category-editor';
    editorContent.id = 'videoLibraryCategoryEditor';
    const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'button video-library-category-edit-toggle';
    const isEditingCategory = state.editingCategoryId === selectedCategory.id;
    toggle.textContent = isEditingCategory ? '편집 닫기' : '카테고리 편집';
    toggle.setAttribute('aria-expanded', String(isEditingCategory));
    toggle.setAttribute('aria-controls', editorContent.id);
    toggle.setAttribute('aria-label', isEditingCategory
      ? `${selectedCategory.name} 카테고리 편집 닫기` : `${selectedCategory.name} 카테고리 편집 열기`);
    toggle.addEventListener('click', () => {
      state.editingCategoryId = isEditingCategory ? '' : selectedCategory.id;
      refreshVideoLibrarySection(page.streamer.id);
    });
    categoryTools.append(toggle);

    if (isEditingCategory) {
      const editForm = document.createElement('form'); editForm.className = 'video-library-category-edit-form';
      const nameInput = document.createElement('input'); nameInput.type = 'text'; nameInput.required = true;
      nameInput.maxLength = 32; nameInput.value = selectedCategory.name;
      nameInput.setAttribute('aria-label', '카테고리 이름');
      const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary';
      save.disabled = state.saving; save.textContent = state.saving ? '저장 중…' : '이름 저장';
      editForm.append(nameInput, save);
      editForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const name = nameInput.value.trim();
        if (!name || state.saving) return;
        runVideoLibraryMutation(page, 'category-rename', {
          categoryId: selectedCategory.id,
          previousName: selectedCategory.name,
          name,
        }, '카테고리 이름을 바꿨어요.');
      });
      const deleteNote = document.createElement('p'); deleteNote.className = 'video-library-category-delete-note';
      deleteNote.textContent = '영상이나 YouTube 채널이 연결된 카테고리는 삭제할 수 없어요.';
      editorContent.append(editForm, deleteNote);

      const actions = document.createElement('div'); actions.className = 'video-library-category-edit-actions';
      const editableCategories = state.categories.filter((category) => category.sourceType !== 'cinety');
      const index = editableCategories.findIndex((category) => category.id === selectedCategory.id);
      const up = document.createElement('button'); up.type = 'button'; up.className = 'button';
      up.textContent = '↑ 위로'; up.disabled = state.saving || index <= 0;
      up.addEventListener('click', () => reorderVideoLibraryCategory(page, editableCategories, index, index - 1));
      const down = document.createElement('button'); down.type = 'button'; down.className = 'button';
      down.textContent = '↓ 아래로'; down.disabled = state.saving || index < 0 || index >= editableCategories.length - 1;
      down.addEventListener('click', () => reorderVideoLibraryCategory(page, editableCategories, index, index + 1));
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button video-library-category-delete';
      const categoryHasContent = !state.loaded || state.items.length > 0 || state.hasMore
        || state.channels.some((channel) => channel.categoryId === selectedCategory.id);
      remove.disabled = state.saving || categoryHasContent; remove.textContent = '카테고리 삭제';
      remove.title = categoryHasContent ? '영상과 연결된 채널이 없는 카테고리만 삭제할 수 있어요.' : '';
      remove.addEventListener('click', () => {
        if (!confirm(`“${selectedCategory.name}” 카테고리를 삭제할까요? 영상과 연결된 YouTube 채널이 없는 카테고리만 삭제할 수 있어요.`)) return;
        runVideoLibraryMutation(page, 'category-delete', { categoryId: selectedCategory.id }, '카테고리를 삭제했어요.');
      });
      actions.append(up, down, remove);
      editorContent.append(actions);
    }
    categoryTools.append(toggle, editorContent);
    section.append(categoryTools);
  }

  if (uiCan(state.isAdmin) && state.channels.length) {
    const admin = document.createElement('details'); admin.className = 'video-library-admin-tools';
    const summary = document.createElement('summary'); summary.textContent = '관리자 · 등록 채널 관리';
    admin.append(summary);
    if (state.channels.length) {
      const channelList = document.createElement('div'); channelList.className = 'video-library-channel-list';
      state.channels.forEach((channel) => {
        const card = document.createElement('article'); card.className = 'video-library-channel-card';
        const name = document.createElement('a'); name.href = channel.channelUrl; name.target = '_blank';
        name.rel = 'noopener noreferrer'; name.textContent = (channel.sourceType === 'playlist' ? '▶ 재생목록 · ' : '') + (channel.channelTitle || channel.id)
          + (channel.sourceType === 'playlist' && channel.ownerTitle ? ` (${channel.ownerTitle})` : '');
        const progress = document.createElement('progress'); progress.max = 100;
        progress.value = channel.videoCount ? Math.min(100, channel.importedCount / channel.videoCount * 100) : (channel.syncStatus === 'ready' ? 100 : 0);
        const status = document.createElement('small');
        status.textContent = channel.syncStatus === 'syncing'
          ? `영상 가져오는 중 · ${channel.importedCount.toLocaleString('ko-KR')} / ${channel.videoCount.toLocaleString('ko-KR')}`
          : channel.syncStatus === 'error' ? `가져오기 실패 · ${channel.syncError || '다시 동기화해 주세요.'}`
            : `최근 동기화 ${channel.lastSyncAt ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(channel.lastSyncAt) : '없음'} · ${channel.importedCount.toLocaleString('ko-KR')}개`;
        const channelCategory = videoLibraryCategorySelect(state.categories, channel.categoryId, `${channel.channelTitle} 카테고리`);
        channelCategory.addEventListener('change', () => runVideoLibraryMutation(page, 'channel-set-category', {
          channelId: channel.id, categoryId: channelCategory.value,
        }, '채널 카테고리를 바꿨어요.'));
        const sync = document.createElement('button'); sync.type = 'button'; sync.className = 'button';
        sync.disabled = state.saving || channel.syncStatus === 'syncing'; sync.textContent = channel.syncStatus === 'error' ? '다시 시도' : '전체 동기화';
        sync.addEventListener('click', () => runVideoLibraryMutation(page, 'channel-sync', { channelId: channel.id }, '전체 영상 동기화를 시작했어요.'));
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button video-library-channel-delete';
        remove.disabled = state.saving; remove.textContent = '채널 삭제';
        remove.addEventListener('click', () => {
          if (!confirm(`“${channel.channelTitle}” 채널과 가져온 영상을 모두 삭제할까요?`)) return;
          runVideoLibraryMutation(page, 'channel-delete', { channelId: channel.id }, '채널과 가져온 영상을 삭제했어요.');
        });
        card.append(name, progress, status, channelCategory, sync, remove); channelList.append(card);
      });
      admin.append(channelList);
    }
    section.append(admin);
  }

  if (state.loading || (!state.loaded && !state.error)) {
    const loading = document.createElement('div'); loading.className = 'video-library-loading';
    loading.setAttribute('role', 'status');
    const label = document.createElement('span'); label.textContent = '즐겨찾기를 불러오고 있어요.';
    const track = document.createElement('span'); track.className = 'video-library-loading-track';
    track.setAttribute('role', 'progressbar'); track.setAttribute('aria-label', '즐겨찾기 불러오는 중');
    const bar = document.createElement('span'); bar.className = 'video-library-loading-bar';
    track.append(bar); loading.append(label, track); section.append(loading);
    if (!state.loaded) return section;
  }
  if (state.error && !state.loaded) {
    const error = document.createElement('div'); error.className = 'video-library-state is-error';
    const message = document.createElement('span'); message.textContent = state.error;
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button'; retry.textContent = '다시 불러오기';
    retry.addEventListener('click', () => loadVideoLibrary(page, { refresh: true }));
    error.append(message, retry); section.append(error); return section;
  }
  if (state.error) {
    const warning = document.createElement('p'); warning.className = 'video-library-inline-error'; warning.textContent = state.error;
    section.append(warning);
  }

  const selectedIsCinety = state.categories.some((category) => category.id === state.categoryId && category.sourceType === 'cinety');
  if (selectedIsCinety && state.cinetySyncAt) {
    const syncNote = document.createElement('p'); syncNote.className = 'video-library-cinety-meta';
    syncNote.textContent = `SOOP 시네티 공개 작품 목록 · 최근 동기화 ${new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(state.cinetySyncAt)}`;
    section.append(syncNote);
  }

  if (state.items.length || state.searchQuery) {
    const search = document.createElement('input'); search.type = 'search'; search.className = 'video-library-search';
    search.placeholder = '즐겨찾기 작품·영상 검색'; search.setAttribute('aria-label', '즐겨찾기 작품과 영상 검색');
    search.value = state.searchQuery;
    search.addEventListener('input', () => {
      state.searchQuery = search.value.trim() ? search.value : '';
      state.searchRevision += 1;
      clearTimeout(state.searchTimer);
      state.searchMode = !!state.searchQuery.trim();
      state.searchLoading = false;
      state.error = '';
      state.items = [];
      state.cursor = null;
      state.hasMore = false;
      if (!state.searchMode) {
        state.loaded = false;
        renderVideoLibraryItems(page, section, state);
        void loadVideoLibrary(page, { refresh: true });
        return;
      }
      state.loaded = true;
      const queryLength = Array.from(state.searchQuery.normalize('NFC').trim()).length;
      state.searchLoading = queryLength >= 2;
      renderVideoLibraryItems(page, section, state);
      if (state.searchLoading) {
        const revision = state.searchRevision;
        state.searchTimer = window.setTimeout(() => requestVideoLibrarySearch(page, revision), 450);
      }
    });
    section.append(search);
  }
  renderVideoLibraryItems(page, section, state);

  if (!state.hasMore && state.loaded && !state.items.length && !state.searchMode) {
    const empty = document.createElement('p'); empty.className = 'video-library-state';
    empty.textContent = selectedIsCinety && state.cinetySyncError
      ? '시네티 작품 목록을 불러오지 못했어요. 새로고침해 주세요.'
      : state.isInitialImporting
      ? '첫 영상을 가져오고 있어요. 잠시 후 목록에 표시됩니다.'
      : state.isSyncing
        ? '채널 영상을 가져오고 있어요. 새로고침하면 추가된 영상을 확인할 수 있습니다.'
        : uiCan(state.isAdmin) && !state.categories.length
          ? '먼저 하위 카테고리를 추가해 주세요.' : '아직 등록된 영상이 없어요.';
    section.append(empty);
  }
  if (state.isSyncing && state.items.length) {
    const progress = document.createElement('p'); progress.className = 'video-library-state';
    progress.textContent = '채널의 나머지 영상도 계속 가져오고 있어요. 새로고침하면 추가된 영상을 확인할 수 있습니다.';
    section.append(progress);
  }
  return section;
}

function renderVideoLibraryItems(page, section, state) {
  section.querySelector('.video-library-grid')?.remove();
  section.querySelector('.video-library-empty-filter')?.remove();
  section.querySelector('.video-library-load-more')?.remove();
  const count = section.querySelector('.video-library-count');
  if (count) count.textContent = `${state.items.length.toLocaleString('ko-KR')}개 표시`;
  const items = state.items;
  if (!items.length) {
    const queryLength = Array.from(state.searchQuery.normalize('NFC').trim()).length;
    if (state.searchMode && state.searchLoading) {
      const pending = document.createElement('p'); pending.className = 'video-library-empty-filter video-library-state';
      pending.textContent = '모든 즐겨찾기 작품과 영상에서 검색하고 있어요.';
      section.append(pending);
    } else if (state.searchMode && queryLength < 2) {
      const hint = document.createElement('p'); hint.className = 'video-library-empty-filter video-library-state';
      hint.textContent = '두 글자 이상 입력하면 전체 즐겨찾기에서 검색해요.';
      section.append(hint);
    } else if (state.searchMode) {
      const empty = document.createElement('p'); empty.className = 'video-library-empty-filter video-library-state';
      empty.textContent = state.error ? '검색하지 못했어요. 잠시 후 다시 시도해 주세요.'
        : state.cinetySyncError && (!state.items.length)
          ? '일부 작품 목록을 가져오지 못했어요. 새로고침해 주세요.'
          : '즐겨찾기에서 검색 결과가 없어요.';
      section.append(empty);
    }
    return;
  }
  const grid = document.createElement('div'); grid.className = 'video-library-grid';
  items.forEach((item) => {
    const card = document.createElement('article'); card.className = 'video-library-card';
    const isCinety = item.sourceType === 'cinety';
    const isFlashGame = item.platform === 'flashgame';
    const play = document.createElement((isCinety && !item.isUnavailable) || isFlashGame ? 'a' : 'button');
    play.className = 'video-library-play';
    if ((isCinety && !item.isUnavailable) || isFlashGame) {
      play.href = item.url; play.target = '_blank'; play.rel = 'noopener noreferrer';
      play.setAttribute('aria-label', `${item.title} ${isFlashGame ? '게임 페이지' : '시네티'}에서 보기 (새 탭)`);
    } else {
      if (play instanceof HTMLButtonElement) { play.type = 'button'; play.disabled = isCinety && item.isUnavailable; }
      play.setAttribute('aria-label', isCinety ? `${item.title} 서비스 종료` : `${item.title} 재생`);
      if (!isCinety) play.addEventListener('click', () => {
        if (item.platform === 'youtube') openYouTubePlayer({ id: item.videoId, title: item.title, noBroadcast: NO_BROADCAST_YOUTUBE_CHANNELS.has(item.channelId) });
        else openVodPlayer({ id: item.videoId, title: item.title });
      });
    }
    const frame = document.createElement('span'); frame.className = 'video-library-thumbnail-frame';
    const thumbnailUrl = item.thumbnailUrl || (item.platform === 'youtube'
      ? `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/mqdefault.jpg` : '');
    if (thumbnailUrl) {
      const image = document.createElement('img'); image.src = thumbnailUrl;
      image.alt = ''; image.loading = 'lazy'; image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => { image.remove(); frame.classList.add('is-missing'); }, { once: true });
      frame.append(image);
    } else frame.classList.add('is-missing');
    const icon = document.createElement('span'); icon.className = 'video-library-play-icon';
    icon.textContent = isFlashGame ? '↗' : isCinety ? (item.isUnavailable ? '종료' : '↗') : '▶';
    frame.append(icon); play.append(frame);
    const body = document.createElement('div'); body.className = 'video-library-card-body';
    const source = document.createElement('span'); source.className = 'video-library-source';
    source.textContent = isFlashGame ? '플래시게임'
      : isCinety ? item.categoryName || 'SOOP 시네티'
      : item.sourceType === 'channel' ? `${item.channelTitle || 'YouTube 채널'} · YouTube`
        : item.platform === 'youtube' ? 'YouTube' : 'SOOP';
    const name = document.createElement('h3'); name.textContent = item.title || '제목 없음';
    const meta = document.createElement('small');
    const published = Date.parse(item.publishedAt || '');
    meta.textContent = isFlashGame ? '게임 페이지에서 플레이 ↗'
      : isCinety ? (item.isUnavailable ? '서비스 종료 작품' : 'SOOP 시네티에서 작품 보기 ↗')
      : Number.isFinite(published)
        ? new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' }).format(published)
        : '날짜 정보 없음';
    body.append(source, name, meta); card.append(play, body);
    if (uiCan(state.isAdmin) && item.sourceType === 'manual') {
      const actions = document.createElement('div'); actions.className = 'video-library-card-actions';
      const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'button'; edit.textContent = state.editingId === item.id ? '편집 닫기' : '편집';
      edit.addEventListener('click', () => { state.editingId = state.editingId === item.id ? '' : item.id; refreshVideoLibrarySection(page.streamer.id); });
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button'; remove.textContent = '삭제';
      remove.addEventListener('click', () => {
        if (!confirm(`“${item.title}” 영상을 모음에서 삭제할까요?`)) return;
        runVideoLibraryMutation(page, 'video-delete', { id: item.id }, '영상을 삭제했어요.');
      });
      actions.append(edit, remove); card.append(actions);
      if (state.editingId === item.id) {
        const form = document.createElement('form'); form.className = 'video-library-edit-form';
        const titleInput = document.createElement('input'); titleInput.type = 'text'; titleInput.required = true;
        titleInput.maxLength = 120; titleInput.value = item.title; titleInput.setAttribute('aria-label', '영상 제목');
        const category = videoLibraryCategorySelect(state.categories, item.categoryId, '영상 카테고리');
        const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = '저장';
        form.append(titleInput, category, save);
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          if (!form.reportValidity() || state.saving) return;
          runVideoLibraryMutation(page, 'video-update', { id: item.id, title: titleInput.value.trim(), categoryId: category.value }, '영상 정보를 바꿨어요.');
        });
        card.append(form);
      }
    }
    grid.append(card);
  });
  section.append(grid);
  if (state.hasMore) {
    const more = document.createElement('button'); more.type = 'button'; more.className = 'button video-library-load-more';
    more.disabled = state.loading; more.textContent = state.loading ? '불러오는 중…' : '더 많은 영상 보기';
    more.addEventListener('click', () => loadVideoLibrary(page, { append: true }));
    section.append(more);
  }
}

function requestVideoLibrarySearch(page, revision) {
  const state = videoLibraryStateFor(page.streamer.id);
  if (revision !== state.searchRevision || !state.searchMode) return;
  if (state.loading) {
    state.searchTimer = window.setTimeout(() => requestVideoLibrarySearch(page, revision), 150);
    return;
  }
  void loadVideoLibrary(page, { refresh: true, searchRevision: revision });
}

export async function loadVideoLibrary(page, options = {}) {
  const state = videoLibraryStateFor(page.streamer.id);
  if (state.loading || (state.loaded && !options.refresh && !options.append)) return;
  const append = options.append === true;
  const searchMode = state.searchMode && Array.from(state.searchQuery.normalize('NFC').trim()).length >= 2;
  const searchRevision = options.searchRevision ?? state.searchRevision;
  const searchQuery = state.searchQuery;
  const requestCategoryId = state.categoryId;
  const cursor = append ? state.cursor : null;
  state.loading = true; state.error = '';
  refreshVideoLibrarySection(page.streamer.id, { preserveSearchFocus: true });
  try {
    const callLibrary = () => callVideoLibrary({
      action: searchMode ? 'search' : 'list',
      ...(searchMode ? { query: searchQuery } : {}),
      categoryId: state.categoryId || '', cursor, limit: 24,
    });
    //  검색·다음 쪽이 아닌 첫 쪽은 모두에게 같아 공개 파일(10분)을 먼저 쓴다(관리자 제외).
    const result = (!searchMode && !cursor && !app.isAdminUser
      ? await fanFileOrCall(page.streamer.id, `list-${state.categoryId || 'all'}`, 10 * 60 * 1000, (file) => file.library, callLibrary, '_library')
      : await callLibrary()).data;
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    if (searchRevision !== state.searchRevision || requestCategoryId !== state.categoryId
      || (searchMode && searchQuery !== state.searchQuery)) return;
    state.categories = Array.isArray(result.categories) ? result.categories : [];
    state.canManage = result.canManage === true;
    state.isAdmin = result.isAdmin === true;
    state.isInitialImporting = result.isInitialImporting === true;
    state.isSyncing = result.isSyncing === true;
    state.cinetySyncAt = Math.max(0, Number(result.cinetySyncAt) || 0);
    state.cinetySyncError = typeof result.cinetySyncError === 'string' ? result.cinetySyncError : '';
    state.channels = Array.isArray(result.channels) ? result.channels : [];
    const incoming = Array.isArray(result.items) ? result.items : [];
    if (append) {
      const merged = new Map(state.items.map((item) => [item.id, item]));
      incoming.forEach((item) => merged.set(item.id, item));
      state.items = [...merged.values()];
    } else state.items = incoming;
    state.cursor = result.nextCursor || null;
    state.hasMore = result.hasMore === true;
    state.loaded = true;
    if (searchMode) state.searchLoading = false;
  } catch (error) {
    if (searchRevision === state.searchRevision && requestCategoryId === state.categoryId
      && (!searchMode || searchQuery === state.searchQuery)) {
      state.error = error.message || (searchMode ? '전체 영상 검색을 완료하지 못했어요.' : '공통 영상 모음을 불러오지 못했어요.');
      if (searchMode) state.searchLoading = false;
    }
  } finally {
    state.loading = false;
    if (app.currentPage && app.currentPage.streamer.id === page.streamer.id) {
      refreshVideoLibrarySection(page.streamer.id, { preserveSearchFocus: true });
      clearTimeout(state.syncTimer);
      const view = $('fanPageView');
      if ((uiCan(state.isAdmin) && state.channels.some((channel) => channel.syncStatus === 'syncing')
        || state.isInitialImporting) && !state.searchMode
        && view?.dataset.fanpageActiveTab === 'video-library') {
        state.syncTimer = window.setTimeout(() => loadVideoLibrary(page, { refresh: true }), 6500);
      }
      if (requestCategoryId !== state.categoryId && !state.loading) {
        window.setTimeout(() => loadVideoLibrary(page), 0);
      } else if (searchRevision !== state.searchRevision && !state.searchMode && !state.loading) {
        window.setTimeout(() => loadVideoLibrary(page, { refresh: true }), 0);
      }
    }
  }
}

function selectVideoLibraryCategory(page, categoryId) {
  const state = videoLibraryStateFor(page.streamer.id);
  if (state.categoryId === categoryId) return;
  clearTimeout(state.searchTimer);
  state.searchRevision += 1;
  state.categoryId = categoryId; state.items = []; state.cursor = null; state.hasMore = false;
  state.loaded = false; state.searchQuery = ''; state.searchMode = false; state.searchLoading = false;
  state.editingId = ''; state.editingCategoryId = '';
  void loadVideoLibrary(page);
}

async function runVideoLibraryMutation(page, action, payload, successMessage) {
  const state = videoLibraryStateFor(page.streamer.id);
  if (state.saving) return;
  state.saving = true; state.error = '';
  refreshVideoLibrarySection(page.streamer.id);
  try {
    const result = (await callVideoLibrary({ action, ...payload })).data;
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    if (action === 'category-rename' && result?.categoryId && state.categoryId === payload.categoryId) {
      state.categoryId = result.categoryId;
    }
    if (action === 'category-delete' && state.categoryId === payload.categoryId) state.categoryId = '';
    state.loaded = false; state.editingId = ''; state.editingCategoryId = '';
    showToast(successMessage);
  } catch (error) {
    showToast(error.message || '영상 모음 변경을 저장하지 못했어요.');
  } finally {
    state.saving = false;
    if (app.currentPage && app.currentPage.streamer.id === page.streamer.id) {
      await loadVideoLibrary(page, { refresh: true });
      refreshVideoLibrarySection(page.streamer.id);
    }
  }
}

async function reorderVideoLibraryCategory(page, categories, from, to) {
  const state = videoLibraryStateFor(page.streamer.id);
  const order = categories.map((category) => category.id);
  if (to < 0 || to >= order.length || from < 0 || from >= order.length) return;
  [order[from], order[to]] = [order[to], order[from]];
  await runVideoLibraryMutation(page, 'category-order', { order }, '카테고리 순서를 바꿨어요.');
}

