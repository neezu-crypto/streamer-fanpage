import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken as getAppCheckToken } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app-check.js';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithPopup, signInWithCustomToken, linkWithPopup, signOut, GoogleAuthProvider } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-functions.js';
import { getDatabase, ref, get, onValue } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';
import { setupFanpageBlanket, teardownFanpageBlanket } from './fanpage-layout-5.mjs?v=20261214-blanket5';
import { createTutorialVideoButton, closeTutorialVideo } from './fanpage-tutorial-video.mjs?v=20261127-video1';
import { setupBugReport } from './bug-report.js?v=20261121-bug1';
import { renderIntroDeckSection } from './intro-deck-view.js?v=20261124-editor1';
import { renderQnaSection } from './qna-view.js?v=20261214-qna15';
import { renderBestStreamerCard } from './best-streamer-check.mjs?v=20261129-best14';
import { drainRollingPaperStickerMoveQueue } from './rolling-paper-sticker-moves.mjs?v=20261030-sticker-drag-queue';
import { weeklyTemplate, isWeeklyTemplateId, isPremiumWeeklyTemplate, WEEKLY_TEMPLATES, WEEKLY_WIDTH, WEEKLY_HEIGHT } from './weekly-schedule-templates.mjs?v=20261112-lb1';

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
const YOUTUBE_PLAYER_VOLUME_STORAGE_KEY = 'streamerFanPage.youtubePlayerVolume';
const DEFAULT_YOUTUBE_PLAYER_VOLUME = 50;
const buttonClickAudio = new Audio(new URL('./assets/sounds/button-click.mp3', import.meta.url).href);
const modalOpenAudio = new Audio(new URL('./assets/sounds/modal-open.mp3', import.meta.url).href);
const saveButtonAudio = new Audio(new URL('./assets/sounds/save-button.mp3', import.meta.url).href);
const catPawCloseAudio = new Audio(new URL('./assets/sounds/cat-paw-close.mp3', import.meta.url).href);
const catPawCloseArtwork = new Image();
catPawCloseArtwork.src = new URL('./assets/fanpage-kawaii/cat-paw-close.svg', import.meta.url).href;
let youtubeIframeApiPromise = null;
let youtubePlayer = null;
let youtubePlayerGeneration = 0;
function readYouTubePlayerVolume() {
  try {
    const stored = localStorage.getItem(YOUTUBE_PLAYER_VOLUME_STORAGE_KEY);
    if (stored === null) return DEFAULT_YOUTUBE_PLAYER_VOLUME;
    const volume = Number(stored);
    return Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : DEFAULT_YOUTUBE_PLAYER_VOLUME;
  } catch (_) {
    return DEFAULT_YOUTUBE_PLAYER_VOLUME;
  }
}
function setYouTubePlayerVolume(value) {
  const volume = Number(value);
  youtubeVolumeLevel = Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : DEFAULT_YOUTUBE_PLAYER_VOLUME;
  try { localStorage.setItem(YOUTUBE_PLAYER_VOLUME_STORAGE_KEY, String(youtubeVolumeLevel)); } catch (_) { /* volume still applies for this visit */ }
  return youtubeVolumeLevel;
}
let youtubeVolumeLevel = readYouTubePlayerVolume();
let youtubeLastAudibleVolume = youtubeVolumeLevel > 0 ? youtubeVolumeLevel : DEFAULT_YOUTUBE_PLAYER_VOLUME;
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
let vodCommentState = null;
let vodCommentRequestId = 0;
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
  const match = location.hash.match(/^#\/p\/([a-z0-9_]{2,20})$/i);
  return match ? decodeURIComponent(match[1]).toLowerCase() : '';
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
  if (page) renderFanPage(page);
}
function upboStateFor(streamerId) {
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

function renderUpboSection(page) {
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
    add.disabled = state.saving; actions.append(add);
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
    ...(canManage ? [{ id: 'roulette', label: '🎡 룰렛 설정 (준비중)' }] : []),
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
    panel.append(summary);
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
  panel.append(renderUpboRecordList(page, state, records, canManage));
  if (state.recordsHasMore) {
    const moreButton = upboButton(state.loadingMoreRecords ? '불러오는 중…' : '이전 업보 더 보기', 'upbo-more-button', () => loadMoreUpboRecords(page.streamer.id));
    moreButton.disabled = state.loadingMoreRecords; panel.append(moreButton);
  }
  return panel;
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
      detail.textContent = `${upboDonorLabel(record)} · ${record.source === 'roulette' ? '🎡 룰렛' : '✍ 직접 추가'} · ${formatUpboDateTime(record.approvedAt)}`;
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
    const title = document.createElement('strong'); title.textContent = `🎡 ${upboDonorLabel(first)}`;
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
    groups = summary.fans.map((fan) => ({ title: upboDonorLabel(fan), ...fan, rows: fan.items }));
  } else {
    const map = new Map();
    records.forEach((record) => {
      const key = record.fanId || `nick:${record.nickname}`;
      const group = map.get(key) || { title: upboDonorLabel(record), todo: 0, doing: 0, done: 0, todoQty: 0, doingQty: 0, doneQty: 0, rowsMap: new Map() };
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
    const name = document.createElement('strong'); name.textContent = group.title;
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
      const label = document.createElement('span'); label.className = 'upbo-item-title'; label.textContent = upboDonorLabel(fan);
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

// 후원 룰렛 설정(2026-12-07, 준비 중): 룰렛 칸이 곧 업보 항목이다. 숲 후원 연동 승인 전이라 실제 후원 반영은 꺼져 있다.
function renderUpboRouletteSettings(page, state) {
  const panel = document.createElement('section'); panel.className = 'upbo-subsection upbo-roulette-panel';
  panel.id = 'upbo-panel-roulette'; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', 'upbo-tab-roulette');
  const notice = document.createElement('p'); notice.className = 'upbo-roulette-notice';
  notice.append('🚧 ', Object.assign(document.createElement('b'), { textContent: '준비 중' }), ' · 숲 후원 연동 심사가 끝나면 별풍선 후원으로 룰렛이 자동으로 돌아가고, 당첨된 업보가 업보 현황에 바로 쌓여요. 지금은 미리 설정만 할 수 있어요.');
  panel.append(notice);
  if (page.isStreamerOwner === true || isAdminUser === true) panel.append(renderUpboSoopCard(page, state));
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
  top.append(importButton, preview); panel.append(top);
  if (!hasLink && state.rouletteLinkOpen && page.isOwner) {
    const box = document.createElement('div'); box.className = 'upbo-roulette-link';
    const hint = document.createElement('p'); hint.className = 'upbo-import-note';
    hint.textContent = '위플랩 공개 룰렛 링크를 등록하면 확률을 바로 가져와요. 링크 없이 아래에 직접 입력해도 돼요.';
    const editor = createProfileLinkEditor(page, 'rouletteUrl', {
      label: '위플랩 공개 룰렛 링크', placeholder: 'https://weflab.com/user/아이디',
      note: '위플랩 룰렛 공개 페이지 주소(weflab.com/user/…)를 붙여 넣어 주세요.', value: '', hasLink: false,
      onSaved: () => { state.rouletteLinkOpen = false; importUpboRouletteConfig(currentPage || page); },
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
    heading.textContent = multi ? `1-${groupIndex + 1}. ${group.name}` : '1. 룰렛 칸 (당첨되면 업보로 등록)';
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
  const tierTitle = document.createElement('strong'); tierTitle.textContent = '2. 몇 개 후원하면 몇 번 돌릴까요?';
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
  tierCard.append(atLeast); panel.append(tierCard);
  const footer = document.createElement('div'); footer.className = 'upbo-manager-actions';
  const save = upboButton(state.saving ? '저장 중…' : '💾 설정 저장', 'button-primary upbo-small-button', () => saveUpboRouletteConfig(page));
  save.disabled = state.saving;
  const status = document.createElement('small'); status.textContent = '후원 연동 준비 중이라 지금은 저장만 돼요';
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
function renderUpboSoopCard(page, state) {
  const box = document.createElement('div'); box.className = 'upbo-soop-card';
  const sid = page.streamer.id;
  const soop = state.soop || (state.soop = { loading: false, loaded: false, data: null, busy: false });
  if (!soop.loaded && !soop.loading) {
    soop.loading = true;
    callUpboSoop({ action: 'status', streamerId: sid })
      .then((res) => { soop.data = res.data || null; })
      .catch(() => { soop.data = null; })
      .finally(() => { soop.loading = false; soop.loaded = true; refreshUpboSection(sid); });
  }
  const title = document.createElement('strong'); title.textContent = '📡 숲 방송 연결';
  const text = document.createElement('p'); text.className = 'upbo-soop-text';
  const actions = document.createElement('div'); actions.className = 'upbo-manager-actions';
  const d = soop.data;
  if (!soop.loaded) text.textContent = '연결 상태를 확인하고 있어요.';
  else if (!d || !d.sdkEnabled) text.textContent = '숲 후원 연동 심사가 끝나면 여기서 방송을 연결할 수 있어요.';
  else if (d.connected) {
    const left = Math.max(0, Math.round((d.expiresAt - Date.now()) / 3600000));
    text.textContent = `연결됨 · 약 ${left}시간 뒤 연결이 끝나요. 끝나면 '다시 연동하기'를 눌러 주세요.`;
    box.classList.add('is-connected');
    if (page.isStreamerOwner === true || isAdminUser === true) actions.append(upboButton('연결 해제', 'upbo-small-button upbo-danger-button', () => upboSoopAction(page, state, 'disconnect')));
  } else {
    const reasons = { expired: '연결 시간(24시간)이 끝났어요.', 'refresh-rejected': '숲에서 연결이 해제됐거나 만료됐어요.', revoked: '숲에서 연결이 해제됐어요.', disconnect: '연결을 해제했어요.', 'verification-revoked': '스트리머 인증이 해제돼 연결을 끝냈어요.' };
    text.textContent = d.ended ? `${reasons[d.endReason] || '연결이 끝났어요.'} 다시 연동하면 방송 화면 주소는 그대로 쓸 수 있어요.` : '방송을 연결하면 별풍선 후원으로 룰렛이 돌아가요. 연결은 24시간 동안 유지돼요.';
    if (page.isStreamerOwner === true) actions.append(upboButton(d.ended ? '🔄 다시 연동하기' : '숲 방송 연결하기', 'upbo-small-button upbo-primary-button', () => startUpboSoopConsent(page, state)));
    else actions.append(Object.assign(document.createElement('small'), { textContent: '스트리머 본인 계정으로만 연결할 수 있어요.' }));
  }
  //  방송 화면(OBS) 주소: 키 원문은 발급 직후 이 화면 메모리에서만 보여 준다(서버엔 해시만). 새로 받으면 예전 주소는 멈춘다.
  const overlay = document.createElement('div'); overlay.className = 'upbo-soop-overlay';
  if (soop.loaded && d && d.sdkEnabled && page.isStreamerOwner === true) {
    const label = document.createElement('small');
    label.textContent = d.hasOverlay ? '방송 화면 주소가 있어요. OBS 브라우저 소스에 넣은 주소를 그대로 쓰면 돼요.' : 'OBS 브라우저 소스에 넣을 방송 화면 주소를 받아 주세요.';
    overlay.append(label);
    if (soop.overlayUrl) {
      const input = Object.assign(document.createElement('input'), { type: 'text', readOnly: true, value: soop.overlayUrl, className: 'upbo-soop-url' });
      const copy = upboButton('복사', 'upbo-small-button', async () => { try { await navigator.clipboard.writeText(soop.overlayUrl); showToast('방송 화면 주소를 복사했어요. 다른 사람에게 보여 주지 마세요.'); } catch (_) { input.select(); } });
      const note = Object.assign(document.createElement('small'), { textContent: '이 주소는 지금만 보여요. 주소가 새면 새로 받으면 예전 주소는 바로 멈춰요.' });
      overlay.append(input, copy, note);
    }
    const row = document.createElement('div'); row.className = 'upbo-manager-actions';
    row.append(upboButton(d.hasOverlay ? '주소 새로 받기' : '방송 화면 주소 받기', 'upbo-small-button', () => issueUpboOverlay(page, state)));
    if (d.hasOverlay) row.append(upboButton('주소 폐기', 'upbo-small-button upbo-danger-button', () => { soop.overlayUrl = ''; upboSoopAction(page, state, 'revokeOverlay'); }));
    overlay.append(row);
  }
  //  관리자: 방송 화면 연동 점검 기록(단계·코드만, 시청자 정보 없음)
  if (isAdminUser === true && soop.loaded && d && d.sdkEnabled) {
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
  box.append(title, text, actions, overlay);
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
    soop.loaded = false;
  } catch (error) { showToast(error.message || '주소를 받지 못했어요.'); }
  finally { soop.busy = false; refreshUpboSection(page.streamer.id); }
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
async function startUpboSoopConsent(page, state) {
  const soop = state.soop; if (soop.busy) return;
  soop.busy = true; refreshUpboSection(page.streamer.id);
  try {
    const res = (await callUpboSoop({ action: 'start', streamerId: page.streamer.id })).data;
    sessionStorage.setItem(UPBO_SOOP_RETURN_KEY, JSON.stringify({ sid: page.streamer.id, nonce: res.nonce, at: Date.now() }));
    location.href = res.authorizeUrl;
  } catch (error) {
    soop.busy = false; refreshUpboSection(page.streamer.id);
    showToast(error.message || '숲 연결을 시작하지 못했어요.');
  }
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
    return { error: '숲 연결 동의가 취소됐어요. 필요하면 업보 정리 > 룰렛 설정에서 다시 연동해 주세요.', immediate: true };
  }
  if (!code || !returnedState) return null;
  params.delete('code'); params.delete('state');
  const saved = pending;
  sessionStorage.removeItem(UPBO_SOOP_RETURN_KEY);
  const sid = saved && /^[a-z0-9_-]{1,64}$/.test(saved.sid) ? saved.sid : '';
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${sid ? `#/p/${encodeURIComponent(sid)}` : location.hash}`);
  if (!sid || saved.nonce !== returnedState || Date.now() - Number(saved.at) > 10 * 60 * 1000) return { error: '숲 연결 요청이 만료됐거나 다른 창에서 시작됐어요. 업보 정리 > 룰렛 설정에서 다시 연동해 주세요.' };
  return { sid, code, nonce: saved.nonce };
})();
let upboSoopReturnHandled = false;
function finishUpboSoopReturn(user) {
  if (!upboSoopReturn || upboSoopReturnHandled) return;
  if (upboSoopReturn.immediate) { upboSoopReturnHandled = true; showToast(upboSoopReturn.error); return; }
  if (!user) return;
  upboSoopReturnHandled = true;
  if (upboSoopReturn.error) { showToast(upboSoopReturn.error); return; }
  const { sid, code, nonce } = upboSoopReturn;
  showToast('숲 방송 연결을 마무리하고 있어요…');
  //  숲 승인 전(스위치 꺼짐)에 돌아온 경우: 코드를 서버에 보내지 않고 저장하지 않았다고 안내한다.
  callUpboSoop({ action: 'status', streamerId: sid })
    .then((res) => {
      if (!res.data || !res.data.sdkEnabled) { showToast('숲 승인 전이라 연결 정보를 저장하지 않았어요. 승인 뒤 다시 연동해 주세요.'); return null; }
      return callUpboSoop({ action: 'complete', streamerId: sid, code, nonce }).then(() => true);
    })
    .then((done) => { if (done) showToast('숲 방송을 연결했어요. 업보 정리 > 룰렛 설정에서 확인할 수 있어요.'); })
    .catch((error) => showToast(error.message || '숲 연결을 완료하지 못했어요. 다시 연동해 주세요.'))
    .finally(() => { const st = upboStates.get(sid); if (st && st.soop) st.soop.loaded = false; refreshUpboSection(sid); });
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
    showToast('룰렛 설정을 저장했어요. 후원 연동은 준비 중이에요.');
  } catch (error) {
    showToast(error.message || '룰렛 설정을 저장하지 못했어요.');
  } finally {
    state.saving = false; refreshUpboSection(page.streamer.id);
  }
}

function refreshUpboSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('upboSection');
  if (section) section.replaceWith(renderUpboSection(currentPage));
}

async function loadUpboBoard(streamerId, pageType = 'initial') {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  if (currentPage.unverified === true) return; // 미인증 팬페이지는 업보 신청이 닫혀 있다
  const state = upboStateFor(streamerId);
  if (state.loadingBoard || state.loadingMoreRecords || state.loadingMorePending) return;
  if (pageType === 'records' && (state.loadingMoreRecords || !state.recordsHasMore)) return;
  if (pageType === 'pending' && (state.loadingMorePending || !state.pendingHasMore)) return;
  const requestId = ++state.boardRequestId;
  state.error = '';
  if (pageType === 'initial') { state.loadingBoard = true; state.error = ''; }
  if (pageType === 'records') state.loadingMoreRecords = true;
  if (pageType === 'pending') state.loadingMorePending = true;
  refreshUpboSection(streamerId);
  try {
    const result = (await callUpbo({
      action: 'loadBoard', streamerId,
      recordCursor: pageType === 'records' ? state.recordsNextCursor : '',
      pendingCursor: pageType === 'pending' ? state.pendingNextCursor : '',
    })).data;
    if (!currentPage || currentPage.streamer.id !== streamerId || requestId !== state.boardRequestId) return;
    state.canManage = result.canManage === true;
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
    if (!currentPage || currentPage.streamer.id !== streamerId || requestId !== state.boardRequestId) return;
    state.boardLoaded = true;
    state.error = error.message || '업보 정리를 불러오지 못했어요.';
  } finally {
    if (requestId === state.boardRequestId) {
      state.loadingBoard = false;
      state.loadingMoreRecords = false;
      state.loadingMorePending = false;
      if (currentPage && currentPage.streamer.id === streamerId) refreshUpboSection(streamerId);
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

function rollingPaperStateFor(streamerId) {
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

function renderRollingPaperSection(page) {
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

function rollingPaperStickerHiddenKey(streamerId) {
  return `streamerFanPageRollingPaperStickersHidden:${streamerId}`;
}

function rollingPaperStickersAreHidden(streamerId) {
  try { return localStorage.getItem(rollingPaperStickerHiddenKey(streamerId)) === '1'; } catch (_) { return false; }
}

function rollingPaperHiddenStickerIds(streamerId) {
  try {
    const value = JSON.parse(localStorage.getItem(`streamerFanPageRollingPaperHiddenStickerIds:${streamerId}`) || '[]');
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)).slice(0, 250) : []);
  } catch (_) { return new Set(); }
}

function saveRollingPaperHiddenStickerIds(streamerId, ids) {
  try { localStorage.setItem(`streamerFanPageRollingPaperHiddenStickerIds:${streamerId}`, JSON.stringify([...ids].slice(0, 250))); } catch (_) { /* Keep the board usable when browser storage is unavailable. */ }
}

function rollingPaperStickerPosition(board, clientX, clientY) {
  const bounds = board.getBoundingClientRect();
  const x = Math.max(4, Math.min(96, ((clientX - bounds.left) / Math.max(1, bounds.width)) * 100));
  const y = Math.max(4, Math.min(96, ((clientY - bounds.top) / Math.max(1, bounds.height)) * 100));
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}

function cancelRollingPaperStickerMove(page, stickerId) {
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

async function loadRollingPaperStickers(page, force = false) {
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

async function loadRollingPaperTopics(page, force = false) {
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
async function uploadIntroDeckGalleryImage(page, file, onStatus = () => {}) {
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

function refreshRollingPaperSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('rollingPaperSection');
  if (!section) return;
  const previousTextarea = section.querySelector('textarea[name="message"]');
  const previousNickname = section.querySelector('input[name="nickname"]');
  const previousTopicInput = section.querySelector('input[name="title"]');
  const keepTextareaFocus = document.activeElement === previousTextarea;
  const keepNicknameFocus = document.activeElement === previousNickname;
  const keepTopicInputFocus = document.activeElement === previousTopicInput;
  const nextSection = renderRollingPaperSection(currentPage);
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
      import('./tamagotchi-care-view.js?v=20261207-hosp1'),
      preview ? import('./tamagotchi-care-preview.js?v=20261202-starter').then((m) => m.createCarePreview(page)) : null,
    ]).then(([{ mountCareView }, mock]) => {
      if (currentPage?.streamer.id !== page.streamer.id) return;
      currentTamagotchiCare?.destroy();
      if (mock) section.prepend(mock.panel(() => currentTamagotchiCare?.reload()));
      currentTamagotchiCare = mountCareView(careHost, {
        page, callShop: mock ? mock.callShop : callTamagotchiShop, callCare: mock ? mock.callCare : callTamagotchiCare, isAdmin: isAdminUser === true,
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
  'qna:owner': '215280965', 'qna:viewer': '215280957',
};
function fanpageTabTutorialVideo(page, tabKey, title) {
  const ownerEditing = page.isOwner === true && editUiAllowed(page);
  let id = '';
  if (tabKey === 'rolling-paper') id = page.isStreamerOwner ? 'rolling-paper:owner' : 'rolling-paper:viewer';
  else if (tabKey === 'qna') id = page.canManage ? 'qna:owner' : 'qna:viewer';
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
const DESIGN_PASS_PREVIEW_SECONDS = 60;
const PAID_FANPAGE_LAYOUTS = [3, 4, 5];
function isPaidLayout(layout) { return PAID_FANPAGE_LAYOUTS.includes(Number(layout)); }
const DESIGN_PASS_LABELS = { 3: '디자인 3(손그림 스티커북)', 4: '디자인 4(포토카드 바인더)', 5: '디자인 5(이불 덮어주기)' };
//  숫자 뒤 조사: 받침 있는 숫자(0·1·3·6·7·8)는 앞 형태, 없으면 뒤 형태.
function numberJosa(n, withBatchim, withoutBatchim) {
  return [0, 1, 3, 6, 7, 8].includes(Math.abs(Number(n)) % 10) ? withBatchim : withoutBatchim;
}
function designPassOwned(page, layout = 3) {
  return isAdminUser === true || page?.designPass?.[`layout${Number(layout)}`] === true;
}
function designPassPriceCash(page) {
  return Number(page?.designPass?.priceCash) > 0 ? Number(page.designPass.priceCash) : 30;
}
function formatPreviewRemaining(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
// 1분 미리보기 타이머. 화면에서만 적용하며 서버에 아무것도 저장하지 않는다.
function startDesignPreviewTimer({ seconds = DESIGN_PASS_PREVIEW_SECONDS, onTick, onEnd }) {
  const endAt = Date.now() + seconds * 1000;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    const remaining = (endAt - Date.now()) / 1000;
    if (remaining <= 0) { stop(); onEnd?.(); return; }
    onTick?.(remaining);
  };
  const handle = window.setInterval(tick, 500);
  function stop() { stopped = true; window.clearInterval(handle); }
  onTick?.(seconds);
  return { stop };
}
//  같은 결제 요청 번호를 다시 써도 결과가 바뀌지 않는(또는 환불돼 쓸 수 없는) 오류인지 판정한다.
function shouldDiscardPaymentRequest(error) {
  const code = String(error && error.code || '').replace(/^functions\//, '');
  if (['failed-precondition', 'already-exists', 'invalid-argument', 'permission-denied', 'resource-exhausted', 'not-found'].includes(code)) return true;
  return code === 'aborted' && /자동 환불했어요/.test(String(error && error.message || ''));
}
function newDesignPassRequestId(streamerId, layout = 3) {
  //  같은 구매 시도의 재시도는 같은 번호를 쓰도록 sessionStorage에 보관한다(중복 차감 방지). 디자인마다 따로 둔다.
  const key = Number(layout) === 3 ? `fanpageDesignPassRequest:${streamerId}` : `fanpageDesignPassRequest:${streamerId}:${Number(layout)}`;
  let value = '';
  try { value = sessionStorage.getItem(key) || ''; } catch (_) { value = ''; }
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(value)) {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    value = `dp_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    try { sessionStorage.setItem(key, value); } catch (_) { /* 저장 불가 시 이번 시도에만 사용 */ }
  }
  return { key, value };
}
//  디자인 3 미리보기(이용권 없음). 창을 닫아도 남은 시간 동안 화면에 유지하고, 끝나면 저장된 디자인으로 돌아간다.
// 서버에는 아무것도 저장하지 않는다. 화면 갱신으로 디자인 창이 다시 만들어져도 저장된 디자인을 잃지 않도록 모듈에 보관한다.
let designPreview = null; // { streamerId, savedLayout, layout, timer }
function designPreviewSavedLayout(streamerId) {
  return designPreview && designPreview.streamerId === streamerId ? designPreview.savedLayout : null;
}
function stopDesignPreview() {
  const wasPreviewing = !!designPreview;
  designPreview?.timer.stop();
  designPreview = null;
  document.getElementById('designPreviewBar')?.remove();
  if (wasPreviewing && currentPage) publishFanpageEmoteContext(currentPage);
}
//  2026-11-20 미리보기 띠: 이용권 없는 유료 디자인을 미리보는 동안 화면 위에 남은 시간과 [이용권 구매]·[그만 보기]를 띄운다.
//  디자인을 고른 본인 화면에만 생긴다(방문자에게는 미리보기 자체가 없음). 서버 호출 없음, 다시 그려도 사라지지 않게 body에 둔다.
function renderDesignPreviewBar(layout) {
  document.getElementById('designPreviewBar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'designPreviewBar';
  bar.className = 'design-preview-bar';
  bar.setAttribute('role', 'status');
  const text = document.createElement('p');
  text.className = 'design-preview-bar-text';
  const buy = document.createElement('button');
  buy.type = 'button'; buy.className = 'button button-primary'; buy.textContent = '이용권 구매';
  const stop = document.createElement('button');
  stop.type = 'button'; stop.className = 'button'; stop.textContent = '그만 보기';
  const actions = document.createElement('div');
  actions.className = 'design-preview-bar-actions';
  actions.append(buy, stop);
  bar.append(text, actions);
  buy.addEventListener('click', () => {
    if (!currentPage) return;
    openDesignPassPurchaseDialog(currentPage, {
      layout,
      onPurchased: () => document.getElementById('layoutDesignDialog')?._onPassPurchased?.(layout),
    });
  });
  stop.addEventListener('click', () => endDesignPreview('미리보기를 끝내고 저장된 디자인으로 돌아왔어요.'));
  document.body.append(bar);
  return text;
}
function designPreviewStatusText(remaining, layout = designPreview?.layout || 3) {
  return `디자인 ${layout} 미리보기 중이에요 (${formatPreviewRemaining(remaining)} 남음). 구매하면 저장할 수 있어요.`;
}
function endDesignPreview(message) {
  const preview = designPreview;
  if (!preview) return;
  stopDesignPreview();
  const page = currentPage;
  if (!page || page.streamer.id !== preview.streamerId) return;
  page.profile = { ...(page.profile || {}), layoutDesign: preview.savedLayout };
  const dialog = document.getElementById('layoutDesignDialog');
  const wasOpen = !!dialog?.open;
  if (dialog) {
    dialog._syncDraft?.(preview.savedLayout, message || '');
    if (dialog.open) dialog.close();
  }
  renderFanPage(page, dialog ? { preservedLayoutDesignDialog: dialog, reopenLayoutDesignDialog: wasOpen } : {});
  if (message) showToast(message);
}
function startDesignPreview(page, savedLayout, layout = 3) {
  stopDesignPreview();
  const streamerId = page.streamer.id;
  const barText = renderDesignPreviewBar(Number(layout));
  designPreview = {
    streamerId,
    savedLayout,
    layout: Number(layout),
    timer: startDesignPreviewTimer({
      onTick: (remaining) => {
        barText.textContent = `디자인 ${layout} 미리보기 중 · ${formatPreviewRemaining(remaining)} 남음`;
        const el = document.querySelector('#layoutDesignDialog .profile-layout-status');
        if (el) el.textContent = designPreviewStatusText(remaining, layout);
      },
      onEnd: () => endDesignPreview('미리보기 시간이 끝나 저장된 디자인으로 돌아왔어요.'),
    }),
  };
  publishFanpageEmoteContext(page);
}

function openDesignPassPurchaseDialog(page, { onPurchased, layout = 3, gift = false, chooseLayout = false } = {}) {
  layout = isPaidLayout(layout) ? Number(layout) : 3;
  //  chooseLayout: 주간 일정표처럼 디자인과 무관한 곳에서 열 때 살 디자인을 고르게 한다. 아직 없는 유료 디자인만 보여 준다.
  const choosable = chooseLayout ? PAID_FANPAGE_LAYOUTS.filter((n) => !designPassOwned(page, n)) : [];
  if (choosable.length && !choosable.includes(layout)) layout = choosable[0];
  let passKey = `layout${layout}`;
  const streamerId = page.streamer.id;
  const priceCash = designPassPriceCash(page);
  document.getElementById('designPassDialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'designPassDialog';
  dialog.className = 'account-dialog design-pass-dialog';
  const card = document.createElement('div');
  card.className = 'account-dialog-card design-pass-dialog-card';
  const title = document.createElement('h2');
  const lead = document.createElement('p');
  lead.className = 'design-pass-lead';
  lead.textContent = gift
    ? `내 통합 캐시 ${priceCash}캐시로 ${page.streamer.nickname || '스트리머'}님 팬페이지에 이 디자인을 열어 줘요. 한 번 열면 계속 쓸 수 있어요.`
    : `${priceCash}캐시로 한 번 구매하면 계속 쓸 수 있어요.`;
  const list = document.createElement('ul');
  list.className = 'design-pass-benefits';
  const benefits = () => (gift ? [
    `${DESIGN_PASS_LABELS[layout]} 레이아웃`,
    '주간 일정표의 고급 템플릿 9종 전체',
    '디자인을 바꿀지는 스트리머가 정해요',
    '이 팬페이지에 적용되며 누가 선물했는지는 공개되지 않아요',
  ] : [
    `${DESIGN_PASS_LABELS[layout]} 레이아웃`,
    '주간 일정표의 고급 템플릿 9종 전체 (어떤 디자인에서도 사용)',
    '다른 유료 디자인은 따로 구매해요',
    '이 팬페이지에 적용되며 다른 계정·페이지로 옮길 수 없어요',
  ]);
  const syncLayoutTexts = () => {
    title.textContent = chooseLayout ? (gift ? '유료 디자인 선물하기' : '유료 디자인 이용권') : gift ? `디자인 ${layout} 선물하기` : `디자인 ${layout} 이용권`;
    list.replaceChildren(...benefits().map((text) => { const li = document.createElement('li'); li.textContent = text; return li; }));
  };
  syncLayoutTexts();
  //  살 디자인 고르기(chooseLayout일 때만). 어느 유료 디자인이든 하나만 있으면 고급 템플릿이 열린다고 안내한다.
  const picker = document.createElement('fieldset');
  picker.className = 'design-pass-picker';
  picker.hidden = !chooseLayout || choosable.length < 2;
  if (chooseLayout) {
    const legend = document.createElement('legend');
    legend.textContent = '살 디자인 고르기';
    const hint = document.createElement('small');
    hint.textContent = '어느 디자인이든 하나만 있으면 고급 템플릿이 열려요.';
    picker.append(legend, hint);
    choosable.forEach((n) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio'; input.name = 'designPassPickLayout'; input.value = String(n); input.checked = n === layout;
      input.addEventListener('change', () => {
        if (!input.checked || busy) return;
        layout = n; passKey = `layout${layout}`;
        syncLayoutTexts();
        refreshBalance();
      });
      label.append(input, ` ${DESIGN_PASS_LABELS[n]}`);
      picker.append(label);
    });
  }
  const balance = document.createElement('p');
  balance.className = 'design-pass-balance';
  balance.setAttribute('role', 'status');
  balance.textContent = '통합 캐시 잔액을 확인하고 있어요.';
  const notice = document.createElement('p');
  notice.className = 'design-pass-notice';
  notice.textContent = '구매 즉시 적용되며 일반 취소·환불은 되지 않아요. 결제 오류나 이중 차감은 자동으로 환불돼요. 통합 캐시는 100원 = 1캐시예요.';
  const actions = document.createElement('div');
  actions.className = 'design-pass-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '닫기';
  const pay = document.createElement('button');
  const payLabel = gift ? `${priceCash}캐시로 선물` : `${priceCash}캐시로 구매`;
  pay.type = 'button'; pay.className = 'button button-primary'; pay.textContent = payLabel; pay.disabled = true;
  const charge = document.createElement('a');
  charge.className = 'button design-pass-charge-link';
  charge.href = 'https://neezu-crypto.github.io/streamer-game-series-shop/customer-center.html?open=charge';
  charge.target = '_blank'; charge.rel = 'noopener noreferrer';
  charge.textContent = '통합 캐시 충전하기 ↗'; charge.hidden = true;
  actions.append(cancel, charge, pay);
  card.append(title, lead, picker, list, balance, notice, actions);
  dialog.append(card);
  document.body.append(dialog);
  let busy = false;
  const closeDialog = () => { if (!busy && dialog.open) dialog.close(); };
  cancel.addEventListener('click', closeDialog);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); closeDialog(); });
  dialog.addEventListener('close', () => dialog.remove());
  // 잔액 조회: 창을 열 때, 충전 탭에서 돌아왔을 때(포커스·화면 복귀), 창이 열려 있는 동안 15초마다 다시 확인한다.
  let checking = false; let firstCheck = true;
  const refreshBalance = () => {
    if (checking || busy || !dialog.isConnected) return;
    checking = true;
    callDesignPass({ action: 'status', streamerId, layout }).then((result) => {
      if (busy || !dialog.isConnected) return;
      const data = result.data || {};
      if (data.owned) { balance.textContent = gift ? '이 팬페이지에는 이미 이 디자인이 열려 있어요.' : '이미 이용권이 있어요.'; pay.disabled = true; charge.hidden = true; onPurchased?.({ alreadyOwned: true }); return; }
      const cash = Number(data.balanceCash) || 0;
      balance.textContent = cash >= priceCash
        ? `현재 통합 캐시 ${cash.toLocaleString('ko-KR')}캐시`
        : `통합 캐시가 부족해요. (보유 ${cash.toLocaleString('ko-KR')}캐시 / 필요 ${priceCash}캐시) 충전하면 이 창에 바로 반영돼요.`;
      pay.disabled = cash < priceCash;
      charge.hidden = cash >= priceCash;
    }).catch((error) => { if (firstCheck) balance.textContent = error.message || '잔액을 확인하지 못했어요.'; })
      .finally(() => { checking = false; firstCheck = false; });
  };
  refreshBalance();
  const onReturn = () => { if (!document.hidden) refreshBalance(); };
  const balanceTimer = window.setInterval(() => { if (!document.hidden) refreshBalance(); }, 15000);
  window.addEventListener('focus', onReturn);
  document.addEventListener('visibilitychange', onReturn);
  dialog.addEventListener('close', () => {
    window.clearInterval(balanceTimer);
    window.removeEventListener('focus', onReturn);
    document.removeEventListener('visibilitychange', onReturn);
  });
  pay.addEventListener('click', async () => {
    if (busy) return;
    busy = true; pay.disabled = true; cancel.disabled = true; pay.textContent = '결제 중…';
    const request = newDesignPassRequestId(streamerId, layout);
    try {
      const result = await callDesignPass({ action: 'purchase', streamerId, layout, requestId: request.value });
      try { sessionStorage.removeItem(request.key); } catch (_) { /* 무시 */ }
      const data = result.data || {};
      if (data.status !== 'activated' && data.status !== 'owned') throw new Error('결제 결과를 확인하지 못했어요. 잠시 후 다시 확인해 주세요.');
      if (!gift) {
        if (currentPage?.streamer.id === streamerId) currentPage.designPass = { ...(currentPage.designPass || {}), [passKey]: true, priceCash };
        page.designPass = { ...(page.designPass || {}), [passKey]: true, priceCash };
      }
      busy = false;
      dialog.close();
      showToast(data.status === 'owned' ? (gift ? '이미 열려 있는 디자인이에요.' : '이미 이용권이 있어요.')
        : gift ? `디자인 ${layout} 이용권을 선물했어요. 스트리머에게 알림이 가요!` : `디자인 ${layout} 이용권을 구매했어요.`);
      onPurchased?.({ alreadyOwned: data.status === 'owned' });
    } catch (error) {
      // 확정 실패(잔액 부족·이미 환불됨 등)면 요청 번호를 버려 다음 시도가 새 번호로 결제되게 한다. 결과 불명(네트워크 등)은 같은 번호를 유지한다.
      if (shouldDiscardPaymentRequest(error)) { try { sessionStorage.removeItem(request.key); } catch (_) { /* 무시 */ } }
      busy = false; cancel.disabled = false; pay.textContent = payLabel;
      pay.disabled = false;
      balance.textContent = error.message || '구매하지 못했어요. 차감된 캐시는 자동으로 확인돼요.';
    }
  });
  showFanPageModal(dialog);
  return dialog;
}

//  스트리머에게 팬 선물 알림(서버가 한 번만 전달하고 지운다). 누가 보냈는지는 없다.
function showFanGiftNotices(notices) {
  document.getElementById('fanGiftNoticeDialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'fanGiftNoticeDialog'; dialog.className = 'account-dialog design-pass-dialog';
  const card = document.createElement('div'); card.className = 'account-dialog-card design-pass-dialog-card';
  const title = document.createElement('h2'); title.textContent = '🎁 팬이 선물을 보냈어요!';
  const list = document.createElement('ul'); list.className = 'design-pass-benefits';
  const format = new Intl.DateTimeFormat('ko-KR', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  notices.forEach((notice) => {
    const li = document.createElement('li');
    li.textContent = `${notice.label}${notice.at ? ` · ${format.format(notice.at)}` : ''}`;
    list.append(li);
  });
  const note = document.createElement('p'); note.className = 'design-pass-notice';
  note.textContent = notices.some((n) => n.kind === 'design')
    ? '선물받은 디자인은 🎨 디자인에서 바로 고를 수 있어요. 다마고치는 다마고치 탭에서 만날 수 있어요.'
    : '다마고치 탭에서 새 가족을 만날 수 있어요.';
  const actions = document.createElement('div'); actions.className = 'design-pass-actions';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button button-primary'; close.textContent = '고마워요!';
  close.addEventListener('click', () => dialog.close());
  actions.append(close);
  card.append(title, list, note, actions); dialog.append(card); document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  showFanPageModal(dialog);
}

function openDesignGiftChooser(page) {
  document.getElementById('designGiftDialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'designGiftDialog'; dialog.className = 'account-dialog design-pass-dialog';
  const card = document.createElement('div'); card.className = 'account-dialog-card design-pass-dialog-card';
  const title = document.createElement('h2'); title.textContent = '팬페이지에 선물하기';
  const lead = document.createElement('p'); lead.className = 'design-pass-lead';
  lead.textContent = '내 통합 캐시로 유료 디자인을 열어 주거나 다마고치를 분양해 줄 수 있어요. 선물한 사람은 공개되지 않고, 스트리머에게 선물 알림이 가요.';
  const list = document.createElement('div'); list.className = 'design-pass-actions design-gift-choices';
  const groupHeading = (text) => { const h = document.createElement('p'); h.className = 'design-gift-group'; h.textContent = text; return h; };
  list.append(groupHeading('팬페이지 디자인 · 여기서 바로 결제'));
  //  이미 열린 디자인(선물받았거나 직접 산 것)은 선물할 수 없게 막는다. 확인 전에는 눌러도 결제 창에서 다시 확인한다.
  const designChoices = new Map();
  PAID_FANPAGE_LAYOUTS.forEach((layout) => {
    const choice = document.createElement('button'); choice.type = 'button'; choice.className = 'button';
    choice.textContent = `🎁 ${DESIGN_PASS_LABELS[layout]} · ${designPassPriceCash(page)}캐시`;
    choice.title = `${DESIGN_PASS_LABELS[layout]} 이용권을 선물합니다`;
    choice.disabled = true;
    choice.addEventListener('click', () => { dialog.close(); openDesignPassPurchaseDialog(page, { layout, gift: true }); });
    designChoices.set(layout, choice);
    list.append(choice);
  });
  callDesignPass({ action: 'gift-status', streamerId: page.streamer.id }).then((result) => {
    const owned = new Set((result.data?.ownedLayouts || []).map(Number));
    designChoices.forEach((choice, layout) => {
      if (owned.has(layout)) {
        choice.disabled = true;
        choice.textContent = `✓ ${DESIGN_PASS_LABELS[layout]} · 이미 열려 있어요`;
        choice.title = '이 팬페이지에는 이미 열려 있는 디자인이라 선물할 수 없어요';
      } else choice.disabled = false;
    });
  }).catch(() => { designChoices.forEach((choice) => { choice.disabled = false; }); });
  //  다마고치 선물: 통합 상점 분양소를 선물 모드(?gift=)로 연다. 결제는 상점에서 내 통합 캐시로 한다.
  const pet = document.createElement('a'); pet.className = 'button';
  pet.href = `https://neezu-crypto.github.io/streamer-game-series-shop/tamagotchi.html?gift=${encodeURIComponent(page.streamer.id)}`;
  pet.target = '_blank'; pet.rel = 'noopener noreferrer';
  pet.textContent = '🐣 새 다마고치 분양해 주기 ↗'; pet.title = '통합 상점 분양소에서 이 스트리머에게 다마고치를 선물합니다';
  const train = document.createElement('a'); train.className = 'button';
  train.href = `https://neezu-crypto.github.io/streamer-game-series-shop/tamagotchi-world.html?gift=${encodeURIComponent(page.streamer.id)}#train`;
  train.target = '_blank'; train.rel = 'noopener noreferrer';
  train.textContent = '🎓 지금 있는 다마고치에게 재주·이름 선물 ↗'; train.title = '통합 상점 훈련소에서 이 스트리머의 다마고치에게 재주나 이름을 선물합니다';
  list.append(groupHeading('다마고치 · 통합 상점(새 탭)에서 결제'), pet, train);
  const actions = document.createElement('div'); actions.className = 'design-pass-actions';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button'; close.textContent = '닫기';
  close.addEventListener('click', () => dialog.close());
  actions.append(close);
  card.append(title, lead, list, actions); dialog.append(card); document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  showFanPageModal(dialog);
}

function renderFanPageLayoutDesignDialog(page, activeLayout) {
  const dialog = document.createElement('dialog');
  dialog.id = 'layoutDesignDialog';
  dialog.className = 'account-dialog profile-layout-dialog';

  const card = document.createElement('div');
  card.className = 'account-dialog-card profile-layout-dialog-card';
  const headingRow = document.createElement('div');
  headingRow.className = 'profile-editor-heading';
  const headingCopy = document.createElement('div');
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'PAGE DESIGN';
  const heading = document.createElement('h2');
  heading.textContent = '페이지 디자인';
  headingCopy.append(eyebrow, heading);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'button profile-settings-close layout-design-dialog-close';
  close.setAttribute('aria-label', '페이지 디자인 닫기');
  close.textContent = '×';
  headingRow.append(headingCopy, close);

  const intro = document.createElement('p');
  intro.className = 'profile-layout-dialog-intro';
  intro.textContent = '디자인을 고르면 바로 적용되고 저장돼요. 이용권이 없는 유료 디자인은 1분 동안 미리본 뒤 원래 디자인으로 돌아와요.';
  const layoutChoice = document.createElement('fieldset');
  layoutChoice.className = 'profile-layout-choice';
  const layoutLegend = document.createElement('legend');
  layoutLegend.textContent = '페이지 레이아웃';
  const layoutOptions = document.createElement('div');
  layoutOptions.className = 'profile-layout-options';
  const status = document.createElement('p');
  status.className = 'profile-layout-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const displayedLayout = [1, 2, 3, 4, 5].includes(Number(activeLayout)) ? Number(activeLayout) : DEFAULT_FANPAGE_LAYOUT;
  // 미리보기 중에 창이 다시 만들어진 경우에는 화면에 보이는 디자인이 아니라 마지막으로 저장된 디자인이 기준이다.
  const initialLayout = designPreviewSavedLayout(page.streamer.id) ?? displayedLayout;
  let draftLayout = displayedLayout;
  let saving = false;

  const setDisabled = (disabled) => {
    layoutOptions.querySelectorAll('input').forEach((input) => { input.disabled = disabled; });
  };
  //  2026-11-20 고르면 바로 적용하고 창을 닫는다. 무료·이용권 있는 디자인은 저장, 없는 유료 디자인은 1분 미리보기 뒤 되돌린다.
  //  반환값: 'same'(지금 디자인) | 'preview'(이용권 없는 유료) | 'apply'(저장 대상) | ''(처리 안 함)
  const applyLayoutPreview = (selectedLayout) => {
    if (saving) return '';
    const targetPage = currentPage;
    if (!targetPage || targetPage.streamer.id !== page.streamer.id) return '';
    const previousLayout = [1, 2, 3, 4, 5].includes(Number(targetPage.profile?.layoutDesign))
      ? Number(targetPage.profile.layoutDesign)
      : DEFAULT_FANPAGE_LAYOUT;
    draftLayout = selectedLayout;
    if (selectedLayout === initialLayout) stopDesignPreview();
    if (selectedLayout === previousLayout) {
      status.textContent = '';
      return 'same';
    }
    const previousProfile = { ...(targetPage.profile || {}) };
    targetPage.profile = { ...previousProfile, layoutDesign: selectedLayout };
    const previewOnly = isPaidLayout(selectedLayout) && !designPassOwned(targetPage, selectedLayout);
    status.textContent = previewOnly
      ? designPreviewStatusText(DESIGN_PASS_PREVIEW_SECONDS, selectedLayout)
      : '선택한 디자인을 저장하고 있어요.';
    syncPassPanel();
    if (previewOnly) startDesignPreview(targetPage, initialLayout, selectedLayout);
    else stopDesignPreview();
    // Re-rendering removes the dialog from the document. Close it first so the
    //  preserved instance can be attached and opened again without an
    // InvalidStateError from showModal() on an already-open, detached dialog.
    if (dialog.open) dialog.close();
    renderFanPage(targetPage, {
      preservedLayoutDesignDialog: dialog,
      reopenLayoutDesignDialog: false,
    });
    return previewOnly ? 'preview' : 'apply';
  };
  //  미리보기가 끝났을 때 이 창의 선택 상태를 저장된 디자인으로 맞춘다(모듈의 endDesignPreview가 호출).
  dialog._syncDraft = (layout, message) => {
    draftLayout = layout;
    layoutOptions.querySelectorAll('input').forEach((input) => { input.checked = Number(input.value) === layout; });
    status.textContent = message || '';
  };
  const saveLayoutAndClose = async () => {
    if (saving) return;
    const targetPage = currentPage;
    if (!targetPage || targetPage.streamer.id !== page.streamer.id) return;
    const requestedLayout = Number(draftLayout);
    if (![1, 2, 3, 4, 5].includes(requestedLayout)) {
      showToast('페이지 디자인 선택을 확인해 주세요.');
      return;
    }
    if (requestedLayout === initialLayout) {
      stopDesignPreview();
      dialog.close();
      return;
    }
    if (isPaidLayout(requestedLayout) && !designPassOwned(targetPage, requestedLayout)) {
      // 이용권이 없는 유료 디자인(3·4)은 저장하지 않는다. 창만 닫고, 남은 미리보기 시간 동안은 화면에 유지한다.
      // 시간이 끝나면 endDesignPreview가 저장된 디자인으로 되돌린다.
      if (!designPreview) startDesignPreview(targetPage, initialLayout, requestedLayout);
      dialog.close();
      showToast('미리보기는 남은 시간 동안만 유지돼요. 저장하려면 이용권을 구매해 주세요.');
      return;
    }
    stopDesignPreview();
    saving = true;
    setDisabled(true);
    close.disabled = true;
    status.textContent = '선택한 디자인을 저장하고 있어요.';
    //  고르자마자 바로 알린다. 서버가 잠들어 있으면 저장까지 몇 초 걸려도, 완료·실패 알림이 올 때까지 남는다.
    const savingMessage = `디자인 ${requestedLayout}${requestedLayout === 3 ? '으로' : '로'} 바꿨어요. 저장하는 중…`;
    showToast(savingMessage, { sticky: true });
    const previousProfile = { ...(targetPage.profile || {}), layoutDesign: initialLayout };
    try {
      const result = await callSave({
        streamerId: targetPage.streamer.id,
        profile: profileForLinkSave(previousProfile, 'layoutDesign', requestedLayout),
      });
      if (currentPage?.streamer.id !== targetPage.streamer.id) return;
      const savedLayout = Number(result?.data?.page?.profile?.layoutDesign);
      if (savedLayout !== requestedLayout) {
        throw new Error('저장 결과에서 선택한 디자인을 확인하지 못했어요. 다시 시도해 주세요.');
      }
      // Keep the locally rendered page in sync with the server-normalized
      // response. This prevents a refresh/render race from putting the old
      // layout back on screen after a successful save.
      currentPage.profile = { ...(result.data.page.profile || {}), layoutDesign: requestedLayout };
      // 이 브라우저의 저장 사본도 바로 바꿔, 새로고침할 때 예전 디자인이 먼저 보이지 않게 한다.
      writePageCache(currentPage.streamer.id, publicPageCopy(currentPage));
      dialog.close();
      // Previewing keeps this dialog instance alive across full page renders
      // so its unsaved selection is not lost. Once the server accepts that
      // selection, however, the old closure still has the former
      //  `initialLayout` and may also retain its temporary disabled controls.
      //  Replace it with a new instance based on the saved profile before the
      // user opens the design dialog again.
      renderFanPage(currentPage);
      showToast('페이지 디자인을 저장했어요.');
    } catch (error) {
      if (currentPage?.streamer.id !== targetPage.streamer.id) return;
      currentPage.profile = { ...(currentPage.profile || {}), layoutDesign: initialLayout };
      renderFanPage(currentPage);
      showToast(error.message || '페이지 디자인을 저장하지 못했어요.');
    } finally {
      saving = false;
      if (close.isConnected) close.disabled = false;
      //  다른 페이지로 옮겨 가 완료 알림이 생략된 경우에도 '저장하는 중' 안내가 남지 않게 한다.
      if ($('toast').textContent === savingMessage) $('toast').classList.remove('is-visible');
    }
  };
  close.addEventListener('click', () => void saveLayoutAndClose());
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void saveLayoutAndClose();
  });

  const layoutOptionsData = [
    [1, '디자인 1 · 파스텔 만화풍', '포근한 파스텔 컬러와 캐릭터가 있는 디자인'],
    [2, '디자인 2 · 기존 팬페이지', '차분한 어두운 톤의 기존 팬페이지 디자인'],
    [3, '디자인 3 · 손그림 스티커북', '단색 종이 바탕과 굵은 손그림 테두리'],
    [4, '디자인 4 · 포토카드 바인더', '포토카드 바인더처럼 탭이 한 장씩 넘어가는 파스텔 디자인'],
    [5, '디자인 5 · 이불 덮어주기', '잠든 사람에게 탭마다 이불을 한 장씩 덮어 주는 침실 디자인'],
  ];
  layoutOptionsData.forEach(([value, titleText, descriptionText]) => {
    const option = document.createElement('label');
    option.className = 'profile-layout-option';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'layoutDesignChoice';
    radio.value = String(value);
    radio.checked = activeLayout === value;
    radio.setAttribute('aria-label', titleText);
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      const value = Number(radio.value);
      const result = applyLayoutPreview(value);
      if (result === 'preview') {
        showToast(`디자인 ${value}을 1분 동안 미리봐요. 저장하려면 디자인 창에서 이용권을 구매해 주세요.`);
      } else if (result === 'apply' || result === 'same') {
        void saveLayoutAndClose();
      }
    });
    const copy = document.createElement('span');
    copy.className = 'profile-layout-option-copy';
    const optionTitle = document.createElement('strong');
    optionTitle.textContent = titleText;
    const optionDescription = document.createElement('small');
    optionDescription.textContent = descriptionText;
    if (isPaidLayout(value) && !designPassOwned(page, value)) {
      optionDescription.textContent = `디자인 ${value} 구매자 전용 · 1분 미리보기 가능 · ${designPassPriceCash(page)}캐시 영구 이용`;
    }
    copy.append(optionTitle, optionDescription);
    const thumb = document.createElement('span');
    thumb.className = `profile-layout-thumb profile-layout-thumb-${value}`;
    thumb.setAttribute('aria-hidden', 'true');
    thumb.innerHTML = '<i></i><i></i><i></i>';
    option.append(radio, thumb, copy);
    layoutOptions.append(option);
  });
  const passPanel = document.createElement('div');
  passPanel.className = 'design-pass-panel';
  const passText = document.createElement('p');
  passText.className = 'design-pass-panel-text';
  const buy = document.createElement('button');
  buy.type = 'button'; buy.className = 'button button-primary design-pass-buy';
  passPanel.append(passText, buy);
  const adminPassRow = document.createElement('div');
  adminPassRow.className = 'design-pass-admin-row';
  const adminPassButton = document.createElement('button');
  adminPassButton.type = 'button'; adminPassButton.className = 'button design-pass-admin-button';
  adminPassRow.append(adminPassButton);
  // 안내할 유료 디자인: 지금 고른 디자인이 유료면 그 디자인, 아니면 아직 없는 첫 유료 디자인.
  const passPanelLayout = () => {
    const target = currentPage || page;
    if (isPaidLayout(draftLayout)) return Number(draftLayout);
    return PAID_FANPAGE_LAYOUTS.find((n) => !designPassOwned(target, n)) || 3;
  };
  function syncPassPanel() {
    const target = currentPage || page;
    const layout = passPanelLayout();
    const owned = designPassOwned(target, layout);
    const adminOwned = target.designPass?.[`layout${layout}`] === true;
    //  무료 디자인을 고른 동안에는 구매 안내를 숨긴다(유료 디자인을 골랐을 때만 그 디자인의 구매 버튼).
    passPanel.hidden = owned || !isPaidLayout(draftLayout);
    passText.textContent = `디자인 ${layout}${numberJosa(layout, '은', '는')} 이용권 구매자 전용이에요(디자인마다 따로 구매). 이용권이 있으면 주간 일정표의 고급 템플릿도 쓸 수 있어요. 지금은 1분 동안 미리볼 수 있어요.`;
    buy.textContent = `디자인 ${layout} 이용권 구매 · ${designPassPriceCash(page)}캐시 (영구)`;
    adminPassRow.hidden = isAdminUser !== true;
    adminPassButton.textContent = adminOwned ? `관리자: 디자인 ${layout} 이용권 회수` : `관리자: 디자인 ${layout} 이용권 부여`;
  }
  const handlePassPurchased = (layout) => {
        stopDesignPreview();
        syncPassPanel();
        status.textContent = Number(draftLayout) === layout
          ? `이용권을 구매했어요. 디자인 ${layout}${numberJosa(layout, '을', '를')} 저장할게요.`
          : `이용권을 구매했어요. 이제 디자인 ${layout}${numberJosa(layout, '을', '를')} 고르면 바로 저장돼요.`;
        layoutOptions.querySelectorAll('.profile-layout-option-copy small').forEach((small, index) => {
          if (layoutOptionsData[index]?.[0] === layout) small.textContent = layoutOptionsData[index][2];
        });
        //  미리보던 디자인을 샀으면 바로 저장하고 창을 닫는다(고르면 바로 저장되는 방식과 같게).
        if (Number(draftLayout) === layout) void saveLayoutAndClose();
  };
  //  미리보기 띠의 [이용권 구매]도 같은 처리(구매 후 바로 저장)를 쓴다.
  dialog._onPassPurchased = handlePassPurchased;
  buy.addEventListener('click', () => {
    const layout = passPanelLayout();
    openDesignPassPurchaseDialog(currentPage || page, { layout, onPurchased: () => handlePassPurchased(layout) });
  });
  adminPassButton.addEventListener('click', async () => {
    const target = currentPage || page;
    const layout = passPanelLayout();
    const passKey = `layout${layout}`;
    const grant = target.designPass?.[passKey] !== true;
    adminPassButton.disabled = true;
    try {
      const result = await callDesignPass({ action: grant ? 'admin-grant' : 'admin-revoke', streamerId: target.streamer.id, layout });
      target.designPass = { ...(target.designPass || {}), [passKey]: result.data?.owned === true, priceCash: designPassPriceCash(target) };
      showToast(grant ? '이 팬페이지에 이용권을 부여했어요.' : '이 팬페이지의 이용권을 회수했어요.');
    } catch (error) {
      showToast(error.message || '이용권 상태를 바꾸지 못했어요.');
    } finally {
      adminPassButton.disabled = false;
      syncPassPanel();
    }
  });
  syncPassPanel();
  const unownedPaid = PAID_FANPAGE_LAYOUTS.filter((n) => !designPassOwned(page, n) && n !== initialLayout);
  if (unownedPaid.length) {
    status.textContent = `디자인 ${unownedPaid.join('·')}${numberJosa(unownedPaid[unownedPaid.length - 1], '은', '는')} 구매자 전용이에요. 선택하면 1분 동안 미리볼 수 있어요.`;
  }
  layoutChoice.append(layoutLegend, layoutOptions);
  card.append(headingRow, intro, layoutChoice, passPanel, adminPassRow, status);
  dialog.append(card);
  return dialog;
}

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
    ['activity', '.upbo-section', '업보·룰렛', '진행 현황과 확률'],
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
  const preferredTab = previousTabStreamerId === streamerIdForTabs ? view.dataset.fanpageActiveTab : 'home';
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
    //  팬: 내 통합 캐시로 이 팬페이지의 유료 디자인을 대신 열어 주기(선물). 로그인 계정만, 잔액 부족이면 충전 버튼이 보인다.
    const gift = document.createElement('button');
    gift.id = 'profileDesignGiftButton'; gift.type = 'button'; gift.className = 'button';
    gift.textContent = '🎁 스트리머에게 선물'; gift.title = '내 통합 캐시로 이 스트리머에게 유료 디자인이나 다마고치를 선물합니다';
    gift.addEventListener('click', () => { if (requireFanLoginUi(false)) openDesignGiftChooser(page); });
    actions.append(gift);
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
    { key: 'content', label: '콘텐츠', eyebrow: 'STREAMER CONTENTS', title: '다시보기와 활동 기록', description: '영상, 대회 이력, 참여한 서버, 플레이한 게임을 모아봤어요.' },
    { key: 'video-library', label: '즐겨찾기', eyebrow: 'FAVORITES', title: '즐겨찾기', description: '스트리머가 라이브에서 자주 시청하는 영상을 모았습니다.' },
    { key: 'rolling-paper', label: '롤링페이퍼', eyebrow: 'ROLLING PAPER', title: '주제별 롤링페이퍼', description: '기념일과 특별한 순간마다 응원 메시지를 남겨 보세요.' },
    { key: 'qna', label: 'Q&A', eyebrow: 'FAN Q&A', title: '팬 Q&A', description: '스트리머의 질문에 답하고, 고른 답은 방송 슬라이드로 소개돼요.' },
    { key: 'memories', label: '기억의 순간', eyebrow: 'MEMORY MOMENTS', title: '기억의 순간', description: '100일·200일 방송처럼 오래 간직하고 싶은 기념 다시보기를 모아봤어요.' },
    { key: 'comment-up', label: '댓글 UP 체크', eyebrow: 'COMMENT UP', title: '댓글 UP 체크', description: '등록한 게시글에서 남긴 댓글의 UP과 순위를 확인해요.' },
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
    const editModeToggle = tab.key === 'tamagotchi' ? null : createFanpageEditModeToggle(page);
    if (editModeToggle) heading.append(editModeToggle);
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
    ['activity', createFanPageTabPanel(tabDefinition('activity'), usesBinderLayout
      ? [createFanPageColumnStacks('fanpage-activity-columns', [upboSection, messengerSection], [rouletteSection]), gallerySection]
      : usesColumnLayout
      ? [featuredPair, createFanPageColumnStacks('fanpage-activity-columns', [upboSection, messengerSection], [rouletteSection]), gallerySection, fanCharacterCard ? null : ogqSection]
      : [featuredPair, upboSection, rouletteSection, messengerSection, gallerySection, fanCharacterCard ? null : ogqSection])],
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
    if (tabKey === 'activity') {
      gallerySection.loadGallery?.();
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
    //  모바일은 모든 디자인에서 탭 바가 한 줄 가로 스크롤이므로 선택한 탭이 항상 보이도록 가운데로 맞춘다.
    if (tabNav.scrollWidth > tabNav.clientWidth + 1) {
      const activeButton = tabButtons.get(tabKey);
      if (activeButton) {
        const targetLeft = activeButton.offsetLeft - (tabNav.clientWidth - activeButton.offsetWidth) / 2;
        tabNav.scrollTo({ left: Math.max(0, targetLeft), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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
  if (typeof ResizeObserver === 'function') new ResizeObserver(updateTabNavEdges).observe(tabNav);
  requestAnimationFrame(updateTabNavEdges);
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
    ['comment-up-section', '댓글 UP 체크'], ['affiliate-promo-card', '제휴 상품'],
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
    const number = document.createElement('span'); number.className = 'fan-quick-number';
    number.setAttribute('aria-hidden', 'true');
    number.textContent = String(index + 1).padStart(2, '0');
    const label = document.createElement('span'); label.className = 'fan-quick-label'; label.textContent = section.label;
    button.append(number, label);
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

    get(ref(marketDb, `sparklines/${stock.id}`)).then((snapshot) => {
      if (requestId !== stockPriceSparklineRequest) return;
      const saved = snapshot.val();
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
    viewers.textContent = `시청자 ${Number(state.viewerCount || 0).toLocaleString('ko-KR')}명`;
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
  const bestCard = renderBestStreamerCard({ fanCount: state.fanCount, totalBroadHours: state.totalBroadHours, isBest: state.isBest === true, vodCount: state.vodCount, vodCountedAt: state.vodCountedAt, viewerScore: state.viewerScore, viewerSamples: state.viewerSamples, specialty: state.specialty, replayCount: state.replayCount, replaySeconds: state.replaySeconds, retention: state.retention }, currentPage && currentPage.canManage === true ? () => {
    //  관리자·스트리머 수동 갱신: VOD 수·평균 동접 점수를 바로 다시 센다.
    state.bestForce = true; state.forceNext = true; loadLiveStatus(page.streamer.id);
  } : null, currentPage && currentPage.canManage === true ? async (type, value) => {
    //  다시보기 유지율 근거 직접 입력(유지율 %·방송 횟수·방송 시간 중 하나)
    const result = (await callBestRetention({ streamerId: page.streamer.id, type, value })).data;
    state.retention = result && result.retention ? result.retention : null;
    refreshLiveSection(page.streamer.id);
  } : null);
  if (bestCard) content.append(bestCard);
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
    const result = shared && shared.live ? shared.live : (await callLiveStatus(owner ? { streamerId, owner: true, ...(bestForce ? { force: true } : {}) } : { streamerId })).data;
    if (!currentPage || currentPage.streamer.id !== streamerId) return;
    state.hasLoaded = true; state.loadedAt = Date.now();
    state.isLive = result.isLive === true;
    state.title = typeof result.title === 'string' ? result.title : '';
    state.viewerCount = Number(result.viewerCount) || 0;
    state.broadcastId = typeof result.broadcastId === 'string' ? result.broadcastId : '';
    state.streamUrl = typeof result.streamUrl === 'string' ? result.streamUrl : '';
    state.thumbnailUrl = typeof result.thumbnailUrl === 'string' ? result.thumbnailUrl : '';
    if (Number.isFinite(result.fanCount) && result.fanCount >= 0) state.fanCount = result.fanCount;
    if (Number.isFinite(result.totalBroadHours) && result.totalBroadHours >= 0) state.totalBroadHours = result.totalBroadHours;
    if (typeof result.isBest === 'boolean') state.isBest = result.isBest;
    if (typeof result.specialty === 'string') state.specialty = result.specialty;
    if (Number.isFinite(result.vodCount) && result.vodCount >= 0) { state.vodCount = result.vodCount; state.vodCountedAt = Number(result.vodCountedAt) || 0; }
    if (Number.isFinite(result.viewerScore)) { state.viewerScore = result.viewerScore; state.viewerSamples = Number(result.viewerSamples) || 0; }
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
  actions.append(analytics);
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
    : '아직 갱신된 다시보기 목록이 없어요.';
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
    const views = document.createElement('span'); views.textContent = `조회 ${Math.max(0, Number(vod.readCount) || 0).toLocaleString('ko-KR')}`;
    metadata.append(date, views); copy.append(vodTitle, metadata); card.append(imageFrame, copy); grid.append(card);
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

function isLeagueOfLegendsPlayedGame(game) {
  return getOpggGameType(game) === 'league-of-legends';
}

const OP_GG_PLAYED_GAME_CONFIG = Object.freeze({
  'league-of-legends': {
    label: 'League of Legends · OP.GG', accountField: 'riotId', inputLabel: 'League of Legends Riot ID',
    placeholder: 'Riot ID (예: Hide on bush#KR1)', hint: 'Riot ID와 지역으로 OP.GG 전적 페이지를 열어요. 계정 확인이나 전적 수집은 하지 않으며 입력한 ID는 팬페이지에 공개됩니다.',
  },
  valorant: {
    label: '발로란트 · OP.GG', accountField: 'riotId', inputLabel: '발로란트 Riot ID',
    placeholder: 'Riot ID (예: TenZ#NA1)', hint: '발로란트 Riot ID를 OP.GG 전적 페이지로 연결해요. OP.GG에서 검색되지 않거나 비공개 프로필이면 전적이 보이지 않을 수 있습니다.',
  },
  overwatch: {
    label: '오버워치 2 · OP.GG', accountField: 'battleTag', inputLabel: '오버워치 BattleTag',
    placeholder: 'BattleTag (예: OVERLOG#1234)', hint: 'BattleTag는 이름과 숫자 태그를 함께 입력해 주세요. 프로필이 공개되어 있어야 OP.GG에서 전적을 볼 수 있습니다.',
  },
  pubg: {
    label: '배틀그라운드 · OP.GG', accountField: 'pubgNickname', inputLabel: '배틀그라운드 닉네임',
    placeholder: '게임 내 닉네임 (Steam/카카오 ID 아님)', hint: '배틀그라운드 게임 안에서 사용하는 닉네임을 입력해 주세요. OP.GG 검색은 PC 버전만 지원합니다.',
  },
});

function getOpggGameType(game) {
  if (!game || typeof game !== 'object') return '';
  if (Object.hasOwn(OP_GG_PLAYED_GAME_CONFIG, game.gameType)) return game.gameType;
  const name = String(game.name || '').trim();
  if (/^(?:league of legends|리그 오브 레전드|롤)$/i.test(name)) return 'league-of-legends';
  if (/^(?:valorant|발로란트)$/i.test(name)) return 'valorant';
  if (/^(?:overwatch(?:\s*2)?|오버워치(?:\s*2)?)$/i.test(name)) return 'overwatch';
  if (/^(?:pubg(?:\s*:\s*battlegrounds)?|playerunknown'?s battlegrounds|배틀그라운드|펍지)$/i.test(name)) return 'pubg';
  return '';
}

function getOpggAccountId(game, gameType = getOpggGameType(game)) {
  const field = OP_GG_PLAYED_GAME_CONFIG[gameType]?.accountField;
  return field && typeof game?.[field] === 'string' ? game[field].trim() : '';
}

function buildOpggProfileUrl(game) {
  const gameType = getOpggGameType(game);
  const accountId = getOpggAccountId(game, gameType);
  if (!gameType || !accountId) return '';
  if (gameType === 'league-of-legends') {
    if (!LEAGUE_OPGG_REGIONS.some(([region]) => region === game.opggRegion)) return '';
    const [gameName, tagLine, ...extra] = accountId.split('#');
    if (!gameName?.trim() || !tagLine?.trim() || extra.length) return '';
    return `https://op.gg/lol/summoners/${game.opggRegion}/${encodeURIComponent(`${gameName.trim()}-${tagLine.trim()}`)}`;
  }
  if (gameType === 'valorant') {
    const [gameName, tagLine, ...extra] = accountId.split('#');
    if (!gameName?.trim() || !tagLine?.trim() || extra.length) return '';
    return `https://op.gg/valorant/profile/${encodeURIComponent(`${gameName.trim()}-${tagLine.trim()}`)}`;
  }
  if (gameType === 'overwatch') {
    if (!/^[^#]+#\d{3,12}$/.test(accountId)) return '';
    const region = ['global', 'us', 'eu', 'kr'].includes(game.overwatchRegion) ? game.overwatchRegion : 'global';
    return `https://op.gg/overwatch/search?playerName=${encodeURIComponent(accountId)}&region=${region}`;
  }
  if (gameType === 'pubg') return `https://op.gg/pubg/user/${encodeURIComponent(accountId)}`;
  return '';
}

function createOpggRegionSelect(selectedRegion = 'kr') {
  const select = document.createElement('select'); select.name = 'opggRegion';
  select.setAttribute('aria-label', 'OP.GG 서버 지역');
  LEAGUE_OPGG_REGIONS.forEach(([region, label]) => {
    const option = document.createElement('option'); option.value = region; option.textContent = label;
    if (region === selectedRegion) option.selected = true;
    select.append(option);
  });
  return select;
}

function createOverwatchOpggRegionSelect(selectedRegion = 'global') {
  const select = document.createElement('select'); select.name = 'overwatchRegion';
  select.setAttribute('aria-label', 'OP.GG 오버워치 검색 지역');
  [['global', '전체'], ['kr', '한국'], ['us', '미국'], ['eu', '유럽']].forEach(([region, label]) => {
    const option = document.createElement('option'); option.value = region; option.textContent = label;
    if (region === selectedRegion) option.selected = true;
    select.append(option);
  });
  return select;
}

function createOpggAccountForm(page, appId, gameType, initialGame = null, isAddForm = false) {
  const config = OP_GG_PLAYED_GAME_CONFIG[gameType];
  const form = document.createElement('form');
  form.className = isAddForm ? 'played-games-add-form played-games-opgg-form' : 'played-game-opgg-editor';
  form.dataset.gameType = gameType;
  const input = document.createElement('input'); input.type = 'text'; input.name = 'accountId';
  input.required = true; input.maxLength = 120; input.autocomplete = 'off';
  input.value = getOpggAccountId(initialGame, gameType);
  input.placeholder = config.placeholder; input.setAttribute('aria-label', config.inputLabel);
  form.append(input);
  let regionSelect = null;
  if (gameType === 'league-of-legends') {
    regionSelect = createOpggRegionSelect(initialGame?.opggRegion || 'kr');
    form.append(regionSelect);
  } else if (gameType === 'overwatch') {
    regionSelect = createOverwatchOpggRegionSelect(initialGame?.overwatchRegion || 'global');
    form.append(regionSelect);
  }
  if (regionSelect) form.classList.add('has-region-selector');
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary';
  save.textContent = isAddForm ? '계정 저장' : '저장';
  form.append(save);
  if (isAddForm) {
    const hint = document.createElement('small'); hint.className = 'played-games-owner-hint';
    hint.textContent = config.hint;
    form.append(hint);
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!page.isOwner || !form.reportValidity()) return;
    saveOpggAccount(page, appId, gameType, input, regionSelect, save);
  });
  return { form, input, regionSelect, save };
}

function renderPlayedGamesSection(page) {
  const state = fanPageContentStateFor(page.streamer.id);
  const games = Array.isArray(page.playedGames) ? page.playedGames : state.playedGames;
  const section = document.createElement('section');
  section.className = 'played-games-section content-card';
  section.id = 'playedGamesSection';

  const heading = document.createElement('div'); heading.className = 'played-games-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'PLAYED GAMES';
  const title = document.createElement('h2'); title.textContent = '플레이한 게임';
  const count = document.createElement('span'); count.className = 'played-games-count';
  count.textContent = `${games.length.toLocaleString('ko-KR')}개`;
  copy.append(eyebrow, title, count); heading.append(copy);
  const gamesEditPrompt = createStreamerEditVerificationPrompt(page, '플레이한 게임 목록');
  if (gamesEditPrompt) heading.append(gamesEditPrompt);
  section.append(heading);

  const description = document.createElement('p'); description.className = 'played-games-description';
  description.textContent = '함께 플레이한 게임과 다시보기를 모아뒀어요.';
  section.append(description);

  if (page.isOwner) {
    const addPanel = document.createElement('div'); addPanel.className = 'played-games-add-panel';
    const gameType = document.createElement('select'); gameType.className = 'played-games-type-select';
    gameType.setAttribute('aria-label', '추가할 게임 종류');
    [['custom', '일반 게임'], ...Object.entries(OP_GG_PLAYED_GAME_CONFIG).map(([value, config]) => [value, config.label])].forEach(([value, label]) => {
      const option = document.createElement('option'); option.value = value; option.textContent = label; gameType.append(option);
    });
    addPanel.append(gameType);
    const form = document.createElement('form'); form.className = 'played-games-add-form';
    const nameInput = document.createElement('input'); nameInput.type = 'text'; nameInput.name = 'gameName';
    nameInput.maxLength = 100; nameInput.placeholder = '게임 이름 (Steam은 자동으로 가져와요)';
    nameInput.setAttribute('aria-label', '추가할 게임 이름');
    const linkInput = document.createElement('input'); linkInput.type = 'url'; linkInput.name = 'gameUrl';
    linkInput.required = true; linkInput.maxLength = 500; linkInput.placeholder = 'Steam 등 게임 페이지 링크';
    linkInput.setAttribute('aria-label', '추가할 게임 링크');
    const add = document.createElement('button'); add.type = 'submit'; add.className = 'button button-primary';
    add.textContent = '＋ 게임 추가';
    form.append(nameInput, linkInput, add);
    const hint = document.createElement('small'); hint.className = 'played-games-owner-hint';
    hint.textContent = 'Steam은 이름과 썸네일을 자동으로 가져오고, 다른 게임은 이름과 HTTPS 링크를 직접 입력해 주세요. 게임마다 SOOP 다시보기를 연결할 수 있어요.';
    form.append(hint);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (form.reportValidity()) addPlayedGame(page, nameInput, linkInput, add);
    });
    let opggEditor = createOpggAccountForm(page, '', 'league-of-legends', null, true);
    opggEditor.form.hidden = true;
    gameType.addEventListener('change', () => {
      const selectedType = gameType.value;
      const showOpgg = Boolean(OP_GG_PLAYED_GAME_CONFIG[selectedType]);
      form.hidden = showOpgg;
      opggEditor.form.hidden = !showOpgg;
      if (showOpgg && opggEditor.form.dataset.gameType !== selectedType) {
        const replacement = createOpggAccountForm(page, '', selectedType, null, true);
        opggEditor.form.replaceWith(replacement.form);
        opggEditor = replacement;
      }
      (showOpgg ? opggEditor.input : nameInput).focus();
    });
    addPanel.append(form, opggEditor.form); section.append(addPanel);
  }

  if (!games.length) {
    const empty = document.createElement('p'); empty.className = 'played-games-empty-state';
    if (!state.playedGamesLoaded) {
      if (state.playedGamesLoading) { empty.textContent = '플레이한 게임 목록을 불러오고 있어요.'; empty.classList.add('is-loading'); }
      else if (state.playedGamesError) {
        empty.textContent = state.playedGamesError;
        const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button played-games-retry-button';
        retry.textContent = '다시 불러오기'; retry.addEventListener('click', () => loadPlayedGames(page));
        section.append(empty, retry);
        return section;
      } else empty.textContent = '플레이한 게임 목록을 불러옵니다.';
    } else {
      empty.textContent = page.isOwner ? '아직 추가한 게임이 없어요. 게임 링크로 첫 게임을 등록해 보세요.' : '아직 등록된 게임이 없어요.';
    }
    section.append(empty);
    return section;
  }

  const grid = document.createElement('div'); grid.className = 'played-games-grid';
  const cachedVods = page.vods && Array.isArray(page.vods.items) ? page.vods.items : [];
  games.forEach((game) => {
    const appId = String(game && game.appId || '');
    if (!/^(?:[1-9]\d{0,9}|custom_[a-f0-9]{32})$/.test(appId)) return;
    const card = document.createElement('article'); card.className = 'played-game-card';
    const top = document.createElement('div'); top.className = 'played-game-main';
    const link = document.createElement('a'); link.className = 'played-game-steam-link';
    link.href = typeof game.gameUrl === 'string' && /^https:\/\//i.test(game.gameUrl) ? game.gameUrl : '#';
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `${game.name || '게임'} ${isLeagueOfLegendsPlayedGame(game) ? '공식 페이지' : '게임 페이지'} 열기`);
    const frame = document.createElement('span'); frame.className = 'played-game-thumbnail-frame';
    if (typeof game.thumbnailUrl === 'string' && /^https:\/\/(?:[^/]+\.)?steamstatic\.com\//i.test(game.thumbnailUrl)) {
      const image = document.createElement('img'); image.className = 'played-game-thumbnail';
      image.src = game.thumbnailUrl; image.alt = ''; image.loading = 'lazy'; image.decoding = 'async';
      image.addEventListener('error', () => { image.remove(); frame.classList.add('is-missing'); }, { once: true });
      frame.append(image);
    } else {
      frame.classList.add('is-missing');
      frame.dataset.label = isLeagueOfLegendsPlayedGame(game) ? 'LEAGUE OF LEGENDS' : (game.isSteam ? 'STEAM GAME' : 'GAME');
    }
    const details = document.createElement('span'); details.className = 'played-game-details';
    const name = document.createElement('strong'); name.textContent = game.name || 'Steam 게임';
    const shortcut = document.createElement('span');
    shortcut.textContent = isLeagueOfLegendsPlayedGame(game) ? 'League of Legends 공식 페이지 ↗' : (game.isSteam ? 'Steam에서 게임 보기 ↗' : '게임 링크 열기 ↗');
    details.append(name, shortcut); link.append(frame, details); top.append(link);
    if (page.isOwner) {
      const removeGame = document.createElement('button'); removeGame.type = 'button';
      removeGame.className = 'button played-game-delete-button'; removeGame.textContent = '삭제';
      removeGame.setAttribute('aria-label', `${game.name || '게임'} 삭제`);
      removeGame.addEventListener('click', () => deletePlayedGame(page, appId, removeGame));
      top.append(removeGame);
    } else {
      const editPrompt = createStreamerEditVerificationPrompt(page, `${game.name || '게임'} 항목`);
      if (editPrompt) top.append(editPrompt);
    }
    card.append(top);

    const opggGameType = getOpggGameType(game);
    const opggConfig = OP_GG_PLAYED_GAME_CONFIG[opggGameType];
    const opggAccountId = getOpggAccountId(game, opggGameType);
    const opggUrl = opggGameType ? buildOpggProfileUrl(game) : '';
    if (opggGameType) {
      const accountPanel = document.createElement('div'); accountPanel.className = 'played-game-opgg-account';
      if (opggUrl) {
        const accountCopy = document.createElement('div'); accountCopy.className = 'played-game-opgg-copy';
        const accountId = document.createElement('strong'); accountId.textContent = opggAccountId;
        accountCopy.append(accountId);
        if (opggGameType === 'league-of-legends') {
          const regionLabel = LEAGUE_OPGG_REGIONS.find(([region]) => region === game.opggRegion)?.[1] || String(game.opggRegion || 'kr').toUpperCase();
          const region = document.createElement('span'); region.textContent = `${regionLabel} 서버`;
          accountCopy.append(region);
        } else if (opggGameType === 'overwatch') {
          const regionLabel = { global: '전체', kr: '한국', us: '미국', eu: '유럽' }[game.overwatchRegion] || '전체';
          const region = document.createElement('span'); region.textContent = `${regionLabel} 검색`;
          accountCopy.append(region);
        }
        const opggLink = document.createElement('a'); opggLink.className = 'button button-primary played-game-opgg-link';
        opggLink.href = opggUrl; opggLink.target = '_blank'; opggLink.rel = 'noopener noreferrer';
        opggLink.textContent = '전적 보러가기 ↗'; opggLink.setAttribute('aria-label', `${opggAccountId} OP.GG 전적 새 탭에서 열기`);
        accountPanel.append(accountCopy, opggLink);
      } else {
        const disconnected = document.createElement('span'); disconnected.className = 'played-game-opgg-unlinked';
        disconnected.textContent = page.isOwner ? `${opggConfig.inputLabel}를 연결하면 OP.GG 전적 링크가 표시돼요.` : '아직 전적 계정이 연결되지 않았어요.';
        accountPanel.append(disconnected);
      }
      if (page.isOwner) {
        const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'button played-game-opgg-edit';
        toggle.textContent = opggUrl ? '계정 ID 수정' : '계정 ID 연결';
        const editor = createOpggAccountForm(page, appId, opggGameType, game);
        editor.form.hidden = true;
        const actions = document.createElement('div'); actions.className = 'played-game-opgg-actions';
        const save = editor.save;
        save.remove();
        const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
        cancel.addEventListener('click', () => { editor.form.hidden = true; toggle.hidden = false; });
        actions.append(save, cancel);
        editor.form.append(actions);
        toggle.addEventListener('click', () => { toggle.hidden = true; editor.form.hidden = false; editor.input.focus(); });
        accountPanel.append(toggle, editor.form);
        if (opggUrl) {
          const unlink = document.createElement('button'); unlink.type = 'button'; unlink.className = 'played-game-opgg-unlink';
          unlink.textContent = '연결 해제';
          unlink.addEventListener('click', () => removeOpggAccount(page, appId, opggGameType, unlink));
          accountPanel.append(unlink);
        }
      }
      card.append(accountPanel);
    }

    const record = game.bestRecord && typeof game.bestRecord === 'object' ? game.bestRecord : null;
    if (!(opggGameType && opggUrl) && (record || page.isOwner)) {
    const recordSection = document.createElement('div'); recordSection.className = 'played-game-record';
    const recordCopy = document.createElement('div'); recordCopy.className = 'played-game-record-copy';
    const recordLabel = document.createElement('span'); recordLabel.className = 'played-game-record-label';
    const recordValue = document.createElement('strong'); recordValue.className = 'played-game-record-value';
    if (record && ['rank', 'record'].includes(record.type) && typeof record.value === 'string' && record.value.trim()) {
      recordLabel.textContent = record.type === 'rank' ? '최고랭크' : '최고기록';
      recordValue.textContent = record.value;
      recordCopy.append(recordLabel, recordValue);
    } else {
      recordCopy.classList.add('is-empty');
      recordCopy.textContent = '최고기록이나 최고랭크를 등록해 보세요.';
    }
    recordSection.append(recordCopy);
    if (page.isOwner) {
      const editor = document.createElement('form'); editor.className = 'played-game-record-editor'; editor.hidden = true;
      const type = document.createElement('select'); type.name = 'recordType'; type.setAttribute('aria-label', '기록 종류');
      [['record', '최고기록'], ['rank', '최고랭크']].forEach(([value, label]) => {
        const option = document.createElement('option'); option.value = value; option.textContent = label;
        if (record && record.type === value) option.selected = true;
        type.append(option);
      });
      const value = document.createElement('input'); value.type = 'text'; value.name = 'recordValue';
      value.maxLength = 100; value.value = record && typeof record.value === 'string' ? record.value : '';
      value.placeholder = '예: 다이아몬드 2 또는 12,500점'; value.setAttribute('aria-label', `${game.name || '게임'} 최고기록 또는 최고랭크`);
      const actions = document.createElement('div'); actions.className = 'played-game-record-actions';
      const save = document.createElement('button'); save.type = 'submit'; save.className = 'button button-primary'; save.textContent = '저장';
      const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
      cancel.addEventListener('click', () => { editor.hidden = true; recordSection.querySelector('.played-game-record-edit').hidden = false; });
      actions.append(save, cancel);
      const hint = document.createElement('small'); hint.textContent = '내용을 비우고 저장하면 기록을 삭제해요.';
      editor.append(type, value, actions, hint);
      const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'button played-game-record-edit';
      edit.textContent = record ? '기록 수정' : '기록 추가';
      edit.addEventListener('click', () => { edit.hidden = true; editor.hidden = false; value.focus(); });
      editor.addEventListener('submit', (event) => {
        event.preventDefault(); savePlayedGameRecord(page, appId, type, value, save);
      });
      recordSection.append(edit, editor);
    }
    card.append(recordSection);
    }

    const vods = Array.isArray(game.vods) ? game.vods : [];
    const vodHeading = document.createElement('div'); vodHeading.className = 'played-game-vods-heading';
    const vodLabel = document.createElement('strong'); vodLabel.textContent = '다시보기';
    const vodCount = document.createElement('span'); vodCount.textContent = `${vods.length}개`;
    vodHeading.append(vodLabel, vodCount); card.append(vodHeading);
    if (vods.length) {
      const vodList = document.createElement('ul'); vodList.className = 'played-game-vod-list';
      vods.forEach((vodEntry) => {
        const vodId = String(vodEntry && vodEntry.id || '');
        if (!/^\d{1,20}$/.test(vodId)) return;
        const vodData = cachedVods.find((item) => String(item && item.id) === vodId);
        const item = document.createElement('li'); item.className = 'played-game-vod-item';
        const vodLink = document.createElement('a'); vodLink.href = `https://vod.sooplive.com/player/${encodeURIComponent(vodId)}`;
        vodLink.target = '_blank'; vodLink.rel = 'noopener noreferrer';
        vodLink.textContent = vodData && vodData.title && vodData.title !== '제목 없음' ? vodData.title : `다시보기 #${vodId}`;
        vodLink.setAttribute('aria-label', `${vodLink.textContent} 열기`);
        item.append(vodLink);
        if (page.isOwner) {
          const removeVod = document.createElement('button'); removeVod.type = 'button';
          removeVod.className = 'played-game-vod-delete'; removeVod.textContent = '×';
          removeVod.setAttribute('aria-label', `다시보기 #${vodId} 삭제`);
          removeVod.addEventListener('click', () => deletePlayedGameVod(page, appId, vodId, removeVod));
          item.append(removeVod);
        }
        vodList.append(item);
      });
      card.append(vodList);
    } else {
      const noVods = document.createElement('p'); noVods.className = 'played-game-no-vods';
      noVods.textContent = '연결된 다시보기가 없어요.';
      card.append(noVods);
    }
    if (page.isOwner) {
      const vodForm = document.createElement('form'); vodForm.className = 'played-game-vod-form';
      const vodInput = document.createElement('input'); vodInput.type = 'url'; vodInput.name = 'vodUrl';
      vodInput.required = true; vodInput.maxLength = 500; vodInput.placeholder = 'SOOP 다시보기 링크';
      vodInput.setAttribute('aria-label', `${game.name || '게임'}에 연결할 SOOP 다시보기 링크`);
      const addVod = document.createElement('button'); addVod.type = 'submit'; addVod.className = 'button'; addVod.textContent = '링크 연결';
      vodForm.append(vodInput, addVod);
      vodForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (vodForm.reportValidity()) addPlayedGameVod(page, appId, vodInput, addVod);
      });
      card.append(vodForm);
    }
    grid.append(card);
  });
  section.append(grid);
  return section;
}

async function addPlayedGame(page, nameInput, linkInput, button) {
  if (!page.isOwner || button.disabled) return;
  button.disabled = true; button.textContent = '게임 확인 중…';
  try {
    const result = (await callPlayedGames({
      action: 'add-game', streamerId: page.streamer.id,
      gameName: nameInput.value.trim(), gameUrl: linkInput.value.trim(),
    })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast('플레이한 게임을 추가했어요.');
  } catch (error) {
    showToast(error.message || '게임을 추가하지 못했어요.');
  } finally {
    button.disabled = false; button.textContent = '＋ 게임 추가';
  }
}

async function saveOpggAccount(page, appId, gameType, accountInput, regionSelect, button) {
  if (!page.isOwner || button.disabled) return;
  const originalText = button.textContent;
  button.disabled = true; button.textContent = '저장 중…';
  try {
    const result = (await callPlayedGames({
      //  OP.GG accounts are unique per supported game type. Resolve the existing
      // entry on the server by game type so stale client card IDs cannot block edits.
      action: 'save-opgg-account', streamerId: page.streamer.id, gameType,
      accountId: accountInput.value.trim(),
      ...(gameType === 'league-of-legends' ? { opggRegion: regionSelect?.value || 'kr' } : {}),
      ...(gameType === 'overwatch' ? { overwatchRegion: regionSelect?.value || 'global' } : {}),
    })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast(`${OP_GG_PLAYED_GAME_CONFIG[gameType]?.inputLabel || '계정 ID'}를 저장했어요. 전적 링크를 사용할 수 있어요.`);
  } catch (error) {
    showToast(error.message || '계정 ID를 저장하지 못했어요.');
  } finally {
    button.disabled = false; button.textContent = originalText;
  }
}

async function removeOpggAccount(page, appId, gameType, button) {
  const label = OP_GG_PLAYED_GAME_CONFIG[gameType]?.inputLabel || '계정 ID';
  if (!page.isOwner || button.disabled || !confirm(`${label} 연결을 해제할까요? 저장된 최고기록과 다시보기는 그대로 보존됩니다.`)) return;
  button.disabled = true;
  try {
    const result = (await callPlayedGames({ action: 'remove-opgg-account', streamerId: page.streamer.id, appId, gameType })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast('OP.GG 계정 연결을 해제했어요.');
  } catch (error) {
    showToast(error.message || 'OP.GG 계정 연결을 해제하지 못했어요.');
    button.disabled = false;
  }
}

async function addPlayedGameVod(page, appId, input, button) {
  if (!page.isOwner || button.disabled) return;
  button.disabled = true; button.textContent = '연결 중…';
  try {
    const result = (await callPlayedGames({ action: 'add-vod', streamerId: page.streamer.id, appId, vodUrl: input.value.trim() })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast('다시보기를 게임에 연결했어요.');
  } catch (error) {
    showToast(error.message || '다시보기를 연결하지 못했어요.');
  } finally {
    button.disabled = false; button.textContent = '링크 연결';
  }
}

async function savePlayedGameRecord(page, appId, type, input, button) {
  if (!page.isOwner || button.disabled) return;
  button.disabled = true; button.textContent = '저장 중…';
  try {
    const result = (await callPlayedGames({
      action: 'set-record', streamerId: page.streamer.id, appId,
      recordType: type.value, recordValue: input.value.trim(),
    })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast(input.value.trim() ? '게임 최고기록을 저장했어요.' : '게임 최고기록을 삭제했어요.');
  } catch (error) {
    showToast(error.message || '게임 최고기록을 저장하지 못했어요.');
    button.disabled = false; button.textContent = '저장';
  }
}

async function deletePlayedGame(page, appId, button) {
  if (!page.isOwner || button.disabled || !confirm('이 게임과 연결된 다시보기를 모두 삭제할까요?')) return;
  button.disabled = true;
  try {
    const result = (await callPlayedGames({ action: 'delete-game', streamerId: page.streamer.id, appId })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast('게임을 삭제했어요.');
  } catch (error) {
    showToast(error.message || '게임을 삭제하지 못했어요.');
    button.disabled = false;
  }
}

async function deletePlayedGameVod(page, appId, vodId, button) {
  if (!page.isOwner || button.disabled || !confirm('이 다시보기 링크를 삭제할까요?')) return;
  button.disabled = true;
  try {
    const result = (await callPlayedGames({ action: 'delete-vod', streamerId: page.streamer.id, appId, vodId })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast('다시보기 링크를 삭제했어요.');
  } catch (error) {
    showToast(error.message || '다시보기를 삭제하지 못했어요.');
    button.disabled = false;
  }
}

function refreshPlayedGamesSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('playedGamesSection');
  if (section) section.replaceWith(renderPlayedGamesSection(currentPage));
}

async function loadPlayedGames(page) {
  const streamerId = page.streamer.id;
  const state = fanPageContentStateFor(streamerId);
  if (state.playedGamesLoaded || state.playedGamesLoading) return;
  const revision = state.playedGamesRevision;
  state.playedGamesLoading = true; state.playedGamesError = '';
  refreshPlayedGamesSection(streamerId);
  try {
    const result = (await fanFileOrCall(streamerId, 'played-games', 30 * 60 * 1000, (file) => Array.isArray(file.playedGames) && { playedGames: file.playedGames },
      () => callPlayedGames({ action: 'list', streamerId }))).data;
    const entries = Array.isArray(result.playedGames) ? result.playedGames : [];
    if (state.playedGamesRevision === revision) rememberFanPageContent(streamerId, 'playedGames', entries);
  } catch (error) {
    state.playedGamesError = error.message || '플레이한 게임 목록을 불러오지 못했어요.';
  } finally {
    state.playedGamesLoading = false;
    if (currentPage && currentPage.streamer.id === streamerId) {
      currentPage.playedGames = state.playedGames;
      refreshPlayedGamesSection(streamerId);
    }
  }
}

function fanPageMemoryStateFor(streamerId) {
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

function renderCommentUpSection(page) {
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

function renderMemoriesSection(page) {
  const state = fanPageMemoryStateFor(page.streamer.id);
  const memories = Array.isArray(page.memories) ? page.memories : state.memories;
  const section = document.createElement('section');
  section.className = 'memory-moments-section content-card';
  section.id = 'memoryMomentsSection';

  const heading = document.createElement('div'); heading.className = 'memory-moments-heading';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'MEMORY MOMENTS';
  const title = document.createElement('h2'); title.textContent = '기억의 순간';
  const count = document.createElement('span'); count.className = 'memory-moments-count';
  count.textContent = `${memories.length.toLocaleString('ko-KR')}개`;
  copy.append(eyebrow, title, count); heading.append(copy);
  const memoriesEditPrompt = createStreamerEditVerificationPrompt(page, '기억의 순간 목록');
  if (memoriesEditPrompt) heading.append(memoriesEditPrompt);
  section.append(heading);

  const description = document.createElement('p'); description.className = 'memory-moments-description';
  description.textContent = '100일, 200일 방송처럼 오래 간직하고 싶은 기념 다시보기를 모아뒀어요.';
  section.append(description);

  //  2026-11-20 팬도 등록할 수 있다(로그인 팬, 이 스트리머의 SOOP 다시보기만, 하루 3개, 바로 공개). 판정은 서버가 한다.
  const memoryFanMode = !page.isOwner;
  if (memoryFanMode && !hasRecognizedFanpageAccount()) {
    const loginRow = document.createElement('div'); loginRow.className = 'memory-moments-form';
    const login = document.createElement('button'); login.type = 'button'; login.className = 'button button-primary';
    login.textContent = '로그인하고 기억의 순간 추가하기';
    login.addEventListener('click', () => showFanPageModal($('loginChoiceDialog')));
    const hint = document.createElement('small'); hint.className = 'memory-moments-owner-hint';
    hint.textContent = '팬도 이 스트리머의 SOOP 다시보기 중 기억하고 싶은 방송을 하루 3개까지 올릴 수 있어요.';
    loginRow.append(login, hint);
    section.append(loginRow);
  } else if (page.isOwner || memoryFanMode) {
    //  2026-11-20 추가 방식: [＋ 추가하기] → [목록에서 선택하기] / [링크로 추가하기].
    //  목록은 이미 받아 둔 이 스트리머의 SOOP 다시보기(page.vods)를 3×3 썸네일로 보여 주고, 고르면 제목을 정해 추가한다.
    section.append(renderMemoryAddPanel(page, state));
  }

  if (!memories.length) {
    const empty = document.createElement('p'); empty.className = 'memory-moments-empty';
    if (!state.loaded) {
      if (state.loading) { empty.textContent = '기억의 순간을 불러오고 있어요.'; empty.classList.add('is-loading'); }
      else if (state.error) {
        empty.textContent = state.error;
        const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button memory-moments-retry-button';
        retry.textContent = '다시 불러오기'; retry.addEventListener('click', () => loadFanPageMemories(page));
        section.append(empty, retry);
        return section;
      } else empty.textContent = '기억의 순간을 불러옵니다.';
    } else {
      empty.textContent = page.isOwner
        ? '아직 등록된 기억의 순간이 없어요. 첫 기념 다시보기를 추가해 보세요.'
        : '아직 등록된 기념 다시보기가 없어요.';
    }
    section.append(empty);
    return section;
  }

  const list = document.createElement('div'); list.className = 'memory-moments-list';
  memories.forEach((memory) => {
    if (!memory || !/^[0-9a-f-]{36}$/i.test(String(memory.id || ''))) return;
    const card = document.createElement('article'); card.className = 'memory-moment-card';
    const thumbnailFrame = document.createElement('div'); thumbnailFrame.className = 'memory-moment-thumbnail-frame';
    const thumbnailFallback = document.createElement('span'); thumbnailFallback.className = 'memory-moment-thumbnail-fallback';
    thumbnailFallback.textContent = '✦'; thumbnailFallback.setAttribute('aria-hidden', 'true');
    thumbnailFrame.append(thumbnailFallback);
    if (typeof memory.thumbnailUrl === 'string' && memory.thumbnailUrl) {
      const thumbnail = document.createElement('img'); thumbnail.className = 'memory-moment-thumbnail';
      thumbnail.src = memory.thumbnailUrl; thumbnail.alt = `${memory.title || '기억의 순간'} 썸네일`;
      thumbnail.loading = 'lazy'; thumbnail.decoding = 'async'; thumbnail.referrerPolicy = 'no-referrer';
      thumbnail.addEventListener('error', () => {
        thumbnailFrame.classList.remove('has-thumbnail');
        thumbnail.remove();
      }, { once: true });
      thumbnailFrame.classList.add('has-thumbnail');
      thumbnailFrame.append(thumbnail);
    }
    const detail = document.createElement('div'); detail.className = 'memory-moment-detail';
    const meta = document.createElement('div'); meta.className = 'memory-moment-meta';
    const platform = document.createElement('span'); platform.className = 'memory-moment-platform';
    platform.textContent = memory.platform === 'youtube' ? 'YouTube' : 'SOOP';
    const createdAt = Number(memory.createdAt);
    if (Number.isFinite(createdAt) && createdAt > 0) {
      const date = document.createElement('time'); date.className = 'memory-moment-date';
      date.dateTime = new Date(createdAt).toISOString();
      date.textContent = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' }).format(createdAt);
      meta.append(platform, date);
    } else {
      meta.append(platform);
    }
    const name = document.createElement('h3'); name.className = 'memory-moment-title';
    name.textContent = String(memory.title || '기억의 순간');
    detail.append(meta, name);
    const actions = document.createElement('div'); actions.className = 'memory-moment-actions';
    const play = document.createElement('button'); play.type = 'button'; play.className = 'button button-primary memory-moment-play';
    play.textContent = '▶ 팬페이지에서 재생';
    play.addEventListener('click', () => {
      if (memory.platform === 'youtube') openYouTubePlayer({ id: memory.videoId, title: memory.title });
      else openVodPlayer({ id: memory.videoId, title: memory.title });
    });
    const external = document.createElement('a'); external.className = 'button memory-moment-external';
    external.href = memory.url; external.target = '_blank'; external.rel = 'noopener noreferrer';
    external.textContent = '원본 링크 ↗';
    actions.append(play, external);
    if (memory.byFan) {
      const badge = document.createElement('span'); badge.className = 'memory-moment-fan-badge';
      badge.textContent = '팬이 올렸어요';
      detail.append(badge);
    }
    if (page.isOwner || memory.mine === true || ownMemoryIds(page.streamer.id).includes(memory.id)) {
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button memory-moment-delete';
      remove.disabled = state.saving || state.deletingId === memory.id;
      remove.textContent = state.deletingId === memory.id ? '삭제 중…' : '삭제';
      remove.setAttribute('aria-label', `${memory.title || '기억의 순간'} 삭제`);
      remove.addEventListener('click', () => deleteMemoryMoment(page, memory, remove));
      actions.append(remove);
    } else {
      const editPrompt = createStreamerEditVerificationPrompt(page, `${memory.title || '기억의 순간'} 항목`);
      if (editPrompt) actions.append(editPrompt);
    }
    card.append(thumbnailFrame, detail, actions); list.append(card);
  });
  section.append(list);
  return section;
}

const MEMORY_PICKER_PAGE_SIZE = 9;
function memoryHint(page) {
  const hint = document.createElement('small'); hint.className = 'memory-moments-owner-hint';
  hint.textContent = page.isOwner
    ? '팬들도 이 스트리머의 SOOP 다시보기를 하루 3개까지 올릴 수 있어요. 마음에 들지 않는 항목은 언제든 삭제할 수 있어요. 링크로는 YouTube 영상도 추가할 수 있어요.'
    : '이 스트리머의 SOOP 다시보기만 올릴 수 있어요(하루 3개). 올리면 바로 보이고, 스트리머가 삭제할 수 있어요.';
  return hint;
}
function setMemoryAddMode(page, mode, extra = {}) {
  const state = fanPageMemoryStateFor(page.streamer.id);
  Object.assign(state, { addMode: mode, pickedVodId: '', pickPage: 0, pickQuery: '', pickSearch: null }, extra);
  refreshMemoriesSection(page.streamer.id);
}
function renderMemoryAddPanel(page, state) {
  const panel = document.createElement('div'); panel.className = 'memory-moments-form memory-add-panel';
  const mode = state.addMode || '';
  const backButton = () => {
    const back = document.createElement('button'); back.type = 'button'; back.className = 'button';
    back.textContent = '취소'; back.addEventListener('click', () => setMemoryAddMode(page, ''));
    return back;
  };
  if (!mode) {
    const open = document.createElement('button'); open.type = 'button'; open.className = 'button button-primary';
    open.textContent = '＋ 추가하기';
    open.addEventListener('click', () => setMemoryAddMode(page, 'choose'));
    panel.append(open, memoryHint(page));
    return panel;
  }
  if (mode === 'choose') {
    const row = document.createElement('div'); row.className = 'memory-add-choices';
    const fromList = document.createElement('button'); fromList.type = 'button'; fromList.className = 'button button-primary';
    fromList.textContent = '목록에서 선택하기';
    fromList.addEventListener('click', () => setMemoryAddMode(page, 'list'));
    const byLink = document.createElement('button'); byLink.type = 'button'; byLink.className = 'button';
    byLink.textContent = '링크로 추가하기';
    byLink.addEventListener('click', () => setMemoryAddMode(page, 'link'));
    row.append(fromList, byLink, backButton());
    panel.append(row, memoryHint(page));
    return panel;
  }
  const form = document.createElement('form'); form.className = 'memory-add-form';
  const momentTitle = document.createElement('input'); momentTitle.type = 'text'; momentTitle.name = 'title';
  momentTitle.required = true; momentTitle.maxLength = 80; momentTitle.placeholder = '예: 100일 방송 다시보기';
  momentTitle.setAttribute('aria-label', '기억의 순간 제목');
  const add = document.createElement('button'); add.type = 'submit'; add.className = 'button button-primary';
  add.disabled = state.saving; add.textContent = state.saving ? '저장 중…' : '＋ 순간 추가';
  if (mode === 'link') {
    const videoUrl = document.createElement('input'); videoUrl.type = 'url'; videoUrl.name = 'url';
    videoUrl.required = true; videoUrl.maxLength = 500;
    videoUrl.placeholder = page.isOwner ? 'SOOP 다시보기 또는 YouTube 영상 링크' : '이 스트리머의 SOOP 다시보기 링크';
    videoUrl.setAttribute('aria-label', '기억의 순간 다시보기 링크');
    form.append(momentTitle, videoUrl, add, backButton());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (form.reportValidity()) addMemoryMoment(page, momentTitle, videoUrl, add);
    });
    panel.append(form, memoryHint(page));
    return panel;
  }
  // mode === 'list': 이 스트리머 방송국 다시보기를 SOOP에서 검색해 9개씩 보여 준다(서버 1회에 27개 = 3쪽).
  const search = state.pickSearch || (state.pickSearch = { key: null, items: [], page: 0, hasMore: true, total: 0, loading: false, error: '' });
  const picked = search.items.find((vod) => String(vod.id) === state.pickedVodId);
  const already = new Set((state.memories || []).filter((m) => m && m.platform === 'soop').map((m) => String(m.videoId)));
  if (picked) {
    const chosen = document.createElement('div'); chosen.className = 'memory-picked-vod';
    if (picked.thumbnailUrl) {
      const img = document.createElement('img'); img.src = picked.thumbnailUrl; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      chosen.append(img);
    }
    const label = document.createElement('span'); label.textContent = picked.title || 'SOOP 다시보기';
    chosen.append(label);
    momentTitle.value = state.pickedTitle ?? String(picked.title || '').slice(0, 80);
    momentTitle.addEventListener('input', () => { state.pickedTitle = momentTitle.value; });
    const urlHolder = { value: `https://vod.sooplive.com/player/${picked.id}` };
    const other = document.createElement('button'); other.type = 'button'; other.className = 'button';
    other.textContent = '다른 영상 고르기';
    other.addEventListener('click', () => { state.pickedVodId = ''; state.pickedTitle = undefined; refreshMemoriesSection(page.streamer.id); });
    form.append(momentTitle, add, other, backButton());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (form.reportValidity()) addMemoryMoment(page, momentTitle, urlHolder, add);
    });
    panel.append(chosen, form);
    return panel;
  }
  const head = document.createElement('div'); head.className = 'memory-picker-head';
  const headText = document.createElement('strong'); headText.textContent = '기억하고 싶은 다시보기를 골라 주세요';
  head.append(headText, backButton());
  const searchForm = document.createElement('form'); searchForm.className = 'memory-picker-search-form';
  const input = document.createElement('input'); input.type = 'search'; input.className = 'memory-picker-search';
  input.placeholder = '방송국 다시보기 제목으로 검색'; input.maxLength = 40; input.value = state.pickQuery || '';
  input.setAttribute('aria-label', '방송국 다시보기 검색'); input.enterKeyHint = 'search';
  const go = document.createElement('button'); go.type = 'submit'; go.className = 'button'; go.textContent = '검색';
  searchForm.append(input, go);
  const results = document.createElement('div'); results.className = 'memory-picker-results';
  panel.append(head, searchForm, results);

  const keyOf = (query) => String(query || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const fetchMore = async () => {
    if (search.loading || !search.hasMore) return;
    const key = search.key;
    search.loading = true; search.error = ''; draw();
    try {
      const result = await callMemories({ action: 'listVods', streamerId: page.streamer.id, keyword: state.pickQuery || '', page: search.page + 1 });
      if (search.key !== key) return; // 그 사이 검색어가 바뀜
      const vods = result.data?.vods || {};
      const known = new Set(search.items.map((vod) => String(vod.id)));
      search.items.push(...(Array.isArray(vods.items) ? vods.items : []).filter((vod) => /^\d{1,20}$/.test(String(vod?.id || '')) && !known.has(String(vod.id))));
      search.page = Number(vods.page) || search.page + 1;
      search.total = Number(vods.total) || search.items.length;
      search.hasMore = !!vods.hasMore;
    } catch (error) {
      if (search.key !== key) return;
      if (error?.details?.loginRequired) showFanPageModal($('loginChoiceDialog'));
      search.error = error.message || '다시보기를 불러오지 못했어요.';
    } finally {
      if (search.key === key) { search.loading = false; draw(); }
    }
  };
  const startSearch = (query) => {
    state.pickQuery = query; state.pickPage = 0;
    Object.assign(search, { key: keyOf(query), items: [], page: 0, hasMore: true, total: 0, loading: false, error: '' });
    fetchMore();
  };
  let typingTimer = 0;
  input.addEventListener('input', () => {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { if (keyOf(input.value) !== search.key) startSearch(input.value); }, 500);
  });
  searchForm.addEventListener('submit', (event) => {
    event.preventDefault(); clearTimeout(typingTimer);
    if (keyOf(input.value) !== search.key || search.error) startSearch(input.value);
  });

  function draw() {
    results.replaceChildren();
    const pageCount = Math.max(1, Math.ceil(search.items.length / MEMORY_PICKER_PAGE_SIZE));
    const pageIndex = Math.min(state.pickPage || 0, pageCount - 1);
    const shown = search.items.slice(pageIndex * MEMORY_PICKER_PAGE_SIZE, (pageIndex + 1) * MEMORY_PICKER_PAGE_SIZE);
    if (!shown.length) {
      const note = document.createElement('p'); note.className = 'memory-moments-empty';
      if (search.loading) { note.textContent = '방송국 다시보기를 찾고 있어요.'; note.classList.add('is-loading'); }
      else if (search.error) note.textContent = search.error;
      else note.textContent = search.key ? `'${String(state.pickQuery).trim()}'에 맞는 다시보기가 없어요.` : '방송국에 다시보기가 없어요.';
      results.append(note);
      if (!search.loading && search.error) {
        const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'button'; retry.textContent = '다시 시도';
        retry.addEventListener('click', () => startSearch(state.pickQuery || ''));
        results.append(retry);
      }
      if (!search.loading) {
        const byLink = document.createElement('button'); byLink.type = 'button'; byLink.className = 'button';
        byLink.textContent = '링크로 추가하기'; byLink.addEventListener('click', () => setMemoryAddMode(page, 'link'));
        results.append(byLink);
      }
      return;
    }
    if (search.key) {
      const count = document.createElement('small'); count.className = 'memory-picker-count';
      count.textContent = `검색 결과 ${search.total.toLocaleString('ko-KR')}개`;
      results.append(count);
    }
    const grid = document.createElement('div'); grid.className = 'memory-picker-grid';
    shown.forEach((vod) => {
      const added = already.has(String(vod.id));
      const item = document.createElement('button'); item.type = 'button'; item.className = 'memory-picker-item';
      item.disabled = added;
      item.setAttribute('aria-label', `${vod.title || '다시보기'}${added ? ' (이미 추가됨)' : ' 선택'}`);
      const frame = document.createElement('span'); frame.className = 'memory-picker-thumb';
      if (vod.thumbnailUrl) {
        const img = document.createElement('img'); img.src = vod.thumbnailUrl; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => img.remove(), { once: true });
        frame.append(img);
      }
      if (added) { const tag = document.createElement('em'); tag.textContent = '추가됨'; frame.append(tag); }
      const name = document.createElement('span'); name.className = 'memory-picker-title'; name.textContent = vod.title || 'SOOP 다시보기';
      item.append(frame, name);
      item.addEventListener('click', () => { state.pickedVodId = String(vod.id); state.pickedTitle = undefined; refreshMemoriesSection(page.streamer.id); });
      grid.append(item);
    });
    results.append(grid);
    const pager = document.createElement('div'); pager.className = 'memory-picker-pager';
    const prev = document.createElement('button'); prev.type = 'button'; prev.className = 'button'; prev.textContent = '‹ 이전';
    prev.disabled = pageIndex === 0;
    prev.addEventListener('click', () => { state.pickPage = pageIndex - 1; draw(); });
    const totalPages = Math.max(pageCount, Math.ceil((search.total || 0) / MEMORY_PICKER_PAGE_SIZE));
    const info = document.createElement('span'); info.textContent = `${pageIndex + 1} / ${totalPages}`;
    const next = document.createElement('button'); next.type = 'button'; next.className = 'button';
    next.textContent = search.loading ? '불러오는 중…' : '다음 ›';
    next.disabled = search.loading || (pageIndex >= pageCount - 1 && !search.hasMore);
    next.addEventListener('click', async () => {
      state.pickPage = pageIndex + 1;
      if (pageIndex + 1 >= pageCount) await fetchMore(); else draw();
    });
    pager.append(prev, info, next);
    results.append(pager);
  }
  //  처음 열면(또는 다시 그려질 때 결과가 없으면) 검색어 없이 최신 다시보기부터 불러온다.
  if (search.key === null) startSearch(state.pickQuery || ''); else draw();
  return panel;
}

//  내가 올린 기억의 순간 번호(이 기기에만). 공개 파일에는 등록자 정보가 없어 삭제 버튼 표시에만 쓰고, 삭제 허용은 서버가 판정한다.
const OWN_MEMORY_IDS_KEY = 'streamerFanPage.ownMemoryIds.v1';
function ownMemoryIds(streamerId) {
  try { const all = JSON.parse(localStorage.getItem(OWN_MEMORY_IDS_KEY) || '{}'); return Array.isArray(all[streamerId]) ? all[streamerId] : []; } catch (_) { return []; }
}
function rememberOwnMemoryIds(streamerId, memories) {
  try {
    const all = JSON.parse(localStorage.getItem(OWN_MEMORY_IDS_KEY) || '{}');
    const ids = new Set([...(Array.isArray(all[streamerId]) ? all[streamerId] : []), ...memories.filter((m) => m && m.mine === true).map((m) => m.id)]);
    const live = new Set(memories.map((m) => m && m.id));
    all[streamerId] = [...ids].filter((id) => live.has(id)).slice(-50);
    localStorage.setItem(OWN_MEMORY_IDS_KEY, JSON.stringify(all));
  } catch (_) { /* 저장 불가 기기 */ }
}

async function addMemoryMoment(page, titleInput, urlInput, button) {
  const state = fanPageMemoryStateFor(page.streamer.id);
  if (state.saving || button.disabled) return;
  state.saving = true; button.disabled = true; button.textContent = '저장 중…';
  try {
    const result = (await callMemories({
      action: 'add', streamerId: page.streamer.id, title: titleInput.value.trim(), url: urlInput.value.trim(),
    })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    state.memories = Array.isArray(result.memories) ? result.memories : [];
    rememberOwnMemoryIds(page.streamer.id, state.memories);
    state.addMode = ''; state.pickedVodId = ''; state.pickedTitle = undefined;
    state.loaded = true; state.error = ''; state.revision += 1;
    page.memories = state.memories;
    currentPage.memories = state.memories;
    state.saving = false;
    refreshMemoriesSection(page.streamer.id);
    showToast('기억의 순간을 추가했어요.');
  } catch (error) {
    if (error?.details?.loginRequired) showFanPageModal($('loginChoiceDialog'));
    showToast(error.message || '기억의 순간을 추가하지 못했어요.');
  } finally {
    state.saving = false;
    if (button.isConnected) { button.disabled = false; button.textContent = '＋ 순간 추가'; }
  }
}

async function loadFanPageMemories(page) {
  const state = fanPageMemoryStateFor(page.streamer.id);
  if (state.loaded || state.loading) {
    if (state.loaded) {
      page.memories = state.memories;
      if (currentPage && currentPage.streamer.id === page.streamer.id) currentPage.memories = state.memories;
    }
    return;
  }
  const revision = state.revision;
  state.loading = true; state.error = '';
  refreshMemoriesSection(page.streamer.id);
  try {
    const result = (await fanFileOrCall(page.streamer.id, 'memories', DAY_MS, (file) => Array.isArray(file.memories) && { memories: file.memories, canManage: false },
      () => callMemories({ action: 'list', streamerId: page.streamer.id }))).data;
    const entries = Array.isArray(result.memories) ? result.memories : [];
    if (state.revision === revision) {
      state.memories = entries;
      state.loaded = true;
      if (currentPage && currentPage.streamer.id === page.streamer.id) currentPage.memories = entries;
      page.memories = entries;
    }
  } catch (error) {
    state.error = error.message || '기억의 순간을 불러오지 못했어요.';
  } finally {
    state.loading = false;
    if (currentPage && currentPage.streamer.id === page.streamer.id) {
      currentPage.memories = state.memories;
      refreshMemoriesSection(page.streamer.id);
    }
  }
}

async function deleteMemoryMoment(page, memory, button) {
  const state = fanPageMemoryStateFor(page.streamer.id);
  if (state.saving || button.disabled
    || !confirm(`“${memory.title}” 기억의 순간을 삭제할까요?`)) return;
  state.saving = true; state.deletingId = memory.id; button.disabled = true; button.textContent = '삭제 중…';
  try {
    const result = (await callMemories({ action: 'delete', streamerId: page.streamer.id, id: memory.id })).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
    state.memories = Array.isArray(result.memories) ? result.memories : [];
    state.loaded = true; state.error = ''; state.revision += 1;
    page.memories = state.memories;
    currentPage.memories = state.memories;
    showToast('기억의 순간을 삭제했어요.');
  } catch (error) {
    showToast(error.message || '기억의 순간을 삭제하지 못했어요.');
  } finally {
    state.saving = false; state.deletingId = '';
    refreshMemoriesSection(page.streamer.id);
  }
}

function refreshMemoriesSection(streamerId) {
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('memoryMomentsSection');
  if (section) section.replaceWith(renderMemoriesSection(currentPage));
}

function videoLibraryStateFor(streamerId) {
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
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('videoLibrarySection');
  if (!section) return;
  const focusedSearch = options.preserveSearchFocus && section.contains(document.activeElement)
    && document.activeElement.matches('.video-library-search') ? document.activeElement : null;
  const selectionStart = focusedSearch ? focusedSearch.selectionStart : null;
  const selectionEnd = focusedSearch ? focusedSearch.selectionEnd : null;
  section.replaceWith(renderVideoLibrarySection(currentPage));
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
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) { dialog.close(); return; }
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

function renderVideoLibrarySection(page) {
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

async function loadVideoLibrary(page, options = {}) {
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
    const result = (!searchMode && !cursor && !isAdminUser
      ? await fanFileOrCall(page.streamer.id, `list-${state.categoryId || 'all'}`, 10 * 60 * 1000, (file) => file.library, callLibrary, '_library')
      : await callLibrary()).data;
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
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
    if (currentPage && currentPage.streamer.id === page.streamer.id) {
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
    if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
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
    if (currentPage && currentPage.streamer.id === page.streamer.id) {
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

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function parseLocalDateKey(value) {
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

function renderGallerySection(page) {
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
        if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
        galleryData = response.data || { totalCount: 0, items: [] };
        hasLoaded = true;
      } catch (error) {
        if (!currentPage || currentPage.streamer.id !== page.streamer.id) return;
        errorMessage = error.message || '갤러리를 불러오지 못했어요.';
      } finally {
        if (currentPage && currentPage.streamer.id === page.streamer.id) {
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
  element.style.top = `${rect.y / WEEKLY_SCHEDULE_LAYOUT.height * 100}%`;
  element.style.width = `${rect.w / WEEKLY_SCHEDULE_LAYOUT.width * 100}%`;
  element.style.height = `${rect.h / WEEKLY_SCHEDULE_LAYOUT.height * 100}%`;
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

function renderCalendarSection(page) {
  const state = weeklyScheduleGraphicStateFor(page.streamer.id);
  const canManage = page.unverified !== true && (page.isOwner || (isAdminUser && editUiAllowed(page)));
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
        if (isFanpageLayoutThree(currentPage)) { label.textContent = `${date.getMonth() + 1}/${date.getDate()} ${String(weekday).charAt(0)}`; label.setAttribute('aria-label', fullDayLabel); }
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
  const canManage = page.unverified !== true && editUiAllowed(page) && (page.isOwner === true || page.isStreamerOwner === true || isAdminUser);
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

function weeklyScheduleGraphicStateFor(streamerId) {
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

function renderWeeklyScheduleDialog(page) {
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
    option.textContent = template.premium ? `${template.label} (유료)` : template.label;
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
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
  const section = $('calendarSection');
  if (section) {
    section._cleanupWeeklyScheduleViewport?.();
    section.replaceWith(renderCalendarSection(currentPage));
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
  if (!currentPage || currentPage.streamer.id !== streamerId) return;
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

function renderVodPlayerDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'vodPlayerDialog'; dialog.className = 'account-dialog vod-player-dialog';
  const card = document.createElement('div'); card.className = 'account-dialog-card vod-player-card';
  const heading = document.createElement('div'); heading.className = 'vod-player-heading';
  const title = document.createElement('h2'); title.id = 'vodPlayerTitle'; title.textContent = '방송 다시보기';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button profile-settings-close';
  close.setAttribute('aria-label', '플레이어 닫기'); close.textContent = '×';
  close.addEventListener('click', () => dialog.close());
  heading.append(title, close);
  const frame = document.createElement('div'); frame.className = 'vod-player-frame vod-player-frame-soop';
  const iframe = document.createElement('iframe'); iframe.id = 'vodPlayerFrame'; iframe.title = 'SOOP 다시보기 및 채팅 플레이어';
  iframe.src = 'about:blank'; iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.append(iframe);
  const footer = document.createElement('div'); footer.className = 'vod-player-footer';
  const note = document.createElement('p'); note.textContent = 'SOOP 플레이어 안의 스피커 버튼이나 ↑/↓ 키로 볼륨을 조절할 수 있어요. 재생되지 않으면 SOOP에서 열어 주세요.';
  const link = document.createElement('a'); link.id = 'vodPlayerExternalLink'; link.className = 'button button-primary';
  link.href = 'https://vod.sooplive.com/'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'SOOP에서 열기 ↗';
  footer.append(note, link);
  const comments = document.createElement('section'); comments.id = 'vodCommentsPanel'; comments.className = 'vod-comments-panel';
  comments.setAttribute('aria-live', 'polite');
  comments.textContent = '댓글을 불러오고 있어요.';
  card.append(heading, frame, footer, comments); dialog.append(card);
  dialog.addEventListener('close', () => {
    iframe.src = 'about:blank';
    vodCommentRequestId += 1;
    vodCommentState = null;
  });
  return dialog;
}

function openVodPlayer(vod) {
  if (!/^\d{1,20}$/.test(String(vod && vod.id || ''))) return;
  const id = encodeURIComponent(vod.id);
  $('vodPlayerTitle').textContent = vod.title || '방송 다시보기';
  $('vodPlayerExternalLink').href = `https://vod.sooplive.com/player/${id}`;
  $('vodPlayerFrame').src = `https://vod.sooplive.com/player/${id}/embed?autoPlay=false&mutePlay=false&showChat=true`;
  showFanPageModal($('vodPlayerDialog'));
  vodCommentState = {
    streamerId: currentPage.streamer.id,
    vodId: String(vod.id),
    activeTab: 'soop',
    profileEditorOpen: false,
    loading: true,
    loadingMore: false,
    error: '',
    profile: null,
    canDelete: false,
    soop: { available: true, totalCount: 0, items: [], hasMore: false, nextPageNo: 1, nextLastNo: 0, error: '' },
    fanpage: { items: [], hasMore: false, countLabel: '0' },
  };
  const requestId = ++vodCommentRequestId;
  renderVodCommentsContents();
  loadVodComments(requestId);
}

function createVodCommentAvatar(profile) {
  const avatar = document.createElement('span');
  avatar.className = 'vod-comment-avatar';
  const nickname = String(profile && profile.nickname || '?');
  const url = String(profile && profile.avatarUrl || '');
  if (url) {
    const image = document.createElement('img');
    image.src = url;
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => {
      avatar.replaceChildren();
      avatar.textContent = nickname.charAt(0) || '?';
      avatar.classList.add('is-fallback');
    }, { once: true });
    avatar.append(image);
  } else {
    avatar.textContent = nickname.charAt(0) || '?';
    avatar.classList.add('is-fallback');
  }
  return avatar;
}

function formatCommentDate(value, soopFormat = false) {
  if (soopFormat) {
    const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(String(value || ''));
    return match ? `${match[1]}.${match[2]}.${match[3]} ${match[4]}` : String(value || '');
  }
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp)) return '';
  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul',
  }).format(new Date(timestamp));
}

function renderVodCommentItem(comment, source) {
  const article = document.createElement('article');
  article.className = 'vod-comment-item';
  const identity = document.createElement('div'); identity.className = 'vod-comment-identity';
  identity.append(createVodCommentAvatar(comment));
  const copy = document.createElement('div'); copy.className = 'vod-comment-author-copy';
  const nickname = document.createElement('strong'); nickname.className = 'vod-comment-nickname'; nickname.textContent = comment.nickname || 'SOOP 유저';
  const meta = document.createElement('span'); meta.className = 'vod-comment-meta';
  const handle = comment.soopId ? `@${comment.soopId}` : '';
  const created = formatCommentDate(comment.createdAt, source === 'soop');
  meta.textContent = [handle, created].filter(Boolean).join(' · ');
  copy.append(nickname, meta); identity.append(copy);
  if (source === 'fanpage' && vodCommentState && vodCommentState.canDelete) {
    const remove = document.createElement('button'); remove.type = 'button';
    remove.className = 'vod-comment-delete'; remove.textContent = '삭제';
    remove.setAttribute('aria-label', `${comment.nickname || '사용자'} 댓글 삭제`);
    remove.addEventListener('click', () => deleteVodComment(comment.id));
    identity.append(remove);
  }
  const content = document.createElement('p'); content.className = 'vod-comment-content'; content.textContent = comment.content || '';
  article.append(identity, content);
  return article;
}

function renderCommentProfileEditor() {
  const state = vodCommentState;
  const wrap = document.createElement('div'); wrap.className = 'vod-comment-profile-editor';
  if (!canSaveCommentProfile()) {
    const title = document.createElement('strong'); title.textContent = '로그인 후 댓글 프로필 설정';
    const note = document.createElement('p');
    note.textContent = '게스트 세션에서는 프로필을 저장할 수 없어요. Google·카카오 로그인 또는 스트리머 인증을 완료해 주세요.';
    const login = document.createElement('button'); login.type = 'button'; login.className = 'button button-primary';
    login.textContent = '로그인 / 인증';
    login.addEventListener('click', () => showFanPageModal($('loginChoiceDialog')));
    wrap.append(title, note, login);
    return wrap;
  }
  const title = document.createElement('strong'); title.textContent = state.profile ? '댓글 프로필 수정' : '댓글 프로필 설정';
  const note = document.createElement('p');
  note.textContent = '배팅시장 또는 갤러리에 저장된 프로필을 불러옵니다. 저장하면 팬페이지 댓글에 이 프로필이 표시돼요.';
  const grid = document.createElement('div'); grid.className = 'vod-comment-profile-fields';
  const nicknameLabel = document.createElement('label'); nicknameLabel.textContent = '닉네임';
  const nickname = document.createElement('input'); nickname.type = 'text'; nickname.maxLength = 12;
  nickname.autocomplete = 'nickname'; nickname.placeholder = '1~12자';
  nickname.value = state.profile && state.profile.nickname || '';
  nicknameLabel.append(nickname);
  const soopLabel = document.createElement('label'); soopLabel.textContent = 'SOOP 아이디 (선택)';
  const soopId = document.createElement('input'); soopId.type = 'text'; soopId.maxLength = 20;
  soopId.autocomplete = 'off'; soopId.placeholder = '영문 소문자/숫자';
  soopId.value = state.profile && state.profile.soopId || '';
  soopLabel.append(soopId); grid.append(nicknameLabel, soopLabel);
  const actions = document.createElement('div'); actions.className = 'vod-comment-profile-actions';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
  cancel.addEventListener('click', () => {
    if (!state.profile) return;
    state.profileEditorOpen = false;
    renderVodCommentsContents();
  });
  const save = document.createElement('button'); save.type = 'button'; save.className = 'button button-primary'; save.textContent = '프로필 저장';
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      if (!canSaveCommentProfile()) {
        showFanPageModal($('loginChoiceDialog'));
        return;
      }
      const result = await callCommentProfileSave({ nickname: nickname.value.trim(), soopId: soopId.value.trim() });
      state.profile = { ...result.data.profile, source: 'streamerFanPageCommentProfiles' };
      state.profileEditorOpen = false;
      renderVodCommentsContents();
      showToast('댓글 프로필을 저장했어요.');
    } catch (error) {
      showToast(error.message || '댓글 프로필을 저장하지 못했어요.');
    } finally { save.disabled = false; }
  });
  actions.append(cancel, save); wrap.append(title, note, grid, actions);
  return wrap;
}

function renderFanpageCommentComposer() {
  const state = vodCommentState;
  const composer = document.createElement('div'); composer.className = 'vod-comment-composer';
  const canComment = canSaveCommentProfile();
  if (canComment && state.profile) {
    const identity = document.createElement('div'); identity.className = 'vod-comment-composer-identity';
    identity.append(createVodCommentAvatar(state.profile));
    const name = document.createElement('strong'); name.textContent = state.profile.nickname;
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'vod-comment-profile-edit'; edit.textContent = '프로필 수정';
    edit.addEventListener('click', () => { state.profileEditorOpen = true; renderVodCommentsContents(); });
    identity.append(name, edit); composer.append(identity);
  } else {
    const prompt = document.createElement('p'); prompt.className = 'vod-comment-profile-required';
    prompt.textContent = canComment
      ? '댓글을 등록하려면 먼저 프로필을 설정해 주세요.'
      : '댓글을 등록하려면 로그인 후 댓글 프로필을 설정해 주세요.';
    composer.append(prompt);
  }
  if (state.profileEditorOpen || !state.profile || !canComment) composer.append(renderCommentProfileEditor());
  if (canComment && state.profile && !state.profileEditorOpen) {
    const textarea = document.createElement('textarea'); textarea.className = 'vod-comment-input';
    textarea.maxLength = 500; textarea.rows = 3; textarea.placeholder = '팬페이지에 댓글을 남겨보세요.';
    const footer = document.createElement('div'); footer.className = 'vod-comment-compose-footer';
    const count = document.createElement('span'); count.className = 'vod-comment-input-count'; count.textContent = '0 / 500';
    const submit = document.createElement('button'); submit.type = 'button'; submit.className = 'button button-primary';
    submit.textContent = '댓글 등록'; submit.disabled = true;
    textarea.addEventListener('input', () => {
      count.textContent = `${textarea.value.length} / 500`;
      submit.disabled = !textarea.value.trim() || state.loading;
    });
    submit.addEventListener('click', async () => {
      const content = textarea.value.trim();
      if (!content) return;
      submit.disabled = true;
      try {
        const result = await callVodCommentAdd({ streamerId: state.streamerId, vodId: state.vodId, content });
        state.fanpage.items = [...state.fanpage.items, result.data.comment].slice(-50);
        state.fanpage.hasMore = state.fanpage.hasMore || state.fanpage.items.length === 50;
        state.fanpage.countLabel = `${state.fanpage.items.length}${state.fanpage.hasMore ? '+' : ''}`;
        renderVodCommentsContents();
        showToast('팬페이지 댓글을 등록했어요.');
      } catch (error) {
        showToast(error.message || '댓글을 등록하지 못했어요.');
        submit.disabled = false;
      }
    });
    footer.append(count, submit); composer.append(textarea, footer);
  }
  return composer;
}

function renderVodCommentsContents() {
  const root = $('vodCommentsPanel');
  const state = vodCommentState;
  if (!root || !state) return;
  root.replaceChildren();
  const heading = document.createElement('div'); heading.className = 'vod-comments-heading';
  const headingCopy = document.createElement('div');
  const title = document.createElement('h3'); title.textContent = '다시보기 댓글';
  const hint = document.createElement('p'); hint.textContent = 'SOOP 댓글은 읽기 전용이며, 팬페이지 댓글은 이곳에서 등록할 수 있어요.';
  headingCopy.append(title, hint); heading.append(headingCopy);
  const tabs = document.createElement('div'); tabs.className = 'vod-comments-tabs'; tabs.setAttribute('role', 'tablist');
  const soopTab = document.createElement('button'); soopTab.type = 'button'; soopTab.setAttribute('role', 'tab');
  soopTab.setAttribute('aria-selected', String(state.activeTab === 'soop'));
  soopTab.className = state.activeTab === 'soop' ? 'is-active' : '';
  soopTab.textContent = `SOOP 댓글 ${state.soop.totalCount.toLocaleString('ko-KR')}`;
  soopTab.addEventListener('click', () => { state.activeTab = 'soop'; renderVodCommentsContents(); });
  const fanTab = document.createElement('button'); fanTab.type = 'button'; fanTab.setAttribute('role', 'tab');
  fanTab.setAttribute('aria-selected', String(state.activeTab === 'fanpage'));
  fanTab.className = state.activeTab === 'fanpage' ? 'is-active' : '';
  fanTab.textContent = `팬페이지 댓글 ${state.fanpage.countLabel || state.fanpage.items.length}`;
  fanTab.addEventListener('click', () => { state.activeTab = 'fanpage'; renderVodCommentsContents(); });
  tabs.append(soopTab, fanTab); root.append(heading, tabs);
  const body = document.createElement('div'); body.className = 'vod-comments-body';
  if (state.loading && !state.soop.items.length && !state.fanpage.items.length) {
    const loading = document.createElement('p'); loading.className = 'vod-comments-status loading-bar';
    loading.textContent = '댓글을 불러오고 있어요.'; body.append(loading); root.append(body); return;
  }
  if (state.error) {
    const error = document.createElement('p'); error.className = 'vod-comments-status is-error'; error.textContent = state.error;
    body.append(error);
  } else if (state.activeTab === 'soop') {
    if (state.soop.error) {
      const error = document.createElement('p'); error.className = 'vod-comments-status is-error'; error.textContent = state.soop.error;
      body.append(error);
    } else if (!state.soop.available) {
      const unavailable = document.createElement('p'); unavailable.className = 'vod-comments-status';
      unavailable.textContent = '이 다시보기에서는 SOOP 댓글을 사용할 수 없어요.'; body.append(unavailable);
    } else if (!state.soop.items.length) {
      const empty = document.createElement('p'); empty.className = 'vod-comments-status'; empty.textContent = '등록된 SOOP 댓글이 없어요.';
      body.append(empty);
    } else {
      const list = document.createElement('div'); list.className = 'vod-comments-list';
      state.soop.items.forEach((comment) => list.append(renderVodCommentItem(comment, 'soop')));
      body.append(list);
    }
    if (state.soop.hasMore) {
      const more = document.createElement('button'); more.type = 'button'; more.className = 'button vod-comments-more';
      more.textContent = state.loadingMore ? '불러오는 중…' : 'SOOP 댓글 더 보기'; more.disabled = state.loadingMore;
      more.addEventListener('click', loadMoreSoopVodComments); body.append(more);
    }
  } else {
    body.append(renderFanpageCommentComposer());
    if (!state.fanpage.items.length) {
      const empty = document.createElement('p'); empty.className = 'vod-comments-status'; empty.textContent = '아직 팬페이지 댓글이 없어요. 첫 댓글을 남겨보세요.';
      body.append(empty);
    } else {
      const list = document.createElement('div'); list.className = 'vod-comments-list';
      state.fanpage.items.forEach((comment) => list.append(renderVodCommentItem(comment, 'fanpage')));
      body.append(list);
      if (state.fanpage.hasMore) {
        const limit = document.createElement('p'); limit.className = 'vod-comments-status'; limit.textContent = '최근 댓글 50개를 표시하고 있어요.';
        body.append(limit);
      }
    }
  }
  root.append(body);
}

async function loadVodComments(requestId) {
  const state = vodCommentState;
  if (!state || requestId !== vodCommentRequestId) return;
  state.loading = true; state.error = '';
  renderVodCommentsContents();
  try {
    const result = await callVodComments({ streamerId: state.streamerId, vodId: state.vodId });
    if (!vodCommentState || requestId !== vodCommentRequestId) return;
    state.profile = result.data.profile || null;
    state.canDelete = result.data.canDelete === true;
    state.soop = result.data.soop;
    state.fanpage = result.data.fanpage;
    if (!state.profile) state.profileEditorOpen = true;
  } catch (error) {
    if (!vodCommentState || requestId !== vodCommentRequestId) return;
    state.error = error.message || '댓글을 불러오지 못했어요.';
  } finally {
    if (vodCommentState && requestId === vodCommentRequestId) {
      state.loading = false;
      renderVodCommentsContents();
    }
  }
}

async function loadMoreSoopVodComments() {
  const state = vodCommentState;
  if (!state || state.loadingMore || !state.soop.hasMore) return;
  const requestId = vodCommentRequestId;
  state.loadingMore = true; renderVodCommentsContents();
  try {
    const result = await callVodComments({
      streamerId: state.streamerId,
      vodId: state.vodId,
      soopPageNo: state.soop.nextPageNo,
      soopLastNo: state.soop.nextLastNo,
    });
    if (!vodCommentState || requestId !== vodCommentRequestId) return;
    const prior = state.soop;
    state.soop = {
      ...result.data.soop,
      items: [...prior.items, ...result.data.soop.items],
    };
    state.fanpage = result.data.fanpage;
  } catch (error) {
    showToast(error.message || 'SOOP 댓글을 더 불러오지 못했어요.');
  } finally {
    if (vodCommentState && requestId === vodCommentRequestId) {
      state.loadingMore = false; renderVodCommentsContents();
    }
  }
}

async function deleteVodComment(commentId) {
  const state = vodCommentState;
  if (!state || !state.canDelete || !confirm('이 팬페이지 댓글을 삭제할까요?')) return;
  try {
    await callVodCommentDelete({ streamerId: state.streamerId, vodId: state.vodId, commentId });
    state.fanpage.items = state.fanpage.items.filter((comment) => comment.id !== commentId);
    state.fanpage.countLabel = `${state.fanpage.items.length}${state.fanpage.hasMore ? '+' : ''}`;
    renderVodCommentsContents();
    showToast('팬페이지 댓글을 삭제했어요.');
  } catch (error) {
    showToast(error.message || '댓글을 삭제하지 못했어요.');
  }
}

function renderYouTubePlayerDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'youtubePlayerDialog'; dialog.className = 'account-dialog vod-player-dialog';
  const card = document.createElement('div'); card.className = 'account-dialog-card vod-player-card';
  const heading = document.createElement('div'); heading.className = 'vod-player-heading youtube-player-heading';
  const title = document.createElement('h2'); title.id = 'youtubePlayerTitle'; title.textContent = 'YouTube 영상';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button profile-settings-close';
  close.setAttribute('aria-label', 'YouTube 플레이어 닫기'); close.textContent = '×';
  close.addEventListener('click', () => dialog.close());
  const frame = document.createElement('div'); frame.className = 'vod-player-frame';
  frame.id = 'youtubePlayerFrame';
  const volumeControls = document.createElement('div'); volumeControls.className = 'youtube-player-volume';
  const volumeLabel = document.createElement('label'); volumeLabel.htmlFor = 'youtubePlayerVolume'; volumeLabel.textContent = '볼륨';
  const volumeSlider = document.createElement('input'); volumeSlider.id = 'youtubePlayerVolume';
  volumeSlider.type = 'range'; volumeSlider.min = '0'; volumeSlider.max = '100'; volumeSlider.step = '1';
  volumeSlider.value = String(youtubeVolumeLevel); volumeSlider.disabled = true;
  volumeSlider.setAttribute('aria-label', 'YouTube 영상 볼륨');
  const volumeOutput = document.createElement('output'); volumeOutput.id = 'youtubePlayerVolumeOutput';
  volumeOutput.htmlFor = volumeSlider.id; volumeOutput.textContent = `${youtubeVolumeLevel}%`;
  const muteButton = document.createElement('button'); muteButton.id = 'youtubePlayerMuteButton';
  muteButton.type = 'button'; muteButton.className = 'button youtube-mute-button'; muteButton.textContent = '🔊'; muteButton.disabled = true;
  muteButton.setAttribute('aria-label', '음소거'); muteButton.title = '음소거';
  volumeControls.append(volumeLabel, volumeSlider, volumeOutput, muteButton);
  heading.append(title, volumeControls, close);
  const footer = document.createElement('div'); footer.className = 'vod-player-footer';
  const note = document.createElement('p'); note.id = 'youtubePlayerNote';
  note.textContent = '영상은 YouTube 공식 플레이어로 재생돼요. 외부 재생이 제한된 영상은 YouTube에서 열어 주세요.';
  const link = document.createElement('a'); link.id = 'youtubePlayerExternalLink'; link.className = 'button button-primary';
  link.href = 'https://www.youtube.com/'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'YouTube에서 열기 ↗';
  footer.append(note, link);
  const broadcastWarning = document.createElement('p'); broadcastWarning.id = 'youtubePlayerBroadcastWarning';
  broadcastWarning.className = 'youtube-broadcast-warning'; broadcastWarning.setAttribute('role', 'alert'); broadcastWarning.hidden = true;
  broadcastWarning.textContent = '⚠️ 이 영상은 개인 시청용이에요. 라이브 방송에서 화면이나 소리를 송출(같이보기·배경음 포함)하면 저작권 침해가 될 수 있으니 방송 중에는 틀지 마세요.';
  card.append(heading, broadcastWarning, frame, footer); dialog.append(card);
  volumeSlider.addEventListener('input', () => {
    const volume = setYouTubePlayerVolume(volumeSlider.value);
    if (volume > 0) youtubeLastAudibleVolume = volume;
    if (youtubePlayer) {
      youtubePlayer.setVolume(volume);
      if (volume === 0) youtubePlayer.mute();
      else youtubePlayer.unMute();
    }
    youtubeMuted = volume === 0;
    updateYouTubeVolumeControls();
  });
  muteButton.addEventListener('click', () => {
    if (!youtubePlayer) return;
    if (youtubeMuted) {
      youtubeMuted = false;
      const volume = youtubeVolumeLevel > 0 ? youtubeVolumeLevel : youtubeLastAudibleVolume;
      youtubeVolumeLevel = setYouTubePlayerVolume(volume);
      volumeSlider.value = String(volume);
      youtubePlayer.setVolume(volume);
      youtubePlayer.unMute();
    } else {
      const volume = Number(youtubePlayer.getVolume());
      if (volume > 0) {
        youtubeLastAudibleVolume = volume;
        youtubeVolumeLevel = volume;
      }
      youtubePlayer.mute();
      youtubeMuted = true;
    }
    updateYouTubeVolumeControls();
  });
  dialog.addEventListener('close', () => {
    youtubePlayerGeneration += 1;
    if (youtubePlayer) {
      try { youtubePlayer.destroy(); } catch (_) { /* the iframe may already have been removed */ }
      youtubePlayer = null;
    }
    frame.replaceChildren();
    volumeSlider.disabled = true;
    muteButton.disabled = true;
    $('youtubePlayerNote').textContent = '영상은 YouTube 공식 플레이어로 재생돼요. 외부 재생이 제한된 영상은 YouTube에서 열어 주세요.';
  });
  return dialog;
}

function loadYouTubeIframeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (youtubeIframeApiPromise) return youtubeIframeApiPromise;
  youtubeIframeApiPromise = new Promise((resolve, reject) => {
    let timeoutId = 0;
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (error) reject(error);
      else if (window.YT && window.YT.Player) resolve(window.YT);
      else reject(new Error('YouTube 플레이어 API를 불러오지 못했어요.'));
    };
    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        if (typeof previousCallback === 'function') previousCallback();
      } finally {
        finish();
      }
    };
    let script = [...document.scripts].find((candidate) => {
      try {
        const url = new URL(candidate.src, location.href);
        return url.hostname === 'www.youtube.com' && url.pathname === '/iframe_api';
      } catch (_) {
        return false;
      }
    });
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.addEventListener('error', () => finish(new Error('YouTube 플레이어 API를 불러오지 못했어요.')), { once: true });
      document.head.append(script);
    } else {
      script.addEventListener('error', () => finish(new Error('YouTube 플레이어 API를 불러오지 못했어요.')), { once: true });
    }
    timeoutId = window.setTimeout(() => finish(new Error('YouTube 플레이어 API 연결 시간이 초과됐어요.')), 20000);
  }).catch((error) => {
    youtubeIframeApiPromise = null;
    throw error;
  });
  return youtubeIframeApiPromise;
}

//  YouTube iframe API의 isMuted()는 mute()/unMute() 직후에도 이전 값을 돌려줘서(비동기 반영) 화면이 반대로 보였다.
//  그래서 음소거 상태를 직접 들고 있고, 플레이어 준비 시점에만 실제 값으로 맞춘다.
let youtubeMuted = false;
function updateYouTubeVolumeControls() {
  const slider = $('youtubePlayerVolume');
  const output = $('youtubePlayerVolumeOutput');
  const muteButton = $('youtubePlayerMuteButton');
  if (!slider || !output || !muteButton || !youtubePlayer) return;
  const muted = youtubeMuted;
  const volume = Math.round(Number(youtubePlayer.getVolume()) || youtubeVolumeLevel);
  if (volume > 0) youtubeLastAudibleVolume = volume;
  slider.value = String(youtubeVolumeLevel);
  output.textContent = `${youtubeVolumeLevel}%`;
  // 아이콘 버튼이라 볼륨 줄 너비를 차지하지 않는다. 상태는 아이콘·라벨·aria-pressed로 알린다.
  muteButton.textContent = muted ? '🔇' : '🔊';
  muteButton.setAttribute('aria-label', muted ? '소리 켜기' : '음소거'); muteButton.title = muted ? '소리 켜기' : '음소거';
  muteButton.setAttribute('aria-pressed', muted ? 'true' : 'false');
}

// 라이브 방송 송출 허락이 없는 공식 채널(퍼가기 재생만 허용). 팬페이지 안에서 보는 건 괜찮지만 방송 화면 송출은 안 된다.
const NO_BROADCAST_YOUTUBE_CHANNELS = new Set(['UCBTSkFNWmoOkBeZwANcbiIA']); // AniBox(대원방송) - 먼작귀 등

// 송출 금지 영상은 재생 전에 화면 가운데 안내 창으로 한 번 더 알린다. 확인을 눌러야 재생된다.
function confirmNoBroadcastVideo(video) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'account-dialog no-broadcast-dialog';
    dialog.setAttribute('aria-labelledby', 'noBroadcastTitle');
    dialog.setAttribute('aria-describedby', 'noBroadcastBody');
    const card = document.createElement('div'); card.className = 'account-dialog-card no-broadcast-dialog-card';
    const icon = document.createElement('div'); icon.className = 'no-broadcast-icon'; icon.setAttribute('aria-hidden', 'true'); icon.textContent = '📵';
    const title = document.createElement('h2'); title.id = 'noBroadcastTitle'; title.textContent = '라이브 방송 송출 금지 영상이에요';
    const body = document.createElement('p'); body.id = 'noBroadcastBody';
    body.textContent = '이 영상은 개인 시청용이에요. 라이브 방송에서 화면이나 소리를 송출(같이보기·배경음 포함)하면 저작권 침해가 될 수 있으니 방송 중에는 틀지 마세요.';
    const tip = document.createElement('p'); tip.className = 'no-broadcast-tip';
    tip.textContent = '방송 중이라면 송출에 잡히지 않는 개인 헤드폰으로만 들어 주세요.';
    const actions = document.createElement('div'); actions.className = 'no-broadcast-actions';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '취소';
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'button button-primary'; ok.textContent = '확인했어요, 재생';
    actions.append(cancel, ok);
    card.append(icon, title, body, tip, actions); dialog.append(card);
    let result = false;
    const finish = (value) => { result = value; dialog.close(); };
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    dialog.addEventListener('click', (event) => { if (event.target === dialog) finish(false); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(result); }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    ok.focus();
  });
}

function openYouTubePlayer(video) {
  if (!video || !/^[A-Za-z0-9_-]{11}$/.test(String(video.id || ''))) return;
  if (video.noBroadcast === true && !video.broadcastConfirmed) {
    void confirmNoBroadcastVideo(video).then((confirmed) => { if (confirmed) openYouTubePlayer({ ...video, broadcastConfirmed: true }); });
    return;
  }
  const id = encodeURIComponent(video.id);
  $('youtubePlayerTitle').textContent = video.title || 'YouTube 영상';
  $('youtubePlayerExternalLink').href = `https://www.youtube.com/watch?v=${id}`;
  $('youtubePlayerBroadcastWarning').hidden = video.noBroadcast !== true;
  const dialog = $('youtubePlayerDialog');
  const frame = $('youtubePlayerFrame');
  const iframe = document.createElement('iframe');
  iframe.id = 'youtubePlayerFrameElement'; iframe.title = 'YouTube 영상 플레이어';
  const playerUrl = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
  playerUrl.searchParams.set('autoplay', '1');
  playerUrl.searchParams.set('rel', '0');
  playerUrl.searchParams.set('playsinline', '1');
  playerUrl.searchParams.set('enablejsapi', '1');
  playerUrl.searchParams.set('origin', location.origin);
  iframe.src = playerUrl.toString();
  iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.replaceChildren(iframe);
  const generation = ++youtubePlayerGeneration;
  $('youtubePlayerVolume').value = String(youtubeVolumeLevel);
  $('youtubePlayerVolumeOutput').textContent = `${youtubeVolumeLevel}%`;
  $('youtubePlayerVolume').disabled = true;
  $('youtubePlayerMuteButton').disabled = true;
  $('youtubePlayerNote').textContent = '볼륨 조절을 연결하고 있어요.';
  showFanPageModal(dialog);
  loadYouTubeIframeApi().then((YT) => {
    if (generation !== youtubePlayerGeneration || !dialog.open || !iframe.isConnected) return;
    youtubePlayer = new YT.Player(iframe, {
      events: {
        onReady: (event) => {
          if (generation !== youtubePlayerGeneration || !dialog.open) {
            try { event.target.destroy(); } catch (_) { /* stale player */ }
            return;
          }
          youtubePlayer = event.target;
          youtubePlayer.setVolume(youtubeVolumeLevel);
          if (youtubeVolumeLevel === 0) youtubePlayer.mute();
          youtubeMuted = youtubeVolumeLevel === 0 || youtubePlayer.isMuted();
          $('youtubePlayerVolume').disabled = false;
          $('youtubePlayerMuteButton').disabled = false;
          $('youtubePlayerNote').textContent = '영상은 YouTube 공식 플레이어로 재생돼요. 아래 볼륨 조절은 쇼츠 화면에서도 사용할 수 있어요.';
          updateYouTubeVolumeControls();
        },
      },
    });
  }).catch(() => {
    if (generation !== youtubePlayerGeneration || !dialog.open) return;
    $('youtubePlayerNote').textContent = '볼륨 조절 연결이 안 되면 영상 안의 스피커 버튼이나 YouTube에서 열기로 조절해 주세요.';
  });
}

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
  $('retryButton').textContent = '다시 불러오기';
  $('startupTitle').textContent = '페이지를 준비하고 있어요';
  $('startupMessage').textContent = '로그인 상태와 인증된 스트리머 정보를 확인하고 있습니다.';
  try {
    let requestedId = routeId();
    //  인증 스트리머 계정은 서버 확인을 기다리지 않고 바로 본인 팬페이지로 연결한다(서버가 뒤에서 다시 확인).
    const ownHint = readOwnStreamerHint();
    if (ownHint && ownHint !== requestedId) {
      history.replaceState(null, '', `#/p/${encodeURIComponent(ownHint)}`);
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
      history.replaceState(null, '', `#/p/${encodeURIComponent(result.redirectTo)}`);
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
            history.replaceState(null, '', `#/p/${encodeURIComponent(authenticated.redirectTo)}`);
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
