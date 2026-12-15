// 닉네임 핀볼 물리·맵(화면과 분리, 2026-12-14). docs/채팅참여_손들기_설계.md §4-2
// 시간 목표: 1배속 기준 첫 골 ≈ 20초, 마지막 골 ≈ 60초 — 공 개수와 상관없이.
//  · 위쪽 코스(맵마다 다름)는 선두가 ~18초에 '섞는 통'에 닿도록 길이를 맞춘다.
//  · 섞는 통 바닥의 '출구 문'이 일정표대로 열린다: 20초 전엔 닫힘, 이후 60초까지 골인 수가 고르게 늘도록
//    앞서면 닫고 뒤처지면 연다. 누가 나가는지는 통 안의 물리(회전 막대가 섞음)가 정한다.

export const W = 640;
export const G = 900;
export const STEP = 1 / 240;
export const FIRST_GOAL = 20;
export const LAST_GOAL = 60;

// 공 개수 → 맵 자동 선택
export const MAPS = [
  { id: 'garden', name: '핀 정원', max: 30 },
  { id: 'factory', name: '회전 공장', max: 300 },
  { id: 'falls', name: '큰 폭포', max: Infinity },
];
export function pickMap(n) { return MAPS.find((m) => n <= m.max) || MAPS[MAPS.length - 1]; }
export function ballRadius(n) { return Math.max(4, Math.min(11, 11 * Math.sqrt(40 / Math.max(1, n)))); }

function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── 코스 조립 도구 ──
function courseBuilder() {
  const segs = []; const circles = []; const spinners = [];
  return {
    segs, circles, spinners,
    seg(ax, ay, bx, by, rest = 0.5, extra = {}) { const s = { ax, ay, bx, by, rest, ...extra }; segs.push(s); return s; },
    pin(x, y, r = 6, rest = 0.55) { circles.push({ x, y, r, rest }); },
    bumper(x, y, r = 20) { circles.push({ x, y, r, rest: 1.05, bumper: true }); },
    spinner(cx, cy, len, omega, angle = 0) { spinners.push({ cx, cy, len, omega, angle, rest: 0.6 }); },
    pinRows(y, rows, gapX, gapY, r = 6) {
      for (let row = 0; row < rows; row += 1) { const off = row % 2 ? gapX / 2 : 0; for (let x = gapX / 2 + off; x < W - 8; x += gapX) this.pin(x, y + row * gapY, r); }
      return y + rows * gapY;
    },
    funnel(y, h, gap) { const side = (W - gap) / 2; this.seg(0, y, side, y + h); this.seg(W, y, W - side, y + h); return y + h; },
    zigzag(y, count, len, drop, rise = 0) {
      for (let i = 0; i < count; i += 1) {
        if (i % 2 === 0) this.seg(0, y, len, y + drop, 0.4); else this.seg(W, y, W - len, y + drop, 0.4);
        y += drop + rise;
      }
      return y;
    },
  };
}

// 섞는 통 + 출구 문 + 골. y에서 시작해 끝 y를 돌려준다.
function addMixerAndGoal(c, y, r, bowlH) {
  const hole = Math.max(r * 4, 20);
  const cx = W / 2;
  // 통으로 모으는 깔때기 → 넓은 통(옆벽) → 바닥 V자 → 가운데 구멍
  c.seg(0, y, 0, y + bowlH, 0.3); c.seg(W, y, W, y + bowlH, 0.3);
  const vy = y + bowlH;
  c.seg(0, vy, cx - hole / 2, vy + 150, 0.35); c.seg(W, vy, cx + hole / 2, vy + 150, 0.35);
  // 섞는 회전 막대 둘(서로 반대 방향)
  //  (V자 바닥에 닿지 않게 충분히 위에 둔다: 바닥에 닿으면 공을 계속 밀어 올려 가둔다)
  c.spinner(cx - 160, vy - 120, 160, 1.8);
  c.spinner(cx + 160, vy - 120, 160, -1.8, Math.PI / 2);
  const gateY = vy + 150;
  const gate = c.seg(cx - hole / 2 - 2, gateY, cx + hole / 2 + 2, gateY, 0.1, { exitGate: true, open: false });
  // 구멍 아래 짧은 관 → 골
  c.seg(cx - hole / 2, gateY, cx - hole / 2, gateY + 50, 0.2); c.seg(cx + hole / 2, gateY, cx + hole / 2, gateY + 50, 0.2);
  const goalY = gateY + 70;
  return { gate, goalY, bowlTop: y, gateY, hole };
}

// 맵별 위쪽 코스. 선두가 ~18초에 통에 닿도록 길이를 맞췄다(tune-pinball 시뮬레이션 기준).
const BUILDERS = {
  garden(c, y) {
    y = c.pinRows(y, 8, 64, 46, 6);
    y = c.funnel(y + 20, 120, 200) + 40;
    c.bumper(160, y + 40); c.bumper(480, y + 40); c.bumper(320, y + 120);
    y += 200;
    y = c.zigzag(y, 3, 430, 110, 70);
    y = c.pinRows(y + 20, 8, 56, 44, 6);
    y = c.zigzag(y + 20, 2, 430, 110, 70);
    return y + 40;
  },
  factory(c, y) {
    y = c.pinRows(y, 6, 64, 46, 6);
    y = c.funnel(y + 20, 140, 220) + 70;
    c.spinner(200, y, 150, 2.2); c.spinner(440, y, 150, -2.2, Math.PI / 2);
    y += 150;
    y = c.zigzag(y, 4, 420, 120, 70);
    for (const [bx, by] of [[160, 0], [320, 40], [480, 0], [240, 140], [400, 140]]) c.bumper(bx, y + by, 22);
    y += 230;
    y = c.pinRows(y, 6, 48, 40, 5);
    c.spinner(320, y + 50, 260, 1.6);
    y += 140;
    return y + 40;
  },
  falls(c, y) {
    // 공이 아주 많을 때: 좁은 목을 피하고 넓게 흘려 막힘을 줄인다.
    y = c.pinRows(y, 6, 56, 44, 5);
    y = c.zigzag(y + 20, 3, 380, 130, 60);
    for (const [bx, by] of [[120, 0], [320, 0], [520, 0], [220, 120], [420, 120]]) c.bumper(bx, y + by, 22);
    y += 220;
    y = c.pinRows(y, 8, 48, 40, 5);
    y = c.zigzag(y + 20, 3, 380, 130, 60);
    y = c.pinRows(y + 20, 6, 56, 44, 5);
    y = c.zigzag(y + 20, 3, 380, 130, 60);
    y = c.pinRows(y + 20, 6, 56, 44, 5);
    return y + 40;
  },
};

export function buildCourse(mapId, n) {
  const r = ballRadius(n);
  const c = courseBuilder();
  // 출발 칸: 인원이 많으면 높게
  const perRow = Math.max(1, Math.floor((W - 20) / (r * 2.15)));
  const startH = Math.max(220, Math.ceil(n / perRow) * r * 2 + 80);
  const startGate = c.seg(0, startH, W, startH, 0.2, { startGate: true, open: false });
  let y = BUILDERS[mapId](c, startH + 60);
  // 통 높이: 공 전부가 들어가도 넘치지 않게(면적 기준)
  const bowlH = Math.max(260, Math.ceil((n * (2 * r) ** 2 * 1.35) / W) + 120);
  const mix = addMixerAndGoal(c, y, r, bowlH);
  const H = mix.goalY + 120;
  c.seg(0, 0, 0, H, 0.3); c.seg(W, 0, W, H, 0.3);
  // 정적 장애물 색인
  const bands = new Map();
  for (const ci of c.circles) {
    const y0 = Math.floor((ci.y - ci.r - 16) / 64), y1 = Math.floor((ci.y + ci.r + 16) / 64);
    const x0 = Math.floor((ci.x - ci.r - 16) / 64), x1 = Math.floor((ci.x + ci.r + 16) / 64);
    for (let ky = y0; ky <= y1; ky += 1) for (let kx = x0; kx <= x1; kx += 1) { const k = ky * 16 + kx; (bands.get(k) || bands.set(k, []).get(k)).push(ci); }
  }
  for (const s of c.segs) { s.minY = Math.min(s.ay, s.by) - 16; s.maxY = Math.max(s.ay, s.by) + 16; }
  return { mapId, segs: c.segs, circles: c.circles, spinners: c.spinners, startGate, exitGate: mix.gate, startH, goalY: mix.goalY, gateY: mix.gateY, hole: mix.hole, bowlTop: mix.bowlTop, H, bands, r };
}

// ── 충돌 ──
function collideSegment(b, ax, ay, bx, by, rest, svx, svy) {
  const dx = bx - ax, dy = by - ay; const len2 = dx * dx + dy * dy || 1;
  let t = ((b.x - ax) * dx + (b.y - ay) * dy) / len2; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = ax + dx * t, py = ay + dy * t;
  let nx = b.x - px, ny = b.y - py; const d2 = nx * nx + ny * ny;
  if (d2 >= b.r * b.r) return;
  let d = Math.sqrt(d2);
  if (d < 1e-6) { nx = -dy; ny = dx; const l = Math.sqrt(nx * nx + ny * ny) || 1; nx /= l; ny /= l; d = 0; } else { nx /= d; ny /= d; }
  b.x += nx * (b.r - d); b.y += ny * (b.r - d);
  const rvx = b.vx - svx, rvy = b.vy - svy; const vn = rvx * nx + rvy * ny;
  if (vn < 0) { b.vx -= (1 + rest) * vn * nx; b.vy -= (1 + rest) * vn * ny; b.vx *= 0.995; }
}
function collideCircle(b, c) {
  let nx = b.x - c.x, ny = b.y - c.y; const min = b.r + c.r; const d2 = nx * nx + ny * ny;
  if (d2 >= min * min) return;
  const d = Math.sqrt(d2) || 1e-4; nx /= d; ny /= d;
  b.x = c.x + nx * min; b.y = c.y + ny * min;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) { b.vx -= (1 + c.rest) * vn * nx; b.vy -= (1 + c.rest) * vn * ny; }
  if (c.bumper) { b.vx += nx * 60; b.vy += ny * 60; c.flash = 0.15; }
}

// ── 경주 ──
export function createRace(names, { seed = (Math.random() * 2 ** 32) >>> 0, mapId } = {}) {
  const n = names.length;
  const map = mapId ? MAPS.find((m) => m.id === mapId) : pickMap(n);
  const rand = mulberry32(seed);
  const course = buildCourse(map.id, n);
  const r = course.r;
  const balls = names.map((name, i) => ({ id: i, name, x: 0, y: 0, vx: 0, vy: 0, r, still: 0, done: false, passed: false }));
  // 출발 칸에 쌓기
  const gap = r * 2.15; const perRow = Math.max(1, Math.floor((W - 20) / gap));
  balls.forEach((b, i) => { const row = Math.floor(i / perRow); const col = i % perRow; b.x = 10 + r + col * gap + (row % 2 ? r : 0); b.y = course.startH - r - 2 - row * gap * 0.9; });

  const CELL = Math.max(8, Math.ceil(r * 2 + 1)); const COLS = Math.ceil(W / CELL) + 1; const ROWS = Math.ceil(course.H / CELL) + 1;
  const head = new Int32Array(COLS * ROWS); let next = new Int32Array(Math.max(16, n));
  let live = balls.slice(); let stepNo = 0; let jamFor = 0; let closedPulse = 0; let lastPassed = 0;
  const race = { map, course, balls, finished: [], time: 0, started: false, passedGate: 0, n };

  race.start = () => { race.started = true; course.startGate.open = true; for (const b of balls) b.vx = (rand() - 0.5) * 40; };

  // 출구 문 일정표: FIRST_GOAL부터 LAST_GOAL까지 고르게. 목표보다 덜 나갔으면 연다.
  function gateTarget(t) {
    if (t < FIRST_GOAL - 0.8) return 0;
    if (n <= 1) return n;
    const p = Math.min(1, Math.max(0, (t - (FIRST_GOAL - 0.8)) / (LAST_GOAL - FIRST_GOAL)));
    return 1 + p * (n - 1);
  }

  race.step = (dt) => {
    if (!race.started) return;
    race.time += dt; stepNo += 1;
    course.exitGate.open = race.passedGate < Math.floor(gateTarget(race.time) + 1e-9);
    if (course.exitGate.open && race.passedGate === lastPassed) jamFor += dt; else jamFor = 0;
    if (jamFor > 0.6 + dt) jamFor = 0; // 한 번 흔들고 다시 센다
    lastPassed = race.passedGate;
    //  2026-12-15: 출구가 닫혀 있으면 0.45초마다 출구 위 더미 전체를 한꺼번에 강하게 튕긴다(쌓인 무게와 관계없이)
    let pulse = false;
    if (!course.exitGate.open) { closedPulse += dt; if (closedPulse >= 0.45) { closedPulse = 0; pulse = true; } } else closedPulse = 0;
    for (const s of course.spinners) s.angle += s.omega * dt;
    const m = live.length;
    const maxV = 1100, maxV2 = maxV * maxV, damp = 0.9995;
    for (let i = 0; i < m; i += 1) {
      const b = live[i];
      b.vy += G * dt; b.vx *= damp; b.vy *= damp;
      const sp2 = b.vx * b.vx + b.vy * b.vy; if (sp2 > maxV2) { const k = maxV / Math.sqrt(sp2); b.vx *= k; b.vy *= k; }
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    if (m <= 500 || (stepNo & 1) === 0) {
      head.fill(-1);
      if (next.length < m) next = new Int32Array(m * 2);
      for (let i = 0; i < m; i += 1) {
        const b = live[i]; let cx = (b.x / CELL) | 0, cy = (b.y / CELL) | 0;
        cx = cx < 0 ? 0 : cx >= COLS ? COLS - 1 : cx; cy = cy < 0 ? 0 : cy >= ROWS ? ROWS - 1 : cy;
        b.cx = cx; b.cy = cy; const k = cy * COLS + cx; next[i] = head[k]; head[k] = i;
      }
      for (let i = 0; i < m; i += 1) {
        const b = live[i];
        for (let oy = -1; oy <= 1; oy += 1) {
          const yy = b.cy + oy; if (yy < 0 || yy >= ROWS) continue;
          for (let ox = -1; ox <= 1; ox += 1) {
            const xx = b.cx + ox; if (xx < 0 || xx >= COLS) continue;
            for (let j = head[yy * COLS + xx]; j !== -1; j = next[j]) {
              if (j <= i) continue;
              const o = live[j];
              let nx = b.x - o.x, ny = b.y - o.y; const min = b.r + o.r; const d2 = nx * nx + ny * ny;
              if (d2 >= min * min || d2 === 0) continue;
              const d = Math.sqrt(d2); nx /= d; ny /= d; const push = (min - d) / 2;
              b.x += nx * push; b.y += ny * push; o.x -= nx * push; o.y -= ny * push;
              const vn = (b.vx - o.vx) * nx + (b.vy - o.vy) * ny;
              if (vn < 0) { const jj = -0.8 * vn; b.vx += jj * nx; b.vy += jj * ny; o.vx -= jj * nx; o.vy -= jj * ny; }
            }
          }
        }
      }
    }
    for (const sp of course.spinners) { sp.hx = Math.cos(sp.angle) * sp.len / 2; sp.hy = Math.sin(sp.angle) * sp.len / 2; sp.reach2 = (sp.len / 2 + 16) ** 2; }
    let removed = false;
    for (let i = 0; i < m; i += 1) {
      const b = live[i];
      for (const s of course.segs) {
        if (b.y < s.minY || b.y > s.maxY) continue;
        if ((s.startGate || s.exitGate) && s.open) continue;
        collideSegment(b, s.ax, s.ay, s.bx, s.by, s.rest, 0, 0);
      }
      const band = course.bands.get(Math.floor(b.y / 64) * 16 + Math.floor(b.x / 64));
      if (band) for (let ci = 0; ci < band.length; ci += 1) collideCircle(b, band[ci]);
      for (const s of course.spinners) {
        const rx = b.x - s.cx, ry = b.y - s.cy; if (rx * rx + ry * ry > s.reach2) continue;
        collideSegment(b, s.cx - s.hx, s.cy - s.hy, s.cx + s.hx, s.cy + s.hy, s.rest, -s.omega * ry, s.omega * rx);
      }
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.4; }
      if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.4; }
      // 닫힌 출구 문: 공이 많이 눌러도 새지 않게 구멍 위로 되돌린다
      //  또 공이 아주 많으면 서로 밀어 V자 바닥 선을 뚫을 수 있어, 구멍 밖으로 문 높이를 넘은 공은 비탈 위로 되돌린다.
      if (!b.passed && b.y > course.gateY - b.r) {
        const off = Math.abs(b.x - W / 2);
        const inHole = off < course.hole / 2;
        if (!inHole || !course.exitGate.open) {
          const half = W / 2 - course.hole / 2;
          const k = inHole ? 0 : Math.min(1, (off - course.hole / 2) / half);
          b.y = course.gateY - b.r - 150 * k; if (b.vy > 0) b.vy = -b.vy * 0.2;
        }
      }
      if (pulse && !b.passed && b.y > course.gateY - 220 && Math.abs(b.x - W / 2) < 260) {
        b.vy = -(650 + rand() * 300 + (b.y - (course.gateY - 220)) * 1.5); b.vx += (rand() - 0.5) * 200;
      }
      //  2026-12-15: 출구가 닫혀 있으면 문 바로 위 공을 위로 튕겨 계속 들썩이게 한다(멈춰 쌓이지 않게)
      if (!b.passed && !course.exitGate.open && b.y > course.gateY - b.r - 6 && Math.abs(b.x - W / 2) < course.hole / 2 + 30) {
        b.vy = -(Math.max(380, Math.abs(b.vy) * 0.9) + rand() * 160); b.vx += (rand() - 0.5) * 120;
      }
      // 문이 열렸는데 0.6초 넘게 아무도 못 나가면(구멍 위 아치 막힘) 구멍 근처 공을 흔든다
      if (jamFor > 0.6 && !b.passed && b.y > course.gateY - 70 && Math.abs(b.x - W / 2) < 90) { b.vx += (rand() - 0.5) * 220; b.vy -= rand() * 180; }
      // 출구 문을 지난 공 수(일정표 비교용)
      if (!b.passed && b.y > course.gateY + b.r && Math.abs(b.x - W / 2) < course.hole / 2 + 2) { b.passed = true; race.passedGate += 1; }
      // 끼임 방지(통 안에서 문 앞 대기는 제외: 문이 닫혀 멈춘 건 정상)
      const waitingAtGate = b.y > course.gateY - 160 && !b.passed && !course.exitGate.open;
      if (!waitingAtGate && (Math.abs(b.vx) + Math.abs(b.vy) < 25)) b.still += dt; else b.still = 0;
      if (b.still > 1.5) { b.vx += (rand() - 0.5) * 260; b.vy -= 160; b.still = 0; }
      if (b.y > course.goalY) { b.done = true; race.finished.push(b); removed = true; }
    }
    if (removed) live = live.filter((b) => !b.done);
    race.live = live;
  };
  race.live = live;
  race.done = () => race.finished.length === n;
  return race;
}
