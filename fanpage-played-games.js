//  fanpage-played-games.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpagePlayedGames()으로 필요한 함수·값을 넘겨준다.

let LEAGUE_OPGG_REGIONS, fanPageContentStateFor, createStreamerEditVerificationPrompt, callPlayedGames, rememberFanPageContent, showToast, $, fanFileOrCall;
const app = {};
export function bindFanpagePlayedGames(deps) {
  ({ LEAGUE_OPGG_REGIONS, fanPageContentStateFor, createStreamerEditVerificationPrompt, callPlayedGames, rememberFanPageContent, showToast, $, fanFileOrCall } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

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

export function renderPlayedGamesSection(page) {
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
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    app.currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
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
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    app.currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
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
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    app.currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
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
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    app.currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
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
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    app.currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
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
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    app.currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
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
    if (!app.currentPage || app.currentPage.streamer.id !== page.streamer.id) return;
    app.currentPage.playedGames = rememberFanPageContent(page.streamer.id, 'playedGames', result.playedGames, true);
    refreshPlayedGamesSection(page.streamer.id);
    showToast('다시보기 링크를 삭제했어요.');
  } catch (error) {
    showToast(error.message || '다시보기를 삭제하지 못했어요.');
    button.disabled = false;
  }
}

function refreshPlayedGamesSection(streamerId) {
  if (!app.currentPage || app.currentPage.streamer.id !== streamerId) return;
  const section = $('playedGamesSection');
  if (section) section.replaceWith(renderPlayedGamesSection(app.currentPage));
}

export async function loadPlayedGames(page) {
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
    if (app.currentPage && app.currentPage.streamer.id === streamerId) {
      app.currentPage.playedGames = state.playedGames;
      refreshPlayedGamesSection(streamerId);
    }
  }
}

