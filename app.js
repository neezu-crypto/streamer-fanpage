import { createPetRoamer } from './fanpage-pet-roamer.js?v=20261222-adopt2';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken as getAppCheckToken } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app-check.js';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithPopup, signInWithCustomToken, linkWithPopup, signOut, GoogleAuthProvider } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-functions.js';
import { getDatabase, ref, get, onValue } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';
import { setupFanpageBlanket, teardownFanpageBlanket } from './fanpage-layout-5.mjs?v=20261214-blanket5';
import { createTutorialVideoButton, closeTutorialVideo } from './fanpage-tutorial-video.mjs?v=20261127-video1';
import { setupBugReport } from './bug-report.js?v=20261121-bug1';
import { renderIntroDeckSection } from './intro-deck-view.js?v=20261124-editor1';
import { renderQnaSection } from './qna-view.js?v=20261214-survey1';
import { renderPinballSection } from './pinball.js?v=20261218-win3';
import { renderSeriesGamesSection } from './fanpage-series-games.js?v=20261221-games1';
import { renderBestStreamerCard } from './best-streamer-check.mjs?v=20270102-soopterms1';
import { drainRollingPaperStickerMoveQueue } from './rolling-paper-sticker-moves.mjs?v=20261030-sticker-drag-queue';
import { weeklyTemplate, isWeeklyTemplateId, isPremiumWeeklyTemplate, WEEKLY_TEMPLATES, WEEKLY_WIDTH, WEEKLY_HEIGHT } from './weekly-schedule-templates.mjs?v=20261112-lb1';
import { bindFanpageCalendar, parseLocalDateKey, localDateKey, weeklyScheduleGraphicStateFor, renderCalendarSection, renderGallerySection, renderWeeklyScheduleDialog } from './fanpage-calendar.js?v=20261219-avatar1';
import { bindFanpageUpbo, finishUpboSoopReturn, renderUpboSection, upboStateFor, loadUpboBoard } from './fanpage-upbo.js?v=20261223-sooplogin3';
import { bindFanpageRollingPaper, renderRollingPaperSection, uploadIntroDeckGalleryImage, rollingPaperStateFor, loadRollingPaperTopics, refreshRollingPaperSection, rollingPaperStickerHiddenKey, cancelRollingPaperStickerMove, rollingPaperStickersAreHidden, rollingPaperHiddenStickerIds, saveRollingPaperHiddenStickerIds, loadRollingPaperStickers } from './fanpage-rolling-paper.js?v=20261214-split1';
import { bindFanpageVideoPlayer, vodCommentState, renderVodCommentsContents, formatCommentDate, renderVodPlayerDialog, renderYouTubePlayerDialog, openVodPlayer, openYouTubePlayer, NO_BROADCAST_YOUTUBE_CHANNELS } from './fanpage-video-player.js?v=20270102-soopterms1';
import { bindFanpageVideoLibrary, renderVideoLibrarySection, videoLibraryStateFor, loadVideoLibrary } from './fanpage-video-library.js?v=20270102-soopterms1';
import { bindFanpageMemories, refreshMemoriesSection, renderMemoriesSection, loadFanPageMemories } from './fanpage-memories.js?v=20270102-soopterms1';
import { bindFanpageBroadcast, finishBroadcastReturn, renderBroadcastManager, renderBroadcastStation } from './fanpage-broadcast.js?v=20270102-broadcast1';
import { bindFanpageCommentUp, renderCommentUpSection, fanPageMemoryStateFor } from './fanpage-comment-up.js?v=20270102-soopterms1';
import { bindFanpagePlayedGames, renderPlayedGamesSection, loadPlayedGames } from './fanpage-played-games.js?v=20261214-split1';
import { bindFanpageDesignPass, designPreview, stopDesignPreview, openDesignGiftChooser, renderFanPageLayoutDesignDialog, designPreviewSavedLayout, designPassPriceCash, formatPreviewRemaining, startDesignPreviewTimer, openDesignPassPurchaseDialog, showFanGiftNotices } from './fanpage-design-pass.js?v=20261218-free1';

const firebaseConfig = {
  apiKey: 'AIzaSyAZcjQPHphENs-Bb7IfdL2qTtOMhJrRP54',
  authDomain: 'soop-stock-market.firebaseapp.com',
  databaseURL: 'https://soop-stock-market-default-rtdb.firebaseio.com',
  projectId: 'soop-stock-market',
  storageBucket: 'soop-stock-market.firebasestorage.app',
  messagingSenderId: '997788925900',
  appId: '1:997788925900:web:b58db2970489bf18a3a769'
};
//  다른 시리즈 앱과 같은 origin·apiKey·기본 Firebase 앱 세션을 공유해 기존 UID를 이어받는다.
const app = initializeApp(firebaseConfig);
//  App Check: 이 사이트(github.io)에서 온 요청만 서버가 받도록 토큰을 붙인다(고점체크와 같은 키). 2026-11-14
//  같은 페이지의 다른 모듈(감정표현·점검 게이트)이 다시 초기화하지 않게 표시해 둔다.
let appCheckInstance = null;
try { appCheckInstance = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider('6Ld0AfAtAAAAABcCio4_5AoiCdrjfM7_4riWiYXR'), isTokenAutoRefreshEnabled: true }); window.__seriesAppCheck = true; } catch (error) { console.warn('App Check 초기화 실패', error); }
const auth = getAuth(app);
const db = getDatabase(app);
// 주식 시세·스파크라인 전용 참조. 이전 데이터 대조가 끝나는 전환 배포 전까지
// 기본 DB를 유지하므로 팬페이지의 사용자·인증 데이터에는 영향이 없다.
const stockDb = getDatabase(app, 'https://soop-stock-market-rtdb.firebaseio.com');
const STOCK_MARKET_DATABASE_PRIMARY = true;
const marketDb = STOCK_MARKET_DATABASE_PRIMARY ? stockDb : db;
const functions = getFunctions(app, 'us-central1');
function authenticatedCallable(name, options) {
  const callable = httpsCallable(functions, name, options);
  //  서버가 로그인 필요(loginRequired)로 거절하면 로그인 창을 연다(입력한 내용은 그대로 두어 로그인 후 이어서 보낸다).
  return (data, callOptions) => ensureAuthReady().then(() => callable(data, callOptions)).catch((error) => {
    if (error?.details?.loginRequired) showFanPageModal($('loginChoiceDialog'));
    throw error;
  });
}
//  팬 기능(글·신청·스티커·확인)은 로그인 계정만 쓴다. 익명이면 보내지 않고 로그인 창을 연다. 최종 판정은 서버가 한다.
function requireFanLoginUi(canManage = false) {
  if (canManage || hasRecognizedFanpageAccount()) return true;
  showFanPageModal($('loginChoiceDialog'));
  return false;
}
const callBootstrap = httpsCallable(functions, 'streamerFanPageBootstrap');
//  빠른 첫 화면: 공개 팬페이지 데이터는 로그인 복원을 기다리지 않고 받는다(App Check 토큰만 붙임).
//  로그인 계정의 권한(내 팬페이지인지·관리자인지)은 그 뒤 ownershipOnly 호출로 따로 확인한다. 권한 판정은 계속 서버가 한다.
const BOOTSTRAP_URL = 'https://us-central1-soop-stock-market.cloudfunctions.net/streamerFanPageBootstrap';
async function callPublicBootstrap(streamerId) {
  let token = '';
  try { token = appCheckInstance ? (await getAppCheckToken(appCheckInstance, false)).token : ''; } catch { token = ''; }
  const response = await fetch(BOOTSTRAP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Firebase-AppCheck': token } : {}) },
    body: JSON.stringify({ data: { streamerId } }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error) {
    const status = String(body.error?.status || 'internal').toLowerCase().replace(/_/g, '-');
    throw Object.assign(new Error(body.error?.message || '팬페이지를 불러오지 못했어요.'), { code: `functions/${status}`, details: body.error?.details });
  }
  return body.result || {};
}
//  공개 팬페이지 정적 사본: 서버가 원본이 바뀔 때마다 Cloud Storage에 써 두는 공개 데이터(CDN, 최대 30초 캐시).
// 없거나 읽지 못하면 서버 호출로 되돌아간다. 스트리머·관리자는 권한 확인 뒤 서버 최신본으로 한 번 더 맞춘다.
const PUBLIC_SNAPSHOT_BASE = 'https://storage.googleapis.com/soop-stock-market-fanpage-public/fanpage/v1/';
//  팬페이지별 공개 보조 파일(방송표·응원 스티커·방송 상태). maxAgeMs보다 오래됐거나 없으면 null.
async function loadPublicFanPageFile(streamerId, name, maxAgeMs) {
  if (!/^[a-z0-9]{2,20}$/i.test(streamerId) && streamerId !== '_library') return null;
  try {
    const response = await fetch(`${PUBLIC_SNAPSHOT_BASE}${encodeURIComponent(streamerId)}/${name}.json`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return null;
    const body = await response.json();
    if (!body || body.v !== 1 || !(Date.now() - Number(body.builtAt || 0) < maxAgeMs)) return null;
    return body;
  } catch { return null; }
}
// 팬(관리 권한 없음)에게는 공개 목록 파일을 먼저 쓰고, 없거나 오래됐으면 서버를 부른다(서버가 그때 파일을 채움).
// 스트리머·관리자는 편집 권한 표시가 필요해 항상 서버에서 받는다.
const DAY_MS = 24 * 60 * 60 * 1000;
async function fanFileOrCall(streamerId, name, maxAgeMs, toResult, call, fileOwner = streamerId) {
  const fanView = currentPage && currentPage.streamer.id === streamerId && !currentPage.canManage;
  if (fanView) {
    const file = await loadPublicFanPageFile(fileOwner, name, maxAgeMs);
    const result = file && toResult(file);
    if (result) return { data: result };
  }
  return call();
}
async function loadPublicSnapshot(streamerId) {
  if (!/^[a-z0-9]{2,20}$/i.test(streamerId)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${PUBLIC_SNAPSHOT_BASE}${encodeURIComponent(streamerId)}.json`, { signal: controller.signal });
    if (!response.ok) return null;
    const body = await response.json();
    const page = body && body.v === 1 && body.page;
    if (page && page.unverified === true && !(Date.now() - Number(page.openCheckedAt) < 30 * 24 * 60 * 60 * 1000)) return null; // 미인증 공개 기간(30일) 지남 → 서버가 다시 판정
    return page && page.streamer && page.streamer.id === streamerId ? page : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
//  다시 방문할 때 바로 보여 줄 공개 팬페이지 사본(이 브라우저에만, 공개 정보만, 7일·최근 5곳).
const PAGE_CACHE_PREFIX = 'fanpageCache.v1:';
const PAGE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PAGE_CACHE_MAX_ENTRIES = 5;
const PAGE_CACHE_MAX_CHARS = 400000;
function publicPageCopy(page) {
  const copy = JSON.parse(JSON.stringify(page || {}));
  delete copy.designPass; // 이용권 여부는 주인·관리자에게만 주는 값이라 사본에 넣지 않는다
  delete copy.isOwner; delete copy.canManage; delete copy.isStreamerOwner; // 이 브라우저의 권한 표시는 사본에서 뺀다
  return copy;
}
function readPageCache(streamerId) {
  try {
    const raw = localStorage.getItem(PAGE_CACHE_PREFIX + streamerId);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || !saved.page || Date.now() - Number(saved.at || 0) > PAGE_CACHE_TTL_MS) { localStorage.removeItem(PAGE_CACHE_PREFIX + streamerId); return null; }
    return saved.page;
  } catch { return null; }
}
function removePageCache(streamerId) { try { localStorage.removeItem(PAGE_CACHE_PREFIX + streamerId); } catch { /* 무시 */ } }
function writePageCache(streamerId, page) {
  try {
    const raw = JSON.stringify({ at: Date.now(), page });
    if (raw.length > PAGE_CACHE_MAX_CHARS) return;
    localStorage.setItem(PAGE_CACHE_PREFIX + streamerId, raw);
    const entries = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith(PAGE_CACHE_PREFIX)) continue;
      let at = 0; try { at = Number(JSON.parse(localStorage.getItem(key)).at) || 0; } catch { at = 0; }
      entries.push([key, at]);
    }
    entries.sort((a, b) => b[1] - a[1]).slice(PAGE_CACHE_MAX_ENTRIES).forEach(([key]) => localStorage.removeItem(key));
  } catch { /* 저장 공간이 없으면 사본 없이 동작 */ }
}
// 인증 스트리머 계정: 마지막으로 확인한 본인 팬페이지 아이디(이 브라우저에만). 다음 방문 때 바로 본인 페이지로 연결한다.
// 서버가 로그인 계정을 다시 확인해 아니면 지우고 원래 흐름을 따른다(관리자는 저장하지 않음).
const OWN_STREAMER_HINT_KEY = 'fanpageOwnStreamer.v1';
function readOwnStreamerHint() {
  try { const id = String(localStorage.getItem(OWN_STREAMER_HINT_KEY) || '').toLowerCase(); return /^[a-z0-9_]{2,20}$/.test(id) ? id : ''; } catch { return ''; }
}
function syncOwnStreamerHint(result) {
  try {
    if (result && result.verifiedStreamer && result.isAdmin !== true) localStorage.setItem(OWN_STREAMER_HINT_KEY, String(result.verifiedStreamer.id || '').toLowerCase());
    else localStorage.removeItem(OWN_STREAMER_HINT_KEY);
  } catch { /* 무시 */ }
}
const callSearch = authenticatedCallable('streamerFanPageSearch');
const callRecent = authenticatedCallable('streamerFanPageRecent');
const callAdminStats = authenticatedCallable('streamerFanPageAdminStats');
const callDesignFeedback = authenticatedCallable('streamerFanPageDesignFeedback');
const callAdminViewerSubscriptionRequests = authenticatedCallable('streamerFanPageAdminViewerSubscriptionRequests');
const callSave = authenticatedCallable('streamerFanPageSave');
const callIntroDeck = authenticatedCallable('streamerFanPageIntroDeck');
const callSongbook = authenticatedCallable('streamerFanPageSongbook');
const callPlayedGames = authenticatedCallable('streamerFanPagePlayedGames');
const callMemories = authenticatedCallable('streamerFanPageMemories');
const callCommentUp = authenticatedCallable('streamerFanPageCommentUp', { timeout: 120000 });
const callVideoLibrary = authenticatedCallable('streamerFanPageVideoLibrary');
const callTamagotchiApplications = authenticatedCallable('streamerFanPageTamagotchiApplications');
const callTamagotchiShop = authenticatedCallable('streamerFanPageTamagotchiShop');
const callTamagotchiCare = authenticatedCallable('streamerFanPageTamagotchiCare');
const callTamagotchiOverlay = authenticatedCallable('streamerFanPageTamagotchiOverlay');
let currentTamagotchiCare = null;
//  돌아다니는 펫(2026-12-22): 분양받은 펫이 있으면 다마고치 탭 밖에서 페이지를 돌아다닌다.
const petRoamer = createPetRoamer({
  openCare: () => {
    const view = $('fanPageView'); const section = $('tamagotchiSection');
    if (view._binder?.reveal(section)) return; // 디자인 4는 자체 스크롤로 넘긴다
    view._selectFanPageTab?.('tamagotchi', false, { fromUser: true });
    requestAnimationFrame(() => section?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
  },
  toast: (message) => showToast(message),
  callCare: (data) => callTamagotchiCare(data),
  hasAccount: () => hasRecognizedFanpageAccount(),
  openLogin: () => showFanPageModal($('loginChoiceDialog')),
});
const callRollingPaper = authenticatedCallable('streamerFanPageRollingPaper');
const callQna = authenticatedCallable('streamerFanPageQna');
const callVodPage = authenticatedCallable('streamerFanPageVodPage');
const callVodComments = authenticatedCallable('streamerFanPageVodComments');
const callVodCommentAdd = authenticatedCallable('streamerFanPageVodCommentAdd');
const callVodCommentDelete = authenticatedCallable('streamerFanPageVodCommentDelete');
const callCommentProfileSave = authenticatedCallable('streamerFanPageCommentProfileSave');
const callVodRefresh = authenticatedCallable('streamerFanPageVodRefresh', { timeout: 3600000 });
const callCalendar = authenticatedCallable('streamerFanPageCalendar');
const callWeeklySchedule = authenticatedCallable('streamerFanPageWeeklySchedule');
const callDesignPass = authenticatedCallable('streamerFanPageDesignPass');
const callLiveStatus = authenticatedCallable('streamerFanPageLiveStatus');
const callBestRetention = authenticatedCallable('streamerFanPageBestRetention');
const callGalleryUploadTarget = authenticatedCallable('streamerFanPageGallery');
const callGalleryUploadPrepare = authenticatedCallable('requestImageUpload');
const callGalleryImageRegister = authenticatedCallable('registerImage');
const callGallery = authenticatedCallable('streamerFanPageGallery');
const callScheduleAdd = authenticatedCallable('streamerFanPageScheduleAdd');
const callScheduleDelete = authenticatedCallable('streamerFanPageScheduleDelete');
const callYouTubeVideos = authenticatedCallable('streamerFanPageYouTubeVideos');
const callCafePosts = authenticatedCallable('streamerFanPageCafePosts');
const callRoulette = authenticatedCallable('streamerFanPageRoulette');
const callUpbo = authenticatedCallable('streamerFanPageUpbo');
const callUpboSoop = authenticatedCallable('streamerFanPageUpboSoop');
const callBroadcast = authenticatedCallable('streamerFanPageBroadcast');
// 로그인 연결은 시리즈의 공유 Firebase Functions callable을 사용한다.
const callLinkGoogle = authenticatedCallable('linkGoogleAccount');
const callLinkKakao = authenticatedCallable('linkKakaoAccount');
const callStreamerVerification = authenticatedCallable('requestStreamerVerification');
const callVerifySearch = authenticatedCallable('streamerFanPageVerifySearch');
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
const KAKAO_LINKED_UID_KEY = 'streamerFanPage.kakaoLinkedUid';
//  2026-11-20 로그인 완료 표시: Google 연결·카카오 연결·스트리머 인증은 UID가 그대로라(익명 계정에 연결) 다른 탭(고점체크)이
//  로그인을 알아채지 못했다. 성공한 UID를 같은 출처 저장소에 남겨 storage 이벤트로 알린다. 화면 표시용 힌트일 뿐, 허용은 서버가 판정한다.
const LOGIN_LINKED_UID_KEY = 'streamerFanPage.loginLinkedUid';
function markLoginLinked() {
  try { if (auth.currentUser) localStorage.setItem(LOGIN_LINKED_UID_KEY, auth.currentUser.uid); } catch (_) { /* 저장 불가 기기 */ }
  //  로그인 직후 팬 등록 칸(기억의 순간)처럼 로그인 여부로 달라지는 칸을 바로 다시 그린다.
  if (currentPage) refreshMemoriesSection(currentPage.streamer.id);
  syncFanLoginLabels();
}
//  "로그인하고 …" 버튼은 로그인하면 원래 이름으로 바꾼다(입력한 내용은 그대로 둔다).
function syncFanLoginLabels() {
  if (!hasRecognizedFanpageAccount()) return;
  document.querySelectorAll('[data-fan-login-label]').forEach((button) => {
    if (/^로그인하고 /.test(button.textContent)) button.textContent = button.dataset.fanLoginLabel;
  });
}
const LOGIN_ASSIST_SESSION_KEY = 'streamerFanPage.loginAssistTab';
const LOGIN_ASSIST_QUERY = new URLSearchParams(location.search).get('login') === '1';
let loginAssistTab = (() => {
  try {
    if (LOGIN_ASSIST_QUERY) sessionStorage.setItem(LOGIN_ASSIST_SESSION_KEY, '1');
    return LOGIN_ASSIST_QUERY || sessionStorage.getItem(LOGIN_ASSIST_SESSION_KEY) === '1';
  } catch (_) {
    return LOGIN_ASSIST_QUERY;
  }
})();
let loginAssistCloseStarted = false;
const MAX_LOADED_VIDEO_ITEMS = 500;
const MAX_BANNER_IMAGE_ITEMS = 20;
const DEFAULT_FANPAGE_LAYOUT = 1;
const KAKAO_JAVASCRIPT_KEY = 'ed4f01d6903ca41d5dc0ab32b6ae143c';
let kakaoSdkPromise = null;
let authReadyPromise = null;
const BUTTON_CLICK_SOUND_STORAGE_KEY = 'streamerFanPage.buttonClickVolume';
const DEFAULT_BUTTON_CLICK_VOLUME = 20;
const buttonClickAudio = new Audio(new URL('./assets/sounds/button-click.mp3', import.meta.url).href);
const modalOpenAudio = new Audio(new URL('./assets/sounds/modal-open.mp3', import.meta.url).href);
const saveButtonAudio = new Audio(new URL('./assets/sounds/save-button.mp3', import.meta.url).href);
const catPawCloseAudio = new Audio(new URL('./assets/sounds/cat-paw-close.mp3', import.meta.url).href);
const catPawCloseArtwork = new Image();
catPawCloseArtwork.src = new URL('./assets/fanpage-kawaii/cat-paw-close.svg', import.meta.url).href;
buttonClickAudio.preload = 'auto';
modalOpenAudio.preload = 'auto';
saveButtonAudio.preload = 'auto';
catPawCloseAudio.preload = 'auto';
function readButtonClickVolume() {
  try {
    const stored = localStorage.getItem(BUTTON_CLICK_SOUND_STORAGE_KEY);
    if (stored === null) return DEFAULT_BUTTON_CLICK_VOLUME;
    const volume = Number(stored);
    return Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : DEFAULT_BUTTON_CLICK_VOLUME;
  } catch (_) {
    return DEFAULT_BUTTON_CLICK_VOLUME;
  }
}
let buttonClickVolume = readButtonClickVolume();
let uiAudioContext = null;
const uiAudioGainNodes = new WeakMap();
function setButtonClickVolume(value) {
  const volume = Number(value);
  buttonClickVolume = Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : DEFAULT_BUTTON_CLICK_VOLUME;
  try { localStorage.setItem(BUTTON_CLICK_SOUND_STORAGE_KEY, String(buttonClickVolume)); } catch (_) { /* volume still applies for this visit */ }
  return buttonClickVolume;
}
let modalOpenGeneration = 0;
let activePointerSoundActivation = null;
let pendingPointerSoundActivation = null;
let lastCalendarPointerPress = null;
function playUiSound(audio, volumeOffsetPercent = 0, startOffsetSeconds = 0, volumeMultiplier = 1) {
  if (buttonClickVolume <= 0) return;
  const volumePercent = Math.max(0, (buttonClickVolume + volumeOffsetPercent) * volumeMultiplier);
  let gainNode = uiAudioGainNodes.get(audio);
  if (volumePercent > 100 || gainNode) {
    try {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!uiAudioContext && AudioContextConstructor) uiAudioContext = new AudioContextConstructor();
      if (uiAudioContext) {
        if (!gainNode) {
          const sourceNode = uiAudioContext.createMediaElementSource(audio);
          gainNode = uiAudioContext.createGain();
          sourceNode.connect(gainNode);
          gainNode.connect(uiAudioContext.destination);
          uiAudioGainNodes.set(audio, gainNode);
        }
        audio.volume = 1;
        gainNode.gain.value = volumePercent / 100;
        if (uiAudioContext.state === 'suspended') uiAudioContext.resume().catch(() => {});
      } else {
        audio.volume = Math.min(1, volumePercent / 100);
      }
    } catch (_) {
      audio.volume = Math.min(1, volumePercent / 100);
    }
  } else {
    audio.volume = volumePercent / 100;
  }
  audio.currentTime = startOffsetSeconds;
  const playback = audio.play();
  if (playback && typeof playback.catch === 'function') playback.catch(() => {});
}
function showFanPageModal(dialog) {
  if (!(dialog instanceof HTMLDialogElement) || dialog.open) return;
  const isTouchLayout = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  if (isTouchLayout) {
    const initialFocus = dialog.querySelector(
      '.profile-settings-close, .layout-design-dialog-close, .video-library-add-dialog-close, #closeLoginChoices, #closeStreamerVerification, #cancelAccountSwitch, #closeLoginAssistTab',
    ) || dialog;
    if (initialFocus === dialog) dialog.tabIndex = -1;
    initialFocus.setAttribute('autofocus', '');
  }
  dialog.showModal();
  if (isTouchLayout) {
    const initialFocus = dialog.querySelector(
      '.profile-settings-close, .layout-design-dialog-close, .video-library-add-dialog-close, #closeLoginChoices, #closeStreamerVerification, #cancelAccountSwitch, #closeLoginAssistTab',
    ) || dialog;
    initialFocus.focus({ preventScroll: true });
  }
  modalOpenGeneration += 1;
  if (activePointerSoundActivation?.soundType !== 'modal') playUiSound(modalOpenAudio);
}
function preserveLoginAssistTabForReload() {
  if (!loginAssistTab) return;
  try { sessionStorage.setItem(LOGIN_ASSIST_SESSION_KEY, '1'); } catch (_) { /* URL에도 로그인 탭 의도를 남긴다. */ }
  const loginUrl = new URL(location.href);
  loginUrl.searchParams.set('login', '1');
  history.replaceState(null, '', loginUrl.href);
}
function completeLoginAssistTab() {
  if (!loginAssistTab || loginAssistCloseStarted) return;
  loginAssistCloseStarted = true;
  loginAssistTab = false;
  try { sessionStorage.removeItem(LOGIN_ASSIST_SESSION_KEY); } catch (_) {}
  window.close();
  window.setTimeout(() => {
    if (!window.closed) showFanPageModal($('loginAssistCompleteDialog'));
  }, 250);
}
window.streamerFanPageOpenLoginModal = () => showFanPageModal($('loginChoiceDialog'));

function publishFanpageEmoteContext(page) {
  const context = {
    streamerId: page && page.streamer ? String(page.streamer.id || '').trim().toLowerCase() : '',
    isStreamerOwner: !!(page && page.isStreamerOwner),
    decorations: page && Array.isArray(page.decorations) ? page.decorations : [],
    //  팬 스티커(2026-12-12): 현재 디자인 번호와 유료 디자인 미리보기 여부. 미리보기 중에는 팬 스티커를 숨기고 붙이기도 막는다.
    //  미인증 기본 팬페이지는 팬 스티커를 받지 않으므로 0(숨김·붙이기 막음).
    layout: page && page.unverified !== true && page.profile && [1, 2, 3, 4, 5].includes(Number(page.profile.layoutDesign)) ? Number(page.profile.layoutDesign) : 0,
    previewing: (() => { try { return !!designPreview; } catch (_) { return false; } })(),
  };
  window.__streamerFanPageEmotes = context;
  window.__gameSeriesEmoteRoomId = context.streamerId || 'public';
  window.dispatchEvent(new CustomEvent('game-series-emote-room-change', {
    detail: { roomId: context.streamerId || 'public' },
  }));
  window.dispatchEvent(new CustomEvent('streamer-fanpage-emotes-context-change', { detail: context }));
}

window.addEventListener('streamer-fanpage-emotes-updated', (event) => {
  if (currentPage?.streamer.id === event.detail?.streamerId) {
    currentPage.decorations = Array.isArray(event.detail.decorations) ? event.detail.decorations : [];
  }
});
window.addEventListener('streamer-fanpage-emotes-error', (event) => {
  showToast(event.detail?.message || '스티커를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
});

function isSaveOrCompleteButton(button) {
  return /저장|완료|save|done|complete/i.test([
    button.textContent || '', button.getAttribute('aria-label') || '', button.title || '',
  ].join(' '));
}
function isCompleteButton(button) {
  return /완료|done|complete/i.test([
    button.textContent || '', button.getAttribute('aria-label') || '', button.title || '',
  ].join(' '));
}
function isCatPawCloseButton(button) {
  return button.classList.contains('profile-settings-close')
    && document.body.matches('.fanpage-layout-one-active, .fanpage-home-kawaii-active');
}
function getUiSoundTarget(target) {
  return target instanceof Element ? target.closest('button, [role="button"]') : null;
}
function isModalOpenTrigger(button) {
  const directTriggers = [
    '#profileSettingsButton', '#profileDesignButton', '#layoutDesignButton', '#openAdminStats', '#openLoginOptions', '#openDesignFeedback', '#openBugReport',
    '#openStreamerVerification', '.search-empty-verify', '.profile-verification-prompt', '.fan-quick-sound-settings',
    '.upbo-add-topic', '.upbo-add-item-inline', '.competition-history-add',
    '.calendar-add-button', '.vod-card', '.upbo-image-zoomable',
  ].join(',');
  if (button.matches(directTriggers)) return true;
  const label = (button.textContent || '').trim();
  if (button.closest('.upbo-row-actions') && /^(수정|검토·등록)$/.test(label)) return true;
  if (button.closest('.competition-history-item-actions') && label === '수정') return true;
  if (button.closest('.vod-comment-profile-editor') && label === '로그인 / 인증') return true;
  if (button.closest('.vod-comment-profile-actions') && /프로필 저장/.test(label) && !canSaveCommentProfile()) return true;
  return false;
}
function playButtonPressSound(button, { calendarDoublePress = false } = {}) {
  if (button.matches('.ac-go')) return; // 분양 연출의 '돌보러 가기'는 연출이 닫기 소리를 직접 낸다(겹침 방지)
  if (isCatPawCloseButton(button)) {
    playUiSound(catPawCloseAudio, 0, 0.05);
  } else if (calendarDoublePress || isModalOpenTrigger(button)) {
    playUiSound(modalOpenAudio);
  } else if (isCompleteButton(button)) {
    playUiSound(saveButtonAudio, 10, 0, 2);
  } else {
    playUiSound(isSaveOrCompleteButton(button) ? saveButtonAudio : buttonClickAudio);
  }
}
document.addEventListener('pointerdown', (event) => {
  if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const button = getUiSoundTarget(event.target);
  if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true' || button.hasAttribute('data-no-click-sound')) return;
  const now = performance.now();
  const isCalendarDay = button.classList.contains('calendar-day-can-add');
  const calendarDoublePress = isCalendarDay
    && lastCalendarPointerPress?.button === button
    && now - lastCalendarPointerPress.time < 650;
  lastCalendarPointerPress = isCalendarDay ? { button, time: now } : null;
  const activation = {
    button,
    soundType: calendarDoublePress || isModalOpenTrigger(button) ? 'modal' : 'button',
    calendarDoublePress,
    time: now,
  };
  pendingPointerSoundActivation = activation;
  playButtonPressSound(button, { calendarDoublePress });
  window.setTimeout(() => {
    if (pendingPointerSoundActivation === activation) pendingPointerSoundActivation = null;
    if (activePointerSoundActivation === activation) activePointerSoundActivation = null;
  }, 60000);
}, true);
document.addEventListener('pointercancel', (event) => {
  const button = getUiSoundTarget(event.target);
  if (pendingPointerSoundActivation?.button === button) pendingPointerSoundActivation = null;
  if (activePointerSoundActivation?.button === button) activePointerSoundActivation = null;
}, true);
document.addEventListener('dblclick', (event) => {
  const button = getUiSoundTarget(event.target);
  const activation = activePointerSoundActivation;
  if (activation?.calendarDoublePress && activation.button === button) {
    queueMicrotask(() => {
      if (activePointerSoundActivation === activation) activePointerSoundActivation = null;
    });
  }
}, true);
document.addEventListener('click', (event) => {
  const button = getUiSoundTarget(event.target);
  if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true' || button.hasAttribute('data-no-click-sound')) return;
  if (event.detail > 0) {
    const activation = pendingPointerSoundActivation;
    if (activation?.button === button && performance.now() - activation.time < 60000) {
      activePointerSoundActivation = activation;
      pendingPointerSoundActivation = null;
      //  Keep the second calendar press active through the browser's following dblclick event.
      window.setTimeout(() => {
        if (activePointerSoundActivation === activation) activePointerSoundActivation = null;
      }, activation.calendarDoublePress ? 800 : 0);
    } else {
      activePointerSoundActivation = null;
      const openGeneration = modalOpenGeneration;
      queueMicrotask(() => {
        if (modalOpenGeneration === openGeneration) playButtonPressSound(button);
      });
    }
    return;
  }
  const openGeneration = modalOpenGeneration;
  queueMicrotask(() => {
    if (modalOpenGeneration !== openGeneration) return;
    playButtonPressSound(button);
  });
}, true);
const PROFILE_QUICK_EDIT_FIELDS = {
  birthday: { label: '생일', maxLength: 20, placeholder: '예: 02.11' },
  mbti: { label: 'MBTI', maxLength: 8, placeholder: '예: INFJ' },
  major: { label: '전공', maxLength: 50, placeholder: '전공을 입력해 주세요.' },
  debutDate: { label: '데뷔일', maxLength: 20, placeholder: '예: 2026. 07. 15' },
  fanNickname: { label: '팬닉', maxLength: 30, placeholder: '팬닉을 입력해 주세요.' },
  fandomName: { label: '팬덤명', maxLength: 30, placeholder: '팬덤명을 입력해 주세요.' },
  contents: { label: '콘텐츠', maxLength: 160, placeholder: '쉼표로 구분해 입력해 주세요.' },
  scheduleText: { label: '방송 시간', maxLength: 120, multiline: true, placeholder: '방송 시간을 입력해 주세요.' },
  intro: { label: 'ABOUT 문구', maxLength: 700, multiline: true, placeholder: '소개 문구를 입력해 주세요.' },
};
const $ = (id) => document.getElementById(id);
let currentPage = null;
let searchTimer = 0;
let toastTimer = 0;
let liveStatusTimer = 0;
let stockPriceUnsubscribe = null;
let stockPriceSparklineRequest = 0;
let fanPageQuickNavCleanup = null;
let verifiedStreamerUid = '';
let verifiedStreamerProfile = null;
let verifiedStreamerProfileUid = '';
let isAdminUser = false;

// 디자인 3 편집 모드: 인증 스트리머·관리자만 편집할 수 있고, 디자인 3에서는 기본이 "팬이 보는 화면"이다.
//  편집 UI는 편집 모드를 켠 뒤에만 만들어지며(렌더링 자체를 하지 않음), 권한 판정은 서버가 하므로 이 값은 화면 구성에만 쓴다.
// 디자인 1·2는 이 값과 무관하게 지금처럼 항상 편집 UI를 보인다.
const FANPAGE_EDIT_MODE_STORAGE_KEY = 'fanpageD3EditMode';
let fanpageD3EditMode = (() => {
  try { return sessionStorage.getItem(FANPAGE_EDIT_MODE_STORAGE_KEY) === '1'; } catch { return false; }
})();
function isFanpageLayoutThree(page) { return Number(page?.profile?.layoutDesign) === 3; }
// 주간 일정표 모달: 디자인 3은 편집 모드를 켜지 않아도 관리 권한자가 일정표를 열면 바로 편집 화면이 보인다.
function canOpenWeeklyScheduleEditor(page) {
  if (page.unverified === true) return false; // 미인증 팬페이지: 관리자도 편집 없음(인증 신청 창으로)
  return page.isOwner === true || (isAdminUser && editUiAllowed(page)) || (isFanpageLayoutThree(page) && page.canManage === true);
}
// 디자인 1·2 "팬 화면으로 보기": 켜면 관리 권한자도 팬과 같은 화면(빈 칸 숨김·편집 도구 없음)을 본다. 이 탭에서만 유지.
const FANPAGE_FAN_PREVIEW_STORAGE_KEY = 'fanpageFanPreview';
let fanpageFanPreview = (() => {
  try { return sessionStorage.getItem(FANPAGE_FAN_PREVIEW_STORAGE_KEY) === '1'; } catch { return false; }
})();
function editUiAllowed(page = currentPage) {
  if (isFanpageLayoutThree(page)) return fanpageD3EditMode;
  return !fanpageFanPreview;
}
// 서버가 준 관리 권한 값(true)을 현재 화면(팬 화면/편집 화면)에 맞게 거른다.
function uiCan(flag) { return flag === true && editUiAllowed(); }
//  page.isOwner는 읽을 때마다 "실제 관리 권한 && 편집 화면 여부"로 계산한다. 실제 권한은 page.canManage에 둔다.
function installPageOwnership(page, canManage) {
  page.canManage = canManage === true;
  Object.defineProperty(page, 'isOwner', {
    configurable: true,
    enumerable: true,
    get() { return page.canManage === true && editUiAllowed(page); },
    set(value) { page.canManage = value === true; },
  });
}
function setFanpageEditMode(next, page = currentPage) {
  fanpageD3EditMode = next === true;
  try { sessionStorage.setItem(FANPAGE_EDIT_MODE_STORAGE_KEY, fanpageD3EditMode ? '1' : '0'); } catch { /* 저장소를 못 써도 화면 전환은 동작한다 */ }
  if (!page) return;
  const scrollY = window.scrollY;
  renderFanPage(page);
  window.requestAnimationFrame(() => window.scrollTo(0, scrollY));
}
function setFanpageFanPreview(next, page = currentPage) {
  fanpageFanPreview = next === true;
  try { sessionStorage.setItem(FANPAGE_FAN_PREVIEW_STORAGE_KEY, fanpageFanPreview ? '1' : '0'); } catch { /* 저장소를 못 써도 화면 전환은 동작한다 */ }
  if (!page) return;
  const scrollY = window.scrollY;
  renderFanPage(page);
  window.requestAnimationFrame(() => window.scrollTo(0, scrollY));
}
function createFanpageEditModeToggle(page) {
  if (!page || page.canManage !== true) return null;
  if (!isFanpageLayoutThree(page)) {
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'button fanpage-edit-mode-toggle fanpage-fan-preview-toggle';
    preview.setAttribute('aria-pressed', String(fanpageFanPreview));
    preview.textContent = fanpageFanPreview ? '✎ 편집 화면으로' : '👀 팬 화면으로 보기';
    preview.title = fanpageFanPreview ? '편집 도구와 빈 칸 채우기를 다시 보여 줘요.' : '팬에게 보이는 그대로 확인해요. 비어 있는 칸은 팬에게 보이지 않아요.';
    preview.addEventListener('click', () => setFanpageFanPreview(!fanpageFanPreview, page));
    return preview;
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button fanpage-edit-mode-toggle';
  button.setAttribute('aria-pressed', String(fanpageD3EditMode));
  button.textContent = fanpageD3EditMode ? '✓ 편집 끝내기' : '✎ 편집 모드';
  button.title = fanpageD3EditMode ? '팬이 보는 화면으로 돌아가요.' : '입력·추가·삭제 같은 편집 도구를 열어요.';
  button.addEventListener('click', () => setFanpageEditMode(!fanpageD3EditMode, page));
  return button;
}
let adminStatsLoading = false;
let adminStatsData = null;
let adminViewerSubscriptionsLoading = false;
let adminDesignFeedbackLoading = false;
let adminTamagotchiApplicationsLoading = false;
let adminTamagotchiApplications = [];
let verifiedStatusUnsubscribe = null;
let switchApprovalUnsubscribe = null;
let switchHandoffInProgress = false;
const vodRefreshesInProgress = new Set();
const vodAutoRefreshAttempts = new Set();
let videoLibraryAutoSyncAttempted = false;
const vodPageLoadsInProgress = new Set();
const calendarStates = new Map();
const weeklyScheduleGraphicStates = new Map();
const liveStatusStates = new Map();
const youtubeStates = new Map();
const cafeStates = new Map();
const rouletteStates = new Map();
const upboStates = new Map();
const rollingPaperStates = new Map();
const fanPageMemoryStates = new Map();
const videoLibraryStates = new Map();
const tamagotchiApplicationStates = new Map();
const fanPageContentStates = new Map();

function ensureKakaoSdk() {
  if (window.Kakao) {
    if (!window.Kakao.isInitialized()) window.Kakao.init(KAKAO_JAVASCRIPT_KEY);
    return Promise.resolve(window.Kakao);
  }
  if (!kakaoSdkPromise) {
    kakaoSdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://developers.kakao.com/sdk/js/kakao.js';
      script.async = true;
      script.referrerPolicy = 'no-referrer';
      script.onload = () => {
        if (!window.Kakao) return reject(new Error('카카오 SDK를 초기화하지 못했어요.'));
        if (!window.Kakao.isInitialized()) window.Kakao.init(KAKAO_JAVASCRIPT_KEY);
        resolve(window.Kakao);
      };
      script.onerror = () => reject(new Error('카카오 로그인을 불러오지 못했어요.'));
      document.head.append(script);
    }).catch((error) => {
      kakaoSdkPromise = null;
      throw error;
    });
  }
  return kakaoSdkPromise;
}

// admin-center가 관리하는 공개 devbarLinks를 표시한다. 읽기 실패나 빈 노드에는
//  HTML에 둔 기본 링크를 유지하고, 이 페이지 자신은 항상 제외한다.
async function loadDevbarLinks() {
  const selfGameId = 'streamerFanPage';
  try {
    const snapshot = await get(ref(db, 'devbarLinks'));
    const data = snapshot.val();
    if (!data) return;
    const links = Object.keys(data)
      .filter((id) => id !== selfGameId && data[id] && data[id].url)
      .map((id) => ({ id, ...data[id] }))
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    if (!links.length) return;
    const nav = $('devbarLinks');
    if (!nav) return;
    nav.querySelectorAll('a[data-game-id]').forEach((link) => link.remove());
    for (const item of links) {
      const url = new URL(item.url, location.href);
      if (url.protocol !== 'https:') continue;
      const link = document.createElement('a');
      link.dataset.gameId = item.id;
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.label || item.name || item.id;
      nav.appendChild(link);
    }
  } catch (error) {
    console.error('자매 서비스 링크를 불러오지 못했습니다. 기본 링크를 유지합니다.', error);
  }
}
loadDevbarLinks();

function renderAuthControls() {
  syncFanLoginLabels();
  const user = auth.currentUser;
  const googleLinked = !!(user && user.providerData.some((provider) => provider.providerId === 'google.com'));
  const kakaoLinked = !!(user && localStorage.getItem(KAKAO_LINKED_UID_KEY) === user.uid);
  const streamerVerified = !!(user && verifiedStreamerUid === user.uid);
  $('accountStatus').textContent = !user
    ? '로그인 확인 중'
    : streamerVerified
      ? '스트리머 인증됨'
      : user.isAnonymous && !kakaoLinked
      ? '게스트 이용 중'
      : googleLinked
        ? 'Google 계정 연결됨'
        : '카카오 계정 연결됨';
  $('openAdminStats').classList.toggle('hidden', !isAdminUser);
  $('openLoginOptions').classList.toggle('hidden', !!(user && (!user.isAnonymous || kakaoLinked || streamerVerified)));
  $('choiceGoogleLogin').classList.toggle('hidden', googleLinked);
  $('choiceGoogleLogin').textContent = user && !user.isAnonymous ? 'Google 계정 연결' : 'Google로 로그인';
  $('choiceKakaoLogin').classList.toggle('hidden', kakaoLinked);
  $('choiceKakaoLogin').textContent = user && !user.isAnonymous ? '카카오 계정 연결' : '카카오로 로그인';
  $('logoutButton').classList.toggle('hidden', !user || (user.isAnonymous && !kakaoLinked && !streamerVerified));
  updateDesignFeedbackEligibility();
  currentTamagotchiCare?.refreshAuth?.();
  petRoamer.refreshAuth();
}

function hasRecognizedFanpageAccount(user = auth.currentUser) {
  if (!user) return false;
  const googleLinked = user.providerData.some((provider) => provider.providerId === 'google.com');
  const kakaoLinked = localStorage.getItem(KAKAO_LINKED_UID_KEY) === user.uid;
  return !user.isAnonymous || googleLinked || kakaoLinked || verifiedStreamerUid === user.uid;
}

function updateDesignFeedbackEligibility() {
  const submit = $('submitDesignFeedback');
  if (!submit) return;
  const user = auth.currentUser;
  const verified = !!(user && verifiedStreamerUid === user.uid);
  const profile = verified && verifiedStreamerProfileUid === user.uid ? verifiedStreamerProfile : null;
  const eligible = verified && !!profile;
  submit.disabled = !eligible;
  const profileCard = $('designFeedbackSenderProfile');
  profileCard.classList.toggle('hidden', !eligible);
  if (eligible) {
    const avatar = $('designFeedbackSenderAvatar');
    const avatarUrl = String(profile.avatarUrl || '');
    if (avatar.dataset.profileUrl !== avatarUrl) {
      avatar.dataset.profileUrl = avatarUrl;
      avatar.classList.remove('avatar-fallback');
      setImage(avatar, avatarUrl, profile.nickname || profile.soopId || '스트리머');
    }
    $('designFeedbackSenderName').textContent = profile.nickname || '이름 없음';
    $('designFeedbackSenderSoopId').textContent = `@${profile.soopId || profile.id || ''}`;
  }
  const status = $('designFeedbackStatus');
  if (status && $('designFeedbackDialog').open) {
    if (!verified) {
      status.textContent = '스트리머 인증을 완료한 계정만 문의를 보낼 수 있어요.';
    } else if (!profile) {
      status.textContent = '인증 프로필을 불러오고 있어요. 잠시 후 다시 시도해 주세요.';
    } else if (
      status.textContent === '스트리머 인증을 완료한 계정만 문의를 보낼 수 있어요.'
      || status.textContent === '인증 프로필을 불러오고 있어요. 잠시 후 다시 시도해 주세요.'
    ) {
      status.textContent = '';
    }
  }
}

function canSaveCommentProfile(user = auth.currentUser) {
  if (!user) return false;
  return !user.isAnonymous
    || localStorage.getItem(KAKAO_LINKED_UID_KEY) === user.uid
    || verifiedStreamerUid === user.uid
    || isAdminUser;
}

async function handleFanpageStreamerSwitchApproval(uid, requestId) {
  if (!requestId || switchHandoffInProgress || auth.currentUser?.uid !== uid) return;
  const lockKey = 'soop.streamerVerificationSwitch.' + requestId;
  try {
    const lastAttemptAt = Number(localStorage.getItem(lockKey) || 0);
    if (lastAttemptAt && Date.now() - lastAttemptAt < 20000) return;
    localStorage.setItem(lockKey, String(Date.now()));
  } catch (_) { /* Private browsing may disable localStorage. */ }
  switchHandoffInProgress = true;
  try {
    const response = await callStreamerVerification({ checkOnly: true, switchRequestId: requestId });
    if (response.data?.action !== 'switch' || auth.currentUser?.uid !== uid) {
      try { localStorage.removeItem(lockKey); } catch (_) {}
      switchHandoffInProgress = false;
      return;
    }
    await signInWithCustomToken(auth, response.data.customToken);
    preserveLoginAssistTabForReload();
    location.reload();
  } catch (error) {
    try { localStorage.removeItem(lockKey); } catch (_) {}
    switchHandoffInProgress = false;
    console.error('승인된 스트리머 계정 자동 전환 실패:', error);
  }
}

onAuthStateChanged(auth, (user) => {
  if (verifiedStatusUnsubscribe) { verifiedStatusUnsubscribe(); verifiedStatusUnsubscribe = null; }
  if (switchApprovalUnsubscribe) { switchApprovalUnsubscribe(); switchApprovalUnsubscribe = null; }
  verifiedStreamerUid = '';
  verifiedStreamerProfile = null;
  verifiedStreamerProfileUid = '';
  switchHandoffInProgress = false;
  renderAuthControls();
  if (!user) return;
  finishUpboSoopReturn(user);
  finishBroadcastReturn(user);

  let hasInitialVerifiedValue = false;
  let previousVerifiedValue = false;
  verifiedStatusUnsubscribe = onValue(ref(db, `users/${user.uid}/streamerVerified`), (snapshot) => {
    if (auth.currentUser?.uid !== user.uid) return;
    const verified = snapshot.val() === true;
    verifiedStreamerUid = verified ? user.uid : '';
    if (!verified) {
      verifiedStreamerProfile = null;
      verifiedStreamerProfileUid = '';
    }
    renderAuthControls();
    if (vodCommentState) renderVodCommentsContents();
    if (hasInitialVerifiedValue && previousVerifiedValue !== verified) {
      if (verified) {
        $('verificationStatus').textContent = '✅ 관리자가 승인했어요. 인증 상태가 새로고침 없이 반영됐습니다. 본인 팬페이지로 이동할게요.';
        $('verificationNote').hidden = true;
        if ($('streamerVerifyDialog').open) $('streamerVerifyDialog').close();
        showToast('스트리머 인증이 승인됐어요.');
      }
      completeLoginAssistTab();
      if ($('siteShell').classList.contains('is-ready')) loadApp();
    }
    previousVerifiedValue = verified;
    hasInitialVerifiedValue = true;
  }, (error) => console.error('스트리머 인증 상태 구독 실패:', error));

  switchApprovalUnsubscribe = onValue(ref(db, `users/${user.uid}/streamerVerificationSwitchApproval`), (snapshot) => {
    const requestId = snapshot.val() && snapshot.val().requestId;
    if (requestId) handleFanpageStreamerSwitchApproval(user.uid, String(requestId));
  }, (error) => console.error('계정 전환 승인 신호 구독 실패:', error));
  if (vodCommentState) renderVodCommentsContents();
});

function confirmAccountSwitch() {
  const dialog = $('accountSwitchDialog');
  return new Promise((resolve) => {
    const cancelEscape = (event) => { event.preventDefault(); finish(false); };
    const finish = (confirmed) => {
      dialog.close();
      dialog.removeEventListener('cancel', cancelEscape);
      $('cancelAccountSwitch').onclick = null;
      $('confirmAccountSwitch').onclick = null;
      resolve(confirmed);
    };
    dialog.addEventListener('cancel', cancelEscape);
    $('cancelAccountSwitch').onclick = () => finish(false);
    $('confirmAccountSwitch').onclick = () => finish(true);
    showFanPageModal(dialog);
  });
}

function isPopupCancelled(error) {
  return error && ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code);
}

async function loginWithGoogle() {
  const button = $('choiceGoogleLogin');
  button.disabled = true;
  try {
    if (!auth.currentUser) await waitForAuthRestore();
    await linkWithPopup(auth.currentUser, googleProvider);
    await callLinkGoogle();
    markLoginLinked();
    showToast('Google 계정을 연결했어요.');
    completeLoginAssistTab();
  } catch (error) {
    if (error && error.code === 'auth/credential-already-in-use') {
      if (!(await confirmAccountSwitch())) return;
      try {
        await signInWithPopup(auth, googleProvider);
        await callLinkGoogle();
        preserveLoginAssistTabForReload();
        location.reload();
      } catch (switchError) {
        if (!isPopupCancelled(switchError)) showToast(switchError.message || 'Google 계정 전환에 실패했어요.');
      }
    } else if (error && error.code === 'auth/provider-already-linked') {
      showToast('이미 Google 계정이 연결되어 있어요.');
    } else if (!isPopupCancelled(error)) {
      console.error('Google login failed:', error);
      showToast(error.message || 'Google 로그인에 실패했어요.');
    }
  } finally { button.disabled = false; }
}

async function loginWithKakao() {
  const button = $('choiceKakaoLogin');
  button.disabled = true;
  let kakao;
  try {
    kakao = await ensureKakaoSdk();
    if (!kakao.isInitialized()) throw new Error('카카오 로그인을 초기화하지 못했어요.');
  } catch (error) {
    button.disabled = false;
    showToast(error.message || '카카오 로그인을 불러오지 못했어요.');
    return;
  }
  kakao.Auth.login({
    success: async (authObj) => {
      try {
        const result = await callLinkKakao({ kakaoAccessToken: authObj.access_token });
        const action = result.data && result.data.action;
        if (action === 'switch') {
          if (!(await confirmAccountSwitch())) return;
          const signedIn = await signInWithCustomToken(auth, result.data.customToken);
          localStorage.setItem(KAKAO_LINKED_UID_KEY, signedIn.user.uid);
          preserveLoginAssistTabForReload();
          location.reload();
          return;
        }
        if (auth.currentUser && (action === 'linked' || action === 'already-linked')) {
          localStorage.setItem(KAKAO_LINKED_UID_KEY, auth.currentUser.uid);
          markLoginLinked();
          completeLoginAssistTab();
        }
        renderAuthControls();
        if (vodCommentState) renderVodCommentsContents();
        showToast(action === 'already-linked' ? '이미 카카오 계정이 연결되어 있어요.' : '카카오 계정을 연결했어요.');
      } catch (error) {
        console.error('Kakao login failed:', error);
        showToast(error.message || '카카오 로그인에 실패했어요.');
      } finally { button.disabled = false; }
    },
    fail: (error) => {
      button.disabled = false;
      if (!error || error.error !== 'access_denied') showToast('카카오 로그인이 취소되었거나 실패했어요.');
    }
  });
}

async function logout() {
  $('logoutButton').disabled = true;
  try {
    await signOut(auth);
    localStorage.removeItem(KAKAO_LINKED_UID_KEY);
    localStorage.removeItem(OWN_STREAMER_HINT_KEY);
    location.reload();
  } catch (error) {
    showToast(error.message || '로그아웃하지 못했어요.');
    $('logoutButton').disabled = false;
  }
}

function routeId() {
  const match = location.hash.match(/^#\/p\/([a-z0-9_]{2,20})(?:\/[a-z-]{2,24})?$/i);
  return match ? decodeURIComponent(match[1]).toLowerCase() : '';
}
//  2026-12-22 탭 바로가기: #/p/<아이디>/<탭>은 그 팬페이지의 탭을, #/me/<탭>은 누른 사람 본인(인증 스트리머) 팬페이지의 탭을 연다.
//  #/me는 로그인 전이면 로그인 창을 띄우고, 로그인·인증 뒤 본인 페이지가 열릴 때 그 탭으로 이어간다(이 탭 세션에만 기억).
const DEEP_TAB_KEY = 'fanpageDeepTab.v1';
function routeTab() {
  const match = location.hash.match(/^#\/(?:p\/[a-z0-9_]{2,20}|me)\/([a-z-]{2,24})$/i);
  return match ? match[1].toLowerCase() : '';
}
function isMeRoute() { return /^#\/me(?:\/[a-z-]{2,24})?$/i.test(location.hash); }
function rememberDeepTab(tab) { try { if (tab) sessionStorage.setItem(DEEP_TAB_KEY, tab); } catch { /* 무시 */ } }
function takeDeepTab(page) {
  const fromHash = routeTab();
  //  한 번 열고 나면 주소에서 탭을 지운다(다시 그릴 때 사용자가 고른 탭을 덮어쓰지 않게).
  if (fromHash) { const id = routeId(); if (id) history.replaceState(null, '', `#/p/${encodeURIComponent(id)}`); try { sessionStorage.removeItem(DEEP_TAB_KEY); } catch { /* 무시 */ } return fromHash; }
  if (!page || page.isStreamerOwner !== true) return '';
  try { const tab = sessionStorage.getItem(DEEP_TAB_KEY) || ''; sessionStorage.removeItem(DEEP_TAB_KEY); return tab; } catch { return ''; }
}
function waitForAuthRestore() {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      resolve(user);
    }, (error) => {
      unsubscribe();
      reject(error);
    });
  });
}
function ensureAuthReady() {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (!authReadyPromise) {
    authReadyPromise = waitForAuthRestore()
      .then((user) => user || signInAnonymously(auth).then((credential) => credential.user))
      .catch((error) => {
        authReadyPromise = null;
        throw error;
      });
  }
  return authReadyPromise;
}
function goHome() { location.hash = '#/'; }
function goPage(id) { location.hash = `#/p/${encodeURIComponent(id)}`; }
//  sticky: 다음 알림이 올 때까지 남긴다(서버가 늦게 깨어나도 '저장 중' 안내가 먼저 사라지지 않게).
function showToast(message, { sticky = false } = {}) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2600);
}
// SOOP 프로필 이미지는 계정에 따라 stimg 주소가 404인 경우가 있어, 같은 경로의 profile.img 주소를 먼저 시도하고 실패하면 stimg로 대체한다.
const SOOP_LOGO_URL_RE = /^https:\/\/(?:stimg|profile\.img)\.sooplive\.com(\/LOGO\/[A-Za-z0-9]{2}\/[A-Za-z0-9]+\/[A-Za-z0-9]+\.jpg)$/;
function avatarUrlCandidates(url) {
  const raw = String(url || '');
  const match = SOOP_LOGO_URL_RE.exec(raw);
  if (!match) return raw ? [raw] : [];
  return [`https://profile.img.sooplive.com${match[1]}`, `https://stimg.sooplive.com${match[1]}`];
}
function setImage(img, url, nickname) {
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  const queue = avatarUrlCandidates(url);
  img.alt = `${nickname} 프로필`;
  img.addEventListener('error', () => {
    if (queue.length) { img.src = queue.shift(); return; }
    img.removeAttribute('src');
    img.classList.add('avatar-fallback');
  });
  img.src = queue.length ? queue.shift() : '';
}
function streamerCard(streamer, recent = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = recent ? 'recent-card' : 'streamer-card';
  button.addEventListener('click', () => goPage(streamer.id));
  const img = document.createElement('img');
  img.className = 'avatar';
  setImage(img, streamer.avatarUrl, streamer.nickname);
  const copy = document.createElement('span');
  copy.className = 'streamer-card-copy';
  const name = document.createElement('strong');
  name.textContent = streamer.nickname;
  const handle = document.createElement('span');
  handle.textContent = `@${streamer.soopId}`;
  copy.append(name, handle);
  //  미인증 스트리머(2026-12-02): 같은 검색 결과에 함께 나오고, 누르면 공개 기준 확인 후 바로 열린다.
  if (streamer.unverified === true) {
    const badge = document.createElement('small');
    badge.className = 'streamer-card-unverified';
    badge.textContent = '미인증';
    name.append(' ', badge);
  }
  button.append(img, copy);
  if (!recent) {
    const arrow = document.createElement('span');
    arrow.className = 'card-arrow';
    arrow.textContent = '↗';
    button.append(arrow);
  }
  return button;
}
function renderList(container, items, recent = false, emptyText = '검색 결과가 없어요.') {
  container.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = recent ? 'empty-state' : 'search-empty';
    empty.textContent = emptyText;
    container.append(empty);
    return;
  }
  items.forEach((item) => container.append(streamerCard(item, recent)));
}
function renderRegisteredStreamers(streamers) {
  const section = $('registeredStreamersSection');
  const grid = $('registeredStreamersGrid');
  const count = $('registeredStreamersCount');
  const toggle = $('registeredStreamersToggle');
  const unique = new Map();
  (Array.isArray(streamers) ? streamers : []).forEach((streamer) => {
    if (streamer && typeof streamer.id === 'string' && !unique.has(streamer.id)) unique.set(streamer.id, streamer);
  });
  const items = [...unique.values()].sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko'));
  section.classList.toggle('hidden', !items.length);
  count.textContent = `전체 ${items.length.toLocaleString('ko-KR')}명`;
  let expanded = false;
  toggle.classList.toggle('hidden', items.length <= 8);
  toggle.onclick = () => {
    expanded = !expanded;
    renderCards();
  };
  function renderCards() {
    const visibleItems = expanded ? items : items.slice(0, 8);
    grid.replaceChildren(...visibleItems.map((streamer) => streamerCard(streamer, true)));
    toggle.textContent = expanded ? '접기' : `전체 보기 (${items.length})`;
    toggle.setAttribute('aria-expanded', String(expanded));
  }
  renderCards();
}
function formatStatCount(value) {
  return Math.max(0, Math.floor(Number(value) || 0)).toLocaleString('ko-KR');
}
function renderAdminStatsList(streamers) {
  const container = $('adminStatsList');
  const query = $('adminStatsSearch').value.trim().toLocaleLowerCase('ko-KR');
  const allStreamers = Array.isArray(streamers) ? streamers : [];
  const filtered = allStreamers.filter((streamer) =>
    !query || streamer.nickname.toLocaleLowerCase('ko-KR').includes(query)
      || streamer.soopId.toLocaleLowerCase().includes(query));
  container.replaceChildren();
  $('adminStatsStreamerCount').textContent = query
    ? `${filtered.length.toLocaleString('ko-KR')} / ${allStreamers.length.toLocaleString('ko-KR')}명`
    : `${filtered.length.toLocaleString('ko-KR')}명`;
  if (!filtered.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-state admin-stats-empty';
    empty.textContent = query ? '검색 결과가 없어요.' : '집계할 인증 스트리머가 없어요.';
    container.append(empty);
    return;
  }

  for (const streamer of filtered) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'admin-stat-card';
    card.setAttribute('aria-label', `${streamer.nickname} 팬페이지 열기`);
    card.addEventListener('click', () => {
      $('adminStatsDialog').close();
      if (routeId() !== streamer.id) goPage(streamer.id);
    });

    const identity = document.createElement('span'); identity.className = 'admin-stat-identity';
    const avatar = document.createElement('img'); avatar.className = 'avatar';
    setImage(avatar, streamer.avatarUrl, streamer.nickname);
    const name = document.createElement('span'); name.className = 'admin-stat-name';
    const nickname = document.createElement('strong'); nickname.textContent = streamer.nickname;
    const soopId = document.createElement('small'); soopId.textContent = `@${streamer.soopId}`;
    name.append(nickname, soopId); identity.append(avatar, name);

    const metrics = document.createElement('span'); metrics.className = 'admin-stat-metrics';
    [
      ['누적 조회', streamer.totalViews],
      ['최근 7일', streamer.last7Views],
      ['최근 30일', streamer.last30Views],
      ['최근 30일 순방문', streamer.last30DailyUniqueVisitors],
    ].forEach(([label, value]) => {
      const metric = document.createElement('span'); metric.className = 'admin-stat-metric';
      const metricLabel = document.createElement('small'); metricLabel.textContent = label;
      const metricValue = document.createElement('strong'); metricValue.textContent = formatStatCount(value);
      metric.append(metricLabel, metricValue); metrics.append(metric);
    });

    const chart = document.createElement('span');
    chart.className = 'admin-stat-sparkline';
    chart.setAttribute('aria-label', '최근 30일 하루별 조회 추이');
    const daily = Array.isArray(streamer.daily) ? streamer.daily : [];
    const maxViews = Math.max(0, ...daily.map((day) => Number(day.views) || 0));
    daily.forEach((day) => {
      const bar = document.createElement('span');
      const views = Math.max(0, Number(day.views) || 0);
      bar.style.height = `${maxViews ? Math.max(5, views / maxViews * 100) : 5}%`;
      bar.title = `${day.date}: 조회 ${formatStatCount(views)}회 · 순방문 ${formatStatCount(day.uniqueVisitors)}명`;
      chart.append(bar);
    });
    card.append(identity, metrics, chart);
    container.append(card);
  }
}
const ADMIN_DESIGN_USAGE_ROWS = [
  [1, '디자인 1 · 파스텔 만화풍', ''],
  [2, '디자인 2 · 기존 팬페이지', ''],
  [3, '디자인 3 · 손그림 스티커북', '관리자 전용 · 미공개'],
  [4, '디자인 4 · 포토카드 바인더', ''],
  [5, '디자인 5 · 이불 덮어주기', ''],
];
//  디자인별 적용 스트리머 카드. 저장된 값이 없는 스트리머는 기본 디자인(1)으로 세되 "기본"으로 표시한다.
function renderAdminDesignUsage(streamers) {
  const section = $('adminDesignUsage');
  section.replaceChildren();
  const list = Array.isArray(streamers) ? streamers : [];
  const heading = document.createElement('div'); heading.className = 'admin-design-usage-heading';
  const title = document.createElement('strong'); title.id = 'adminDesignUsageTitle'; title.textContent = '디자인별 적용 스트리머';
  const hint = document.createElement('span'); hint.textContent = '인증 스트리머 기준 · 저장된 값이 없으면 기본(디자인 1)';
  heading.append(title, hint); section.append(heading);
  const grid = document.createElement('div'); grid.className = 'admin-design-usage-grid';
  ADMIN_DESIGN_USAGE_ROWS.forEach(([design, label, note]) => {
    const members = list.filter((streamer) => streamer.layoutDesign === design);
    const card = document.createElement('div'); card.className = 'admin-design-usage-card';
    const head = document.createElement('div'); head.className = 'admin-design-usage-card-head';
    const name = document.createElement('strong'); name.textContent = label;
    const count = document.createElement('span'); count.className = 'admin-design-usage-count'; count.textContent = `${formatStatCount(members.length)}명`;
    head.append(name, count); card.append(head);
    if (note) { const noteEl = document.createElement('small'); noteEl.textContent = note; card.append(noteEl); }
    const chips = document.createElement('div'); chips.className = 'admin-design-usage-chips';
    if (!members.length) {
      const empty = document.createElement('small'); empty.className = 'admin-design-usage-empty'; empty.textContent = '적용한 스트리머가 없어요.';
      chips.append(empty);
    }
    const COLLAPSED_COUNT = 12;
    let expanded = members.length <= COLLAPSED_COUNT;
    const chipElements = [];
    members.forEach((streamer, memberIndex) => {
      const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'admin-design-usage-chip';
      chipElements.push(chip);
      chip.textContent = streamer.layoutDesignSaved ? streamer.nickname : `${streamer.nickname} (기본)`;
      chip.setAttribute('aria-label', `${streamer.nickname} 팬페이지 열기`);
      chip.addEventListener('click', () => {
        $('adminStatsDialog').close();
        if (routeId() !== streamer.id) goPage(streamer.id);
      });
      chips.append(chip);
    });
    card.append(chips);
    if (members.length > COLLAPSED_COUNT) {
      // 인원이 많은 디자인(기본값 사용자 다수)은 12명만 먼저 보여 주고 나머지는 펼쳐서 본다.
      const more = document.createElement('button'); more.type = 'button'; more.className = 'admin-design-usage-more';
      const sync = () => {
        chipElements.forEach((chip, index) => { chip.hidden = !expanded && index >= COLLAPSED_COUNT; });
        more.textContent = expanded ? '접기' : `나머지 ${formatStatCount(members.length - COLLAPSED_COUNT)}명 보기`;
        more.setAttribute('aria-expanded', String(expanded));
      };
      more.addEventListener('click', () => { expanded = !expanded; sync(); });
      sync(); card.append(more);
    }
    grid.append(card);
  });
  section.append(grid);
  const unknown = list.filter((streamer) => streamer.layoutDesign == null).length;
  if (unknown) {
    const warn = document.createElement('p'); warn.className = 'admin-design-usage-warning';
    warn.textContent = `디자인을 확인하지 못한 스트리머 ${formatStatCount(unknown)}명은 집계에서 제외했어요.`;
    section.append(warn);
  }
}
function renderAdminStats(data) {
  const totals = data && data.totals ? data.totals : {};
  $('adminStatsSummary').replaceChildren();
  [
    ['인증 스트리머', `${formatStatCount(totals.streamerCount)}명`],
    ['누적 조회', `${formatStatCount(totals.totalViews)}회`],
    ['최근 7일 조회', `${formatStatCount(totals.last7Views)}회`],
    ['최근 30일 조회', `${formatStatCount(totals.last30Views)}회`],
  ].forEach(([label, value]) => {
    const tile = document.createElement('div'); tile.className = 'admin-stats-tile';
    const title = document.createElement('span'); title.textContent = label;
    const count = document.createElement('strong'); count.textContent = value;
    tile.append(title, count); $('adminStatsSummary').append(tile);
  });
  renderAdminDesignUsage(data && data.streamers);
  renderViewerStatsUsage(data && data.viewerStatsUsage);
  renderAdminStatsList(data && data.streamers);
}
function formatViewerStatsBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}
function formatViewerStatsEstimatedUsd(value) {
  const amount = Math.max(0, Number(value) || 0);
  return amount > 0 && amount < 0.0001 ? '<$0.0001' : `~$${amount.toFixed(4)}`;
}
let latestViewerStatsAdminUsage = null;
function renderViewerStatsUsage(usage) {
  const safeUsage = usage && typeof usage === 'object' ? usage : {};
  latestViewerStatsAdminUsage = safeUsage;
  const rangeSelect = $('viewerStatsAdminDataRange');
  const selectedRange = ['today', 'last7', 'last30'].includes(rangeSelect.value) ? rangeSelect.value : 'last30';
  const selectedRangeLabel = { today: '오늘', last7: '최근 7일', last30: '최근 30일' }[selectedRange];
  const totals = safeUsage.totals && typeof safeUsage.totals === 'object' ? safeUsage.totals : {};
  const summary = $('viewerStatsAdminSummary');
  summary.replaceChildren();
  [
    ['오늘 요청', totals.today],
    ['최근 7일', totals.last7],
    ['최근 30일', totals.last30],
  ].forEach(([label, value]) => {
    const tile = document.createElement('div'); tile.className = 'admin-viewer-usage-tile';
    const title = document.createElement('span'); title.textContent = label;
    const count = document.createElement('strong'); count.textContent = `${formatStatCount(value)}회`;
    tile.append(title, count); summary.append(tile);
  });

  const chart = $('viewerStatsAdminChart');
  chart.replaceChildren();
  const daily = Array.isArray(safeUsage.daily) ? safeUsage.daily : [];
  const maxRequests = Math.max(0, ...daily.map((day) => Number(day && day.total) || 0));
  daily.forEach((day) => {
    const total = Math.max(0, Number(day && day.total) || 0);
    const bar = document.createElement('span');
    bar.setAttribute('aria-hidden', 'true');
    bar.title = `${day.date} · 요청 ${formatStatCount(total)}회`;
    bar.style.height = `${maxRequests ? Math.max(5, total / maxRequests * 100) : 3}%`;
    chart.append(bar);
  });

  const actions = safeUsage.actions30 && typeof safeUsage.actions30 === 'object' ? safeUsage.actions30 : {};
  const actionContainer = $('viewerStatsAdminActions');
  actionContainer.replaceChildren();
  [
    ['스트리머 검색', actions.search],
    ['다시보기 목록', actions.vods],
    ['시청자 그래프 분석', actions.stats],
  ].forEach(([label, value]) => {
    const row = document.createElement('div'); row.className = 'admin-viewer-usage-action';
    const title = document.createElement('span'); title.textContent = label;
    const count = document.createElement('strong'); count.textContent = `${formatStatCount(value)}회`;
    row.append(title, count); actionContainer.append(row);
  });

  const dataUsage = safeUsage.dataUsage && typeof safeUsage.dataUsage === 'object' ? safeUsage.dataUsage : {};
  const todayData = dataUsage.today && typeof dataUsage.today === 'object' ? dataUsage.today : {};
  const last7Data = dataUsage.last7 && typeof dataUsage.last7 === 'object' ? dataUsage.last7 : {};
  const last30Data = dataUsage.last30 && typeof dataUsage.last30 === 'object' ? dataUsage.last30 : {};
  const dataByRange = { today: todayData, last7: last7Data, last30: last30Data };
  const selectedData = dataByRange[selectedRange];
  const dataSummary = $('viewerStatsAdminDataSummary');
  dataSummary.replaceChildren();
  [
    ['RTDB 읽기 payload', 'rtdbReadBytes'],
    ['RTDB 쓰기 payload', 'rtdbWriteBytes'],
    ['SOOP API 요청 payload', 'soopRequestBytes'],
    ['SOOP API 응답 payload', 'soopResponseBytes'],
    ['고점체크 응답 payload', 'responseBytes'],
    ['고점체크 요청 payload', 'requestBytes'],
    ['서버 함수 호출', 'calls'],
    ['함수 실행', 'runtimeMs'],
    ['정적 생성 RTDB 읽기', 'staticExportReadBytes'],
    ['정적 파일 생성', 'staticExportRuns'],
  ].forEach(([label, key]) => {
    const tile = document.createElement('div'); tile.className = 'admin-viewer-data-tile';
    const title = document.createElement('span'); title.textContent = label;
    const value = document.createElement('strong');
    const formattedValue = (source) => {
      if (key === 'calls') return `${formatStatCount(source[key])}회`;
      if (key === 'staticExportRuns') return `${formatStatCount(source[key])}회`;
      if (key.endsWith('Ms')) return `${((Number(source[key]) || 0) / 1000 / 60).toFixed(1)}분`;
      return formatViewerStatsBytes(source[key]);
    };
    value.textContent = formattedValue(selectedData);
    const detail = document.createElement('small');
    const otherRanges = selectedRange === 'today'
      ? [['7일', last7Data], ['30일', last30Data]]
      : selectedRange === 'last7'
        ? [['오늘', todayData], ['30일', last30Data]]
        : [['오늘', todayData], ['7일', last7Data]];
    detail.textContent = `${otherRanges[0][0]} ${formattedValue(otherRanges[0][1])} · ${otherRanges[1][0]} ${formattedValue(otherRanges[1][1])}`;
    tile.append(title, value, detail); dataSummary.append(tile);
  });

  const costs = dataUsage.estimatedCostUsd && typeof dataUsage.estimatedCostUsd === 'object'
    ? dataUsage.estimatedCostUsd
    : {};
  const selectedCost = costs[selectedRange] && typeof costs[selectedRange] === 'object' ? costs[selectedRange] : {};
  const costSummary = $('viewerStatsAdminCostSummary');
  costSummary.replaceChildren();
  [
    ['RTDB 다운로드 추정', selectedCost.realtimeDatabaseCost],
    ['Cloud Functions 실행 추정', selectedCost.functionCost],
    ['합계 추정', selectedCost.totalCost],
  ].forEach(([label, amount], index) => {
    const row = document.createElement('div'); row.className = `admin-viewer-data-cost${index === 2 ? ' total' : ''}`;
    const title = document.createElement('span'); title.textContent = label;
    const value = document.createElement('strong'); value.textContent = formatViewerStatsEstimatedUsd(amount);
    row.append(title, value); costSummary.append(row);
  });
  $('viewerStatsAdminDataNote').textContent = dataUsage.startedAt
    ? `${selectedRangeLabel} 데이터 · 계측 시작 ${dataUsage.startedAt} · payload 기준(프로토콜 overhead 제외), 무료 한도·할인 차감 전 USD 추정치입니다. 인터넷 송신·Cloud Tasks·RTDB 저장 비용은 제외합니다. 브라우저의 SOOP 직접 조회와 GitHub Pages 전송은 포함되지 않습니다.`
    : '데이터·비용 계측은 배포 후부터 시작합니다. 최근 30일 요청 건수는 기존 기록을 표시합니다.';

  const tierContainer = $('viewerStatsAdminTiers');
  tierContainer.replaceChildren();
  const tiers = safeUsage.tiers30 && typeof safeUsage.tiers30 === 'object' ? safeUsage.tiers30 : {};
  [
    ['익명', tiers.anonymous],
    ['로그인', tiers.account],
    ['구독', tiers.subscriber],
    ['관리자', tiers.admin],
  ].forEach(([label, counts]) => {
    const tile = document.createElement('div'); tile.className = 'admin-viewer-usage-tier';
    const title = document.createElement('span'); title.textContent = label;
    const count = document.createElement('strong'); count.textContent = `${formatStatCount(counts && counts.total)}회`;
    tile.append(title, count); tierContainer.append(tile);
  });

  const queueContainer = $('viewerStatsAdminQueue');
  queueContainer.replaceChildren();
  const queue = safeUsage.queue30 && typeof safeUsage.queue30 === 'object' ? safeUsage.queue30 : {};
  const queuedByTier = queue.queuedByTier && typeof queue.queuedByTier === 'object' ? queue.queuedByTier : {};
  [
    ['현재 대기', `${formatStatCount(queue.queuedNow)}건`],
    ['등급별 대기', `익명 ${formatStatCount(queuedByTier.anonymous)} · 로그인 ${formatStatCount(queuedByTier.account)} · 구독 ${formatStatCount(queuedByTier.subscriber)} · 관리자 ${formatStatCount(queuedByTier.admin)}`],
    ['대기열 등록', `${formatStatCount(queue.enqueued)}건`],
    ['완료', `${formatStatCount(queue.completed)}건`],
    ['평균 대기', queue.averageWaitMs ? `${(Number(queue.averageWaitMs) / 1000).toFixed(1)}초` : '0초'],
    ['실패', `${formatStatCount(queue.failed)}건`],
    ['취소', `${formatStatCount(queue.cancelled)}건`],
    ['캐시 적중', `${formatStatCount(queue.cacheHits)}회`],
  ].forEach(([label, value]) => {
    const row = document.createElement('div'); row.className = 'admin-viewer-usage-action';
    const title = document.createElement('span'); title.textContent = label;
    const count = document.createElement('strong'); count.textContent = value;
    row.append(title, count); queueContainer.append(row);
  });

  const streamerList = $('viewerStatsAdminStreamerList');
  streamerList.replaceChildren();
  const topStreamers = Array.isArray(safeUsage.topSearchedStreamers) ? safeUsage.topSearchedStreamers : [];
  if (!topStreamers.length) {
    const empty = document.createElement('p');
    empty.className = 'admin-viewer-usage-streamers-empty';
    empty.textContent = '아직 집계된 스트리머 선택이 없어요.';
    streamerList.append(empty);
    return;
  }
  topStreamers.forEach((streamer, index) => {
    const row = document.createElement('div'); row.className = 'admin-viewer-usage-streamer';
    const rank = document.createElement('span'); rank.className = 'admin-viewer-usage-streamer-rank';
    rank.textContent = String(index + 1);
    const identity = document.createElement('span'); identity.className = 'admin-viewer-usage-streamer-identity';
    const soopId = String(streamer.soopId || streamer.id || '').trim();
    const nickname = String(streamer.nickname || soopId).trim();
    const name = document.createElement('strong'); name.textContent = nickname || soopId;
    identity.append(name);
    if (soopId && nickname.toLocaleLowerCase() !== soopId.toLocaleLowerCase()
      && nickname !== `@${soopId}`) {
      const id = document.createElement('small'); id.textContent = `@${soopId}`;
      identity.append(id);
    }
    const count = document.createElement('strong');
    count.className = 'admin-viewer-usage-streamer-count';
    count.textContent = `${formatStatCount(streamer.count)}회`;
    row.append(rank, identity, count); streamerList.append(row);
  });
}
function renderAdminViewerSubscriptionRequests(requests, truncated = false) {
  const container = $('viewerSubscriptionAdminList');
  container.replaceChildren();
  const rows = Array.isArray(requests) ? requests : [];
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'admin-viewer-subscription-empty';
    empty.textContent = '확인 대기 중인 구독 신청이 없습니다.';
    container.append(empty);
  }
  rows.forEach((request) => {
    const row = document.createElement('article');
    row.className = 'admin-viewer-subscription-row';
    const identity = document.createElement('div');
    identity.className = 'admin-viewer-subscription-identity';
    const soopId = String(request.soopId || request.donorSoopId || '').trim();
    const isCommentCodeRequest = request.verificationMethod === 'subscriber-comment-code';
    const nickname = document.createElement('strong');
    nickname.textContent = request.nickname || (soopId ? '닉네임 미확인' : '닉네임 없음');
    const soopIdLabel = document.createElement('small');
    soopIdLabel.textContent = soopId
      ? `${isCommentCodeRequest ? '구독 인증 SOOP 아이디' : '후원 SOOP 아이디'} · @${soopId}`
      : isCommentCodeRequest ? '구독 인증 SOOP 아이디 확인 필요' : 'SOOP 아이디 미입력 · 기존 후원 신청';
    const account = document.createElement('small');
    const uid = String(request.requesterUid || '');
    account.textContent = '계정 UID · ' + (uid.length > 8 ? '…' + uid.slice(-8) : uid);
    const donationStatus = document.createElement('small');
    donationStatus.textContent = isCommentCodeRequest
      ? '구독자 댓글 코드 인증 · SOOP 구독 상태 확인 대기'
      : request.verificationSource === 'soop-donation-notification'
      ? '과거 SOOP 후원 알림 자동 확인 기록'
      : request.donationCompletedAt
        ? '후원 완료 신호 · ' + new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.donationCompletedAt))
        : soopId ? '후원 완료 표시 전 · 관리자 수동 확인 대기' : '후원 정보 없음 · 관리자 수동 확인';
    const requestedAt = document.createElement('small');
    requestedAt.textContent = request.requestedAt
      ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.requestedAt))
      : '신청 시각 없음';
    identity.append(nickname, soopIdLabel, donationStatus, account, requestedAt);

    const actions = document.createElement('div');
    actions.className = 'admin-viewer-subscription-actions';
    const approve = document.createElement('button');
    approve.type = 'button';
    approve.className = 'button button-primary';
    approve.dataset.subscriptionAction = 'approve';
    approve.dataset.requestId = request.requestId;
    const processingAge = Date.now() - (Number(request.processingAt) || 0);
    const processingActive = request.status === 'processing' && processingAge < 2 * 60 * 1000;
    approve.disabled = processingActive;
    approve.textContent = processingActive ? '승인 처리 중…' : request.status === 'processing' ? '승인 재개' : isCommentCodeRequest ? '구독 인증 확인 · 승인' : '후원 확인 · 30일 승인';
    actions.append(approve);
    if (request.status === 'pending') {
      const reject = document.createElement('button');
      reject.type = 'button';
      reject.className = 'button';
      reject.dataset.subscriptionAction = 'reject';
      reject.dataset.requestId = request.requestId;
      reject.textContent = '거절';
      actions.append(reject);
    }
    row.append(identity, actions);
    container.append(row);
  });
  $('viewerSubscriptionAdminStatus').textContent = rows.length
    ? `${formatStatCount(rows.length)}건 대기 중${truncated ? ' · 200건까지만 표시' : ''}. 구독 인증 또는 후원 정보와 SOOP 아이디를 확인한 뒤 처리해 주세요.`
    : '현재 확인 대기 중인 신청이 없습니다.';
}
async function loadAdminViewerSubscriptionRequests() {
  if (!isAdminUser || adminViewerSubscriptionsLoading) return;
  adminViewerSubscriptionsLoading = true;
  $('refreshViewerSubscriptionRequests').disabled = true;
  $('viewerSubscriptionAdminStatus').textContent = '구독 신청을 불러오고 있어요.';
  try {
    const result = await callAdminViewerSubscriptionRequests({ action: 'list' });
    if (!isAdminUser) return;
    renderAdminViewerSubscriptionRequests(result.data && result.data.requests, result.data && result.data.truncated);
  } catch (error) {
    $('viewerSubscriptionAdminStatus').textContent = error.message || '구독 신청을 불러오지 못했어요.';
  } finally {
    adminViewerSubscriptionsLoading = false;
    $('refreshViewerSubscriptionRequests').disabled = false;
  }
}
async function loadAdminStats() {
  if (!isAdminUser || adminStatsLoading) return;
  adminStatsLoading = true;
  $('refreshAdminStats').disabled = true;
  $('refreshAdminStats').textContent = '불러오는 중…';
  $('adminStatsStatus').textContent = '관리자 통계를 불러오고 있어요.';
  try {
    const result = await callAdminStats();
    if (!isAdminUser) return;
    adminStatsData = result.data;
    renderAdminStats(adminStatsData);
    await loadAdminViewerSubscriptionRequests();
    const generatedAt = Number(adminStatsData.generatedAt);
    const generatedAtLabel = Number.isFinite(generatedAt)
      ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(generatedAt))
      : '';
    $('adminStatsStatus').textContent = generatedAtLabel
      ? `최근 집계 ${generatedAtLabel} · 최근 30일 기준${adminStatsData.snapshotStale ? ' · 집계 갱신 지연' : ''}`
      : '최근 30일 기준 집계예요.';
  } catch (error) {
    $('adminStatsStatus').textContent = error.message || '통계를 불러오지 못했어요.';
  } finally {
    adminStatsLoading = false;
    $('refreshAdminStats').disabled = false;
    $('refreshAdminStats').textContent = '↻ 스냅샷 다시 불러오기';
  }
}
function renderAdminDesignFeedback(items) {
  const container = $('adminDesignFeedbackList');
  container.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'admin-design-feedback-empty';
    empty.textContent = '접수된 디자인 문의나 건의가 없어요.';
    container.append(empty);
    return;
  }
  const categories = { design: '디자인 변경 문의', suggestion: '기능 건의', bug: '오류 제보', other: '기타' };
  items.forEach((item) => {
    const article = document.createElement('article');
    article.className = `admin-design-feedback-item${item.status === 'resolved' ? ' is-resolved' : ''}`;
    const heading = document.createElement('div'); heading.className = 'admin-design-feedback-item-heading';
    const title = document.createElement('strong'); title.textContent = item.title || '(제목 없음)';
    const category = document.createElement('span'); category.className = 'admin-design-feedback-category';
    category.textContent = categories[item.category] || '기타';
    heading.append(title, category);
    const content = document.createElement('p'); content.className = 'admin-design-feedback-content'; content.textContent = item.content || '';
    const page = item.streamerNickname
      ? `${item.streamerNickname} 팬페이지${item.streamerId ? ` (@${item.streamerId})` : ''}`
      : '사이트 전체';
    const sender = String(item.senderUid || '');
    const verification = item.senderVerification && typeof item.senderVerification === 'object'
      ? item.senderVerification
      : {};
    const verifiedNickname = String(verification.nickname || '').trim();
    const verifiedSoopId = String(verification.soopId || '').trim();
    const verifiedAt = Number(verification.verifiedAt) || 0;
    const verifiedIdentity = verifiedNickname
      ? `${verifiedNickname}${verifiedSoopId ? ` (@${verifiedSoopId})` : ''}`
      : '확인 불가';
    const meta = document.createElement('p'); meta.className = 'admin-design-feedback-meta';
    meta.textContent = `${item.status === 'resolved' ? '처리 완료 · ' : ''}${page} · 인증 제출자 ${verifiedIdentity}${verifiedAt ? ` · 인증일 ${formatCommentDate(verifiedAt)}` : ''} · ${formatCommentDate(item.createdAt)} · UID ${sender ? `${sender.slice(0, 8)}…` : '확인 불가'}`;
    const actions = document.createElement('div'); actions.className = 'admin-design-feedback-item-actions';
    const statusButton = document.createElement('button'); statusButton.type = 'button'; statusButton.className = 'button';
    statusButton.dataset.designFeedbackAction = 'status'; statusButton.dataset.feedbackId = item.id;
    statusButton.dataset.feedbackStatus = item.status === 'resolved' ? 'open' : 'resolved';
    statusButton.textContent = item.status === 'resolved' ? '미처리로 변경' : '처리 완료';
    const deleteButton = document.createElement('button'); deleteButton.type = 'button'; deleteButton.className = 'button';
    deleteButton.dataset.designFeedbackAction = 'delete'; deleteButton.dataset.feedbackId = item.id;
    deleteButton.textContent = '삭제';
    actions.append(statusButton, deleteButton);
    article.append(heading, content, meta, actions);
    container.append(article);
  });
}
async function loadAdminDesignFeedback() {
  if (!isAdminUser || adminDesignFeedbackLoading) return;
  adminDesignFeedbackLoading = true;
  $('refreshDesignFeedback').disabled = true;
  $('refreshDesignFeedback').textContent = '불러오는 중…';
  $('adminDesignFeedbackStatus').textContent = '접수된 건의를 불러오고 있어요.';
  try {
    const result = await callDesignFeedback({ action: 'list' });
    if (!isAdminUser) return;
    const items = Array.isArray(result.data?.items) ? result.data.items : [];
    renderAdminDesignFeedback(items);
    $('adminDesignFeedbackStatus').textContent = `최근 접수 ${items.length.toLocaleString('ko-KR')}건 · 최대 100건 표시`;
  } catch (error) {
    $('adminDesignFeedbackStatus').textContent = error.message || '건의를 불러오지 못했어요.';
  } finally {
    adminDesignFeedbackLoading = false;
    $('refreshDesignFeedback').disabled = false;
    $('refreshDesignFeedback').textContent = '↻ 건의 새로고침';
  }
}
function renderAdminTamagotchiApplications() {
  const container = $('adminTamagotchiApplicationList');
  if (!container) return;
  container.replaceChildren();
  const filter = $('adminTamagotchiApplicationFilter')?.value || 'all';
  const items = adminTamagotchiApplications.filter((item) => filter === 'all' || item.status === filter);
  if (!items.length) {
    const empty = document.createElement('p'); empty.className = 'admin-tamagotchi-empty';
    empty.textContent = filter === 'pending' ? '검토 대기 중인 신청서가 없어요.' : '표시할 신청서가 없어요.';
    container.append(empty); return;
  }
  const statusLabels = { pending: '검토 대기', approved: '승인', rejected: '보완 요청' };
  items.forEach((item) => {
    const article = document.createElement('article'); article.className = `admin-tamagotchi-item is-${item.status}`;
    const heading = document.createElement('div'); heading.className = 'admin-tamagotchi-item-heading';
    const title = document.createElement('strong'); title.textContent = item.characterName || '(캐릭터 이름 없음)';
    const status = document.createElement('span'); status.className = 'admin-tamagotchi-status'; status.textContent = statusLabels[item.status] || '확인 필요';
    const badges = document.createElement('div'); badges.className = 'admin-tamagotchi-item-badges';
    const requestMode = document.createElement('span'); requestMode.className = 'admin-tamagotchi-mode';
    requestMode.textContent = item.requestMode === 'delegate' ? '개발자 자율 제작' : '기존 신청양식';
    badges.append(requestMode, status);
    heading.append(title, badges);
    const streamer = document.createElement('p'); streamer.className = 'admin-tamagotchi-streamer';
    streamer.textContent = `${item.streamerNickname || '알 수 없는 스트리머'}${item.streamerSoopId ? ` (@${item.streamerSoopId})` : ''} · 신청 ${formatCommentDate(item.createdAt)}`;
    const concept = document.createElement('p'); concept.className = 'admin-tamagotchi-concept'; concept.textContent = item.visualConcept || '';
    const interactions = document.createElement('div'); interactions.className = 'tamagotchi-tag-list';
    (Array.isArray(item.interactionPreferences) ? item.interactionPreferences : []).forEach((key) => {
      const option = TAMAGOTCHI_INTERACTIONS.find(([interactionKey]) => interactionKey === key);
      if (!option) return;
      const tag = document.createElement('span'); tag.textContent = option[1]; interactions.append(tag);
    });
    article.append(heading, streamer, concept, interactions);
    if (item.referenceImageUrl) {
      const reference = document.createElement('a'); reference.className = 'admin-tamagotchi-reference';
      reference.href = item.referenceImageUrl; reference.target = '_blank'; reference.rel = 'noopener noreferrer';
      reference.textContent = '참고 이미지 열기 ↗'; article.append(reference);
    }
    if (item.notes) {
      const notes = document.createElement('p'); notes.className = 'admin-tamagotchi-notes';
      const label = document.createElement('strong'); label.textContent = '추가 요청';
      const text = document.createElement('span'); text.textContent = item.notes;
      notes.append(label, text); article.append(notes);
    }
    if (item.reviewNote) {
      const reviewNote = document.createElement('p'); reviewNote.className = 'admin-tamagotchi-review-note';
      reviewNote.textContent = `검토 메모: ${item.reviewNote}`; article.append(reviewNote);
    }
    if (item.status === 'pending') {
      const actions = document.createElement('div'); actions.className = 'admin-tamagotchi-actions';
      [['approve', '승인'], ['reject', '보완 요청']].forEach(([action, label]) => {
        const button = document.createElement('button'); button.type = 'button';
        button.className = `button${action === 'approve' ? ' button-primary' : ''}`;
        button.dataset.tamagotchiAction = action; button.dataset.streamerId = item.streamerId; button.dataset.applicationId = item.id;
        button.textContent = label; actions.append(button);
      });
      article.append(actions);
    }
    container.append(article);
  });
}
async function loadAdminTamagotchiApplications() {
  if (!isAdminUser || adminTamagotchiApplicationsLoading) return;
  adminTamagotchiApplicationsLoading = true;
  const refresh = $('refreshTamagotchiApplications');
  if (refresh) { refresh.disabled = true; refresh.textContent = '불러오는 중…'; }
  $('adminTamagotchiApplicationStatus').textContent = '신청서를 불러오고 있어요.';
  try {
    const result = await callTamagotchiApplications({ action: 'list' });
    if (!isAdminUser) return;
    adminTamagotchiApplications = Array.isArray(result.data?.items) ? result.data.items : [];
    renderAdminTamagotchiApplications();
    const pending = adminTamagotchiApplications.filter((item) => item.status === 'pending').length;
    $('adminTamagotchiApplicationStatus').textContent = `최근 신청 ${adminTamagotchiApplications.length}건 · 검토 대기 ${pending}건 · 최대 100건 표시`;
  } catch (error) {
    $('adminTamagotchiApplicationStatus').textContent = error.message || '신청서를 불러오지 못했어요.';
  } finally {
    adminTamagotchiApplicationsLoading = false;
    if (refresh) { refresh.disabled = false; refresh.textContent = '↻ 신청 새로고침'; }
  }
}
function openTamagotchiAdminFromDeepLink() {
  if (!isAdminUser || new URLSearchParams(location.search).get('admin') !== 'tamagotchi') return false;
  const currentUrl = new URL(location.href);
  currentUrl.searchParams.delete('admin');
  history.replaceState(null, '', currentUrl.href);
  showFanPageModal($('adminStatsDialog'));
  loadAdminTamagotchiApplications();
  return true;
}
async function waitForPageAssets() {
  const images = [...document.querySelectorAll('#mainContent img')]
    .filter((image) => image.loading !== 'lazy' && image.getBoundingClientRect().top < window.innerHeight);
  const criticalAssets = [
    ...(document.fonts && document.fonts.ready ? [document.fonts.ready.catch(() => undefined)] : []),
    catPawCloseArtwork.decode().catch(() => undefined),
    ...images.map((image) => image.decode().catch(() => undefined)),
  ];
  let timeoutId;
  await Promise.race([
    Promise.all(criticalAssets),
    new Promise((resolve) => { timeoutId = window.setTimeout(resolve, 1800); }),
  ]);
  window.clearTimeout(timeoutId);
}
function setVisibleView(page) {
  if (!page && fanPageQuickNavCleanup) {
    fanPageQuickNavCleanup();
    fanPageQuickNavCleanup = null;
  }
  if (!page) { fanpageBinderCleanup?.(); fanpageBinderCleanup = null; teardownFanpageBlanket(); }
  if (!page && liveStatusTimer) {
    window.clearInterval(liveStatusTimer);
    liveStatusTimer = 0;
  }
  if (!page && stockPriceUnsubscribe) {
    stockPriceUnsubscribe();
    stockPriceUnsubscribe = null;
  }
  if (!page) stockPriceSparklineRequest += 1;
  if (!page) publishFanpageEmoteContext(null);
  document.querySelector('.topbar').classList.remove('topbar-with-banner', 'topbar-account-banner-hidden');
  $('siteShell').classList.remove('has-bottom-banner');
  document.body.classList.remove('fanpage-bottom-banner-active', 'fanpage-tamagotchi-tab');
  $('mainContent').classList.toggle('has-fanpage-view', !!page);
  const pageLayoutDesign = page && [1, 2, 3, 4, 5].includes(Number(page.profile?.layoutDesign))
    ? Number(page.profile.layoutDesign)
    : DEFAULT_FANPAGE_LAYOUT;
  const usesKawaiiLayout = !!page && [1, 3, 5].includes(pageLayoutDesign);
  const usesKawaiiHome = !page;
  $('mainContent').classList.toggle('has-fanpage-layout-one', usesKawaiiLayout);
  $('mainContent').classList.toggle('has-fanpage-home-kawaii', usesKawaiiHome);
  document.body.classList.toggle('fanpage-layout-one-active', !!page && (pageLayoutDesign === 1 || pageLayoutDesign === 5));
  document.body.classList.toggle('fanpage-layout-three-active', !!page && pageLayoutDesign === 3);
  document.body.classList.toggle('fanpage-layout-four-active', !!page && pageLayoutDesign === 4);
  document.body.classList.toggle('fanpage-layout-five-active', !!page && pageLayoutDesign === 5);
  document.body.classList.toggle('fanpage-home-kawaii-active', usesKawaiiHome);
  document.body.classList.toggle('fanpage-theme-sora-active', !!page && String(page.streamer.id || '').toLowerCase() === 'yuhatty');
  $('homeView').classList.toggle('hidden', !!page);
  $('fanPageView').classList.toggle('hidden', !page);
  $('devbar').classList.toggle('hidden', !!page);
  $('brandEyebrow').classList.toggle('hidden', !!page);
  const pageName = page ? `${page.streamer.nickname} 팬페이지` : '스트리머 팬페이지';
  $('brandTitle').textContent = pageName;
  document.title = pageName;
  if (page) { renderFanPage(page); petRoamer.show(page.streamer.id); } else petRoamer.hide();
}
bindFanpageBroadcast({ callBroadcast, loadPublicFile: loadPublicFanPageFile, showToast, live: { get isAdminUser() { return isAdminUser; }, get currentPage() { return currentPage; } },
  onChange: (streamerId) => { const state = liveStatusStateFor(streamerId); state.forceNext = true; state.station = null; loadLiveStatus(streamerId); } });
bindFanpageUpbo({ upboStates, uiCan, createStreamerEditVerificationPrompt, callUpbo, showToast, showFanPageModal, createProfileLinkEditor, callUpboSoop, $, live: { get isAdminUser() { return isAdminUser; }, openSoopLogin: () => openSoopLogin(), soopLoginReady: () => refreshSoopVerifyOption(), get currentPage() { return currentPage; } } });

// 칸 하나를 저장한 뒤 완성도 막대만 바꿔 끼운다(다 채우면 막대를 없앤다).
function refreshProfileCompletion(page) {
  const current = document.querySelector('.profile-completion');
  if (!page.isOwner) { current?.remove(); return; }
  const completion = profileCompletion(page);
  if (completion.filled >= completion.total) { current?.remove(); return; }
  if (current) current.replaceWith(renderProfileCompletion(page, completion));
}
function renderProfileCompletion(page, completion) {
  const box = document.createElement('div'); box.className = 'profile-completion'; box.setAttribute('role', 'note');
  const head = document.createElement('p'); head.className = 'profile-completion-head';
  const strong = document.createElement('strong'); strong.textContent = `프로필 ${completion.filled}/${completion.total} 완성`;
  const missingLabels = completion.missing.map((field) => (field === 'intro' ? '소개' : PROFILE_QUICK_EDIT_FIELDS[field]?.label || field));
  head.append(strong, ` · 남은 항목: ${missingLabels.slice(0, 3).join(', ')}${missingLabels.length > 3 ? ` 외 ${missingLabels.length - 3}개` : ''}`);
  const bar = document.createElement('div'); bar.className = 'profile-completion-bar';
  bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', String(completion.total)); bar.setAttribute('aria-valuenow', String(completion.filled));
  bar.setAttribute('aria-label', '프로필 완성도');
  const fill = document.createElement('span'); fill.style.width = `${Math.round((completion.filled / completion.total) * 100)}%`; bar.append(fill);
  const note = document.createElement('p'); note.className = 'profile-completion-note';
  note.textContent = '"＋" 칸을 누르면 바로 채울 수 있어요. 팬에게는 채운 항목만 보여요.';
  box.append(head, bar, note);
  return box;
}

function profileQuickEditValue(page, field) {
  if (field === 'intro') return String(page.intro || '');
  if (field === 'contents') return Array.isArray(page.profile?.contents) ? page.profile.contents.join(', ') : '';
  return String(page.profile?.[field] || '');
}

function profileQuickEditDisplayValue(page, field) {
  if (field === 'contents') return Array.isArray(page.profile?.contents) ? page.profile.contents.join(' · ') : '';
  return profileQuickEditValue(page, field);
}

//  관리 화면의 빈 칸 문구: 누르면 바로 채울 수 있다는 걸 보여 준다.
function profileEmptyPrompt(field) {
  if (field === 'intro') return '＋ 소개 한 줄 쓰기';
  return `＋ ${PROFILE_QUICK_EDIT_FIELDS[field]?.label || '항목'} 추가`;
}
//  프로필 완성도(관리 화면 막대·시작하기 체크리스트 공용): 소개 + 기본 4칸 + 상세 4칸.
const PROFILE_COMPLETION_FIELDS = ['intro', 'birthday', 'mbti', 'major', 'debutDate', 'fanNickname', 'fandomName', 'contents', 'scheduleText'];
function profileCompletion(page) {
  const missing = PROFILE_COMPLETION_FIELDS.filter((field) => !String(profileQuickEditDisplayValue(page, field) || '').trim());
  return { total: PROFILE_COMPLETION_FIELDS.length, filled: PROFILE_COMPLETION_FIELDS.length - missing.length, missing };
}
function setProfileQuickEditText(target, page, field) {
  const value = profileQuickEditDisplayValue(page, field);
  const valueElement = target.querySelector('.profile-field-value');
  if (valueElement) {
    valueElement.textContent = value || (page.isOwner ? profileEmptyPrompt(field) : '미등록');
  }
  target.classList.toggle('profile-field-empty', !value);
  const fieldLabel = PROFILE_QUICK_EDIT_FIELDS[field].label;
  target.setAttribute('aria-label', page.isOwner
    ? `${fieldLabel}: ${value || '미등록'}. 클릭하여 수정`
    : `${fieldLabel}: ${value || '미등록'}. 스트리머 인증 후 수정할 수 있어요. 클릭하여 인증하기`);
}

//  편집 아이콘 → 스트리머 인증(쪽지). 미인증 팬페이지면 그 스트리머를 미리 골라 둔다.
function openStreamerVerifyFor(page) {
  verifyNoteOnly = !!(page && page.unverified === true);
  showFanPageModal($('streamerVerifyDialog'));
  if (page && page.unverified === true && page.streamer) {
    try { selectVerifyStreamer({ nickname: page.streamer.nickname, soopId: page.streamer.soopId || page.streamer.id, avatarUrl: page.streamer.avatarUrl || '' }); } catch (error) { console.warn(error); }
  }
}
function attachProfileQuickEdit(target, page, field) {
  const canRequestVerification = !page.isOwner && (page.unverified === true || !hasRecognizedFanpageAccount());
  if (!page.isOwner && !canRequestVerification) return;
  target.type = 'button';
  target.classList.add('profile-editable');
  if (canRequestVerification) target.classList.add('profile-verification-prompt');
  target.title = page.isOwner ? '클릭하여 수정' : '스트리머 인증 후 수정할 수 있어요. 클릭하여 인증 신청';
  setProfileQuickEditText(target, page, field);
  target.addEventListener('click', () => {
    if (!page.isOwner) {
      if (page.unverified === true || !hasRecognizedFanpageAccount()) openStreamerVerifyFor(page);
      return;
    }
    openProfileQuickEdit(page, field, target);
  });
}

function shouldShowStreamerVerificationPrompt(page) {
  //  미인증 팬페이지는 누가 보든(관리자·다른 인증 스트리머 포함) 편집 대신 인증 신청 창을 띄운다.
  return !!page && !page.isOwner && (page.unverified === true || !hasRecognizedFanpageAccount());
}

function createStreamerEditVerificationPrompt(page, itemLabel) {
  if (!shouldShowStreamerVerificationPrompt(page)) return null;
  const label = String(itemLabel || '이 항목').trim() || '이 항목';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button streamer-edit-verification-prompt';
  button.setAttribute('aria-label', `${label} 수정: 스트리머 인증하기`);
  button.title = `${label}을(를) 수정하려면 스트리머 인증이 필요해요.`;
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    openStreamerVerifyFor(page);
  });
  return button;
}

function openProfileQuickEdit(page, field, target) {
  const definition = PROFILE_QUICK_EDIT_FIELDS[field];
  if (!page.isOwner || !definition || !target.isConnected) return;
  const form = document.createElement('form');
  form.className = 'profile-inline-editor';
  const editor = definition.multiline ? document.createElement('textarea') : document.createElement('input');
  if (!definition.multiline) editor.type = 'text';
  editor.maxLength = definition.maxLength;
  editor.value = profileQuickEditValue(page, field);
  editor.placeholder = definition.placeholder;
  editor.autocomplete = 'off';
  editor.setAttribute('aria-label', `${definition.label} 수정`);
  if (definition.multiline) editor.rows = field === 'intro' ? 4 : 3;
  const actions = document.createElement('div'); actions.className = 'profile-inline-editor-actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = '저장';
  const status = document.createElement('small'); status.className = 'profile-inline-editor-status';
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  actions.append(cancel, save); form.append(editor, actions, status);

  cancel.addEventListener('click', () => {
    form.replaceWith(target);
    target.focus();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    let value = editor.value.trim();
    if (field === 'contents') {
      value = value.split(',').map((item) => item.trim()).filter(Boolean);
      if (value.length > 8 || value.some((item) => item.length > 20)) {
        status.textContent = '콘텐츠는 최대 8개, 항목마다 20자까지 입력할 수 있어요.';
        return;
      }
    }
    save.disabled = true; cancel.disabled = true; save.textContent = '저장 중…';
    status.textContent = '';
    try {
      const payload = { streamerId: page.streamer.id };
      if (field === 'intro') payload.intro = value;
      else payload.profile = profileForLinkSave(page.profile, field, value);
      const result = await callSave(payload);
      if (!currentPage || currentPage.streamer.id !== page.streamer.id) {
        form.remove();
        return;
      }
      currentPage.intro = result.data.page.intro;
      currentPage.profile = result.data.page.profile;
      page.intro = currentPage.intro;
      page.profile = currentPage.profile;
      setProfileQuickEditText(target, page, field);
      const settingsDialog = $('profileSettingsDialog');
      const settingsInput = settingsDialog?.querySelector(`[name="${field}"]`);
      if (settingsInput) {
        settingsInput.value = field === 'contents'
          ? (page.profile.contents || []).join(', ')
          : (field === 'intro' ? page.intro : (page.profile[field] || ''));
      }
      form.replaceWith(target);
      refreshProfileCompletion(page);
      showToast('수정 내용을 저장했어요.');
    } catch (error) {
      status.textContent = error.message || '수정 내용을 저장하지 못했어요.';
      save.disabled = false; cancel.disabled = false; save.textContent = '저장';
    }
  });

  // 디자인마다 칸 배치(grid-area)가 달라, 편집 칸이 원래 항목 자리에서 열리도록 같은 칸 위치를 물려준다.
  const targetArea = getComputedStyle(target).gridArea;
  if (targetArea && !/^auto(\s*\/\s*auto)*$/.test(targetArea)) form.style.gridArea = targetArea;
  target.replaceWith(form);
  editor.focus();
  if (editor instanceof HTMLInputElement) editor.select();
}

// 첫 화면 큰 버튼: 방송 중이면 방송 입장, 이번 주 남은 방송이 있으면 다음 방송, 아니면 일정 보기.
function nextWeeklyBroadcast(state) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  const today = parseLocalDateKey(`${parts.year}-${parts.month}-${parts.day}`);
  const monday = new Date(today); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  if (!state || state.loading || state.weekStart !== localDateKey(monday)) return null;
  const todayIndex = (today.getDay() + 6) % 7;
  const nowMinutes = Number(parts.hour) * 60 + Number(parts.minute);
  for (let index = todayIndex; index < 7; index += 1) {
    const entry = state.entries && state.entries[index];
    if (!entry || entry.offline || !(entry.time || entry.content)) continue;
    const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(entry.time || '');
    const minutes = match ? Number(match[1]) * 60 + Number(match[2] || 0) : null;
    if (index === todayIndex && minutes !== null && minutes + 60 < nowMinutes) continue;
    const day = index === todayIndex ? '오늘' : (index === todayIndex + 1 ? '내일' : `${'월화수목금토일'[index]}요일`);
    const time = match ? `${match[1]}:${match[2] || '00'}` : '';
    return { label: [day, time].filter(Boolean).join(' ') };
  }
  return null;
}

function weeklyEntriesEmpty(state) {
  return !state || state.loading || !(state.entries || []).some((entry) => entry && (entry.time || entry.content || entry.offline));
}

function fillKawaiiHeroActions(actions) {
  const page = actions._page; const navigate = actions._navigate;
  const live = liveStatusStateFor(page.streamer.id);
  const weekly = weeklyScheduleGraphicStateFor(page.streamer.id);
  const make = (text, primary, onClick) => {
    const button = document.createElement('button'); button.type = 'button';
    button.className = primary ? 'button button-primary' : 'button'; button.textContent = text;
    button.addEventListener('click', onClick); return button;
  };
  let primary;
  let secondary = make('다시보기 보기', false, () => navigate('vodSection'));
  if (live.isLive && live.streamUrl) {
    primary = document.createElement('a'); primary.className = 'button button-primary';
    primary.href = live.streamUrl; primary.target = '_blank'; primary.rel = 'noopener noreferrer';
    primary.textContent = '🔴 지금 방송 보러 가기';
    secondary = make('방송 일정 보기', false, () => navigate('calendarSection'));
  } else {
    const next = nextWeeklyBroadcast(weekly);
    if (next) primary = make(`다음 방송: ${next.label}`, true, () => navigate('calendarSection'));
    else if (page.isOwner && weekly.weekUpdatedAtByStart && weekly.weekStart in weekly.weekUpdatedAtByStart && weeklyEntriesEmpty(weekly)) {
      primary = make('＋ 이번 주 방송 일정 추가하기', true, () => navigate('calendarSection'));
    } else primary = make('방송 일정 보기', true, () => navigate('calendarSection'));
  }
  const focused = actions.contains(document.activeElement) ? [...actions.children].indexOf(document.activeElement) : -1;
  actions.replaceChildren(primary, secondary);
  if (focused >= 0) actions.children[focused]?.focus({ preventScroll: true });
}

function refreshKawaiiHeroActions() {
  const actions = document.getElementById('kawaiiHeroActions');
  if (actions && actions._page && currentPage && actions._page.streamer.id === currentPage.streamer.id) fillKawaiiHeroActions(actions);
}

//  팬캐릭터 이미지 주소(서버와 같은 규칙): SOOP 게시판 이미지(stimg.sooplive.com/NORMAL_BBS/…)만 허용
function fanCharacterImageUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 300) return '';
  try {
    const u = new URL(value.trim());
    if (u.protocol !== 'https:' || u.hostname !== 'stimg.sooplive.com' || u.username || u.password || u.port || u.search || u.hash) return '';
    return /^\/NORMAL_BBS\/\d{1,4}\/\d{1,15}\/[A-Za-z0-9]{1,40}\.(?:png|jpe?g|gif|webp)$/i.test(u.pathname) ? `https://stimg.sooplive.com${u.pathname}` : '';
  } catch (_) { return ''; }
}
function renderKawaiiWelcome(page, onSectionNavigate = (sectionId) => {
  document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}) {
  const hero = document.createElement('section');
  hero.className = 'fanpage-kawaii-hero';
  hero.setAttribute('aria-labelledby', 'kawaiiWelcomeTitle');
  const copy = document.createElement('div'); copy.className = 'fanpage-kawaii-copy';
  const eyebrow = document.createElement('p'); eyebrow.className = 'fanpage-kawaii-eyebrow';
  eyebrow.textContent = 'A COZY LITTLE CORNER FOR FANS';
  const title = document.createElement('h1'); title.id = 'kawaiiWelcomeTitle';
  title.append(document.createTextNode(`오늘도 ${page.streamer.nickname}와`), document.createElement('br'));
  const titleAccent = document.createElement('span'); titleAccent.textContent = '같이 놀아요!'; title.append(titleAccent);
  const description = document.createElement('p'); description.className = 'fanpage-kawaii-description';
  description.textContent = '방송 일정과 다시보기, 팬들의 추억을 한곳에서 만나 보세요.';
  const actions = document.createElement('div'); actions.className = 'fanpage-kawaii-actions';
  actions.id = 'kawaiiHeroActions';
  actions._page = page; actions._navigate = onSectionNavigate;
  fillKawaiiHeroActions(actions);
  copy.append(eyebrow, title, description, actions);

  const mascotWrap = document.createElement('div'); mascotWrap.className = 'fanpage-kawaii-mascot-wrap';
  const halo = document.createElement('span'); halo.className = 'fanpage-kawaii-mascot-halo'; halo.setAttribute('aria-hidden', 'true');
  const mascot = document.createElement('button'); mascot.type = 'button'; mascot.className = 'fanpage-kawaii-mascot';
  const usesDoodleMascot = document.body.classList.contains('fanpage-layout-three-active');
  mascot.classList.toggle('fanpage-doodle-mascot', usesDoodleMascot);
  const fanCharacterUrl = fanCharacterImageUrl(page.profile?.fanCharacterImageUrl);
  mascot.classList.toggle('fanpage-fan-character', !!fanCharacterUrl);
  mascot.setAttribute('aria-label', fanCharacterUrl ? `${page.streamer.nickname} 팬캐릭터 반응 보기` : (usesDoodleMascot ? '스케치북 요정 반응 보기' : '달토끼 캐릭터 표정 바꾸기'));
  mascot.setAttribute('aria-pressed', 'false');
  const idle = document.createElement('img'); idle.className = 'fanpage-kawaii-mascot-idle';
  idle.src = usesDoodleMascot
    ? 'assets/fanpage-doodle/design3-star-lamb-idle.webp'
    : 'assets/fanpage-kawaii/moon-bunny-idle.webp';
  idle.alt = usesDoodleMascot
    ? '별을 든 작은 양 요정'
    : '별 머리핀을 한 작은 크림색 달토끼';
  idle.loading = 'lazy'; idle.decoding = 'async';
  const wink = document.createElement('img'); wink.className = 'fanpage-kawaii-mascot-wink';
  wink.src = usesDoodleMascot
    ? 'assets/fanpage-doodle/design3-star-lamb-hover.webp'
    : 'assets/fanpage-kawaii/moon-bunny-wink.webp';
  wink.alt = ''; wink.setAttribute('aria-hidden', 'true');
  wink.loading = 'lazy'; wink.decoding = 'async';
  if (fanCharacterUrl) {
    //  스트리머가 등록한 팬캐릭터(SOOP 게시판 이미지)로 교체. 불러오지 못하면 기본 마스코트로 되돌린다.
    const defaults = { idle: idle.src, wink: wink.src, alt: idle.alt };
    idle.referrerPolicy = 'no-referrer'; idle.src = fanCharacterUrl; idle.alt = `${page.streamer.nickname} 팬캐릭터`;
    wink.remove();
    idle.addEventListener('error', () => {
      mascot.classList.remove('fanpage-fan-character');
      idle.src = defaults.idle; idle.alt = defaults.alt; wink.src = defaults.wink; mascot.append(wink);
    }, { once: true });
  }
  mascot.append(idle);
  if (!fanCharacterUrl) mascot.append(wink);
  const setMascotMood = (isWinking) => {
    mascot.classList.toggle('is-winking', isWinking);
    mascot.setAttribute('aria-pressed', String(isWinking));
  };
  mascot.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') setMascotMood(true); });
  mascot.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') setMascotMood(false); });
  mascot.addEventListener('focus', () => setMascotMood(true));
  mascot.addEventListener('blur', () => setMascotMood(false));
  mascot.addEventListener('click', () => {
    const hasHover = window.matchMedia('(hover: hover)').matches;
    setMascotMood(hasHover || !mascot.classList.contains('is-winking'));
  });
  mascotWrap.append(halo, mascot);
  const sparkles = document.createElement('span'); sparkles.className = 'fanpage-kawaii-sparkles';
  sparkles.setAttribute('aria-hidden', 'true');
  if (usesDoodleMascot) {
    sparkles.classList.add('fanpage-doodle-floating-doodles');
    const doodleImage = document.createElement('img');
    doodleImage.src = 'assets/fanpage-doodle/design3-hero-floating-doodles.png';
    doodleImage.alt = '';
    doodleImage.decoding = 'async';
    sparkles.append(doodleImage);
  } else {
    sparkles.textContent = '✦  ✧  ♡';
  }
  hero.append(copy, mascotWrap, sparkles);
  return hero;
}

function createCompetitionHistoryId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID().replace(/-/g, '');
  return `event-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function formatCompetitionHistoryDate(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  return match ? `${Number(match[1])}년 ${Number(match[2])}월` : '';
}

bindFanpageRollingPaper({ rollingPaperStates, $, createStreamerEditVerificationPrompt, uiCan, ensureAuthReady, hasRecognizedFanpageAccount, loadPublicFanPageFile, callRollingPaper, showToast, fanFileOrCall, DAY_MS, callGalleryUploadTarget, callGalleryUploadPrepare, callGalleryImageRegister, callGallery, requireFanLoginUi, live: { get currentPage() { return currentPage; } } });

function renderCompetitionHistorySection(page) {
  const section = document.createElement('section');
  section.className = 'competition-history-section content-card';
  section.id = 'competitionHistorySection';

  const heading = document.createElement('div'); heading.className = 'competition-history-heading';
  const headingCopy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'TOURNAMENT RECORD';
  const title = document.createElement('h2'); title.textContent = '대회 이력';
  const subtitle = document.createElement('p'); subtitle.className = 'competition-history-subtitle';
  subtitle.textContent = '함께한 대회와 소중한 성과';
  headingCopy.append(eyebrow, title, subtitle);
  const headingActions = document.createElement('div'); headingActions.className = 'competition-history-heading-actions';
  const count = document.createElement('span'); count.className = 'competition-history-count';
  const add = page.isOwner ? document.createElement('button') : null;
  if (add) {
    add.type = 'button'; add.className = 'button button-primary competition-history-add';
    add.textContent = '+ 대회 이력 추가';
    add.addEventListener('click', () => openCompetitionHistoryDialog(page));
  }
  headingActions.append(count);
  if (add) headingActions.append(add);
  else {
    const addPrompt = createStreamerEditVerificationPrompt(page, '대회 이력');
    if (addPrompt) headingActions.append(addPrompt);
  }
  heading.append(headingCopy, headingActions);

  const list = document.createElement('div'); list.className = 'competition-history-list';
  const entries = (Array.isArray(page.profile?.competitionHistory) ? page.profile.competitionHistory : [])
    .filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.eventName === 'string')
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || a.eventName.localeCompare(b.eventName, 'ko'));
  count.textContent = `${entries.length}개`;
  if (add) {
    add.disabled = entries.length >= 30;
    if (add.disabled) add.title = '대회 이력은 최대 30개까지 등록할 수 있어요.';
  }

  if (!entries.length) {
    const empty = document.createElement('p'); empty.className = 'competition-history-empty';
    empty.textContent = page.isOwner ? '대회 이력을 추가해 팬들과 성과를 나눠 보세요.' : '아직 공개된 대회 이력이 없어요.';
    list.append(empty);
  } else {
    entries.forEach((entry) => {
      const item = document.createElement('article'); item.className = 'competition-history-item';
      const itemHeading = document.createElement('div'); itemHeading.className = 'competition-history-item-heading';
      const copy = document.createElement('div'); copy.className = 'competition-history-item-copy';
      const eventName = document.createElement('h3'); eventName.textContent = entry.eventName;
      const meta = document.createElement('div'); meta.className = 'competition-history-meta';
      const dateText = formatCompetitionHistoryDate(entry.date);
      if (dateText) {
        const date = document.createElement('span'); date.className = 'competition-history-date'; date.textContent = dateText; meta.append(date);
      }
      if (entry.category) {
        const category = document.createElement('span'); category.className = 'competition-history-category'; category.textContent = entry.category; meta.append(category);
      }
      copy.append(eventName);
      if (meta.childElementCount) copy.append(meta);
      itemHeading.append(copy);
      if (entry.result) {
        const result = document.createElement('span'); result.className = 'competition-history-result'; result.textContent = entry.result;
        itemHeading.append(result);
      }
      item.append(itemHeading);
      if (entry.description) {
        const description = document.createElement('p'); description.className = 'competition-history-description';
        description.textContent = entry.description; item.append(description);
      }
      const footer = document.createElement('div'); footer.className = 'competition-history-item-footer';
      if (entry.link) {
        const link = document.createElement('a'); link.className = 'competition-history-link';
        link.href = entry.link; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = '대회 정보 보기 ↗';
        footer.append(link);
      }
      if (page.isOwner) {
        const actions = document.createElement('div'); actions.className = 'competition-history-item-actions';
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'button'; edit.textContent = '수정';
        edit.addEventListener('click', () => openCompetitionHistoryDialog(page, entry));
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button competition-history-delete'; remove.textContent = '삭제';
        remove.addEventListener('click', async () => {
          if (!window.confirm(`“${entry.eventName}” 대회 이력을 삭제할까요?`)) return;
          remove.disabled = true; remove.textContent = '삭제 중…';
          try {
            const nextEntries = entries.filter((candidate) => candidate.id !== entry.id);
            await saveCompetitionHistory(page, nextEntries, '대회 이력을 삭제했어요.');
          } catch (error) {
            showToast(error.message || '대회 이력을 삭제하지 못했어요.');
            remove.disabled = false; remove.textContent = '삭제';
          }
        });
        actions.append(edit, remove); footer.append(actions);
      } else {
        const editPrompt = createStreamerEditVerificationPrompt(page, `${entry.eventName} 대회 이력`);
        if (editPrompt) footer.append(editPrompt);
      }
      if (footer.childElementCount) item.append(footer);
      list.append(item);
    });
  }
  section.append(heading, list);
  return section;
}

function openCompetitionHistoryDialog(page, existingEntry = null) {
  if (!page.isOwner) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog competition-history-dialog';
  dialog.setAttribute('aria-labelledby', 'competitionHistoryEditorTitle');
  const form = document.createElement('form'); form.className = 'account-dialog-card competition-history-form';
  const heading = document.createElement('div'); heading.className = 'profile-editor-heading';
  const title = document.createElement('h2'); title.id = 'competitionHistoryEditorTitle';
  title.textContent = existingEntry ? '대회 이력 수정' : '대회 이력 추가';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button profile-settings-close';
  close.setAttribute('aria-label', '대회 이력 창 닫기'); close.textContent = '×'; close.addEventListener('click', () => dialog.close());
  const isTouchLayout = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  if (isTouchLayout) close.autofocus = true;
  heading.append(title, close);

  const fields = document.createElement('div'); fields.className = 'competition-history-form-grid';
  const makeField = (labelText, name, options = {}) => {
    const label = document.createElement('label'); label.className = `profile-editor-field${options.wide ? ' competition-history-field-wide' : ''}`;
    label.textContent = labelText;
    const input = options.multiline ? document.createElement('textarea') : document.createElement('input');
    input.name = name; input.maxLength = options.maxLength || 100;
    if (options.multiline) { input.rows = 4; input.placeholder = options.placeholder || ''; }
    else { input.type = options.type || 'text'; input.placeholder = options.placeholder || ''; }
    if (options.required) input.required = true;
    input.value = String(existingEntry?.[name] || '');
    label.append(input);
    return label;
  };
  const eventName = makeField('대회명', 'eventName', { required: true, maxLength: 100, placeholder: '예: SOOP 스트리머 리그' });
  const date = makeField('시기', 'date', { type: 'month' });
  const category = makeField('종목 / 대회 종류', 'category', { maxLength: 50, placeholder: '예: 리그 오브 레전드' });
  const result = makeField('성과', 'result', { maxLength: 80, placeholder: '예: 우승, 4강, 참가' });
  const description = makeField('설명', 'description', { multiline: true, wide: true, maxLength: 500, placeholder: '대회에서의 활약이나 팬들에게 전하고 싶은 내용을 적어 주세요.' });
  const link = makeField('대회 정보 링크 (선택)', 'link', { type: 'url', wide: true, maxLength: 500, placeholder: 'https://example.com' });
  fields.append(eventName, date, category, result, description, link);

  const note = document.createElement('p'); note.className = 'competition-history-note';
  note.textContent = '대회 이력은 팬페이지에 공개되며 최대 30개까지 등록할 수 있어요.';
  const status = document.createElement('p'); status.className = 'competition-history-form-status';
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const footer = document.createElement('div'); footer.className = 'profile-editor-footer competition-history-form-footer';
  const hint = document.createElement('small'); hint.textContent = '서버에 안전하게 저장됩니다.';
  const actions = document.createElement('div'); actions.className = 'profile-editor-footer-actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
  cancel.addEventListener('click', () => dialog.close());
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary competition-history-save';
  save.textContent = existingEntry ? '변경 저장' : '대회 이력 추가';
  actions.append(cancel, save); footer.append(hint, actions);
  form.append(heading, fields, note, status, footer);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || save.disabled) return;
    const entry = {
      id: existingEntry?.id || createCompetitionHistoryId(),
      eventName: eventName.querySelector('input').value.trim(),
      date: date.querySelector('input').value,
      category: category.querySelector('input').value.trim(),
      result: result.querySelector('input').value.trim(),
      description: description.querySelector('textarea').value.trim(),
      link: link.querySelector('input').value.trim(),
    };
    const currentEntries = Array.isArray(page.profile?.competitionHistory) ? page.profile.competitionHistory : [];
    const nextEntries = existingEntry
      ? currentEntries.map((candidate) => candidate.id === existingEntry.id ? entry : candidate)
      : [entry, ...currentEntries];
    save.disabled = true; save.textContent = '저장 중…'; save.setAttribute('aria-busy', 'true');
    status.textContent = ''; status.classList.remove('is-error');
    try {
      await saveCompetitionHistory(page, nextEntries);
      dialog.close();
    } catch (error) {
      status.textContent = error.message || '대회 이력을 저장하지 못했어요.';
      status.classList.add('is-error');
    } finally {
      if (save.isConnected) {
        save.disabled = false; save.removeAttribute('aria-busy');
        save.textContent = existingEntry ? '변경 저장' : '대회 이력 추가';
      }
    }
  });
  dialog.append(form);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  showFanPageModal(dialog);
  if (!isTouchLayout) eventName.querySelector('input').focus();
}

async function saveCompetitionHistory(page, entries, successMessage = '대회 이력을 저장했어요.') {
  const result = await callSave({
    streamerId: page.streamer.id,
    profile: profileForLinkSave(page.profile, 'competitionHistory', entries),
  });
  const isCurrentPage = currentPage?.streamer.id === page.streamer.id;
  if (isCurrentPage) {
    currentPage.profile = result.data.page.profile;
    renderFanPage(currentPage);
  } else {
    page.profile = result.data.page.profile;
  }
  showToast(successMessage);
}

//  참여한 서버(2026-11-23): 대회 이력과 같은 모양·저장 경로(profile.serverHistory, 최대 30개).
function serverHistoryEntries(page) {
  return (Array.isArray(page.profile?.serverHistory) ? page.profile.serverHistory : [])
    .filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.serverName === 'string');
}

function formatServerHistoryPeriod(entry) {
  const start = formatCompetitionHistoryDate(entry.startDate);
  const end = formatCompetitionHistoryDate(entry.endDate);
  if (start && end) return start === end ? start : `${start} ~ ${end}`;
  if (start) return `${start} ~ 진행 중`;
  return end ? `~ ${end}` : '';
}

function renderServerHistorySection(page) {
  const section = document.createElement('section');
  section.className = 'competition-history-section server-history-section content-card';
  section.id = 'serverHistorySection';

  const heading = document.createElement('div'); heading.className = 'competition-history-heading';
  const headingCopy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'SERVER RECORD';
  const title = document.createElement('h2'); title.textContent = '참여한 서버';
  const subtitle = document.createElement('p'); subtitle.className = 'competition-history-subtitle';
  subtitle.textContent = '함께한 서버와 맡았던 역할';
  headingCopy.append(eyebrow, title, subtitle);
  const headingActions = document.createElement('div'); headingActions.className = 'competition-history-heading-actions';
  const count = document.createElement('span'); count.className = 'competition-history-count';
  const add = page.isOwner ? document.createElement('button') : null;
  if (add) {
    add.type = 'button'; add.className = 'button button-primary competition-history-add server-history-add';
    add.textContent = '+ 참여한 서버 추가';
    add.title = '참여했거나 참여 중인 서버를 추가해요';
    add.addEventListener('click', () => openServerHistoryDialog(page));
  }
  headingActions.append(count);
  if (add) headingActions.append(add);
  else {
    const addPrompt = createStreamerEditVerificationPrompt(page, '참여한 서버');
    if (addPrompt) headingActions.append(addPrompt);
  }
  heading.append(headingCopy, headingActions);

  const list = document.createElement('div'); list.className = 'competition-history-list';
  //  진행 중(종료 없음) 먼저, 그다음 최근 시작 순.
  const isOngoing = (entry) => Boolean(entry.startDate && !entry.endDate);
  const entries = serverHistoryEntries(page).sort((a, b) => (isOngoing(a) ? 0 : 1) - (isOngoing(b) ? 0 : 1)
    || String(b.startDate || '').localeCompare(String(a.startDate || '')) || a.serverName.localeCompare(b.serverName, 'ko'));
  count.textContent = `${entries.length}개`;
  if (add && entries.length >= 30) { add.disabled = true; add.title = '참여한 서버는 최대 30개까지 등록할 수 있어요.'; }

  if (!entries.length) {
    const empty = document.createElement('p'); empty.className = 'competition-history-empty';
    empty.textContent = page.isOwner ? '참여한 서버를 추가해 팬들에게 활동을 알려 보세요.' : '아직 공개된 참여 서버가 없어요.';
    list.append(empty);
  } else {
    entries.forEach((entry) => {
      const item = document.createElement('article'); item.className = 'competition-history-item';
      const itemHeading = document.createElement('div'); itemHeading.className = 'competition-history-item-heading';
      const copy = document.createElement('div'); copy.className = 'competition-history-item-copy';
      const name = document.createElement('h3'); name.textContent = entry.serverName;
      const meta = document.createElement('div'); meta.className = 'competition-history-meta';
      const period = formatServerHistoryPeriod(entry);
      if (period) { const date = document.createElement('span'); date.className = 'competition-history-date'; date.textContent = period; meta.append(date); }
      if (entry.game) { const game = document.createElement('span'); game.className = 'competition-history-category'; game.textContent = entry.game; meta.append(game); }
      copy.append(name);
      if (meta.childElementCount) copy.append(meta);
      itemHeading.append(copy);
      if (entry.role || isOngoing(entry)) {
        const role = document.createElement('span'); role.className = 'competition-history-result';
        role.textContent = entry.role || '참여 중';
        itemHeading.append(role);
      }
      item.append(itemHeading);
      if (entry.memo) {
        const memo = document.createElement('p'); memo.className = 'competition-history-description';
        memo.textContent = entry.memo; item.append(memo);
      }
      const footer = document.createElement('div'); footer.className = 'competition-history-item-footer';
      if (entry.link) {
        const link = document.createElement('a'); link.className = 'competition-history-link';
        link.href = entry.link; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = '서버 정보 보기 ↗';
        link.title = '서버 소개 페이지를 새 창으로 열어요';
        footer.append(link);
      }
      if (page.isOwner) {
        const actions = document.createElement('div'); actions.className = 'competition-history-item-actions';
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'button'; edit.textContent = '수정';
        edit.title = '이 서버 정보를 고쳐요';
        edit.addEventListener('click', () => openServerHistoryDialog(page, entry));
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button competition-history-delete'; remove.textContent = '삭제';
        remove.title = '이 서버를 목록에서 지워요';
        remove.addEventListener('click', async () => {
          if (!window.confirm(`“${entry.serverName}” 서버를 목록에서 삭제할까요?`)) return;
          remove.disabled = true; remove.textContent = '삭제 중…';
          try {
            await saveServerHistory(page, serverHistoryEntries(page).filter((candidate) => candidate.id !== entry.id), '참여한 서버를 삭제했어요.');
          } catch (error) {
            showToast(error.message || '참여한 서버를 삭제하지 못했어요.');
            remove.disabled = false; remove.textContent = '삭제';
          }
        });
        actions.append(edit, remove); footer.append(actions);
      }
      if (footer.childElementCount) item.append(footer);
      list.append(item);
    });
  }
  section.append(heading, list);
  return section;
}

function openServerHistoryDialog(page, existingEntry = null) {
  if (!page.isOwner) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog competition-history-dialog server-history-dialog';
  dialog.setAttribute('aria-labelledby', 'serverHistoryEditorTitle');
  const form = document.createElement('form'); form.className = 'account-dialog-card competition-history-form';
  const heading = document.createElement('div'); heading.className = 'profile-editor-heading';
  const title = document.createElement('h2'); title.id = 'serverHistoryEditorTitle';
  title.textContent = existingEntry ? '참여한 서버 수정' : '참여한 서버 추가';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button profile-settings-close';
  close.setAttribute('aria-label', '참여한 서버 창 닫기'); close.title = '창 닫기'; close.textContent = '×'; close.addEventListener('click', () => dialog.close());
  const isTouchLayout = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  if (isTouchLayout) close.autofocus = true;
  heading.append(title, close);

  const fields = document.createElement('div'); fields.className = 'competition-history-form-grid';
  const makeField = (labelText, name, options = {}) => {
    const label = document.createElement('label'); label.className = `profile-editor-field${options.wide ? ' competition-history-field-wide' : ''}`;
    label.textContent = labelText;
    const input = options.multiline ? document.createElement('textarea') : document.createElement('input');
    input.name = name; input.maxLength = options.maxLength || 100; input.placeholder = options.placeholder || '';
    if (options.multiline) input.rows = 3; else input.type = options.type || 'text';
    if (options.required) input.required = true;
    input.value = String(existingEntry?.[name] || '');
    label.append(input);
    return { label, input };
  };
  const serverName = makeField('서버명', 'serverName', { required: true, maxLength: 100, wide: true, placeholder: '예: 스트리머 마인크래프트 서버' });
  const game = makeField('게임', 'game', { maxLength: 50, placeholder: '예: GTA5, 마인크래프트' });
  const role = makeField('역할 / 캐릭터', 'role', { maxLength: 50, placeholder: '예: 경찰, 시장, 상인' });
  const startDate = makeField('시작', 'startDate', { type: 'month' });
  const endDate = makeField('종료', 'endDate', { type: 'month' });
  const ongoingLabel = document.createElement('label'); ongoingLabel.className = 'server-history-ongoing competition-history-field-wide';
  const ongoing = document.createElement('input'); ongoing.type = 'checkbox';
  ongoing.checked = existingEntry ? !existingEntry.endDate : true;
  ongoingLabel.title = '아직 참여 중이면 켜 두세요. 종료 시기는 비워져요.';
  ongoingLabel.append(ongoing, document.createTextNode(' 지금도 참여 중'));
  const syncOngoing = () => { endDate.input.disabled = ongoing.checked; if (ongoing.checked) endDate.input.value = ''; };
  ongoing.addEventListener('change', syncOngoing); syncOngoing();
  const memo = makeField('메모', 'memo', { multiline: true, wide: true, maxLength: 200, placeholder: '서버에서의 활동이나 기억에 남는 일을 짧게 적어 주세요.' });
  const link = makeField('서버 정보 링크 (선택)', 'link', { type: 'url', wide: true, maxLength: 500, placeholder: 'https://example.com' });
  fields.append(serverName.label, game.label, role.label, startDate.label, endDate.label, ongoingLabel, memo.label, link.label);

  //  여러 줄로 한 번에 추가(새로 추가할 때만): 한 줄에 서버 하나, "서버명, 게임, 역할" 순서로 쉼표·탭·| 구분.
  const remaining = Math.max(0, 30 - serverHistoryEntries(page).length);
  const bulk = document.createElement('div'); bulk.className = 'server-history-bulk'; bulk.hidden = true;
  const bulkLabel = document.createElement('label'); bulkLabel.className = 'profile-editor-field';
  bulkLabel.textContent = `한 줄에 서버 하나씩 (최대 ${remaining}개)`;
  const bulkInput = document.createElement('textarea'); bulkInput.rows = 7; bulkInput.maxLength = 6000;
  bulkInput.placeholder = '스트리머 GTA 서버, GTA5, 경찰\n마인크래프트 야생 서버, 마인크래프트, 상인\n발로란트 내전 서버';
  bulkLabel.append(bulkInput);
  const bulkHelp = document.createElement('p'); bulkHelp.className = 'server-history-bulk-help';
  bulkHelp.textContent = '“서버명, 게임, 역할” 순서로 적어요. 게임·역할은 빼도 돼요. 기간·메모·링크는 추가한 뒤 하나씩 수정해서 넣을 수 있어요.';
  const bulkCount = document.createElement('p'); bulkCount.className = 'server-history-bulk-count'; bulkCount.setAttribute('aria-live', 'polite');
  bulk.append(bulkLabel, bulkHelp, bulkCount);
  const parseBulk = () => bulkInput.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const [name = '', gameText = '', roleText = ''] = line.split(/\s*[,\t|]\s*/);
    return { serverName: name.slice(0, 100), game: gameText.slice(0, 50), role: roleText.slice(0, 50) };
  }).filter((item) => item.serverName);
  bulkInput.addEventListener('input', () => {
    const n = parseBulk().length;
    bulkCount.textContent = n ? `${n}개 추가 예정${n > remaining ? ` · ${remaining}개까지만 추가할 수 있어요` : ''}` : '';
    bulkCount.classList.toggle('is-error', n > remaining);
  });
  let bulkMode = false;
  const modeToggle = existingEntry ? null : document.createElement('button');
  if (modeToggle) {
    modeToggle.type = 'button'; modeToggle.className = 'button server-history-mode';
    modeToggle.textContent = '여러 줄로 한 번에 추가'; modeToggle.title = '여러 서버를 한 줄에 하나씩 적어 한 번에 추가해요';
    modeToggle.disabled = remaining < 2;
    modeToggle.addEventListener('click', () => {
      bulkMode = !bulkMode;
      fields.hidden = bulkMode; bulk.hidden = !bulkMode;
      serverName.input.required = !bulkMode;
      modeToggle.textContent = bulkMode ? '하나씩 자세히 추가' : '여러 줄로 한 번에 추가';
      modeToggle.title = bulkMode ? '서버 하나를 기간·메모까지 자세히 적어요' : '여러 서버를 한 줄에 하나씩 적어 한 번에 추가해요';
      (bulkMode ? bulkInput : serverName.input).focus();
    });
  }

  const note = document.createElement('p'); note.className = 'competition-history-note';
  note.textContent = '참여한 서버는 팬페이지에 공개되며 최대 30개까지 등록할 수 있어요.';
  const status = document.createElement('p'); status.className = 'competition-history-form-status';
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const footer = document.createElement('div'); footer.className = 'profile-editor-footer competition-history-form-footer';
  const hint = document.createElement('small'); hint.textContent = '서버에 안전하게 저장됩니다.';
  const actions = document.createElement('div'); actions.className = 'profile-editor-footer-actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
  cancel.title = '저장하지 않고 닫아요';
  cancel.addEventListener('click', () => dialog.close());
  const saveLabel = existingEntry ? '변경 저장' : '참여한 서버 추가';
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary competition-history-save';
  save.textContent = saveLabel; save.title = '팬페이지에 저장해요';
  actions.append(cancel, save); footer.append(hint, actions);
  form.append(heading, ...(modeToggle ? [modeToggle] : []), fields, bulk, note, status, footer);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || save.disabled) return;
    if (bulkMode) {
      const items = parseBulk();
      status.textContent = ''; status.classList.remove('is-error');
      const fail = (text) => { status.textContent = text; status.classList.add('is-error'); };
      if (!items.length) return fail('추가할 서버를 한 줄에 하나씩 적어 주세요.');
      if (items.length > remaining) return fail(`지금은 ${remaining}개까지만 더 추가할 수 있어요. 줄 수를 줄여 주세요.`);
      const added = items.map((item) => ({ id: createCompetitionHistoryId(), ...item, startDate: '', endDate: '', link: '', memo: '' }));
      save.disabled = true; save.textContent = '저장 중…'; save.setAttribute('aria-busy', 'true');
      try {
        await saveServerHistory(page, [...added, ...serverHistoryEntries(page)], `참여한 서버 ${added.length}개를 추가했어요.`);
        dialog.close();
      } catch (error) {
        fail(error.message || '참여한 서버를 저장하지 못했어요.');
      } finally {
        if (save.isConnected) { save.disabled = false; save.removeAttribute('aria-busy'); save.textContent = saveLabel; }
      }
      return;
    }
    const entry = {
      id: existingEntry?.id || createCompetitionHistoryId(),
      serverName: serverName.input.value.trim(), game: game.input.value.trim(), role: role.input.value.trim(),
      startDate: startDate.input.value, endDate: ongoing.checked ? '' : endDate.input.value,
      link: link.input.value.trim(), memo: memo.input.value.trim(),
    };
    status.textContent = ''; status.classList.remove('is-error');
    if (entry.startDate && entry.endDate && entry.endDate < entry.startDate) {
      status.textContent = '종료 시기가 시작보다 빨라요.'; status.classList.add('is-error'); return;
    }
    const current = serverHistoryEntries(page);
    const nextEntries = existingEntry ? current.map((candidate) => candidate.id === existingEntry.id ? entry : candidate) : [entry, ...current];
    save.disabled = true; save.textContent = '저장 중…'; save.setAttribute('aria-busy', 'true');
    try {
      await saveServerHistory(page, nextEntries);
      dialog.close();
    } catch (error) {
      status.textContent = error.message || '참여한 서버를 저장하지 못했어요.';
      status.classList.add('is-error');
    } finally {
      if (save.isConnected) { save.disabled = false; save.removeAttribute('aria-busy'); save.textContent = saveLabel; }
    }
  });
  dialog.append(form);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  showFanPageModal(dialog);
  if (!isTouchLayout) serverName.input.focus();
}

async function saveServerHistory(page, entries, successMessage = '참여한 서버를 저장했어요.') {
  const result = await callSave({
    streamerId: page.streamer.id,
    profile: profileForLinkSave(page.profile, 'serverHistory', entries),
  });
  if (currentPage?.streamer.id === page.streamer.id) {
    currentPage.profile = result.data.page.profile;
    renderFanPage(currentPage);
  } else {
    page.profile = result.data.page.profile;
  }
  showToast(successMessage);
}

function renderAffiliatePromoCard() {
  const productUrl = 'https://bitl.bz/4aO8WU';
  const imageUrl = 'https://sitem.ssgcdn.com/49/33/50/item/1000815503349_i1_1200.jpg';
  const card = document.createElement('article');
  card.className = 'affiliate-promo-card';
  card.setAttribute('aria-label', '먼작귀 목쿠션 제휴 상품');

  const adLabel = document.createElement('p');
  adLabel.className = 'affiliate-promo-ad-label';
  adLabel.textContent = '광고 · 제휴';

  const layout = document.createElement('div');
  layout.className = 'affiliate-promo-layout';

  const imageLink = document.createElement('a');
  imageLink.className = 'affiliate-promo-image-link';
  imageLink.href = productUrl;
  imageLink.target = '_blank';
  imageLink.rel = 'noopener noreferrer';
  imageLink.setAttribute('aria-label', '먼작귀 목쿠션 상품 페이지를 새 탭에서 열기');
  const image = document.createElement('img');
  image.src = imageUrl;
  image.alt = '먼작귀 목쿠션 상품';
  image.loading = 'lazy';
  image.decoding = 'async';
  imageLink.append(image);

  const details = document.createElement('div');
  details.className = 'affiliate-promo-details';
  const brand = document.createElement('p');
  brand.className = 'affiliate-promo-brand';
  brand.textContent = 'CHIikAWA PICK';
  const title = document.createElement('h3');
  title.className = 'affiliate-promo-title';
  title.textContent = '먼작귀 목쿠션';
  const description = document.createElement('p');
  description.className = 'affiliate-promo-description';
  description.textContent = '상품 상세 정보와 판매 옵션은 상품 페이지에서 확인해 보세요.';
  const button = document.createElement('a');
  button.className = 'affiliate-promo-button';
  button.href = productUrl;
  button.target = '_blank';
  button.rel = 'noopener noreferrer';
  button.textContent = '상품 보러가기 ↗';
  details.append(brand, title, description, button);
  layout.append(imageLink, details);

  const disclosure = document.createElement('p');
  disclosure.className = 'affiliate-promo-disclosure';
  disclosure.textContent = '이 링크를 통해 구매하면 팬페이지 운영자가 수수료를 받습니다.';
  card.append(adLabel, layout, disclosure);
  return card;
}

const TAMAGOTCHI_INTERACTIONS = [
  ['pet', '쓰다듬기', '캐릭터를 누르거나 쓰다듬으면 표정·반응이 바뀌어요.'],
  ['feed', '먹이 주기', '간식이나 음식을 주고 캐릭터의 반응을 볼 수 있어요.'],
  ['play', '놀아주기', '간단한 놀이를 함께하고 친밀도를 쌓아요.'],
  ['talk', '인사와 대화', '인사하거나 말을 걸면 짧은 대사로 답해요.'],
  ['live', '방송 반응', '방송 시작·종료나 방송 상태에 맞춰 반응해요.'],
  ['idle', '휴식과 수면', '잠시 자리를 비우거나 쉬는 모습을 보여줘요.'],
  ['sound', '소리 효과', '상호작용에 맞는 짧은 효과음을 재생해요.'],
];

function tamagotchiApplicationStateFor(streamerId) {
  const key = String(streamerId || '').trim().toLowerCase();
  let state = tamagotchiApplicationStates.get(key);
  if (!state) {
    state = { loaded: false, loading: false, saving: false, formOpen: false, application: null, profile: null, error: '' };
    tamagotchiApplicationStates.set(key, state);
  }
  return state;
}

function renderTamagotchiApplicationForm(page, state, onChange) {
  const form = document.createElement('form');
  form.className = 'tamagotchi-application-form';
  const heading = document.createElement('h3');
  heading.textContent = state.application ? '신청 내용 수정' : '다마고치 디자인 신청';
  const intro = document.createElement('p');
  intro.className = 'tamagotchi-form-intro';
  intro.textContent = '신청 방식을 선택해 주세요. 신청 내용은 관리자 검토를 위해 서버에 저장됩니다.';

  const requestModeFieldset = document.createElement('fieldset');
  requestModeFieldset.className = 'tamagotchi-request-modes';
  const requestModeLegend = document.createElement('legend'); requestModeLegend.textContent = '신청 방식';
  const requestModeOptions = document.createElement('div'); requestModeOptions.className = 'tamagotchi-request-mode-options';
  const delegatedModeNote = document.createElement('p'); delegatedModeNote.className = 'tamagotchi-delegated-note';
  delegatedModeNote.textContent = '디자인과 상호작용을 모두 개발자가 정해요. 추가 입력 없이 이 선택만으로 신청할 수 있어요.';
  const initialRequestMode = state.application?.requestMode === 'delegate' ? 'delegate' : 'custom';
  const requestModeInputs = [];
  [
    ['custom', '기존 신청양식', '캐릭터 이름, 디자인, 상호작용을 직접 정해요.'],
    ['delegate', '그냥 알아서 만들어 주세요.', '디자인과 상호작용 모두 개발자에게 맡겨요.'],
  ].forEach(([value, titleText, descriptionText]) => {
    const option = document.createElement('label'); option.className = 'tamagotchi-request-mode-option';
    const input = document.createElement('input'); input.type = 'radio'; input.name = 'requestMode'; input.value = value;
    input.checked = initialRequestMode === value;
    const copy = document.createElement('span');
    const title = document.createElement('strong'); title.textContent = titleText;
    const description = document.createElement('small'); description.textContent = descriptionText;
    copy.append(title, description); option.append(input, copy); requestModeOptions.append(option);
    requestModeInputs.push(input);
  });
  requestModeFieldset.append(requestModeLegend, requestModeOptions);

  const characterLabel = document.createElement('label');
  characterLabel.className = 'tamagotchi-field';
  characterLabel.textContent = '캐릭터 이름';
  const characterInput = document.createElement('input');
  characterInput.name = 'characterName'; characterInput.type = 'text'; characterInput.required = true;
  characterInput.maxLength = 24; characterInput.minLength = 2; characterInput.autocomplete = 'off';
  characterInput.placeholder = '예: 유하띠의 작은 구름 친구';
  characterInput.value = state.application?.characterName || '';
  characterLabel.append(characterInput);

  const designLabel = document.createElement('label');
  designLabel.className = 'tamagotchi-field';
  designLabel.textContent = '원하는 디자인';
  const designInput = document.createElement('textarea');
  designInput.name = 'visualConcept'; designInput.required = true; designInput.minLength = 10;
  designInput.maxLength = 800; designInput.rows = 4;
  designInput.placeholder = '외형, 성격, 의상, 표정, 색상처럼 캐릭터를 만들 때 필요한 특징을 적어 주세요.';
  designInput.value = state.application?.visualConcept || '';
  designLabel.append(designInput);

  const customDesignFields = document.createElement('div');
  customDesignFields.className = 'tamagotchi-custom-design-fields';
  customDesignFields.append(characterLabel, designLabel);

  const interactions = document.createElement('fieldset');
  interactions.className = 'tamagotchi-interactions';
  const legend = document.createElement('legend'); legend.textContent = '원하는 상호작용 (하나 이상 선택)';
  const interactionGrid = document.createElement('div'); interactionGrid.className = 'tamagotchi-interaction-options';
  const selectedInteractions = new Set(Array.isArray(state.application?.interactionPreferences) ? state.application.interactionPreferences : []);
  TAMAGOTCHI_INTERACTIONS.forEach(([key, label, description]) => {
    const option = document.createElement('label'); option.className = 'tamagotchi-interaction-option';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.name = 'interactionPreferences'; checkbox.value = key;
    checkbox.checked = selectedInteractions.has(key);
    const copy = document.createElement('span');
    const title = document.createElement('strong'); title.textContent = label;
    const detail = document.createElement('small'); detail.textContent = description;
    copy.append(title, detail); option.append(checkbox, copy); interactionGrid.append(option);
  });
  interactions.append(legend, interactionGrid);
  customDesignFields.append(interactions);

  const referenceLabel = document.createElement('label');
  referenceLabel.className = 'tamagotchi-field';
  referenceLabel.textContent = '참고 이미지 링크 (선택)';
  const referenceInput = document.createElement('input');
  referenceInput.name = 'referenceImageUrl'; referenceInput.type = 'url'; referenceInput.maxLength = 500;
  referenceInput.placeholder = 'https://'; referenceInput.value = state.application?.referenceImageUrl || '';
  referenceLabel.append(referenceInput);

  const notesLabel = document.createElement('label');
  notesLabel.className = 'tamagotchi-field';
  const notesTitle = document.createElement('span'); notesTitle.textContent = '추가 요청 (선택)';
  const notesInput = document.createElement('textarea');
  notesInput.name = 'notes'; notesInput.maxLength = 1000; notesInput.rows = 3;
  notesInput.placeholder = '움직임이나 대사 등 더 전달하고 싶은 내용을 적어 주세요.';
  notesInput.value = state.application?.notes || '';
  notesLabel.append(notesTitle, notesInput);
  customDesignFields.append(referenceLabel, notesLabel);

  const syncRequestMode = () => {
    const mode = requestModeInputs.find((input) => input.checked)?.value || 'custom';
    const isCustom = mode === 'custom';
    customDesignFields.hidden = !isCustom;
    delegatedModeNote.hidden = isCustom;
    characterInput.required = isCustom;
    designInput.required = isCustom;
    requestModeInputs.forEach((input) => input.closest('.tamagotchi-request-mode-option')?.classList.toggle('is-selected', input.checked));
  };
  requestModeInputs.forEach((input) => input.addEventListener('change', syncRequestMode));
  syncRequestMode();

  const status = document.createElement('p'); status.className = 'tamagotchi-form-status';
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const actions = document.createElement('div'); actions.className = 'tamagotchi-form-actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '닫기';
  cancel.addEventListener('click', () => { state.formOpen = false; onChange(); });
  const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'button button-primary';
  submit.textContent = state.application ? '수정해 재신청' : '신청서 보내기';
  actions.append(cancel, submit);
  form.append(heading, intro, requestModeFieldset, delegatedModeNote, customDesignFields, status, actions);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || state.saving) return;
    const requestMode = requestModeInputs.find((input) => input.checked)?.value || 'custom';
    const interactionPreferences = requestMode === 'custom'
      ? [...form.querySelectorAll('input[name="interactionPreferences"]:checked')].map((input) => input.value)
      : [];
    if (requestMode === 'custom' && !interactionPreferences.length) {
      status.textContent = '상호작용을 하나 이상 선택해 주세요.';
      status.classList.add('is-error');
      return;
    }
    state.saving = true; submit.disabled = true; submit.textContent = '신청서를 저장하고 있어요…';
    status.classList.remove('is-error'); status.textContent = '신청서를 안전하게 저장하고 있어요.';
    try {
      await callTamagotchiApplications({
        action: 'submit',
        streamerId: page.streamer.id,
        application: {
          requestMode,
          characterName: requestMode === 'custom' ? characterInput.value.trim() : '',
          visualConcept: requestMode === 'custom' ? designInput.value.trim() : '',
          interactionPreferences,
          referenceImageUrl: requestMode === 'custom' ? referenceInput.value.trim() : '',
          notes: requestMode === 'custom' ? notesInput.value.trim() : '',
        },
      });
      state.saving = false;
      state.formOpen = false;
      await loadTamagotchiApplication(page, page._tamagotchiSection, true);
      showToast('다마고치 신청서를 접수했어요.');
    } catch (error) {
      state.saving = false;
      status.textContent = error.message || '신청서를 보내지 못했어요. 잠시 후 다시 시도해 주세요.';
      status.classList.add('is-error');
      submit.disabled = false; submit.textContent = state.application ? '수정해 재신청' : '신청서 보내기';
    }
  });
  return form;
}

function renderTamagotchiApplication(page, section) {
  const state = tamagotchiApplicationStateFor(page.streamer.id);
  const content = section.querySelector('.tamagotchi-section-content');
  content.replaceChildren();
  const rerender = () => renderTamagotchiApplication(page, section);
  if (state.loading || !state.loaded) {
    const message = document.createElement('p'); message.className = 'tamagotchi-state-message';
    message.classList.add('loading-bar'); message.textContent = '다마고치 신청 상태를 확인하고 있어요.'; content.append(message); return;
  }
  if (state.error) {
    const message = document.createElement('p'); message.className = 'tamagotchi-state-message is-error'; message.textContent = state.error;
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button'; retry.textContent = '다시 불러오기';
    retry.addEventListener('click', () => loadTamagotchiApplication(page, section, true));
    content.append(message, retry); return;
  }

  if (state.stage === 'preparing') {
    //  공개 전: 신청서·승인 카드 대신 준비 중 안내만 보여 준다.
    const notice = document.createElement('div'); notice.className = 'tamagotchi-empty-state tamagotchi-preparing';
    const symbol = document.createElement('span'); symbol.className = 'tamagotchi-placeholder-symbol'; symbol.setAttribute('aria-hidden', 'true'); symbol.textContent = '✦';
    const heading = document.createElement('strong'); heading.textContent = '다마고치 분양소를 준비하고 있어요';
    const message = document.createElement('p'); message.textContent = '곧 통합 상점에서 다마고치를 분양받아 이곳에서 함께 키울 수 있어요. 문을 열면 팬페이지에서 알려 드릴게요.';
    notice.append(symbol, heading, message); content.append(notice); return;
  }
  if (state.adminPreview) {
    const badge = document.createElement('p'); badge.className = 'tamagotchi-admin-preview';
    badge.textContent = `관리자 미리보기 · 공개 전 단계(${state.stage}) · 일반 방문자에게는 "분양소 준비 중" 안내만 보여요.`;
    content.append(badge);
  }
  const profile = state.profile;
  const application = state.application;
  const isOwner = page.isStreamerOwner === true && editUiAllowed(page);
  if (profile) {
    const approved = document.createElement('article'); approved.className = 'tamagotchi-approved-card';
    const symbol = document.createElement('span'); symbol.className = 'tamagotchi-placeholder-symbol'; symbol.setAttribute('aria-hidden', 'true'); symbol.textContent = '✦';
    const title = document.createElement('h3'); title.textContent = profile.characterName || '다마고치 디자인';
    const status = document.createElement('p'); status.className = 'tamagotchi-approved-status'; status.textContent = '디자인 신청이 승인되었어요 · 캐릭터를 준비하고 있어요.';
    const description = document.createElement('p'); description.className = 'tamagotchi-approved-description'; description.textContent = profile.visualConcept || '';
    const interactions = document.createElement('div'); interactions.className = 'tamagotchi-tag-list';
    (Array.isArray(profile.interactionPreferences) ? profile.interactionPreferences : []).forEach((key) => {
      const match = TAMAGOTCHI_INTERACTIONS.find(([interactionKey]) => interactionKey === key);
      if (!match) return;
      const tag = document.createElement('span'); tag.textContent = match[1]; interactions.append(tag);
    });
    approved.append(symbol, status, title, description, interactions); content.append(approved);
    return;
  } else if (!isOwner) {
    const empty = document.createElement('div'); empty.className = 'tamagotchi-empty-state';
    const symbol = document.createElement('span'); symbol.className = 'tamagotchi-placeholder-symbol'; symbol.setAttribute('aria-hidden', 'true'); symbol.textContent = '✦';
    const message = document.createElement('p'); message.textContent = '아직 다마고치가 없어요. 스트리머가 통합 상점 분양소에서 다마고치를 데려오면 이곳에서 함께 돌볼 수 있어요.';
    empty.append(symbol, message);
    const applicationPrompt = createStreamerEditVerificationPrompt(page, '다마고치 디자인 신청');
    if (applicationPrompt) empty.append(applicationPrompt);
    content.append(empty); return;
  }

  if (application?.status === 'pending') {
    const status = document.createElement('div'); status.className = 'tamagotchi-application-status is-pending';
    const title = document.createElement('strong'); title.textContent = '신청서를 검토하고 있어요';
    const requestModeLabel = application.requestMode === 'delegate' ? '개발자 자율 제작' : '기존 신청양식';
    const detail = document.createElement('span'); detail.textContent = `${requestModeLabel} · 신청 캐릭터: ${application.characterName || '이름 미정'} · ${formatCommentDate(application.createdAt)}`;
    status.append(title, detail); content.append(status); return;
  }
  if (application?.status === 'rejected') {
    const status = document.createElement('div'); status.className = 'tamagotchi-application-status is-rejected';
    const title = document.createElement('strong'); title.textContent = '신청 내용을 조금 더 다듬어 주세요';
    const detail = document.createElement('span'); detail.textContent = application.reviewNote || '관리자가 검토한 뒤 재신청을 요청했어요.';
    status.append(title, detail); content.append(status);
  }
  if (state.formOpen) {
    content.append(renderTamagotchiApplicationForm(page, state, rerender));
    return;
  }
  const apply = document.createElement('button'); apply.type = 'button'; apply.className = 'button button-primary tamagotchi-apply-button';
  apply.textContent = application?.status === 'rejected' ? '신청 내용 수정하기' : '내 다마고치 디자인 신청';
  apply.addEventListener('click', () => { state.formOpen = true; rerender(); }); content.append(apply);
}

async function loadTamagotchiApplication(page, section, force = false) {
  if (!page || !section) return;
  const state = tamagotchiApplicationStateFor(page.streamer.id);
  if (state.loading || (state.loaded && !force)) return;
  state.loading = true; state.error = '';
  renderTamagotchiApplication(page, section);
  try {
    const result = await callTamagotchiApplications({ action: 'status', streamerId: page.streamer.id });
    if (currentPage?.streamer.id !== page.streamer.id) return;
    state.application = result.data?.application || null;
    state.profile = result.data?.profile || null;
    state.stage = result.data?.stage || 'preparing';
    state.adminPreview = result.data?.adminPreview === true;
    state.loaded = true;
  } catch (error) {
    state.error = error.message || '다마고치 정보를 불러오지 못했어요.';
  } finally {
    state.loading = false;
    if (currentPage?.streamer.id === page.streamer.id) renderTamagotchiApplication(page, section);
  }
}

function renderTamagotchiSection(page) {
  const section = document.createElement('section'); section.className = 'tamagotchi-section content-card';
  section.id = 'tamagotchiSection';
  //  제목·설명은 탭 머리말(다마고치)에 한 번만 표시한다.
  section.setAttribute('aria-label', '다마고치');
  //  돌봄 화면(3-C). 디자인 신청서는 ✎ 아이콘 버튼 → 대화상자(스트리머·관리자만)
  const careHost = document.createElement('div'); careHost.className = 'tamagotchi-care-host';
  const dialog = document.createElement('dialog'); dialog.className = 'tamagotchi-application-dialog';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'tamagotchi-application-dialog-close'; close.textContent = '✕'; close.setAttribute('aria-label', '닫기');
  close.addEventListener('click', () => dialog.close());
  const applicationSection = document.createElement('div'); applicationSection.className = 'tamagotchi-section-application';
  const content = document.createElement('div'); content.className = 'tamagotchi-section-content';
  applicationSection.append(content); dialog.append(close, applicationSection);
  section.append(careHost, dialog);
  page._tamagotchiSection = applicationSection;
  section._loadCare = () => {
    // 다마고치 디자인 신청은 2026-11-16에 없앴다(신청 화면·조회 호출 없음).
    if (section._care) return;
    section._care = true;
    const canApply = page.isStreamerOwner === true || isAdminUser === true;
    // ?tgpreview=1: 관리자 전용 미리보기(메모리 DB, 운영 저장 없음)
    const preview = isAdminUser === true && new URLSearchParams(location.search).get('tgpreview') === '1';
    Promise.all([
      import('./tamagotchi-care-view.js?v=20261222-adopt2'),
      preview ? import('./tamagotchi-care-preview.js?v=20261202-starter').then((m) => m.createCarePreview(page)) : null,
    ]).then(([{ mountCareView }, mock]) => {
      if (currentPage?.streamer.id !== page.streamer.id) return;
      currentTamagotchiCare?.destroy();
      if (mock) section.prepend(mock.panel(() => currentTamagotchiCare?.reload()));
      currentTamagotchiCare = mountCareView(careHost, {
        page, isAdmin: isAdminUser === true,
        //  분양·돌봄 응답을 돌아다니는 펫도 이어받는다(추가 호출 없음). 관리자 목록에는 테스트 펫이 섞이므로 넘기지 않는다.
        callShop: mock ? mock.callShop : async (data) => {
          const result = await callTamagotchiShop(data);
          if (data.action === 'pets' && !isAdminUser) petRoamer.onPets(data.streamerId, result.data?.pets);
          return result;
        },
        callCare: mock ? mock.callCare : async (data) => {
          const result = await callTamagotchiCare(data);
          petRoamer.onCare(data.streamerId, data.petId, result.data);
          return result;
        },
        canManage: canApply, hasAccount: () => hasRecognizedFanpageAccount(),
        openLogin: () => showFanPageModal($('loginChoiceDialog')),
        openApplication: null,
        callOverlay: mock ? null : callTamagotchiOverlay, // 미리보기(메모리 DB)에서는 오버레이 발급 불가 — overlay.html#demo=1 로 확인
      });
    }).catch((error) => { section._care = false; careHost.textContent = error.message || '다마고치를 불러오지 못했어요.'; });
  };
  renderTamagotchiApplication(page, applicationSection);
  return section;
}

// ---- 인증 스트리머 첫 방문 "팬페이지 시작하기" 체크리스트 ----
// 이미 있는 정보(소개 문구·디자인·노래/게임 목록)로 완료를 판정하고, 나머지는 한 번 열어 보면 완료로 친다.
// 진행 상태는 이 브라우저(localStorage)에만 둔다(서버 저장 없음). 다 하거나 닫으면 다시 보이지 않는다.
const OWNER_CHECKLIST_KEY = 'streamerFanPage.ownerChecklist.v1';
function ownerChecklistStore(streamerId) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(OWNER_CHECKLIST_KEY) || '{}') || {}; } catch { all = {}; }
  const mine = all[streamerId] && typeof all[streamerId] === 'object' ? all[streamerId] : {};
  const save = (next) => { try { all[streamerId] = next; localStorage.setItem(OWNER_CHECKLIST_KEY, JSON.stringify(all)); } catch { /* 저장 불가 브라우저는 매번 보임 */ } };
  return { get: () => ({ ...mine }), set: (patch) => { Object.assign(mine, patch); save(mine); } };
}
//  탭 사용법 영상(2026-11-27, SOOP 다시보기 · 관리자 방송국): 보는 사람(스트리머 편집/팬)에 맞는 영상만 고른다.
const TUTORIAL_VODS = {
  'rolling-paper:owner': '213794035', 'rolling-paper:viewer': '213794037', 'tamagotchi:owner': '215037893',
  'home:owner': '213794041', 'activity:owner': '213794043', 'intro:owner': '213794045', 'content:owner': '213794047',
  'video-library:owner': '213794049', 'memories:owner': '213794051', 'comment-up:owner': '213794053',
  'qna:owner': '215280965', 'qna:viewer': '215280957', 'upbo:owner': '215630525',
};
function fanpageTabTutorialVideo(page, tabKey, title) {
  const ownerEditing = page.isOwner === true && editUiAllowed(page);
  let id = '';
  if (tabKey === 'rolling-paper') id = page.isStreamerOwner ? 'rolling-paper:owner' : 'rolling-paper:viewer';
  else if (tabKey === 'qna') id = page.canManage ? 'qna:owner' : 'qna:viewer';
  else if (tabKey === 'upbo' && page.isOwner === true) id = 'upbo:owner';
  else if (tabKey === 'tamagotchi' && page.isStreamerOwner) id = 'tamagotchi:owner';
  else if ((tabKey === 'home' || tabKey === 'schedule') && ownerEditing) id = 'home:owner';
  else if (['activity', 'intro', 'content', 'video-library', 'memories'].includes(tabKey) && ownerEditing) id = `${tabKey}:owner`;
  else if (tabKey === 'comment-up' && page.isOwner) id = 'comment-up:owner';
  const vodId = TUTORIAL_VODS[id];
  return vodId ? { id, vodId, title: title || '이 탭' } : null;
}

function renderOwnerChecklist(page, selectTab) {
  if (page.isStreamerOwner !== true || !editUiAllowed(page)) return null;
  const sid = String(page.streamer.id || '').toLowerCase();
  const store = ownerChecklistStore(sid);
  if (store.get().dismissed) return null;
  const goTo = (sectionId) => {
    const target = document.getElementById(sectionId);
    if (document.getElementById('fanPageView')?._binder?.reveal(target)) return;
    const panel = target?.closest('[role="tabpanel"]');
    const key = panel?.id?.replace(/^fanpagePanel-/, '');
    if (key) selectTab(key);
    requestAnimationFrame(() => target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
  };
  const items = [
    { id: 'profile', label: '프로필 채우기', get hint() { const c = profileCompletion(page); return c.filled < c.total ? `소개·생일·방송 시간 등 ${c.filled}/${c.total}칸 채웠어요. 팬에게는 채운 칸만 보여요.` : '프로필을 모두 채웠어요.'; }, done: () => { const c = profileCompletion(page); return c.filled === c.total; }, open: () => goTo('profileBoard') },
    { id: 'design', label: '페이지 디자인 고르기', hint: '디자인 1~5 중 마음에 드는 모양으로.', done: () => [1, 2, 3, 4, 5].includes(Number(page.profile?.layoutDesign)), open: () => { const b = document.getElementById('layoutDesignButton'); if (b) b.click(); else goTo('profileBoard'); } },
    { id: 'schedule', label: '이번 주 방송 일정 올리기', hint: '홈 탭의 주간 일정표에서 편집해요.', open: () => goTo('calendarSection') },
    { id: 'songs', label: '노래·플레이한 게임 추가', hint: '콘텐츠 탭에서 YouTube·게임 링크로 추가해요.', done: () => (Array.isArray(page.songbook) && page.songbook.length > 0) || (Array.isArray(page.playedGames) && page.playedGames.length > 0), open: () => goTo('songbookSection') },
    { id: 'tamagotchi', label: '다마고치 둘러보기', hint: '분양받으면 팬들과 함께 돌보고 방송 화면에도 띄울 수 있어요.', open: () => goTo('tamagotchiSection') },
  ];
  const box = document.createElement('section'); box.className = 'owner-checklist content-card'; box.id = 'ownerChecklist';
  box.setAttribute('aria-labelledby', 'ownerChecklistTitle');
  const head = document.createElement('div'); head.className = 'owner-checklist-head';
  const title = document.createElement('h2'); title.id = 'ownerChecklistTitle'; title.textContent = '팬페이지 시작하기';
  const progress = document.createElement('span'); progress.className = 'owner-checklist-progress';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'owner-checklist-close'; close.textContent = '✕'; close.setAttribute('aria-label', '시작하기 안내 닫기');
  close.addEventListener('click', () => { store.set({ dismissed: true }); box.remove(); });
  head.append(title, progress, close);
  const list = document.createElement('ol'); list.className = 'owner-checklist-list';
  const render = () => {
    const seen = store.get();
    list.replaceChildren();
    let doneCount = 0;
    items.forEach((item) => {
      const done = (item.done ? item.done() : false) || seen[item.id] === true;
      if (done) doneCount += 1;
      const li = document.createElement('li'); li.className = `owner-checklist-item${done ? ' is-done' : ''}`;
      const mark = document.createElement('span'); mark.className = 'owner-checklist-mark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = done ? '✓' : '';
      const copy = document.createElement('div'); copy.className = 'owner-checklist-copy';
      const label = document.createElement('strong'); label.textContent = item.label;
      const hint = document.createElement('span'); hint.textContent = item.hint;
      copy.append(label, hint);
      const go = document.createElement('button'); go.type = 'button'; go.className = 'button owner-checklist-go'; go.textContent = done ? '다시 보기' : '하러 가기';
      go.setAttribute('aria-label', `${item.label} ${done ? '다시 보기' : '하러 가기'}`);
      go.addEventListener('click', () => { if (!item.done) store.set({ [item.id]: true }); item.open(); render(); });
      li.append(mark, copy, go); list.append(li);
    });
    progress.textContent = `${doneCount} / ${items.length}`;
    if (doneCount === items.length) { store.set({ dismissed: true }); box.classList.add('is-complete'); }
  };
  render();
  box.append(head, list);
  return box;
}

//  ---- 유료 디자인 이용권(디자인 3·4 각각 영구제, 30캐시) 공용 도우미 ----
bindFanpageDesignPass({ publishFanpageEmoteContext, renderFanPage, showToast, callDesignPass, showFanPageModal, DEFAULT_FANPAGE_LAYOUT, callSave, profileForLinkSave, writePageCache, publicPageCopy, $, live: { get isAdminUser() { return isAdminUser; }, get currentPage() { return currentPage; } } });
// ---- 디자인 4(포토카드 바인더): 대문 아래 "우리들의 포카 바인더" 바로가기 ----
// 팬 활동 칸 5곳으로 가는 포토카드. 숫자는 따로 불러오지 않는다(서버 호출 없음).
function renderFanpageBinderPhotocards(page, onOpen) {
  const wrap = document.createElement('section'); wrap.className = 'fanpage-binder-photocards';
  wrap.setAttribute('aria-labelledby', 'fanpageBinderPhotocardsTitle');
  const head = document.createElement('header'); head.className = 'fanpage-binder-photocards-head';
  const tag = document.createElement('p'); tag.className = 'fanpage-binder-tape'; tag.textContent = 'fan zone';
  const title = document.createElement('h2'); title.id = 'fanpageBinderPhotocardsTitle'; title.textContent = '우리들의 포카 바인더';
  const note = document.createElement('p'); note.textContent = '포토카드를 누르면 그 칸으로 넘겨 드려요.';
  head.append(tag, title, note);
  const sheet = document.createElement('div'); sheet.className = 'fanpage-binder-sheet';
  [
    ['rolling-paper', null, '롤링페이퍼', '응원 메시지 남기기'],
    ['memories', null, '기억의 순간', '기념 다시보기'],
    ['activity', '#fanGallerySection', '팬 갤러리', '팬아트 보러 가기'],
    ['content', '.songbook-section', '노래책', '부른 노래 모음'],
    ['upbo', '.upbo-section', '업보·룰렛', '진행 현황과 확률'],
  ].forEach(([key, selector, name, desc], index) => {
    const sleeve = document.createElement('div'); sleeve.className = 'fanpage-binder-sleeve';
    sleeve.style.setProperty('--card-index', index);
    const card = document.createElement('button'); card.type = 'button'; card.className = 'fanpage-binder-card';
    const strong = document.createElement('strong'); strong.textContent = name;
    const small = document.createElement('span'); small.textContent = desc;
    card.append(strong, small);
    card.addEventListener('click', () => onOpen(key, selector));
    sleeve.append(card); sheet.append(sleeve);
  });
  wrap.append(head, sheet);
  return wrap;
}

// ---- 디자인 4(포토카드 바인더): 탭 넘김 ----
// 탭 패널을 한 줄로 이어 붙여, 지금 탭을 끝까지 읽으면 잠깐 멈췄다가 다음 탭이 오른쪽에서 밀려 들어와 덮는다.
// 창 스크롤 기준(프레임 수와 무관)이며 서버 호출은 하지 않는다. 데이터는 보고 있는 탭과 바로 다음 탭만 불러온다(onCurrent·onPrefetch).
// 자리 잡은 탭은 transform 없이 top으로만 옮겨 탭 안의 고정 위치 요소·포커스가 그대로 동작하게 한다.
let fanpageBinderCleanup = null;
function isFanpageBinderLayout(view) { return !!view && view.classList.contains('fanpage-layout-4'); }
function setupFanpageBinder(view, { tabNav, panels, labels, onCurrent, onPrefetch }) {
  fanpageBinderCleanup?.(); fanpageBinderCleanup = null;
  if (!panels.length) return null;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const box = document.createElement('div'); box.className = 'fanpage-binder';
  const stage = document.createElement('div'); stage.className = 'fanpage-binder-stage';
  panels[0].before(box); box.append(stage);
  panels.forEach((panel, index) => { panel.hidden = false; panel.classList.add('fanpage-binder-page'); panel.style.setProperty('--binder-index', index); stage.append(panel); });
  const rail = document.createElement('nav'); rail.className = 'fanpage-binder-index'; rail.setAttribute('aria-label', '바인더 인덱스');
  const railButtons = panels.map((panel, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'fanpage-binder-index-tab';
    button.textContent = labels[index]; button.dataset.binderIndex = String(index);
    button.addEventListener('click', () => goTo(index));
    rail.append(button); return button;
  });
  stage.append(rail);
  const HOLD = 0.28; // 탭 사이 멈춤 길이(보이는 높이 대비)
  let top = 0, visible = 0, hold = 0, slide = 0, start = 0, reads = [], segs = [], current = -1, prefetched = new Set(), frame = 0;
  const isMobile = () => window.matchMedia('(max-width: 760px)').matches;
  function fit() {
    top = isMobile() && tabNav ? tabNav.getBoundingClientRect().height : 0;
    visible = Math.max(320, window.innerHeight - top);
    hold = Math.round(visible * HOLD); slide = Math.round(Math.min(window.innerWidth, 1200) * 0.8) + hold * 2;
    stage.style.top = `${top}px`; stage.style.height = `${visible}px`;
    let pos = 0; reads = []; segs = [];
    panels.forEach((panel, index) => {
      segs.push(pos);
      const read = Math.max(0, panel.offsetHeight - visible); reads.push(read); pos += read;
      if (index < panels.length - 1) pos += slide;
    });
    box.style.height = `${pos + visible}px`;
    start = box.getBoundingClientRect().top + window.scrollY - top;
    draw();
  }
  //  대문·배너 높이가 바뀌면(이미지 늦게 그려짐 등) 시작 위치를 다시 잰다. 매 프레임 재지 않는다.
  const refit = () => { if (!frame) frame = window.requestAnimationFrame(fit); };
  function setCurrent(index) {
    if (index === current) return;
    current = index;
    railButtons.forEach((button, i) => { button.classList.toggle('is-current', i === index); if (i === index) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
    onCurrent?.(index);
  }
  function prefetch(index) {
    if (index < 0 || index >= panels.length || prefetched.has(index)) return;
    prefetched.add(index); onPrefetch?.(index);
  }
  //  움직이는 동안은 합성만 쓰는 transform·opacity로 그리고(레이아웃·필터 없음), 스크롤이 멈추면 지금 탭을 top으로 되돌려
  //  탭 안의 고정 위치 요소·포커스가 그대로 동작하게 한다. 같은 값은 다시 쓰지 않는다.
  const lastStyle = new Map();
  const put = (panel, key, value) => {
    let rec = lastStyle.get(panel); if (!rec) { rec = {}; lastStyle.set(panel, rec); }
    if (rec[key] === value) return; rec[key] = value;
    if (key === 'shade') panel.style.setProperty('--binder-shade', value); else panel.style[key] = value;
  };
  let settled = true, idleTimer = 0;
  function draw() {
    frame = 0;
    const y = Math.max(0, window.scrollY - start);
    let cur = panels.length - 1, off = reads[cur] || 0, next = -1, progress = 0, pos = 0;
    for (let i = 0; i < panels.length; i += 1) {
      if (y < pos + reads[i]) { cur = i; off = y - pos; break; }
      pos += reads[i];
      if (i < panels.length - 1 && y < pos + slide) {
        cur = i; off = reads[i]; next = i + 1;
        progress = Math.min(1, Math.max(0, (y - pos - hold) / (slide - hold * 2)));
        progress = progress < 0.5 ? 2 * progress * progress : 1 - ((-2 * progress + 2) ** 2) / 2;
        break;
      }
      pos += slide;
    }
    const still = reduceMotion.matches;
    const sliding = next >= 0 && progress > 0;
    panels.forEach((panel, i) => {
      if (i === cur) {
        put(panel, 'visibility', 'visible'); put(panel, 'zIndex', '1');
        if (settled) { put(panel, 'top', `${-off}px`); put(panel, 'transform', ''); }
        else { put(panel, 'top', '0px'); put(panel, 'transform', `translate3d(0,${-off}px,0)`); }
        put(panel, 'shade', sliding ? (progress * 0.14).toFixed(3) : '0');
      } else if (i === next && sliding) {
        put(panel, 'visibility', 'visible'); put(panel, 'zIndex', '2'); put(panel, 'top', '0px'); put(panel, 'shade', '0');
        put(panel, 'transform', `translate3d(${((1 - progress) * 105).toFixed(2)}%,0,0)${still ? '' : ` rotate(${((1 - progress) * 2).toFixed(2)}deg)`}`);
      } else {
        put(panel, 'visibility', 'hidden'); put(panel, 'zIndex', '0'); put(panel, 'transform', ''); put(panel, 'shade', '0');
      }
    });
    box.classList.toggle('is-sliding', sliding);
    setCurrent(next >= 0 && progress > 0.5 ? next : cur);
    prefetch(current);
    // 지금 탭의 남은 읽을 거리가 화면 한 장 이하로 줄면 다음 탭을 미리 불러 둔다(넘길 때 끊기지 않게).
    if (next >= 0 || reads[cur] - off < visible) prefetch(cur + 1);
  }
  const onScroll = () => {
    if (settled) { settled = false; }
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => { settled = true; schedule(); }, 140);
    schedule();
  };
  const schedule = () => { if (!frame) frame = window.requestAnimationFrame(draw); };
  function scrollToY(target) {
    window.scrollTo({ top: Math.max(0, Math.ceil(target) + 1), behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }
  function goTo(index) {
    if (index < 0 || index >= panels.length) return;
    prefetch(index); fit(); scrollToY(start + segs[index]);
  }
  function reveal(element) {
    const panel = element?.closest?.('.fanpage-binder-page');
    const index = panels.indexOf(panel);
    if (index < 0) return false;
    prefetch(index); fit();
    const inner = element.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    scrollToY(start + segs[index] + Math.min(reads[index], Math.max(0, inner - 16)));
    return true;
  }
  // 키보드로 화면 밖 칸에 들어가면 그 칸이 보이게 옮긴다.
  const onFocusIn = (event) => {
    const panel = event.target.closest?.('.fanpage-binder-page');
    if (!panel || event.target.closest('dialog')) return;
    const rect = event.target.getBoundingClientRect();
    if (panel.style.visibility === 'hidden' || rect.bottom > window.innerHeight || rect.top < top) reveal(event.target);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', fit);
  stage.addEventListener('focusin', onFocusIn);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refit) : null;
  panels.forEach((panel) => observer?.observe(panel));
  observer?.observe(view);
  fit();
  const api = { goTo, reveal, fit, indexOf: (panel) => panels.indexOf(panel) };
  view._binder = api;
  fanpageBinderCleanup = () => {
    window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', fit);
    window.clearTimeout(idleTimer);
    stage.removeEventListener('focusin', onFocusIn); observer?.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
    if (view._binder === api) view._binder = null;
  };
  return api;
}

//  디자인 3: 탭 안 항목 카드는 화면에 들어올 때 부드럽게 나타난다. 처음 렌더한 카드만 표시(data-reveal)하므로
//  나중에 새로 그려진 카드는 바로 보인다(깜빡임 없음). 한 번 나타나면 관찰을 끝낸다. 동작 줄이기·IO 미지원이면 생략.
let fanpageScrollRevealObserver = null;
function setupFanpageScrollReveal(panels) {
  fanpageScrollRevealObserver?.disconnect(); fanpageScrollRevealObserver = null;
  if (typeof IntersectionObserver !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const groups = '.fanpage-home-columns, .fanpage-home-main-column, .fanpage-home-side-column, .fanpage-tab-columns, .fanpage-tab-column';
  const flatten = (element) => (element.matches(groups) ? [...element.children].flatMap(flatten) : [element]);
  const items = [...panels].flatMap((panel) => [...panel.querySelectorAll(':scope > .fanpage-tab-panel-grid > *')].flatMap(flatten));
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      const item = entry.target; item.dataset.reveal = 'shown';
      setTimeout(() => { if (item.dataset.reveal === 'shown') delete item.dataset.reveal; }, 650); // 끝나면 표시를 지워 카드 원래 전환 효과로 돌려 놓는다
    });
  }, { rootMargin: '0px 0px -16% 0px', threshold: 0.01 });
  items.forEach((item) => { if (item.tagName === 'DIALOG') return; item.dataset.reveal = 'pending'; observer.observe(item); });
  fanpageScrollRevealObserver = observer;
}
function renderFanPage(page, options = {}) {
  if (liveStatusTimer) window.clearInterval(liveStatusTimer);
  liveStatusTimer = 0;
  if (fanPageQuickNavCleanup) {
    fanPageQuickNavCleanup();
    fanPageQuickNavCleanup = null;
  }
  fanpageBinderCleanup?.(); fanpageBinderCleanup = null; teardownFanpageBlanket();
  if (stockPriceUnsubscribe) {
    stockPriceUnsubscribe();
    stockPriceUnsubscribe = null;
  }
  $('calendarSection')?._cleanupWeeklyScheduleViewport?.();
  stockPriceSparklineRequest += 1;
  if (designPreview && designPreview.streamerId !== String(page.streamer.id)) stopDesignPreview();
  //  관리자 점검용(2026-12-07): ?designcheck=1~5 이면 저장하지 않고 이 화면에서만 그 디자인으로 그린다(메모리 값만 바꿈).
  const designCheck = isAdminUser === true ? Number(new URLSearchParams(location.search).get('designcheck')) : 0;
  if ([1, 2, 3, 4, 5].includes(designCheck) && page.profile) page.profile.layoutDesign = designCheck;
  currentPage = page;
  publishFanpageEmoteContext(page);
  const view = $('fanPageView');
  const streamerIdForTabs = String(page.streamer.id || '').trim().toLowerCase();
  const previousTabStreamerId = view.dataset.fanpageTabStreamerId || '';
  const deepTab = takeDeepTab(page);
  const preferredTab = deepTab || (previousTabStreamerId === streamerIdForTabs ? view.dataset.fanpageActiveTab : 'home');
  view.dataset.fanpageTabStreamerId = streamerIdForTabs;
  view.classList.remove('has-top-banner', 'has-bottom-banner', 'fanpage-layout-1', 'fanpage-layout-2', 'fanpage-layout-3', 'fanpage-layout-4', 'fanpage-layout-5');
  view.classList.remove('has-account-top-banner');
  document.querySelector('.topbar').classList.remove('topbar-with-banner', 'topbar-account-banner-hidden');
  $('siteShell').classList.remove('has-bottom-banner');
  document.body.classList.remove('fanpage-bottom-banner-active');
  const layoutDesign = [1, 2, 3, 4, 5].includes(Number(page.profile?.layoutDesign))
    ? Number(page.profile.layoutDesign)
    : DEFAULT_FANPAGE_LAYOUT;
  const usesKawaiiLayout = [1, 3, 5].includes(layoutDesign);
  $('mainContent').classList.toggle('has-fanpage-layout-one', usesKawaiiLayout);
  $('mainContent').classList.remove('has-fanpage-home-kawaii');
  //  디자인 5는 디자인 1의 밝은 파스텔 스타일을 바탕으로 깔고 그 위에 이불 장면을 얹는다.
  document.body.classList.toggle('fanpage-layout-one-active', layoutDesign === 1 || layoutDesign === 5);
  document.body.classList.toggle('fanpage-layout-three-active', layoutDesign === 3);
  document.body.classList.toggle('fanpage-layout-four-active', layoutDesign === 4);
  document.body.classList.toggle('fanpage-layout-five-active', layoutDesign === 5);
  document.body.classList.toggle('fanpage-theme-sora-active', String(page.streamer.id || '').toLowerCase() === 'yuhatty');
  document.body.classList.remove('fanpage-home-kawaii-active');
  view.classList.add(`fanpage-layout-${layoutDesign}`);
  if (layoutDesign === 5) view.classList.add('fanpage-layout-1');
  const usesBinderLayout = layoutDesign === 4;
  const usesBlanketLayout = layoutDesign === 5;
  const usesStackedTabs = usesBinderLayout || usesBlanketLayout; // 탭을 모두 펼쳐 두고 스크롤로 넘기는 디자인
  view.classList.toggle('fanpage-theme-sora', String(page.streamer.id || '').toLowerCase() === 'yuhatty');
  view.replaceChildren();
  const back = document.createElement('a');
  back.href = '#/';
  back.className = 'back-link';
  back.innerHTML = '<span aria-hidden="true">←</span> 스트리머 검색으로';
  const profile = page.profile || {};
  const canShowProfileQuickEdit = page.isOwner || !hasRecognizedFanpageAccount();
  const section = document.createElement('section');
  section.className = 'profile-board';
  section.id = 'profileBoard';
  const label = document.createElement('div');
  label.className = 'profile-tab';
  label.textContent = 'PROFILE';
  const identity = document.createElement('div');
  identity.className = 'profile-identity';
  const avatar = document.createElement('img');
  avatar.className = 'profile-avatar';
  setImage(avatar, page.streamer.avatarUrl, page.streamer.nickname);
  avatar.loading = 'eager';
  avatar.fetchPriority = 'high';
  const identityCopy = document.createElement('div');
  const name = document.createElement('h1');
  name.className = 'profile-name';
  name.textContent = page.streamer.nickname;
  const handle = document.createElement('p');
  handle.className = 'profile-handle';
  handle.textContent = `@${page.streamer.soopId}`;
  const verified = document.createElement('span');
  verified.className = 'verified-tag';
  verified.textContent = '✓ 인증 스트리머';
  //  방송국 즐겨찾기 수: 방송 상태 확인 응답에 함께 오는 값(추가 호출 없음). 값이 없으면 숨긴다.
  const favorites = document.createElement('p');
  favorites.className = 'profile-favorites'; favorites.id = 'profileFavoriteCount';
  fillProfileFavoriteCount(favorites, page.streamer.id);
  identityCopy.append(name, handle, favorites, verified);
  identity.append(avatar, identityCopy);

  const facts = document.createElement('div');
  facts.className = 'profile-facts';
  const factRows = [
    ['birthday', '생일', profile.birthday], ['mbti', 'MBTI', profile.mbti],
    ['major', '전공', profile.major], ['debutDate', '데뷔', profile.debutDate],
  ];
  //  디자인 3: 팬 화면에서는 비어 있는 프로필 칸을 숨긴다(편집 모드의 스트리머·관리자에게만 빈 칸을 보여 채우게 한다).
  //  모든 디자인: 팬 화면에서는 빈 칸을 숨기고, 관리 화면에서만 "＋ 추가"로 보여 채우게 한다.
  const hideEmptyProfileFields = !page.isOwner;
  factRows.forEach(([field, labelText, value]) => {
    if (hideEmptyProfileFields && !value) return;
    const row = document.createElement(canShowProfileQuickEdit ? 'button' : 'div'); row.className = 'profile-fact';
    const term = document.createElement('span'); term.textContent = labelText;
    const description = document.createElement('strong'); description.className = 'profile-field-value'; description.textContent = value || profileEmptyPrompt(field);
    row.append(term, description); attachProfileQuickEdit(row, page, field); facts.append(row);
  });

  let about = null;
  if (page.intro || page.isOwner) {
    about = document.createElement(canShowProfileQuickEdit ? 'button' : 'div'); about.className = 'profile-about';
    const aboutLabel = document.createElement('strong'); aboutLabel.textContent = 'ABOUT';
    const aboutText = document.createElement('span'); aboutText.className = 'profile-field-value'; aboutText.textContent = page.intro || profileEmptyPrompt('intro');
    about.append(aboutLabel, aboutText);
    attachProfileQuickEdit(about, page, 'intro');
  }

  const details = document.createElement('div'); details.className = 'profile-details';
  const detailRows = [
    ['fanNickname', '팬닉', profile.fanNickname], ['fandomName', '팬덤명', profile.fandomName],
    ['contents', '콘텐츠', Array.isArray(profile.contents) ? profile.contents.join(' · ') : ''], ['scheduleText', '방송 시간', profile.scheduleText],
  ];
  detailRows.forEach(([field, labelText, value]) => {
    if (hideEmptyProfileFields && !value) return;
    const item = document.createElement(canShowProfileQuickEdit ? 'button' : 'div'); item.className = 'profile-detail';
    const term = document.createElement('span'); term.className = 'profile-detail-label'; term.textContent = labelText;
    const description = document.createElement('span'); description.className = 'profile-detail-value profile-field-value'; description.textContent = value || profileEmptyPrompt(field);
    item.append(term, description); attachProfileQuickEdit(item, page, field); details.append(item);
  });
  const stockCard = renderStreamerStockPrice(page);

  const actions = document.createElement('div'); actions.className = 'profile-actions';
  actions.id = 'profileActions';
  const soop = document.createElement('a');
  soop.className = 'button'; soop.href = page.streamer.soopUrl; soop.target = '_blank';
  soop.rel = 'noopener noreferrer'; soop.textContent = 'SOOP 방송국 ↗';
  actions.append(soop);
  // 디자인 3: 프로필 카드에서도 바로 편집 모드를 켜고 끌 수 있게 한다(탭 제목의 버튼과 같은 상태를 공유).
  const profileEditModeToggle = createFanpageEditModeToggle(page);
  if (profileEditModeToggle) actions.append(profileEditModeToggle);
  if (profile.rouletteUrl) {
    const roulette = document.createElement('a');
    roulette.id = 'profileRouletteLink';
    roulette.className = 'button button-primary'; roulette.href = profile.rouletteUrl;
    roulette.target = '_blank'; roulette.rel = 'noopener noreferrer'; roulette.textContent = '룰렛 확률 ↗';
    actions.append(roulette);
  }
  if (page.isOwner) {
    const design = document.createElement('button');
    design.id = 'profileDesignButton';
    design.type = 'button';
    design.className = 'button';
    design.textContent = '🎨 디자인';
    design.addEventListener('click', () => showFanPageModal($('layoutDesignDialog')));
    actions.append(design);
    const edit = document.createElement('button'); edit.id = 'profileSettingsButton'; edit.type = 'button'; edit.className = 'button'; edit.textContent = '⚙ 설정';
    edit.addEventListener('click', () => showFanPageModal($('profileSettingsDialog')));
    actions.append(edit);
  } else {
    //  2026-12-18 무료화: 선물은 다마고치 재주·이름만 남아 '🎁 다마고치 선물' 버튼을 다마고치 탭 머리로 옮겼다.
    const editPrompt = createStreamerEditVerificationPrompt(page, '팬페이지 설정');
    if (editPrompt) actions.append(editPrompt);
  }
  section.append(label, identity);
  if (page.isOwner) {
    const completion = profileCompletion(page);
    if (completion.filled < completion.total) section.append(renderProfileCompletion(page, completion));
  }
  if (facts.childElementCount) section.append(facts);
  if (about) section.append(about);
  if (details.childElementCount) section.append(details);
  //  PPT 바로가기(2026-11-23): PPT 탭이 보일 때만(스트리머 본인 또는 공개됨) 프로필 아래에 둔다.
  if (page.isOwner === true || page.introDeckPublic === true) {
    const introLink = document.createElement('button');
    introLink.type = 'button'; introLink.className = 'profile-intro-link';
    introLink.title = page.introDeckPublic ? 'PPT 탭으로 이동해요' : 'PPT를 만들고 팬에게 공개할 수 있어요';
    introLink.innerHTML = `<span class="profile-intro-link-icon" aria-hidden="true">🎞️</span><span class="profile-intro-link-text"><strong>PPT 보기</strong><small>${page.introDeckPublic ? '슬라이드로 한눈에 알아보기' : '아직 팬에게 비공개예요 · 만들고 공개하기'}</small></span><span aria-hidden="true">→</span>`;
    introLink.addEventListener('click', () => { const panel = document.getElementById('fanpagePanel-intro'); if (!(panel && view._binder?.reveal(panel))) { view._selectFanPageTab?.('intro', false, { fromUser: true }); document.getElementById('fanpageTabNav')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); } });
    section.append(introLink);
  }
  section.append(stockCard, actions);
  const topBanner = renderBannerSection(page, 'top');
  if (topBanner) {
    const topbar = document.querySelector('.topbar');
    topbar.classList.add('topbar-with-banner');
    view.classList.add('has-top-banner');
    if (page.isStreamerOwner || hasRecognizedFanpageAccount() || auth.currentUser?.isAnonymous) {
      topbar.classList.add('topbar-account-banner-hidden');
      view.classList.add('has-account-top-banner');
    }
    view.append(topBanner);
  }
  if (!page.isOwner) view.append(back);
  function navigateToFanPageSection(sectionId) {
    const target = document.getElementById(sectionId);
    if (view._binder?.reveal(target)) return;
    if (target?.id === 'profileBoard' && target.hidden) view._selectFanPageTab?.('home');
    const tabPanel = target?.closest('.fanpage-tab-panel');
    if (tabPanel && tabPanel.hidden) view._selectFanPageTab?.(tabPanel.dataset.fanpageTabPanel);
    window.requestAnimationFrame(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  if (usesKawaiiLayout && layoutDesign !== 5) view.append(renderKawaiiWelcome(page, navigateToFanPageSection));
  view.append(section);
  let fanCharacterCard = null;
  //  팬캐릭터 카드(팬 활동 탭, OGQ와 나란히): 마스코트가 없는 디자인(2·4·5)에서 스트리머가 등록한 이미지를 보여 준다.
  //  디자인 1·3은 마스코트 자리에 보여 주므로 카드를 만들지 않는다. 등록 전 유하띠는 기존 고정 이미지를 유지한다.
  const registeredFanCharacter = fanCharacterImageUrl(page.profile?.fanCharacterImageUrl);
  const legacyFanCharacter = !registeredFanCharacter && String(page.streamer.id || '').toLowerCase() === 'yuhatty'
    ? 'https://stimg.sooplive.com/NORMAL_BBS/9/24898419/45496758cfde40ffd.gif' : '';
  const fanCharacterCardUrl = legacyFanCharacter || (registeredFanCharacter && ![1, 3].includes(layoutDesign) ? registeredFanCharacter : '');
  if (fanCharacterCardUrl) {
    const character = document.createElement('section');
    character.className = 'fan-character-card';
    character.setAttribute('aria-label', `${page.streamer.nickname} 팬 캐릭터`);
    const characterCopy = document.createElement('div');
    characterCopy.className = 'fan-character-copy';
    const characterEyebrow = document.createElement('p');
    characterEyebrow.className = 'eyebrow';
    characterEyebrow.textContent = 'FAN CHARACTER';
    const characterTitle = document.createElement('h2');
    characterTitle.textContent = `${page.streamer.nickname} 팬 캐릭터`;
    characterCopy.append(characterEyebrow, characterTitle);
    const characterImage = document.createElement('img');
    characterImage.className = 'fan-character-image';
    characterImage.referrerPolicy = 'no-referrer';
    characterImage.src = fanCharacterCardUrl;
    characterImage.alt = `${page.streamer.nickname} 팬 캐릭터`;
    characterImage.loading = 'lazy';
    characterImage.decoding = 'async';
    characterImage.addEventListener('error', () => { character.hidden = true; }, { once: true });
    character.append(characterCopy, characterImage);
    fanCharacterCard = character;
  }
  let featuredPair = null;
  if (fanCharacterCard) {
    featuredPair = document.createElement('div');
    featuredPair.className = 'fan-character-ogq-pair';
    featuredPair.append(fanCharacterCard, renderOgqSection(page, true));
  }
  const upboSection = renderUpboSection(page);
  const rouletteSection = renderRouletteSection(page);
  const messengerSection = renderMessengerSection(page);
  const liveSection = renderLiveSection(page);
  const vodSection = renderVodSection(page);
  const youtubeSection = renderYouTubeSection(page);
  const songbookSection = renderSongbookSection(page);
  const playedGamesSection = renderPlayedGamesSection(page);
  const ogqSection = fanCharacterCard ? null : renderOgqSection(page);
  const cafeSection = renderCafeSection(page);
  const calendarSection = renderCalendarSection(page);
  const gallerySection = renderGallerySection(page);
  const rollingPaperSection = renderRollingPaperSection(page);
  const memoriesSection = renderMemoriesSection(page);
  const competitionHistorySection = renderCompetitionHistorySection(page);
  const serverHistorySection = renderServerHistorySection(page);
  const tamagotchiSection = renderTamagotchiSection(page);
  const videoLibrarySection = renderVideoLibrarySection(page);
  const tabDefinitions = [
    { key: 'home', label: '홈', eyebrow: 'YOUR HOME', title: '방송과 최신 소식', description: '방송 상태와 일정, 최근 다시보기를 모아 보여드려요.' },
    { key: 'activity', label: '팬 활동', eyebrow: 'FAN ACTIVITY', title: '팬들과 함께하는 공간', description: '팬 참여와 소통, 함께 만든 추억을 둘러보세요.' },
    { key: 'upbo', label: '후원·업보', eyebrow: 'SUPPORT & UPBO', title: '후원 룰렛과 업보', description: '후원 룰렛 확률과 당첨된 업보의 진행 상황을 모아 봤어요.' },
    { key: 'content', label: '콘텐츠', eyebrow: 'STREAMER CONTENTS', title: '다시보기와 활동 기록', description: '영상, 대회 이력, 참여한 서버, 플레이한 게임을 모아봤어요.' },
    { key: 'video-library', label: '즐겨찾기', eyebrow: 'FAVORITES', title: '즐겨찾기', description: '스트리머가 라이브에서 자주 시청하는 영상을 모았습니다.' },
    { key: 'rolling-paper', label: '롤링페이퍼', eyebrow: 'ROLLING PAPER', title: '주제별 롤링페이퍼', description: '기념일과 특별한 순간마다 응원 메시지를 남겨 보세요.' },
    { key: 'qna', label: '설문조사', eyebrow: 'FAN SURVEY', title: '팬 설문조사', description: '스트리머의 질문에 답하고, 고른 답은 방송 슬라이드로 소개돼요.' },
    { key: 'memories', label: '기억의 순간', eyebrow: 'MEMORY MOMENTS', title: '기억의 순간', description: '100일·200일 방송처럼 오래 간직하고 싶은 기념 다시보기를 모아봤어요.' },
    { key: 'comment-up', label: 'UP 체크', eyebrow: 'COMMENT UP', title: 'UP 체크', description: '등록한 게시글 링크를 모아 봐요.' },
    { key: 'tamagotchi', label: '다마고치', eyebrow: 'STREAMER TAMAGOTCHI', title: '다마고치', description: '통합 상점에서 분양받은 다마고치를 팬과 함께 돌보고 키워요.' },
  ];
  //  PPT(2026-11-23): 스트리머 본인은 항상, 팬은 공개된 PPT가 있을 때만 홈 바로 뒤에 보인다.
  const showIntroTab = page.isOwner === true || page.introDeckPublic === true;
  if (showIntroTab) tabDefinitions.splice(1, 0, { key: 'intro', label: 'PPT', eyebrow: 'PRESENTATION', title: 'PPT', description: '스트리머를 한눈에 알 수 있는 소개 슬라이드예요. 전체화면으로 발표할 수도 있어요.' });
  //  디자인 4(바인더): 주간일정표를 홈에서 떼어 단독 탭(두 번째 장)으로 둔다.
  if (usesBinderLayout) tabDefinitions.splice(1, 0, { key: 'schedule', label: '주간일정표', eyebrow: 'WEEKLY SCHEDULE', title: '이번 주 방송', description: '스트리머가 올린 주간 일정표를 크게 보여드려요.' });
  //  미인증 팬페이지(2026-12-02): 스트리머가 채우는 탭·유료 탭은 인증 후에 연다.
  if (page.unverified === true) {
    for (const key of ['video-library', 'comment-up', 'tamagotchi', 'intro', 'qna']) {
      const index = tabDefinitions.findIndex((tab) => tab.key === key);
      if (index >= 0) tabDefinitions.splice(index, 1);
    }
  }
  //  게임 탭(2026-12-21): 시리즈 게임 목록. 모든 팬페이지에 항상 맨 끝(관리자 시험 탭 앞)에 둔다.
  tabDefinitions.push({ key: 'games', label: '시리즈', eyebrow: 'STREAMER GAMES', title: '스트리머 게임 시리즈', description: '스트리머와 팬이 함께 즐기는 게임을 모았어요.' });
  //  닉네임 핀볼(2026-12-14): 관리자 시험용. 숲 답변·정식 공개 전까지 관리자에게만 보인다.
  if (isAdminUser === true) tabDefinitions.push({ key: 'pinball', label: '🧪 준비 중', eyebrow: 'COMING SOON · ADMIN', title: '준비 중인 기능', description: '공개 전 기능을 관리자만 먼저 시험하는 곳이에요. 일반 사용자에게는 보이지 않아요.' }); // 2026-12-15: 핀볼 탭 → '준비 중' 묶음(관리자 전용), 공개 전 기능을 여기서 시험
  const tabDefinition = (key) => tabDefinitions.find((tab) => tab.key === key);
  const tabNav = document.createElement('div');
  tabNav.className = 'fanpage-tab-nav';
  tabNav.id = 'fanpageTabNav';
  tabNav.setAttribute('role', 'tablist');
  tabNav.setAttribute('aria-label', `${page.streamer.nickname} 팬페이지 메뉴`);
  const tabButtons = new Map();
  tabDefinitions.forEach((tab) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'fanpage-tab-button';
    button.id = `fanpageTab-${tab.key}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `fanpagePanel-${tab.key}`);
    button.setAttribute('aria-selected', 'false');
    button.tabIndex = -1;
    const label = document.createElement('span');
    label.className = 'fanpage-tab-label';
    label.textContent = tab.label;
    button.append(label);
    button.addEventListener('click', () => selectFanPageTab(tab.key, false, { fromUser: true }));
    button.addEventListener('keydown', (event) => {
      const currentIndex = tabDefinitions.findIndex((item) => item.key === tab.key);
      let nextIndex = currentIndex;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % tabDefinitions.length;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (currentIndex + tabDefinitions.length - 1) % tabDefinitions.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabDefinitions.length - 1;
      else return;
      event.preventDefault();
      selectFanPageTab(tabDefinitions[nextIndex].key, true, { fromUser: true });
    });
    tabButtons.set(tab.key, button);
    tabNav.append(button);
  });
  function createFanPageColumnStacks(className, leftSections, rightSections) {
    const columns = document.createElement('div');
    columns.className = `fanpage-tab-columns ${className}`;
    [leftSections, rightSections].forEach((sections, index) => {
      const column = document.createElement('div');
      column.className = `fanpage-tab-column fanpage-tab-column-${index + 1}`;
      sections.filter(Boolean).forEach((sectionElement) => column.append(sectionElement));
      columns.append(column);
    });
    return columns;
  }
  function createFanPageTabPanel(tab, sections) {
    if (!tab) return null; // 미인증 페이지에서 뺀 탭
    const panel = document.createElement('section');
    panel.className = 'fanpage-tab-panel';
    panel.id = `fanpagePanel-${tab.key}`;
    panel.dataset.fanpageTabPanel = tab.key;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', `fanpageTab-${tab.key}`);
    panel.tabIndex = 0;
    const heading = document.createElement('header');
    heading.className = 'fanpage-tab-panel-heading';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = tab.eyebrow;
    const title = document.createElement('h2');
    title.textContent = tab.title;
    const description = document.createElement('p');
    description.textContent = tab.description;
    heading.append(eyebrow, title, description);
    // 다마고치 탭은 편집할 항목이 없어 편집 모드 버튼을 숨긴다.
    const tutorialVideo = fanpageTabTutorialVideo(page, tab.key, tab.title);
    if (tutorialVideo) heading.append(createTutorialVideoButton(tutorialVideo));
    const editModeToggle = (tab.key === 'tamagotchi' || tab.key === 'pinball' || tab.key === 'games') ? null : createFanpageEditModeToggle(page);
    if (editModeToggle) heading.append(editModeToggle);
    //  팬(스트리머 본인 아님): 내 통합 캐시로 이 팬페이지 다마고치에게 재주·이름 선물(통합상점 훈련소 선물 모드, 로그인 필요)
    if (tab.key === 'tamagotchi' && !page.isStreamerOwner && page.isVerified !== false) {
      const gift = document.createElement('button');
      gift.id = 'tamagotchiGiftButton'; gift.type = 'button'; gift.className = 'button';
      gift.textContent = '🎁 다마고치 선물'; gift.title = '내 통합 캐시로 이 스트리머의 다마고치에게 재주나 새 이름을 선물합니다(통합상점 훈련소, 새 탭)';
      gift.addEventListener('click', () => { if (requireFanLoginUi(false)) openDesignGiftChooser(page); });
      heading.append(gift);
    }
    const grid = document.createElement('div');
    grid.className = 'fanpage-tab-panel-grid';
    sections.filter(Boolean).forEach((sectionElement) => grid.append(sectionElement));
    panel.append(heading, grid);
    return panel;
  }
  // 디자인 1·3과 4(포토카드 바인더)는 홈·활동·콘텐츠를 칼럼으로 나눠 배치한다.
  const usesColumnLayout = usesKawaiiLayout || layoutDesign === 4;
  const homePanel = createFanPageTabPanel(tabDefinition('home'), usesColumnLayout ? [] : [liveSection, calendarSection, vodSection]);
  if (usesColumnLayout) {
    const homeColumns = document.createElement('div');
    homeColumns.className = 'fanpage-home-columns';
    const mainColumn = document.createElement('div');
    mainColumn.className = 'fanpage-home-main-column';
    const sideColumn = document.createElement('div');
    sideColumn.className = 'fanpage-home-side-column';
    mainColumn.append(liveSection, vodSection);
    if (usesBinderLayout) sideColumn.append(renderAffiliatePromoCard());
    else sideColumn.append(calendarSection, renderAffiliatePromoCard());
    homeColumns.append(mainColumn, sideColumn);
    homePanel.querySelector('.fanpage-tab-panel-grid').append(homeColumns);
  }
  //  디자인 4(바인더): 팬 캐릭터·OGQ는 대문 제목 밑으로 옮긴다.
  const heroCharacters = usesBinderLayout ? (featuredPair || ogqSection) : null;
  const tabPanels = new Map([
    ['home', homePanel],
    ...(usesBinderLayout ? [['schedule', createFanPageTabPanel(tabDefinition('schedule'), [calendarSection])]] : []),
    ...(showIntroTab ? [['intro', createFanPageTabPanel(tabDefinition('intro'), [renderIntroDeckSection(page, {
      call: (data) => callIntroDeck(data),
      loadPublicFile: loadPublicFanPageFile,
      playedGames: (p) => (Array.isArray(p.playedGames) ? p.playedGames : fanPageContentStateFor(p.streamer.id).playedGames),
      showModal: showFanPageModal,
      toast: showToast,
      goToSource: (type) => {
        const sectionId = { games: 'playedGamesSection', competitions: 'competitionHistorySection', servers: 'serverHistorySection' }[type] || 'profileBoard';
        const target = document.getElementById(sectionId);
        if (!target || view._binder?.reveal(target)) return;
        const key = target.closest('[role="tabpanel"]')?.id?.replace(/^fanpagePanel-/, '');
        if (key) selectFanPageTab(key, false, { fromUser: true });
        //  탭 전환·탭 튜토리얼이 스크롤을 옮긴 뒤에 그 칸으로 간다.
        setTimeout(() => target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 500);
        if (type === 'links') showToast('프로필의 ⚙ 설정에서 YouTube·팬카페 링크를 넣을 수 있어요.');
      },
      //  PPT 자유 장 사진: 내 공개 갤러리(롤링페이퍼와 같은 고르기 목록)를 장 편집 창에서 열 때만 부른다.
      loadGallery: (offset) => callGalleryUploadTarget({ streamerId: page.streamer.id, view: 'rolling-paper-picker', offset }).then((result) => result.data),
      uploadGalleryImage: (file, onStatus) => uploadIntroDeckGalleryImage(page, file, onStatus),
      //  PPT 방송 시간 통계: 받아 둔 다시보기가 기준일보다 최근 것뿐이면 다시보기 칸의 "더 보기"와 같은 호출로 최대 3쪽 더 받는다.
      ensureRecentVods: async (p, sinceMs) => {
        for (let i = 0; i < 3; i += 1) {
          const vods = currentPage?.streamer.id === p.streamer.id ? currentPage.vods : p.vods;
          if (!vods?.hasMore || !Array.isArray(vods.items) || !vods.items.length) return;
          const oldest = Math.min(...vods.items.map((vod) => Date.parse(String(vod.regDate || '').trim().replace(' ', 'T') + '+09:00')).filter(Number.isFinite));
          if (oldest < sinceMs) return;
          const before = vods.items.length;
          await loadMoreVods(p.streamer.id, vods);
          if (currentPage?.streamer.id === p.streamer.id) p.vods = currentPage.vods;
          if ((p.vods?.items?.length || 0) <= before) return;
        }
      },
      onPublicChange: (isPublic) => { if (currentPage?.streamer.id === page.streamer.id) currentPage.introDeckPublic = isPublic; page.introDeckPublic = isPublic; },
    })])]] : []),
    //  2026-12-14 업보 정리·룰렛 확률은 '후원·업보' 탭으로 옮겼다(숲 후원 룰렛 연결 후 자주 쓰는 칸).
    ['activity', createFanPageTabPanel(tabDefinition('activity'), usesBinderLayout
      ? [messengerSection, gallerySection]
      : [featuredPair, messengerSection, gallerySection, fanCharacterCard ? null : ogqSection])],
    ['upbo', createFanPageTabPanel(tabDefinition('upbo'), usesBinderLayout || usesColumnLayout
      ? [createFanPageColumnStacks('fanpage-activity-columns fanpage-upbo-columns', [upboSection], [rouletteSection])]
      : [upboSection, rouletteSection])],
    ['content', createFanPageTabPanel(tabDefinition('content'), usesColumnLayout
      ? [
        createFanPageColumnStacks('fanpage-content-columns fanpage-content-overview-columns', [youtubeSection], [songbookSection, cafeSection]),
        createFanPageColumnStacks('fanpage-content-columns fanpage-game-history-columns', [playedGamesSection], [competitionHistorySection, serverHistorySection]),
      ]
      : [youtubeSection, songbookSection, playedGamesSection, cafeSection, competitionHistorySection, serverHistorySection])],
    ['video-library', createFanPageTabPanel(tabDefinition('video-library'), [videoLibrarySection])],
    ['rolling-paper', createFanPageTabPanel(tabDefinition('rolling-paper'), [rollingPaperSection])],
    ['qna', page.unverified === true ? null : createFanPageTabPanel(tabDefinition('qna'), [renderQnaSection(page, {
      call: (data) => callQna(data),
      loadPublicFile: loadPublicFanPageFile,
      toast: showToast,
      isLoggedIn: () => { const user = auth.currentUser; return !!(user && (!user.isAnonymous || localStorage.getItem(KAKAO_LINKED_UID_KEY) === user.uid || verifiedStreamerUid === user.uid)); },
    })])],
    ['memories', createFanPageTabPanel(tabDefinition('memories'), [memoriesSection])],
    ['comment-up', createFanPageTabPanel(tabDefinition('comment-up'), [renderCommentUpSection(page)])],
    ['tamagotchi', createFanPageTabPanel(tabDefinition('tamagotchi'), [tamagotchiSection])],
    ['games', createFanPageTabPanel(tabDefinition('games'), [renderSeriesGamesSection({ toast: showToast })])],
    ['pinball', isAdminUser === true ? createFanPageTabPanel(tabDefinition('pinball'), [renderPinballSection({ streamerId: page.streamer.id, soopStatus: () => upboStateFor(page.streamer.id)?.soop?.data || null, openUpbo: () => { document.getElementById('fanpageTab-upbo')?.click(); } })]) : null],
  ]);
  for (const [key, panel] of [...tabPanels]) if (!panel) tabPanels.delete(key);
  //  탭 줄이 화면 위에 붙어 있으면(아래로 읽던 중) 탭을 바꿀 때 새 탭의 시작이 탭 줄 바로 아래에 오게 옮긴다.
  // 페이지 맨 위에서 누를 때는 움직이지 않는다. 처음 열기·빠른 이동처럼 코드가 부르는 전환에는 적용하지 않는다.
  const tabAnnouncer = document.createElement('p');
  tabAnnouncer.className = 'sr-only'; tabAnnouncer.setAttribute('aria-live', 'polite'); tabAnnouncer.setAttribute('role', 'status');
  function tabNavIsStuck() {
    const stickyTop = parseFloat(getComputedStyle(tabNav).top) || 0;
    return tabNav.getBoundingClientRect().top <= stickyTop + 1 && window.scrollY > 0;
  }
  function scrollToTabStart(tabKey) {
    const panel = tabPanels.get(tabKey);
    if (!panel) return;
    const stickyTop = parseFloat(getComputedStyle(tabNav).top) || 0;
    const top = window.scrollY + panel.getBoundingClientRect().top - stickyTop - tabNav.offsetHeight - 12;
    window.scrollTo({ top: Math.max(0, top), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // 탭 데이터 불러오기(이미 불러온 탭은 각 함수가 다시 부르지 않는다). 바인더는 다음 탭을 미리 불러올 때도 쓴다.
  function loadFanPageTabData(tabKey) {
    if (tabKey === 'activity') gallerySection.loadGallery?.();
    if (tabKey === 'upbo') {
      const upboState = upboStateFor(page.streamer.id);
      if (!upboState.boardLoaded || upboState.error) loadUpboBoard(page.streamer.id);
    }
    if (tabKey === 'content') loadFanPageContent(page);
    if (tabKey === 'video-library') {
      const videoLibraryState = videoLibraryStateFor(page.streamer.id);
      if (!videoLibraryState.loaded || videoLibraryState.error || videoLibraryState.isSyncing) {
        void loadVideoLibrary(page, { refresh: videoLibraryState.loaded && videoLibraryState.isSyncing });
      }
    }
    if (tabKey === 'rolling-paper') {
      const rollingPaperState = rollingPaperStateFor(page.streamer.id);
      if (!rollingPaperState.topicsLoaded || rollingPaperState.topicError) {
        void loadRollingPaperTopics(page);
      }
    }
    if (tabKey === 'memories') loadFanPageMemories(page);
    if (tabKey === 'comment-up') view.querySelector('#commentUpSection')?._load?.();
    if (tabKey === 'tamagotchi') tamagotchiSection._loadCare();
  }
  //  fromBinder: 바인더가 스크롤 위치로 지금 탭을 알릴 때(화면 이동 없이 상태만 맞춘다).
  function selectFanPageTab(tabKey, moveFocus = false, { fromUser = false, fromBinder = false } = {}) {
    if (!tabPanels.has(tabKey)) return;
    //  바인더: 사용자가 탭을 고르면 그 장으로 넘겨 간다. 상태는 넘기는 동안 바인더가 알려 준다.
    if (view._binder && !fromBinder) {
      const binderIndex = [...tabPanels.keys()].indexOf(tabKey);
      if (fromUser || moveFocus) { view._binder.goTo(binderIndex); if (moveFocus) tabButtons.get(tabKey)?.focus({ preventScroll: true }); return; }
    }
    const wasStuck = !view._binder && fromUser && tabKey !== view.dataset.fanpageActiveTab && tabNavIsStuck();
    if (tabKey !== 'video-library') view.querySelector('dialog.video-library-add-dialog[open]')?.close();
    const previousTabKey = view.dataset.fanpageActiveTab;
    if (tabKey === 'rolling-paper' && previousTabKey !== 'rolling-paper') {
      const rollingPaperState = rollingPaperStateFor(page.streamer.id);
      rollingPaperState.activeTopicId = '';
      refreshRollingPaperSection(page.streamer.id);
    }
    view.dataset.fanpageActiveTab = tabKey;
    section.hidden = !usesStackedTabs && tabKey !== 'home';
    if (tabKey !== 'rolling-paper') {
      const stickerState = rollingPaperStateFor(page.streamer.id);
      stickerState.stickerActionMenuOpen = false; stickerState.selectedStickerMenuId = '';
      stickerState.stickerPaletteOpen = false; stickerState.stickerPlacing = false;
      stickerState.selectedStickerEmoji = '';
      if (stickerState.movingStickerId && !stickerState.savingSticker) {
        const original = stickerState.stickerMoveOriginal;
        const sticker = stickerState.stickers.find((item) => item.id === stickerState.movingStickerId);
        if (original && sticker && original.id === sticker.id) { sticker.x = original.x; sticker.y = original.y; }
        stickerState.stickerMoveOriginal = null; stickerState.movingStickerId = ''; stickerState.draggingStickerId = '';
      }
    }
    tabDefinitions.forEach((tab) => {
      const selected = tab.key === tabKey;
      const button = tabButtons.get(tab.key);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      tabPanels.get(tab.key).hidden = !usesStackedTabs && !selected;
    });
    //  디자인 3: 사용자가 탭을 바꾸면 새 탭 종이가 살짝 기운 채 아래에서 올라와 놓인다(0.5초, 바꿀 때 한 번만).
    //  transform·opacity만 움직이고 끝나면 남기지 않는다(fill 없음 → 고정 위치 자식에 영향 없음). 동작 줄이기면 생략.
    if (fromUser && previousTabKey && previousTabKey !== tabKey && isFanpageLayoutThree(page)
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const enteringPanel = tabPanels.get(tabKey);
      enteringPanel._paperEnter?.cancel();
      enteringPanel._paperEnter = enteringPanel.animate?.([
        { transform: 'translate3d(0, 26px, 0) rotate(-1.2deg)', opacity: 0 },
        { transform: 'translate3d(0, -3px, 0) rotate(.25deg)', opacity: 1, offset: .72 },
        { transform: 'none', opacity: 1 },
      ], { duration: 500, easing: 'cubic-bezier(.22,.9,.32,1)' });
    }
    view._syncRollingPaperStickerQuickTools?.();
    loadFanPageTabData(tabKey);
    closeTutorialVideo();
    // 다마고치 탭에서는 모바일 떠 있는 버튼을 작게 줄여 아래쪽 줄에 모은다(fanpage-mobile-actions.css).
    document.body.classList.toggle('fanpage-tamagotchi-tab', tabKey === 'tamagotchi');
    petRoamer.setHome(tabKey === 'tamagotchi');
    //  모바일은 모든 디자인에서 탭 바가 한 줄 가로 스크롤이므로 선택한 탭이 항상 보이도록 가운데로 맞춘다.
    if (tabNav.scrollWidth > tabNav.clientWidth + 1) {
      const activeButton = tabButtons.get(tabKey);
      if (activeButton) {
        //  이미 다 보이는 탭이면 움직이지 않는다(PC 8칸 보기에서 첫 탭이 살짝 밀려 왼쪽 화살표가 뜨던 문제). 맨 앞 근처면 0으로 붙인다.
        const left = activeButton.offsetLeft, right = left + activeButton.offsetWidth;
        const fullyVisible = left >= tabNav.scrollLeft + 34 && right <= tabNav.scrollLeft + tabNav.clientWidth - 34;
        let targetLeft = activeButton.offsetLeft - (tabNav.clientWidth - activeButton.offsetWidth) / 2;
        if (targetLeft < 40) targetLeft = 0;
        if (!fullyVisible || tabNav.scrollLeft < 40) tabNav.scrollTo({ left: Math.max(0, targetLeft), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    }
    if (moveFocus) tabButtons.get(tabKey)?.focus({ preventScroll: true });
    if (wasStuck) scrollToTabStart(tabKey);
    //  화면 읽기 프로그램: 새 탭 제목을 읽어 준다(포커스는 탭 버튼에 둔다).
    if (fromUser) {
      const definition = tabDefinitions.find((item) => item.key === tabKey);
      tabAnnouncer.textContent = definition ? `${definition.label} 탭 · ${definition.title}` : '';
    }
  }
  view._selectFanPageTab = selectFanPageTab;
  const ownerChecklist = renderOwnerChecklist(page, selectFanPageTab);
  //  PC 탭 바는 탭 수만큼 같은 폭 칸(PPT 탭이 팬에게 숨겨지면 8칸, 보이면 9칸).
  tabNav.style.setProperty('--tab-count', String(tabNav.querySelectorAll('.fanpage-tab-button').length || 8));
  view.append(...(ownerChecklist ? [ownerChecklist] : []), tabNav, tabAnnouncer, ...tabPanels.values());
  if (usesBinderLayout) {
    //  스트리머 관리 상자는 대문 위, 팬 캐릭터·OGQ는 대문 안(제목 밑), 대문 아래에 포카 바인더 바로가기.
    if (ownerChecklist) section.before(ownerChecklist);
    if (heroCharacters) { heroCharacters.classList.add('fanpage-binder-characters'); identity.after(heroCharacters); }
    tabNav.before(renderFanpageBinderPhotocards(page, (key, selector) => {
      const panel = tabPanels.get(key);
      const target = (selector && panel?.querySelector(selector)) || panel;
      if (!view._binder?.reveal(target)) selectFanPageTab(key, false, { fromUser: true });
    }));
    const binderKeys = [...tabPanels.keys()];
    setupFanpageBinder(view, {
      tabNav,
      panels: [...tabPanels.values()],
      labels: binderKeys.map((key) => tabDefinition(key)?.label || key),
      onCurrent: (index) => selectFanPageTab(binderKeys[index], false, { fromBinder: true }),
      onPrefetch: (index) => loadFanPageTabData(binderKeys[index]),
    });
  }
  if (usesBlanketLayout) {
    //  디자인 5: 대문·관리 상자는 첫 이불 위에 얹고, 탭마다 이불 한 장. 탭 바는 지금 덮인 이불 위로 옮겨 단다.
    const blanketKeys = [...tabPanels.keys()];
    const startIndex = blanketKeys.indexOf(preferredTab);
    setupFanpageBlanket(view, {
      tabNav,
      head: [ownerChecklist, section],
      panels: [...tabPanels.values()],
      initialIndex: startIndex > 0 ? startIndex : -1,
      onCurrent: (index) => selectFanPageTab(blanketKeys[index], false, { fromBinder: true }),
      onPrefetch: (index) => loadFanPageTabData(blanketKeys[index]),
    });
  }
  if (layoutDesign === 3) setupFanpageScrollReveal(tabPanels.values());
  //  한 줄 탭 바가 넘칠 때만 끝에 화살표를 보여 옆에 탭이 더 있다는 걸 알린다(폭과 무관).
  ['left', 'right'].forEach((dir) => {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'fanpage-tab-more';
    more.dataset.dir = dir;
    more.tabIndex = -1;
    more.setAttribute('aria-hidden', 'true');
    more.textContent = dir === 'left' ? '‹' : '›';
    more.addEventListener('click', () => tabNav.scrollBy({ left: (dir === 'left' ? -1 : 1) * tabNav.clientWidth * 0.7, behavior: 'smooth' }));
    tabNav.append(more);
  });
  const updateTabNavEdges = () => {
    const max = tabNav.scrollWidth - tabNav.clientWidth;
    const scrollable = max > 1 && getComputedStyle(tabNav).overflowX !== 'visible' && getComputedStyle(tabNav).display === 'flex';
    tabNav.classList.toggle('can-scroll-left', scrollable && tabNav.scrollLeft > 2);
    tabNav.classList.toggle('can-scroll-right', scrollable && tabNav.scrollLeft < max - 2);
  };
  tabNav.addEventListener('scroll', updateTabNavEdges, { passive: true });
  //  탭 줄 폭뿐 아니라 첫 탭 크기(글꼴·디자인 CSS가 늦게 적용될 때)도 지켜보고, 첫 그리기 뒤에도 한 번 더 잰다(처음 열 때 › 화살표가 안 뜨던 문제).
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(updateTabNavEdges); ro.observe(tabNav); const firstTab = tabNav.querySelector('.fanpage-tab-button'); if (firstTab) ro.observe(firstTab); }
  requestAnimationFrame(updateTabNavEdges);
  setTimeout(updateTabNavEdges, 400);
  window.addEventListener('load', updateTabNavEdges, { once: true });
  selectFanPageTab(tabPanels.has(preferredTab) ? preferredTab : 'home');
  const bottomBanner = renderBannerSection(page, 'bottom');
  if (bottomBanner) {
    view.classList.add('has-bottom-banner');
    $('siteShell').classList.add('has-bottom-banner');
    document.body.classList.add('fanpage-bottom-banner-active');
    view.append(bottomBanner);
  }
  if (canOpenWeeklyScheduleEditor(page)) view.append(renderWeeklyScheduleDialog(page));
  view.append(renderVodPlayerDialog());
  if (youtubeSection) view.append(renderYouTubePlayerDialog());
  fanPageQuickNavCleanup = createFanPageQuickRemote(view);
  loadLiveStatus(page.streamer.id);
  //  방송 상태는 실시간일 필요가 없다: 페이지를 열 때 한 번만 확인하고 주기적으로 다시 부르지 않는다(새로고침 버튼으로 직접 확인).

  // 디자인 3 미리보기는 팬 화면(편집 UI 없음)으로 다시 그려지므로, 열려 있던 디자인 창은 실제 관리 권한만 있으면 유지한다.
  if ((page.isOwner || page.canManage === true) && options.preservedLayoutDesignDialog) {
    view.append(options.preservedLayoutDesignDialog);
    if (options.reopenLayoutDesignDialog) options.preservedLayoutDesignDialog.showModal();
  } else if (page.isOwner) {
    view.append(renderFanPageLayoutDesignDialog(page, layoutDesign));
  }
  if (page.isOwner && options.preservedSettingsDialog) {
    view.append(options.preservedSettingsDialog);
    if (options.reopenSettingsDialog) options.preservedSettingsDialog.showModal();
  } else if (page.isOwner) {
    const editorDialog = document.createElement('dialog');
    editorDialog.id = 'profileSettingsDialog'; editorDialog.className = 'account-dialog profile-settings-dialog';
    const editor = document.createElement('div'); editor.className = 'account-dialog-card profile-editor';
    const headingRow = document.createElement('div'); headingRow.className = 'profile-editor-heading';
    const heading = document.createElement('h2'); heading.textContent = '팬페이지 설정';
    const headingActions = document.createElement('div'); headingActions.className = 'profile-editor-heading-actions';
    const headingCancel = document.createElement('button'); headingCancel.type = 'button'; headingCancel.className = 'button'; headingCancel.textContent = '취소';
    const headingSave = document.createElement('button'); headingSave.type = 'button'; headingSave.className = 'button button-primary'; headingSave.textContent = '프로필 저장';
    headingCancel.addEventListener('click', () => editorDialog.close());
    headingActions.append(headingCancel, headingSave); headingRow.append(heading, headingActions); editor.append(headingRow);
    const fields = [
      ['birthday', '생일', 20], ['mbti', 'MBTI', 8], ['major', '전공', 50], ['debutDate', '데뷔일', 20],
      ['fanNickname', '팬닉', 30], ['fandomName', '팬덤명', 30], ['contents', '콘텐츠 (쉼표로 구분)', 160],
      ['scheduleText', '방송 시간', 120], ['rouletteUrl', '룰렛 확률 링크', 300],
      ['youtubeChannelUrl', 'YouTube 채널 링크', 300],
      ['cafeUrl', '네이버 카페 주소', 300],
      ['ogqEmoticonUrl', 'OGQ 이모티콘 링크', 300],
      ['fanCharacterImageUrl', '팬캐릭터 이미지 주소', 300],
    ];
    const inputMap = {};
    const bannerEditors = {};
    const grid = document.createElement('div'); grid.className = 'profile-editor-grid';
    const editorGroupTitles = { birthday: '프로필', rouletteUrl: '링크 연결' };
    fields.forEach(([key, labelText, maxLength]) => {
      if (editorGroupTitles[key]) {
        const groupTitle = document.createElement('h3'); groupTitle.className = 'profile-editor-group-title'; groupTitle.textContent = editorGroupTitles[key];
        grid.append(groupTitle);
      }
      const wrapper = document.createElement('label'); wrapper.className = 'profile-editor-field'; wrapper.textContent = labelText;
      const input = key === 'scheduleText' ? document.createElement('textarea') : document.createElement('input');
      input.name = key; input.maxLength = maxLength;
      if (key === 'rouletteUrl' || key === 'youtubeChannelUrl' || key === 'cafeUrl' || key === 'ogqEmoticonUrl') { input.type = 'url'; input.placeholder = 'https://'; }
      if (key === 'fanCharacterImageUrl') { input.type = 'url'; input.placeholder = 'https://stimg.sooplive.com/NORMAL_BBS/…'; }
      input.value = key === 'contents' ? (profile.contents || []).join(', ') : (profile[key] || '');
      wrapper.append(input);
      if (key === 'rouletteUrl') {
        const hint = document.createElement('small');
        hint.className = 'profile-editor-hint';
        hint.textContent = '위플랩 공개 룰렛 설정을 팬페이지 디자인으로 표시하고, 페이지 방문 시 최신 데이터를 불러옵니다.';
        wrapper.append(hint);
      }
      if (key === 'youtubeChannelUrl') {
        const hint = document.createElement('small');
        hint.className = 'profile-editor-hint';
        hint.textContent = 'https://www.youtube.com/@핸들 또는 /channel/채널ID 링크를 입력하면 최신 영상 영역이 표시됩니다.';
        wrapper.append(hint);
      }
      if (key === 'cafeUrl') {
        const hint = document.createElement('small');
        hint.className = 'profile-editor-hint';
        hint.textContent = '공개 글 6개의 제목·작성자·날짜·댓글 수만 표시하고, 글을 누르면 네이버 카페에서 열립니다.';
        wrapper.append(hint);
      }
      if (key === 'ogqEmoticonUrl') {
        const hint = document.createElement('small');
        hint.className = 'profile-editor-hint';
        hint.textContent = '공개 SOOP OGQ 이모티콘 상품 주소를 등록하면 대표 이미지 미리보기를 표시합니다.';
        wrapper.append(hint);
      }
      if (key === 'fanCharacterImageUrl') {
        const hint = document.createElement('small');
        hint.className = 'profile-editor-hint';
        hint.textContent = 'SOOP 방송국 게시글에 올린 이미지의 주소(stimg.sooplive.com/NORMAL_BBS/…)만 쓸 수 있어요. 디자인 1·3은 마스코트 자리, 나머지 디자인은 팬 활동 탭의 팬 캐릭터 카드에 보여요.';
        wrapper.append(hint);
      }
      grid.append(wrapper); inputMap[key] = input;
    });
    bannerEditors.topBannerImageUrls = createBannerSettingsEditor(
      'topBannerImageUrls', '상단 배너 이미지', profile.topBannerImageUrls || [],
    );
    const bottomBannerLayoutField = document.createElement('label');
    bottomBannerLayoutField.className = 'profile-editor-field profile-editor-wide banner-settings-layout-field';
    bottomBannerLayoutField.textContent = '하단 배너 배치 방식';
    const bottomBannerLayout = document.createElement('select');
    bottomBannerLayout.name = 'bottomBannerLayout';
    [
      ['stacked', '기존 방식 · 이미지 세로 배치'],
      ['grid-2x3', '2×3 배치 · 2열 × 3행'],
    ].forEach(([value, labelText]) => {
      const option = document.createElement('option'); option.value = value; option.textContent = labelText;
      bottomBannerLayout.append(option);
    });
    bottomBannerLayout.value = profile.bottomBannerLayout === 'grid-2x3' ? 'grid-2x3' : 'stacked';
    bottomBannerLayoutField.append(bottomBannerLayout);
    bannerEditors.bottomBannerImageUrls = createBannerSettingsEditor(
      'bottomBannerImageUrls', '하단 배너 이미지', profile.bottomBannerImageUrls || [], { layoutSelect: bottomBannerLayout },
    );
    const bannerGroupTitle = document.createElement('h3'); bannerGroupTitle.className = 'profile-editor-group-title'; bannerGroupTitle.textContent = '배너';
    grid.append(bannerGroupTitle, bannerEditors.topBannerImageUrls.element, bottomBannerLayoutField, bannerEditors.bottomBannerImageUrls.element);
    const introLabel = document.createElement('label'); introLabel.className = 'profile-editor-field profile-editor-wide'; introLabel.textContent = 'ABOUT 문구';
    const introInput = document.createElement('textarea'); introInput.name = 'intro'; introInput.maxLength = 700; introInput.value = page.intro || '';
    introLabel.append(introInput); grid.append(introLabel);
    const footer = document.createElement('div'); footer.className = 'edit-footer profile-editor-footer';
    const note = document.createElement('small'); note.textContent = '수정 내용은 서버에 저장됩니다.';
    const footerActions = document.createElement('div'); footerActions.className = 'profile-editor-footer-actions';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
    cancel.addEventListener('click', () => editorDialog.close());
    const save = document.createElement('button'); save.type = 'button'; save.className = 'button button-primary profile-editor-save'; save.textContent = '프로필 저장';
    headingSave.addEventListener('click', () => save.click());
    save.addEventListener('click', async () => {
      save.disabled = true;
      headingSave.disabled = true;
      headingCancel.disabled = true;
      save.classList.add('is-loading');
      save.setAttribute('aria-busy', 'true');
      save.textContent = '저장 중…';
      headingSave.textContent = '저장 중…';
      try {
        const value = (key) => inputMap[key].value.trim();
        const readBannerUrls = (editor) => [...new Set(editor.values().map(normalizeBannerImageUrl).filter(Boolean))];
        const topBannerImageUrls = readBannerUrls(bannerEditors.topBannerImageUrls);
        const bottomBannerImageUrls = readBannerUrls(bannerEditors.bottomBannerImageUrls);
        const result = await callSave({
          streamerId: currentPage.streamer.id,
          intro: introInput.value,
          profile: {
            birthday: value('birthday'), mbti: value('mbti'), major: value('major'), debutDate: value('debutDate'),
            fanNickname: value('fanNickname'), fandomName: value('fandomName'),
            contents: value('contents').split(',').map((item) => item.trim()).filter(Boolean),
            scheduleText: value('scheduleText'), rouletteUrl: value('rouletteUrl'),
            youtubeChannelUrl: value('youtubeChannelUrl'), cafeUrl: value('cafeUrl'), ogqEmoticonUrl: value('ogqEmoticonUrl'), fanCharacterImageUrl: value('fanCharacterImageUrl'),
            topBannerImageUrls, bottomBannerImageUrls,
            bottomBannerLayout: bottomBannerLayout.value === 'grid-2x3' ? 'grid-2x3' : 'stacked',
            competitionHistory: Array.isArray(currentPage.profile?.competitionHistory) ? currentPage.profile.competitionHistory : [],
            serverHistory: Array.isArray(currentPage.profile?.serverHistory) ? currentPage.profile.serverHistory : [],
          },
        });
        currentPage.intro = result.data.page.intro;
        currentPage.profile = result.data.page.profile;
        youtubeStates.delete(currentPage.streamer.id);
        cafeStates.delete(currentPage.streamer.id);
        rouletteStates.delete(currentPage.streamer.id);
        editorDialog.close();
        renderFanPage(currentPage);
        showToast('프로필을 저장했어요.');
      } catch (error) { showToast(error.message || '저장하지 못했어요.'); }
      finally {
        if (save.isConnected) {
          save.disabled = false;
          save.classList.remove('is-loading');
          save.removeAttribute('aria-busy');
          save.textContent = '프로필 저장';
        }
        if (headingSave.isConnected) {
          headingSave.disabled = false;
          headingSave.textContent = '프로필 저장';
        }
        if (headingCancel.isConnected) headingCancel.disabled = false;
      }
    });
    footerActions.append(cancel, save);
    footer.append(note, footerActions); editor.append(grid, footer); editorDialog.append(editor);
    view.append(editorDialog);
  }

  if (page.isStreamerOwner) {
    void refreshVodsOnStreamerVisit(page);
    void startVideoLibraryAutoSyncOnVisit();
  }
}

function createFanPageQuickRemote(view) {
  const sectionLabels = [
    ['fan-banner-top', '상단 배너'], ['profile-board', '프로필'],
    ['fan-character-ogq-pair', '팬 캐릭터·OGQ'], ['upbo-section', '업보 정리'],
    ['roulette-section', '룰렛 확률'], ['messenger-link-section', '메신저'],
    ['live-section', '방송 상태'], ['vod-section', '다시보기'],
    ['youtube-section', 'YouTube'], ['songbook-section', '노래책'], ['played-games-section', '플레이한 게임'],
    ['ogq-section', 'OGQ 이모티콘'], ['cafe-section', '네이버 카페'],
    ['calendar-section', '주간일정표'], ['weekly-schedule-board', '주간일정표'], ['fan-gallery-section', '팬 갤러리'],
    ['video-library-section', '즐겨찾기'],
    ['comment-up-section', 'UP 체크'], ['affiliate-promo-card', '제휴 상품'],
    ['fan-banner-bottom', '하단 배너'],
  ];
  //  디자인 4(바인더)는 탭 패널이 바인더 무대 안에 있으므로 꺼내서 같은 순서로 훑는다.
  //  디자인 5(이불)는 대문·탭 패널이 이불 안 종이에 얹혀 있으므로 그 종이 안 칸을 순서대로 꺼내고, 장면·안내는 뺀다.
  const topLevel = [...view.children].flatMap((element) => {
    if (element.classList.contains('fanpage-binder')) return [...element.querySelectorAll(':scope > .fanpage-binder-stage > .fanpage-tab-panel')];
    if (element.classList.contains('fanpage-blanket-stack')) return [...element.querySelectorAll('.fanpage-blanket-paper > :not(.fanpage-blanket-next)')];
    if (element.matches('.fanpage-blanket-scene, .fanpage-blanket-hint')) return [];
    return [element];
  });
  const candidates = topLevel.flatMap((element) => {
    if (element.classList.contains('fanpage-tab-nav') || element.classList.contains('fanpage-binder-photocards')) return [];
    if (element.classList.contains('fanpage-tab-panel')) {
      const flattenSectionGroups = (section) => {
        if (section.matches('.fanpage-home-columns, .fanpage-home-main-column, .fanpage-home-side-column, .fanpage-tab-columns, .fanpage-tab-column')) {
          return [...section.children].flatMap(flattenSectionGroups);
        }
        return [section];
      };
      return [...element.querySelectorAll(':scope > .fanpage-tab-panel-grid > *')].flatMap(flattenSectionGroups);
    }
    return [element];
  });
  const sections = candidates
    .filter((element) => element.tagName !== 'DIALOG' && !element.classList.contains('back-link'))
    .map((element, index) => {
      const label = index === 0 ? '메인'
        : sectionLabels.find(([className]) => element.classList.contains(className))?.[1]
        || element.querySelector('h1, h2, h3')?.textContent.trim().replace(/\s+/g, ' ').slice(0, 18)
        // 제목이 없는 섹션은 소속 탭 이름(명사)을 쓴다. 번호 이름("영역 N")은 쓰지 않는다.
        || element.closest('.fanpage-tab-panel')?.querySelector('.fanpage-tab-panel-heading h2')?.textContent.trim()
        || '기타 항목';
      if (!element.id) element.id = `fanpage-quick-section-${index + 1}`;
      return { id: element.id, label };
    });
  if (!sections.length) return null;

  const remote = document.createElement('aside'); remote.className = 'fan-quick-remote';
  remote.setAttribute('aria-label', '팬페이지 빠른 이동 리모콘');
  const toggle = document.createElement('button'); toggle.type = 'button';
  toggle.className = 'fan-quick-toggle'; toggle.setAttribute('aria-label', '빠른 이동 리모콘 열기');
  toggle.title = '빠른 이동';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h9M5 17h14"/><circle cx="17" cy="12" r="2"/></svg>';
  const mobileActions = document.createElement('div'); mobileActions.className = 'fan-quick-mobile-actions';
  const panel = document.createElement('div'); panel.className = 'fan-quick-panel'; panel.id = 'fanQuickPanel'; panel.hidden = true;
  const header = document.createElement('div'); header.className = 'fan-quick-header';
  const title = document.createElement('strong'); title.textContent = '빠른 이동';
  const soundSettingsButton = document.createElement('button'); soundSettingsButton.type = 'button';
  soundSettingsButton.className = 'fan-quick-sound-settings';
  soundSettingsButton.setAttribute('aria-label', '효과음 볼륨 설정');
  soundSettingsButton.title = '효과음 볼륨 설정';
  soundSettingsButton.dataset.tooltip = '효과음 볼륨 설정';
  soundSettingsButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11"/></svg>';
  const fullscreenButton = document.createElement('button'); fullscreenButton.type = 'button';
  fullscreenButton.className = 'fan-quick-fullscreen';
  fullscreenButton.setAttribute('aria-label', '전체 화면 보기');
  fullscreenButton.title = '전체 화면 보기';
  fullscreenButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4"/></svg>';
  const stickerControl = document.createElement('div'); stickerControl.className = 'fan-quick-sticker-control';
  stickerControl.hidden = true;
  const stickerButton = document.createElement('button'); stickerButton.type = 'button';
  stickerButton.className = 'fan-quick-sticker-button'; stickerButton.textContent = '✨';
  stickerButton.setAttribute('aria-label', '응원 스티커 도구 열기'); stickerButton.setAttribute('aria-expanded', 'false');
  stickerButton.setAttribute('aria-controls', 'fanQuickStickerMenu');
  const stickerMenu = document.createElement('div'); stickerMenu.id = 'fanQuickStickerMenu';
  stickerMenu.className = 'fan-quick-sticker-menu'; stickerMenu.hidden = true;
  stickerControl.append(stickerButton, stickerMenu);
  const syncStickerTools = () => {
    const isRollingPaperTab = view.dataset.fanpageActiveTab === 'rolling-paper';
    stickerControl.hidden = !isRollingPaperTab;
    const stickerState = currentPage ? rollingPaperStateFor(currentPage.streamer.id) : null;
    if (!stickerState || !isRollingPaperTab) {
      stickerMenu.hidden = true; stickerButton.setAttribute('aria-expanded', 'false');
      stickerMenu.replaceChildren(); return;
    }
    const open = stickerState.stickerActionMenuOpen;
    stickerMenu.hidden = !open; stickerButton.setAttribute('aria-expanded', String(open));
    stickerButton.classList.toggle('is-active', open || stickerState.stickerPlacing || !!stickerState.movingStickerId);
    stickerButton.setAttribute('aria-label', stickerState.stickerPlacing
      ? '스티커 붙이는 중: 취소 또는 도구 열기' : stickerState.movingStickerId
        ? '스티커 이동 중: 취소 또는 도구 열기' : open ? '응원 스티커 도구 닫기' : '응원 스티커 도구 열기');
    if (!open) { stickerMenu.replaceChildren(); return; }

    const header = document.createElement('div'); header.className = 'fan-quick-sticker-menu-heading';
    const menuTitle = document.createElement('strong'); menuTitle.textContent = '응원 스티커';
    const menuCount = document.createElement('span');
    menuCount.textContent = stickerState.stickersLoading && !stickerState.stickersLoaded
      ? '불러오는 중' : `${stickerState.stickers.length}개`;
    header.append(menuTitle, menuCount); stickerMenu.replaceChildren(header);
    const addAction = (label, handler, primary = false, disabled = false) => {
      const action = document.createElement('button'); action.type = 'button';
      action.className = `fan-quick-sticker-action${primary ? ' is-primary' : ''}`;
      if (/취소/.test(label)) action.classList.add('fan-quick-sticker-action-cancel');
      action.textContent = label; action.disabled = disabled || stickerState.savingSticker;
      action.addEventListener('click', handler); stickerMenu.append(action); return action;
    };
    const addNote = (text, isError = false) => {
      const note = document.createElement('p'); note.className = `fan-quick-sticker-note${isError ? ' is-error' : ''}${text.includes('불러오고') ? ' loading-bar' : ''}`;
      note.textContent = text; stickerMenu.append(note);
    };
    if (stickerState.stickersLoading && !stickerState.stickersLoaded) {
      addNote('스티커 목록을 불러오고 있어요.');
    } else if (stickerState.stickerPaletteOpen && stickerState.canPlaceSticker) {
      addNote('붙일 스티커를 골라 주세요.');
      const palette = document.createElement('div'); palette.className = 'fan-quick-sticker-palette';
      stickerState.stickerChoices.forEach((emoji) => {
        const choice = document.createElement('button'); choice.type = 'button';
        choice.className = 'fan-quick-sticker-choice'; choice.textContent = emoji;
        choice.setAttribute('aria-label', `${emoji} 스티커 선택`);
        choice.addEventListener('click', () => {
          try { localStorage.setItem(rollingPaperStickerHiddenKey(currentPage.streamer.id), '0'); } catch (_) { /* The visible board still works without storage. */ }
          stickerState.showHiddenStickers = false; stickerState.selectedStickerMenuId = '';
          stickerState.selectedStickerEmoji = emoji; stickerState.stickerPlacing = true;
          stickerState.stickerPaletteOpen = false; stickerState.stickerActionMenuOpen = false;
          refreshRollingPaperSection(currentPage.streamer.id);
        });
        palette.append(choice);
      });
      stickerMenu.append(palette);
      addAction('취소', () => { stickerState.stickerPaletteOpen = false; syncStickerTools(); });
    } else if (stickerState.stickerPlacing) {
      addNote(`${stickerState.selectedStickerEmoji} 붙일 위치를 화면에서 누르세요.`);
      addAction('붙이기 취소', () => {
        stickerState.stickerPlacing = false; stickerState.selectedStickerEmoji = '';
        stickerState.stickerActionMenuOpen = false; refreshRollingPaperSection(currentPage.streamer.id);
      });
    } else if (stickerState.movingStickerId && uiCan(stickerState.canManageStickers)) {
      addNote('노란 테두리 스티커를 드래그해 위치를 옮기세요.');
      addAction('이동 취소', () => cancelRollingPaperStickerMove(currentPage, stickerState.movingStickerId));
    } else {
      if (stickerState.canPlaceSticker && !stickerState.ownStickerId) {
        addAction('＋ 스티커 붙이기', () => {
          stickerState.stickerActionMenuOpen = true; stickerState.stickerPaletteOpen = true;
          stickerState.selectedStickerMenuId = ''; stickerState.movingStickerId = '';
          refreshRollingPaperSection(currentPage.streamer.id);
        }, true);
      } else if (!hasRecognizedFanpageAccount() && !stickerState.ownStickerId && stickerState.stickersLoaded) {
        addAction('로그인하고 스티커 붙이기', () => {
          stickerState.stickerActionMenuOpen = false; syncStickerTools(); showFanPageModal($('loginChoiceDialog'));
        }, true);
      } else if (stickerState.ownStickerId) {
        addNote('이 계정은 스티커를 하나 붙였어요.');
      } else if (!stickerState.stickers.length) {
        addNote('아직 붙은 스티커가 없어요.');
      }
      if (stickerState.stickers.length) {
        const hiddenAll = rollingPaperStickersAreHidden(currentPage.streamer.id);
        addAction(hiddenAll ? '모든 스티커 보이기' : '모든 스티커 숨기기', () => {
          try { localStorage.setItem(rollingPaperStickerHiddenKey(currentPage.streamer.id), hiddenAll ? '0' : '1'); } catch (_) { /* Keep the current board usable if storage is unavailable. */ }
          stickerState.stickerPlacing = false; stickerState.selectedStickerEmoji = '';
          stickerState.showHiddenStickers = false; stickerState.selectedStickerMenuId = '';
          stickerState.stickerActionMenuOpen = false; refreshRollingPaperSection(currentPage.streamer.id);
        });
      }
      const hiddenIds = rollingPaperHiddenStickerIds(currentPage.streamer.id);
      const available = new Set(stickerState.stickers.map((item) => item.id));
      const hiddenCount = [...hiddenIds].filter((id) => available.has(id)).length;
      if (hiddenCount) {
        addAction(stickerState.showHiddenStickers ? '숨김 스티커 감추기' : `숨긴 스티커 보기 ${hiddenCount}개`, () => {
          stickerState.showHiddenStickers = !stickerState.showHiddenStickers;
          stickerState.stickerPlacing = false; stickerState.selectedStickerEmoji = '';
          stickerState.stickerPaletteOpen = false; stickerState.selectedStickerMenuId = '';
          stickerState.stickerActionMenuOpen = false; refreshRollingPaperSection(currentPage.streamer.id);
        });
        addAction('숨김 모두 해제', () => {
          saveRollingPaperHiddenStickerIds(currentPage.streamer.id, new Set());
          stickerState.showHiddenStickers = false; stickerState.selectedStickerMenuId = '';
          stickerState.stickerActionMenuOpen = false; refreshRollingPaperSection(currentPage.streamer.id);
        });
      }
    }
    if (stickerState.stickerError) addNote(stickerState.stickerError, true);
    if (stickerState.savingSticker) addNote('저장 중이에요. 잠시만 기다려 주세요.');
    if (stickerState.stickerError && !stickerState.savingSticker) {
      addAction('다시 불러오기', () => { void loadRollingPaperStickers(currentPage, true); });
    }
  };
  stickerButton.addEventListener('click', () => {
    if (!currentPage) return;
    const stickerState = rollingPaperStateFor(currentPage.streamer.id);
    stickerState.stickerActionMenuOpen = !stickerState.stickerActionMenuOpen;
    if (stickerState.stickerActionMenuOpen) stickerState.selectedStickerMenuId = '';
    syncStickerTools();
  });
  const onStickerToolsOutsidePointer = (event) => {
    if (!currentPage) return;
    const stickerState = rollingPaperStateFor(currentPage.streamer.id);
    if (stickerState.selectedStickerMenuId && !event.target.closest?.('.rolling-paper-sticker')) {
      stickerState.selectedStickerMenuId = '';
      requestAnimationFrame(() => refreshRollingPaperSection(currentPage?.streamer.id));
    }
    if (stickerControl.contains(event.target) || !stickerState.stickerActionMenuOpen) return;
    stickerState.stickerActionMenuOpen = false; syncStickerTools();
  };
  const onStickerToolsKeydown = (event) => {
    if (event.key !== 'Escape' || !currentPage) return;
    const stickerState = rollingPaperStateFor(currentPage.streamer.id);
    if (stickerState.movingStickerId && !stickerState.savingSticker) {
      stickerState.stickerActionMenuOpen = false;
      cancelRollingPaperStickerMove(currentPage, stickerState.movingStickerId);
      stickerButton.focus({ preventScroll: true });
      return;
    }
    if (stickerState.stickerPlacing && !stickerState.savingSticker) {
      stickerState.stickerPlacing = false; stickerState.selectedStickerEmoji = '';
      stickerState.stickerPaletteOpen = false; stickerState.stickerActionMenuOpen = false;
      refreshRollingPaperSection(currentPage.streamer.id);
      stickerButton.focus({ preventScroll: true });
      return;
    }
    const closeStickerAction = stickerState.stickerActionMenuOpen;
    if (!closeStickerAction && !stickerState.selectedStickerMenuId) return;
    stickerState.stickerActionMenuOpen = false; stickerState.selectedStickerMenuId = '';
    refreshRollingPaperSection(currentPage.streamer.id); stickerButton.focus({ preventScroll: true });
  };
  document.addEventListener('pointerdown', onStickerToolsOutsidePointer);
  document.addEventListener('keydown', onStickerToolsKeydown);
  header.append(title, soundSettingsButton);
  const soundDialog = document.createElement('dialog');
  soundDialog.className = 'account-dialog fan-sound-settings-dialog';
  soundDialog.setAttribute('aria-labelledby', 'fanSoundSettingsTitle');
  const soundCard = document.createElement('section'); soundCard.className = 'account-dialog-card fan-sound-settings-card';
  const soundHeading = document.createElement('div'); soundHeading.className = 'fan-sound-settings-heading';
  const soundTitle = document.createElement('h2'); soundTitle.id = 'fanSoundSettingsTitle'; soundTitle.textContent = '효과음 설정';
  const soundClose = document.createElement('button'); soundClose.type = 'button'; soundClose.className = 'button profile-settings-close fan-sound-settings-close';
  soundClose.setAttribute('aria-label', '효과음 설정 닫기'); soundClose.title = '효과음 설정 닫기';
  soundClose.dataset.tooltip = '효과음 설정 닫기'; soundClose.textContent = '×';
  soundClose.addEventListener('click', () => soundDialog.close());
  soundHeading.append(soundTitle, soundClose);
  const soundDescription = document.createElement('p'); soundDescription.className = 'fan-sound-settings-description';
  soundDescription.textContent = '버튼 누름음, 저장음, 모달 열림음, 발바닥 닫기음의 크기를 함께 조절해요. 0%로 끌 수 있고, 이 브라우저에 저장돼요.';
  const soundVolumeRow = document.createElement('div'); soundVolumeRow.className = 'fan-sound-volume-row';
  const soundVolumeLabel = document.createElement('label'); soundVolumeLabel.htmlFor = 'fanButtonClickVolume';
  soundVolumeLabel.textContent = '효과음 볼륨';
  const soundVolumeValue = document.createElement('output'); soundVolumeValue.className = 'fan-sound-volume-value';
  soundVolumeValue.htmlFor = 'fanButtonClickVolume';
  const soundVolume = document.createElement('input'); soundVolume.type = 'range';
  soundVolume.id = 'fanButtonClickVolume'; soundVolume.className = 'fan-sound-volume-range';
  soundVolume.min = '0'; soundVolume.max = '100'; soundVolume.step = '5';
  soundVolume.value = String(buttonClickVolume);
  soundVolume.setAttribute('aria-label', '버튼 누름, 저장, 모달 열림 및 발바닥 닫기 효과음 볼륨');
  soundVolumeValue.textContent = `${buttonClickVolume}%`;
  soundVolume.addEventListener('input', () => {
    const volume = setButtonClickVolume(soundVolume.value);
    soundVolumeValue.textContent = `${volume}%`;
  });
  soundVolumeRow.append(soundVolumeLabel, soundVolumeValue);
  const soundActions = document.createElement('div'); soundActions.className = 'fan-sound-settings-actions';
  const soundReset = document.createElement('button'); soundReset.type = 'button'; soundReset.className = 'button fan-sound-action fan-sound-reset'; soundReset.textContent = '기본값 20%';
  soundReset.addEventListener('click', () => {
    soundVolume.value = String(setButtonClickVolume(DEFAULT_BUTTON_CLICK_VOLUME));
    soundVolumeValue.textContent = `${buttonClickVolume}%`;
  });
  const soundDone = document.createElement('button'); soundDone.type = 'button'; soundDone.className = 'button button-primary fan-sound-action fan-sound-done'; soundDone.textContent = '완료';
  soundDone.addEventListener('click', () => soundDialog.close());
  soundActions.append(soundReset, soundDone);
  soundCard.append(soundHeading, soundDescription, soundVolumeRow, soundVolume, soundActions);
  soundDialog.append(soundCard);
  soundSettingsButton.addEventListener('click', () => showFanPageModal(soundDialog));
  const body = document.createElement('div'); body.className = 'fan-quick-body';
  const nav = document.createElement('nav'); nav.className = 'fan-quick-links'; nav.setAttribute('aria-label', '팬페이지 영역');
  const navButtons = sections.map((section, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'fan-quick-link';
    const label = document.createElement('span'); label.className = 'fan-quick-label'; label.textContent = section.label;
    button.append(label);
    button.addEventListener('click', () => {
      const target = document.getElementById(section.id);
      if (view._binder?.reveal(target)) { if (!window.matchMedia('(min-width: 1500px)').matches) setExpanded(false); return; }
      if (target?.id === 'profileBoard' && target.hidden) view._selectFanPageTab?.('home');
      const tabPanel = target?.closest('.fanpage-tab-panel');
      if (tabPanel && tabPanel.hidden) view._selectFanPageTab?.(tabPanel.dataset.fanpageTabPanel);
      window.requestAnimationFrame(() => {
        document.getElementById(section.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      if (!window.matchMedia('(min-width: 1500px)').matches) setExpanded(false);
    });
    nav.append(button);
    return button;
  });
  const scrubber = document.createElement('div'); scrubber.className = 'fan-quick-scrubber';
  scrubber.tabIndex = 0; scrubber.setAttribute('role', 'slider'); scrubber.setAttribute('aria-label', '페이지 빠른 스크롤');
  scrubber.setAttribute('aria-orientation', 'vertical'); scrubber.setAttribute('aria-valuemin', '0');
  scrubber.setAttribute('aria-valuemax', '100'); scrubber.setAttribute('aria-valuenow', '0');
  scrubber.setAttribute('aria-valuetext', '페이지 맨 위');
  const rail = document.createElement('span'); rail.className = 'fan-quick-scroll-rail';
  const thumb = document.createElement('span'); thumb.className = 'fan-quick-scroll-thumb';
  scrubber.append(rail, thumb); body.append(nav, scrubber); panel.append(header, body);
  soundDialog.id = 'fanSoundSettingsDialog';
  toggle.setAttribute('aria-controls', panel.id);
  mobileActions.append(stickerControl, toggle, fullscreenButton);
  remote.append(mobileActions, panel); view.append(remote, soundDialog);

  //  The design-3 paper-button stylesheet is intentionally broad.  The mobile
  //  utility rail sits outside the normal card tree, so a later shorthand
  //  background reset can otherwise erase its PNG art while leaving a clickable
  // (but invisible) 58px button behind.  Apply the three art assets on the
  //  generated controls themselves as the final state for this one layout.
  const mobileIllustratedActions = [
    [toggle, 'assets/fanpage-doodle/mobile-action-quick.png'],
    [fullscreenButton, 'assets/fanpage-doodle/mobile-action-fullscreen.png'],
    [stickerButton, 'assets/fanpage-doodle/mobile-action-emote.png'],
  ];
  const mobileIllustratedInlineProperties = [
    'display', 'visibility', 'opacity', 'width', 'height', 'min-width', 'min-height',
    'flex', 'place-items', 'padding', 'border', 'border-radius', 'background-color',
    'background-image', 'background-repeat', 'background-position', 'background-size',
    'box-shadow', 'filter', 'color', 'font-size', 'line-height',
  ];
  const syncMobileIllustratedActions = () => {
    const enabled = window.matchMedia('(max-width: 720px)').matches
      && document.body.classList.contains('fanpage-layout-three-active')
      && view.classList.contains('fanpage-layout-3');
    remote.classList.toggle('fan-quick-mobile-illustrated', enabled);
    if (!enabled) {
      mobileIllustratedActions.forEach(([control]) => {
        mobileIllustratedInlineProperties.forEach((property) => control.style.removeProperty(property));
      });
      return;
    }
    mobileIllustratedActions.forEach(([control, asset]) => {
      control.style.setProperty('display', 'grid', 'important');
      control.style.setProperty('visibility', 'visible', 'important');
      control.style.setProperty('opacity', '1', 'important');
      control.style.setProperty('width', '44px', 'important');
      control.style.setProperty('height', '44px', 'important');
      control.style.setProperty('min-width', '44px', 'important');
      control.style.setProperty('min-height', '44px', 'important');
      control.style.setProperty('flex', '0 0 44px', 'important');
      control.style.setProperty('place-items', 'center', 'important');
      control.style.setProperty('padding', '0', 'important');
      control.style.setProperty('border', '0', 'important');
      control.style.setProperty('border-radius', '0', 'important');
      control.style.setProperty('background-color', 'transparent', 'important');
      control.style.setProperty('background-image', `url("${asset}")`, 'important');
      control.style.setProperty('background-repeat', 'no-repeat', 'important');
      control.style.setProperty('background-position', 'center', 'important');
      control.style.setProperty('background-size', '100% 100%', 'important');
      control.style.setProperty('box-shadow', 'none', 'important');
      control.style.setProperty('filter', 'drop-shadow(2px 3px 0 #2f2a2c38)', 'important');
      control.style.setProperty('color', 'transparent', 'important');
      control.style.setProperty('font-size', '0', 'important');
      control.style.setProperty('line-height', '0', 'important');
    });
  };
  view._syncRollingPaperStickerQuickTools = syncStickerTools;
  syncStickerTools();

  let expanded = false;
  let scrollFrame = 0;
  let dragging = false;
  let remoteDrag = null;
  let resizeObserver = null;
  let emoteLauncherObserver = null;
  const positionStorageKey = 'streamerFanPage.quickRemotePosition';
  const isDesktop = () => window.matchMedia('(min-width: 1500px)').matches;
  function currentFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || document.webkitCurrentFullScreenElement || null;
  }
  function syncFullscreenButton() {
    const isFullscreen = !!currentFullscreenElement();
    const label = isFullscreen ? '전체 화면 종료' : '전체 화면 보기';
    fullscreenButton.setAttribute('aria-label', label);
    fullscreenButton.setAttribute('aria-pressed', String(isFullscreen));
    fullscreenButton.title = label;
  }
  async function toggleFullscreen() {
    const fullscreenElement = currentFullscreenElement();
    const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen || document.webkitCancelFullScreen;
    if (fullscreenElement) {
      if (typeof exitFullscreen !== 'function') {
        showToast('이 브라우저에서는 전체 화면을 종료할 수 없어요.');
        return;
      }
      try { await exitFullscreen.call(document); }
      catch (_) { showToast('전체 화면을 종료하지 못했어요.'); }
      return;
    }
    const root = document.documentElement;
    const requestFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
    if (typeof requestFullscreen !== 'function') {
      showToast('현재 브라우저는 페이지 전체 화면을 지원하지 않아요.');
      return;
    }
    try { await requestFullscreen.call(root); }
    catch (_) { showToast('전체 화면을 시작하지 못했어요. 브라우저의 화면 전환 기능을 확인해 주세요.'); }
  }
  function syncEmoteLauncherPosition() {
    const launcher = document.getElementById('game-series-emote-launcher');
    if (!launcher) return;
    if (isDesktop()) {
      if (launcher.parentElement !== remote) remote.insertBefore(launcher, panel);
      launcher.classList.add('fanpage-emote-remote-attached');
      launcher.classList.remove('fanpage-emote-mobile-attached');
      launcher.classList.remove('fanpage-emote-mobile-floating');
    } else {
      // The emotion launcher is a labelled action, unlike the two icon-only
      // remote controls.  Keep it independently fixed at the lower-right so
      //  its Korean label can remain a readable single line instead of being
      // squeezed into the narrow vertical icon rail.
      if (launcher.parentElement !== view) view.append(launcher);
      launcher.classList.remove('fanpage-emote-remote-attached');
      launcher.classList.remove('fanpage-emote-mobile-attached');
      launcher.classList.add('fanpage-emote-mobile-floating');
    }
  }
  function positionRemote(left, top) {
    const bounds = remote.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - bounds.width - 8);
    const maxTop = Math.max(8, window.innerHeight - bounds.height - 8);
    remote.style.right = 'auto';
    remote.style.transform = 'none';
    remote.style.left = `${Math.max(8, Math.min(maxLeft, left))}px`;
    remote.style.top = `${Math.max(8, Math.min(maxTop, top))}px`;
  }
  function restoreDesktopPosition() {
    if (!isDesktop()) {
      remote.style.left = '';
      remote.style.top = '';
      remote.style.right = '';
      remote.style.transform = '';
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(positionStorageKey) || 'null');
      if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) {
        remote.style.left = '';
        remote.style.top = '';
        remote.style.right = '';
        remote.style.transform = '';
        return;
      }
      const bounds = remote.getBoundingClientRect();
      const spanX = Math.max(0, window.innerWidth - bounds.width - 16);
      const spanY = Math.max(0, window.innerHeight - bounds.height - 16);
      positionRemote(8 + saved.x * spanX, 8 + saved.y * spanY);
    } catch (_) {
      remote.style.left = '';
      remote.style.top = '';
      remote.style.right = '';
      remote.style.transform = '';
    }
  }
  function startRemoteDrag(event) {
    if (!isDesktop() || event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    const bounds = remote.getBoundingClientRect();
    remoteDrag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: bounds.left, top: bounds.top, moved: false };
    remote.classList.add('is-dragging');
    positionRemote(bounds.left, bounds.top);
    try { header.setPointerCapture(event.pointerId); } catch (_) { /* capture may be unavailable */ }
  }
  function moveRemoteDrag(event) {
    if (!remoteDrag || event.pointerId !== remoteDrag.pointerId) return;
    const deltaX = event.clientX - remoteDrag.startX;
    const deltaY = event.clientY - remoteDrag.startY;
    if (!remoteDrag.moved && Math.hypot(deltaX, deltaY) < 4) return;
    remoteDrag.moved = true;
    event.preventDefault();
    positionRemote(remoteDrag.left + deltaX, remoteDrag.top + deltaY);
  }
  function finishRemoteDrag(event) {
    if (!remoteDrag || (event.pointerId !== undefined && event.pointerId !== remoteDrag.pointerId)) return;
    const moved = remoteDrag.moved;
    remoteDrag = null;
    remote.classList.remove('is-dragging');
    if (!moved) return;
    const bounds = remote.getBoundingClientRect();
    const maxLeft = Math.max(1, window.innerWidth - bounds.width - 16);
    const maxTop = Math.max(1, window.innerHeight - bounds.height - 16);
    try {
      localStorage.setItem(positionStorageKey, JSON.stringify({
        x: Math.max(0, Math.min(1, (bounds.left - 8) / maxLeft)),
        y: Math.max(0, Math.min(1, (bounds.top - 8) / maxTop)),
      }));
    } catch (_) { /* position remains usable for this page even when storage is unavailable */ }
  }
  function setExpanded(value) {
    expanded = !!value;
    panel.hidden = isDesktop() ? false : !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? '빠른 이동 리모콘 닫기' : '빠른 이동 리모콘 열기');
    if (!expanded && panel.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    scheduleUpdate();
  }
  function syncDeviceMode() {
    const desktop = isDesktop();
    toggle.hidden = desktop;
    if (desktop) panel.hidden = false;
    else panel.hidden = !expanded;
    syncEmoteLauncherPosition();
    syncMobileIllustratedActions();
    if (!remoteDrag) restoreDesktopPosition();
    scheduleUpdate();
  }
  function scrollToProgress(clientY) {
    const bounds = scrubber.getBoundingClientRect();
    const thumbHeight = thumb.getBoundingClientRect().height;
    const travel = Math.max(1, bounds.height - thumbHeight - 8);
    const progress = Math.max(0, Math.min(1, (clientY - bounds.top - 4 - thumbHeight / 2) / travel));
    const blanketQuilts = view.querySelectorAll('.fanpage-blanket-quilt');
    if (blanketQuilts.length && view._binder) { view._binder.goTo(Math.min(blanketQuilts.length - 1, Math.floor(progress * blanketQuilts.length))); scheduleUpdate(); return; }
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, progress * maxScroll);
  }
  function updateRemote() {
    scrollFrame = 0;
    //  디자인 5(이불): 창은 스크롤되지 않는다. 덮인 이불 순서 + 지금 이불 안 스크롤로 위치를 잡고, 지금 이불 안 칸만 현재 위치로 본다.
    const blanketBody = view.querySelector('.fanpage-blanket-quilt.is-current .fanpage-blanket-body');
    if (view.querySelector('.fanpage-blanket-stack')) {
      const quilts = [...view.querySelectorAll('.fanpage-blanket-quilt')];
      const index = Math.max(0, quilts.findIndex((q) => q.classList.contains('is-current')));
      const inner = blanketBody && blanketBody.scrollHeight > blanketBody.clientHeight
        ? blanketBody.scrollTop / (blanketBody.scrollHeight - blanketBody.clientHeight) : 0;
      const progress = quilts.length ? Math.min(1, (index + inner) / quilts.length) : 0;
      const travel = Math.max(0, scrubber.clientHeight - thumb.offsetHeight - 8);
      thumb.style.transform = `translateY(${travel * progress}px)`;
      scrubber.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
      scrubber.setAttribute('aria-valuetext', `${Math.round(progress * 100)}% 내려옴`);
      let activeIndex = -1;
      sections.forEach((section, i) => {
        const target = document.getElementById(section.id);
        if (!target || !blanketBody?.contains(target)) return;
        if (activeIndex < 0 || target.getBoundingClientRect().top <= window.innerHeight * 0.4) activeIndex = i;
      });
      navButtons.forEach((button, i) => {
        button.classList.toggle('is-active', i === activeIndex);
        if (i === activeIndex) button.setAttribute('aria-current', 'location'); else button.removeAttribute('aria-current');
      });
      return;
    }
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const progress = maxScroll ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0;
    const travel = Math.max(0, scrubber.clientHeight - thumb.offsetHeight - 8);
    thumb.style.transform = `translateY(${travel * progress}px)`;
    scrubber.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    scrubber.setAttribute('aria-valuetext', `${Math.round(progress * 100)}% 내려옴`);
    const marker = window.scrollY + window.innerHeight * 0.4;
    let activeIndex = 0;
    sections.forEach((section, index) => {
      const target = document.getElementById(section.id);
      if (target?.closest('.fanpage-tab-panel')?.hidden) return;
      if (target && target.getBoundingClientRect().top + window.scrollY <= marker) activeIndex = index;
    });
    navButtons.forEach((button, index) => {
      if (index === activeIndex) {
        button.classList.add('is-active'); button.setAttribute('aria-current', 'location');
      } else {
        button.classList.remove('is-active'); button.removeAttribute('aria-current');
      }
    });
  }
  function scheduleUpdate() {
    if (!scrollFrame) scrollFrame = window.requestAnimationFrame(updateRemote);
  }
  function handleScrubberPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault(); dragging = true;
    try { scrubber.setPointerCapture(event.pointerId); } catch (_) { /* capture may be unavailable */ }
    scrollToProgress(event.clientY);
  }
  function handleScrubberPointerMove(event) {
    if (dragging) { event.preventDefault(); scrollToProgress(event.clientY); }
  }
  function endScrubberDrag() { dragging = false; }
  function handleScrubberKeydown(event) {
    const step = event.shiftKey || event.key === 'PageDown' || event.key === 'PageUp' ? 0.16 : 0.035;
    if (event.key === 'Home') { event.preventDefault(); window.scrollTo(0, 0); }
    else if (event.key === 'End') { event.preventDefault(); window.scrollTo(0, document.documentElement.scrollHeight); }
    else if (event.key === 'ArrowDown' || event.key === 'PageDown') { event.preventDefault(); window.scrollBy(0, window.innerHeight * step); }
    else if (event.key === 'ArrowUp' || event.key === 'PageUp') { event.preventDefault(); window.scrollBy(0, -window.innerHeight * step); }
  }
  const onScroll = () => scheduleUpdate();
  const onResize = () => {
    if (remoteDrag && !isDesktop()) {
      const pointerId = remoteDrag.pointerId;
      remote.classList.remove('is-dragging');
      remoteDrag = null;
      try { if (header.hasPointerCapture(pointerId)) header.releasePointerCapture(pointerId); } catch (_) { /* capture may already be released */ }
    }
    syncDeviceMode();
  };
  toggle.addEventListener('click', () => setExpanded(!expanded));
  fullscreenButton.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', syncFullscreenButton);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButton);
  syncFullscreenButton();
  header.addEventListener('pointerdown', startRemoteDrag);
  header.addEventListener('pointermove', moveRemoteDrag);
  header.addEventListener('pointerup', finishRemoteDrag);
  header.addEventListener('pointercancel', finishRemoteDrag);
  header.addEventListener('lostpointercapture', finishRemoteDrag);
  scrubber.addEventListener('pointerdown', handleScrubberPointerDown);
  scrubber.addEventListener('pointermove', handleScrubberPointerMove);
  scrubber.addEventListener('pointerup', endScrubberDrag);
  scrubber.addEventListener('pointercancel', endScrubberDrag);
  scrubber.addEventListener('lostpointercapture', endScrubberDrag);
  scrubber.addEventListener('keydown', handleScrubberKeydown);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  //  디자인 5: 이불 안 스크롤(바깥으로 전달 안 됨)과 이불이 넘어간 뒤에도 위치를 갱신한다.
  document.addEventListener('scroll', scheduleUpdate, { passive: true, capture: true });
  view.addEventListener('transitionend', scheduleUpdate);
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(view);
  }
  if (typeof MutationObserver === 'function') {
    emoteLauncherObserver = new MutationObserver(syncEmoteLauncherPosition);
    emoteLauncherObserver.observe(document.body, { childList: true });
  }
  syncDeviceMode();
  return () => {
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('scroll', scheduleUpdate, { capture: true });
    view.removeEventListener('transitionend', scheduleUpdate);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', syncFullscreenButton);
    document.removeEventListener('webkitfullscreenchange', syncFullscreenButton);
    document.removeEventListener('pointerdown', onStickerToolsOutsidePointer);
    document.removeEventListener('keydown', onStickerToolsKeydown);
    fullscreenButton.removeEventListener('click', toggleFullscreen);
    header.removeEventListener('pointerdown', startRemoteDrag);
    header.removeEventListener('pointermove', moveRemoteDrag);
    header.removeEventListener('pointerup', finishRemoteDrag);
    header.removeEventListener('pointercancel', finishRemoteDrag);
    header.removeEventListener('lostpointercapture', finishRemoteDrag);
    if (emoteLauncherObserver) emoteLauncherObserver.disconnect();
    const emoteLauncher = document.getElementById('game-series-emote-launcher');
    if (emoteLauncher && (emoteLauncher.parentElement === remote || emoteLauncher.parentElement === mobileActions || emoteLauncher.parentElement === view)) {
      document.body.append(emoteLauncher);
      emoteLauncher.classList.remove('fanpage-emote-remote-attached');
      emoteLauncher.classList.remove('fanpage-emote-mobile-attached');
      emoteLauncher.classList.remove('fanpage-emote-mobile-floating');
    }
    if (view._selectFanPageTab) delete view._selectFanPageTab;
    if (view._syncRollingPaperStickerQuickTools) delete view._syncRollingPaperStickerQuickTools;
    if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
    if (resizeObserver) resizeObserver.disconnect();
  };
}

function refreshProfileRouletteAction(page) {
  const actions = $('profileActions');
  if (!actions) return;
  actions.querySelector('#profileRouletteLink')?.remove();
  const url = String(page.profile && page.profile.rouletteUrl || '').trim();
  if (!url) return;
  const link = document.createElement('a');
  link.id = 'profileRouletteLink'; link.className = 'button button-primary';
  link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
  link.textContent = '룰렛 확률 ↗';
  const settings = $('profileSettingsButton');
  actions.insertBefore(link, settings || null);
}

function normalizeBannerImageUrl(value) {
  const link = String(value || '').trim();
  if (!link) return '';
  if (link.length > 2048) throw new Error('배너 이미지 주소는 2,048자 이내로 입력해 주세요.');
  let parsed;
  try { parsed = new URL(link); } catch (_) { throw new Error('배너 이미지 주소를 확인해 주세요.'); }
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
    throw new Error('HTTPS 이미지 주소를 입력해 주세요.');
  }
  return parsed.href;
}

function createBannerSettingsEditor(field, labelText, sourceUrls, options = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'profile-editor-field profile-editor-wide banner-settings-editor';
  const heading = document.createElement('div'); heading.className = 'banner-settings-heading';
  const label = document.createElement('strong'); label.textContent = labelText;
  const add = document.createElement('button'); add.type = 'button'; add.className = 'button banner-settings-add'; add.textContent = '+ 이미지 추가';
  heading.append(label, add);
  const rows = document.createElement('div'); rows.className = 'banner-settings-rows';
  const note = document.createElement('small'); note.className = 'profile-editor-hint';
  const urls = Array.isArray(sourceUrls) ? sourceUrls.filter((url) => typeof url === 'string').slice(0, MAX_BANNER_IMAGE_ITEMS) : [];
  const gridLimit = 6;
  const updateLayout = () => {
    const useGrid = options.layoutSelect?.value === 'grid-2x3';
    [...rows.children].forEach((row, index) => { row.hidden = useGrid && index >= gridLimit; });
    add.disabled = rows.children.length >= (useGrid ? gridLimit : MAX_BANNER_IMAGE_ITEMS);
    note.textContent = useGrid
      ? `2×3 배치는 위에서부터 최대 ${gridLimit}장만 표시해요. 기존에 추가한 나머지 이미지는 기존 방식으로 바꾸면 다시 표시됩니다.`
      : `배너 규격은 약 2045×298px이며, 상단·하단 각각 최대 ${MAX_BANNER_IMAGE_ITEMS}개까지 등록할 수 있어요.`;
  };
  const addRow = (value = '', isExisting = false) => {
    const maxRows = options.layoutSelect?.value === 'grid-2x3' ? gridLimit : MAX_BANNER_IMAGE_ITEMS;
    if (!isExisting && rows.children.length >= maxRows) return;
    const row = document.createElement('div'); row.className = 'banner-settings-row';
    const input = document.createElement('input'); input.type = 'url'; input.maxLength = 2048;
    input.placeholder = 'https://이미지주소'; input.value = value; input.autocomplete = 'url'; input.setAttribute('aria-label', `${labelText} 이미지 주소`);
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button banner-settings-remove';
    remove.textContent = '삭제'; remove.setAttribute('aria-label', `${labelText} 주소 삭제`);
    remove.addEventListener('click', () => { row.remove(); updateLayout(); });
    row.append(input, remove); rows.append(row);
    updateLayout();
  };
  urls.forEach((url) => addRow(url, true));
  add.addEventListener('click', () => addRow());
  if (options.layoutSelect) {
    options.layoutSelect.addEventListener('change', updateLayout);
  }
  updateLayout();
  wrapper.append(heading, rows, note);
  return {
    element: wrapper,
    values() { return [...rows.querySelectorAll('input')].map((input) => input.value.trim()).filter(Boolean); },
  };
}

function renderBannerSection(page, position) {
  const isTop = position === 'top';
  const field = isTop ? 'topBannerImageUrls' : 'bottomBannerImageUrls';
  const useGridLayout = !isTop && page.profile?.bottomBannerLayout === 'grid-2x3';
  const storedUrls = page.profile && page.profile[field];
  const urls = Array.isArray(storedUrls) ? storedUrls.map((url) => {
    try { return normalizeBannerImageUrl(url); } catch (_) { return ''; }
  }).filter(Boolean).slice(0, useGridLayout ? 6 : MAX_BANNER_IMAGE_ITEMS) : [];
  if (!urls.length) return null;

  const section = document.createElement('section');
  section.className = `fan-banner-section fan-banner-${position}${useGridLayout ? ' fan-banner-bottom-grid-2x3' : ''}`;
  section.id = `${position}BannerSection`;
  section.setAttribute('aria-label', `${page.streamer.nickname} ${isTop ? '상단' : '하단'} 배너`);
  const list = document.createElement('div'); list.className = `fan-banner-list${useGridLayout ? ' fan-banner-list-grid-2x3' : ''}`;
  urls.forEach((url, index) => {
    const image = document.createElement('img'); image.className = 'fan-banner-image';
    image.src = url; image.alt = `${page.streamer.nickname} ${isTop ? '상단' : '하단'} 배너 ${index + 1}`;
    image.loading = isTop && index === 0 ? 'eager' : 'lazy'; image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.remove(), { once: true });
    list.append(image);
  });
  section.append(list);
  return section;
}

function profileForLinkSave(source, field, value) {
  const profile = source || {};
  const saved = {
    birthday: String(profile.birthday || ''), mbti: String(profile.mbti || ''),
    major: String(profile.major || ''), debutDate: String(profile.debutDate || ''),
    fanNickname: String(profile.fanNickname || ''), fandomName: String(profile.fandomName || ''),
    contents: Array.isArray(profile.contents) ? profile.contents.filter((item) => typeof item === 'string').slice(0, 8) : [],
    scheduleText: String(profile.scheduleText || ''), rouletteUrl: String(profile.rouletteUrl || ''),
    ogqEmoticonUrl: String(profile.ogqEmoticonUrl || ''),
    // 이용권 없는 디자인 3 미리보기 중에도 다른 설정 저장에는 마지막으로 저장된 디자인을 보낸다.
    layoutDesign: designPreviewSavedLayout(currentPage?.streamer?.id)
      ?? ([1, 2, 3, 4, 5].includes(Number(profile.layoutDesign)) ? Number(profile.layoutDesign) : DEFAULT_FANPAGE_LAYOUT),
    topBannerImageUrls: Array.isArray(profile.topBannerImageUrls) ? profile.topBannerImageUrls.filter((item) => typeof item === 'string').slice(0, MAX_BANNER_IMAGE_ITEMS) : [],
    bottomBannerImageUrls: Array.isArray(profile.bottomBannerImageUrls) ? profile.bottomBannerImageUrls.filter((item) => typeof item === 'string').slice(0, MAX_BANNER_IMAGE_ITEMS) : [],
    bottomBannerLayout: profile.bottomBannerLayout === 'grid-2x3' ? 'grid-2x3' : 'stacked',
    competitionHistory: Array.isArray(profile.competitionHistory) ? profile.competitionHistory.slice(0, 30) : [],
    serverHistory: Array.isArray(profile.serverHistory) ? profile.serverHistory.slice(0, 30) : [],
  };
  saved[field] = value;
  return saved;
}

function normalizeProfileLink(field, value) {
  const link = String(value || '').trim();
  if (!link) return '';
  let parsed;
  try { parsed = new URL(link); } catch (_) { throw new Error('링크 주소를 확인해 주세요.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('HTTPS 링크를 입력해 주세요.');
  }
  if (field === 'rouletteUrl') {
    if (!['weflab.com', 'www.weflab.com'].includes(parsed.hostname) || parsed.port
      || !/^\/user\/[A-Za-z0-9_-]{4,128}\/?$/.test(parsed.pathname)) {
      throw new Error('위플랩 공개 룰렛 사용자 링크를 입력해 주세요.');
    }
    return `https://weflab.com${parsed.pathname.replace(/\/$/, '')}`;
  }
  if (field === 'ogqEmoticonUrl') {
    if (parsed.hostname !== 'ogqmarket.sooplive.com' || parsed.port
      || !/^\/emoticon\/[A-Za-z0-9_-]{8,64}\/?$/.test(parsed.pathname)) {
      throw new Error('SOOP OGQ 이모티콘 상품 주소를 입력해 주세요.');
    }
    return `https://ogqmarket.sooplive.com${parsed.pathname.replace(/\/$/, '')}`;
  }
  return parsed.href;
}

function createProfileLinkEditor(page, field, options) {
  const hasLink = options.hasLink === undefined ? !!options.value : options.hasLink;
  const form = document.createElement('form');
  form.className = 'profile-link-editor';
  if (hasLink) form.classList.add('hidden');
  const label = document.createElement('label');
  label.textContent = options.label;
  const input = document.createElement('input');
  input.type = 'url'; input.name = field; input.maxLength = 300;
  input.placeholder = options.placeholder; input.value = options.value || '';
  input.autocomplete = 'url'; input.setAttribute('aria-label', options.label);
  const save = document.createElement('button');
  save.type = 'submit'; save.className = 'button button-primary';
  save.textContent = '링크 저장';
  const note = document.createElement('small');
  note.className = 'profile-link-editor-note'; note.textContent = options.note;
  const status = document.createElement('p');
  status.className = 'profile-link-editor-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  form.append(label, input, save, note, status);

  let toggleButton = null;
  if (hasLink) {
    toggleButton = document.createElement('button');
    toggleButton.type = 'button'; toggleButton.className = 'button profile-link-edit-button';
    toggleButton.textContent = '링크 수정';
    toggleButton.addEventListener('click', () => {
      const opening = form.classList.contains('hidden');
      form.classList.toggle('hidden', !opening);
      if (opening) input.focus();
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!page.isOwner || save.disabled) return;
    if (!input.checkValidity()) { input.reportValidity(); return; }
    let value;
    try { value = normalizeProfileLink(field, input.value); }
    catch (error) { status.textContent = error.message; status.classList.add('is-error'); input.focus(); return; }
    save.disabled = true; save.textContent = '저장 중…';
    status.textContent = ''; status.classList.remove('is-error');
    try {
      const result = await callSave({
        streamerId: page.streamer.id,
        profile: profileForLinkSave(page.profile, field, value),
      });
      if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
      currentPage.profile = result.data.page.profile;
      page.profile = currentPage.profile;
      const settingsInput = document.querySelector(`#profileSettingsDialog [name="${field}"]`);
      if (settingsInput) settingsInput.value = currentPage.profile[field] || '';
      if (field === 'rouletteUrl') {
        refreshProfileRouletteAction(currentPage);
        rouletteStates.delete(page.streamer.id);
        refreshRouletteSection(page.streamer.id);
      } else if (field === 'youtubeChannelUrl') {
        youtubeStates.delete(page.streamer.id);
        refreshYouTubeSection(page.streamer.id);
        if (value) loadYouTubeVideos(page.streamer.id);
      } else if (field === 'cafeUrl') {
        cafeStates.delete(page.streamer.id);
        refreshCafeSection(page.streamer.id);
        if (value) loadCafePosts(page.streamer.id);
      } else if (field === 'ogqEmoticonUrl') {
        refreshOgqSection(page.streamer.id);
      }
      showToast('링크를 저장했어요.');
      if (typeof options.onSaved === 'function') options.onSaved(value);
    } catch (error) {
      status.textContent = error.message || '링크를 저장하지 못했어요.';
      status.classList.add('is-error');
    } finally {
      save.disabled = false; save.textContent = '링크 저장';
    }
  });

  return { element: form, toggleButton };
}

function renderRouletteSection(page) {
  const profile = page.profile || {};
  const configuredUrl = String(profile.rouletteUrl || '').trim();
  let rouletteUrl;
  try {
    const parsed = new URL(configuredUrl);
    if (parsed.protocol !== 'https:'
      || !['weflab.com', 'www.weflab.com'].includes(parsed.hostname)
      || !/^\/user\/[A-Za-z0-9_-]{4,128}\/?$/.test(parsed.pathname)
      || parsed.username || parsed.password || parsed.port) throw new Error('invalid WeFlab URL');
    rouletteUrl = `https://weflab.com${parsed.pathname.replace(/\/$/, '')}`;
  } catch (_) {
    rouletteUrl = '';
  }

  const section = document.createElement('section');
  section.className = 'content-card roulette-section';
  section.id = 'rouletteSection';
  section.dataset.streamerId = page.streamer.id;
  const heading = document.createElement('div');
  heading.className = 'roulette-heading';
  const copy = document.createElement('div');
  copy.className = 'roulette-heading-copy';
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'WEFLAB ROULETTE';
  const title = document.createElement('h2');
  title.textContent = '룰렛 확률';
  const description = document.createElement('p');
  description.className = 'roulette-description';
  description.textContent = `${page.streamer.nickname}님의 공개 룰렛 확률을 팬페이지 디자인으로 표시합니다.`;
  copy.append(eyebrow, title, description);

  const controls = document.createElement('div');
  controls.className = 'roulette-controls';
  const editor = page.isOwner ? createProfileLinkEditor(page, 'rouletteUrl', {
    label: '위플랩 공개 룰렛 링크', placeholder: 'https://weflab.com/user/아이디',
    note: '공개 룰렛 사용자 페이지 링크를 입력하면 확률표를 불러옵니다.',
    value: configuredUrl, hasLink: !!rouletteUrl,
  }) : null;
  if (rouletteUrl) {
    const openLink = document.createElement('a');
    openLink.className = 'button roulette-open-link';
    openLink.href = rouletteUrl;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.textContent = '위플랩에서 열기 ↗';
    const refreshButton = document.createElement('button');
    refreshButton.type = 'button';
    refreshButton.className = 'button roulette-refresh-button';
    refreshButton.textContent = '↻ 목록 새로고침';
    refreshButton.addEventListener('click', () => loadRouletteData(section, page.streamer.id, true));
    controls.append(openLink, refreshButton);
  }
  if (editor && editor.toggleButton) controls.append(editor.toggleButton);
  const editPrompt = createStreamerEditVerificationPrompt(page, '룰렛 확률 링크');
  if (editPrompt) controls.append(editPrompt);
  heading.append(copy, controls);

  if (!rouletteUrl) {
    const empty = document.createElement('p');
    empty.className = 'profile-link-empty-state';
    empty.textContent = '룰렛 링크가 아직 등록되지 않았어요.';
    section.append(heading, empty);
    if (editor) section.append(editor.element);
    return section;
  }

  const status = document.createElement('p');
  status.className = 'roulette-status';
  status.setAttribute('aria-live', 'polite');
  const viewport = document.createElement('div');
  viewport.className = 'roulette-list-viewport';
  const list = document.createElement('div');
  list.className = 'roulette-groups';
  viewport.append(list);

  const note = document.createElement('p');
  note.className = 'roulette-scroll-note';
  note.textContent = '위플랩에서 공개한 항목과 확률을 팬페이지에 맞춰 표시합니다.';
  section.append(heading, status, viewport, note);
  if (editor) section.append(editor.element);
  renderRouletteData(section, rouletteStates.get(page.streamer.id) || { loading: true });
  loadRouletteData(section, page.streamer.id, false);
  return section;
}

function refreshRouletteSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('rouletteSection');
  if (!section) return;
  section.replaceWith(renderRouletteSection(currentPage));
}

function formatRouletteDateTime(timestamp) {
  if (timestamp === null || timestamp === undefined || timestamp === '') return '';
  const date = new Date(Number(timestamp));
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function rouletteCountLabel(count) {
  const min = Number(count.min);
  const max = Number(count.max);
  const range = min === max ? min.toLocaleString('ko-KR') : `${min.toLocaleString('ko-KR')}~${max.toLocaleString('ko-KR')}`;
  const platformNames = {
    afreeca: 'SOOP', soopg: 'SOOP G', naver: '치지직', youtube: 'YouTube',
    twitch: 'Twitch', cime: '씨미', flextv: '플렉스TV', extdona: '외부후원',
  };
  const platform = platformNames[count.platform] || '';
  return `${platform ? `${platform} ` : ''}${range}개`;
}

function renderRouletteData(section, state) {
  const status = section.querySelector('.roulette-status');
  const list = section.querySelector('.roulette-groups');
  const refreshButton = section.querySelector('.roulette-refresh-button');
  if (!status || !list || !refreshButton) return;

  refreshButton.disabled = !!state.loading;
  refreshButton.textContent = state.loading ? '↻ 불러오는 중…' : '↻ 목록 새로고침';
  list.replaceChildren();

  const roulette = state.data;
  if (roulette && roulette.linked && Array.isArray(roulette.groups) && roulette.groups.length) {
    const sourceDate = roulette.sourceUpdatedAt ? `위플랩 설정 수정 ${roulette.sourceUpdatedAt}` : '';
    const fetchedDate = formatRouletteDateTime(roulette.fetchedAt);
    const freshness = fetchedDate ? `팬페이지 확인 ${fetchedDate}` : '';
    const staleCopy = state.stale ? '위플랩 연결이 원활하지 않아 최근 저장된 데이터를 표시 중 · ' : '';
    const cooldownCopy = state.refreshCoolingDown ? '최근에 새로 확인했어요 · ' : '';
    status.textContent = `${staleCopy}${cooldownCopy}${[sourceDate, freshness].filter(Boolean).join('　·　')}`;

    roulette.groups.forEach((group, index) => {
      const groupElement = document.createElement('section');
      groupElement.className = 'roulette-group';
      const groupHeading = document.createElement('div');
      groupHeading.className = 'roulette-group-heading';
      const countLabels = (Array.isArray(group.counts) ? group.counts : []).map(rouletteCountLabel);
      const count = document.createElement('strong');
      count.className = 'roulette-donation-count';
      count.textContent = countLabels.length ? countLabels.join(' · ') : `룰렛 설정 ${index + 1}`;
      if (Number(group.spins) > 1) count.textContent += ` · ${Number(group.spins)}연차`;
      const itemCount = document.createElement('span');
      itemCount.className = 'roulette-item-count';
      itemCount.textContent = `${group.items.length.toLocaleString('ko-KR')}개 항목`;
      groupHeading.append(count, itemCount);

      const items = document.createElement('div');
      items.className = 'roulette-items';
      group.items.forEach((item) => {
        const row = document.createElement('article');
        row.className = 'roulette-item';
        const itemCopy = document.createElement('div');
        itemCopy.className = 'roulette-item-copy';
        const type = document.createElement('span');
        type.className = 'roulette-item-type';
        type.textContent = item.type || '룰렛';
        const value = document.createElement('strong');
        value.className = 'roulette-item-value';
        value.textContent = item.value || '이름 없음';
        itemCopy.append(type, value);

        const odds = document.createElement('div');
        odds.className = 'roulette-item-odds';
        const probability = document.createElement('strong');
        probability.className = 'roulette-item-probability';
        const percent = item.probability === null || item.probability === undefined ? NaN : Number(item.probability);
        probability.textContent = Number.isFinite(percent) ? `${percent.toLocaleString('ko-KR')}%` : '미등록';
        const meter = document.createElement('span');
        meter.className = 'roulette-item-meter';
        const meterFill = document.createElement('span');
        meterFill.className = 'roulette-item-meter-fill';
        meterFill.style.width = `${Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0}%`;
        meter.append(meterFill);
        odds.append(probability, meter);
        row.append(itemCopy, odds);
        items.append(row);
      });
      groupElement.append(groupHeading, items);
      list.append(groupElement);
    });
    return;
  }

  if (state.loading) {
    status.textContent = '위플랩에서 최신 룰렛 데이터를 확인하고 있어요.';
    const loading = document.createElement('p');
    loading.className = 'roulette-empty loading-bar';
    loading.textContent = '룰렛 항목을 불러오는 중…';
    list.append(loading);
    return;
  }
  status.textContent = '';
  const empty = document.createElement('p');
  empty.className = 'roulette-empty';
  empty.textContent = state.error || '공개된 룰렛 설정을 불러오지 못했어요. 위플랩에서 원본을 확인해 주세요.';
  list.append(empty);
}

async function loadRouletteData(section, streamerId, forceRefresh) {
  const previous = rouletteStates.get(streamerId) || {};
  const state = { ...previous, loading: true, error: '', refreshCoolingDown: false };
  rouletteStates.set(streamerId, state);
  renderRouletteData(section, state);
  try {
    const response = await callRoulette({ streamerId, forceRefresh });
    state.data = response.data.roulette || null;
    state.stale = response.data.stale === true;
    state.refreshCoolingDown = response.data.refreshCoolingDown === true;
  } catch (error) {
    state.stale = !!state.data;
    state.error = error && error.code === 'functions/unauthenticated'
      ? '로그인 정보를 확인한 후 다시 시도해 주세요.'
      : (error && typeof error.message === 'string' && error.message !== 'internal'
        ? error.message
        : '위플랩 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  } finally {
    state.loading = false;
    rouletteStates.set(streamerId, state);
    if (section.isConnected) renderRouletteData(section, state);
  }
}

function renderStreamerStockPrice(page) {
  const stock = page.stock && typeof page.stock.id === 'string' ? page.stock : null;
  const module = document.createElement('div');
  module.className = 'profile-stock-module';
  const link = document.createElement('a');
  link.className = 'profile-stock-card';
  link.href = stock
    ? `https://neezu-crypto.github.io/soop-stock-market/index.html?stockId=${encodeURIComponent(stock.id)}`
    : 'https://neezu-crypto.github.io/soop-stock-market/';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', `${page.streamer.nickname} 주가, 스트리머 주식시장 바로가기`);

  const copy = document.createElement('span'); copy.className = 'profile-stock-copy';
  const eyebrow = document.createElement('span'); eyebrow.className = 'profile-stock-eyebrow';
  eyebrow.textContent = 'STREAMER STOCK';
  const title = document.createElement('strong');
  title.textContent = page.isStreamerOwner ? '현재 내 주가' : '현재 주가';
  const meta = document.createElement('span'); meta.className = 'profile-stock-meta';
  meta.textContent = stock ? `${stock.name} · 출처: 스트리머 주식시장` : '종목 정보를 찾을 수 없어요 · 출처: 스트리머 주식시장';
  copy.append(eyebrow, title, meta);

  const chart = document.createElement('span'); chart.className = 'profile-stock-chart';
  chart.setAttribute('aria-label', '최근 주가 흐름');
  const price = document.createElement('strong'); price.className = 'profile-stock-price';
  price.textContent = stock ? '불러오는 중…' : '종목 미등록';
  const change = document.createElement('span'); change.className = 'profile-stock-change';
  change.textContent = stock ? '0.00%' : '';
  const quote = document.createElement('span'); quote.className = 'profile-stock-quote';
  quote.append(price, change);
  const arrow = document.createElement('span'); arrow.className = 'profile-stock-arrow'; arrow.setAttribute('aria-hidden', 'true'); arrow.textContent = '↗';
  link.append(copy, chart, quote, arrow);

  if (stock) {
    const requestId = stockPriceSparklineRequest;
    let latestPrice = null;
    let history = [];
    let pendingTicks = [];
    let historySeeded = false;

    const recordPrice = (value) => {
      if (!history.length || history[history.length - 1] !== value) {
        history.push(value);
        if (history.length > 20) history.shift();
      }
    };
    const drawQuote = () => {
      const points = history.length >= 2
        ? history.slice(-20)
        : latestPrice === null ? [] : [latestPrice, latestPrice];
      if (points.length) {
        const min = Math.min(...points);
        const max = Math.max(...points);
        const range = max - min || 1;
        const coordinates = points.map((value, index) => {
          const x = points.length === 1 ? 2 : 2 + (index / (points.length - 1)) * 96;
          const y = 32 - ((value - min) / range) * 28;
          return `${x},${y}`;
        }).join(' ');
        const isUp = points[points.length - 1] >= points[0];
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 100 36');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('aria-hidden', 'true');
        svg.classList.add('profile-stock-sparkline');
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        line.setAttribute('points', coordinates);
        line.classList.add('profile-stock-sparkline-line', isUp ? 'is-up' : 'is-down');
        svg.append(line);
        chart.replaceChildren(svg);
        chart.classList.toggle('is-up', isUp);
        chart.classList.toggle('is-down', !isUp);
      }

      if (latestPrice !== null) price.textContent = `${latestPrice.toLocaleString('ko-KR')}원`;
      const baseline = history.length >= 2 ? history[0] : latestPrice;
      const latest = history.length >= 2 ? history[history.length - 1] : latestPrice;
      const percent = baseline > 0 && latest !== null ? ((latest - baseline) / baseline) * 100 : 0;
      const isUp = percent >= 0;
      change.textContent = `${isUp ? '+' : ''}${percent.toFixed(2)}%`;
      change.classList.toggle('is-up', isUp);
      change.classList.toggle('is-down', !isUp);
    };

    stockPriceUnsubscribe = onValue(ref(marketDb, `stocksPublic/${stock.id}`), (snapshot) => {
      const value = snapshot.val();
      const currentPrice = Number(value && value.price);
      if (!snapshot.exists() || !value || value.price === null || value.price === '' || !Number.isFinite(currentPrice)) {
        price.textContent = '주가를 불러올 수 없어요';
        change.textContent = '';
        chart.replaceChildren();
        return;
      }
      latestPrice = currentPrice;
      if (historySeeded) recordPrice(currentPrice);
      else if (!pendingTicks.length || pendingTicks[pendingTicks.length - 1] !== currentPrice) {
        pendingTicks.push(currentPrice);
        if (pendingTicks.length > 20) pendingTicks.shift();
      }
      drawQuote();
      if (typeof value.name === 'string' && value.name.trim()) {
        meta.textContent = `${value.name.trim()} · 출처: 스트리머 주식시장`;
      }
    }, () => {
      price.textContent = '주가를 불러올 수 없어요';
      change.textContent = '';
      chart.replaceChildren();
    });

    // 데이터 절감(2026-12-20): 미니차트는 주식시장 정적 파일(1분마다 갱신)에서 받고, 없을 때만 RTDB를 읽는다.
    // 종목별 작은 파일(수백 바이트). 404는 미니차트가 없는 종목, 받지 못했을 때만 RTDB를 읽는다.
    fetch(`https://storage.googleapis.com/soop-stock-market-fanpage-public/stock-market/v1/spark/${encodeURIComponent(stock.id)}.json?m=${Math.floor(Date.now() / 30000)}`)
      .then((response) => (response.status === 404 ? { sp: [] } : response.ok ? response.json() : null))
      .catch(() => null)
      .then((data) => (data && Array.isArray(data.sp)
        ? data.sp
        : get(ref(marketDb, `sparklines/${stock.id}`)).then((snapshot) => snapshot.val())))
      .then((saved) => {
      if (requestId !== stockPriceSparklineRequest) return;
      history = Array.isArray(saved)
        ? saved.map(Number).filter((item) => Number.isFinite(item) && item > 0).slice(-20)
        : [];
      pendingTicks.forEach(recordPrice);
      pendingTicks = [];
      if (latestPrice !== null) recordPrice(latestPrice);
      historySeeded = true;
      drawQuote();
    }).catch(() => {
      if (requestId !== stockPriceSparklineRequest) return;
      historySeeded = true;
      pendingTicks.forEach(recordPrice);
      pendingTicks = [];
      if (latestPrice !== null) recordPrice(latestPrice);
      drawQuote();
    });
  } else {
    link.classList.add('is-unavailable');
    chart.hidden = true;
    change.hidden = true;
  }
  const attendance = document.createElement('a');
  attendance.className = 'button profile-stock-attendance';
  attendance.href = 'https://neezu-crypto.github.io/soop-stock-market/';
  attendance.target = '_blank';
  attendance.rel = 'noopener noreferrer';
  attendance.setAttribute('aria-label', '스트리머 주식시장에서 출석체크하고 게임머니 받기');
  const gift = document.createElement('span'); gift.className = 'profile-stock-attendance-gift';
  gift.setAttribute('aria-hidden', 'true'); gift.textContent = '🎁';
  const attendanceCopy = document.createElement('span'); attendanceCopy.className = 'profile-stock-attendance-copy';
  const attendanceLineOne = document.createElement('span'); attendanceLineOne.textContent = '출석체크하고';
  const attendanceLineTwo = document.createElement('span'); attendanceLineTwo.textContent = '게임머니 받기';
  attendanceCopy.append(attendanceLineOne, attendanceLineTwo);
  const attendanceArrow = document.createElement('span'); attendanceArrow.className = 'profile-stock-attendance-arrow';
  attendanceArrow.setAttribute('aria-hidden', 'true'); attendanceArrow.textContent = '↗';
  attendance.append(gift, attendanceCopy, attendanceArrow);
  module.append(link, attendance);
  return module;
}

function renderMessengerSection(page) {
  const soopId = String(page.streamer && page.streamer.soopId || '').trim();
  if (!/^[a-z0-9]{2,20}$/i.test(soopId)) return null;
  const isStreamerOwner = page.isStreamerOwner === true;

  const section = document.createElement('section');
  section.className = 'messenger-link-section';
  section.setAttribute('aria-labelledby', 'messengerLinkTitle');

  const copy = document.createElement('div');
  copy.className = 'messenger-link-copy';
  const icon = document.createElement('span');
  icon.className = 'messenger-link-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<svg viewBox="0 0 24 24" focusable="false"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.8-3.2A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01"/></svg>';

  const text = document.createElement('div');
  text.className = 'messenger-link-text';
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'STREAMER MESSENGER';
  const title = document.createElement('h2');
  title.id = 'messengerLinkTitle';
  title.textContent = isStreamerOwner ? '내 메신저 채팅방' : '스트리머와 채팅하기';
  const description = document.createElement('p');
  description.className = 'messenger-link-description';
  description.textContent = isStreamerOwner
    ? '채팅방에서 팬들과 대화를 이어가 보세요.'
    : '팬들과 대화를 이어가 보세요.';
  const note = document.createElement('p');
  note.className = 'messenger-link-note';
  note.textContent = isStreamerOwner
    ? '채팅방이 없다면 메신저에서 먼저 만들어 주세요.'
    : '참여 가능 여부와 권한은 메신저에서 확인합니다.';
  text.append(eyebrow, title, description, note);
  copy.append(icon, text);

  const messengerUrl = new URL('https://neezu-crypto.github.io/streamer-messenger/');
  messengerUrl.searchParams.set('streamer', soopId.toLowerCase());
  const link = document.createElement('a');
  link.className = 'button button-primary messenger-link-button';
  link.href = messengerUrl.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = isStreamerOwner ? '메신저 관리 ↗' : '메신저 입장 ↗';

  section.append(copy, link);
  return section;
}

function formatVodDuration(durationMs) {
  const duration = Number(durationMs);
  if (!Number.isFinite(duration) || duration <= 0) return '';
  const seconds = Math.floor(duration / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function liveStatusStateFor(streamerId) {
  if (!liveStatusStates.has(streamerId)) {
    liveStatusStates.set(streamerId, {
      hasLoaded: false, loading: false, error: '', isLive: false,
      title: '', viewerCount: 0, broadcastId: '', streamUrl: '', thumbnailUrl: '',
    });
  }
  return liveStatusStates.get(streamerId);
}

function renderLiveSection(page) {
  const state = liveStatusStateFor(page.streamer.id);
  const section = document.createElement('section'); section.id = 'liveSection'; section.className = 'live-section';
  const heading = document.createElement('div'); heading.className = 'live-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'LIVE SHORTCUT';
  const title = document.createElement('h2'); title.textContent = '라이브 바로가기';
  const subtitle = document.createElement('p'); subtitle.className = 'live-subtitle'; subtitle.textContent = '방송 중이면 미리보기 썸네일에서 바로 입장할 수 있어요.';
  copy.append(eyebrow, title, subtitle);
  const refresh = document.createElement('button'); refresh.type = 'button';
  refresh.className = 'button live-refresh-button'; refresh.disabled = state.loading;
  refresh.textContent = state.loading ? '확인 중…' : '새로고침';
  refresh.setAttribute('aria-label', '라이브 상태 새로고침');
  refresh.dataset.liveFocus = 'refresh';
  refresh.addEventListener('click', () => { liveStatusStateFor(page.streamer.id).forceNext = true; loadLiveStatus(page.streamer.id); });
  heading.append(copy, refresh);

  const content = document.createElement('div'); content.className = 'live-content';
  if (!state.hasLoaded && !state.error) {
    const message = document.createElement('p'); message.className = 'live-state-message loading-bar';
    message.textContent = '현재 방송 상태를 확인하고 있어요.'; content.append(message);
  } else if (!state.hasLoaded) {
    const message = document.createElement('p'); message.className = 'live-state-message is-error';
    message.textContent = '방송 상태를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'; content.append(message);
  } else if (state.isLive) {
    const card = document.createElement('div'); card.className = 'live-preview-card';
    const preview = document.createElement('a'); preview.className = 'live-preview-link';
    preview.dataset.liveFocus = 'preview';
    preview.href = state.streamUrl; preview.target = '_blank'; preview.rel = 'noopener noreferrer';
    preview.setAttribute('aria-label', `${page.streamer.nickname} 라이브 방송 보기`);
    const frame = document.createElement('span'); frame.className = 'live-thumbnail-frame';
    const image = document.createElement('img'); image.className = 'live-thumbnail';
    image.src = state.thumbnailUrl; image.alt = `${page.streamer.nickname} 방송 미리보기`; image.loading = 'lazy';
    image.addEventListener('error', () => frame.classList.add('has-no-thumbnail'), { once: true });
    const fallback = document.createElement('span'); fallback.className = 'live-thumbnail-fallback'; fallback.textContent = '미리보기 썸네일을 불러올 수 없어요.';
    const badge = document.createElement('span'); badge.className = 'live-badge'; badge.innerHTML = '<i aria-hidden="true"></i> LIVE';
    frame.append(image, fallback, badge); preview.append(frame);

    const details = document.createElement('div'); details.className = 'live-preview-details';
    const info = document.createElement('div'); info.className = 'live-preview-info';
    const liveStatus = document.createElement('span'); liveStatus.className = 'live-status-label'; liveStatus.textContent = '현재 방송 중';
    const broadcastTitle = document.createElement('strong'); broadcastTitle.className = 'live-broadcast-title';
    broadcastTitle.textContent = state.title || '방송을 진행하고 있어요.';
    const viewers = document.createElement('span'); viewers.className = 'live-viewer-count';
    const started = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(state.startedAt || '');
    viewers.textContent = `시청자 ${Number(state.viewerCount || 0).toLocaleString('ko-KR')}명${started ? ` · ${Number(started[1])}월 ${Number(started[2])}일 ${started[3]} 시작` : ''}`;
    info.append(liveStatus, broadcastTitle, viewers);
    const watch = document.createElement('a'); watch.className = 'button button-primary live-watch-button';
    watch.dataset.liveFocus = 'watch';
    watch.href = state.streamUrl; watch.target = '_blank'; watch.rel = 'noopener noreferrer'; watch.textContent = '방송 보러가기 ↗';
    details.append(info, watch); card.append(preview, details); content.append(card);
    if (state.error) {
      const warning = document.createElement('p'); warning.className = 'live-stale-note';
      warning.textContent = '방송 상태를 새로 확인하지 못해 이전 정보를 표시하고 있어요.'; content.append(warning);
    }
  } else {
    const offline = document.createElement('div'); offline.className = 'live-offline-card';
    const mark = document.createElement('span'); mark.className = 'live-offline-mark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = '◷';
    const info = document.createElement('div'); info.className = 'live-offline-copy';
    const message = document.createElement('strong'); message.textContent = '방송이 종료되었어요.';
    const note = document.createElement('span'); note.textContent = '지금은 방송 중이 아닙니다. 다음 방송을 기다려 주세요.';
    info.append(message, note); offline.append(mark, info);
    const station = document.createElement('a'); station.className = 'button live-station-link';
    station.dataset.liveFocus = 'station';
    station.href = page.streamer.soopUrl; station.target = '_blank'; station.rel = 'noopener noreferrer';
    station.append(document.createTextNode('SOOP 방송국 보기'));
    const stationIcon = document.createElement('span'); stationIcon.className = 'live-station-link-icon';
    stationIcon.setAttribute('aria-hidden', 'true'); stationIcon.textContent = '↗';
    station.append(stationIcon);
    offline.append(station); content.append(offline);
    if (state.error) {
      const warning = document.createElement('p'); warning.className = 'live-stale-note';
      warning.textContent = '방송 상태를 새로 확인하지 못해 이전 정보를 표시하고 있어요.'; content.append(warning);
    }
  }
  // 베스트 스트리머 도전 현황(공개 수치 기준 예상, 방송 상태 응답 재사용)
  const bestCard = renderBestStreamerCard({ fanCount: state.fanCount, totalBroadHours: state.totalBroadHours, isBest: state.isBest === true, vodCount: state.vodCount, vodCountedAt: state.vodCountedAt, specialty: state.specialty, replayCount: state.replayCount, replaySeconds: state.replaySeconds, retention: state.retention }, currentPage && currentPage.canManage === true ? () => {
    //  관리자·스트리머 수동 갱신: VOD 수를 바로 다시 센다.
    state.bestForce = true; state.forceNext = true; loadLiveStatus(page.streamer.id);
  } : null, currentPage && currentPage.canManage === true ? async (type, value) => {
    //  다시보기 유지율 근거 직접 입력(유지율 %·방송 횟수·방송 시간 중 하나)
    const result = (await callBestRetention({ streamerId: page.streamer.id, type, value })).data;
    state.retention = result && result.retention ? result.retention : null;
    refreshLiveSection(page.streamer.id);
  } : null);
  if (bestCard) content.append(bestCard);
  const stationCard = renderBroadcastStation(state.station); if (stationCard) content.append(stationCard);
  const broadcastCard = renderBroadcastManager(page); if (broadcastCard) content.append(broadcastCard);
  section.append(heading, content);
  return section;
}

function fillProfileFavoriteCount(element, streamerId) {
  const count = liveStatusStateFor(streamerId).fanCount;
  const known = Number.isFinite(count);
  element.hidden = !known;
  element.textContent = known ? `♥ 즐겨찾기 ${count.toLocaleString('ko-KR')}` : '';
  if (known) element.title = 'SOOP 방송국 즐겨찾기 수'; else element.removeAttribute('title');
}

async function loadLiveStatus(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const state = liveStatusStateFor(streamerId);
  if (state.loading) return;
  // 화면을 다시 그릴 때(공개 사본 → 최신본) 5분 안에 확인한 결과가 있으면 다시 부르지 않는다.
  if (!state.forceNext && state.hasLoaded && Date.now() - (state.loadedAt || 0) < 5 * 60 * 1000) { refreshLiveSection(streamerId); return; }
  state.loading = true; state.error = '';
  const button = $('liveSection')?.querySelector('.live-refresh-button');
  if (button) { button.disabled = true; button.textContent = '확인 중…'; }
  try {
    //  5분 안에 누군가 확인한 결과가 있으면 그 파일을 쓴다(새로고침 버튼은 항상 서버 확인).
    //  스트리머 본인은 서버를 불러 베스트 VOD 수 집계(하루 1번)를 맡긴다.
    const owner = currentPage.isStreamerOwner === true || state.bestForce === true;
    const bestForce = state.bestForce === true; state.bestForce = false;
    const shared = (state.forceNext || owner) ? null : await loadPublicFanPageFile(streamerId, 'live', 5 * 60 * 1000);
    state.forceNext = false;
    let result = shared && shared.live ? shared.live : state.official ? { official: true } : (await callLiveStatus(owner ? { streamerId, owner: true, ...(bestForce ? { force: true } : {}) } : { streamerId })).data;
    //  방송 정보 연동(공식 API) 팬페이지: 1분이 지난 공유 파일이면 공식 상태를 새로 받는다. 연결이 끝났으면 기존 방식으로 한 번 더 확인한다.
    if (result.official === true && !(Date.now() - Number(result.checkedAt) < 60 * 1000)) {
      result = (await callBroadcast({ action: 'live', streamerId })).data;
      if (result.inactive === true) result = (await callLiveStatus({ streamerId })).data;
    }
    if (!currentPage || currentPage.streamer.id !== streamerId) return;
    state.official = result.official === true;
    state.station = state.official && result.station ? result.station : null;
    if (state.official) { state.totalBroadHours = undefined; state.isBest = false; }
    state.hasLoaded = true; state.loadedAt = Date.now();
    state.isLive = result.isLive === true;
    state.title = typeof result.title === 'string' ? result.title : '';
    state.startedAt = state.official && typeof result.startedAt === 'string' ? result.startedAt : '';
    state.viewerCount = Number(result.viewerCount) || 0;
    state.broadcastId = typeof result.broadcastId === 'string' ? result.broadcastId : '';
    state.streamUrl = typeof result.streamUrl === 'string' ? result.streamUrl : '';
    state.thumbnailUrl = typeof result.thumbnailUrl === 'string' ? result.thumbnailUrl : '';
    if (Number.isFinite(result.fanCount) && result.fanCount >= 0) state.fanCount = result.fanCount;
    if (Number.isFinite(result.totalBroadHours) && result.totalBroadHours >= 0) state.totalBroadHours = result.totalBroadHours;
    if (typeof result.isBest === 'boolean') state.isBest = result.isBest;
    if (typeof result.specialty === 'string') state.specialty = result.specialty;
    if (Number.isFinite(result.vodCount) && result.vodCount >= 0) { state.vodCount = result.vodCount; state.vodCountedAt = Number(result.vodCountedAt) || 0; }
    if (Number.isFinite(result.replayCount)) { state.replayCount = result.replayCount; state.replaySeconds = Number(result.replaySeconds) || 0; }
    state.retention = result.retention && typeof result.retention === 'object' ? result.retention : null;
  } catch (_) {
    if (currentPage && currentPage.streamer.id === streamerId) state.error = 'unavailable';
  } finally {
    state.loading = false;
    if (currentPage && currentPage.streamer.id === streamerId) {
      refreshLiveSection(streamerId); refreshKawaiiHeroActions();
      const favorites = document.getElementById('profileFavoriteCount'); if (favorites) fillProfileFavoriteCount(favorites, streamerId);
    }
  }
}

function refreshLiveSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('liveSection');
  if (section) {
    const active = section.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = active && active.dataset.liveFocus;
    const replacement = renderLiveSection(currentPage);
    section.replaceWith(replacement);
    if (focusKey) {
      const focusTarget = [...replacement.querySelectorAll('[data-live-focus]')]
        .find((element) => element.dataset.liveFocus === focusKey)
        || replacement.querySelector('.live-refresh-button');
      focusTarget?.focus({ preventScroll: true });
    }
  }
}

function renderVodSection(page) {
  const vods = page.vods && Array.isArray(page.vods.items)
    ? {
      ...page.vods,
      items: page.vods.items.slice(0, MAX_LOADED_VIDEO_ITEMS),
      available: Math.min(MAX_LOADED_VIDEO_ITEMS, Number(page.vods.available ?? page.vods.total) || 0),
    }
    : { items: [], total: 0, available: 0, refreshedAt: null, generation: '', nextOffset: 0, hasMore: false };
  const streamerId = page.streamer.id;
  const isRefreshing = vodRefreshesInProgress.has(streamerId);
  const isLoadingMore = vodPageLoadsInProgress.has(streamerId);
  const section = document.createElement('section');
  section.className = 'vod-section content-card';
  section.id = 'vodSection';

  const heading = document.createElement('div');
  heading.className = 'vod-heading';
  const headingCopy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'SOOP REPLAYS';
  const title = document.createElement('h2'); title.textContent = '방송 다시보기';
  const count = document.createElement('span'); count.className = 'vod-count'; count.textContent = `전체 ${vods.total.toLocaleString('ko-KR')}개`;
  headingCopy.append(eyebrow, title, count);
  heading.append(headingCopy);

  const actions = document.createElement('div');
  actions.className = 'vod-heading-actions';
  const analytics = document.createElement('a');
  analytics.className = 'button vod-analytics-button';
  analytics.textContent = '시청자 분석';
  analytics.target = '_blank';
  analytics.rel = 'noopener noreferrer';
  const analyticsUrl = new URL('viewer-stats.html', window.location.href);
  analyticsUrl.searchParams.set('streamer', String(page.streamer.soopId || streamerId).trim());
  analytics.href = analyticsUrl.href;
  analytics.setAttribute('aria-label', `${page.streamer.nickname || page.streamer.soopId || streamerId} 시청자 분석을 새 탭에서 열기`);

  if (page.isOwner) {
    const refresh = document.createElement('button');
    refresh.type = 'button'; refresh.className = 'button button-primary vod-refresh-button';
    refresh.textContent = isRefreshing ? '다시보기를 불러오는 중…' : isLoadingMore ? '목록을 불러오는 중…' : '↻ 목록 갱신';
    refresh.disabled = isRefreshing || isLoadingMore;
    refresh.addEventListener('click', async () => {
      if (vodRefreshesInProgress.has(streamerId) || vodPageLoadsInProgress.has(streamerId)) return;
      vodRefreshesInProgress.add(streamerId);
      refresh.disabled = true;
      refresh.textContent = '다시보기를 불러오는 중…';
      replaceVodSectionIfCurrent(streamerId);
      try {
        const result = await callVodRefresh({ streamerId });
        if (result.data && result.data.inProgress) {
          if (currentPage && currentPage.streamer.id === streamerId) {
            showToast('다시보기 목록을 갱신 중이에요. 완료 후 다시 시도해 주세요.');
          }
          return;
        }
        page.vods = result.data.vods;
        if (currentPage && currentPage.streamer.id === streamerId) {
          currentPage.vods = result.data.vods;
          const loadedCount = Number(page.vods.available) || page.vods.items.length;
          showToast(page.vods.total > loadedCount
            ? `최근 다시보기 ${loadedCount.toLocaleString('ko-KR')}개를 불러왔어요. 전체 ${page.vods.total.toLocaleString('ko-KR')}개 중이에요.`
            : `다시보기 ${loadedCount.toLocaleString('ko-KR')}개를 갱신했어요.`);
        }
      } catch (error) {
        if (currentPage && currentPage.streamer.id === streamerId) {
          showToast(error.message || '다시보기 목록을 갱신하지 못했어요.');
        }
      } finally {
        vodRefreshesInProgress.delete(streamerId);
        replaceVodSectionIfCurrent(streamerId);
      }
    });
    actions.append(refresh);
  } else {
    const refreshPrompt = createStreamerEditVerificationPrompt(page, '방송 다시보기 목록');
    if (refreshPrompt) actions.append(refreshPrompt);
  }
  // 2026-12-19 고점체크 종료: 시청자 분석 링크는 더 이상 붙이지 않는다.
  heading.append(actions);

  if (!vods.items.length && !page.isOwner) {
    // 팬 화면: 빈 목록 대신 SOOP 방송국 다시보기로 바로 가는 링크만 보여 준다.
    count.remove();
    const link = document.createElement('a'); link.className = 'button vod-soop-link';
    link.href = page.streamer.soopUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = 'SOOP 방송국에서 다시보기 보기 ↗';
    const wrap = document.createElement('p'); wrap.className = 'vod-empty-state vod-empty-fan'; wrap.append(link);
    section.append(heading, wrap);
    return section;
  }
  const status = document.createElement('p'); status.className = 'vod-refresh-status';
  status.textContent = vods.refreshedAt
    ? `마지막 갱신 ${new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(vods.refreshedAt))}`
    : vods.items.length ? '' : '아직 갱신된 다시보기 목록이 없어요.';
  section.append(heading, status);
  if (vods.total > vods.available) {
    const limitNote = document.createElement('p'); limitNote.className = 'vod-refresh-status';
    limitNote.textContent = `최근 영상 ${vods.available}개까지만 표시해요.`;
    section.append(limitNote);
  }

  if (!vods.items.length) {
    const empty = document.createElement('p'); empty.className = 'vod-empty-state';
    empty.textContent = page.isOwner
      ? '목록 갱신을 눌러 SOOP 다시보기를 가져오세요. 비어 있는 동안 팬에게는 SOOP 방송국 링크만 보여요.'
      : '스트리머가 다시보기 목록을 갱신하면 여기에 표시돼요.';
    section.append(empty);
    return section;
  }

  const scrollbox = document.createElement('div'); scrollbox.className = 'vod-scrollbox';
  const grid = document.createElement('div'); grid.className = 'vod-grid';
  vods.items.forEach((vod) => {
    if (!vod || !/^\d{1,20}$/.test(String(vod.id || ''))) return;
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'vod-card';
    card.setAttribute('aria-label', `${vod.title || '제목 없음'} 재생`);
    card.addEventListener('click', () => openVodPlayer(vod));
    const imageFrame = document.createElement('span'); imageFrame.className = 'vod-thumbnail-frame';
    if (vod.thumbnailUrl) {
      const image = document.createElement('img'); image.className = 'vod-thumbnail';
      image.src = vod.thumbnailUrl; image.alt = ''; image.loading = 'lazy';
      image.addEventListener('error', () => { image.remove(); imageFrame.classList.add('vod-thumbnail-missing'); }, { once: true });
      imageFrame.append(image);
    } else imageFrame.classList.add('vod-thumbnail-missing');
    const duration = formatVodDuration(vod.durationMs);
    if (duration) {
      const badge = document.createElement('span'); badge.className = 'vod-duration'; badge.textContent = duration;
      imageFrame.append(badge);
    }
    const copy = document.createElement('span'); copy.className = 'vod-copy';
    const vodTitle = document.createElement('strong'); vodTitle.className = 'vod-title'; vodTitle.textContent = vod.title || '제목 없음';
    const metadata = document.createElement('span'); metadata.className = 'vod-metadata';
    const date = document.createElement('span'); date.textContent = vod.regDate || '';
    metadata.append(date);
    //  공식 API로 받은 다시보기에는 조회수가 없다.
    if (vod.readCount !== undefined) { const views = document.createElement('span'); views.textContent = `조회 ${Math.max(0, Number(vod.readCount) || 0).toLocaleString('ko-KR')}`; metadata.append(views); }
    copy.append(vodTitle, metadata); card.append(imageFrame, copy); grid.append(card);
  });
  scrollbox.append(grid);
  if (vods.hasMore) {
    const moreRow = document.createElement('div'); moreRow.className = 'vod-more-row';
    const more = document.createElement('button'); more.type = 'button'; more.className = 'button vod-more-button';
    const loading = vodPageLoadsInProgress.has(streamerId);
    const refreshing = vodRefreshesInProgress.has(streamerId);
    more.disabled = loading || refreshing;
    more.textContent = loading ? '목록을 불러오는 중…' : refreshing ? '다시보기 갱신 중…' : `더 보기 (${Math.max(0, vods.available - vods.items.length).toLocaleString('ko-KR')}개 남음)`;
    more.addEventListener('click', () => loadMoreVods(streamerId, vods));
    moreRow.append(more); scrollbox.append(moreRow);
  }
  section.append(scrollbox);
  return section;
}

function youtubeStateFor(streamerId) {
  if (!youtubeStates.has(streamerId)) {
    youtubeStates.set(streamerId, { loading: false, hasLoaded: false, error: '', stale: false, data: null });
  }
  return youtubeStates.get(streamerId);
}

function renderYouTubeSection(page) {
  const channelUrl = String(page.profile && page.profile.youtubeChannelUrl || '').trim();
  const streamerId = page.streamer.id;
  const state = youtubeStateFor(streamerId);
  const editor = page.isOwner ? createProfileLinkEditor(page, 'youtubeChannelUrl', {
    label: 'YouTube 채널 링크', placeholder: 'https://www.youtube.com/@채널명',
    note: '채널 또는 사용자 URL을 입력하면 공개 영상 목록을 표시합니다.', value: channelUrl,
  }) : null;
  const section = document.createElement('section');
  section.className = 'youtube-section content-card';
  section.id = 'youtubeSection';

  const heading = document.createElement('div'); heading.className = 'youtube-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'YOUTUBE VIDEOS';
  const title = document.createElement('h2'); title.textContent = 'YouTube 영상';
  const count = document.createElement('span'); count.className = 'vod-count';
  count.textContent = channelUrl && state.data ? `전체 ${Number(state.data.totalCount || 0).toLocaleString('ko-KR')}개` : '';
  copy.append(eyebrow, title, count);

  const actions = document.createElement('div'); actions.className = 'youtube-heading-actions';
  if (channelUrl) {
    const channel = document.createElement('a'); channel.className = 'button youtube-channel-link';
    channel.href = channelUrl; channel.target = '_blank'; channel.rel = 'noopener noreferrer';
    channel.textContent = '채널 보기 ↗';
    actions.append(channel);
  }
  if (editor && editor.toggleButton) actions.append(editor.toggleButton);
  const channelEditPrompt = createStreamerEditVerificationPrompt(page, 'YouTube 채널');
  if (channelEditPrompt) actions.append(channelEditPrompt);
  if (page.isOwner && channelUrl) {
    const refresh = document.createElement('button'); refresh.type = 'button'; refresh.className = 'button youtube-refresh-button';
    refresh.dataset.youtubeFocus = 'refresh';
    refresh.disabled = state.loading;
    refresh.textContent = state.loading ? '목록 확인 중…' : '↻ 영상 목록 갱신';
    refresh.addEventListener('click', () => loadYouTubeVideos(streamerId, true));
    actions.append(refresh);
  }
  heading.append(copy, actions);
  section.append(heading);

  if (!channelUrl) {
    const empty = document.createElement('p');
    empty.className = 'profile-link-empty-state';
    empty.textContent = 'YouTube 채널 링크가 아직 등록되지 않았어요.';
    section.append(empty);
    if (editor) section.append(editor.element);
    return section;
  }
  if (editor) section.append(editor.element);

  const status = document.createElement('p'); status.className = 'youtube-status';
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  if (state.loading && !state.hasLoaded) {
    status.textContent = '최신 영상을 불러오고 있어요.';
    section.append(status);
    return section;
  }
  if (state.error && !state.hasLoaded) {
    status.classList.add('is-error');
    const message = document.createElement('span'); message.textContent = state.error;
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button youtube-retry-button';
    retry.textContent = '다시 불러오기'; retry.addEventListener('click', () => loadYouTubeVideos(streamerId));
    status.append(message, retry); section.append(status);
    return section;
  }
  if (state.stale) {
    status.classList.add('is-stale'); status.textContent = 'YouTube에 연결하지 못해 이전 목록을 표시하고 있어요.';
    section.append(status);
  }
  const videos = state.data && Array.isArray(state.data.items)
    ? state.data.items.slice(0, MAX_LOADED_VIDEO_ITEMS)
    : [];
  if (!videos.length) {
    const empty = document.createElement('p'); empty.className = 'youtube-empty-state';
    empty.textContent = state.hasLoaded ? '아직 공개된 YouTube 영상이 없어요.' : '최신 영상을 불러오고 있어요.';
    if (!state.hasLoaded) empty.classList.add('is-loading');
    section.append(empty);
    return section;
  }

  const scrollbox = document.createElement('div'); scrollbox.className = 'youtube-scrollbox vod-scrollbox';
  const grid = document.createElement('div'); grid.className = 'youtube-grid vod-grid';
  videos.forEach((video) => {
    if (!video || !/^[A-Za-z0-9_-]{11}$/.test(String(video.id || ''))) return;
    const card = document.createElement('button'); card.type = 'button'; card.className = 'vod-card youtube-video-card';
    card.setAttribute('aria-label', `${video.title || 'YouTube 영상'} 재생`);
    card.addEventListener('click', () => openYouTubePlayer(video));
    const frame = document.createElement('span'); frame.className = 'vod-thumbnail-frame youtube-thumbnail-frame';
    const image = document.createElement('img'); image.className = 'vod-thumbnail';
    image.src = video.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
    image.alt = ''; image.loading = 'lazy';
    image.addEventListener('error', () => { image.remove(); frame.classList.add('youtube-thumbnail-missing'); }, { once: true });
    const play = document.createElement('span'); play.className = 'youtube-play-mark'; play.setAttribute('aria-hidden', 'true'); play.textContent = '▶';
    frame.append(image, play);
    const body = document.createElement('span'); body.className = 'vod-copy';
    const videoTitle = document.createElement('strong'); videoTitle.className = 'vod-title'; videoTitle.textContent = video.title || '제목 없음';
    const metadata = document.createElement('span'); metadata.className = 'vod-metadata';
    const date = document.createElement('span');
    const publishedAt = Date.parse(video.publishedAt || '');
    date.textContent = Number.isFinite(publishedAt)
      ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(new Date(publishedAt))
      : '날짜 정보 없음';
    const platform = document.createElement('span'); platform.textContent = 'YouTube';
    metadata.append(date, platform); body.append(videoTitle, metadata); card.append(frame, body); grid.append(card);
  });
  scrollbox.append(grid); section.append(scrollbox);
  return section;
}

function renderSongbookSection(page) {
  const state = fanPageContentStateFor(page.streamer.id);
  const entries = Array.isArray(page.songbook) ? page.songbook : state.songbook;
  const section = document.createElement('section');
  section.className = 'songbook-section content-card';
  section.id = 'songbookSection';

  const heading = document.createElement('div'); heading.className = 'songbook-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'SONGBOOK';
  const title = document.createElement('h2'); title.textContent = '노래책';
  const count = document.createElement('span'); count.className = 'songbook-count';
  count.textContent = `${entries.length.toLocaleString('ko-KR')}곡`;
  copy.append(eyebrow, title, count); heading.append(copy);
  const songbookEditPrompt = createStreamerEditVerificationPrompt(page, '노래책');
  if (songbookEditPrompt) heading.append(songbookEditPrompt);
  section.append(heading);

  const description = document.createElement('p'); description.className = 'songbook-description';
  description.textContent = '스트리머가 부를 수 있는 노래를 모아뒀어요. 곡을 누르면 팬페이지 안에서 재생됩니다.';
  section.append(description);

  if (page.isOwner) {
    const form = document.createElement('form'); form.className = 'songbook-add-form';
    const input = document.createElement('input'); input.type = 'url'; input.name = 'youtubeUrl';
    input.required = true; input.maxLength = 500; input.placeholder = 'https://www.youtube.com/watch?v=…';
    input.setAttribute('aria-label', '추가할 YouTube 노래 링크');
    const add = document.createElement('button'); add.type = 'submit'; add.className = 'button button-primary';
    add.textContent = '＋ 노래 추가';
    form.append(input, add);
    const hint = document.createElement('small'); hint.className = 'songbook-owner-hint';
    hint.textContent = 'YouTube 영상 링크를 붙여 넣으면 제목과 썸네일을 불러옵니다. 최대 500곡까지 등록할 수 있어요.';
    form.append(hint);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (form.reportValidity()) addSongbookEntry(page, input, add);
    });
    section.append(form);
  }

  if (!entries.length) {
    const empty = document.createElement('p'); empty.className = 'songbook-empty-state';
    if (!state.songbookLoaded) {
      if (state.songbookLoading) { empty.textContent = '노래 목록을 불러오고 있어요.'; empty.classList.add('is-loading'); }
      else if (state.songbookError) {
        empty.textContent = state.songbookError;
        const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button songbook-retry-button';
        retry.textContent = '다시 불러오기'; retry.addEventListener('click', () => loadSongbookEntries(page));
        section.append(empty, retry);
        return section;
      } else empty.textContent = '노래 목록을 불러옵니다.';
    } else {
      empty.textContent = page.isOwner ? '아직 등록한 노래가 없어요. YouTube 링크를 추가해 보세요.' : '아직 등록된 노래가 없어요.';
    }
    section.append(empty);
    return section;
  }

  const list = document.createElement('div'); list.className = 'songbook-list';
  entries.forEach((entry) => {
    if (!entry || !/^[A-Za-z0-9_-]{11}$/.test(String(entry.id || ''))) return;
    const row = document.createElement('div'); row.className = 'songbook-row';
    const play = document.createElement('button'); play.type = 'button'; play.className = 'songbook-entry';
    play.setAttribute('aria-label', `${entry.title || '노래'} 재생`);
    play.addEventListener('click', () => openYouTubePlayer({ id: entry.id, title: entry.title }));
    const frame = document.createElement('span'); frame.className = 'songbook-thumbnail-frame';
    const image = document.createElement('img'); image.className = 'songbook-thumbnail';
    image.src = entry.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(entry.id)}/mqdefault.jpg`;
    image.alt = ''; image.loading = 'lazy'; image.decoding = 'async';
    image.addEventListener('error', () => { image.remove(); frame.classList.add('is-missing'); }, { once: true });
    frame.append(image);
    const details = document.createElement('span'); details.className = 'songbook-entry-details';
    const songTitle = document.createElement('strong'); songTitle.textContent = entry.title || '제목 없음';
    const source = document.createElement('span'); source.textContent = 'YouTube · 팬페이지에서 재생';
    details.append(songTitle, source); play.append(frame, details); row.append(play);
    if (page.isOwner) {
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button songbook-delete-button';
      remove.textContent = '삭제'; remove.setAttribute('aria-label', `${entry.title || '노래'} 삭제`);
      remove.addEventListener('click', () => deleteSongbookEntry(page, entry.id, remove));
      row.append(remove);
    } else {
      const editPrompt = createStreamerEditVerificationPrompt(page, `${entry.title || '노래'} 노래책 항목`);
      if (editPrompt) row.append(editPrompt);
    }
    list.append(row);
  });
  section.append(list);
  return section;
}

async function addSongbookEntry(page, input, button) {
  if (!page.isOwner || button.disabled) return;
  button.disabled = true; button.textContent = '영상 확인 중…';
  try {
    const result = (await callSongbook({ action: 'add', streamerId: page.streamer.id, youtubeUrl: input.value.trim() })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.songbook = rememberFanPageContent(page.streamer.id, 'songbook', result.songbook, true);
    refreshSongbookSection(page.streamer.id);
    showToast('노래를 노래책에 추가했어요.');
  } catch (error) {
    showToast(error.message || '노래를 추가하지 못했어요.');
  } finally {
    button.disabled = false; button.textContent = '＋ 노래 추가';
  }
}

async function deleteSongbookEntry(page, videoId, button) {
  if (!page.isOwner || button.disabled || !confirm('이 노래를 노래책에서 삭제할까요?')) return;
  button.disabled = true;
  try {
    const result = (await callSongbook({ action: 'delete', streamerId: page.streamer.id, videoId })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.songbook = rememberFanPageContent(page.streamer.id, 'songbook', result.songbook, true);
    refreshSongbookSection(page.streamer.id);
    showToast('노래를 노래책에서 삭제했어요.');
  } catch (error) {
    showToast(error.message || '노래를 삭제하지 못했어요.');
    button.disabled = false;
  }
}

function refreshSongbookSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('songbookSection');
  if (section) section.replaceWith(renderSongbookSection(currentPage));
}

function fanPageContentStateFor(streamerId) {
  let state = fanPageContentStates.get(streamerId);
  if (!state) {
    state = {
      songbook: [], songbookLoaded: false, songbookLoading: false, songbookError: '', songbookRevision: 0,
      playedGames: [], playedGamesLoaded: false, playedGamesLoading: false, playedGamesError: '', playedGamesRevision: 0,
    };
    fanPageContentStates.set(streamerId, state);
  }
  return state;
}

function rememberFanPageContent(streamerId, key, value, changed = false) {
  const state = fanPageContentStateFor(streamerId);
  state[key] = Array.isArray(value) ? value : [];
  state[`${key}Loaded`] = true;
  state[`${key}Error`] = '';
  if (changed) state[`${key}Revision`] += 1;
  return state[key];
}

function loadFanPageContent(page) {
  const state = fanPageContentStateFor(page.streamer.id);
  if (state.songbookLoaded) page.songbook = state.songbook;
  else loadSongbookEntries(page);
  if (state.playedGamesLoaded) page.playedGames = state.playedGames;
  else loadPlayedGames(page);
  if (page.profile && page.profile.youtubeChannelUrl) loadYouTubeVideos(page.streamer.id);
  if (page.profile && page.profile.cafeUrl) loadCafePosts(page.streamer.id);
}

async function loadSongbookEntries(page) {
  const streamerId = page.streamer.id;
  const state = fanPageContentStateFor(streamerId);
  if (state.songbookLoaded || state.songbookLoading) return;
  const revision = state.songbookRevision;
  state.songbookLoading = true; state.songbookError = '';
  refreshSongbookSection(streamerId);
  try {
    const result = (await fanFileOrCall(streamerId, 'songbook', DAY_MS, (file) => Array.isArray(file.songbook) && { songbook: file.songbook },
      () => callSongbook({ action: 'list', streamerId }))).data;
    const entries = Array.isArray(result.songbook) ? result.songbook : [];
    if (state.songbookRevision === revision) rememberFanPageContent(streamerId, 'songbook', entries);
  } catch (error) {
    state.songbookError = error.message || '노래 목록을 불러오지 못했어요.';
  } finally {
    state.songbookLoading = false;
    if (currentPage && currentPage.streamer.id === streamerId) {
      currentPage.songbook = state.songbook;
      refreshSongbookSection(streamerId);
    }
  }
}

const LEAGUE_OPGG_REGIONS = [
  ['kr', '한국'], ['jp', '일본'], ['na', '북미'], ['br', '브라질'], ['euw', '유럽 서부'], ['eune', '유럽 북동부'],
  ['tr', '튀르키예'], ['ru', '러시아'], ['lan', '라틴 아메리카 북부'], ['las', '라틴 아메리카 남부'], ['oce', '오세아니아'],
  ['sea', '동남아시아'], ['me', '중동'],
];

bindFanpagePlayedGames({ LEAGUE_OPGG_REGIONS, fanPageContentStateFor, createStreamerEditVerificationPrompt, callPlayedGames, rememberFanPageContent, showToast, $, fanFileOrCall, live: { get currentPage() { return currentPage; } } });
bindFanpageCommentUp({ fanPageMemoryStates, callCommentUp, uiCan, requireFanLoginUi, live: {  } });
bindFanpageMemories({ fanPageMemoryStateFor, createStreamerEditVerificationPrompt, hasRecognizedFanpageAccount, showFanPageModal, $, callMemories, showToast, fanFileOrCall, DAY_MS, live: { get currentPage() { return currentPage; } } });

bindFanpageVideoLibrary({ videoLibraryStates, $, uiCan, showFanPageModal, callVideoLibrary, fanFileOrCall, showToast, live: { get currentPage() { return currentPage; }, get isAdminUser() { return isAdminUser; } } });
function renderOgqSection(page, paired = false) {
  const profile = page.profile || {};
  const streamerId = page.streamer.id;
  let ogqUrl = '';
  let emoticonId = '';
  try {
    ogqUrl = normalizeProfileLink('ogqEmoticonUrl', profile.ogqEmoticonUrl);
    emoticonId = new URL(ogqUrl).pathname.split('/').filter(Boolean).at(-1) || '';
  } catch (_) {}

  const section = document.createElement('section');
  section.className = `ogq-section content-card${paired ? ' fan-feature-ogq-panel' : ''}`;
  section.id = 'ogqSection';
  const heading = document.createElement('div');
  heading.className = 'ogq-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'SOOP OGQ EMOTICONS';
  const title = document.createElement('h2'); title.textContent = 'OGQ 이모티콘';
  copy.append(eyebrow, title);
  const actions = document.createElement('div'); actions.className = 'ogq-heading-actions';
  if (ogqUrl) {
    const openLink = document.createElement('a'); openLink.className = 'button ogq-open-link';
    openLink.href = ogqUrl; openLink.target = '_blank'; openLink.rel = 'noopener noreferrer';
    openLink.textContent = 'OGQ에서 보기 ↗'; actions.append(openLink);
  }
  const editor = page.isOwner ? createProfileLinkEditor(page, 'ogqEmoticonUrl', {
    label: 'SOOP OGQ 이모티콘 링크', placeholder: 'https://ogqmarket.sooplive.com/emoticon/상품ID',
    note: '상품 링크를 등록하면 대표 이미지 미리보기와 OGQ 바로가기를 표시합니다.',
    value: String(profile.ogqEmoticonUrl || ''),
  }) : null;
  if (editor && editor.toggleButton) actions.append(editor.toggleButton);
  const editPrompt = createStreamerEditVerificationPrompt(page, 'OGQ 이모티콘 링크');
  if (editPrompt) actions.append(editPrompt);
  heading.append(copy, actions); section.append(heading);

  if (!ogqUrl || !emoticonId) {
    const empty = document.createElement('p'); empty.className = 'profile-link-empty-state';
    empty.textContent = 'OGQ 이모티콘 링크가 아직 등록되지 않았어요.';
    section.append(empty);
    if (editor) section.append(editor.element);
    return section;
  }

  const preview = document.createElement('a'); preview.className = 'ogq-product-preview';
  preview.href = ogqUrl; preview.target = '_blank'; preview.rel = 'noopener noreferrer';
  const imageFrame = document.createElement('span'); imageFrame.className = 'ogq-product-image-frame';
  const image = document.createElement('img'); image.className = 'ogq-product-image';
  image.src = `https://ogqmarket.img.sooplive.com/sticker/${encodeURIComponent(emoticonId)}/main.png`;
  image.alt = `${page.streamer.nickname} OGQ 이모티콘 대표 이미지`; image.loading = 'lazy'; image.decoding = 'async';
  const fallback = document.createElement('span'); fallback.className = 'ogq-product-image-fallback';
  fallback.textContent = 'OGQ'; fallback.setAttribute('aria-hidden', 'true');
  image.addEventListener('error', () => { image.remove(); imageFrame.classList.add('is-missing'); }, { once: true });
  imageFrame.append(image, fallback);
  const details = document.createElement('span'); details.className = 'ogq-product-details';
  const productLabel = document.createElement('span'); productLabel.className = 'ogq-product-label'; productLabel.textContent = 'SOOP OGQ EMOTICON';
  const productTitle = document.createElement('strong'); productTitle.textContent = '공식 이모티콘 미리보기';
  const productHint = document.createElement('span'); productHint.textContent = '대표 이미지를 누르면 상품 페이지로 이동합니다.';
  details.append(productLabel, productTitle, productHint); preview.append(imageFrame, details); section.append(preview);
  if (editor) section.append(editor.element);
  return section;
}

function refreshOgqSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('ogqSection');
  if (section) section.replaceWith(renderOgqSection(currentPage, section.classList.contains('fan-feature-ogq-panel')));
}

function refreshYouTubeSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('youtubeSection');
  if (!section) return;
  const focused = section.contains(document.activeElement);
  const replacement = renderYouTubeSection(currentPage);
  if (!replacement) { section.remove(); return; }
  section.replaceWith(replacement);
  if (focused) replacement.querySelector('[data-youtube-focus="refresh"]')?.focus({ preventScroll: true });
}

async function loadYouTubeVideos(streamerId, forceRefresh = false) {
  const state = youtubeStateFor(streamerId);
  if (state.loading || (state.hasLoaded && !forceRefresh)) return;
  state.loading = true;
  state.error = '';
  refreshYouTubeSection(streamerId);
  try {
    const response = await callYouTubeVideos({ streamerId, forceRefresh });
    if (!currentPage || currentPage.streamer.id !== streamerId) return;
    const youtube = response.data && response.data.youtube ? response.data.youtube : { items: [], totalCount: 0 };
    state.data = {
      ...youtube,
      items: Array.isArray(youtube.items) ? youtube.items.slice(0, MAX_LOADED_VIDEO_ITEMS) : [],
    };
    state.stale = response.data && response.data.stale === true;
    state.hasLoaded = true;
    if (forceRefresh && state.stale) showToast('YouTube 연결이 원활하지 않아 이전 목록을 유지했어요.');
    else if (forceRefresh && response.data && response.data.refreshCoolingDown) showToast('잠시 전에 갱신했어요.');
    else if (forceRefresh) showToast('YouTube 영상 목록을 갱신했어요.');
  } catch (error) {
    if (!currentPage || currentPage.streamer.id !== streamerId) return;
    state.error = error.message || 'YouTube 영상을 불러오지 못했어요.';
    state.hasLoaded = false;
  } finally {
    state.loading = false;
    refreshYouTubeSection(streamerId);
  }
}

function cafeStateFor(streamerId) {
  if (!cafeStates.has(streamerId)) {
    cafeStates.set(streamerId, { loading: false, hasLoaded: false, error: '', stale: false, data: null });
  }
  return cafeStates.get(streamerId);
}

function renderCafeSection(page) {
  const cafeUrl = String(page.profile && page.profile.cafeUrl || '').trim();
  const streamerId = page.streamer.id;
  const state = cafeStateFor(streamerId);
  const editor = page.isOwner ? createProfileLinkEditor(page, 'cafeUrl', {
    label: '네이버 카페 주소', placeholder: 'https://cafe.naver.com/카페주소',
    note: '카페 홈 또는 전체글보기 주소를 입력하면 공개 게시글을 표시합니다.', value: cafeUrl,
  }) : null;
  const section = document.createElement('section');
  section.className = 'cafe-section content-card';
  section.id = 'cafeSection';

  const heading = document.createElement('div'); heading.className = 'cafe-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'NAVER CAFE';
  const title = document.createElement('h2'); title.textContent = '네이버 카페 전체글보기';
  copy.append(eyebrow, title);
  const actions = document.createElement('div'); actions.className = 'cafe-heading-actions';
  if (cafeUrl) {
    const more = document.createElement('a'); more.className = 'cafe-more-link';
    more.href = (state.data && state.data.cafeListUrl) || cafeUrl;
    more.target = '_blank'; more.rel = 'noopener noreferrer'; more.textContent = '더보기 ↗';
    actions.append(more);
  }
  if (editor && editor.toggleButton) actions.append(editor.toggleButton);
  const editPrompt = createStreamerEditVerificationPrompt(page, '네이버 카페 주소');
  if (editPrompt) actions.append(editPrompt);
  heading.append(copy, actions); section.append(heading);

  if (!cafeUrl) {
    const empty = document.createElement('p');
    empty.className = 'profile-link-empty-state';
    empty.textContent = '네이버 카페 주소가 아직 등록되지 않았어요.';
    section.append(empty);
    if (editor) section.append(editor.element);
    return section;
  }
  if (editor) section.append(editor.element);

  if (state.loading && !state.hasLoaded) {
    const status = document.createElement('p'); status.className = 'cafe-status loading-bar';
    status.setAttribute('role', 'status'); status.textContent = '카페 글 목록을 불러오고 있어요.';
    section.append(status);
    return section;
  }
  if (state.error && !state.hasLoaded) {
    const status = document.createElement('div'); status.className = 'cafe-status is-error';
    const message = document.createElement('span'); message.textContent = state.error;
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button cafe-retry-button';
    retry.textContent = '다시 불러오기'; retry.addEventListener('click', () => loadCafePosts(streamerId));
    status.append(message, retry); section.append(status);
    return section;
  }
  if (state.stale) {
    const stale = document.createElement('p'); stale.className = 'cafe-stale-note';
    stale.textContent = '네이버 카페 연결이 원활하지 않아 이전 목록을 표시하고 있어요.';
    section.append(stale);
  }
  const items = state.data && Array.isArray(state.data.items) ? state.data.items : [];
  if (!items.length) {
    const empty = document.createElement('p'); empty.className = 'cafe-status';
    empty.textContent = state.hasLoaded ? '표시할 공개 게시글이 없어요.' : '카페 글 목록을 불러오고 있어요.';
    if (!state.hasLoaded) empty.classList.add('loading-bar');
    section.append(empty);
    return section;
  }

  const list = document.createElement('div'); list.className = 'cafe-post-list';
  items.forEach((post) => {
    if (!post || !Number.isSafeInteger(Number(post.articleId)) || !/^\d+$/.test(String(post.cafeId || state.data.cafeId || ''))) return;
    const cafeId = String(post.cafeId || state.data.cafeId);
    const articleId = String(post.articleId);
    const row = document.createElement('a'); row.className = 'cafe-post-row';
    row.href = `https://cafe.naver.com/ca-fe/cafes/${encodeURIComponent(cafeId)}/articles/${encodeURIComponent(articleId)}`;
    row.target = '_blank'; row.rel = 'noopener noreferrer';
    const postTitle = document.createElement('span'); postTitle.className = 'cafe-post-title';
    postTitle.textContent = String(post.title || '제목 없음');
    const metadata = document.createElement('span'); metadata.className = 'cafe-post-meta';
    const author = document.createElement('span'); author.className = 'cafe-post-author'; author.textContent = String(post.writer || '');
    const date = document.createElement('time'); date.className = 'cafe-post-date';
    const timestamp = Number(post.writeDate);
    if (Number.isFinite(timestamp)) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(new Date(timestamp));
      const dateParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
      date.dateTime = new Date(timestamp).toISOString();
      date.textContent = `${dateParts.year}.${dateParts.month}.${dateParts.day}.`;
    } else date.textContent = '';
    const comments = document.createElement('span'); comments.className = 'cafe-post-comments';
    comments.textContent = String(Math.max(0, Math.floor(Number(post.commentCount) || 0)));
    comments.setAttribute('aria-label', `댓글 ${comments.textContent}개`);
    metadata.append(author, date, comments); row.append(postTitle, metadata); list.append(row);
  });
  if (!list.childElementCount) {
    const empty = document.createElement('p'); empty.className = 'cafe-status'; empty.textContent = '표시할 공개 게시글이 없어요.';
    section.append(empty);
  } else section.append(list);
  return section;
}

function refreshCafeSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('cafeSection');
  if (!section) return;
  section.replaceWith(renderCafeSection(currentPage));
}

async function loadCafePosts(streamerId) {
  const state = cafeStateFor(streamerId);
  if (state.loading || state.hasLoaded) return;
  state.loading = true;
  state.error = '';
  refreshCafeSection(streamerId);
  try {
    const response = await callCafePosts({ streamerId });
    if (!currentPage || currentPage.streamer.id !== streamerId) return;
    state.data = response.data && response.data.cafe ? response.data.cafe : { items: [] };
    state.stale = response.data && response.data.stale === true;
    state.hasLoaded = true;
  } catch (error) {
    if (!currentPage || currentPage.streamer.id !== streamerId) return;
    state.error = error.message || '카페 글 목록을 불러오지 못했어요.';
  } finally {
    state.loading = false;
    refreshCafeSection(streamerId);
  }
}

bindFanpageCalendar({ calendarStates, fanFileOrCall, callGallery, refreshKawaiiHeroActions, $, loadPublicFanPageFile, callWeeklySchedule, callCalendar, editUiAllowed, isFanpageLayoutThree, createStreamerEditVerificationPrompt, canOpenWeeklyScheduleEditor, showFanPageModal, callScheduleDelete, showToast, callScheduleAdd, weeklyScheduleGraphicStates, callGalleryUploadTarget, callGalleryUploadPrepare, callGalleryImageRegister, designPassPriceCash, formatPreviewRemaining, startDesignPreviewTimer, openDesignPassPurchaseDialog, live: { get currentPage() { return currentPage; }, get isAdminUser() { return isAdminUser; } } });

bindFanpageVideoPlayer({ $, showFanPageModal, canSaveCommentProfile, callCommentProfileSave, showToast, callVodCommentAdd, callVodComments, callVodCommentDelete, live: { get currentPage() { return currentPage; } } });

function replaceVodSectionIfCurrent(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('vodSection');
  if (section) section.replaceWith(renderVodSection(currentPage));
}

// 즐겨찾기 영상은 스케줄 대신 인증 스트리머가 접속할 때 서버가 오래된 채널 일부만 나눠 갱신한다.
// 서버가 작업만 대기열에 올리고 바로 돌려주므로 화면은 기다리지 않고, 브라우저 세션당 한 번만 요청한다.
async function startVideoLibraryAutoSyncOnVisit() {
  if (videoLibraryAutoSyncAttempted) return;
  videoLibraryAutoSyncAttempted = true;
  try { await callVideoLibrary({ action: 'auto-sync' }); }
  catch (error) { console.warn('Video library auto-sync request failed:', error.message || error); }
}

async function refreshVodsOnStreamerVisit(page) {
  const streamerId = String(page && page.streamer && page.streamer.id || '').trim().toLowerCase();
  if (!streamerId || page.isStreamerOwner !== true
    || vodAutoRefreshAttempts.has(streamerId)
    || vodRefreshesInProgress.has(streamerId)) return;

  vodAutoRefreshAttempts.add(streamerId);
  vodRefreshesInProgress.add(streamerId);
  replaceVodSectionIfCurrent(streamerId);
  try {
    const result = await callVodRefresh({ automatic: true });
    if (result.data && result.data.vods && currentPage?.streamer.id === streamerId) {
      currentPage.vods = result.data.vods;
    }
  } catch (error) {
    console.warn('SOOP VOD auto-refresh failed:', error.message || error);
  } finally {
    vodRefreshesInProgress.delete(streamerId);
    replaceVodSectionIfCurrent(streamerId);
  }
}

async function loadMoreVods(streamerId, currentVods) {
  if (vodPageLoadsInProgress.has(streamerId) || vodRefreshesInProgress.has(streamerId)
    || currentVods.items.length >= MAX_LOADED_VIDEO_ITEMS) return;
  vodPageLoadsInProgress.add(streamerId);
  replaceVodSectionIfCurrent(streamerId);
  try {
    const result = await callVodPage({
      streamerId,
      offset: Number(currentVods.nextOffset) || currentVods.items.length,
      generation: currentVods.generation || '',
    });
    if (!currentPage || currentPage.streamer.id !== streamerId) return;
    const nextPage = result.data.vods;
    const knownIds = new Set(currentPage.vods.items.map((vod) => vod.id));
    const addedItems = nextPage.items.filter((vod) => !knownIds.has(vod.id));
    const available = Math.min(MAX_LOADED_VIDEO_ITEMS, Number(nextPage.available ?? nextPage.total) || 0);
    const items = [...currentPage.vods.items, ...addedItems].slice(0, MAX_LOADED_VIDEO_ITEMS);
    currentPage.vods = {
      ...nextPage,
      items,
      available,
      nextOffset: Math.min(MAX_LOADED_VIDEO_ITEMS, nextPage.nextOffset),
      hasMore: items.length < available && nextPage.hasMore,
    };
  } catch (error) {
    if (currentPage && currentPage.streamer.id === streamerId) {
      if (error.code === 'functions/aborted') {
        try {
          const latest = (await callBootstrap({ streamerId })).data;
          if (latest.page && currentPage && currentPage.streamer.id === streamerId) {
            currentPage.vods = latest.page.vods;
            showToast('목록이 갱신되어 최신 상태로 불러왔어요.');
          } else showToast(error.message || '다시보기 목록을 불러오지 못했어요.');
        } catch (reloadError) {
          showToast(reloadError.message || error.message || '다시보기 목록을 불러오지 못했어요.');
        }
      } else showToast(error.message || '다시보기 목록을 불러오지 못했어요.');
    }
  } finally {
    vodPageLoadsInProgress.delete(streamerId);
    replaceVodSectionIfCurrent(streamerId);
  }
}

async function runSearch() {
  const query = $('searchInput').value.trim();
  $('clearSearch').classList.toggle('hidden', !query);
  const hint = $('searchHint');
  if (!query) {
    $('searchResults').replaceChildren();
    hint.textContent = '스트리머의 닉네임이나 방송국 아이디를 입력해 주세요.';
    return;
  }
  hint.textContent = '스트리머를 찾고 있어요…';
  try {
    const result = await callSearch({ query });
    const streamers = Array.isArray(result.data.streamers) ? result.data.streamers : [];
    if (streamers.length) {
      renderList($('searchResults'), streamers);
      hint.textContent = `검색 결과 ${streamers.length}명`;
    } else {
      const empty = document.createElement('div');
      empty.className = 'search-empty search-empty-guidance';
      const title = document.createElement('strong');
      title.className = 'search-empty-guidance-title';
      title.textContent = '찾는 스트리머가 없나요?';
      const description = document.createElement('p');
      description.textContent = '스트리머 인증을 신청하고 승인되면 본인 팬페이지가 생성돼요.';
      const verify = document.createElement('button');
      verify.type = 'button'; verify.className = 'button button-primary search-empty-verify';
      verify.textContent = '스트리머 인증하기';
      verify.addEventListener('click', () => showFanPageModal($('streamerVerifyDialog')));
      empty.append(title, description, verify);
      $('searchResults').replaceChildren(empty);
      hint.textContent = '일치하는 스트리머를 찾지 못했어요.';
    }
  } catch (error) { hint.textContent = error.message || '검색에 실패했어요.'; }
}
let startupVerifyStreamer = null;
function showStartupError(error) {
  const isStreamerNotFound = error && (
    error.code === 'functions/not-found'
    || error.code === 'not-found'
    || /인증된 스트리머 팬페이지를 찾을 수 없습니다|팬페이지를 찾을 수 없습니다/.test(error.message || '')
  );
  $('startupCover').classList.remove('hidden'); // 검색 화면에서 넘어온 경우에도 안내가 보이게
  $('startupCover').classList.add('is-error');
  $('startupCover').classList.toggle('is-not-found', isStreamerNotFound);
  $('startupTitle').textContent = isStreamerNotFound ? '팬페이지를 찾을 수 없어요' : '페이지를 불러오지 못했어요';
  const notOpen = !!(error && error.details && error.details.notOpen);
  $('startupMessage').textContent = isStreamerNotFound
    ? (notOpen
      ? '아직 팬페이지가 열리지 않은 스트리머예요. 방송 활동(누적 10시간·최근 60일 안 방송)과 공개 다시보기 2개 이상이 확인되면 열려요. 스트리머 본인이라면 SOOP 쪽지로 인증하면 바로 열 수 있어요.'
      : '해당 스트리머의 팬페이지가 없습니다. 방송국 아이디가 맞는지 확인해 주세요.')
    : error && error.message ? error.message : '연결 상태를 확인한 뒤 다시 시도해 주세요.';
  $('retryButton').textContent = isStreamerNotFound ? '스트리머 검색으로 이동' : '다시 불러오기';
  $('retryButton').classList.remove('hidden');
  // 2026-12-19 홍보글 링크(#/p/아이디)로 들어온 스트리머가 바로 인증을 시작할 수 있게 한다. 열리지 않은 페이지(notOpen)일 때만.
  startupVerifyStreamer = notOpen && error.details.streamer ? error.details.streamer : null;
  $('startupVerifyButton').classList.toggle('hidden', !startupVerifyStreamer);
  $('retryButton').classList.toggle('button-primary', !startupVerifyStreamer);
}
function revealFanpageShell() {
  $('startupCover').classList.add('hidden');
  $('siteShell').setAttribute('aria-hidden', 'false');
  $('siteShell').classList.add('is-ready');
}
async function loadApp() {
  $('startupCover').classList.remove('is-error');
  $('startupCover').classList.remove('is-not-found');
  $('retryButton').classList.add('hidden');
  $('retryButton').classList.add('button-primary');
  $('startupVerifyButton').classList.add('hidden');
  $('retryButton').textContent = '다시 불러오기';
  $('startupTitle').textContent = '페이지를 준비하고 있어요';
  $('startupMessage').textContent = '로그인 상태와 인증된 스트리머 정보를 확인하고 있습니다.';
  try {
    let requestedId = routeId();
    const meRoute = isMeRoute();
    const meTab = routeTab(); // #/me/<탭>·#/p/<아이디>/<탭> 모두: 본인 페이지로 옮겨 가도 탭은 이어 간다
    if (meRoute) { rememberDeepTab(meTab); history.replaceState(null, '', '#/'); requestedId = ''; }
    //  인증 스트리머 계정은 서버 확인을 기다리지 않고 바로 본인 팬페이지로 연결한다(서버가 뒤에서 다시 확인).
    const ownHint = readOwnStreamerHint();
    if (ownHint && ownHint !== requestedId) {
      history.replaceState(null, '', `#/p/${encodeURIComponent(ownHint)}${meTab ? `/${meTab}` : ''}`);
      requestedId = ownHint;
    }
    const authReady = ensureAuthReady();
    let result;
    let shownFromCache = '';
    let needsOwnershipCheck = false;
    let shownFromSnapshot = false;
    if (requestedId) {
      // 다시 방문: 저장해 둔 공개 사본을 먼저 그리고, 새 데이터가 오면 바뀐 경우에만 다시 그린다.
      const cachedPage = readPageCache(requestedId);
      // 공개 사본(CDN)을 먼저 요청하고, 0.4초 안에 오면 그것으로 바로 그린다. 저장된 사본이 예전 디자인이라
      // 다른 디자인이 잠깐 보였다가 바뀌는 깜빡임을 막는다. 늦으면 지금처럼 저장된 사본을 먼저 그린다.
      const snapshotPromise = loadPublicSnapshot(requestedId);
      if (cachedPage) {
        const early = await Promise.race([snapshotPromise, new Promise((resolve) => setTimeout(() => resolve(undefined), 400))]);
        if (!early) { // 늦거나 사본이 없으면(서버 호출로 넘어감) 저장된 사본을 먼저 보여 준다
          installPageOwnership(cachedPage, false);
          cachedPage.isStreamerOwner = false;
          setVisibleView(cachedPage);
          revealFanpageShell();
          shownFromCache = JSON.stringify(publicPageCopy(cachedPage));
        }
      }
      try {
        const snapshotPage = await snapshotPromise;
        if (snapshotPage) { result = { page: snapshotPage, isAdmin: false, verifiedStreamer: null }; shownFromSnapshot = true; }
        else result = await callPublicBootstrap(requestedId);
        needsOwnershipCheck = true;
      } catch (error) {
        if (String(error.code || '').endsWith('not-found')) { removePageCache(requestedId); throw error; }
        if (shownFromCache) {
          console.warn('최신 팬페이지를 불러오지 못해 저장된 화면을 유지해요:', error.message || error);
          result = { page: cachedPage, isAdmin: false, verifiedStreamer: null };
          needsOwnershipCheck = true;
        } else {
          //  공개 호출이 안 되면 예전 방식(로그인 복원 후 호출)으로 한 번 더 시도한다.
          await authReady;
          result = (await callBootstrap({ streamerId: requestedId })).data;
        }
      }
    } else {
      await authReady;
      result = (await callBootstrap({ streamerId: requestedId })).data;
    }
    if (result.redirectTo && result.redirectTo !== requestedId) {
      history.replaceState(null, '', `#/p/${encodeURIComponent(result.redirectTo)}${meTab ? `/${meTab}` : ''}`);
      requestedId = result.redirectTo;
      result = (await callBootstrap({ streamerId: requestedId })).data;
    }
    if (!needsOwnershipCheck && auth.currentUser && !auth.currentUser.isAnonymous) syncOwnStreamerHint(result);
    if (Array.isArray(result.giftNotices) && result.giftNotices.length) window.setTimeout(() => showFanGiftNotices(result.giftNotices), 600);
    isAdminUser = result.isAdmin === true;
    verifiedStreamerUid = result.verifiedStreamer && auth.currentUser ? auth.currentUser.uid : '';
    verifiedStreamerProfile = result.verifiedStreamer || null;
    verifiedStreamerProfileUid = result.verifiedStreamer && auth.currentUser ? auth.currentUser.uid : '';
    renderAuthControls();
    if (requestedId && !result.page) {
      throw Object.assign(new Error('팬페이지를 찾을 수 없습니다.'), { code: 'not-found' });
    }
    const recentPromise = callRecent(requestedId ? { streamerId: requestedId } : {})
      .then((value) => value.data.streamers)
      .catch((error) => {
        console.warn('Could not load recent fanpages:', error.message || error);
        return [];
      });
    if (!requestedId) {
      const directoryPromise = callSearch({ query: '', includeAll: true })
        .then((value) => Array.isArray(value.data.streamers) ? value.data.streamers : [])
        .catch((error) => {
          console.warn('Could not load the registered streamer directory:', error.message || error);
          return [];
        });
      const [recent, registered] = await Promise.all([recentPromise, directoryPromise]);
      renderList($('recentPages'), recent, true, '최근 방문한 팬페이지가 여기에 표시돼요.');
      renderRegisteredStreamers(registered);
      setVisibleView(null);
      $('searchInput').value = '';
      $('searchInput').oninput = () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(runSearch, 220);
        $('clearSearch').classList.toggle('hidden', !$('searchInput').value);
      };
      $('clearSearch').onclick = () => { $('searchInput').value = ''; runSearch(); $('searchInput').focus(); };
      //  #/me 바로가기인데 본인 팬페이지가 없으면(로그인 전·미인증) 로그인 창으로 이어 준다.
      if (meRoute && !result.verifiedStreamer) window.setTimeout(() => showFanPageModal($('loginChoiceDialog')), 300);
    } else {
      const page = result.page;
      const freshCopy = publicPageCopy(page);
      writePageCache(requestedId, freshCopy);
      const unchanged = shownFromCache && shownFromCache === JSON.stringify(freshCopy);
      page.isStreamerOwner = !!(result.verifiedStreamer && result.verifiedStreamer.id === page.streamer.id);
      // 관리자는 서버가 권한을 확인한 경우에만 스트리머 시점의 설정 UI를 본다.
      installPageOwnership(page, page.unverified !== true && (page.isStreamerOwner || result.isAdmin === true)); // 미인증 페이지는 관리자도 편집 없음
      if (!unchanged) setVisibleView(page);
      openTamagotchiAdminFromDeepLink();
      recentPromise.then((recent) => {
        if (currentPage && currentPage.streamer.id === page.streamer.id) {
          renderList($('recentPages'), recent, true, '최근 방문한 팬페이지가 여기에 표시돼요.');
        }
      });
      if (needsOwnershipCheck) {
        void authReady.then(async (user) => {
          if (!user || routeId() !== requestedId) return;
          const authenticated = (await callBootstrap({ streamerId: requestedId, ownershipOnly: true })).data;
          if (!user.isAnonymous) syncOwnStreamerHint(authenticated);
          if (authenticated.redirectTo && authenticated.redirectTo !== requestedId) {
            history.replaceState(null, '', `#/p/${encodeURIComponent(authenticated.redirectTo)}${meTab ? `/${meTab}` : ''}`);
            void loadApp();
            return;
          }
          isAdminUser = authenticated.isAdmin === true;
          verifiedStreamerUid = authenticated.verifiedStreamer ? user.uid : '';
          verifiedStreamerProfile = authenticated.verifiedStreamer || null;
          verifiedStreamerProfileUid = authenticated.verifiedStreamer ? user.uid : '';
          renderAuthControls();
          if (!currentPage || currentPage.streamer.id !== requestedId) return;
          if (authenticated.designPass) currentPage.designPass = authenticated.designPass;
          if (Array.isArray(authenticated.giftNotices) && authenticated.giftNotices.length) showFanGiftNotices(authenticated.giftNotices);
          const wasOwner = currentPage.isOwner;
          const wasStreamerOwner = currentPage.isStreamerOwner;
          currentPage.isStreamerOwner = !!(authenticated.verifiedStreamer
            && authenticated.verifiedStreamer.id === currentPage.streamer.id);
          installPageOwnership(currentPage, currentPage.unverified !== true && (currentPage.isStreamerOwner || authenticated.isAdmin === true));
          let rerender = wasOwner !== currentPage.isOwner || wasStreamerOwner !== currentPage.isStreamerOwner;
          // 정적 사본은 최대 30초 늦을 수 있어, 편집하는 사람(스트리머·관리자)은 서버 최신본으로 맞춘다.
          if (shownFromSnapshot && currentPage.canManage) {
            try {
              const latest = (await callBootstrap({ streamerId: requestedId })).data;
              if (latest.page && currentPage && currentPage.streamer.id === requestedId
                && JSON.stringify(publicPageCopy(latest.page)) !== JSON.stringify(publicPageCopy(currentPage))) {
                const keep = { canManage: currentPage.canManage, isStreamerOwner: currentPage.isStreamerOwner };
                Object.assign(latest.page, { isStreamerOwner: keep.isStreamerOwner });
                installPageOwnership(latest.page, keep.canManage);
                writePageCache(requestedId, publicPageCopy(latest.page));
                setVisibleView(latest.page);
                rerender = false;
              }
              if (latest.page && latest.page.designPass && currentPage) currentPage.designPass = latest.page.designPass;
            } catch (error) { console.warn('팬페이지 최신본 확인 실패:', error.message || error); }
          }
          if (rerender) renderFanPage(currentPage);
          openTamagotchiAdminFromDeepLink();
        }).catch((error) => console.warn('로그인 상태에 따른 팬페이지 권한 확인 실패:', error.message || error));
      }
    }
    void waitForPageAssets();
    revealFanpageShell();
    if (LOGIN_ASSIST_QUERY) {
      const loginUrl = new URL(location.href);
      loginUrl.searchParams.delete('login');
      history.replaceState(null, '', loginUrl.href);
    }
    if (loginAssistTab) {
      if (hasRecognizedFanpageAccount()) completeLoginAssistTab();
      else window.setTimeout(() => showFanPageModal($('loginChoiceDialog')), 120);
    }
  } catch (error) { showStartupError(error); }
}
$('startupVerifyButton').addEventListener('click', () => {
  const s = startupVerifyStreamer;
  if (!s) return;
  openStreamerVerifyFor({ unverified: true, streamer: { nickname: s.nickname || '', soopId: s.soopId || s.id || routeId(), id: s.id || s.soopId || routeId(), avatarUrl: s.avatarUrl || '' } });
});
$('retryButton').addEventListener('click', () => {
  if ($('startupCover').classList.contains('is-not-found')) {
    history.replaceState(null, '', `${location.pathname}${location.search}#/`);
    loadApp();
    return;
  }
  loadApp();
});
$('openLoginOptions').addEventListener('click', () => showFanPageModal($('loginChoiceDialog')));
//  2026-11-21 공용 버그 제보 창(팬페이지·갤러리·상점 공통). 서버가 로그인 계정인지 판정한다.
setupBugReport({
  service: 'fanpage',
  call: httpsCallable(functions, 'streamerFanPageViewerStatsBugReports'),
  getUid: () => auth.currentUser?.uid || '',
  openLogin: () => showFanPageModal($('loginChoiceDialog')),
  trigger: $('openBugReport'),
});
$('closeLoginChoices').addEventListener('click', () => $('loginChoiceDialog').close());
$('choiceGoogleLogin').addEventListener('click', () => { $('loginChoiceDialog').close(); loginWithGoogle(); });
$('choiceKakaoLogin').addEventListener('click', () => { $('loginChoiceDialog').close(); loginWithKakao(); });
$('closeLoginAssistTab').addEventListener('click', () => {
  window.close();
  window.setTimeout(() => {
    if (!window.closed) $('loginAssistCloseStatus').textContent = '브라우저에서 자동 닫기를 허용하지 않으면 탭의 닫기 버튼을 눌러 주세요.';
  }, 200);
});
// 스트리머 인증 모달: SOOP 검색 → 선택 → 인증 신청 단계.
const VERIFY_SEARCH_DEBOUNCE_MS = 350;
let verifySearchTimer = 0;
let verifySearchSequence = 0;
function setVerifyStatus(message) { $('verificationStatus').textContent = message; }
function updateVerifySubmitState() {
  const manual = !$('verificationManualFields').hidden;
  const ready = !$('verificationSelected').hidden || (manual && $('verificationNickname').value.trim() && $('verificationSoopId').value.trim());
  $('submitStreamerVerification').disabled = !ready;
}
function clearVerifyResults(hint = '') {
  const list = $('verificationSearchResults');
  list.replaceChildren();
  list.hidden = true;
  $('verificationSearchInput').setAttribute('aria-expanded', 'false');
  $('verificationSearchHint').textContent = hint;
}
function showVerifySearchStep() {
  $('verificationSearchStep').hidden = false;
  $('verificationSelected').hidden = true;
  $('verificationNickname').value = '';
  $('verificationSoopId').value = '';
  updateVerifySubmitState();
}
function setVerifyManualMode(on) {
  $('verificationManualFields').hidden = !on;
  $('verificationManualToggle').textContent = on ? '검색으로 돌아가기' : '찾는 스트리머가 없나요? 직접 입력하기';
  if (on) $('verificationNickname').focus({ preventScroll: true });
  updateVerifySubmitState();
}
function selectVerifyStreamer(item) {
  $('verificationNickname').value = item.nickname;
  $('verificationSoopId').value = item.soopId;
  $('verificationSelectedName').textContent = item.nickname;
  $('verificationSelectedId').textContent = ` · ${item.soopId}`;
  const avatar = $('verificationSelectedAvatar');
  applyVerifyAvatar(avatar, item);
  $('verificationSearchStep').hidden = true;
  $('verificationManualFields').hidden = true;
  $('verificationSelected').hidden = false;
  clearVerifyResults();
  setVerifyStatus(`${item.nickname}(${item.soopId}) 님으로 인증을 신청합니다. 맞다면 '인증 신청'을 눌러 주세요.`);
  updateVerifySubmitState();
  $('submitStreamerVerification').focus({ preventScroll: true });
}
const VERIFY_AVATAR_PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="18" fill="#475569"/><circle cx="18" cy="14" r="6" fill="#cbd5e1"/><path d="M6 32c2-7 8-9 12-9s10 2 12 9z" fill="#cbd5e1"/></svg>');
// 인증 모달 미리보기: 서버가 avatarUrl을 비워 보내도 SOOP 프로필 이미지 규칙으로 후보 주소를 만들고, 실패하면 차례로 대체한다.
function verifyAvatarCandidates(item) {
  const id = String(item.soopId || '').toLowerCase();
  const urls = /^[a-z0-9]{2,20}$/.test(id)
    ? avatarUrlCandidates(`https://stimg.sooplive.com/LOGO/${id.slice(0, 2)}/${id}/${id}.jpg`)
    : [];
  if (item.avatarUrl && !urls.includes(item.avatarUrl)) urls.push(item.avatarUrl);
  return urls;
}
function applyVerifyAvatar(img, item) {
  const queue = verifyAvatarCandidates(item);
  img.hidden = false;
  img.onerror = () => {
    if (queue.length) { img.src = queue.shift(); return; }
    img.onerror = null;
    img.src = VERIFY_AVATAR_PLACEHOLDER;
  };
  img.src = queue.length ? queue.shift() : VERIFY_AVATAR_PLACEHOLDER;
}
function renderVerifyResults(streamers) {
  const list = $('verificationSearchResults');
  list.replaceChildren(...streamers.map((item) => {
    const row = document.createElement('li');
    row.setAttribute('role', 'option');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'verification-search-item';
    const avatar = document.createElement('img');
    avatar.className = 'verification-search-avatar';
    avatar.alt = '';
    avatar.width = 36; avatar.height = 36;
    avatar.loading = 'lazy';
    avatar.referrerPolicy = 'no-referrer';
    // 이미지가 없는 계정도 목록 정렬이 흐트러지지 않도록 후보 주소를 차례로 시도한 뒤 기본 아이콘으로 대체한다.
    applyVerifyAvatar(avatar, item);
    const text = document.createElement('span'); text.className = 'verification-search-text';
    const strong = document.createElement('strong'); strong.textContent = item.nickname;
    const id = document.createElement('span'); id.textContent = item.soopId;
    text.append(strong, id);
    button.append(avatar, text);
    button.addEventListener('click', () => selectVerifyStreamer(item));
    row.append(button);
    return row;
  }));
  list.hidden = streamers.length === 0;
  $('verificationSearchInput').setAttribute('aria-expanded', String(streamers.length > 0));
}
//  인증 서버는 신청이 드물어 꺼져 있다가 켜지느라 첫 호출이 2~3초 걸린다. 스트리머를 검색하는 동안
//  확인 전용 호출(checkOnly, 신청 기록·코드를 만들지 않음)을 한 번 보내 서버를 미리 깨워 둔다. 결과는 쓰지 않는다.
let verifyWarmAt = 0;
function warmStreamerVerification() {
  if (Date.now() - verifyWarmAt < 5 * 60 * 1000) return;
  verifyWarmAt = Date.now();
  (async () => {
    if (!auth.currentUser) await waitForAuthRestore();
    if (!auth.currentUser) await signInAnonymously(auth);
    await callStreamerVerification({ source: 'streamer-fanpage', checkOnly: true });
  })().catch(() => {});
}
async function runVerifySearch(query) {
  warmStreamerVerification();
  const sequence = ++verifySearchSequence;
  $('verificationSearchHint').textContent = '검색하고 있어요…';
  try {
    const result = (await callVerifySearch({ query })).data || {};
    if (sequence !== verifySearchSequence) return;
    const streamers = Array.isArray(result.streamers) ? result.streamers : [];
    renderVerifyResults(streamers);
    $('verificationSearchHint').textContent = streamers.length
      ? `${streamers.length}명을 찾았어요. 본인을 선택해 주세요.`
      : '검색 결과가 없어요. 닉네임이나 아이디를 확인하거나 직접 입력해 주세요.';
  } catch (error) {
    if (sequence !== verifySearchSequence) return;
    clearVerifyResults(error?.code === 'functions/resource-exhausted'
      ? '검색이 너무 잦아요. 잠시 후 다시 시도해 주세요.'
      : '검색을 불러오지 못했어요. 아래의 직접 입력하기를 이용해 주세요.');
  }
}
$('verificationSearchInput').addEventListener('input', (event) => {
  window.clearTimeout(verifySearchTimer);
  verifySearchSequence += 1;
  const query = event.target.value.trim();
  if (query.length < 2) { clearVerifyResults(query ? '두 글자 이상 입력해 주세요.' : ''); return; }
  verifySearchTimer = window.setTimeout(() => { void runVerifySearch(query); }, VERIFY_SEARCH_DEBOUNCE_MS);
});
$('verificationSearchInput').addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') {
    const first = $('verificationSearchResults').querySelector('button');
    if (first) { event.preventDefault(); first.focus(); }
  }
});
$('verificationSearchResults').addEventListener('keydown', (event) => {
  const buttons = [...$('verificationSearchResults').querySelectorAll('button')];
  const index = buttons.indexOf(document.activeElement);
  if (index < 0) return;
  if (event.key === 'ArrowDown') { event.preventDefault(); buttons[Math.min(index + 1, buttons.length - 1)].focus(); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); (index === 0 ? $('verificationSearchInput') : buttons[index - 1]).focus(); }
  else if (event.key === 'Escape') { event.preventDefault(); $('verificationSearchInput').focus(); }
});
$('verificationManualToggle').addEventListener('click', () => setVerifyManualMode($('verificationManualFields').hidden));
$('verificationReselect').addEventListener('click', () => {
  showVerifySearchStep();
  setVerifyStatus('검색해서 스트리머를 선택하면 인증 신청 단계로 넘어갑니다.');
  $('verificationSearchInput').focus({ preventScroll: true });
});
['verificationNickname', 'verificationSoopId'].forEach((id) => $(id).addEventListener('input', updateVerifySubmitState));
$('openStreamerVerification').addEventListener('click', () => {
  $('loginChoiceDialog').close();
  showFanPageModal($('streamerVerifyDialog'));
});
$('closeStreamerVerification').addEventListener('click', () => $('streamerVerifyDialog').close());
//  SOOP 통합 로그인(2026-12-23): 로그인·스트리머 인증·후원 연동을 한 번에. 공용 설정 soopVerifyConfig(관리센터 스위치)가 켜져 있을 때만 버튼을 보인다.
//  설정은 인증 창을 처음 열 때 한 번만 읽는다. 최종 허용·판정은 서버(startSoopVerification·confirmSoopVerification)가 한다.
const callStartSoopVerification = authenticatedCallable('startSoopVerification');
let soopVerifyConfigPromise = null;
let soopVerifyPopup = null;
let soopLoginVisible = false;
let soopLoginStartUid = '';
let soopLoginResultAt = 0;
function setSoopVerifyStatus(text) { $('soopVerificationStatus').textContent = text || ''; }
//  SOOP 로그인과 쪽지 인증은 한 화면에 하나씩만 보인다. 쪽지 신청이 진행 중이면 쪽지 화면을 먼저 보인다.
let verifyNoteOnly = false;
function showVerifyPart(available) {
  const soopView = available && !verifyNoteOnly && $('verificationNote').hidden;
  $('verificationSoopLogin').hidden = !soopView;
  $('streamerVerificationForm').classList.toggle('soop-first', soopView);
  $('noteToSoop').hidden = soopView || !available || !$('verificationNote').hidden;
}
function showVerifyNote() { verifyNoteOnly = true; showVerifyPart(soopLoginVisible); $('verificationSearchInput').focus(); }
function refreshSoopVerifyOption() {
  if (!soopVerifyConfigPromise) {
    soopVerifyConfigPromise = get(ref(db, 'soopVerifyConfig')).then((snap) => snap.val() || {}).catch(() => ({}));
  }
  return soopVerifyConfigPromise.then((config) => {
    const visible = config.enabled === true && !!config.clientId && (config.adminOnly === false || isAdminUser);
    showVerifyPart(visible);
    soopLoginVisible = visible;
    return visible;
  });
}
$('soopVerificationAgree').addEventListener('change', (event) => { $('startSoopVerification').disabled = !event.target.checked; });
for (const id of ['streamerVerifyDialog', 'loginChoiceDialog']) {
  new MutationObserver(() => { if ($(id).open) { void refreshSoopVerifyOption(); } }).observe($(id), { attributes: true, attributeFilter: ['open'] });
}
function openSoopLogin() { if ($('loginChoiceDialog').open) $('loginChoiceDialog').close(); showFanPageModal($('streamerVerifyDialog')); }
$('soopToNote').addEventListener('click', showVerifyNote);
$('noteToSoop').addEventListener('click', () => { verifyNoteOnly = false; $('verificationNoteWhy').hidden = true; setSoopVerifyStatus(''); showVerifyPart(soopLoginVisible); });
//  방송을 확인하지 못하면 안내 한 줄과 함께 쪽지 인증으로 바로 이어진다.
const SOOP_NOTE_REASONS = ['not-live', 'sdk-timeout', 'sdk-error', 'sdk-load', 'soop-status-failed', 'soop-id-unavailable', 'not-configured', 'disabled'];
function continueWithNote(reason) {
  setSoopVerifyStatus('');
  $('verificationNoteWhy').textContent = reason === 'not-live' ? '지금은 방송 중이 아니라서 쪽지로 인증할게요.' : '방송을 확인하지 못해서 쪽지로 인증할게요.';
  $('verificationNoteWhy').hidden = false;
  showVerifyNote();
}
$('streamerVerifyDialog').addEventListener('close', () => { verifyNoteOnly = false; $('verificationNoteWhy').hidden = true; });
async function handleSoopVerifyResult(payload) {
  if (!payload || payload.type !== 'soop-verify-result' || !payload.result) return;
  if (payload.at && payload.at === soopLoginResultAt) return; //  postMessage와 storage로 두 번 올 수 있다.
  soopLoginResultAt = payload.at;
  try { localStorage.removeItem('soopVerifyResult'); } catch (_) {}
  const result = payload.result;
  $('startSoopVerification').disabled = !$('soopVerificationAgree').checked;
  if (!result.ok) {
    if (SOOP_NOTE_REASONS.includes(result.reason)) { continueWithNote(result.reason); return; }
    setSoopVerifyStatus(result.message || 'SOOP 로그인을 마치지 못했어요. 다시 시도해 주세요.');
    return;
  }
  if (result.action === 'held') {
    setSoopVerifyStatus('확인 완료 · 관리자 승인을 기다려요.');
    return;
  }
  setSoopVerifyStatus(result.donation === 'linked' ? '로그인·인증·후원 연동을 마쳤어요!' : '로그인했어요. 후원 연동은 마치지 못해 나중에 다시 연동해 주세요.');
  //  콜백 화면이 기존 스트리머 계정으로 바꿔 로그인했으면 이 화면의 로그인 상태가 따라 바뀔 때까지 기다린다.
  if (result.switched && soopLoginStartUid) {
    for (let i = 0; i < 40 && (!auth.currentUser || auth.currentUser.uid === soopLoginStartUid); i += 1) await new Promise((r) => setTimeout(r, 200));
    if (!auth.currentUser || auth.currentUser.uid === soopLoginStartUid) { location.reload(); return; }
  }
  //  본인 팬페이지 연결은 기존 확인 흐름을 그대로 쓴다.
  submitOrCheckStreamerVerification(true);
}
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin) return;
  if (event.data?.type === 'soop-login-before-switch') { event.source?.postMessage({ type: 'soop-login-switch-ready' }, location.origin); return; }
  void handleSoopVerifyResult(event.data);
});
window.addEventListener('storage', (event) => {
  if (event.key !== 'soopVerifyResult' || !event.newValue) return;
  try { handleSoopVerifyResult(JSON.parse(event.newValue)); } catch (_) {}
});
//  같은 탭으로 돌아온 경우(팝업 차단): 남아 있는 결과를 한 번 처리한다.
try {
  const leftover = JSON.parse(localStorage.getItem('soopVerifyResult') || 'null');
  if (leftover && Date.now() - Number(leftover.at || 0) < 10 * 60 * 1000) {
    setTimeout(() => { showFanPageModal($('streamerVerifyDialog')); handleSoopVerifyResult(leftover); }, 1500);
  } else if (leftover) localStorage.removeItem('soopVerifyResult');
} catch (_) {}
//  스트리머 인증은 Google·카카오 대신 쓰는 계정 보호 수단이라 익명 계정에서도 시작할 수 있다(기존 쪽지 인증과 같음).
$('startSoopVerification').addEventListener('click', () => {
  const button = $('startSoopVerification');
  button.disabled = true;
  soopLoginStartUid = auth.currentUser?.uid || '';
  setSoopVerifyStatus('SOOP 로그인 창을 여는 중…');
  //  팝업은 클릭 직후 열어야 차단되지 않는다. 주소는 서버 응답 뒤에 넣는다.
  const width = 520, height = 760;
  const left = Math.max(0, Math.round((window.screenX || 0) + ((window.outerWidth || width) - width) / 2));
  const top = Math.max(0, Math.round((window.screenY || 0) + ((window.outerHeight || height) - height) / 2));
  soopVerifyPopup = window.open('', 'soopVerify', `width=${width},height=${height},left=${left},top=${top}`);
  callStartSoopVerification({ service: 'fanpage', agreed: $('soopVerificationAgree').checked }).then((res) => {
    const data = res.data || {};
    try { localStorage.setItem('soopVerifyPending', JSON.stringify({ state: data.state, returnUrl: location.pathname + location.search + location.hash, at: Date.now() })); } catch (_) {}
    if (soopVerifyPopup && !soopVerifyPopup.closed) {
      soopVerifyPopup.location.href = data.authUrl;
      setSoopVerifyStatus('열린 창에서 로그인해 주세요.');
      const popup = soopVerifyPopup;
      const timer = setInterval(() => { //  로그인 창을 그냥 닫으면 버튼을 다시 켠다.
        if (!popup.closed) return;
        clearInterval(timer);
        if ($('soopVerificationStatus').textContent !== '열린 창에서 로그인해 주세요.') return;
        button.disabled = !$('soopVerificationAgree').checked;
        setSoopVerifyStatus('');
      }, 1000);
    } else {
      location.href = data.authUrl;
    }
  }).catch((error) => {
    if (soopVerifyPopup && !soopVerifyPopup.closed) soopVerifyPopup.close();
    button.disabled = false;
    setSoopVerifyStatus(error?.message || 'SOOP 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
  });
});
$('checkStreamerVerification').addEventListener('click', () => submitOrCheckStreamerVerification(true));
$('renewVerificationCode').addEventListener('click', () => submitOrCheckStreamerVerification(false, true));
$('streamerVerificationForm').addEventListener('submit', (event) => {
  event.preventDefault();
  submitOrCheckStreamerVerification(false);
});
$('logoutButton').addEventListener('click', logout);
$('openAdminStats').addEventListener('click', () => {
  if (!isAdminUser) return;
  showFanPageModal($('adminStatsDialog'));
  loadAdminStats();
  loadAdminDesignFeedback();
  loadAdminTamagotchiApplications();
});
$('closeAdminStats').addEventListener('click', () => $('adminStatsDialog').close());
$('refreshAdminStats').addEventListener('click', loadAdminStats);
$('viewerStatsAdminDataRange').addEventListener('change', () => {
  if (latestViewerStatsAdminUsage) renderViewerStatsUsage(latestViewerStatsAdminUsage);
});
$('refreshDesignFeedback').addEventListener('click', loadAdminDesignFeedback);
$('refreshTamagotchiApplications').addEventListener('click', loadAdminTamagotchiApplications);
$('adminTamagotchiApplicationFilter').addEventListener('change', renderAdminTamagotchiApplications);
$('adminTamagotchiApplicationList').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-tamagotchi-action][data-streamer-id][data-application-id]');
  if (!button || !isAdminUser) return;
  const action = button.dataset.tamagotchiAction;
  const reviewNote = prompt(action === 'approve'
    ? '신청자에게 전달할 승인 메모 (선택 사항)'
    : '신청자에게 전달할 보완 요청 내용을 적어 주세요.');
  if (reviewNote === null) return;
  if (action === 'reject' && !reviewNote.trim()) {
    $('adminTamagotchiApplicationStatus').textContent = '보완 요청 사유를 입력해 주세요.';
    return;
  }
  button.disabled = true;
  $('adminTamagotchiApplicationStatus').textContent = action === 'approve' ? '신청서를 승인하고 있어요.' : '보완 요청을 보내고 있어요.';
  try {
    await callTamagotchiApplications({
      action: 'review',
      streamerId: button.dataset.streamerId,
      applicationId: button.dataset.applicationId,
      decision: action,
      reviewNote: reviewNote.trim(),
    });
    await loadAdminTamagotchiApplications();
  } catch (error) {
    $('adminTamagotchiApplicationStatus').textContent = error.message || '신청서를 처리하지 못했어요.';
    button.disabled = false;
  }
});
$('openDesignFeedback').addEventListener('click', () => {
  const activeId = routeId().toLowerCase();
  const streamer = currentPage?.streamer && String(currentPage.streamer.id || '').toLowerCase() === activeId
    ? currentPage.streamer
    : null;
  $('designFeedbackContext').textContent = streamer
    ? `대상: ${streamer.nickname} 팬페이지 · 인증 스트리머만 제출할 수 있어요.`
    : '대상: 사이트 전체 · 인증 스트리머만 제출할 수 있어요.';
  $('designFeedbackStatus').textContent = '';
  $('designFeedbackStatus').classList.remove('is-error');
  $('designFeedbackForm').reset();
  showFanPageModal($('designFeedbackDialog'));
  updateDesignFeedbackEligibility();
});
$('closeDesignFeedback').addEventListener('click', () => $('designFeedbackDialog').close());
$('cancelDesignFeedback').addEventListener('click', () => $('designFeedbackDialog').close());
$('designFeedbackForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const submit = $('submitDesignFeedback');
  const status = $('designFeedbackStatus');
  const profileReady = !!(
    auth.currentUser
    && verifiedStreamerUid === auth.currentUser.uid
    && verifiedStreamerProfileUid === auth.currentUser.uid
    && verifiedStreamerProfile
  );
  if (!profileReady) {
    status.textContent = auth.currentUser && verifiedStreamerUid === auth.currentUser.uid
      ? '인증 프로필을 불러오고 있어요. 잠시 후 다시 시도해 주세요.'
      : '스트리머 인증을 완료한 계정만 문의를 보낼 수 있어요.';
    return;
  }
  submit.disabled = true;
  status.classList.remove('is-error');
  status.textContent = '의견을 접수하고 있어요.';
  try {
    const activeId = routeId().toLowerCase();
    const streamerId = currentPage?.streamer && String(currentPage.streamer.id || '').toLowerCase() === activeId
      ? String(currentPage.streamer.id || '').trim().toLowerCase()
      : '';
    await callDesignFeedback({
      action: 'submit',
      category: $('designFeedbackCategory').value,
      title: $('designFeedbackTitleInput').value.trim(),
      content: $('designFeedbackMessage').value.trim(),
      streamerId,
    });
    form.reset();
    $('designFeedbackDialog').close();
    showToast('디자인 문의 / 건의를 접수했어요.');
  } catch (error) {
    status.classList.add('is-error');
    status.textContent = error.message || '건의를 접수하지 못했어요. 잠시 후 다시 시도해 주세요.';
  } finally {
    updateDesignFeedbackEligibility();
  }
});
$('adminDesignFeedbackList').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-design-feedback-action][data-feedback-id]');
  if (!button || !isAdminUser) return;
  const action = button.dataset.designFeedbackAction;
  const feedbackId = button.dataset.feedbackId;
  if (action === 'delete' && !confirm('이 건의를 삭제할까요?')) return;
  button.disabled = true;
  $('adminDesignFeedbackStatus').textContent = action === 'delete' ? '건의를 삭제하고 있어요.' : '처리 상태를 저장하고 있어요.';
  try {
    await callDesignFeedback({
      action,
      feedbackId,
      status: button.dataset.feedbackStatus,
    });
    await loadAdminDesignFeedback();
  } catch (error) {
    $('adminDesignFeedbackStatus').textContent = error.message || '건의를 처리하지 못했어요.';
    button.disabled = false;
  }
});
$('refreshViewerSubscriptionRequests').addEventListener('click', loadAdminViewerSubscriptionRequests);
$('viewerSubscriptionAdminList').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-subscription-action][data-request-id]');
  if (!button || !isAdminUser) return;
  const action = button.dataset.subscriptionAction;
  const requestId = button.dataset.requestId;
  if (action === 'reject' && !confirm('이 구독 신청을 거절할까요?')) return;
  button.disabled = true;
  $('viewerSubscriptionAdminStatus').textContent = action === 'approve'
    ? '승인 처리 중이에요.'
    : '신청을 거절하고 있어요.';
  try {
    await callAdminViewerSubscriptionRequests({ action, requestId });
    await loadAdminViewerSubscriptionRequests();
  } catch (error) {
    $('viewerSubscriptionAdminStatus').textContent = error.message || '신청을 처리하지 못했어요.';
    button.disabled = false;
  }
});
$('adminStatsSearch').addEventListener('input', () => {
  if (adminStatsData) renderAdminStatsList(adminStatsData.streamers);
});
window.addEventListener('hashchange', loadApp);
loadApp();

async function submitOrCheckStreamerVerification(checkOnly, renewOnly = false) {
  const submitButton = $('submitStreamerVerification');
  const checkButton = $('checkStreamerVerification');
  const status = $('verificationStatus');
  const nickname = $('verificationNickname').value.trim();
  const soopId = $('verificationSoopId').value.trim().toLowerCase();
  if (!checkOnly && !renewOnly && !/^[A-Za-z0-9]{2,20}$/.test(soopId)) {
    status.textContent = '스트리머를 검색해 선택하거나, 직접 입력에서 SOOP 아이디(영문·숫자 2~20자)를 확인해 주세요.';
    return;
  }
  if (!checkOnly && !renewOnly && !nickname) {
    status.textContent = '스트리머 닉네임을 입력해 주세요.';
    return;
  }
  const renewButton = $('renewVerificationCode');
  submitButton.disabled = true;
  checkButton.disabled = true;
  renewButton.disabled = true;
  status.textContent = checkOnly ? '인증 상태를 확인하고 있어요.' : renewOnly ? '새 코드를 발급하고 있어요.' : '인증 신청을 접수하고 있어요.';
  try {
    const previousText = $('verificationNoteCode').textContent.trim();
    const previousCode = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(previousText) ? previousText : '';
    if (!auth.currentUser) await waitForAuthRestore();
    if (!auth.currentUser) await signInAnonymously(auth);
    const payload = { source: 'streamer-fanpage', checkOnly };
    if (!checkOnly && !renewOnly) Object.assign(payload, { nickname, soopId });
    const result = (await callStreamerVerification(payload)).data || {};
    if (result.action === 'already-verified' || result.action === 'auto-approved') {
      status.textContent = '인증이 확인됐어요. 본인 팬페이지로 이동합니다.';
      markLoginLinked();
      if (loginAssistTab) completeLoginAssistTab();
      else setTimeout(() => location.reload(), 500);
      return;
    }
    if (result.action === 'switch') {
      status.textContent = '이미 인증된 계정이 확인됐어요.';
      if (await confirmAccountSwitch()) {
        await signInWithCustomToken(auth, result.customToken);
        preserveLoginAssistTabForReload();
        location.reload();
      }
      return;
    }
    if (result.action === 'pending') {
      const note = $('verificationNote');
      const canSendNote = result.noteEligible === true || (!result.isSwitch && result.noteEligible !== false);
      note.hidden = !canSendNote;
      if (canSendNote) {
        const code = Number(result.verificationCodeExpiresAt) > Date.now()
          ? result.verificationCode || (checkOnly ? previousCode : '') : '';
        const codeButton = $('verificationNoteCode');
        codeButton.textContent = code || '코드 없음';
        codeButton.disabled = !code;
        $('verificationNoteStatus').textContent = code ? '' : (!checkOnly && !renewOnly
          ? '이미 접수된 신청이라 코드를 다시 보여드릴 수 없어요. 코드를 이미 보냈다면 아래 "승인 여부 확인"을, 코드를 잃어버렸다면 "새 코드 발급"을 눌러 주세요. (새 코드는 직전 발급 1분 후부터 가능해요)'
          : '코드가 없거나 만료됐어요. 새 코드를 발급해주세요.');
        codeButton.onclick = async () => {
          try { await navigator.clipboard.writeText(code); $('verificationNoteStatus').textContent = '복사했어요. 쪽지 본문에 붙여넣어 보내주세요.'; }
          catch (_) { $('verificationNoteStatus').textContent = '코드를 선택해 직접 복사해주세요.'; }
        };
      }
      status.textContent = result.isSwitch
        ? (canSendNote
          ? '계정 전환 신청이 접수됐어요. 기존 인증 스트리머의 SOOP 아이디로 코드를 보내면 확인 후 이 기기에서도 기존 계정으로 전환됩니다.'
          : '계정 전환 신청은 관리자 수동 검수가 필요합니다.')
        : checkOnly
          ? `${result.nickname || '스트리머'} 인증은 아직 검토 중이에요. 승인 후 다시 확인해 주세요.`
          : (canSendNote && !renewOnly && !result.verificationCode
            ? '이미 인증 신청이 접수되어 있어요. SOOP 쪽지의 발신자 아이디와 코드를 대조해 자동 승인합니다.'
            : '인증 신청을 접수했어요. SOOP 쪽지의 발신자 아이디와 코드를 대조해 자동 승인합니다.');
      return;
    }
    throw new Error('인증 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
  } catch (error) {
    console.error('Streamer verification failed:', error);
    status.textContent = error.message || '인증 요청에 실패했어요. 잠시 후 다시 시도해 주세요.';
  } finally {
    updateVerifySubmitState();
    checkButton.disabled = false;
    renewButton.disabled = false;
  }
}
