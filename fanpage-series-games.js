// 게임 탭(2026-12-21): 시리즈 게임 목록을 정적 파일로 읽어 2열 카드로 보여 준다.
// 서버 호출 없음. 탭이 처음 화면에 보일 때 목록 파일 1개 + 공개 점검 상태 1회만 읽는다.
const LIST_URL = './series-games.json?v=20261221-games1';
const PAUSE_URL = 'https://soop-stock-market-default-rtdb.firebaseio.com/servicePause.json';

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function gameCard(game, paused, toast) {
  const card = document.createElement(paused ? 'div' : 'a');
  card.className = 'series-game-card' + (paused ? ' is-paused' : '');
  if (paused) {
    card.setAttribute('role', 'link');
    card.setAttribute('aria-disabled', 'true');
    card.tabIndex = 0;
    const blocked = (event) => { event.preventDefault(); toast?.('점검 중이라 지금은 열 수 없어요.'); };
    card.addEventListener('click', blocked);
    card.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') blocked(event); });
  } else {
    card.href = game.url;
    card.target = '_blank';
    card.rel = 'noopener';
  }
  const media = document.createElement('div');
  media.className = 'series-game-thumb';
  const img = document.createElement('img');
  img.src = game.thumb; img.alt = ''; img.width = 640; img.height = 360;
  img.loading = 'lazy'; img.decoding = 'async';
  media.append(img);
  if (paused) {
    const badge = document.createElement('span');
    badge.className = 'series-game-badge';
    badge.textContent = '🛠 점검 중';
    media.append(badge);
  }
  const body = document.createElement('div');
  body.className = 'series-game-body';
  const title = document.createElement('h3');
  title.textContent = game.title;
  const summary = document.createElement('p');
  summary.textContent = game.summary;
  const foot = document.createElement('div');
  foot.className = 'series-game-foot';
  const tags = document.createElement('span');
  tags.className = 'series-game-tags';
  for (const tag of (game.tags || []).slice(0, 2)) {
    const chip = document.createElement('span'); chip.textContent = tag; tags.append(chip);
  }
  const action = document.createElement('span');
  action.className = 'series-game-action';
  action.textContent = paused ? '점검 중' : '플레이 ↗';
  foot.append(tags, action);
  body.append(title, summary, foot);
  card.append(media, body);
  card.setAttribute('aria-label', `${game.title}${paused ? ' (점검 중)' : ' 새 창에서 열기'}`);
  return card;
}

export function renderSeriesGamesSection({ toast } = {}) {
  const section = document.createElement('section');
  section.id = 'seriesGamesSection';
  section.className = 'content-card series-games-section';
  const status = document.createElement('p');
  status.className = 'series-games-status';
  status.setAttribute('role', 'status');
  const grid = document.createElement('div');
  grid.className = 'series-games-grid';
  section.append(status, grid);
  let started = false;
  async function load() {
    if (started) return; started = true;
    status.textContent = '게임 목록을 불러오고 있어요.';
    try {
      const [list, pause] = await Promise.all([fetchJson(LIST_URL), fetchJson(PAUSE_URL).catch(() => null)]);
      const games = Array.isArray(list?.games) ? list.games : [];
      grid.replaceChildren(...games.map((game) => gameCard(game, !!(game.servicePauseId && pause?.[game.servicePauseId]?.active === true), toast)));
      status.textContent = games.length ? '' : '아직 소개할 게임이 없어요.';
      status.hidden = games.length > 0;
    } catch {
      started = false;
      status.textContent = '게임 목록을 불러오지 못했어요. 탭을 다시 열면 다시 시도해요.';
      watch();
    }
  }
  // 탭이 실제로 보일 때(숨김 해제) 처음 한 번만 불러온다. 실패하면 다음에 보일 때 다시 시도.
  function watch() {
    if (!('IntersectionObserver' in window)) { load(); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); load(); }
    });
    observer.observe(section);
  }
  watch();
  return section;
}
