// Q&A 탭(2026-12-14, docs/QnA_탭_설계.md)
// 스트리머가 질문을 만들고, 로그인한 팬이 질문마다 답 1개를 남긴다. 스트리머는 답변을 골라 공개하고,
// 고른 답변을 방송용 슬라이드(질문 표지 + 익명 답변 카드)로 전체화면 발표한다.
// 서버 호출: 팬은 공개 파일 qna.json을 먼저 읽고(없을 때만 list), 로그인한 팬은 탭을 열 때 mine 1번,
// 답 쓰기 때 answer 1번. 스트리머는 manage(목록·질문별 답변)와 편집 호출만. 발표는 받아 둔 공개 답변만 쓴다(추가 호출 없음).
// 슬라이드 안은 h·p·button 대신 div·span만 써서 디자인 1~5의 공통 글자·버튼 규칙이 닿지 않게 한다.

const QUESTION_MAX = 120;
const ANSWER_MAX = 300;
const ANSWER_MAX_LINES = 8;
const MAX_QUESTIONS = 20; // 주제마다
const MAX_TOPICS = 20;
const TOPIC_MAX = 40;
const THEME_KEY = 'fanpageQnaDeckTheme';
const THEMES = [
  { id: 'studio', label: '스튜디오', hint: '어두운 무대에 은은한 조명' },
  { id: 'blossom', label: '블라썸', hint: '밝은 분홍·라벤더 파스텔' },
  { id: 'paper', label: '페이퍼', hint: '크림색 종이와 손글씨 느낌' },
  { id: 'mono', label: '모노', hint: '흰 바탕 굵은 글씨, 깔끔한 방송용' },
];
const STAGE_W = 1600;
const STAGE_H = 900;

const states = new Map();
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
};
const btn = (className, text, onClick, title) => {
  const b = el('button', className, text); b.type = 'button';
  if (title) { b.title = title; b.setAttribute('aria-label', title); }
  if (onClick) b.addEventListener('click', onClick);
  return b;
};
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const count = (text) => Array.from(String(text || '')).length;
const errorText = (error, fallback) => (error && error.message ? String(error.message).replace(/^FirebaseError:\s*/, '') : fallback);

function statusChip(question, now = Date.now()) {
  if (question.status === 'closed') return { cls: 'is-closed', text: '마감' };
  if (question.closesAt) {
    const left = question.closesAt - now;
    if (left <= 0) return { cls: 'is-closed', text: '마감' };
    const days = Math.floor(left / 86400000);
    if (days >= 1) return { cls: 'is-open', text: `D-${days}` };
    const hours = Math.max(1, Math.ceil(left / 3600000));
    return { cls: 'is-soon', text: `${hours}시간 남음` };
  }
  return { cls: 'is-open', text: '답변 받는 중' };
}
function formatDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}
function localCheck(text) {
  if (!text.trim()) return '';
  if (count(text.trim()) > ANSWER_MAX) return `${ANSWER_MAX}자 이하로 적어 주세요.`;
  if (text.trim().split('\n').length > ANSWER_MAX_LINES) return `${ANSWER_MAX_LINES}줄 이하로 적어 주세요.`;
  if (/(https?:\/\/|www\.)/i.test(text) || /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text) || /01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/.test(text)) {
    return '방송 화면에 나갈 수 있어서 링크·연락처는 적을 수 없어요.';
  }
  return '';
}

// ---------- 발표(방송용 슬라이드) ----------
// 답변 카드 나누기: 긴 답은 한 장에 적게, 짧은 답은 최대 4개까지.
function chunkAnswers(answers) {
  const weight = (a) => { const n = count(a.text); return n > 180 ? 4 : n > 110 ? 2 : n > 50 ? 1.4 : 1; };
  const slides = []; let current = []; let load = 0;
  answers.forEach((a) => {
    const w = weight(a);
    if (current.length && (load + w > 4 || current.length >= 4)) { slides.push(current); current = []; load = 0; }
    current.push(a); load += w;
  });
  if (current.length) slides.push(current);
  //  짧은 답만 있으면 장마다 고르게 나눈다(5개 → 3+2, 4+1처럼 한 장만 비지 않게).
  if (slides.length > 1 && answers.every((a) => weight(a) <= 1.4)) {
    const per = Math.ceil(answers.length / slides.length);
    const even = [];
    for (let i = 0; i < answers.length; i += per) even.push(answers.slice(i, i + per));
    return even;
  }
  return slides;
}
export function buildDeck(nickname, questions, topicTitle = '') {
  const picked = questions.filter((q) => Array.isArray(q.answers) && q.answers.length);
  const slides = [];
  const totalAnswers = picked.reduce((n, q) => n + q.answers.length, 0);
  slides.push({ kind: 'cover', nickname, topicTitle, questionCount: picked.length, answerCount: totalAnswers });
  picked.forEach((q, qi) => {
    slides.push({ kind: 'question', q, number: qi + 1, total: picked.length });
    let serial = 0;
    const groups = chunkAnswers(q.answers);
    groups.forEach((group, gi) => {
      slides.push({ kind: 'answers', q, number: qi + 1, answers: group.map((a) => ({ text: a.text, serial: ++serial })), page: gi + 1, pages: groups.length });
    });
  });
  slides.push({ kind: 'closing', nickname, answerCount: totalAnswers });
  return slides;
}
function sizeClass(text, perSlide) {
  const n = count(text);
  if (perSlide === 1) return n > 200 ? 'qd-size-m' : n > 90 ? 'qd-size-l' : 'qd-size-xl';
  if (perSlide === 2) return n > 160 ? 'qd-size-s' : n > 70 ? 'qd-size-m' : 'qd-size-l';
  return n > 90 ? 'qd-size-xs' : n > 45 ? 'qd-size-s' : 'qd-size-m';
}
function renderSlide(slide, theme, index, total, nickname) {
  const root = el('div', `qd-slide qd-theme-${theme} qd-kind-${slide.kind}`);
  const deco = el('div', 'qd-deco'); deco.setAttribute('aria-hidden', 'true');
  deco.append(el('span', 'qd-orb qd-orb-a'), el('span', 'qd-orb qd-orb-b'), el('span', 'qd-grain'));
  root.append(deco);
  const body = el('div', 'qd-body');
  if (slide.kind === 'cover') {
    body.append(
      el('div', 'qd-kicker', 'FAN SURVEY'),
      el('div', 'qd-cover-title', '설문조사'),
      ...(slide.topicTitle ? [el('div', 'qd-cover-topic', slide.topicTitle)] : []),
      el('div', 'qd-cover-sub', `${slide.nickname}에게 팬들이 답했어요`),
    );
    const stats = el('div', 'qd-cover-stats');
    const stat = (num, label) => { const s = el('div', 'qd-stat'); s.append(el('span', 'qd-stat-num', String(num)), el('span', 'qd-stat-label', label)); return s; };
    stats.append(stat(slide.questionCount, '질문'), el('span', 'qd-stat-divider'), stat(slide.answerCount, '골라 본 답변'));
    body.append(stats);
  } else if (slide.kind === 'question') {
    const badge = el('div', 'qd-q-badge');
    badge.append(el('span', 'qd-q-mark', 'Q'), el('span', 'qd-q-num', String(slide.number).padStart(2, '0')));
    body.append(badge, el('div', `qd-q-text ${count(slide.q.text) > 60 ? 'is-long' : ''}`, slide.q.text));
    const meta = el('div', 'qd-q-meta');
    meta.append(el('span', '', `${slide.number} / ${slide.total}`), el('span', 'qd-dot'), el('span', '', `답변 ${slide.q.answerCount || slide.q.answers.length}개 중 ${slide.q.answers.length}개를 골랐어요`));
    body.append(meta);
  } else if (slide.kind === 'answers') {
    const head = el('div', 'qd-a-head');
    const mini = el('span', 'qd-a-q'); mini.append(el('span', 'qd-a-qmark', `Q${slide.number}`), el('span', 'qd-a-qtext', slide.q.text));
    head.append(mini);
    if (slide.pages > 1) head.append(el('span', 'qd-a-page', `${slide.page} / ${slide.pages}`));
    const grid = el('div', `qd-a-grid qd-n${slide.answers.length}`);
    slide.answers.forEach((a, i) => {
      const card = el('div', `qd-card ${sizeClass(a.text, slide.answers.length)}`);
      card.style.setProperty('--i', String(i));
      card.append(el('span', 'qd-quote', '“'), el('div', 'qd-card-text', a.text), el('div', 'qd-card-foot', `익명의 팬 · #${a.serial}`));
      grid.append(card);
    });
    body.append(head, grid);
  } else {
    body.append(el('div', 'qd-kicker', 'THANK YOU'), el('div', 'qd-close-title', '함께 답해 줘서 고마워요!'), el('div', 'qd-cover-sub', `팬페이지 설문조사 탭에서 다음 질문에도 답해 주세요 · ${slide.nickname}`));
  }
  root.append(body);
  const foot = el('div', 'qd-foot');
  foot.append(el('span', 'qd-brand', `${nickname} · 설문조사`), el('span', 'qd-count', `${index + 1} / ${total}`));
  const progress = el('div', 'qd-progress'); const bar = el('span'); bar.style.width = `${((index + 1) / total) * 100}%`; progress.append(bar);
  root.append(foot, progress);
  return root;
}
function savedTheme() {
  try { const v = localStorage.getItem(THEME_KEY); return THEMES.some((t) => t.id === v) ? v : 'studio'; } catch { return 'studio'; }
}
function saveTheme(id) { try { localStorage.setItem(THEME_KEY, id); } catch { /* 저장 못 해도 이번 발표는 그대로 */ } }

// ---------- 마우스 반짝이 꼬리(캔버스 파티클) ----------
// 마우스 속도를 물려받아 흩어지는 별·빛가루·리본 꼬리. 가산 혼합으로 빛나고, 중력·공기 저항·깜빡임이 있다.
// 경과 시간 기준, DPR 2 상한, 파티클이 없거나 탭이 숨으면 멈춘다. 동작 줄이기·터치에서는 만들지 않는다.
function createSparkleTrail(host) {
  const canvas = el('canvas', 'qd-fx'); canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d');
  const COLORS = [[255, 111, 181], [255, 216, 74], [143, 211, 255], [181, 140, 255], [255, 255, 255], [255, 160, 120]];
  const MAX = 140;
  const parts = [];
  let w = 0; let h = 0; let dpr = 1; let raf = 0; let last = 0;
  let px = null; let py = null; let pt = 0; let carry = 0;
  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = host.clientWidth; h = host.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(host);
  // 별 모양 한 장을 미리 그려 두고 색만 입혀 찍는다(매 프레임 경로 계산을 줄인다).
  const starSprite = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.18, 'rgba(255,255,255,.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath();
    for (let i = 0; i < 8; i += 1) { const r = i % 2 ? 7 : 32; const a = (i / 8) * Math.PI * 2 - Math.PI / 2; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
    g.closePath(); g.fill();
    return c;
  })();
  const tinted = new Map();
  const tint = (rgb) => {
    const key = rgb.join(); if (tinted.has(key)) return tinted.get(key);
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.drawImage(starSprite, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = `rgb(${key})`; g.fillRect(0, 0, 64, 64);
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55; g.drawImage(starSprite, 16, 16, 32, 32);
    tinted.set(key, c); return c;
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const spawn = (x, y, vx, vy, speed) => {
    if (parts.length >= MAX) parts.shift();
    const roll = Math.random();
    const kind = roll < 0.4 ? 'star' : roll < 0.95 ? 'dust' : 'ribbon';
    const ang = Math.random() * Math.PI * 2; const kick = rand(8, 30) + Math.min(speed, 1500) * 0.01;
    parts.push({
      kind, x, y, px: x, py: y,
      vx: vx * rand(0.03, 0.08) + Math.cos(ang) * kick, vy: vy * rand(0.03, 0.08) + Math.sin(ang) * kick - rand(4, 16),
      life: 0, ttl: kind === 'dust' ? rand(0.9, 1.4) : rand(1.2, 1.9),
      size: kind === 'star' ? rand(10, 20) : kind === 'dust' ? rand(1.2, 2.6) : rand(1.5, 2.5),
      rot: Math.random() * Math.PI, spin: rand(-1.2, 1.2), tw: rand(3, 6), ph: Math.random() * 6.28,
      rgb: COLORS[Math.floor(Math.random() * COLORS.length)],
    });
  };
  const burst = (x, y) => { for (let i = 0; i < 10; i += 1) spawn(x, y, 0, 0, 400); kick(); };
  const frame = (t) => {
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60; last = t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    //  밝은 디자인에선 더하기 혼합이 흰 바탕에 묻히므로 일반 혼합 + 진한 그림자 테두리로 그린다.
    const slide = host.querySelector('.qd-slide');
    const light = !!(slide && !slide.classList.contains('qd-theme-studio'));
    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const p = parts[i];
      p.life += dt;
      if (p.life >= p.ttl) { parts.splice(i, 1); continue; }
      const drag = Math.exp(-dt * (p.kind === 'dust' ? 2.2 : 3));
      p.px = p.x; p.py = p.y;
      p.vx *= drag; p.vy = p.vy * drag + (p.kind === 'star' ? 25 : 40) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
      const k = p.life / p.ttl;
      const fade = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
      const twinkle = 0.8 + 0.2 * Math.sin(p.ph + p.life * p.tw);
      const a = Math.max(0, fade * twinkle);
      const [r, g, b] = p.rgb;
      if (p.kind === 'star') {
        const s = p.size * (1 - k * 0.6);
        ctx.globalAlpha = a; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        if (light) { ctx.shadowColor = 'rgba(60,20,80,.45)'; ctx.shadowBlur = 6; }
        ctx.drawImage(tint(light ? p.rgb.map((v) => Math.round(v * 0.8)) : p.rgb), -s, -s, s * 2, s * 2); ctx.restore();
      } else if (p.kind === 'dust') {
        ctx.globalAlpha = a; ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.shadowColor = light ? 'rgba(60,20,80,.5)' : `rgb(${r},${g},${b})`; ctx.shadowBlur = light ? 4 : 10;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
      } else {
        ctx.globalAlpha = a * 0.9; ctx.strokeStyle = `rgb(${r},${g},${b})`; ctx.lineWidth = p.size * (1 - k); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.px - p.vx * 0.04, p.py - p.vy * 0.04); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (parts.length && !document.hidden) raf = requestAnimationFrame(frame); else { raf = 0; last = 0; if (!parts.length) ctx.clearRect(0, 0, w, h); }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const off = (e) => reducedMotion() || e.pointerType === 'touch';
  const onMove = (e) => {
    if (off(e)) return;
    const now = performance.now(); const x = e.clientX; const y = e.clientY;
    if (px === null || now - pt > 120) { px = x; py = y; pt = now; return; }
    const dt = Math.max(1, now - pt) / 1000; const dx = x - px; const dy = y - py;
    const dist = Math.hypot(dx, dy); const vx = dx / dt; const vy = dy / dt; const speed = Math.hypot(vx, vy);
    // 움직인 거리만큼 고르게 뿌린다(빠르게 움직여도 꼬리가 끊기지 않게).
    carry += dist * 0.07 + 0.15;
    const n = Math.min(4, Math.floor(carry)); carry -= n;
    for (let i = 0; i < n; i += 1) { const f = (i + 1) / n; spawn(px + dx * f, py + dy * f, vx, vy, speed); }
    px = x; py = y; pt = now;
    if (n) kick();
  };
  const onDown = (e) => { if (!off(e) && e.button === 0) burst(e.clientX, e.clientY); };
  const onVis = () => { if (!document.hidden && parts.length) kick(); };
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerdown', onDown);
  document.addEventListener('visibilitychange', onVis);
  return {
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect();
      host.removeEventListener('pointermove', onMove); host.removeEventListener('pointerdown', onDown);
      document.removeEventListener('visibilitychange', onVis); canvas.remove();
    },
  };
}

export function openQnaPresentation(nickname, questions, { startQuestionId = '', topicTitle = '' } = {}) {
  const slides = buildDeck(nickname, questions, topicTitle);
  if (slides.length <= 2) return false;
  let theme = savedTheme();
  let index = 0;
  if (startQuestionId) { const at = slides.findIndex((s) => s.kind === 'question' && s.q.id === startQuestionId); if (at > 0) index = at; }
  const overlay = el('div', 'qd-present');
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', '설문조사 발표'); overlay.tabIndex = -1;
  const viewport = el('div', 'qd-viewport');
  const stage = el('div', 'qd-stage'); stage.style.width = `${STAGE_W}px`; stage.style.height = `${STAGE_H}px`;
  viewport.append(stage);
  const live = el('div', 'sr-only'); live.setAttribute('aria-live', 'polite');
  // 도구 줄: 마우스를 움직이면 나타났다 2.5초 뒤 사라진다(방송 화면에는 슬라이드만).
  const bar = el('div', 'qd-toolbar');
  const prev = btn('qd-tool', '‹', () => go(index - 1), '이전 장 (←)');
  const counter = el('span', 'qd-tool-count');
  const next = btn('qd-tool', '›', () => go(index + 1), '다음 장 (→)');
  const themeWrap = el('div', 'qd-theme-pick'); themeWrap.setAttribute('role', 'radiogroup'); themeWrap.setAttribute('aria-label', '슬라이드 디자인');
  const themeButtons = THEMES.map((t) => {
    const b = btn(`qd-theme-swatch qd-swatch-${t.id}`, '', () => { theme = t.id; saveTheme(theme); show(index, true); syncTheme(); }, `${t.label} — ${t.hint}`);
    b.setAttribute('role', 'radio'); themeWrap.append(b); return [t.id, b];
  });
  const syncTheme = () => themeButtons.forEach(([id, b]) => { b.classList.toggle('is-active', id === theme); b.setAttribute('aria-checked', String(id === theme)); });
  const full = btn('qd-tool qd-tool-text', '전체화면', () => toggleFull(), '전체화면 (F)');
  const close = btn('qd-tool qd-tool-close', '✕', () => end(), '발표 끝내기 (Esc)');
  bar.append(prev, counter, next, el('span', 'qd-tool-sep'), themeWrap, el('span', 'qd-tool-sep'), full, close);
  const help = el('div', 'qd-help', '← → 또는 클릭으로 넘기기 · F 전체화면 · Esc 끝내기');
  overlay.append(viewport, bar, help, live);

  const fit = () => {
    const w = viewport.clientWidth; const h = viewport.clientHeight;
    const scale = Math.min(w / STAGE_W, h / STAGE_H);
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  };
  const show = (i, quiet = false) => {
    index = Math.max(0, Math.min(slides.length - 1, i));
    const node = renderSlide(slides[index], theme, index, slides.length, nickname);
    if (!quiet && !reducedMotion()) node.classList.add('is-entering');
    stage.replaceChildren(node);
    counter.textContent = `${index + 1} / ${slides.length}`;
    prev.disabled = index === 0; next.disabled = index === slides.length - 1;
    const s = slides[index];
    live.textContent = s.kind === 'question' ? `질문 ${s.number}: ${s.q.text}` : s.kind === 'answers' ? `질문 ${s.number} 답변 ${s.answers.length}개` : '';
  };
  const go = (i) => { if (i !== index && i >= 0 && i < slides.length) show(i); };
  let idleTimer = 0;
  const wake = () => {
    overlay.classList.add('is-awake');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => overlay.classList.remove('is-awake'), 2500);
  };
  const toggleFull = () => {
    if (document.fullscreenElement === overlay) document.exitFullscreen?.().catch(() => {});
    else overlay.requestFullscreen?.().catch(() => {});
  };
  const onKey = (event) => {
    if (event.target && event.target.closest && event.target.closest('.qd-toolbar') && ['Enter', ' '].includes(event.key)) return;
    if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(event.key)) { event.preventDefault(); go(index + 1); }
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(event.key)) { event.preventDefault(); go(index - 1); }
    else if (event.key === 'Home') { event.preventDefault(); go(0); }
    else if (event.key === 'End') { event.preventDefault(); go(slides.length - 1); }
    else if (event.code === 'KeyF' || ['f', 'F', 'ㄹ'].includes(event.key)) { event.preventDefault(); toggleFull(); }
    else if (event.key === 'Escape' && document.fullscreenElement !== overlay) { event.preventDefault(); end(); }
    else return;
    event.stopPropagation();
  };
  const ro = new ResizeObserver(fit);
  const end = () => {
    document.removeEventListener('keydown', onKey, true);
    ro.disconnect(); clearTimeout(idleTimer); fx.destroy();
    if (document.fullscreenElement === overlay) document.exitFullscreen?.().catch(() => {});
    overlay.remove();
    document.documentElement.classList.remove('qd-present-open');
  };
  viewport.addEventListener('click', (event) => {
    const rect = viewport.getBoundingClientRect();
    go(index + (event.clientX < rect.left + rect.width * 0.35 ? -1 : 1));
  });
  let touchX = null;
  viewport.addEventListener('touchstart', (e) => { touchX = e.touches[0]?.clientX ?? null; }, { passive: true });
  viewport.addEventListener('touchend', (e) => {
    if (touchX === null) return; const dx = (e.changedTouches[0]?.clientX ?? touchX) - touchX; touchX = null;
    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
  });
  overlay.addEventListener('mousemove', wake);
  const fx = createSparkleTrail(overlay);
  overlay.addEventListener('selectstart', (e) => e.preventDefault());
  document.addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  document.documentElement.classList.add('qd-present-open');
  ro.observe(viewport);
  syncTheme(); fit(); show(index); wake();
  overlay.focus();
  return true;
}

// ---------- 탭 화면 ----------
function stateFor(id) {
  let s = states.get(id);
  if (!s) {
    s = { loaded: false, loading: false, error: '', topics: [], manageTopics: [], topic: null, topicEdit: '', questions: [], canManage: false, mine: {}, mineLoaded: false,
      manage: null, open: new Set(), answers: new Map(), filter: new Map(), editing: '', drafts: new Map(), busy: new Set(), waiters: new Set() };
    states.set(id, s);
  }
  return s;
}

export function renderQnaSection(page, deps) {
  const id = page.streamer.id;
  const s = stateFor(id);
  const section = el('section', 'qna-section content-card');
  section.id = 'qnaSection';
  const manager = () => page.isOwner === true;
  const redraw = () => {
    if (!section.isConnected && section.dataset.drawn) { s.waiters.delete(redraw); return; }
    draw();
  };
  s.waiters.add(redraw);

  async function loadPublic(force = false) {
    if (s.loading || (s.loaded && !force)) return;
    s.loading = true; s.error = '';
    draw();
    try {
      const fan = !page.canManage;
      const file = fan && !force ? await deps.loadPublicFile(id, 'qna', 60 * 60 * 1000) : null;
      const view = file && file.qna && Array.isArray(file.qna.questions) ? file.qna : (await deps.call({ action: 'list', streamerId: id })).data.qna;
      s.questions = Array.isArray(view.questions) ? view.questions : [];
      s.topics = Array.isArray(view.topics) ? view.topics : [];
      s.loaded = true;
      if (page.canManage) await loadManage();
      if (!manager() && deps.isLoggedIn()) loadMine();
    } catch (error) {
      s.error = errorText(error, '설문조사를 불러오지 못했어요.');
    } finally { s.loading = false; notify(); }
  }
  async function loadMine() {
    if (s.mineLoaded || !s.questions.some((q) => q.status === 'open')) return;
    try { s.mine = (await deps.call({ action: 'mine', streamerId: id })).data.mine || {}; s.mineLoaded = true; notify(); } catch { /* 로그인 전이면 조용히 넘어간다 */ }
  }
  async function loadManage() {
    const result = (await deps.call({ action: 'manage', streamerId: id })).data;
    s.manage = result.questions || [];
    s.manageTopics = result.topics || [];
  }
  async function loadAnswers(qid) {
    s.busy.add(`a:${qid}`); notify();
    try {
      const result = (await deps.call({ action: 'manage', streamerId: id, questionId: qid })).data;
      s.manage = result.questions || s.manage; s.answers.set(qid, result.answers || []);
    } catch (error) { deps.toast(errorText(error, '답변을 불러오지 못했어요.')); } finally { s.busy.delete(`a:${qid}`); notify(); }
  }
  // 편집 호출 뒤: 관리 목록을 응답으로 바꾸고, 공개 목록은 한 번 다시 받는다(서버가 공개 파일도 새로 씀).
  async function mutate(key, data, okMessage) {
    if (s.busy.has(key)) return null;
    s.busy.add(key); notify();
    try {
      const result = (await deps.call({ streamerId: id, ...data })).data;
      if (Array.isArray(result.questions)) s.manage = result.questions;
      if (Array.isArray(result.topics)) s.manageTopics = result.topics;
      if (result.topicId) s.topic = result.topicId;
      if (result.qid && Array.isArray(result.answers)) s.answers.set(result.qid, result.answers);
      const view = (await deps.call({ action: 'list', streamerId: id })).data.qna;
      s.questions = Array.isArray(view.questions) ? view.questions : s.questions;
      if (Array.isArray(view.topics)) s.topics = view.topics;
      if (okMessage) deps.toast(okMessage);
      return result;
    } catch (error) { deps.toast(errorText(error, '저장하지 못했어요.')); return null; } finally { s.busy.delete(key); notify(); }
  }
  function notify() { s.waiters.forEach((fn) => { try { fn(); } catch { /* 지워진 칸 */ } }); }

  const publicById = () => new Map(s.questions.map((q) => [q.id, q]));
  // 주제(질문 묶음): 스트리머는 빈 주제도 보고, 팬은 질문이 있는 주제만 본다. ''는 '주제 없음'.
  const allQuestions = () => (manager() ? (s.manage || []) : s.questions);
  const topicGroups = () => {
    const qs = allQuestions();
    const topics = (manager() ? s.manageTopics : s.topics).map((t) => ({ id: t.id, title: t.title, count: qs.filter((q) => (q.topicId || '') === t.id).length }));
    const loose = qs.filter((q) => !q.topicId).length;
    const groups = manager() ? topics : topics.filter((t) => t.count);
    if (loose) groups.push({ id: '', title: '주제 없음', count: loose });
    return groups;
  };
  const currentTopic = () => {
    const groups = topicGroups();
    if (!groups.length) return '';
    return groups.some((g) => g.id === s.topic) ? s.topic : groups[0].id;
  };
  const topicTitle = (tid) => (topicGroups().find((g) => g.id === tid) || {}).title || '';
  const topicQuestions = () => { const tid = currentTopic(); return allQuestions().filter((q) => (q.topicId || '') === tid); };
  const presentQuestions = () => { const tid = currentTopic(); return s.questions.filter((q) => (q.topicId || '') === tid); };
  const presentable = () => presentQuestions().some((q) => q.answers && q.answers.length);
  const present = (startQuestionId) => {
    const tid = currentTopic();
    if (!openQnaPresentation(page.streamer.nickname, presentQuestions(), { startQuestionId, topicTitle: tid ? topicTitle(tid) : '' })) deps.toast('공개한 답변이 있어야 슬라이드로 볼 수 있어요.');
  };

  function topicBar() {
    const groups = topicGroups();
    if (!manager() && groups.length <= 1 && !(groups[0] && groups[0].id)) return null;
    if (!manager() && !groups.length) return null;
    const wrap = el('div', 'qna-topics');
    const tid = currentTopic();
    const rail = el('div', 'qna-topic-rail'); rail.setAttribute('role', 'tablist'); rail.setAttribute('aria-label', '설문조사 주제');
    groups.forEach((g) => {
      const b = btn(`qna-topic ${g.id === tid ? 'is-active' : ''} ${g.id ? '' : 'is-loose'}`, '', () => { s.topic = g.id; s.editing = ''; s.topicEdit = ''; draw(); });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(g.id === tid));
      b.append(el('span', 'qna-topic-title', g.title), el('span', 'qna-topic-count', String(g.count)));
      rail.append(b);
    });
    if (manager()) {
      const add = btn('qna-topic qna-topic-add', '＋ 주제', () => { s.topicEdit = 'new'; draw(); section.querySelector('.qna-topic-form input')?.focus(); }, '새 주제 만들기');
      add.disabled = s.manageTopics.length >= MAX_TOPICS;
      rail.append(add);
    }
    wrap.append(rail);
    if (manager() && s.topicEdit) wrap.append(topicForm(s.topicEdit === 'new' ? null : s.manageTopics.find((t) => t.id === s.topicEdit)));
    else if (manager() && tid) {
      const tools = el('div', 'qna-topic-tools');
      const ids = s.manageTopics.map((t) => t.id); const at = ids.indexOf(tid);
      const move = (dir) => { const next = ids.slice(); [next[at], next[at + dir]] = [next[at + dir], next[at]]; mutate('treorder', { action: 'reorderTopics', topicIds: next }); };
      const left = btn('button qna-icon', '←', () => move(-1), '주제를 앞으로'); left.disabled = at <= 0;
      const right = btn('button qna-icon', '→', () => move(1), '주제를 뒤로'); right.disabled = at < 0 || at >= ids.length - 1;
      const count = topicQuestions().length;
      tools.append(el('span', 'qna-topic-name', topicTitle(tid)), el('span', 'qna-spacer'), left, right,
        btn('button', '이름 바꾸기', () => { s.topicEdit = tid; draw(); section.querySelector('.qna-topic-form input')?.focus(); }),
        btn('button qna-danger', '주제 삭제', () => confirmInline(tools, count ? `이 주제와 질문 ${count}개, 답변을 모두 지울까요? 되돌릴 수 없어요.` : '이 주제를 지울까요?', async () => { const r = await mutate(`td:${tid}`, { action: 'deleteTopic', topicId: tid }, '주제를 지웠어요.'); if (r) { s.topic = null; draw(); } })));
      wrap.append(tools);
    }
    return wrap;
  }
  function topicForm(topic) {
    const form = el('form', 'qna-topic-form');
    const input = el('input'); input.type = 'text'; input.maxLength = TOPIC_MAX; input.placeholder = '예: 12월 설문조사'; input.value = topic ? topic.title : '';
    input.setAttribute('aria-label', '주제 이름');
    const save = el('button', 'button button-primary', topic ? '저장' : '주제 만들기'); save.type = 'submit';
    form.append(input, btn('button', '취소', () => { s.topicEdit = ''; draw(); }), save);
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { s.topicEdit = ''; draw(); } });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = input.value.trim();
      if (!title) { input.focus(); return; }
      const r = await mutate('tsave', { action: 'saveTopic', topic: { id: topic ? topic.id : undefined, title } }, topic ? '주제 이름을 바꿨어요.' : '주제를 만들었어요.');
      if (r) { s.topicEdit = ''; draw(); }
    });
    return form;
  }

  function head() {
    const wrap = el('div', 'qna-head');
    //  제목·설명은 탭 머리(팬 Q&A)에 있으니 여기서는 버튼만 둔다.
    const tools = el('div', 'qna-head-tools');
    if (manager()) {
      const add = btn('button button-primary', '＋ 질문 만들기', () => { s.editing = 'new'; draw(); section.querySelector('.qna-editor textarea')?.focus(); });
      add.disabled = topicQuestions().length >= MAX_QUESTIONS;
      if (add.disabled) add.title = `질문은 주제마다 ${MAX_QUESTIONS}개까지 만들 수 있어요`;
      tools.append(add);
    }
    if (!manager()) return null; //  슬라이드는 스트리머(관리 화면)만 연다.
    const play = btn('button qna-present-button', '▶ 이 주제 슬라이드', () => present(''), '고른 답변을 방송용 슬라이드로 보기');
    play.disabled = !presentable();
    if (play.disabled) play.title = '답변을 공개하면 슬라이드로 볼 수 있어요';
    tools.append(play);
    wrap.append(tools);
    return wrap;
  }

  function questionEditor(question) {
    const isNew = !question;
    const form = el('form', 'qna-editor');
    const label = el('label', 'qna-editor-label', isNew ? '새 질문' : '질문 고치기');
    const area = el('textarea'); area.maxLength = QUESTION_MAX; area.rows = 2; area.placeholder = '예: 방송에서 가장 기억에 남는 순간은?';
    area.value = question ? question.text : (s.drafts.get('new-q') || '');
    const id2 = `qnaQ-${question ? question.id : 'new'}`; area.id = id2; label.htmlFor = id2;
    const counter = el('span', 'qna-counter');
    const sync = () => { counter.textContent = `${count(area.value)} / ${QUESTION_MAX}`; if (isNew) s.drafts.set('new-q', area.value); };
    area.addEventListener('input', sync); sync();
    const row = el('div', 'qna-editor-row');
    const dueLabel = el('label', 'qna-due');
    const due = el('input'); due.type = 'datetime-local'; due.value = question ? toLocalInput(question.closesAt) : '';
    dueLabel.append(el('span', '', '마감 (선택)'), due);
    const cancel = btn('button', '취소', () => { s.editing = ''; draw(); });
    const save = el('button', 'button button-primary', isNew ? '질문 올리기' : '저장'); save.type = 'submit';
    const topicSel = el('select', 'qna-topic-select'); topicSel.setAttribute('aria-label', '주제');
    [...s.manageTopics.map((t) => [t.id, t.title]), ['', '주제 없음']].forEach(([v, label]) => { const o = el('option', '', label); o.value = v; topicSel.append(o); });
    topicSel.value = question ? (question.topicId || '') : currentTopic();
    const topicLabel = el('label', 'qna-due'); topicLabel.append(el('span', '', '주제'), topicSel);
    row.append(topicLabel, dueLabel, el('span', 'qna-spacer'), counter, cancel, save);
    form.append(label, area, row);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = area.value.trim();
      if (count(text) < 2) { deps.toast('질문은 2자 이상 적어 주세요.'); area.focus(); return; }
      const closesAt = due.value ? new Date(due.value).getTime() : 0;
      if (closesAt && closesAt <= Date.now()) { deps.toast('마감은 지금 이후로 정해 주세요.'); return; }
      const result = await mutate('save', { action: 'saveQuestion', question: { id: question ? question.id : undefined, text, topicId: topicSel.value, closesAt, status: question ? question.storedStatus || question.status : 'open' } }, isNew ? '질문을 올렸어요.' : '질문을 고쳤어요.');
      if (result) { if (isNew) s.drafts.delete('new-q'); s.editing = ''; draw(); }
    });
    area.addEventListener('keydown', (e) => { if (e.key === 'Escape') { s.editing = ''; draw(); } });
    return form;
  }

  function fanAnswerBox(question) {
    const mine = s.mine[question.id];
    const box = el('div', 'qna-answer-box');
    const open = question.status === 'open';
    if (mine && s.editing !== `a:${question.id}`) {
      const card = el('div', `qna-mine ${mine.state === 'public' ? 'is-public' : ''}`);
      card.append(el('span', 'qna-mine-label', mine.state === 'public' ? '🎉 내 답이 공개됐어요' : '내 답변 · 스트리머가 확인하기 전이에요'));
      card.append(el('div', 'qna-mine-text', mine.text));
      if (open) {
        const actions = el('div', 'qna-mine-actions');
        actions.append(
          btn('button', '고치기', () => { s.editing = `a:${question.id}`; s.drafts.set(question.id, mine.text); draw(); section.querySelector(`#qnaA-${question.id}`)?.focus(); }),
          btn('button qna-danger', '지우기', () => confirmInline(actions, '내 답변을 지울까요?', async () => submitAnswer(question, ''))),
        );
        card.append(actions);
      }
      box.append(card);
      return box;
    }
    if (!open) { box.append(el('p', 'qna-muted', '마감된 질문이에요.')); return box; }
    const form = el('form', 'qna-answer-form');
    const area = el('textarea'); area.id = `qnaA-${question.id}`; area.rows = 3; area.maxLength = ANSWER_MAX + 20;
    area.placeholder = '내 답변을 적어 주세요 (이름 없이 공개될 수 있어요)';
    area.setAttribute('aria-label', `${question.text} — 내 답변`);
    area.value = s.drafts.get(question.id) || '';
    const counter = el('span', 'qna-counter');
    const warn = el('span', 'qna-warn');
    const send = el('button', 'button button-primary', mine ? '고친 답 저장' : '답변 보내기'); send.type = 'submit';
    const sync = () => {
      s.drafts.set(question.id, area.value);
      const n = count(area.value.trim()); counter.textContent = `${n} / ${ANSWER_MAX}`;
      const msg = localCheck(area.value); warn.textContent = msg;
      counter.classList.toggle('is-over', n > ANSWER_MAX);
      send.disabled = !area.value.trim() || !!msg || s.busy.has(`ans:${question.id}`);
    };
    area.addEventListener('input', sync); sync();
    const row = el('div', 'qna-editor-row');
    if (mine) row.append(btn('button', '취소', () => { s.editing = ''; s.drafts.delete(question.id); draw(); }));
    row.append(warn, el('span', 'qna-spacer'), counter, send);
    form.append(area, row);
    form.addEventListener('submit', async (event) => { event.preventDefault(); if (!send.disabled) await submitAnswer(question, area.value.trim()); });
    box.append(form);
    return box;
  }
  async function submitAnswer(question, text) {
    const key = `ans:${question.id}`;
    if (s.busy.has(key)) return;
    s.busy.add(key); notify();
    try {
      const result = (await deps.call({ action: 'answer', streamerId: id, questionId: question.id, text })).data;
      if (result.mine) s.mine[question.id] = result.mine; else delete s.mine[question.id];
      s.mineLoaded = true;
      const q = s.questions.find((x) => x.id === question.id); if (q) q.answerCount = result.answerCount;
      s.drafts.delete(question.id); s.editing = '';
      deps.toast(text ? '답변을 보냈어요. 스트리머가 고르면 방송에 소개될 수 있어요.' : '답변을 지웠어요.');
    } catch (error) {
      if (!(error && error.details && error.details.loginRequired)) deps.toast(errorText(error, '답변을 보내지 못했어요.'));
      else deps.toast('로그인하면 적어 둔 답을 그대로 보낼 수 있어요.');
    } finally { s.busy.delete(key); notify(); }
  }

  function confirmInline(anchor, message, onYes) {
    const old = anchor.parentNode && anchor.parentNode.querySelector('.qna-confirm'); if (old) old.remove();
    const bubble = el('div', 'qna-confirm'); bubble.setAttribute('role', 'alertdialog'); bubble.setAttribute('aria-label', message);
    const yes = btn('button qna-danger', '네, 지울게요', async () => { bubble.remove(); await onYes(); });
    const no = btn('button', '아니요', () => bubble.remove());
    bubble.append(el('span', '', message), yes, no);
    anchor.after(bubble); no.focus();
  }

  function publicAnswersList(question) {
    const list = el('div', 'qna-public-list');
    const answers = question.answers || [];
    if (!answers.length) return null;
    const expanded = s.open.has(`p:${question.id}`);
    answers.slice(0, expanded ? answers.length : 6).forEach((a) => list.append(el('div', 'qna-public-chip', a.text)));
    if (answers.length > 6) list.append(btn('qna-link', expanded ? '접기' : `공개 답변 ${answers.length - 6}개 더 보기`, () => { if (expanded) s.open.delete(`p:${question.id}`); else s.open.add(`p:${question.id}`); draw(); }));
    return list;
  }

  function managerAnswers(question) {
    const wrap = el('div', 'qna-manage-answers');
    const answers = s.answers.get(question.id);
    if (!answers) { wrap.append(el('p', 'qna-muted', s.busy.has(`a:${question.id}`) ? '답변을 불러오는 중…' : '')); return wrap; }
    const filter = s.filter.get(question.id) || 'pending';
    const counts = { pending: 0, public: 0, hidden: 0 };
    answers.forEach((a) => { counts[a.state] = (counts[a.state] || 0) + 1; });
    const tabs = el('div', 'qna-filter'); tabs.setAttribute('role', 'tablist');
    [['pending', '확인 전'], ['public', '공개'], ['hidden', '숨김'], ['all', '전체']].forEach(([k, label]) => {
      const n = k === 'all' ? answers.length : counts[k];
      const t = btn(`qna-filter-tab ${filter === k ? 'is-active' : ''}`, `${label} ${n}`, () => { s.filter.set(question.id, k); draw(); });
      t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', String(filter === k)); tabs.append(t);
    });
    const refresh = btn('qna-link', '새로고침', () => loadAnswers(question.id));
    tabs.append(el('span', 'qna-spacer'), refresh);
    wrap.append(tabs);
    let shown = filter === 'all' ? answers : answers.filter((a) => a.state === filter);
    if (filter === 'public') shown = shown.slice().sort((a, b) => (a.slideOrder ?? 1e15) - (b.slideOrder ?? 1e15));
    if (!shown.length) {
      wrap.append(el('p', 'qna-muted', filter === 'pending' ? '새로 들어온 답변이 없어요.' : filter === 'public' ? '공개한 답변이 없어요. "확인 전"에서 마음에 드는 답을 공개해 보세요.' : '답변이 없어요.'));
      return wrap;
    }
    const list = el('div', 'qna-manage-list');
    shown.forEach((a, i) => {
      const item = el('div', `qna-manage-item is-${a.state}`);
      const text = el('div', 'qna-manage-text', a.text);
      const meta = el('div', 'qna-manage-meta');
      meta.append(el('span', `qna-state is-${a.state}`, a.state === 'public' ? '공개' : a.state === 'hidden' ? '숨김' : '확인 전'), el('span', '', formatDate(a.updatedAt || a.createdAt)));
      const actions = el('div', 'qna-manage-actions');
      const key = `st:${question.id}:${a.key}`;
      const busy = s.busy.has(key);
      const set = (state, label) => { const b = btn('button', label, () => mutate(key, { action: 'setAnswerState', questionId: question.id, answerKey: a.key, state }, state === 'public' ? '공개했어요. 슬라이드에 들어가요.' : '')); b.disabled = busy; return b; };
      if (a.state !== 'public') actions.append(set('public', '✓ 공개'));
      if (a.state === 'public' && filter === 'public') {
        const keys = shown.map((x) => x.key);
        const move = (dir) => { const next = keys.slice(); const j = i + dir; [next[i], next[j]] = [next[j], next[i]]; mutate(`ord:${question.id}`, { action: 'reorderAnswers', questionId: question.id, answerKeys: next }); };
        const up = btn('button qna-icon', '↑', () => move(-1), '슬라이드에서 앞으로'); up.disabled = i === 0 || busy;
        const down = btn('button qna-icon', '↓', () => move(1), '슬라이드에서 뒤로'); down.disabled = i === shown.length - 1 || busy;
        actions.append(up, down);
      }
      if (a.state !== 'hidden') actions.append(set('hidden', '숨김'));
      if (a.state === 'hidden') actions.append(set('pending', '되돌리기'));
      const del = btn('button qna-danger', '삭제', () => confirmInline(actions, '이 답변을 지울까요? 되돌릴 수 없어요.', () => mutate(`del:${a.key}`, { action: 'deleteAnswer', questionId: question.id, answerKey: a.key }, '답변을 지웠어요.')));
      del.disabled = busy; actions.append(del);
      item.append(text, meta, actions);
      list.append(item);
    });
    wrap.append(list);
    return wrap;
  }

  function questionCard(question, index, all) {
    const pub = publicById().get(question.id) || { answers: [], answerCount: question.answerCount };
    const merged = { ...question, answers: pub.answers || [], answerCount: question.answerCount ?? pub.answerCount };
    const card = el('article', 'qna-card');
    if (s.editing === question.id) { card.append(questionEditor(question)); return card; }
    const top = el('div', 'qna-card-top');
    const num = el('span', 'qna-num', `Q${index + 1}`);
    const chip = statusChip(question); const chipEl = el('span', `qna-chip ${chip.cls}`, chip.text);
    top.append(num, chipEl, el('span', 'qna-spacer'), el('span', 'qna-count', `답변 ${merged.answerCount || 0}${manager() ? ` · 공개 ${merged.answers.length}` : ''}`));
    card.append(top, el('h3', 'qna-q', question.text));
    if (question.closesAt && question.status !== 'closed' && question.closesAt > Date.now()) card.append(el('p', 'qna-due-note', `${formatDate(question.closesAt)} 마감`));
    if (manager()) {
      const tools = el('div', 'qna-card-tools');
      const openKey = `m:${question.id}`;
      const opened = s.open.has(openKey);
      tools.append(btn(`button ${opened ? 'qna-on' : ''}`, opened ? '답변 접기' : `답변 보기${merged.answerCount ? ` (${merged.answerCount})` : ''}`, () => {
        if (opened) s.open.delete(openKey); else { s.open.add(openKey); if (!s.answers.has(question.id)) loadAnswers(question.id); }
        draw();
      }));
      const pv = btn('button', '▶ 이 질문부터', () => present(question.id), '이 질문부터 슬라이드로 보기'); pv.disabled = !merged.answers.length; tools.append(pv);
      tools.append(el('span', 'qna-spacer'));
      const up = btn('button qna-icon', '↑', () => reorder(index, -1), '질문을 위로'); up.disabled = index === 0;
      const down = btn('button qna-icon', '↓', () => reorder(index, 1), '질문을 아래로'); down.disabled = index === all.length - 1;
      const closed = question.status === 'closed';
      tools.append(up, down,
        btn('button', '고치기', () => { s.editing = question.id; draw(); }),
        btn('button', closed ? '다시 받기' : '마감하기', () => mutate(`cl:${question.id}`, { action: 'saveQuestion', question: { id: question.id, text: question.text, topicId: question.topicId || '', closesAt: closed ? 0 : question.closesAt && question.closesAt > Date.now() ? question.closesAt : 0, status: closed ? 'open' : 'closed' } }, closed ? '다시 답변을 받아요.' : '마감했어요.')),
      );
      const del = btn('button qna-danger', '삭제', () => confirmInline(tools, '질문과 답변을 모두 지울까요? 되돌릴 수 없어요.', () => mutate(`dq:${question.id}`, { action: 'deleteQuestion', questionId: question.id }, '질문을 지웠어요.')));
      tools.append(del);
      card.append(tools);
      if (opened) card.append(managerAnswers(question));
    } else {
      card.append(fanAnswerBox(merged));
      const list = publicAnswersList(merged);
      if (list) { card.append(el('p', 'qna-sub', '방송에서 소개된 답변')); card.append(list); }
    }
    return card;
  }
  function reorder(index, dir) {
    const inTopic = topicQuestions().map((q) => q.id);
    const j = index + dir; if (j < 0 || j >= inTopic.length) return;
    const ids = (s.manage || []).map((q) => q.id);
    const a = ids.indexOf(inTopic[index]); const b = ids.indexOf(inTopic[j]);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    mutate('reorder', { action: 'reorderQuestions', questionIds: ids });
  }

  function draw() {
    section.dataset.drawn = '1';
    const nodes = [head()].filter(Boolean);
    if (s.error) {
      const err = el('div', 'qna-empty'); err.append(el('p', '', s.error), btn('button', '다시 불러오기', () => loadPublic(true)));
      nodes.push(err);
    } else if (!s.loaded) {
      const sk = el('div', 'qna-skeleton'); sk.setAttribute('aria-busy', 'true'); sk.append(el('span'), el('span'), el('span'));
      nodes.push(sk);
    } else {
      const bar = topicBar(); if (bar) nodes.push(bar);
      if (manager() && s.editing === 'new') nodes.push(questionEditor(null));
      const list = topicQuestions();
      if (!list.length) {
        const empty = el('div', 'qna-empty');
        empty.append(el('div', 'qna-empty-mark', '설문'), el('p', '', manager() ? (s.manageTopics.length ? '이 주제의 첫 질문을 만들어 보세요. 팬이 답하면 여기서 골라 방송에 띄울 수 있어요.' : '[＋ 주제]로 "12월 설문조사"처럼 묶음을 만들고 질문을 담아 보세요. 주제 없이 바로 질문을 만들어도 돼요.') : '아직 질문이 없어요. 스트리머가 질문을 올리면 여기서 답할 수 있어요.'));
        if (manager() && s.editing !== 'new') empty.append(btn('button button-primary', '＋ 질문 만들기', () => { s.editing = 'new'; draw(); }));
        nodes.push(empty);
      } else {
        const grid = el('div', 'qna-list');
        list.forEach((q, i, all) => grid.append(questionCard(q, i, all)));
        nodes.push(grid);
      }
      if (!manager()) nodes.push(el('p', 'qna-footnote', '답변은 질문마다 1개, 로그인 후 쓸 수 있어요. 스트리머가 고른 답만 이름 없이 공개되고, 질문이 마감된 뒤 180일이 지나면 자동으로 지워져요.'));
    }
    const focusedId = document.activeElement && section.contains(document.activeElement) ? document.activeElement.id : '';
    section.replaceChildren(...nodes);
    if (focusedId) { const back = section.querySelector(`#${CSS.escape(focusedId)}`); if (back) { back.focus(); if (back.setSelectionRange && back.value) back.setSelectionRange(back.value.length, back.value.length); } }
  }

  draw();
  //  탭이 처음 화면에 보일 때만 불러온다(다른 탭만 보는 방문자는 호출 0번).
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); loadPublic(); }
  });
  io.observe(section);
  if (s.loaded && page.canManage && !s.manage) loadManage().then(notify).catch(() => {});
  return section;
}
