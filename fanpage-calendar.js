//  fanpage-calendar.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageCalendar()으로 필요한 함수·값을 넘겨준다.
import { WEEKLY_WIDTH, WEEKLY_HEIGHT, weeklyTemplate, isWeeklyTemplateId, WEEKLY_TEMPLATES, isPremiumWeeklyTemplate } from './weekly-schedule-templates.mjs?v=20261112-lb1';

let calendarStates, fanFileOrCall, callGallery, refreshKawaiiHeroActions, $, loadPublicFanPageFile, callWeeklySchedule, callCalendar, editUiAllowed, isFanpageLayoutThree, createStreamerEditVerificationPrompt, canOpenWeeklyScheduleEditor, showFanPageModal, callScheduleDelete, showToast, callScheduleAdd, weeklyScheduleGraphicStates, callGalleryUploadTarget, callGalleryUploadPrepare, callGalleryImageRegister, designPassPriceCash, formatPreviewRemaining, startDesignPreviewTimer, openDesignPassPurchaseDialog;
const app = {};
export function bindFanpageCalendar(deps) {
  ({ calendarStates, fanFileOrCall, callGallery, refreshKawaiiHeroActions, $, loadPublicFanPageFile, callWeeklySchedule, callCalendar, editUiAllowed, isFanpageLayoutThree, createStreamerEditVerificationPrompt, canOpenWeeklyScheduleEditor, showFanPageModal, callScheduleDelete, showToast, callScheduleAdd, weeklyScheduleGraphicStates, callGalleryUploadTarget, callGalleryUploadPrepare, callGalleryImageRegister, designPassPriceCash, formatPreviewRemaining, startDesignPreviewTimer, openDesignPassPurchaseDialog } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

export function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseLocalDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function calendarStateFor(streamerId) {
  if (!calendarStates.has(streamerId)) {
    const today = new Date();
    calendarStates.set(streamerId, {
      view: 'month', year: today.getFullYear(), month: today.getMonth() + 1,
      selectedDate: localDateKey(today), days: [], fetchedAt: null,
      loading: false, error: '', stale: false, requestId: 0,
    });
  }
  return calendarStates.get(streamerId);
}

function calendarWeekStart(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - start.getDay());
  return start;
}

function calendarPeriodLabel(state) {
  if (state.view === 'month') return `${state.year}년 ${state.month}월`;
  const selected = parseLocalDateKey(state.selectedDate);
  const start = calendarWeekStart(selected);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  const formatter = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' });
  return `${formatter.format(start)} – ${formatter.format(end)}`;
}

function galleryPageUrl(page, category = 'all') {
  const url = new URL('https://neezu-crypto.github.io/streamer-gallery/');
  url.searchParams.set('streamer', page.streamer.nickname);
  if (category !== 'all') url.searchParams.set('category', category);
  return url.href;
}

export function renderGallerySection(page) {
  const section = document.createElement('section');
  section.className = 'fan-gallery-section content-card';
  section.id = 'fanGallerySection';

  const heading = document.createElement('div'); heading.className = 'fan-gallery-heading';
  const headingCopy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'STREAMER GALLERY';
  const title = document.createElement('h2'); title.textContent = '팬 갤러리';
  const subtitle = document.createElement('p'); subtitle.className = 'fan-gallery-subtitle'; subtitle.textContent = '팬들이 남긴 순간';
  headingCopy.append(eyebrow, title, subtitle);
  const headingActions = document.createElement('div'); headingActions.className = 'fan-gallery-heading-actions';
  const count = document.createElement('span'); count.className = 'fan-gallery-count'; count.textContent = '불러오는 중';
  const allGalleryLink = document.createElement('a'); allGalleryLink.className = 'button button-primary fan-gallery-all-link';
  allGalleryLink.href = galleryPageUrl(page); allGalleryLink.target = '_blank'; allGalleryLink.rel = 'noopener noreferrer';
  allGalleryLink.textContent = '전체 갤러리 보기 ↗';
  headingActions.append(count, allGalleryLink); heading.append(headingCopy, headingActions);

  const tabs = document.createElement('div'); tabs.className = 'fan-gallery-tabs';
  tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', '갤러리 종류');
  const categories = [
    { id: 'all', label: '전체' },
    { id: 'fan-art', label: '팬아트' },
    { id: 'screenshot', label: '방송 캡처' },
  ];
  let activeCategory = 'all';
  let galleryData = null;
  let isLoading = true;
  let errorMessage = '';
  let hasLoaded = false;
  let loadingPromise = null;
  const status = document.createElement('p'); status.className = 'fan-gallery-status';
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const grid = document.createElement('div'); grid.className = 'fan-gallery-grid';

  function renderItems() {
    count.textContent = galleryData
      ? `전체 ${Number(galleryData.totalCount || 0).toLocaleString('ko-KR')}개`
      : isLoading ? '불러오는 중' : '';
    allGalleryLink.href = galleryPageUrl(page, activeCategory);
    tabs.querySelectorAll('[role="tab"]').forEach((button) => {
      const selected = button.dataset.category === activeCategory;
      button.setAttribute('aria-selected', String(selected));
      button.classList.toggle('is-active', selected);
    });
    grid.replaceChildren();
    status.classList.toggle('loading-bar', isLoading);
    if (isLoading) {
      status.textContent = '갤러리 이미지를 불러오고 있어요.';
      status.classList.remove('is-error');
      return;
    }
    if (errorMessage) {
      status.replaceChildren();
      const message = document.createElement('span'); message.textContent = errorMessage;
      const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button fan-gallery-retry';
      retry.textContent = '다시 불러오기'; retry.addEventListener('click', loadGallery);
      status.append(message, retry); status.classList.add('is-error');
      return;
    }
    status.classList.remove('is-error');
    const matchingItems = (galleryData?.items || []).filter((item) => activeCategory === 'all' || item.category === activeCategory);
    const items = activeCategory === 'all' ? matchingItems.slice(0, Number(galleryData?.previewSize) || 8) : matchingItems;
    if (!items.length) {
      status.textContent = galleryData?.linked === false
        ? '연결된 스트리머 갤러리를 찾지 못했어요.'
        : galleryData?.totalCount
          ? '선택한 분류의 이미지가 아직 없어요.'
          : '아직 이 스트리머의 갤러리 이미지가 없어요.';
      return;
    }
    status.textContent = '';
    items.forEach((item) => {
      const card = document.createElement('a'); card.className = 'fan-gallery-card';
      card.href = galleryPageUrl(page, item.category); card.target = '_blank'; card.rel = 'noopener noreferrer';
      card.setAttribute('aria-label', `${page.streamer.nickname} ${item.categoryLabel} 갤러리 보기`);
      const frame = document.createElement('span'); frame.className = 'fan-gallery-thumb-frame';
      const image = document.createElement('img'); image.className = 'fan-gallery-thumb';
      image.src = item.thumbUrl; image.alt = ''; image.loading = 'lazy';
      image.addEventListener('error', () => { image.remove(); frame.classList.add('is-missing'); }, { once: true });
      const category = document.createElement('span'); category.className = 'fan-gallery-category'; category.textContent = item.categoryLabel;
      frame.append(image, category);
      const details = document.createElement('span'); details.className = 'fan-gallery-card-details';
      const date = document.createElement('span'); date.className = 'fan-gallery-date';
      date.textContent = item.createdAt ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(new Date(item.createdAt)) : '날짜 정보 없음';
      const stats = document.createElement('span'); stats.className = 'fan-gallery-stats';
      stats.textContent = `♥ ${Number(item.likeCount || 0).toLocaleString('ko-KR')}　댓글 ${Number(item.commentCount || 0).toLocaleString('ko-KR')}`;
      details.append(date, stats); card.append(frame, details); grid.append(card);
    });
  }

  async function loadGallery() {
    if (loadingPromise) return loadingPromise;
    if (hasLoaded && !errorMessage) return;
    isLoading = true; errorMessage = ''; renderItems();
    loadingPromise = (async () => {
      try {
        const response = await fanFileOrCall(page.streamer.id, 'gallery', 10 * 60 * 1000, (file) => file.gallery,
          () => callGallery({ streamerId: page.streamer.id }));
        if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
        galleryData = response.data || { totalCount: 0, items: [] };
        hasLoaded = true;
      } catch (error) {
        if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
        errorMessage = error.message || '갤러리를 불러오지 못했어요.';
      } finally {
        if (app.currentPage && app.currentPage.streamer.id === page.streamer.id) {
          isLoading = false;
          renderItems();
        }
        loadingPromise = null;
      }
    })();
    return loadingPromise;
  }

  categories.forEach(({ id, label }) => {
    const button = document.createElement('button'); button.type = 'button'; button.setAttribute('role', 'tab');
    button.dataset.category = id; button.textContent = label;
    button.addEventListener('click', () => { activeCategory = id; renderItems(); });
    tabs.append(button);
  });
  section.append(heading, tabs, status, grid);
  section.loadGallery = loadGallery;
  return section;
}

function weeklyScheduleWeekTitle(streamerName, weekStart) {
  const monday = parseLocalDateKey(weekStart);
  // 목요일이 포함된 달을 해당 주의 달로 사용해 월 경계를 넘는 주도 일정하게 표시한다.
  const reference = new Date(monday); reference.setDate(reference.getDate() + 3);
  const firstDay = new Date(reference.getFullYear(), reference.getMonth(), 1);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const weekOfMonth = Math.floor((reference.getDate() - 1 + mondayOffset) / 7) + 1;
  return `${streamerName}의 ${reference.getMonth() + 1}월 ${weekOfMonth}주차 일정`;
}

function weekStartFromDate(value) {
  const date = parseLocalDateKey(value);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDateKey(date);
}

function formatWeeklyScheduleDate(date) {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

//  템플릿별 입력 그리드(원본 1672×941px 기준)는 weekly-schedule-templates.mjs에 있다.
// 여기서는 모든 템플릿이 같은 이미지 크기만 공유한다.
const WEEKLY_SCHEDULE_LAYOUT = Object.freeze({ width: WEEKLY_WIDTH, height: WEEKLY_HEIGHT });
function weeklyTemplateOf(state) {
  return weeklyTemplate(isWeeklyTemplateId(state?.templateId) ? state.templateId : 'default');
}
// 아바타 칸의 모서리·모양(둥근 모서리, 텐트 모양 등)을 템플릿에 맞춘다.
function applyWeeklyAvatarShape(element, avatarLayout) {
  element.style.borderRadius = avatarLayout.radius ? `${avatarLayout.radius / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw` : '';
  element.style.clipPath = avatarLayout.clip
    ? `polygon(${avatarLayout.clip.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(',')})`
    : '';
}
//  편집 화면의 입력칸(DOM) 글자색이 캔버스에 그리는 글자색과 같도록 CSS 변수로 전달한다.
function applyWeeklyInkVars(element, template) {
  element.style.setProperty('--w-time-ink', template.ink.time);
  element.style.setProperty('--w-content-ink', template.ink.content);
  element.style.setProperty('--w-offline-ink', template.ink.offlineDisplay);
}
//  템플릿이 바뀔 때 아바타·이전/다음 화살표 위치를 다시 맞춘다.
function positionWeeklyStage(template, { avatar, previous, next, hitArea }) {
  const layout = template.layout;
  [avatar, hitArea].filter(Boolean).forEach((element) => {
    setWeeklySchedulePercentRect(element, layout.avatar);
    applyWeeklyAvatarShape(element, layout.avatar);
  });
  if (previous) setWeeklyScheduleArrowPosition(previous, layout.title.previousX, layout);
  if (next) setWeeklyScheduleArrowPosition(next, layout.title.nextX, layout);
}

function weeklyScheduleRegion(rect, region) {
  return {
    x: rect.x + rect.w * region.left,
    y: rect.y + rect.h * region.top,
    w: rect.w * region.width,
    h: rect.h * region.height,
  };
}

function setWeeklySchedulePercentRect(element, rect) {
  element.style.left = `${rect.x / WEEKLY_SCHEDULE_LAYOUT.width * 100}%`;
  //  2026-12-19: 세로 위치·높이도 틀 폭(cqw) 기준. 모바일은 틀 안에 요일 목록이 아래로 붙어 틀 높이가 커지므로 %로 하면 사진이 길게 늘어난다
  element.style.top = `${rect.y / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw`;
  element.style.width = `${rect.w / WEEKLY_SCHEDULE_LAYOUT.width * 100}%`;
  element.style.height = `${rect.h / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw`;
}

function setWeeklyScheduleArrowPosition(element, x, layout = WEEKLY_TEMPLATES.default.layout) {
  element.style.left = `${x / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw`;
  element.style.top = `${layout.title.centerY / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw`;
}

function wrapWeeklyScheduleCanvasText(ctx, value, maxWidth, maxLines) {
  const lines = [];
  const characters = Array.from(String(value || '').replace(/\r/g, ''));
  let line = '';
  let overflow = false;
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    if (character === '\n') {
      lines.push(line.trimEnd()); line = '';
      if (lines.length >= maxLines) { overflow = index < characters.length - 1; break; }
      continue;
    }
    const candidate = line + character;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line.trimEnd()); line = character.trim() ? character : '';
      if (lines.length >= maxLines) { overflow = true; break; }
    } else line = candidate;
  }
  if (line && lines.length < maxLines) lines.push(line.trimEnd());
  if (lines.length > maxLines) { lines.length = maxLines; overflow = true; }
  if (overflow && lines.length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = Array.from(last).slice(0, -1).join('');
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function drawWeeklyScheduleTitle(ctx, value, template = WEEKLY_TEMPLATES.default) {
  const title = String(value || '');
  let fontSize = 50;
  const { centerX, centerY, maxWidth } = template.layout.title;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = template.ink.title;
  if (template.ink.titleShadow) { ctx.shadowColor = template.ink.titleShadow; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2; }
  ctx.font = `800 ${fontSize}px Jua, "Gowun Dodum", sans-serif`;
  while (ctx.measureText(title).width > maxWidth && fontSize > 25) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px Jua, "Gowun Dodum", sans-serif`;
  }
  const metrics = ctx.measureText(title);
  const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.75;
  const descent = metrics.actualBoundingBoxDescent || fontSize * 0.2;
  ctx.fillText(title, centerX, centerY + (ascent - descent) / 2, maxWidth);
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  return fontSize;
}

function drawWeeklyScheduleFooterText(ctx, value, centerX, centerY, maxWidth) {
  const fullText = String(value || '');
  let fontSize = 30;
  const minimumFontSize = 18;
  const setFont = () => { ctx.font = `800 ${fontSize}px Jua, "Gowun Dodum", sans-serif`; };
  setFont();
  while (ctx.measureText(fullText).width > maxWidth && fontSize > minimumFontSize) {
    fontSize -= 1;
    setFont();
  }
  let displayText = fullText;
  const overflow = ctx.measureText(fullText).width > maxWidth;
  if (overflow) {
    const characters = Array.from(fullText);
    while (characters.length && ctx.measureText(`${characters.join('')}…`).width > maxWidth) characters.pop();
    displayText = characters.length ? `${characters.join('')}…` : '…';
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(displayText, centerX, centerY);
  return { overflow, fontSize };
}

function createWeeklyScheduleStageArrow(direction) {
  const previous = direction === 'previous';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `weekly-schedule-arrow weekly-schedule-stage-${previous ? 'previous' : 'next'}`;
  button.setAttribute('aria-label', previous ? '이전 주 일정' : '다음 주 일정');
  button.textContent = previous ? '‹' : '›';
  return button;
}

async function ensureWeeklyScheduleFonts() {
  if (!document.fonts?.load) return;
  await Promise.all([
    document.fonts.load('800 50px Jua'),
    document.fonts.load('700 32px "Gowun Dodum"'),
  ]);
}

function normalizeGraphicTime(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const hourOnly = /^(\d{1,2})$/.exec(text);
  if (hourOnly) {
    const hour = Number(hourOnly[1]);
    if (hour < 0 || hour > 23) return null;
    return `${String(hour).padStart(2, '0')}:00`;
  }
  const full = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!full) return null;
  const hour = Number(full[1]); const minute = Number(full[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function updateWeeklyScheduleTargets(page, state, board, statusMessage = '') {
  refreshKawaiiHeroActions();
  const sourceBoard = board?._weeklyScheduleSourceBoard || (board?.classList.contains('weekly-schedule-board') ? board : null);
  const visibleBoards = new Set([sourceBoard, board, sourceBoard?._weeklyScheduleViewDialog, $('calendarSection')].filter((item) => item?.isConnected));
  const start = parseLocalDateKey(state.weekStart);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  visibleBoards.forEach((targetBoard) => {
    const boardTitle = targetBoard.querySelector('.weekly-schedule-title');
    const boardRange = targetBoard.querySelector('.weekly-schedule-date-range');
    const boardStatus = targetBoard.querySelector('.weekly-schedule-status');
    if (boardTitle) boardTitle.textContent = weeklyScheduleWeekTitle(page.streamer.nickname, state.weekStart);
    if (boardRange) boardRange.textContent = `${formatWeeklyScheduleDate(start)} – ${formatWeeklyScheduleDate(end)}`;
    if (boardStatus) boardStatus.textContent = statusMessage;
    void targetBoard._drawWeeklyBoard?.();
  });
  const editor = $('weeklyScheduleGraphicDialog');
  if (editor?.open) {
    editor._syncWeeklyFields?.();
    editor._refreshWeeklySchedulePreview?.();
  }
}

// 같은 주를 짧은 시간에 여러 번 그릴 때(공개 사본 → 권한 확인 → 최신본) 서버 호출을 한 번만 한다.
const WEEKLY_REUSE_MS = 2 * 60 * 1000;
function loadWeeklySchedulePageData(page, weekStart, board, options = {}) {
  const state = weeklyScheduleGraphicStateFor(page.streamer.id);
  const key = `${weekStartFromDate(weekStart)}|${options.carryForward === true ? 1 : 0}|${page.canManage ? 'manage' : 'fan'}`;
  if (state.loadPromiseKey === key && state.loadPromise) return state.loadPromise;
  if (state.loadedKey === key && Date.now() - state.loadedAt < WEEKLY_REUSE_MS && !state.dirty) {
    updateWeeklyScheduleTargets(page, state, board, state.loadedStatus || '');
    return Promise.resolve();
  }
  const promise = loadWeeklySchedulePageDataNow(page, weekStart, board, options).finally(() => {
    if (state.loadPromise === promise) { state.loadPromise = null; state.loadPromiseKey = ''; }
  });
  state.loadPromise = promise; state.loadPromiseKey = key;
  promise.then(() => { if (!state.loading && !state.loadFailed) { state.loadedKey = key; state.loadedAt = Date.now(); } });
  return promise;
}

// 팬(관리 권한 없음)은 공개 방송표 파일을 먼저 읽고, 없으면 공개 응답 하나로 받는다(SOOP 일정까지 서버에서 합쳐 줌).
async function loadFanWeeklySchedule(page, weekStart) {
  const file = await loadPublicFanPageFile(page.streamer.id, `week-${weekStart}`, 10 * 60 * 1000);
  if (file && file.weekly) return file.weekly;
  return (await callWeeklySchedule({ action: 'public', streamerId: page.streamer.id, weekStart })).data;
}

async function loadWeeklySchedulePageDataNow(page, weekStart, board, options = {}) {
  const state = weeklyScheduleGraphicStateFor(page.streamer.id);
  state.loadFailed = false;
  const requestId = ++state.loadRequestId;
  const requestedWeekStart = weekStartFromDate(weekStart);
  const weekChanged = state.weekStart !== requestedWeekStart;
  if (weekChanged) {
    state.entries = Array.from({ length: 7 }, () => ({ time: '', content: '', offline: false }));
    state.linkedEvents = Array.from({ length: 7 }, () => []);
    state.footerText = '';
    state.avatarImageId = '';
    state.savedAvatar = null;
    state.carriedForwardFrom = '';
    state.avatarUnavailable = false;
    state.selectedImage = null;
    if (state.localObjectUrl) URL.revokeObjectURL(state.localObjectUrl);
    state.localObjectUrl = '';
    state.updatedAt = 0;
  }
  state.weekStart = requestedWeekStart;
  state.loading = true;
  updateWeeklyScheduleTargets(page, state, board, '일정을 불러오는 중이에요.');
  const start = parseLocalDateKey(state.weekStart); const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start); date.setDate(date.getDate() + index); return localDateKey(date);
  });
  const months = [...new Set(dates.map((dateKey) => { const date = parseLocalDateKey(dateKey); return `${date.getFullYear()}-${date.getMonth() + 1}`; }))];
  try {
    const fanView = !page.canManage && options.carryForward !== true
      ? await loadFanWeeklySchedule(page, state.weekStart).catch(() => null) : null;
    const [saved, calendarResults] = fanView ? [{ data: fanView }, [{ data: { days: fanView.linkedDays || [] } }]] : await Promise.all([
      callWeeklySchedule({
        action: 'get', streamerId: page.streamer.id, weekStart: state.weekStart,
        carryForward: options.carryForward === true,
      }),
      Promise.all(months.map((monthKey) => {
        const [year, month] = monthKey.split('-').map(Number);
        return callCalendar({ streamerId: page.streamer.id, view: 'month', year, month, day: 1 })
          .catch((error) => ({ data: { days: [], loadError: error.message || 'SOOP 일정을 불러오지 못했어요.' } }));
      })),
    ]);
    if (requestId !== state.loadRequestId) return;
    const savedAvatarId = saved.data.avatarImageId || '';
    if (state.avatarImageId !== savedAvatarId) {
      state.selectedImage = null;
      if (state.localObjectUrl) URL.revokeObjectURL(state.localObjectUrl);
      state.localObjectUrl = '';
    }
    state.entries = Array.isArray(saved.data.entries) && saved.data.entries.length === 7
      ? saved.data.entries.map((entry) => ({ time: String(entry.time || ''), content: String(entry.content || ''), offline: entry.offline === true }))
      : Array.from({ length: 7 }, () => ({ time: '', content: '', offline: false }));
    state.footerText = typeof saved.data.footerText === 'string' ? saved.data.footerText.slice(0, 48) : '';
    state.templateId = isWeeklyTemplateId(saved.data.templateId) ? saved.data.templateId : 'default';
    state.canUseStarlight = saved.data.canUseStarlight === true;
    state.canPreviewStarlight = saved.data.canPreviewStarlight === true;
    state.previewingStarlight = false;
    state.animationEnabled = saved.data.animationEnabled !== false;
    state.avatarImageId = savedAvatarId;
    state.updatedAt = Number(saved.data.updatedAt) || 0;
    state.weekUpdatedAtByStart[state.weekStart] = state.updatedAt;
    state.savedAvatar = saved.data.avatar || null;
    state.carriedForwardFrom = typeof saved.data.carriedForwardFrom === 'string' ? saved.data.carriedForwardFrom : '';
    state.avatarUnavailable = saved.data.avatarUnavailable === true;
    const eventMap = new Map(dates.map((date) => [date, []]));
    const calendarErrors = calendarResults.map((result) => result.data.loadError).filter(Boolean);
    calendarResults.forEach((result) => (result.data.days || []).forEach((day) => {
      if (eventMap.has(day.date)) eventMap.set(day.date, day.events || []);
    }));
    state.linkedEvents = dates.map((date) => eventMap.get(date) || []);
    state.loading = false; state.dirty = false;
    state.saveStatus = state.avatarUnavailable ? '아바타 이미지를 불러오지 못했어요. 갤러리에서 다시 선택해 주세요.' : '';
    const statusMessages = [];
    if (state.carriedForwardFrom) statusMessages.push('이전 방송표의 내용을 가져왔어요.');
    if (state.avatarUnavailable) statusMessages.push('아바타 이미지는 갤러리에서 다시 선택해 주세요.');
    if (calendarErrors.length) statusMessages.push('SOOP 일정을 불러오지 못해 저장된 방송표만 표시하고 있어요.');
    state.loadedStatus = statusMessages.join(' ');
    updateWeeklyScheduleTargets(page, state, board, statusMessages.join(' '));
  } catch (error) {
    if (requestId !== state.loadRequestId) return;
    state.loading = false; state.loadFailed = true;
    const rawMessage = String(error && error.message || '');
    const message = /\binternal\b|\bnot[- ]found\b|unknown error/i.test(rawMessage)
      ? '주간 방송표를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
      : rawMessage || '일정을 불러오지 못했어요.';
    updateWeeklyScheduleTargets(page, state, board, message);
  }
}

export function renderCalendarSection(page) {
  const state = weeklyScheduleGraphicStateFor(page.streamer.id);
  const canManage = page.unverified !== true && (page.isOwner || (app.isAdminUser && editUiAllowed(page)));
  const mobileScheduleMedia = window.matchMedia('(max-width: 720px)');
  const section = document.createElement('section');
  section.className = 'weekly-schedule-board content-card'; section.id = 'calendarSection';
  const heading = document.createElement('header'); heading.className = 'weekly-schedule-board-heading';
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'STREAMER SCHEDULE';
  const title = document.createElement('h2'); title.className = 'weekly-schedule-title weekly-schedule-sr-title'; title.textContent = weeklyScheduleWeekTitle(page.streamer.nickname, state.weekStart);
  const dateRange = document.createElement('p'); dateRange.className = 'weekly-schedule-date-range';
  const startDate = parseLocalDateKey(state.weekStart); const endDate = new Date(startDate); endDate.setDate(endDate.getDate() + 6);
  dateRange.textContent = `${formatWeeklyScheduleDate(startDate)} – ${formatWeeklyScheduleDate(endDate)}`;
  const status = document.createElement('p'); status.className = 'weekly-schedule-status'; status.setAttribute('role', 'status');
  heading.append(eyebrow, title, dateRange, status);

  const imageFrame = document.createElement('div'); imageFrame.className = 'weekly-schedule-board-frame';
  const canvas = document.createElement('canvas'); canvas.width = WEEKLY_SCHEDULE_LAYOUT.width; canvas.height = WEEKLY_SCHEDULE_LAYOUT.height; canvas.className = 'weekly-schedule-board-canvas';
  const avatar = document.createElement('img'); avatar.className = 'weekly-schedule-board-avatar'; avatar.alt = `${page.streamer.nickname} 갤러리 이미지`; avatar.hidden = true;
  const previous = createWeeklyScheduleStageArrow('previous');
  const next = createWeeklyScheduleStageArrow('next');
  positionWeeklyStage(weeklyTemplateOf(state), { avatar, previous, next });
  const dateCaption = document.createElement('p'); dateCaption.className = 'weekly-schedule-date-caption';
  const mobileList = document.createElement('div'); mobileList.className = 'weekly-schedule-mobile-list';
  imageFrame.append(canvas, avatar, previous, next, dateCaption, mobileList);
  const templates = new Map();
  let boardDrawRequest = 0;
  const ctx = canvas.getContext('2d');
  function drawBoard() {
    if (!ctx) return;
    const drawRequest = ++boardDrawRequest;
    const tpl = weeklyTemplateOf(state);
    const templateId = tpl.id;
    applyWeeklyEffects(imageFrame, tpl, state.animationEnabled);
    applyWeeklyInkVars(imageFrame, tpl);
    positionWeeklyStage(tpl, { avatar, previous, next });
    if (!templates.has(templateId)) {
      const img = new Image();
      const ready = new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; });
      img.src = new URL(tpl.image, import.meta.url).href;
      templates.set(templateId, { img, ready });
    }
    const template = templates.get(templateId);
    return template.ready.then(async () => {
      if (templateId !== tpl.id || tpl !== weeklyTemplateOf(state)) return;
      await ensureWeeklyScheduleFonts();
      if (drawRequest !== boardDrawRequest) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (template.img.naturalWidth) ctx.drawImage(template.img, 0, 0, canvas.width, canvas.height);
      const weekStart = parseLocalDateKey(state.weekStart); const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6);
      ctx.save();
      drawWeeklyScheduleTitle(ctx, weeklyScheduleWeekTitle(page.streamer.nickname, state.weekStart), weeklyTemplateOf(state));
      const defaultFooterText = `${formatWeeklyScheduleDate(weekStart)} – ${formatWeeklyScheduleDate(weekEnd)}`;
      const footerText = state.footerText || defaultFooterText;
      dateCaption.textContent = footerText;
      ctx.fillStyle = tpl.ink.footer;
      ctx.shadowColor = '#ffffffd9'; ctx.shadowBlur = 3;
      const footer = tpl.layout.footer;
      drawWeeklyScheduleFooterText(ctx, footerText, footer.centerX, footer.centerY, footer.maxWidth); ctx.shadowBlur = 0;
      const days = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
      tpl.layout.days.forEach((rect, index) => {
        const { x, y, w, h } = rect; const entry = state.entries[index] || {}; const font = rect.font;
        const linked = state.linkedEvents[index] || [];
        const lines = [];
        const isOffline = entry.offline === true;
        if (isOffline) lines.push('휴방');
        else if (entry.content) lines.push(entry.content);
        if (!isOffline) linked.forEach((event) => lines.push(`${event.time ? `${event.time} ` : ''}${event.title || event.typeName || '방송 일정'}`));
        const linkedHoliday = linked.some((event) => event.typeName === '휴방');
        const firstLine = isOffline ? '' : linkedHoliday ? '휴방' : (normalizeGraphicTime(entry.time) || linked.find((event) => event.time)?.time || '');
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const timeBox = weeklyScheduleRegion(rect, rect.time);
        const contentBox = weeklyScheduleRegion(rect, rect.content);
        ctx.fillStyle = tpl.ink.time; ctx.font = `800 ${font.time}px Jua, "Gowun Dodum", sans-serif`;
        if (firstLine) ctx.fillText(firstLine, timeBox.x + timeBox.w / 2, timeBox.y + timeBox.h / 2, timeBox.w);
        const fontSize = isOffline ? font.offline : font.content;
        ctx.fillStyle = isOffline ? tpl.ink.offlineDisplay : tpl.ink.content;
        ctx.font = isOffline ? `800 ${fontSize}px Jua, "Gowun Dodum", sans-serif` : `700 ${fontSize}px Gowun Dodum, sans-serif`;
        const lineHeight = isOffline ? font.offlineLine : font.line;
        const shown = lines.flatMap((line) => wrapWeeklyScheduleCanvasText(ctx, line, contentBox.w, Math.max(1, Math.floor(contentBox.h / lineHeight)))).slice(0, Math.floor(contentBox.h / lineHeight));
        const centerY = contentBox.y + contentBox.h / 2; const startY = centerY - ((shown.length - 1) * lineHeight) / 2;
        shown.forEach((line, lineIndex) => {
          ctx.fillText(line, contentBox.x + contentBox.w / 2, startY + lineIndex * lineHeight, contentBox.w);
        });
        ctx.fillStyle = tpl.ink.weekday; ctx.font = `800 ${font.weekday}px Jua, "Gowun Dodum", sans-serif`;
        ctx.fillText(days[index], x + w / 2, y + h * rect.weekdayY, w - 24);
      });
      ctx.restore();
      mobileList.replaceChildren();
      days.forEach((weekday, index) => {
        const row = document.createElement('article'); row.className = 'weekly-schedule-mobile-day';
        const date = new Date(weekStart); date.setDate(date.getDate() + index);
        const label = document.createElement('strong');
        const fullDayLabel = `${date.getMonth() + 1}월 ${date.getDate()}일 ${weekday}`;
        //  디자인 3: 요일 라벨을 한 줄로 고정하려고 "11/9 월" 형태로 줄인다(스크린리더에는 전체 날짜를 읽어 준다).
        if (isFanpageLayoutThree(app.currentPage)) { label.textContent = `${date.getMonth() + 1}/${date.getDate()} ${String(weekday).charAt(0)}`; label.setAttribute('aria-label', fullDayLabel); }
        else label.textContent = fullDayLabel;
        const details = document.createElement('p');
        const entry = state.entries[index] || {}; const linked = state.linkedEvents[index] || [];
        const lines = [];
        if (entry.offline) lines.push('휴방');
        else {
          if (entry.time || entry.content) lines.push(`${entry.time || '시간 미정'}${entry.content ? ` · ${entry.content}` : ''}`);
          linked.forEach((event) => lines.push(`${event.time ? `${event.time} ` : ''}${event.title || event.typeName || '방송 일정'}`));
        }
        details.textContent = lines.length ? lines.join(' / ') : '등록된 일정 없음';
        if (!lines.length) row.classList.add('is-empty');
        row.append(label, details); mobileList.append(row);
      });
      const savedAvatarUrl = state.selectedImage?.thumbUrl || state.savedAvatar?.thumbUrl
        || state.selectedImage?.imageUrl || state.savedAvatar?.imageUrl || '';
      avatar.hidden = !savedAvatarUrl;
      if (savedAvatarUrl && avatar.src !== savedAvatarUrl) avatar.src = savedAvatarUrl;
    });
  }
  section._drawWeeklyBoard = drawBoard;
  const edit = canManage ? document.createElement('button') : null;
  let editPrompt = null;
  if (edit) {
    edit.type = 'button'; edit.className = 'weekly-schedule-board-edit';
    edit.setAttribute('aria-label', '방송표 편집'); edit.title = '방송표 편집';
    edit.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
    edit.addEventListener('click', (event) => { event.stopPropagation(); if (!mobileScheduleMedia.matches) openWeeklyScheduleDialog(page); });
    imageFrame.append(edit);
  } else {
    editPrompt = createStreamerEditVerificationPrompt(page, '주간 방송표');
    if (editPrompt) {
      editPrompt.classList.add('weekly-schedule-board-edit');
      editPrompt.setAttribute('aria-label', '주간 방송표 수정: 스트리머 인증하기');
      imageFrame.append(editPrompt);
    }
  }
  const openSchedule = () => {
    if (canOpenWeeklyScheduleEditor(page) && !mobileScheduleMedia.matches) openWeeklyScheduleDialog(page);
    else openWeeklyScheduleViewDialog(page, section);
  };
  imageFrame.addEventListener('click', openSchedule);
  imageFrame.addEventListener('keydown', (event) => {
    if (event.target !== imageFrame) return;
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openSchedule(); }
  });
  const syncScheduleActivation = () => {
    imageFrame.tabIndex = 0; imageFrame.setAttribute('role', 'group');
    imageFrame.setAttribute('aria-label', `주간 방송표. 클릭하거나 Enter를 눌러 ${canManage && !mobileScheduleMedia.matches ? '편집' : '크게 보기'}할 수 있습니다. 양쪽 화살표로 주차를 이동합니다.`);
    if (edit) edit.hidden = mobileScheduleMedia.matches;
    if (editPrompt) editPrompt.hidden = mobileScheduleMedia.matches;
  };
  syncScheduleActivation();
  if (typeof mobileScheduleMedia.addEventListener === 'function') mobileScheduleMedia.addEventListener('change', syncScheduleActivation);
  else mobileScheduleMedia.addListener(syncScheduleActivation);
  section._cleanupWeeklyScheduleViewport = () => {
    if (typeof mobileScheduleMedia.removeEventListener === 'function') mobileScheduleMedia.removeEventListener('change', syncScheduleActivation);
    else mobileScheduleMedia.removeListener(syncScheduleActivation);
  };
  previous.addEventListener('click', (event) => {
    event.stopPropagation();
    const date = parseLocalDateKey(state.weekStart); date.setDate(date.getDate() - 7);
    void loadWeeklySchedulePageData(page, localDateKey(date), section);
  });
  next.addEventListener('click', (event) => {
    event.stopPropagation();
    const date = parseLocalDateKey(state.weekStart); date.setDate(date.getDate() + 7);
    void loadWeeklySchedulePageData(page, localDateKey(date), section, { carryForward: true });
  });
  section.append(heading, imageFrame);
  drawBoard();
  void loadWeeklySchedulePageData(page, state.weekStart, section);
  return section;
}

//  ── 고급 템플릿 특수효과 ─────────────────────────────────────────────
//  캔버스 위에 얹는 장식 레이어라 PNG 저장에는 들어가지 않고, 클릭·입력은 그대로 통과한다.
const weeklyFxPointerQuery = window.matchMedia?.('(hover: hover) and (pointer: fine)');
const weeklyFxReducedQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const weeklyFxObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => entries.forEach((entry) => entry.target.classList.toggle('weekly-fx-paused', !entry.isIntersecting)))
  : null;
const weeklyFxPercent = (value, total) => `${(value / total) * 100}%`;

function applyWeeklyEffects(frame, template, enabled) {
  const effects = enabled !== false ? template.effects : null;
  frame.classList.toggle('weekly-schedule-starlight', effects?.ambient === 'starlight');
  let layer = frame.querySelector(':scope > .weekly-fx-layer');
  const key = effects ? template.id : '';
  if ((layer?.dataset.fx || '') === key) return;
  if (layer) { weeklyFxObserver?.unobserve(layer); layer.remove(); }
  frame._weeklyFx = null;
  if (!effects) return;
  layer = document.createElement('div');
  layer.className = `weekly-fx-layer weekly-fx-${effects.ambient}`;
  layer.dataset.fx = key; layer.setAttribute('aria-hidden', 'true');
  effects.spots.forEach(([kind, x, y, w, h, delay]) => {
    const spot = document.createElement('span'); spot.className = `weekly-fx-spot weekly-fx-${kind}`;
    Object.assign(spot.style, {
      left: weeklyFxPercent(x, WEEKLY_WIDTH), top: weeklyFxPercent(y, WEEKLY_HEIGHT),
      width: weeklyFxPercent(w, WEEKLY_WIDTH), height: weeklyFxPercent(h, WEEKLY_HEIGHT),
    });
    spot.style.setProperty('--fx-delay', `${delay}s`);
    layer.append(spot);
  });
  let hover = null;
  if (effects.hover) { hover = document.createElement('span'); hover.className = `weekly-fx-hover weekly-fx-hover-${effects.hover}`; hover.hidden = true; layer.append(hover); }
  frame.append(layer);
  frame._weeklyFx = { template, effects, layer, hover, lastAt: 0 };
  weeklyFxObserver?.observe(layer);
  installWeeklyPointerEffects(frame);
}

function weeklyFxEditing(frame) {
  const active = document.activeElement;
  return Boolean(active && frame.contains(active) && (active.matches('input,textarea,select') || active.isContentEditable));
}

function spawnWeeklyFxParticle(fx, kind, x, y) {
  if (fx.layer.querySelectorAll('.weekly-fx-particle').length >= 12) return;
  const particle = document.createElement('span');
  particle.className = `weekly-fx-particle weekly-fx-p-${kind}`;
  particle.style.left = `${x}px`; particle.style.top = `${y}px`;
  if (kind === 'stardust') {
    particle.textContent = Math.random() > 0.45 ? '✦' : '✧';
    particle.style.setProperty('--spark-size', `${16 + Math.random() * 16}px`);
    particle.style.setProperty('--spark-rotate', `${Math.round(Math.random() * 70 - 35)}deg`);
  }
  particle.style.setProperty('--fx-dx', `${Math.round(Math.random() * 40 - 20)}px`);
  fx.layer.append(particle);
  particle.addEventListener('animationend', () => particle.remove(), { once: true });
  window.setTimeout(() => particle.remove(), 1600);
}

function installWeeklyPointerEffects(frame) {
  if (frame._weeklyFxInstalled) return;
  frame._weeklyFxInstalled = true;
  const allowed = () => frame._weeklyFx && weeklyFxPointerQuery?.matches && !weeklyFxReducedQuery?.matches
    && !frame._weeklyFx.layer.classList.contains('weekly-fx-paused') && !weeklyFxEditing(frame);
  let pending = null;
  frame.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || !allowed()) return;
    pending = event;
    if (frame._weeklyFxFrame) return;
    frame._weeklyFxFrame = requestAnimationFrame(() => {
      frame._weeklyFxFrame = 0;
      const fx = frame._weeklyFx; const move = pending; if (!fx || !move) return;
      const bounds = fx.layer.getBoundingClientRect();
      if (!bounds.width) return;
      const x = move.clientX - bounds.left; const y = move.clientY - bounds.top;
      if (fx.hover) {
        const ix = (x / bounds.width) * WEEKLY_WIDTH; const iy = (y / bounds.height) * WEEKLY_HEIGHT;
        const day = fx.template.layout.days.find((rect) => ix >= rect.x && ix <= rect.x + rect.w && iy >= rect.y && iy <= rect.y + rect.h);
        fx.hover.hidden = !day;
        if (day) Object.assign(fx.hover.style, {
          left: weeklyFxPercent(day.x, WEEKLY_WIDTH), top: weeklyFxPercent(day.y, WEEKLY_HEIGHT),
          width: weeklyFxPercent(day.w, WEEKLY_WIDTH), height: weeklyFxPercent(day.h, WEEKLY_HEIGHT),
        });
      }
      const now = performance.now();
      if (!fx.effects.pointer || now - fx.lastAt < 70) return;
      fx.lastAt = now;
      spawnWeeklyFxParticle(fx, fx.effects.pointer, x, y);
    });
  });
  frame.addEventListener('pointerleave', () => { if (frame._weeklyFx?.hover) frame._weeklyFx.hover.hidden = true; });
  // 레트로 아케이드: 클릭하면 픽셀 조각이 터진다(소리 없음).
  frame.addEventListener('click', (event) => {
    const fx = frame._weeklyFx;
    if (!fx || fx.effects.pointer !== 'pixel' || !allowed()) return;
    const bounds = fx.layer.getBoundingClientRect();
    for (let i = 0; i < 5; i += 1) spawnWeeklyFxParticle(fx, 'coin', event.clientX - bounds.left, event.clientY - bounds.top);
  });
}

function renderWeeklyScheduleViewDialog(page, board) {
  const state = weeklyScheduleGraphicStateFor(page.streamer.id);
  const canManage = page.unverified !== true && editUiAllowed(page) && (page.isOwner === true || page.isStreamerOwner === true || app.isAdminUser);
  const dialog = document.createElement('dialog'); dialog.className = `account-dialog weekly-schedule-view-dialog${canManage ? '' : ' weekly-schedule-view-public'}`;
  dialog.setAttribute('aria-label', '주간 방송표');
  const card = document.createElement('section'); card.className = 'account-dialog-card weekly-schedule-view-card';
  const header = document.createElement('header'); header.className = 'weekly-schedule-view-heading';
  const title = document.createElement('h2'); title.className = 'weekly-schedule-title weekly-schedule-sr-title';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button profile-settings-close'; close.setAttribute('aria-label', '주간 방송표 닫기'); close.textContent = '×';
  header.append(title, close);
  const dateRange = document.createElement('p'); dateRange.className = 'weekly-schedule-date-range';
  const readingHint = document.createElement('p'); readingHint.className = 'weekly-schedule-view-hint'; readingHint.textContent = '주간 일정은 누구나 열람할 수 있어요.';
  const status = document.createElement('p'); status.className = 'weekly-schedule-status'; status.setAttribute('role', 'status');
  const frame = document.createElement('div'); frame.className = 'weekly-schedule-view-frame';
  const canvas = document.createElement('canvas'); canvas.width = WEEKLY_SCHEDULE_LAYOUT.width; canvas.height = WEEKLY_SCHEDULE_LAYOUT.height; canvas.className = 'weekly-schedule-view-canvas'; canvas.setAttribute('aria-label', '주간 방송표 미리보기');
  const avatar = document.createElement('img'); avatar.className = 'weekly-schedule-board-avatar'; avatar.alt = `${page.streamer.nickname} 갤러리 이미지`; avatar.hidden = true;
  const previous = createWeeklyScheduleStageArrow('previous');
  const next = createWeeklyScheduleStageArrow('next');
  positionWeeklyStage(weeklyTemplateOf(state), { avatar, previous, next });
  frame.append(canvas, avatar, previous, next);
  const detailsHeading = document.createElement('h3'); detailsHeading.className = 'weekly-schedule-view-details-title'; detailsHeading.textContent = '요일별 일정';
  const footerCaption = document.createElement('p'); footerCaption.className = 'weekly-schedule-view-footer-caption';
  const details = document.createElement('div'); details.className = 'weekly-schedule-view-details';
  card.append(header, dateRange, readingHint, status, frame, footerCaption, detailsHeading, details); dialog.append(card);
  const ctx = canvas.getContext('2d');
  const weekdays = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
  async function drawView() {
    await board?._drawWeeklyBoard?.();
    const viewTemplate = weeklyTemplateOf(state);
    applyWeeklyEffects(frame, viewTemplate, state.animationEnabled);
    positionWeeklyStage(viewTemplate, { avatar, previous, next });
    const sourceCanvas = board?.querySelector('.weekly-schedule-board-canvas');
    if (ctx && sourceCanvas) ctx.drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
    const sourceAvatar = board?.querySelector('.weekly-schedule-board-avatar');
    avatar.hidden = !sourceAvatar || sourceAvatar.hidden;
    if (!avatar.hidden && sourceAvatar.src !== avatar.src) avatar.src = sourceAvatar.src;
    title.textContent = weeklyScheduleWeekTitle(page.streamer.nickname, state.weekStart);
    const start = parseLocalDateKey(state.weekStart); const end = new Date(start); end.setDate(end.getDate() + 6);
    dateRange.textContent = `${formatWeeklyScheduleDate(start)} – ${formatWeeklyScheduleDate(end)}`;
    footerCaption.textContent = state.footerText || dateRange.textContent;
    details.replaceChildren();
    weekdays.forEach((weekday, index) => {
      const date = new Date(start); date.setDate(date.getDate() + index);
      const entry = state.entries[index] || {}; const linked = state.linkedEvents[index] || [];
      const item = document.createElement('article'); item.className = 'weekly-schedule-view-day';
      const label = document.createElement('h4'); label.textContent = `${date.getMonth() + 1}월 ${date.getDate()}일 ${weekday}`;
      const lines = [];
      if (entry.offline) lines.push('휴방');
      else {
        if (entry.time || entry.content) lines.push(`${entry.time || '시간 미정'}${entry.content ? ` · ${entry.content}` : ''}`);
        linked.forEach((event) => lines.push(`${event.time ? `${event.time} ` : ''}${event.title || event.typeName || '방송 일정'}`.trim()));
      }
      const text = document.createElement('p'); text.textContent = lines.length ? lines.join(' / ') : '등록된 일정 없음';
      item.append(label, text); details.append(item);
    });
  }
  const moveWeek = (offset) => {
    const date = parseLocalDateKey(state.weekStart); date.setDate(date.getDate() + offset * 7);
    void loadWeeklySchedulePageData(page, localDateKey(date), dialog, { carryForward: offset > 0 });
  };
  previous.addEventListener('click', (event) => { event.stopPropagation(); moveWeek(-1); });
  next.addEventListener('click', (event) => { event.stopPropagation(); moveWeek(1); });
  close.addEventListener('click', () => dialog.close());
  dialog._drawWeeklyBoard = drawView;
  dialog._weeklyScheduleSourceBoard = board;
  dialog.addEventListener('close', () => dialog.remove());
  return dialog;
}

function openWeeklyScheduleViewDialog(page, board) {
  if (!board?._weeklyScheduleViewDialog?.isConnected) {
    const dialog = renderWeeklyScheduleViewDialog(page, board);
    board._weeklyScheduleViewDialog = dialog; document.body.append(dialog);
  }
  const dialog = board._weeklyScheduleViewDialog;
  dialog._drawWeeklyBoard?.();
  showFanPageModal(dialog);
}

function openFanPageScheduleDialog(selectedDate) {
  const dialog = $('fanPageScheduleDialog');
  if (!dialog) return;
  const form = dialog.querySelector('form');
  form.reset();
  form.querySelector('[name="date"]').value = selectedDate || localDateKey(new Date());
  showFanPageModal(dialog);
}

function selectCalendarDate(streamerId, state, date) {
  const changesMonth = state.view === 'month'
    && (date.getFullYear() !== state.year || date.getMonth() + 1 !== state.month);
  state.selectedDate = localDateKey(date);
  state.year = date.getFullYear();
  state.month = date.getMonth() + 1;
  if (changesMonth) {
    state.error = ''; state.days = []; state.fetchedAt = null; state.stale = false;
    refreshCalendarSection(streamerId);
    loadCalendar(streamerId);
  } else refreshCalendarSection(streamerId);
}

async function deleteFanPageSchedule(page, event, button) {
  if (!event || event.source !== 'fanpage' || !event.id || button.disabled) return;
  if (!window.confirm(`“${event.title || '이 일정'}” 일정을 삭제할까요?`)) return;
  button.disabled = true;
  button.textContent = '삭제 중…';
  try {
    await callScheduleDelete({ streamerId: page.streamer.id, eventId: event.id });
    const state = calendarStateFor(page.streamer.id);
    state.requestId += 1;
    state.days = (state.days || []).map((day) => ({
      ...day,
      events: (day.events || []).filter((item) => !(item.source === 'fanpage' && item.id === event.id)),
    })).filter((day) => day.events.length);
    state.fetchedAt = null; state.stale = false; state.error = ''; state.loading = false;
    showToast('팬페이지 일정을 삭제했어요.');
    refreshCalendarSection(page.streamer.id);
    loadCalendar(page.streamer.id);
  } catch (error) {
    showToast(error.message || '일정을 삭제하지 못했어요.');
  } finally {
    button.disabled = false;
    button.textContent = '삭제';
  }
}

function renderFanPageScheduleDialog(page) {
  const dialog = document.createElement('dialog'); dialog.id = 'fanPageScheduleDialog';
  dialog.className = 'account-dialog calendar-editor-dialog';
  dialog.setAttribute('aria-labelledby', 'calendarEditorTitle');
  const form = document.createElement('form'); form.className = 'account-dialog-card calendar-editor-form';
  const heading = document.createElement('div'); heading.className = 'profile-editor-heading';
  const title = document.createElement('h2'); title.id = 'calendarEditorTitle'; title.textContent = '팬페이지 일정 추가';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button profile-settings-close';
  close.setAttribute('aria-label', '일정 창 닫기'); close.textContent = '×'; close.addEventListener('click', () => dialog.close());
  heading.append(title, close);

  const fields = document.createElement('div'); fields.className = 'calendar-editor-grid';
  const dateLabel = document.createElement('label'); dateLabel.className = 'profile-editor-field'; dateLabel.textContent = '날짜';
  const date = document.createElement('input'); date.type = 'date'; date.name = 'date'; date.required = true;
  dateLabel.append(date);
  const timeLabel = document.createElement('label'); timeLabel.className = 'profile-editor-field'; timeLabel.textContent = '시간';
  const time = document.createElement('input'); time.type = 'time'; time.name = 'time';
  timeLabel.append(time);
  const typeLabel = document.createElement('label'); typeLabel.className = 'profile-editor-field'; typeLabel.textContent = '일정 종류';
  const type = document.createElement('select'); type.name = 'typeName';
  ['방송예정', '방송', '합방', '휴방', '기타'].forEach((value) => {
    const option = document.createElement('option'); option.value = value; option.textContent = value; type.append(option);
  });
  typeLabel.append(type);
  const titleLabel = document.createElement('label'); titleLabel.className = 'profile-editor-field calendar-editor-wide'; titleLabel.textContent = '일정 이름';
  const eventTitle = document.createElement('input'); eventTitle.type = 'text'; eventTitle.name = 'title'; eventTitle.maxLength = 200;
  eventTitle.placeholder = '예: 오늘 저녁 합방'; eventTitle.required = true;
  titleLabel.append(eventTitle);
  fields.append(dateLabel, timeLabel, typeLabel, titleLabel);

  const note = document.createElement('p'); note.className = 'calendar-editor-note';
  note.textContent = '추가한 일정은 SOOP 캘린더 일정과 함께 표시됩니다.';
  const footer = document.createElement('div'); footer.className = 'profile-editor-footer calendar-editor-footer';
  const hint = document.createElement('small'); hint.textContent = '일정은 팬페이지 서버에 저장됩니다.';
  const actions = document.createElement('div'); actions.className = 'profile-editor-footer-actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소'; cancel.addEventListener('click', () => dialog.close());
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = '일정 추가';
  actions.append(cancel, save); footer.append(hint, actions);
  form.append(heading, fields, note, footer);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || save.disabled) return;
    save.disabled = true; save.textContent = '저장 중…';
    try {
      await callScheduleAdd({
        streamerId: page.streamer.id,
        date: date.value,
        time: time.value,
        typeName: type.value,
        title: eventTitle.value.trim(),
      });
      const state = calendarStateFor(page.streamer.id);
      const addedDate = parseLocalDateKey(date.value);
      state.selectedDate = date.value; state.year = addedDate.getFullYear(); state.month = addedDate.getMonth() + 1;
      state.days = []; state.fetchedAt = null; state.stale = false; state.error = '';
      dialog.close(); form.reset();
      showToast('팬페이지 일정을 추가했어요.');
      refreshCalendarSection(page.streamer.id);
      loadCalendar(page.streamer.id);
    } catch (error) {
      showToast(error.message || '일정을 추가하지 못했어요.');
    } finally {
      save.disabled = false; save.textContent = '일정 추가';
    }
  });
  dialog.append(form);
  return dialog;
}

export function weeklyScheduleGraphicStateFor(streamerId) {
  if (!weeklyScheduleGraphicStates.has(streamerId)) {
    const todayParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date()).map((part) => [part.type, part.value]));
    const monday = parseLocalDateKey(`${todayParts.year}-${todayParts.month}-${todayParts.day}`);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    weeklyScheduleGraphicStates.set(streamerId, {
      weekStart: localDateKey(monday),
      footerText: '',
      templateId: 'default',
      canUseStarlight: false,
      canPreviewStarlight: false,
      previewingStarlight: false,
      animationEnabled: true,
      selectedImage: null,
      avatarImageId: '',
      entries: Array.from({ length: 7 }, () => ({ time: '', content: '', offline: false })),
      linkedEvents: Array.from({ length: 7 }, () => []),
      updatedAt: 0,
      weekUpdatedAtByStart: {},
      carriedForwardFrom: '',
      avatarUnavailable: false,
      loading: false,
      loadRequestId: 0,
      saveTimer: 0,
      savePromise: null,
      saveStatus: '',
      dirty: false,
      localObjectUrl: '',
      galleryItems: [],
      galleryLoaded: false,
      galleryNextOffset: 0,
      galleryHasMore: false,
      galleryLoading: false,
      galleryOpen: false,
      uploadOpen: false,
      uploadBusy: false,
    });
  }
  return weeklyScheduleGraphicStates.get(streamerId);
}

export function renderWeeklyScheduleDialog(page) {
  const state = weeklyScheduleGraphicStateFor(page.streamer.id);
  const dialog = document.createElement('dialog');
  dialog.id = 'weeklyScheduleGraphicDialog'; dialog.className = 'account-dialog weekly-schedule-dialog';
  const card = document.createElement('div'); card.className = 'account-dialog-card weekly-schedule-card';
  const header = document.createElement('div'); header.className = 'profile-editor-heading';
  const headingCopy = document.createElement('div');
  const title = document.createElement('h2'); title.id = 'weeklyScheduleGraphicTitle'; title.textContent = weeklyScheduleWeekTitle(page.streamer.nickname, state.weekStart);
  title.className = 'weekly-schedule-editor-title';
  const previousWeek = document.createElement('button'); previousWeek.type = 'button'; previousWeek.className = 'weekly-schedule-arrow'; previousWeek.setAttribute('aria-label', '이전 주 일정'); previousWeek.textContent = '‹';
  const nextWeek = document.createElement('button'); nextWeek.type = 'button'; nextWeek.className = 'weekly-schedule-arrow'; nextWeek.setAttribute('aria-label', '다음 주 일정'); nextWeek.textContent = '›';
  headingCopy.append(title);
  const saveStatus = document.createElement('span'); saveStatus.className = 'weekly-schedule-save-status weekly-schedule-header-status'; saveStatus.setAttribute('role', 'status');
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button profile-settings-close';
  close.setAttribute('aria-label', '방송표 편집 닫기'); close.textContent = '×';
  header.append(headingCopy, saveStatus, close);

  const form = document.createElement('form'); form.className = 'weekly-schedule-form';
  form.addEventListener('submit', (event) => event.preventDefault());
  const meta = document.createElement('div'); meta.className = 'weekly-schedule-meta';
  const titleField = document.createElement('label'); titleField.className = 'profile-editor-field'; titleField.textContent = '방송표 제목';
  const graphicTitle = document.createElement('input'); graphicTitle.name = 'graphicTitle'; graphicTitle.type = 'text'; graphicTitle.maxLength = 70;
  graphicTitle.value = weeklyScheduleWeekTitle(page.streamer.nickname, state.weekStart); graphicTitle.readOnly = true;
  titleField.append(graphicTitle);
  const weekField = document.createElement('label'); weekField.className = 'profile-editor-field'; weekField.textContent = '월요일 날짜';
  const weekInput = document.createElement('input'); weekInput.name = 'weekStart'; weekInput.type = 'date'; weekInput.required = true; weekInput.value = state.weekStart;
  weekField.append(weekInput);
  meta.append(titleField, weekField); meta.hidden = true;

  let linkedEventsOpen = false;
  const linkedEventsToggle = document.createElement('button'); linkedEventsToggle.type = 'button'; linkedEventsToggle.className = 'weekly-schedule-linked-toggle';
  linkedEventsToggle.hidden = true; linkedEventsToggle.setAttribute('aria-expanded', 'false');
  const linkedEventsPanel = document.createElement('section'); linkedEventsPanel.className = 'weekly-schedule-linked-events';
  linkedEventsPanel.id = 'weeklyScheduleLinkedEvents'; linkedEventsToggle.setAttribute('aria-controls', linkedEventsPanel.id);
  const linkedEventsHeading = document.createElement('strong'); linkedEventsHeading.textContent = '자동 연동 일정';
  const linkedEventsList = document.createElement('div'); linkedEventsList.className = 'weekly-schedule-linked-list';
  linkedEventsPanel.append(linkedEventsHeading, linkedEventsList);
  linkedEventsPanel.hidden = true;

  const imageTools = document.createElement('dialog'); imageTools.className = 'account-dialog weekly-schedule-image-tools';
  imageTools.setAttribute('aria-label', '갤러리 이미지 선택 및 등록');
  const imageCard = document.createElement('div'); imageCard.className = 'account-dialog-card weekly-schedule-gallery-card';
  const imageHeading = document.createElement('div'); imageHeading.className = 'weekly-schedule-image-heading';
  const imageLabel = document.createElement('strong'); imageLabel.textContent = '갤러리 이미지';
  const imageNote = document.createElement('small'); imageNote.textContent = '갤러리에서 선택하거나 직접 업로드해 주세요. 업로드한 이미지는 스크린샷 분류로 갤러리에도 등록됩니다.';
  const closeImageTools = document.createElement('button'); closeImageTools.type = 'button'; closeImageTools.className = 'button profile-settings-close weekly-schedule-image-tools-close'; closeImageTools.setAttribute('aria-label', '갤러리 이미지 창 닫기'); closeImageTools.textContent = '×';
  imageHeading.append(imageLabel, imageNote, closeImageTools);
  const imageActions = document.createElement('div'); imageActions.className = 'weekly-schedule-image-actions';
  const chooseImage = document.createElement('button'); chooseImage.type = 'button'; chooseImage.className = 'button'; chooseImage.textContent = '갤러리에서 선택';
  const uploadImage = document.createElement('button'); uploadImage.type = 'button'; uploadImage.className = 'button'; uploadImage.textContent = '직접 이미지 업로드';
  const clearImage = document.createElement('button'); clearImage.type = 'button'; clearImage.className = 'button weekly-schedule-clear-image'; clearImage.textContent = '선택 이미지 제거';
  imageActions.append(chooseImage, uploadImage, clearImage);
  const selectedImageNote = document.createElement('p'); selectedImageNote.className = 'weekly-schedule-selected-image'; selectedImageNote.textContent = '왼쪽 사진 영역을 눌러 선택해 주세요.';

  const galleryPanel = document.createElement('div'); galleryPanel.className = 'weekly-schedule-gallery-picker'; galleryPanel.hidden = true;
  const galleryStatus = document.createElement('p'); galleryStatus.className = 'weekly-schedule-gallery-status'; galleryStatus.setAttribute('role', 'status');
  const galleryGrid = document.createElement('div'); galleryGrid.className = 'weekly-schedule-gallery-grid';
  const galleryMore = document.createElement('button'); galleryMore.type = 'button'; galleryMore.className = 'button'; galleryMore.textContent = '갤러리 이미지 더 보기';
  galleryPanel.append(galleryStatus, galleryGrid, galleryMore);

  const uploadPanel = document.createElement('div'); uploadPanel.className = 'weekly-schedule-upload-panel'; uploadPanel.hidden = true;
  const uploadFields = document.createElement('div'); uploadFields.className = 'weekly-schedule-upload-fields';
  const categoryLabel = document.createElement('label'); categoryLabel.className = 'profile-editor-field'; categoryLabel.textContent = '갤러리 분류';
  const category = document.createElement('select'); category.name = 'galleryCategory';
  [['screenshot', '스크린샷'], ['ai-art', 'AI 일러스트'], ['fan-art', '팬아트'], ['meme', '밈'], ['etc', '기타']].forEach(([value, label]) => {
    const option = document.createElement('option'); option.value = value; option.textContent = label; category.append(option);
  });
  categoryLabel.append(category);
  const fileLabel = document.createElement('label'); fileLabel.className = 'profile-editor-field'; fileLabel.textContent = '이미지 파일';
  const fileInput = document.createElement('input'); fileInput.type = 'file'; fileInput.accept = 'image/jpeg,image/png,image/webp,image/gif';
  // 파일 선택기 취소도 cancel 이벤트를 발생시킨다. 이 이벤트가 모달의 Esc 취소 처리로
  // 전달되는 브라우저에서도 부모 편집 모달이 닫히지 않도록 입력 요소에서 차단한다.
  fileInput.addEventListener('cancel', (event) => event.stopPropagation());
  fileLabel.append(fileInput); uploadFields.append(categoryLabel, fileLabel);
  const uploadNote = document.createElement('small'); uploadNote.className = 'weekly-schedule-upload-note';
  uploadNote.textContent = '갤러리와 같은 jpg/png/webp/gif 형식, 최대 15MB입니다. 썸네일도 함께 생성돼요.';
  const uploadStatus = document.createElement('p'); uploadStatus.className = 'weekly-schedule-upload-status'; uploadStatus.setAttribute('role', 'status');
  const uploadSubmit = document.createElement('button'); uploadSubmit.type = 'button'; uploadSubmit.className = 'button button-primary'; uploadSubmit.textContent = '갤러리에 등록하고 선택';
  uploadPanel.append(uploadFields, uploadNote, uploadStatus, uploadSubmit);
  imageCard.append(imageHeading, imageActions, selectedImageNote, galleryPanel, uploadPanel);
  imageTools.append(imageCard);

  const dayHeading = document.createElement('div'); dayHeading.className = 'weekly-schedule-days-heading';
  const daysTitle = document.createElement('h3'); daysTitle.textContent = '요일별 일정';
  const daysHint = document.createElement('small'); daysHint.textContent = '첫 줄은 시작 시간(예: 7 → 07:00), 둘째 줄은 콘텐츠예요.';
  dayHeading.append(daysTitle, daysHint);
  const dayGrid = document.createElement('div'); dayGrid.className = 'weekly-schedule-day-edit-grid';
  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  const dayInputs = [];
  // 템플릿마다 요일 칸의 위치·글자 크기가 달라서, 템플릿이 바뀔 때마다 입력칸(DOM) 위치를 다시 맞춘다.
  function setWeeklyDayCardLayout(dayCard, rectangles) {
    setWeeklySchedulePercentRect(dayCard, rectangles);
    const font = rectangles.font;
    const timeRect = weeklyScheduleRegion(rectangles, rectangles.time);
    const contentRect = weeklyScheduleRegion(rectangles, rectangles.content);
    const linkedRect = weeklyScheduleRegion(rectangles, rectangles.linked);
    dayCard.style.setProperty('--time-font-size', `${font.time / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw`);
    dayCard.style.setProperty('--content-font-size', `${font.content / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw`);
    dayCard.style.setProperty('--linked-font-size', `${font.linked / WEEKLY_SCHEDULE_LAYOUT.width * 100}cqw`);
    const pct = (value, base) => `${value / base * 100}%`;
    dayCard.style.setProperty('--time-left', pct(timeRect.x - rectangles.x, rectangles.w));
    dayCard.style.setProperty('--time-top', pct(timeRect.y - rectangles.y, rectangles.h));
    dayCard.style.setProperty('--time-width', pct(timeRect.w, rectangles.w));
    dayCard.style.setProperty('--time-height', pct(timeRect.h, rectangles.h));
    dayCard.style.setProperty('--content-left', pct(contentRect.x - rectangles.x, rectangles.w));
    dayCard.style.setProperty('--content-top', pct(contentRect.y - rectangles.y, rectangles.h));
    dayCard.style.setProperty('--content-width', pct(contentRect.w, rectangles.w));
    dayCard.style.setProperty('--content-height', pct(contentRect.h, rectangles.h));
    dayCard.style.setProperty('--linked-left', pct(linkedRect.x - rectangles.x, rectangles.w));
    dayCard.style.setProperty('--linked-top', pct(linkedRect.y - rectangles.y, rectangles.h));
    dayCard.style.setProperty('--linked-width', pct(linkedRect.w, rectangles.w));
    dayCard.style.setProperty('--linked-height', pct(linkedRect.h, rectangles.h));
    dayCard.style.setProperty('--offline-top', `${rectangles.offline.top * 100}%`);
  }
  weekdays.forEach((weekday, index) => {
    const dayCard = document.createElement('section'); dayCard.className = 'weekly-schedule-day-edit';
    setWeeklyDayCardLayout(dayCard, weeklyTemplateOf(state).layout.days[index]);
    const offlineLabel = document.createElement('label'); offlineLabel.className = 'weekly-schedule-offline-label';
    const offline = document.createElement('input'); offline.type = 'checkbox'; offline.name = `offline-${index}`;
    offlineLabel.append(offline, document.createTextNode('휴방'));
    const offlineDisplay = document.createElement('div'); offlineDisplay.className = 'weekly-schedule-stage-offline-display';
    offlineDisplay.textContent = '휴방'; offlineDisplay.setAttribute('aria-label', `${weekday}요일 휴방`); offlineDisplay.setAttribute('aria-hidden', 'true');
    const timeLabel = document.createElement('label'); timeLabel.className = 'weekly-schedule-stage-time-field';
    const time = document.createElement('input'); time.type = 'text'; time.inputMode = 'numeric'; time.placeholder = '시작 시간'; time.maxLength = 5; time.name = `time-${index}`; time.setAttribute('aria-label', `${weekday}요일 방송 시작 시간`); timeLabel.append(time);
    const textLabel = document.createElement('label'); textLabel.className = 'weekly-schedule-stage-content-field';
    const text = document.createElement('div'); text.className = 'weekly-schedule-stage-content-input'; text.contentEditable = 'true'; text.setAttribute('role', 'textbox');
    text.setAttribute('aria-multiline', 'true'); text.setAttribute('aria-label', `${weekday}요일 방송 콘텐츠`); text.dataset.placeholder = '방송 콘텐츠'; text.spellcheck = false; textLabel.append(text);
    const linkedDisplay = document.createElement('div'); linkedDisplay.className = 'weekly-schedule-stage-linked'; linkedDisplay.setAttribute('aria-label', `${weekday}요일 자동 연동 일정`);
    offline.addEventListener('change', () => {
      syncOfflineDayEditor({ dayCard, offline, offlineDisplay, time, text });
      markWeeklyDirty();
    });
    time.addEventListener('input', markWeeklyDirty);
    time.addEventListener('blur', () => {
      const normalized = normalizeGraphicTime(time.value);
      if (normalized) time.value = normalized;
      markWeeklyDirty();
    });
    text.addEventListener('input', () => {
      if (text.innerText.length > 100) text.innerText = text.innerText.slice(0, 100);
      markWeeklyDirty();
    });
    dayCard.append(offlineLabel, offlineDisplay, timeLabel, textLabel, linkedDisplay); dayGrid.append(dayCard);
    dayInputs.push({ dayCard, offline, offlineDisplay, time, text, linkedDisplay });
  });

  const templateControls = document.createElement('div'); templateControls.className = 'weekly-template-controls';
  const templateLabel = document.createElement('label'); templateLabel.textContent = '방송표 디자인 ';
  const templateSelect = document.createElement('select'); templateSelect.setAttribute('aria-label', '방송표 디자인');
  Object.values(WEEKLY_TEMPLATES).forEach((template) => {
    const option = document.createElement('option'); option.value = template.id;
    option.textContent = template.label; // 2026-12-18 무료화: 고급 템플릿도 무료
    templateSelect.append(option);
  });
  const motionToggle = document.createElement('button'); motionToggle.type = 'button'; motionToggle.className = 'button';
  const syncMotionToggle = () => { const enabled = state.animationEnabled !== false; motionToggle.textContent = enabled ? '특수효과 끄기' : '특수효과 켜기'; motionToggle.setAttribute('aria-pressed', String(enabled)); motionToggle.disabled = !weeklyTemplateOf(state).motion || !state.canUseStarlight; };
  motionToggle.addEventListener('click', () => { if (!state.canUseStarlight || !weeklyTemplateOf(state).motion) return; state.animationEnabled = !state.animationEnabled; syncMotionToggle(); markWeeklyDirty(); });
  const templateHint = document.createElement('small'); templateHint.setAttribute('role', 'status');
  const templateBuy = document.createElement('button'); templateBuy.type = 'button'; templateBuy.className = 'button button-primary weekly-template-buy'; templateBuy.hidden = true;
  templateLabel.append(templateSelect);
  const previewHeading = document.createElement('div'); previewHeading.className = 'weekly-schedule-preview-heading';
  const previewTitle = document.createElement('h3'); previewTitle.textContent = '미리보기';
  const previewNote = document.createElement('small'); previewNote.textContent = '템플릿 이미지는 새로 제작한 팬페이지 전용 배경입니다.';
  previewHeading.append(previewTitle, previewNote);
  const previewFrame = document.createElement('div'); previewFrame.className = 'weekly-schedule-preview-frame weekly-schedule-template-stage';
  const previewCanvas = document.createElement('canvas'); previewCanvas.className = 'weekly-schedule-preview-canvas';
  previewCanvas.width = WEEKLY_SCHEDULE_LAYOUT.width; previewCanvas.height = WEEKLY_SCHEDULE_LAYOUT.height; previewCanvas.setAttribute('aria-label', '주간 방송표 이미지 미리보기');
  const avatarHitArea = document.createElement('button'); avatarHitArea.type = 'button'; avatarHitArea.className = 'weekly-schedule-avatar-hit-area';
  avatarHitArea.setAttribute('aria-label', '갤러리에서 선택하거나 이미지를 직접 업로드');
  avatarHitArea.title = '클릭해 갤러리 이미지를 선택하거나, 이미지 파일을 이 칸에 끌어 놓으세요.';
  const footerTextInput = document.createElement('input'); footerTextInput.type = 'text'; footerTextInput.className = 'weekly-schedule-footer-text';
  footerTextInput.maxLength = 48; footerTextInput.setAttribute('aria-label', '하단 리본 날짜 또는 문구');
  footerTextInput.title = '날짜 범위 또는 원하는 문구를 입력할 수 있어요.';
  previousWeek.classList.add('weekly-schedule-stage-previous'); nextWeek.classList.add('weekly-schedule-stage-next');
  // 아바타 칸·화살표·하단 문구 입력칸·요일 칸은 템플릿마다 위치가 달라 applyEditorTemplateLayout이 맞춘다.
  function applyEditorTemplateLayout() {
    const tpl = weeklyTemplateOf(state);
    positionWeeklyStage(tpl, { previous: previousWeek, next: nextWeek, hitArea: avatarHitArea });
    setWeeklySchedulePercentRect(footerTextInput, tpl.layout.footer.field);
    applyWeeklyInkVars(previewFrame, tpl);
    dayInputs.forEach((input, index) => setWeeklyDayCardLayout(input.dayCard, tpl.layout.days[index]));
  }
  previewFrame.append(previewCanvas, previousWeek, nextWeek, dayGrid, avatarHitArea, footerTextInput);

  const footer = document.createElement('div'); footer.className = 'profile-editor-footer weekly-schedule-footer';
  const saveHint = document.createElement('small'); saveHint.textContent = '내용은 주차별로 서버에 자동 저장돼요.';
  const footerTextWarning = document.createElement('small'); footerTextWarning.className = 'weekly-schedule-footer-text-warning'; footerTextWarning.setAttribute('role', 'status'); footerTextWarning.hidden = true;
  const download = document.createElement('button'); download.type = 'button'; download.className = 'button button-primary'; download.textContent = 'PNG 이미지 저장'; download.title = '미리보기 그대로 주간 방송표를 PNG 그림 파일로 저장해요';
  // 2026-11-23 PNG 저장 버튼은 '특수효과 끄기' 옆(디자인 줄)에 둔다.
  templateControls.append(templateLabel, motionToggle, download, templateBuy, templateHint);
  footer.append(saveHint, footerTextWarning);
  dayHeading.hidden = true; previewHeading.hidden = true;
  form.append(meta, templateControls, previewFrame, linkedEventsToggle, linkedEventsPanel, footer);
  card.append(header, form); dialog.append(card, imageTools);

  const templateImages = new Map();
  let drawRequest = 0;
  const ctx = previewCanvas.getContext('2d');
  function formatGraphicDate(date) {
    return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  }
  function dateAtWeekday(offset) {
    const start = parseLocalDateKey(weekInput.value || state.weekStart);
    start.setDate(start.getDate() + offset);
    return start;
  }
  function drawImageCover(image, x, y, width, height, shape = {}) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const sw = width / scale; const sh = height / scale;
    const sx = (image.naturalWidth - sw) / 2; const sy = (image.naturalHeight - sh) / 2;
    ctx.save(); ctx.beginPath();
    if (shape.clip) shape.clip.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * width, y + py * height) : ctx.moveTo(x + px * width, y + py * height)));
    else if (shape.radius && ctx.roundRect) ctx.roundRect(x, y, width, height, shape.radius);
    else ctx.rect(x, y, width, height);
    ctx.closePath(); ctx.clip();
    ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height); ctx.restore();
  }
  function drawGraphicDay(day, index, rect, includeEditableValues = true) {
    const { x, y, w, h } = rect;
    const tpl = weeklyTemplateOf(state);
    const layout = tpl.layout.days[index];
    const font = layout.font;
    const input = dayInputs[index];
    const isOffline = input.offline.checked;
    const dayName = weekdays[index];
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const linkedEvents = state.linkedEvents[index] || [];
    const linkedHoliday = linkedEvents.some((event) => event.typeName === '휴방');
    const time = includeEditableValues
      ? (isOffline ? '' : linkedHoliday ? '휴방' : (normalizeGraphicTime(input.time.value) || linkedEvents.find((event) => event.time)?.time || ''))
      : '';
    const timeBox = weeklyScheduleRegion(layout, layout.time);
    const contentBox = weeklyScheduleRegion(layout, layout.content);
    ctx.fillStyle = tpl.ink.time; ctx.font = `800 ${font.time}px Jua, "Gowun Dodum", sans-serif`;
    if (time) ctx.fillText(time, timeBox.x + timeBox.w / 2, timeBox.y + timeBox.h / 2, timeBox.w);
    const lines = [];
    if (includeEditableValues && isOffline) lines.push('휴방');
    else if (includeEditableValues && input.text.innerText.trim()) lines.push(input.text.innerText.trim());
    if (includeEditableValues && !isOffline) linkedEvents.forEach((event) => {
      const linked = `${event.time && event.time !== time ? `${event.time} ` : ''}${event.title || event.typeName || '연동 일정'}`.trim();
      if (linked) lines.push(linked);
    });
    const fontSize = isOffline ? font.offline : font.content;
    ctx.fillStyle = isOffline ? tpl.ink.offlineDisplay : tpl.ink.content;
    ctx.font = isOffline ? `800 ${fontSize}px Jua, "Gowun Dodum", sans-serif` : `700 ${fontSize}px Gowun Dodum, sans-serif`;
    const lineHeight = isOffline ? font.offlineLine : font.line;
    const maxLines = Math.max(1, Math.floor(contentBox.h / lineHeight));
    const shown = lines.flatMap((line) => wrapWeeklyScheduleCanvasText(ctx, line, contentBox.w, maxLines)).slice(0, maxLines);
    const startY = contentBox.y + contentBox.h / 2 - ((shown.length - 1) * lineHeight) / 2;
    shown.forEach((line, lineIndex) => {
      ctx.fillText(line, contentBox.x + contentBox.w / 2, startY + lineIndex * lineHeight, contentBox.w);
    });
    ctx.fillStyle = tpl.ink.weekday; ctx.font = `800 ${font.weekday}px Jua, "Gowun Dodum", sans-serif`;
    ctx.fillText(`${dayName}요일`, x + w / 2, y + h * layout.weekdayY, w - 24);
    ctx.restore();
  }
  async function drawPreview(includeEditableValues = false) {
    const request = ++drawRequest;
    if (!ctx) return;
    const tpl = weeklyTemplateOf(state);
    const templateId = tpl.id;
    applyWeeklyEffects(previewFrame, tpl, state.animationEnabled);
    applyEditorTemplateLayout();
    if (!templateImages.has(templateId)) {
      const img = new Image();
      const ready = new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; });
      img.src = new URL(tpl.image, import.meta.url).href;
      templateImages.set(templateId, { img, ready });
    }
    const template = templateImages.get(templateId);
    await template.ready;
    await ensureWeeklyScheduleFonts();
    if (request !== drawRequest) return;
    ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    if (template.img.naturalWidth) ctx.drawImage(template.img, 0, 0, previewCanvas.width, previewCanvas.height);
    const selected = state.selectedImage;
    const avatar = selected?.image;
    const avatarBounds = tpl.layout.avatar;
    if (avatar?.complete && avatar.naturalWidth) drawImageCover(avatar, avatarBounds.x, avatarBounds.y, avatarBounds.w, avatarBounds.h, avatarBounds);
    else if (!includeEditableValues) {
      ctx.save(); ctx.fillStyle = '#9c8390'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 26px Gowun Dodum, sans-serif'; ctx.fillText('갤러리에서 아바타를 선택하세요', avatarBounds.x + avatarBounds.w / 2, avatarBounds.y + avatarBounds.h / 2); ctx.restore();
    }
    const graphicTitle = weeklyScheduleWeekTitle(page.streamer.nickname, weekInput.value || state.weekStart);
    title.textContent = graphicTitle; titleField.querySelector('input').value = graphicTitle;
    ctx.save();
    drawWeeklyScheduleTitle(ctx, graphicTitle, weeklyTemplateOf(state));
    const weekStart = parseLocalDateKey(weekInput.value || state.weekStart); const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6);
    const defaultFooterText = `${formatGraphicDate(weekStart)} – ${formatGraphicDate(weekEnd)}`;
    if (!footerTextInput.matches(':focus')) footerTextInput.value = state.footerText || defaultFooterText;
    const footerText = state.footerText || defaultFooterText;
    ctx.fillStyle = tpl.ink.footer;
    ctx.shadowColor = '#ffffffd9'; ctx.shadowBlur = 3;
    const footerLayout = tpl.layout.footer;
    const footerFit = drawWeeklyScheduleFooterText(ctx, footerTextInput.matches(':focus') ? '' : footerText, footerLayout.centerX, footerLayout.centerY, footerLayout.maxWidth);
    footerTextInput.style.fontSize = `calc(${footerFit.fontSize / 16.72}cqw)`;
    ctx.shadowBlur = 0;
    footerTextWarning.hidden = !footerFit.overflow;
    footerTextWarning.textContent = footerFit.overflow
      ? '문구가 리본에 다 들어가지 않아요. 더 짧게 입력하면 저장 이미지에도 전체가 표시됩니다.'
      : '';
    ctx.restore();
    tpl.layout.days.forEach((rect, index) => drawGraphicDay(dayInputs[index], index, rect, includeEditableValues));
    selectedImageNote.textContent = selected ? `적용 중 · ${selected.categoryLabel || '갤러리 이미지'}` : '사진을 고르지 않으면 이 칸은 비워 둡니다.';
    clearImage.disabled = (isPremiumWeeklyTemplate(state.templateId) && !state.canUseStarlight) || !selected; clearImage.hidden = !selected;
  }

  async function loadScheduleGallery(append = false) {
    if (state.galleryLoading) return;
    state.galleryLoading = true; galleryStatus.classList.add('loading-bar'); galleryStatus.textContent = '공개 갤러리를 불러오고 있어요.'; galleryGrid.replaceChildren(); galleryMore.hidden = true;
    try {
      const offset = append ? state.galleryNextOffset : 0;
      const result = (await callGalleryUploadTarget({ streamerId: page.streamer.id, view: 'rolling-paper-picker', offset })).data;
      const items = Array.isArray(result.items) ? result.items.filter((item) => item?.id && item.thumbUrl) : [];
      state.galleryItems = append ? [...state.galleryItems, ...items] : items;
      state.galleryNextOffset = Number(result.nextOffset) || state.galleryItems.length;
      state.galleryHasMore = result.hasMore === true; state.galleryLoaded = true;
      renderScheduleGalleryItems();
    } catch (error) {
      galleryStatus.classList.remove('loading-bar');
      galleryStatus.textContent = error.message || '갤러리 이미지를 불러오지 못했어요.';
    } finally { state.galleryLoading = false; galleryMore.disabled = false; }
  }
  function renderScheduleGalleryItems() {
    galleryGrid.replaceChildren();
    galleryStatus.classList.remove('loading-bar');
    galleryStatus.textContent = state.galleryItems.length ? '' : '선택할 수 있는 공개 갤러리 이미지가 없어요.';
    state.galleryItems.forEach((item) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'weekly-schedule-gallery-image';
      button.disabled = isPremiumWeeklyTemplate(state.templateId) && !state.canUseStarlight;
      button.setAttribute('aria-label', `${item.categoryLabel || '갤러리'} 이미지 선택`);
      const image = document.createElement('img'); image.src = item.thumbUrl; image.alt = ''; image.loading = 'lazy';
      button.append(image); button.addEventListener('click', () => selectScheduleGalleryImage(item)); galleryGrid.append(button);
    });
    galleryMore.hidden = !state.galleryHasMore;
    galleryMore.disabled = state.galleryLoading;
  }
  async function selectScheduleGalleryImage(item, persist = true) {
    galleryStatus.textContent = '이미지를 준비하고 있어요.';
    galleryGrid.querySelectorAll('button').forEach((button) => { button.disabled = true; });
    try {
      const result = (await callGalleryUploadTarget({ streamerId: page.streamer.id, view: 'schedule-image-data', imageId: item.id })).data;
      const image = new Image(); image.src = result.dataUrl;
      await image.decode();
      if (state.localObjectUrl) URL.revokeObjectURL(state.localObjectUrl);
      state.localObjectUrl = '';
      state.selectedImage = { ...item, image };
      state.avatarImageId = item.id;
      state.galleryOpen = false; galleryPanel.hidden = true; uploadPanel.hidden = true;
      if (imageTools.open) imageTools.close();
      if (persist) markWeeklyDirty(); else drawPreview();
    } catch (error) {
      galleryStatus.textContent = error.message || '이미지를 선택하지 못했어요.';
    } finally { galleryGrid.querySelectorAll('button').forEach((button) => { button.disabled = false; }); }
  }
  async function makeGalleryThumbnail(file) {
    return new Promise((resolve, reject) => {
      const image = new Image(); const objectUrl = URL.createObjectURL(file);
      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const width = image.naturalWidth; const height = image.naturalHeight;
        const scale = Math.min(1, 480 / Math.max(width, height));
        const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => blob ? resolve({ blob, width, height }) : reject(new Error('썸네일 생성에 실패했어요.')), 'image/jpeg', 0.82);
      };
      image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('이미지를 읽을 수 없어요.')); };
      image.src = objectUrl;
    });
  }
  function setScheduleUploadControlsBusy(busy) {
    const locked = isPremiumWeeklyTemplate(state.templateId) && !state.canUseStarlight;
    previousWeek.disabled = busy || state.weekNavigationBusy;
    nextWeek.disabled = busy || state.weekNavigationBusy;
    avatarHitArea.disabled = busy || state.weekNavigationBusy || locked;
    chooseImage.disabled = busy || state.weekNavigationBusy || locked;
    uploadImage.disabled = busy || state.weekNavigationBusy || locked;
    clearImage.disabled = busy || state.weekNavigationBusy || locked || !(state.selectedImage || state.savedAvatar);
    uploadSubmit.disabled = busy || locked;
    close.disabled = busy;
  }
  async function uploadScheduleGalleryImage(fileOverride = null, directDrop = false) {
    const file = fileOverride || fileInput.files?.[0];
    const setStatus = (message) => {
      uploadStatus.textContent = message;
      if (directDrop && dialog.open) { state.saveStatus = message; saveStatus.textContent = message; }
    };
    const rejectUpload = (message) => {
      setStatus(message);
      if (directDrop) showToast(message);
    };
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    if (!file) { rejectUpload('이미지 파일을 선택해 주세요.'); return; }
    if (!allowed.has(file.type)) { rejectUpload('jpg/png/webp/gif 이미지만 등록할 수 있어요.'); return; }
    if (file.size <= 0 || file.size > 15 * 1024 * 1024) { rejectUpload('이미지 용량은 15MB 이하여야 해요.'); return; }
    if (state.uploadBusy || state.weekNavigationBusy || state.loading) {
      rejectUpload('일정이나 이미지 등록이 진행 중이에요. 완료된 뒤 다시 시도해 주세요.'); return;
    }
    state.uploadBusy = true; uploadSubmit.disabled = true; uploadSubmit.textContent = '등록 중…';
    setScheduleUploadControlsBusy(true);
    let uploadedToR2 = false;
    try {
      setStatus('갤러리 형식의 썸네일을 만드는 중…');
      const thumb = await makeGalleryThumbnail(file);
      setStatus('갤러리 저장 공간을 준비하는 중…');
      const target = (await callGalleryUploadTarget({ streamerId: page.streamer.id, view: 'upload-target' })).data;
      const prepared = (await callGalleryUploadPrepare({ contentType: file.type, fileSize: file.size, thumbFileSize: thumb.blob.size })).data;
      setStatus('이미지와 썸네일을 갤러리에 올리는 중…');
      const imagePut = await fetch(prepared.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!imagePut.ok) throw new Error(`원본 업로드에 실패했어요 (${imagePut.status}).`);
      uploadedToR2 = true;
      const thumbPut = await fetch(prepared.thumbUploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: thumb.blob });
      if (!thumbPut.ok) throw new Error(`썸네일 업로드에 실패했어요 (${thumbPut.status}).`);
      setStatus('갤러리에 이미지를 등록하는 중…');
      const registered = (await callGalleryImageRegister({
        imageId: prepared.imageId, key: prepared.key, thumbKey: prepared.thumbKey,
        streamerId: target.streamerId, streamerName: target.streamerName, category: category.value,
        width: thumb.width, height: thumb.height,
      })).data;
      const source = URL.createObjectURL(file);
      const image = new Image(); image.src = source; await image.decode();
      if (state.localObjectUrl) URL.revokeObjectURL(state.localObjectUrl);
      state.localObjectUrl = source;
      const categoryLabel = category.options[category.selectedIndex]?.textContent || '갤러리 이미지';
      state.selectedImage = { id: registered.imageId, imageUrl: registered.imageUrl, thumbUrl: registered.thumbUrl, category: category.value, categoryLabel, image };
      state.avatarImageId = registered.imageId;
      state.galleryItems = [{ ...state.selectedImage, thumbUrl: registered.thumbUrl }, ...state.galleryItems.filter((item) => item.id !== registered.imageId)];
      state.galleryLoaded = true; state.galleryOpen = false; state.uploadOpen = false;
      galleryPanel.hidden = true; uploadPanel.hidden = true; if (imageTools.open) imageTools.close(); fileInput.value = '';
      setStatus('갤러리 등록을 마치고 방송표에 적용했어요.');
      markWeeklyDirty(); showToast('갤러리에 이미지를 등록하고 방송표에 넣었어요.');
    } catch (error) {
      const message = uploadedToR2
        ? `${error.message || '등록하지 못했어요.'} 파일 업로드 후 갤러리 등록 단계에서 실패했을 수 있어요.`
        : (error.message || '갤러리에 이미지를 등록하지 못했어요.');
      setStatus(message);
      if (directDrop) showToast(message);
    } finally {
      state.uploadBusy = false; uploadSubmit.textContent = '갤러리에 등록하고 선택';
      setScheduleUploadControlsBusy(false);
    }
  }
  function syncOfflineDayEditor(input, locked = false) {
    const isOffline = input.offline.checked;
    input.dayCard.classList.toggle('weekly-schedule-day-offline', isOffline);
    input.offlineDisplay.setAttribute('aria-hidden', String(!isOffline));
    input.time.disabled = locked || isOffline;
    input.text.contentEditable = locked || isOffline ? 'false' : 'true';
    input.text.setAttribute('aria-readonly', String(locked || isOffline));
  }
  function syncWeeklyFields() {
    const locked = isPremiumWeeklyTemplate(state.templateId) && !state.canUseStarlight;
    templateSelect.value = state.templateId; syncMotionToggle();
    [...templateSelect.options].forEach((option) => {
      option.disabled = isPremiumWeeklyTemplate(option.value) && !state.canUseStarlight && !state.canPreviewStarlight && !(locked && option.value === state.templateId);
    });
    const passPrice = designPassPriceCash(page);
    templateBuy.hidden = state.canUseStarlight || !state.canPreviewStarlight;
    templateBuy.textContent = `유료 디자인 이용권 구매 · ${passPrice}캐시 (영구)`;
    if (locked) templateHint.textContent = state.previewRemainingText || '고급 템플릿 미리보기 중이에요.';
    else if (!state.canUseStarlight && state.canPreviewStarlight) templateHint.textContent = '고급 템플릿은 유료 디자인 이용권 전용이에요. 선택하면 1분 동안 미리볼 수 있고, 이용권이 있으면 어떤 디자인에서도 쓸 수 있어요.';
    else if (!state.canUseStarlight) templateHint.textContent = '고급 템플릿은 유료 디자인 이용권 전용이에요.';
    else templateHint.textContent = '';
    footerTextInput.disabled = locked; avatarHitArea.disabled = locked; download.disabled = locked;
    chooseImage.disabled = locked; uploadImage.disabled = locked;
    clearImage.disabled = locked || !(state.selectedImage || state.savedAvatar); uploadSubmit.disabled = locked;
    previewFrame.classList.toggle('weekly-template-locked', locked);
    weekInput.value = state.weekStart;
    graphicTitle.value = weeklyScheduleWeekTitle(page.streamer.nickname, state.weekStart);
    title.textContent = graphicTitle.value;
    const footerStart = parseLocalDateKey(state.weekStart); const footerEnd = new Date(footerStart); footerEnd.setDate(footerEnd.getDate() + 6);
    footerTextInput.value = state.footerText || `${formatGraphicDate(footerStart)} – ${formatGraphicDate(footerEnd)}`;
    dayInputs.forEach((input, index) => {
      const entry = state.entries[index] || {};
      input.offline.checked = entry.offline === true;
      input.time.value = entry.time || '';
      input.text.innerText = entry.content || '';
      input.offline.disabled = locked; syncOfflineDayEditor(input, locked);
      const events = (state.linkedEvents[index] || []).map((event) => `${event.time ? `${event.time} ` : ''}${event.title || event.typeName || '일정'}`.trim()).filter(Boolean);
      input.linkedDisplay.replaceChildren();
      events.slice(0, 3).forEach((eventText) => {
        const line = document.createElement('span'); line.textContent = eventText; input.linkedDisplay.append(line);
      });
    });
    linkedEventsList.replaceChildren();
    let linkedCount = 0;
    (state.linkedEvents || []).forEach((events, index) => events.forEach((event) => {
      const row = document.createElement('p'); row.className = 'weekly-schedule-linked-row';
      const weekday = document.createElement('strong'); weekday.textContent = `${weekdays[index]}요일`;
      const source = document.createElement('span'); source.textContent = event.source === 'fanpage' ? '팬페이지 일정' : 'SOOP 일정';
      const eventText = document.createElement('span'); eventText.textContent = `${event.time ? `${event.time} ` : ''}${event.title || event.typeName || '일정'}`;
      row.append(weekday, source, eventText); linkedEventsList.append(row); linkedCount += 1;
    }));
    if (!linkedCount) {
      const empty = document.createElement('p'); empty.className = 'weekly-schedule-linked-empty'; empty.textContent = '이번 주에 연동된 일정이 없어요.'; linkedEventsList.append(empty);
    }
    linkedEventsToggle.hidden = linkedCount === 0;
    if (!linkedCount) linkedEventsOpen = false;
    linkedEventsToggle.textContent = `자동 연동 일정 ${linkedCount}개 ${linkedEventsOpen ? '접기' : '펼치기'}`;
    linkedEventsToggle.setAttribute('aria-expanded', String(linkedEventsOpen));
    linkedEventsPanel.hidden = !linkedEventsOpen;
    saveStatus.textContent = state.saveStatus || '';
    if (state.avatarImageId && state.savedAvatar && (!state.selectedImage || state.selectedImage.id !== state.avatarImageId)) {
      void selectScheduleGalleryImage({ id: state.avatarImageId, thumbUrl: state.savedAvatar.thumbUrl, imageUrl: state.savedAvatar.imageUrl, categoryLabel: '저장된 갤러리 이미지' }, false);
    }
    avatarHitArea.hidden = false;
    drawPreview(false);
  }

  let starlightPreviewTimer = null;
  function endStarlightPreview(message) {
    starlightPreviewTimer?.stop(); starlightPreviewTimer = null;
    if (!state.previewingStarlight) return;
    state.previewingStarlight = false; state.previewRemainingText = '';
    state.templateId = 'default';
    syncWeeklyFields();
    $('calendarSection')?._drawWeeklyBoard?.();
    if (message) showToast(message);
  }
  function beginStarlightPreview(templateId) {
    try { state.entries = collectWeeklyEntries(); } catch (error) { templateSelect.value = state.templateId; saveStatus.textContent = error.message; return; }
    const label = weeklyTemplate(templateId).label;
    //  이미 미리보기 중이면 시간을 늘리지 않고 템플릿만 바꿔 보여 준다.
    if (state.previewingStarlight && starlightPreviewTimer) {
      state.templateId = templateId; syncWeeklyFields(); $('calendarSection')?._drawWeeklyBoard?.(); return;
    }
    starlightPreviewTimer?.stop();
    state.previewingStarlight = true; state.templateId = templateId;
    const text = (remaining) => `"${weeklyTemplate(state.templateId).label}" 미리보기 중이에요 (${formatPreviewRemaining(remaining)} 남음). 저장과 이미지 저장은 이용권 구매 후 가능해요.`;
    starlightPreviewTimer = startDesignPreviewTimer({
      onTick: (remaining) => {
        if (!state.previewingStarlight) { starlightPreviewTimer?.stop(); return; }
        state.previewRemainingText = text(remaining); templateHint.textContent = state.previewRemainingText;
      },
      onEnd: () => endStarlightPreview('미리보기 시간이 끝나 기본 템플릿으로 돌아왔어요.'),
    });
    syncWeeklyFields();
    $('calendarSection')?._drawWeeklyBoard?.();
  }
  templateBuy.addEventListener('click', () => {
    openDesignPassPurchaseDialog(page, {
      chooseLayout: true,
      onPurchased: () => {
        const wasPreviewing = state.previewingStarlight;
        starlightPreviewTimer?.stop(); starlightPreviewTimer = null;
        state.previewingStarlight = false; state.previewRemainingText = '';
        state.canUseStarlight = true;
        syncWeeklyFields();
        if (wasPreviewing) markWeeklyDirty();
      },
    });
  });
  templateSelect.addEventListener('change', () => {
    if (state.previewingStarlight && !isPremiumWeeklyTemplate(templateSelect.value)) { endStarlightPreview(''); return; }
    if (isPremiumWeeklyTemplate(templateSelect.value) && !state.canUseStarlight) {
      if (state.canPreviewStarlight) { beginStarlightPreview(templateSelect.value); return; }
      templateSelect.value = state.templateId; return;
    }
    try { state.entries = collectWeeklyEntries(); } catch (error) { templateSelect.value = state.templateId; saveStatus.textContent = error.message; return; }
    state.templateId = templateSelect.value; syncWeeklyFields(); markWeeklyDirty();
  });
  function collectWeeklyEntries() {
    return dayInputs.map(({ offline, time, text }) => {
      const normalized = normalizeGraphicTime(time.value);
      if (normalized === null && !offline.checked) throw new Error('시간은 0~23 또는 7:30 형식으로 입력해 주세요.');
      return { time: normalized || '', content: text.innerText.trim().slice(0, 100), offline: offline.checked };
    });
  }

  async function saveCurrentWeek() {
    window.clearTimeout(state.saveTimer);
    if (state.savePromise) {
      const result = await state.savePromise;
      if (!result || !state.dirty) return result;
    }
    if (!state.dirty) return true;
    state.savePromise = (async () => {
      while (state.dirty) {
        let entries;
        try { entries = collectWeeklyEntries(); }
        catch (error) { state.saveStatus = error.message; saveStatus.textContent = error.message; return false; }
        const revision = state.localRevision || 0;
        const savingWeekStart = state.weekStart;
        const savingAvatarImageId = state.avatarImageId || '';
        const savingFooterText = state.footerText || '';
        const savingTemplateId = state.previewingStarlight ? 'default' : state.templateId;
        const savingAnimationEnabled = state.animationEnabled;
        const expectedUpdatedAt = state.updatedAt;
        state.saveStatus = '저장 중…'; saveStatus.textContent = state.saveStatus;
        try {
          const response = await callWeeklySchedule({
            action: 'save', streamerId: page.streamer.id, weekStart: savingWeekStart,
            entries, avatarImageId: savingAvatarImageId, footerText: savingFooterText, templateId: savingTemplateId, animationEnabled: savingAnimationEnabled, expectedUpdatedAt,
          });
          state.weekUpdatedAtByStart[savingWeekStart] = Number(response.data.updatedAt) || Date.now();
          if (state.weekStart === savingWeekStart) {
            state.updatedAt = state.weekUpdatedAtByStart[savingWeekStart];
            state.entries = entries;
            if ((state.localRevision || 0) === revision) state.dirty = false;
          }
          if (state.weekStart === savingWeekStart) {
            state.saveStatus = state.dirty ? '변경사항을 저장하고 있어요.' : '저장 완료';
            saveStatus.textContent = state.saveStatus;
          }
          if (state.weekStart === savingWeekStart) $('calendarSection')?._drawWeeklyBoard?.();
        } catch (error) {
          if (state.weekStart === savingWeekStart) {
            state.saveStatus = error.message || '저장하지 못했어요. 다시 시도해 주세요.';
            saveStatus.textContent = state.saveStatus;
          }
          return false;
        }
      }
      return true;
    })().finally(() => { state.savePromise = null; });
    return state.savePromise;
  }

  function markWeeklyDirty() {
    state.dirty = true; state.localRevision = (state.localRevision || 0) + 1;
    try { state.entries = collectWeeklyEntries(); }
    catch (error) { state.saveStatus = error.message; saveStatus.textContent = error.message; drawPreview(); return; }
    state.saveStatus = '자동 저장 대기…'; saveStatus.textContent = state.saveStatus;
    drawPreview();
    window.clearTimeout(state.saveTimer);
    state.saveTimer = window.setTimeout(() => { void saveCurrentWeek(); }, 700);
  }

  footerTextInput.addEventListener('focus', () => { void drawPreview(false); });
  footerTextInput.addEventListener('input', () => {
    state.footerText = footerTextInput.value.trim().slice(0, footerTextInput.maxLength);
    markWeeklyDirty();
  });
  footerTextInput.addEventListener('blur', () => {
    if (!footerTextInput.value.trim()) {
      state.footerText = '';
      const start = parseLocalDateKey(state.weekStart); const end = new Date(start); end.setDate(end.getDate() + 6);
      footerTextInput.value = `${formatGraphicDate(start)} – ${formatGraphicDate(end)}`;
    }
    drawPreview(false);
  });

  async function moveEditorWeek(offset) {
    if (state.weekNavigationBusy || state.uploadBusy) return;
    endStarlightPreview('');
    let entries;
    try { entries = collectWeeklyEntries(); }
    catch (error) { state.saveStatus = error.message; saveStatus.textContent = error.message; return; }
    const setNavigationBusy = (busy) => {
      const locked = isPremiumWeeklyTemplate(state.templateId) && !state.canUseStarlight;
      previousWeek.disabled = busy; nextWeek.disabled = busy;
      footerTextInput.disabled = busy || locked; avatarHitArea.disabled = busy || locked; download.disabled = busy || locked;
      chooseImage.disabled = busy || locked; uploadImage.disabled = busy || locked;
      clearImage.disabled = busy || locked || !(state.selectedImage || state.savedAvatar);
      dayInputs.forEach((input) => {
        input.offline.disabled = busy || locked;
        syncOfflineDayEditor(input, busy || locked);
      });
    };
    window.clearTimeout(state.saveTimer);
    const previous = {
      weekStart: state.weekStart,
      templateId: state.templateId,
      animationEnabled: state.animationEnabled,
      entries: entries.map((entry) => ({ ...entry })),
      linkedEvents: state.linkedEvents.map((events) => [...events]),
      footerText: state.footerText,
      avatarImageId: state.avatarImageId,
      savedAvatar: state.savedAvatar,
      selectedImage: state.selectedImage,
      carriedForwardFrom: state.carriedForwardFrom || '',
      avatarUnavailable: state.avatarUnavailable === true,
      updatedAt: state.updatedAt,
      dirty: state.dirty,
      localRevision: state.localRevision || 0,
      loading: state.loading,
      saveStatus: state.saveStatus,
      localObjectUrl: state.localObjectUrl,
      entriesToSave: entries,
      pendingSave: state.savePromise,
    };
    const date = parseLocalDateKey(state.weekStart); date.setDate(date.getDate() + offset * 7);
    const nextWeekStart = localDateKey(date);

    //  화면의 주차와 날짜부터 바꾸고, 저장·불러오기는 그 뒤에 진행한다.
    state.weekNavigationBusy = true;
    setNavigationBusy(true);
    state.weekStart = nextWeekStart;
    state.entries = Array.from({ length: 7 }, () => ({ time: '', content: '', offline: false }));
    state.linkedEvents = Array.from({ length: 7 }, () => []);
    state.footerText = '';
    state.avatarImageId = '';
    state.savedAvatar = null;
    state.selectedImage = null;
    state.carriedForwardFrom = '';
    state.avatarUnavailable = false;
    state.updatedAt = state.weekUpdatedAtByStart[nextWeekStart] || 0;
    state.dirty = false;
    state.localRevision = previous.localRevision + 1;
    state.loading = true;
    state.saveStatus = '주간 일정을 불러오는 중…';
    syncWeeklyFields();
    updateWeeklyScheduleTargets(page, state, $('calendarSection'), '주간 일정을 불러오는 중이에요.');

    try {
      if (previous.pendingSave) await previous.pendingSave;
      if (previous.dirty) {
        const expectedUpdatedAt = state.weekUpdatedAtByStart[previous.weekStart] ?? previous.updatedAt;
        const response = await callWeeklySchedule({
          action: 'save', streamerId: page.streamer.id, weekStart: previous.weekStart,
          entries: previous.entriesToSave, avatarImageId: previous.avatarImageId || '',
          footerText: previous.footerText || '', templateId: previous.templateId, animationEnabled: previous.animationEnabled, expectedUpdatedAt,
        });
        state.weekUpdatedAtByStart[previous.weekStart] = Number(response.data.updatedAt) || Date.now();
      }
      if (state.localObjectUrl === previous.localObjectUrl && state.localObjectUrl) {
        URL.revokeObjectURL(state.localObjectUrl);
        state.localObjectUrl = '';
      }
      await loadWeeklySchedulePageData(page, nextWeekStart, $('calendarSection'), { carryForward: offset > 0 });
      syncWeeklyFields();
      if (offset > 0 && state.carriedForwardFrom) {
        state.dirty = true;
        state.localRevision = (state.localRevision || 0) + 1;
        const carriedForwardFrom = state.carriedForwardFrom;
        const saved = await saveCurrentWeek();
        if (saved && state.weekStart === nextWeekStart) {
          state.saveStatus = state.avatarUnavailable
            ? `이전 방송표(${carriedForwardFrom})를 가져왔어요. 아바타 이미지는 갤러리에서 다시 선택해 주세요.`
            : `이전 방송표(${carriedForwardFrom}) 내용을 가져와 저장했어요.`;
          saveStatus.textContent = state.saveStatus;
          updateWeeklyScheduleTargets(page, state, $('calendarSection'), state.saveStatus);
        }
      }
    } catch (error) {
      // 저장에 실패하면 편집 내용을 복원해 재시도할 수 있게 한다.
      state.weekStart = previous.weekStart;
      state.templateId = previous.templateId;
      state.animationEnabled = previous.animationEnabled;
      state.entries = previous.entries;
      state.linkedEvents = previous.linkedEvents;
      state.footerText = previous.footerText;
      state.avatarImageId = previous.avatarImageId;
      state.savedAvatar = previous.savedAvatar;
      state.selectedImage = previous.selectedImage;
      state.carriedForwardFrom = previous.carriedForwardFrom;
      state.avatarUnavailable = previous.avatarUnavailable;
      state.updatedAt = state.weekUpdatedAtByStart[previous.weekStart] ?? previous.updatedAt;
      state.dirty = previous.dirty;
      state.localRevision = previous.localRevision;
      state.loading = previous.loading;
      state.localObjectUrl = previous.localObjectUrl;
      state.saveStatus = error.message || '이전 주 일정을 저장하지 못했어요.';
      syncWeeklyFields();
      updateWeeklyScheduleTargets(page, state, $('calendarSection'), state.saveStatus);
    } finally {
      state.weekNavigationBusy = false;
      setNavigationBusy(false);
    }
  }

  chooseImage.addEventListener('click', () => {
    state.galleryOpen = !state.galleryOpen; galleryPanel.hidden = !state.galleryOpen;
    if (state.galleryOpen && !state.galleryLoaded) void loadScheduleGallery();
    else if (state.galleryOpen) renderScheduleGalleryItems();
    if (state.galleryOpen) { state.uploadOpen = false; uploadPanel.hidden = true; }
  });
  avatarHitArea.addEventListener('click', () => {
    if (state.uploadBusy || state.weekNavigationBusy) return;
    state.galleryOpen = false; state.uploadOpen = false;
    galleryPanel.hidden = true; uploadPanel.hidden = true;
    clearImage.hidden = !(state.selectedImage || state.savedAvatar);
    showFanPageModal(imageTools);
  });
  let avatarDragDepth = 0;
  const isFileDrag = (event) => Array.from(event.dataTransfer?.types || []).includes('Files');
  avatarHitArea.addEventListener('dragenter', (event) => {
    if (!isFileDrag(event) || state.uploadBusy || state.weekNavigationBusy || state.loading || avatarHitArea.disabled) return;
    event.preventDefault(); event.stopPropagation(); avatarDragDepth += 1;
    avatarHitArea.classList.add('weekly-schedule-drop-target-active');
  });
  avatarHitArea.addEventListener('dragover', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    if (!state.uploadBusy && !state.weekNavigationBusy && !state.loading && !avatarHitArea.disabled) {
      avatarHitArea.classList.add('weekly-schedule-drop-target-active');
    }
  });
  avatarHitArea.addEventListener('dragleave', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault(); event.stopPropagation(); avatarDragDepth = Math.max(0, avatarDragDepth - 1);
    if (avatarDragDepth === 0) avatarHitArea.classList.remove('weekly-schedule-drop-target-active');
  });
  avatarHitArea.addEventListener('drop', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault(); event.stopPropagation(); avatarDragDepth = 0;
    avatarHitArea.classList.remove('weekly-schedule-drop-target-active');
    if (avatarHitArea.disabled || state.uploadBusy || state.weekNavigationBusy || state.loading) {
      showToast('일정이나 이미지 등록이 진행 중이에요. 완료된 뒤 다시 시도해 주세요.'); return;
    }
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length !== 1) { showToast('한 번에 이미지 파일 한 개만 끌어 놓을 수 있어요.'); return; }
    void uploadScheduleGalleryImage(files[0], true);
  });
  dialog.addEventListener('dragover', (event) => { if (isFileDrag(event)) event.preventDefault(); });
  dialog.addEventListener('drop', (event) => { if (isFileDrag(event)) event.preventDefault(); });
  closeImageTools.addEventListener('click', () => { imageTools.close(); });
  uploadImage.addEventListener('click', () => {
    if (state.uploadBusy || state.weekNavigationBusy || state.loading) return;
    category.value = 'screenshot';
    fileInput.value = '';
    fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) void uploadScheduleGalleryImage(file, true);
  });
  clearImage.addEventListener('click', () => {
    if (state.localObjectUrl) URL.revokeObjectURL(state.localObjectUrl);
    state.localObjectUrl = ''; state.selectedImage = null; state.avatarImageId = ''; state.savedAvatar = null;
    if (imageTools.open) imageTools.close(); markWeeklyDirty();
  });
  galleryMore.addEventListener('click', () => loadScheduleGallery(true));
  uploadSubmit.addEventListener('click', () => { void uploadScheduleGalleryImage(); });
  linkedEventsToggle.addEventListener('click', () => {
    linkedEventsOpen = !linkedEventsOpen;
    linkedEventsPanel.hidden = !linkedEventsOpen;
    const count = linkedEventsList.querySelectorAll('.weekly-schedule-linked-row').length;
    linkedEventsToggle.textContent = `자동 연동 일정 ${count}개 ${linkedEventsOpen ? '접기' : '펼치기'}`;
    linkedEventsToggle.setAttribute('aria-expanded', String(linkedEventsOpen));
  });
  previousWeek.addEventListener('click', () => { void moveEditorWeek(-1); });
  nextWeek.addEventListener('click', () => { void moveEditorWeek(1); });
  const closeAndSave = async () => {
    if (state.uploadBusy) { showToast('이미지 등록이 끝난 뒤 방송표를 닫을 수 있어요.'); return; }
    endStarlightPreview('');
    if (await saveCurrentWeek()) dialog.close();
  };
  close.addEventListener('click', closeAndSave);
  dialog.addEventListener('cancel', (event) => {
    //  자식 갤러리 모달이나 파일 선택기에서 올라온 취소는 편집 모달 취소로 처리하지 않는다.
    if (event.target !== dialog) return;
    event.preventDefault(); void closeAndSave();
  });
  imageTools.addEventListener('cancel', (event) => event.stopPropagation());
  imageTools.addEventListener('close', () => {
    if (dialog.open && avatarHitArea.isConnected) avatarHitArea.focus({ preventScroll: true });
  });
  dialog.addEventListener('close', () => {
    endStarlightPreview('');
    if (imageTools.open) imageTools.close();
    state.weekStart = weekInput.value || state.weekStart;
  });
  download.addEventListener('click', () => {
    if (download.disabled) return;
    download.disabled = true; download.textContent = '이미지 준비 중…';
    saveCurrentWeek().then((saved) => { if (!saved) throw new Error('저장 오류를 먼저 해결해 주세요.'); return drawPreview(true); })
      .then(() => new Promise((resolve, reject) => previewCanvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG 이미지를 만들지 못했어요.')), 'image/png')))
      .then((blob) => {
        const url = URL.createObjectURL(blob); const link = document.createElement('a');
        const safeTitle = (graphicTitle.value.trim() || '주간 방송표').replace(/[\\/:*?"<>|]+/g, '-');
        link.href = url; link.download = `${safeTitle}-${weekInput.value || localDateKey(new Date())}.png`;
        document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('주간 방송표 PNG를 저장했어요.');
      }).catch((error) => showToast(error.message || 'PNG 저장에 실패했어요.'))
      .finally(() => { void drawPreview(false); download.disabled = isPremiumWeeklyTemplate(state.templateId) && !state.canUseStarlight; download.textContent = 'PNG 이미지 저장'; });
  });
  dialog._syncWeeklyFields = syncWeeklyFields;
  dialog._saveCurrentWeek = saveCurrentWeek;
  dialog._refreshWeeklySchedulePreview = drawPreview;
  syncWeeklyFields();
  return dialog;
}

function openWeeklyScheduleDialog(page) {
  const dialog = $('weeklyScheduleGraphicDialog');
  if (dialog) {
    showFanPageModal(dialog);
    dialog._syncWeeklyFields?.();
    dialog._refreshWeeklySchedulePreview?.();
    const state = weeklyScheduleGraphicStateFor(page.streamer.id);
    if (state.carriedForwardFrom && !state.updatedAt && !state.dirty) {
      state.dirty = true;
      state.localRevision = (state.localRevision || 0) + 1;
      const sourceWeekStart = state.carriedForwardFrom;
      dialog._saveCurrentWeek?.().then((saved) => {
        if (!saved || state.carriedForwardFrom !== sourceWeekStart) return;
        state.saveStatus = state.avatarUnavailable
          ? `이전 방송표(${sourceWeekStart})를 가져왔어요. 아바타 이미지는 갤러리에서 다시 선택해 주세요.`
          : `이전 방송표(${sourceWeekStart}) 내용을 가져와 저장했어요.`;
        const status = dialog.querySelector('.weekly-schedule-save-status');
        if (status) status.textContent = state.saveStatus;
        updateWeeklyScheduleTargets(page, state, $('calendarSection'), state.saveStatus);
      });
    }
  }
}

function refreshCalendarSection(streamerId) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) return;
  const section = $('calendarSection');
  if (section) {
    section._cleanupWeeklyScheduleViewport?.();
    section.replaceWith(renderCalendarSection(app.currentPage));
  }
}

function shiftCalendar(streamerId, amount) {
  const state = calendarStateFor(streamerId);
  const selected = parseLocalDateKey(state.selectedDate);
  if (state.view === 'month') {
    const next = new Date(selected.getFullYear(), selected.getMonth() + amount, 1);
    state.selectedDate = localDateKey(next); state.year = next.getFullYear(); state.month = next.getMonth() + 1;
  } else {
    selected.setDate(selected.getDate() + amount * 7);
    state.selectedDate = localDateKey(selected); state.year = selected.getFullYear(); state.month = selected.getMonth() + 1;
  }
  state.error = ''; state.days = []; state.fetchedAt = null; state.stale = false;
  refreshCalendarSection(streamerId);
  loadCalendar(streamerId);
}

async function loadCalendar(streamerId, forceRefresh = false) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) return;
  const state = calendarStateFor(streamerId);
  const selected = parseLocalDateKey(state.selectedDate);
  const requestDate = state.view === 'week' ? calendarWeekStart(selected) : new Date(state.year, state.month - 1, 1);
  const requestId = ++state.requestId;
  state.loading = true; state.error = '';
  refreshCalendarSection(streamerId);
  try {
    const result = await callCalendar({
      streamerId,
      view: state.view,
      year: requestDate.getFullYear(),
      month: requestDate.getMonth() + 1,
      day: requestDate.getDate(),
      forceRefresh,
    });
    if (state.requestId !== requestId) return;
    state.days = Array.isArray(result.data.days) ? result.data.days : [];
    state.fetchedAt = Number(result.data.fetchedAt) || Date.now();
    state.stale = !!result.data.stale;
  } catch (error) {
    if (state.requestId !== requestId) return;
    state.error = error.message || '방송 일정을 불러오지 못했어요.';
  } finally {
    if (state.requestId === requestId) {
      state.loading = false;
      refreshCalendarSection(streamerId);
    }
  }
}
