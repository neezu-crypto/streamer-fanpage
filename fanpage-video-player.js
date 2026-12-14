//  fanpage-video-player.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageVideoPlayer()으로 필요한 함수·값을 넘겨준다.

let $, showFanPageModal, canSaveCommentProfile, callCommentProfileSave, showToast, callVodCommentAdd, callVodComments, callVodCommentDelete;
const app = {};
export function bindFanpageVideoPlayer(deps) {
  ({ $, showFanPageModal, canSaveCommentProfile, callCommentProfileSave, showToast, callVodCommentAdd, callVodComments, callVodCommentDelete } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

const YOUTUBE_PLAYER_VOLUME_STORAGE_KEY = 'streamerFanPage.youtubePlayerVolume';
const DEFAULT_YOUTUBE_PLAYER_VOLUME = 50;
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
export let vodCommentState = null;
let vodCommentRequestId = 0;
export function renderVodPlayerDialog() {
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

export function openVodPlayer(vod) {
  if (!/^\d{1,20}$/.test(String(vod && vod.id || ''))) return;
  const id = encodeURIComponent(vod.id);
  $('vodPlayerTitle').textContent = vod.title || '방송 다시보기';
  $('vodPlayerExternalLink').href = `https://vod.sooplive.com/player/${id}`;
  $('vodPlayerFrame').src = `https://vod.sooplive.com/player/${id}/embed?autoPlay=false&mutePlay=false&showChat=true`;
  showFanPageModal($('vodPlayerDialog'));
  vodCommentState = {
    streamerId: app.currentPage.streamer.id,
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

export function formatCommentDate(value, soopFormat = false) {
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

export function renderVodCommentsContents() {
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

export function renderYouTubePlayerDialog() {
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
export const NO_BROADCAST_YOUTUBE_CHANNELS = new Set(['UCBTSkFNWmoOkBeZwANcbiIA']); // AniBox(대원방송) - 먼작귀 등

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

export function openYouTubePlayer(video) {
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
