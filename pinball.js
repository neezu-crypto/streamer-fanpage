// 닉네임 핀볼(2026-12-14, 관리자 전용 시험 탭). docs/채팅참여_손들기_설계.md §4-2
// 흐름: 닉네임 수집 → 출발 칸에 공이 모임 → [시작] 단체 출발 → 장애물 → 섞는 통 → 골인 순서대로 순위.
// 공 개수로 맵 자동 선택, 1배속 기준 첫 골 ≈ 20초·마지막 골 ≈ 60초(pinball-engine.js).
// 인원·시간 제한 없음, 배속 1×/2×/4×. 닉네임은 이 화면 메모리에서만 쓰고 저장하지 않는다.
// '!손' 채팅 모집(2026-12-15, 숲 답변 §9 반영): 모집 중 방송 화면에 '!손 입력 시 게임 등록 + 닉네임 방송 표시'를 먼저 안내.
// 중복 방지용 아이디는 이 화면 메모리(Set)에서만 쓰고 저장·전송하지 않는다. 숲 SDK 연결은 숲 확인 후(지금은 관리자 시험용 가상 채팅).
import { W, STEP, createRace } from './pinball-engine.js?v=20261215-bounce2';

const COLORS = ['#ff6b8b', '#ffb84d', '#ffe066', '#6fd08c', '#4dc3ff', '#8c7bff', '#ff8fd8', '#5ee0c8', '#ff9966', '#b0e057'];
const PHYSICS_BUDGET_MS = 9; // 60fps 방어: 한 프레임 물리 계산 상한

function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function parseNames(text) { return String(text || '').split(/[\n,]+/).map((s) => s.trim().slice(0, 12)).filter(Boolean); }

//  2026-12-18: 자유 텍스트 모드('!' + 글 50자), 게임당 1인 1회, 스트리머 거르기 목록, 별풍선 후원 후 공 추가(후원 뒤 2분 안 채팅 1개).
//  실제 숲 채팅·후원 연결은 숲 변경 확인(문의 2249) 승인 전까지 잠금 — 지금은 가상 채팅·가상 후원으로만 시험한다.
const SOOP_LIVE_ALLOWED = false;
const TEXT_MAX = 50;
const DONOR_WAIT_MS = 120000;
const BASE_BAD = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '존나', '개새', '새끼', '미친놈', '미친년', '닥쳐', '꺼져', '느금', '니애미', '애미', '애비', '섹스', '야동', '자살', 'fuck', 'shit', 'bitch'];
const URL_RE = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|kr|io|me|gg|tv|ly|co)\b)/i;
const PHONE_RE = /(\d[\s-]?){8,}/;
function loadFilter(key) { try { return { base: true, url: true, phone: true, words: [], ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return { base: true, url: true, phone: true, words: [] }; } }
function squash(t) { return String(t).toLowerCase().replace(/[\s._\-~!?*^]+/g, ''); }

export function renderPinballSection(opts = {}) {
  const section = el('section', 'content-card pinball-card');
  section.id = 'pinballSection';
  const head = el('div', 'pinball-head');
  head.append(el('h3', '', '🎯 핀볼'), el('p', 'pinball-sub', '관리자 시험용 · 공 개수에 맞는 맵이 자동으로 골라지고, 1배속 기준 첫 골 약 20초·마지막 골 약 1분에 끝나요. 닉네임은 저장하지 않아요.'));

  const input = el('textarea', 'pinball-input'); input.rows = 3; input.placeholder = '닉네임을 줄바꿈이나 쉼표로 넣어 주세요 (예: 유하띠, 온이유, 응원요정)';
  const addBtn = el('button', 'button button-primary', '공 추가'); addBtn.type = 'button';
  const sampleBtn = el('button', 'button', '예시 30명'); sampleBtn.type = 'button';
  const startBtn = el('button', 'button button-primary pinball-start', '▶ 시작'); startBtn.type = 'button';
  const resetBtn = el('button', 'button', '초기화'); resetBtn.type = 'button';
  const fullBtn = el('button', 'button', '⛶ 크게 보기'); fullBtn.type = 'button';
  const speedWrap = el('div', 'pinball-speed'); speedWrap.setAttribute('role', 'group'); speedWrap.setAttribute('aria-label', '배속');
  const speedBtns = [1, 2, 4].map((s) => { const b = el('button', 'button pinball-speed-btn', `${s}×`); b.type = 'button'; b.dataset.speed = String(s); speedWrap.append(b); return b; });
  const count = el('span', 'pinball-count', '0명');
  const controls = el('div', 'pinball-controls');
  const row1 = el('div', 'pinball-row'); row1.append(addBtn, sampleBtn, count);
  const row2 = el('div', 'pinball-row'); row2.append(startBtn, speedWrap, resetBtn, fullBtn);
  controls.append(input, row1, row2);
  // 채팅 '!손' 모집
  const recruit = el('div', 'pinball-recruit');
  const recruitBtn = el('button', 'button button-primary', "💬 '!손' 모집 시작"); recruitBtn.type = 'button';
  const recruitState = el('span', 'pinball-recruit-state', '모집 꺼짐');
  const fakeBtn = el('button', 'button', "시험: 가상 채팅 '!손' 5명"); fakeBtn.type = 'button';
  const recruitRow = el('div', 'pinball-row'); recruitRow.append(recruitBtn, recruitState, fakeBtn);
  //  모드: 닉네임('!손') / 자유 텍스트('!' + 글)
  const modeWrap = el('div', 'pinball-row pinball-mode'); modeWrap.setAttribute('role', 'radiogroup'); modeWrap.setAttribute('aria-label', '모집 방식');
  const modeBtns = [['name', '🙋', '닉네임', "시청자가 채팅에 !손 → 닉네임이 공이 돼요"], ['text', '📝', '자유 텍스트', '!게임 이름·메뉴·추천 글(50자) → 그 글이 공이 돼요']].map(([k, ic, t, d]) => { const b = el('button', 'pinball-mode-card'); b.type = 'button'; b.dataset.mode = k; b.append(el('span', 'pinball-mode-ic', ic), el('strong', '', t), el('small', '', d)); modeWrap.append(b); return b; });
  //  별풍선 후원한 시청자만
  const donorRow = el('label', 'pinball-row pinball-donor');
  const donorChk = el('input'); donorChk.type = 'checkbox';
  const donorN = el('input', 'pinball-donor-n'); donorN.type = 'number'; donorN.min = '1'; donorN.max = '100000'; donorN.value = '10'; donorN.inputMode = 'numeric';
  donorRow.append(donorChk, el('span', '', '별풍선 딱'), donorN, el('span', '', '개 후원한 시청자만 (후원 뒤 2분 안 채팅 1개가 공이 돼요)'));
  const fakeDonBtn = el('button', 'button', '시험: 가상 후원 + 채팅'); fakeDonBtn.type = 'button';
    //  거르기(스트리머 지정, 이 브라우저에만 저장)
  const filterKey = `pinball.filter.${opts.streamerId || 'default'}`;
  let filter = loadFilter(filterKey);
  const filterBox = el('details', 'pinball-filter');
  const fSum = el('summary', '', '🚫 거르기 설정');
  const fRow = el('div', 'pinball-row');
  const mk = (k, label) => { const l = el('label', 'pinball-check'); const c = el('input'); c.type = 'checkbox'; c.checked = !!filter[k]; c.addEventListener('change', () => { filter[k] = c.checked; saveFilter(); }); l.append(c, el('span', '', label)); fRow.append(l); return c; };
  mk('base', '기본 욕설 목록'); mk('url', '링크 막기'); mk('phone', '전화번호·긴 숫자 막기');
  const fWords = el('textarea', 'pinball-input pinball-filter-words'); fWords.rows = 2; fWords.placeholder = '막을 단어를 쉼표나 줄바꿈으로 (예: 스포, 광고)'; fWords.value = filter.words.join(', ');
  fWords.addEventListener('change', () => { filter.words = parseNames(fWords.value.replace(/\n/g, ',')).map((w) => w.slice(0, 20)).slice(0, 200); fWords.value = filter.words.join(', '); saveFilter(); });
  const fNote = el('small', 'pinball-notice', '이 브라우저에만 저장돼요. 걸린 채팅은 공으로 넣지 않고 바로 버려요.');
  filterBox.append(fSum, fRow, fWords, fNote);
  function saveFilter() { try { localStorage.setItem(filterKey, JSON.stringify(filter)); } catch { /* 저장 불가 */ } }
  function blocked(t) {
    const q = squash(t);
    if (filter.base && BASE_BAD.some((w) => q.includes(squash(w)))) return true;
    if (filter.words.some((w) => w && q.includes(squash(w)))) return true;
    if (filter.url && URL_RE.test(t)) return true;
    if (filter.phone && PHONE_RE.test(t)) return true;
    return false;
  }
  //  숲 연동 상태(후원·업보 탭과 같은 연결)
  const soopRow = el('div', 'pinball-row pinball-soop');
  const soopPill = el('span', 'pinball-soop-pill', '숲 연동 확인 중');
  const soopGo = el('button', 'button', '후원·업보 탭에서 연결 관리'); soopGo.type = 'button';
  const soopLive = el('label', 'pinball-check'); const soopLiveChk = el('input'); soopLiveChk.type = 'checkbox'; soopLiveChk.disabled = !SOOP_LIVE_ALLOWED;
  soopLive.append(soopLiveChk, el('span', '', SOOP_LIVE_ALLOWED ? '실제 채팅·후원 받기' : '실제 채팅·후원 받기 (숲 확인 후 열려요)'));
  soopRow.append(soopPill, soopGo, soopLive);
  soopGo.addEventListener('click', () => opts.openUpbo?.());
  function refreshSoop() {
    const d = opts.soopStatus?.();
    soopPill.className = 'pinball-soop-pill';
    if (!d) { soopPill.textContent = '숲 연동: 후원·업보 탭에서 확인'; return; }
    if (d.connected) { soopPill.textContent = `● 숲 연결됨 · ${Math.max(0, Math.round((d.expiresAt - Date.now()) / 3600000))}시간 남음`; soopPill.classList.add('is-on'); }
    else { soopPill.textContent = d.sdkEnabled ? '숲 연결 안 됨' : '숲 연동 준비 중'; soopPill.classList.add('is-off'); }
  }
  refreshSoop();
  const notice = el('p', 'pinball-notice', "모집을 켜면 방송 화면에 \"채팅에 !손을 입력하면 게임에 등록되고, 닉네임이 방송 화면에 표시돼요\" 안내가 먼저 나와요. 같은 시청자는 한 번만 등록돼요. 닉네임과 중복 확인용 아이디는 이 화면에서만 쓰고 서버에 저장하지 않으며, 화면을 닫거나 초기화하면 사라져요.");
  //  ── 단계별 설정(2026-12-18): ① 참가 방식 → ② 조건 → ③ 참가자 모으기 → ④ 시작. 한 번에 한 단계만 보인다.
  const STEPS = ['참가 방식', '조건', '참가자 모으기', '시작'];
  let stepIdx = 0;
  const stepper = el('ol', 'pinball-stepper');
  const stepDots = STEPS.map((t, i) => { const li = el('li'); const b = el('button', '', `${i + 1} ${t}`); b.type = 'button'; b.addEventListener('click', () => goStep(i)); li.append(b); stepper.append(li); return b; });
  const pane = (title) => { const d = el('div', 'pinball-pane'); d.append(el('h4', 'pinball-pane-title', title)); return d; };
  const nav = (back, nextLabel) => { const row = el('div', 'pinball-nav'); const b = el('button', 'button', '← 이전'); b.type = 'button'; b.addEventListener('click', () => goStep(stepIdx - 1)); if (back) row.append(b); let n = null; if (nextLabel) { n = el('button', 'button button-primary', nextLabel); n.type = 'button'; n.addEventListener('click', () => goStep(stepIdx + 1)); row.append(n); } return { row, next: n }; };
  const p1 = pane('어떤 걸 공으로 만들까요?'); p1.append(modeWrap);
  const p2 = pane('참가 조건'); const nav2 = nav(true, '다음 →');
  filterBox.open = true; p2.append(donorRow, filterBox, nav2.row);
  const p3 = pane('참가자 모으기'); const nav3 = nav(true, '다음 →');
  const chips = el('div', 'pinball-chips');
  const manual = el('div', 'pinball-manual'); manual.append(input, addBtn);
  input.rows = 1; addBtn.textContent = '추가';
  recruitRow.textContent = ''; recruitRow.append(recruitBtn, recruitState);
  p3.append(soopRow, recruitRow, el('small', 'pinball-label', '직접 넣기'), manual, count, chips, nav3.row);
  const p4 = pane('준비 끝!'); const summary = el('p', 'pinball-summary');
  const restartAll = el('button', 'button', '처음부터'); restartAll.type = 'button';
  const p4row = el('div', 'pinball-nav'); const back4 = el('button', 'button', '← 이전'); back4.type = 'button'; back4.addEventListener('click', () => goStep(2));
  startBtn.classList.add('pinball-start-big'); p4row.append(back4, restartAll);
  p4.append(summary, startBtn, p4row);
  const panes = [p1, p2, p3, p4];
  const wizard = el('div', 'pinball-wizard'); wizard.append(stepper, ...panes);
  //  접는 칸: 개인정보 안내 / 관리자 시험 도구
  const info = el('details', 'pinball-more'); info.append(el('summary', '', 'ⓘ 개인정보 안내'), notice);
  const tools = el('details', 'pinball-more'); const toolRow = el('div', 'pinball-row'); toolRow.append(sampleBtn, fakeBtn, fakeDonBtn);
  tools.append(el('summary', '', '🧪 시험 도구 (관리자)'), toolRow);
  const extras = el('div', 'pinball-extras'); extras.append(info, tools);
  controls.textContent = ''; controls.append(wizard, extras);
  function goStep(i) {
    if (phase !== 'collect' && i < 3) return;
    if (recruiting && i < 2) return; //  모집 중엔 방식·조건 잠금
    if (i === 3 && !names.length) i = 2;
    stepIdx = Math.max(0, Math.min(3, i)); updateUi();
  }
  const stage = el('div', 'pinball-stage');
  const canvas = el('canvas', 'pinball-canvas');
  //  게임 중엔 설정 UI를 숨기고, 판 구석 ⚙ 버튼(또는 Esc)으로 잠깐 다시 연다(2026-12-18)
  const gearBtn = el('button', 'pinball-gear', '⚙'); gearBtn.type = 'button'; gearBtn.title = '설정 보이기/숨기기 (Esc)'; gearBtn.setAttribute('aria-label', '설정 보이기/숨기기');
  const bar = el('div', 'pinball-bar');
  const pauseBtn = el('button', 'button', '⏸'); pauseBtn.type = 'button'; pauseBtn.title = '일시정지 / 계속';
  bar.append(pauseBtn, speedWrap, fullBtn, resetBtn);
  resetBtn.textContent = '↺ 초기화'; fullBtn.textContent = '⛶';  fullBtn.title = '크게 보기';
  stage.append(canvas, gearBtn);
  section.append(head, controls, stage, bar);

  // ── 상태 ──
  let names = [];
  let race = createRace([]);
  let phase = 'collect'; // collect | race | done
  let speed = 1; let acc = 0; let camY = 0;
  let raf = 0; let last = 0; let visible = false;
  let paused = false; let uiPeek = false; let winT = 0;
  let recruiting = false; const chatIds = new Set(); let joinPops = [];
  let mode = 'name';
  const donors = new Map(); // 아이디 → 후원 시각(메모리에서만, 2분 지나면 버림)

  function rebuild() { race = createRace(names); race.balls.forEach((b, i) => { b.colorIndex = i % COLORS.length; }); }
  function addNames(list) {
    if (phase !== 'collect' || !list.length) return;
    names = names.concat(list); rebuild(); updateUi(); kick();
  }
  // 채팅 한 줄 처리: 모집 중 + 정확히 '!손'만. 다른 채팅은 읽고 바로 버린다(저장·기록 없음).
  function onChat(msg) {
    if (!recruiting || phase !== 'collect' || !msg) return false;
    const raw = String(msg.text || '').trim();
    const id = String(msg.id || ''); const nick = String(msg.nickname || '').trim().slice(0, 12);
    if (!id || chatIds.has(id)) return false; // 게임당 1인 1회
    let label;
    if (mode === 'name') { if (raw !== '!손' || !nick) return false; label = nick; }
    else {
      if (!raw.startsWith('!') || raw === '!손') return false;
      label = raw.slice(1).replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
      if (!label || blocked(label)) return false;
    }
    if (donorChk.checked) {
      const at = donors.get(id);
      if (!at || Date.now() - at > DONOR_WAIT_MS) return false;
      donors.delete(id);
    }
    chatIds.add(id); addNames([label]); joinPops.push({ name: label, t: 0 }); if (joinPops.length > 6) joinPops.shift();
    return true;
  }
  //  후원 이벤트: 설정 개수 이상이면 2분 동안 그 시청자의 채팅 1개를 받는다(금액·아이디는 메모리에서만)
  function onDonation(ev) {
    if (!donorChk.checked || !ev) return false;
    const id = String(ev.id || ''); const n = Number(ev.count) || 0;
    if (!id || n !== Math.max(1, Number(donorN.value) || 1) || chatIds.has(id)) return false; //  설정 개수와 딱 맞는 후원만
    const now = Date.now();
    for (const [k, t] of donors) if (now - t > DONOR_WAIT_MS) donors.delete(k);
    donors.set(id, now);
    //  2분이 되면 메모리에서 바로 지운다(참가로 이어졌거나 다시 후원했으면 그대로 둠)
    setTimeout(() => { if (donors.get(id) === now) donors.delete(id); }, DONOR_WAIT_MS);
    return true;
  }
  function setRecruiting(on) { recruiting = !!on && phase === 'collect'; updateUi(); kick(); }
  function updateUi() {
    recruitBtn.disabled = phase !== 'collect';
    recruitState.textContent = recruiting ? `모집 중 · ${chatIds.size}명 참여` : '모집 꺼짐';
    modeBtns.forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); b.disabled = recruiting || phase !== 'collect'; });
    fakeBtn.textContent = mode === 'name' ? "시험: 가상 채팅 '!손' 5명" : '시험: 가상 채팅 텍스트 5개';
    fakeDonBtn.disabled = !recruiting || !donorChk.checked;
    refreshSoop();
    recruitState.classList.toggle('is-on', recruiting);
    fakeBtn.disabled = !recruiting;
    count.textContent = `참가 ${names.length}명`;
    startBtn.textContent = phase === 'race' ? (paused ? '▶ 계속' : '⏸ 일시정지') : phase === 'done' ? '↻ 같은 참가자로 다시' : `▶ 게임 시작 (${names.length}명)`;
    pauseBtn.textContent = paused ? '▶' : '⏸'; pauseBtn.disabled = phase !== 'race';
    if (phase === 'done') stepIdx = 3;
    panes.forEach((pn, i) => { pn.hidden = i !== stepIdx; });
    stepDots.forEach((b, i) => { b.parentElement.className = i === stepIdx ? 'is-now' : i < stepIdx ? 'is-done' : ''; b.disabled = (phase !== 'collect' && i < 3) || (recruiting && i < 2) || (i === 3 && !names.length); });
    if (nav3.next) nav3.next.disabled = !names.length;
    p4.firstChild.textContent = phase === 'done' && race.finished.length ? `🎉 당첨: ${race.finished[race.finished.length - 1].name}` : '준비 끝!';
    summary.textContent = `${mode === 'name' ? '🙋 닉네임' : '📝 자유 텍스트'}${donorChk.checked ? ` · 별풍선 딱 ${Math.max(1, Number(donorN.value) || 1)}개` : ''} · ${names.length}명${names.length ? ` · 맵: ${race.map.name}` : ''}`;
    recruitBtn.textContent = recruiting ? '■ 모집 마감' : (mode === 'name' ? "💬 채팅 '!손' 모집 시작" : '💬 채팅 텍스트 모집 시작');
    input.placeholder = mode === 'name' ? '닉네임 (쉼표로 여러 명)' : '글 (쉼표로 여러 개)';
    chips.textContent = '';
    names.forEach((n, i) => { const c = el('span', 'pinball-chip'); c.append(el('span', '', n.length > 18 ? `${n.slice(0, 18)}…` : n)); if (phase === 'collect') { const x = el('button', '', '✕'); x.type = 'button'; x.title = '빼기'; x.addEventListener('click', () => { names.splice(i, 1); rebuild(); updateUi(); kick(); }); c.append(x); } chips.append(c); });
    startBtn.disabled = phase === 'collect' && names.length < 1;
    //  설정 UI: 모으는 중·끝난 뒤엔 보이고, 경주 중엔 숨김(⚙·Esc·일시정지로 잠깐 보기)
    const hideUi = phase === 'race' && !paused && !uiPeek;
    section.classList.toggle('is-racing', hideUi);
    gearBtn.hidden = true;
    addBtn.disabled = sampleBtn.disabled = input.disabled = phase !== 'collect';
    speedBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed)));
  }
  function start() {
    if (phase === 'race') { paused = !paused; uiPeek = false; updateUi(); kick(); return; }
    if (phase === 'done') { rebuild(); phase = 'collect'; camY = 0; }
    if (!names.length) return;
    recruiting = false; paused = false; uiPeek = false; phase = 'race'; acc = 0; race.start(); updateUi(); kick();
    section.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function reset() { stepIdx = 0; names = []; chatIds.clear(); donors.clear(); joinPops = []; recruiting = false; rebuild(); phase = 'collect'; paused = false; uiPeek = false; camY = 0; updateUi(); kick(); }

  // ── 그리기 ──
  const ctx = canvas.getContext('2d');
  function draw(dtReal) {
    const course = race.course;
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(rect.width)), ch = Math.max(1, Math.round(rect.height));
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1d1830'; ctx.fillRect(0, 0, cw, ch);
    //  좁은 화면(모바일)은 순위표를 판 아래로 내린다
    const narrow = cw < 600;
    const panelW = narrow ? cw : Math.min(300, cw * 0.28);
    const panelH = narrow ? Math.min(170, ch * 0.3) : ch;
    const boardW = narrow ? cw : cw - panelW;
    //  '!손' 모집 안내는 판 바깥 위쪽 띠에 그린다(판을 가리지 않게)
    const bandH = recruiting ? Math.min(110, ch * 0.16) : 0;
    const bh2 = ch - bandH - (narrow ? panelH : 0);
    const scale = Math.min(boardW / W, bh2 / 700);
    const viewH = bh2 / scale;
    const offX = (boardW - W * scale) / 2;
    const live = phase === 'collect' ? race.balls : race.live;
    // 선두 5명(정렬 없이 한 번 훑기)
    const leaders = [];
    for (const b of live) {
      if (leaders.length < 5) { leaders.push(b); leaders.sort((p, q) => q.y - p.y); }
      else if (b.y > leaders[4].y) { leaders[4] = b; leaders.sort((p, q) => q.y - p.y); }
    }
    // 카메라: 모으는 중엔 출발 칸, 경주 중엔 맨 앞 미완주 공(통 아래로는 내려가지 않음), 끝나면 골
    let target;
    if (phase === 'collect') target = course.startH - viewH * 0.85;
    else if (live.length) target = Math.min(leaders[0].y - viewH * 0.55, course.H - viewH);
    else target = course.H - viewH;
    target = Math.max(0, Math.min(course.H - viewH, target));
    const ease = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, dtReal * 4);
    camY += (target - camY) * ease;
    ctx.save(); ctx.beginPath(); ctx.rect(0, bandH, boardW, bh2); ctx.clip(); ctx.translate(offX, bandH); ctx.scale(scale, scale); ctx.translate(0, -camY);
    ctx.fillStyle = '#2a2342'; ctx.fillRect(0, 0, W, course.H);
    const t0 = camY - 40, t1 = camY + viewH + 40;
    // 섞는 통 표시
    ctx.fillStyle = 'rgba(94,224,200,.07)'; ctx.fillRect(0, course.bowlTop, W, course.gateY - course.bowlTop);
    // 골 줄
    ctx.fillStyle = '#ffe066'; ctx.fillRect(0, course.goalY, W, 4);
    ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('GOAL', W / 2, course.goalY + 34);
    ctx.lineCap = 'round';
    for (const s of course.segs) {
      if ((s.startGate || s.exitGate) && s.open) continue;
      if (Math.max(s.ay, s.by) < t0 || Math.min(s.ay, s.by) > t1) continue;
      ctx.strokeStyle = s.startGate ? '#ffb84d' : s.exitGate ? '#ff6b8b' : '#b9a8ff'; ctx.lineWidth = s.startGate || s.exitGate ? 6 : 5;
      ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
    }
    ctx.fillStyle = '#d9d0ff'; ctx.beginPath();
    for (const c of course.circles) { if (c.bumper || c.y < t0 || c.y > t1) continue; ctx.moveTo(c.x + c.r, c.y); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); }
    ctx.fill();
    for (const c of course.circles) {
      if (!c.bumper || c.y < t0 || c.y > t1) continue;
      if (c.flash) c.flash = Math.max(0, c.flash - dtReal);
      ctx.fillStyle = c.flash ? '#fff3a8' : '#ff6b8b'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#5ee0c8'; ctx.lineWidth = 8;
    for (const s of course.spinners) {
      if (s.cy < t0 - s.len || s.cy > t1 + s.len) continue;
      const hx = Math.cos(s.angle) * s.len / 2, hy = Math.sin(s.angle) * s.len / 2;
      ctx.beginPath(); ctx.moveTo(s.cx - hx, s.cy - hy); ctx.lineTo(s.cx + hx, s.cy + hy); ctx.stroke();
    }
    // 공: 화면 안만, 같은 색끼리 한 번에
    for (let ci = 0; ci < COLORS.length; ci += 1) {
      ctx.fillStyle = COLORS[ci]; ctx.beginPath();
      for (const b of live) { if (b.colorIndex !== ci || b.y < t0 || b.y > t1) continue; ctx.moveTo(b.x + b.r, b.y); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); }
      ctx.fill();
    }
    const showAll = names.length <= 12;
    const labeled = showAll ? live : phase === 'race' ? leaders : [];
    if (labeled.length) {
      ctx.textAlign = 'center'; ctx.lineWidth = 3 / scale; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.fillStyle = '#fff';
      const fs = Math.max(10, Math.min(15, live[0]?.r * 1.4 || 12)) / Math.max(scale, 0.5);
      labeled.forEach((b, i) => {
        if (b.y < t0 || b.y > t1) return;
        //  출발 칸에서 붙어 있는 공은 이름이 겹치지 않게 위아래로 엇갈려 적는다
        const ly = b.y - b.r - 3 - (phase === 'collect' ? (i % 3) * fs * 1.1 : 0);
        ctx.font = `bold ${fs}px sans-serif`;
        const nm = b.name.length > 12 ? `${b.name.slice(0, 12)}…` : b.name;
        ctx.strokeText(nm, b.x, ly); ctx.fillText(nm, b.x, ly);
      });
    }
    ctx.restore();
    // 순위표
    const panelX = narrow ? 0 : boardW, panelY = narrow ? ch - panelH : 0;
    const px = panelX + 10, pw = panelW - 20;
    ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.save(); ctx.translate(0, panelY);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffe066'; ctx.font = 'bold 18px sans-serif';
    const fin = race.finished;
    ctx.fillText(phase === 'collect' ? `참가 ${names.length}명` : phase === 'done' ? '🎉 마지막 공 당첨!' : `골인 ${fin.length} / ${names.length}`, px, 30);
    ctx.fillStyle = '#b9a8ff'; ctx.font = '12px sans-serif';
    ctx.fillText(names.length ? `맵: ${race.map.name}${phase === 'race' ? ` · ${Math.floor(race.time)}초` : ''}` : '', px, 48);
    const lineH = 24; const rows = Math.max(1, Math.floor((panelH - 66) / lineH));
    const count2 = phase === 'collect' ? names.length : fin.length;
    const startIdx = phase !== 'collect' ? Math.max(0, count2 - rows) : 0; //  끝난 뒤에도 마지막(당첨) 공이 보이게 아래쪽을 보여 준다
    ctx.font = '15px sans-serif';
    for (let i = startIdx; i < Math.min(count2, startIdx + rows); i += 1) {
      const yy = 72 + (i - startIdx) * lineH;
      const isWin = phase === 'done' && i === count2 - 1;
      ctx.fillStyle = isWin ? '#ffe066' : '#e8e2ff'; ctx.font = isWin ? 'bold 16px sans-serif' : '15px sans-serif';
      const label = phase === 'collect' ? names[i] : `${isWin ? '🎉 ' : `${i + 1}. `}${fin[i].name}`;
      ctx.fillText(label.length > 22 ? `${label.slice(0, 22)}…` : label, px, yy, pw);
    }
    ctx.restore();
    // 모집 안내(방송 화면에 그대로 보임): '!손' 입력 시 등록 + 닉네임 표시를 먼저 알린다
    if (recruiting) {
      const bw = boardW - 24, bx = 12, by = 8, bh = bandH - 16, k = bh / 92;
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 16); ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = '#c2477a'; ctx.font = `bold ${Math.round(30 * k)}px sans-serif`;
      const need = donorChk.checked ? `별풍선 딱 ${Math.max(1, Number(donorN.value) || 1)}개 후원 후 ` : '';
      ctx.fillText(mode === 'name' ? `💬 ${need}채팅에 !손 입력하고 참여!` : `💬 ${need}채팅에 !하고 싶은 말 입력!`, boardW / 2, by + 42 * k, bw - 24);
      ctx.fillStyle = '#5b4a66'; ctx.font = `${Math.round(15 * k)}px sans-serif`;
      ctx.fillText(mode === 'name' ? '입력하면 게임에 등록되고, 닉네임이 방송 화면에 표시돼요' : '입력하면 게임에 등록되고, 그 글이 방송 화면에 표시돼요 (한 게임에 한 번)', boardW / 2, by + 72 * k, bw - 24);
      joinPops.forEach((p, i) => {
        p.t += dtReal; const a = Math.max(0, 1 - p.t / 3); if (!a) return;
        ctx.globalAlpha = a; ctx.fillStyle = '#ffe066'; ctx.font = 'bold 18px sans-serif';
        ctx.fillText(`🙋 ${p.name.length > 20 ? `${p.name.slice(0, 20)}…` : p.name}${mode === 'name' ? '님' : ''} 참여!`, boardW / 2, by + bh + 30 + i * 24 - p.t * 8); ctx.globalAlpha = 1;
      });
      joinPops = joinPops.filter((p) => p.t < 3);
    }
    //  2026-12-18: 마지막으로 들어온 공이 당첨. 끝나면 판 위에 크게 띄우고 다음 게임 시작 전까지 남긴다
    if (phase === 'done' && fin.length) {
      winT += dtReal;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const a = still ? 1 : Math.min(1, winT / 0.5); const pop = still ? 1 : 1 + 0.25 * Math.max(0, 1 - winT / 0.5) * Math.sin(winT * 12);
      const win = fin[fin.length - 1].name;
      const top = bandH, h = narrow ? ch - panelH - bandH : ch - bandH;
      ctx.save(); ctx.beginPath(); ctx.rect(0, top, boardW, h); ctx.clip(); ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(20,14,36,.72)'; ctx.fillRect(0, top, boardW, h);
      const cx = boardW / 2, cy = top + h / 2;
      //  빛 줄기(천천히 회전)
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(still ? 0 : winT * 0.4);
      for (let k = 0; k < 12; k += 1) { ctx.rotate(Math.PI / 6); ctx.fillStyle = k % 2 ? 'rgba(255,224,102,.10)' : 'rgba(255,143,216,.08)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-40, -Math.max(boardW, h)); ctx.lineTo(40, -Math.max(boardW, h)); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      //  색종이
      if (!still) for (let k = 0; k < 40; k += 1) { const x = (k * 97.3 + winT * 30 * (1 + (k % 3))) % boardW; const y = top + ((k * 53.7 + winT * (60 + (k % 5) * 25)) % h); ctx.fillStyle = COLORS[k % COLORS.length]; ctx.fillRect(x, y, 6, 10); }
      ctx.translate(cx, cy); ctx.scale(pop, pop); ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe066'; ctx.font = `bold ${Math.round(Math.min(34, boardW / 12))}px sans-serif`;
      ctx.fillText('🎉 당첨 🎉', 0, -Math.min(70, h * 0.16));
      //  당첨 글: 판 폭에 맞춰 최대 3줄로 줄바꿈, 글자 크기 자동
      let fs = Math.min(64, boardW / 7); const maxW = boardW * 0.86; let lines;
      for (;;) { ctx.font = `900 ${Math.round(fs)}px sans-serif`; lines = []; let cur = ''; for (const chr of win) { if (ctx.measureText(cur + chr).width > maxW && cur) { lines.push(cur); cur = chr; } else cur += chr; } lines.push(cur); if (lines.length <= 3 || fs <= 18) break; fs -= 4; }
      const lh = fs * 1.2; const y0 = -((lines.length - 1) * lh) / 2 + fs * 0.35 + 10;
      ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, fs / 7); ctx.strokeStyle = '#c2477a'; ctx.fillStyle = '#fff';
      lines.forEach((ln, k) => { ctx.strokeText(ln, 0, y0 + k * lh); ctx.fillText(ln, 0, y0 + k * lh); });
      ctx.restore();
    } else winT = 0;
    if (speed > 1 && phase === 'race') { ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.fillText(`${speed}×`, 10, ch - 12); }
  }

  // ── 반복(경과 시간 기준, 화면 밖·탭 숨김이면 정지) ──
  function frame(now) {
    raf = 0;
    if (!visible || document.hidden || !section.isConnected) return;
    const dtReal = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (phase === 'race' && !paused) {
      acc += dtReal * speed; let n = 0;
      // 60fps 방어: 배속만큼만(+여유) 계산하고, 물리가 9ms를 넘으면 화면을 끊지 않고 경주를 잠깐 느리게 한다
      const cap = Math.ceil(speed * 4) + 2; const tStart = performance.now();
      while (acc >= STEP && n < cap && (n < 2 || performance.now() - tStart < PHYSICS_BUDGET_MS)) { race.step(STEP); acc -= STEP; n += 1; }
      if (acc >= STEP) acc = 0;
      if (race.done()) { phase = 'done'; paused = false; uiPeek = false; updateUi(); }
    }
    draw(dtReal);
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
  const io = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); if (visible) kick(); });
  io.observe(stage);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  window.addEventListener('resize', () => kick());

  addBtn.addEventListener('click', () => { const list = parseNames(input.value); if (!list.length) return; addNames(list); input.value = ''; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addBtn.click(); });
  sampleBtn.addEventListener('click', () => addNames(Array.from({ length: 30 }, (_, i) => `시청자${String(names.length + i + 1).padStart(2, '0')}`)));
  recruitBtn.addEventListener('click', () => setRecruiting(!recruiting));
  const FAKE = ['응원요정', '별빛팬', '구름사탕', '라임소다', '포근이', '새벽달', '말랑콩', '초코칩', '바닐라', '햇살한줌'];
  let fakeSeq = 0;
  const FAKE_TEXT = ['마인크래프트 같이 하기', '오늘 저녁은 떡볶이!', '공포게임 정주행 어때요', '노래 방송 해 주세요', '치킨 vs 피자 투표', '시발 이건 걸러져야 함', 'www.spam.com 링크도'];
  modeBtns.forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; goStep(1); kick(); }));
  pauseBtn.addEventListener('click', start);
  restartAll.addEventListener('click', () => { reset(); goStep(0); });
  donorChk.addEventListener('change', () => { if (!donorChk.checked) donors.clear(); updateUi(); kick(); });
  donorN.addEventListener('change', () => { donorN.value = String(Math.min(100000, Math.max(1, Math.round(Number(donorN.value) || 1)))); kick(); });
  //  가상 후원: 1명은 설정 개수만큼 후원 뒤 채팅(등록), 1명은 후원 없이 채팅(무시)
  fakeDonBtn.addEventListener('click', () => {
    const k = fakeSeq++; const id = `fake_d${k}`; const nick = `후원팬${k + 1}`;
    const text = mode === 'name' ? '!손' : `!${FAKE_TEXT[k % 5]}`;
    onDonation({ id, count: Math.max(1, Number(donorN.value) || 1) });
    setTimeout(() => onChat({ id, nickname: nick, text }), 800);
    setTimeout(() => onChat({ id: `fake_nd${k}`, nickname: `구경팬${k + 1}`, text }), 1200);
  });
  fakeBtn.addEventListener('click', () => { if (mode === 'text') { for (let i = 0; i < 5; i += 1) { const k = fakeSeq++; setTimeout(() => onChat({ id: `fake_${k}`, nickname: `시청자${k + 1}`, text: `!${FAKE_TEXT[k % FAKE_TEXT.length]}` }), i * 450); } return; }
    for (let i = 0; i < 5; i += 1) { const k = fakeSeq++; const nick = k < FAKE.length ? FAKE[k] : `시청자${k + 1}`; setTimeout(() => onChat({ id: `fake_${k}`, nickname: nick, text: '!손' }), i * 450); } });
  startBtn.addEventListener('click', start);
  gearBtn.addEventListener('click', () => { uiPeek = !uiPeek; updateUi(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && phase === 'race' && section.isConnected && visible && !document.fullscreenElement) { uiPeek = !uiPeek; updateUi(); } });
  resetBtn.addEventListener('click', reset);
  speedBtns.forEach((b) => b.addEventListener('click', () => { speed = Number(b.dataset.speed); updateUi(); }));
  fullBtn.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else stage.requestFullscreen?.(); });
  updateUi();
  section.__pinball = { onChat, onDonation, setMode: (m) => { mode = m; updateUi(); }, setRecruiting, addNames, start, reset, setSpeed: (s) => { speed = s; updateUi(); }, state: () => ({ phase, map: race.map.id, total: names.length, finished: race.finished.map((b) => b.name), raceTime: race.time }) };
  return section;
}
