/**
 * The pictures. Plain canvas drawing with no Foundry code, so the preview page runs exactly the same thing.
 * Every effect is { length, draw(ctx, t, p) } with t in milliseconds.
 * p: { from: {x,y,r}, to: {x,y,r}, seed, power, radius, targets, calm }
 */
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + ((b - a) * k);
const span = (t, a, b) => clamp((t - a) / (b - a));
const out = k => 1 - ((1 - k) ** 3);
const inn = k => k ** 3;

/** The same seed gives the same sparks on every player's screen. */
export function random(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function glow(ctx, x, y, r, rgb, a) {
  if ( (a <= 0) || (r <= 0) ) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.4, `rgba(${rgb},${a * 0.4})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** A line that is thick in the middle and sharp at both ends. pts: [x, y][] */
function sliver(ctx, pts, width, color) {
  if ( pts.length < 2 ) return;
  const left = [];
  const right = [];
  for ( let i = 0; i < pts.length; i++ ) {
    const [ax, ay] = pts[Math.max(0, i - 1)];
    const [bx, by] = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const w = width * (Math.sin((i / (pts.length - 1)) * Math.PI) ** 0.8) / 2;
    const nx = (-(by - ay) / len) * w;
    const ny = ((bx - ax) / len) * w;
    left.push([pts[i][0] + nx, pts[i][1] + ny]);
    right.push([pts[i][0] - nx, pts[i][1] - ny]);
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  left.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  right.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath();
  ctx.fill();
}

function sparks(ctx, t, { x, y, r, angle, spread, count, seed, rgb, speed = 1, life = 380 }) {
  if ( (t < 0) || (t > life) ) return;
  const rnd = random(seed);
  ctx.lineCap = "round";
  for ( let i = 0; i < count; i++ ) {
    const a = angle + ((rnd() - 0.5) * spread);
    const v = r * (0.8 + (rnd() * 2.2)) * speed;
    const mine = life * (0.45 + (rnd() * 0.55));
    const k = t / mine;
    if ( k >= 1 ) continue;
    const d = v * out(k);
    const d0 = v * out(Math.max(0, k - 0.12));
    const fall = r * 0.35 * k * k;
    ctx.strokeStyle = `rgba(${rgb},${1 - k})`;
    ctx.lineWidth = Math.max(0.8, r * 0.05 * (1 - k));
    ctx.beginPath();
    ctx.moveTo(x + (Math.cos(a) * d0), y + (Math.sin(a) * d0) + fall);
    ctx.lineTo(x + (Math.cos(a) * d), y + (Math.sin(a) * d) + fall);
    ctx.stroke();
  }
}

/** Jagged electricity between two points. */
function bolt(ctx, x1, y1, x2, y2, rnd, jag, width, rgb, a) {
  const n = 7;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = -(y2 - y1) / len;
  const ny = (x2 - x1) / len;
  const pts = [];
  for ( let i = 0; i <= n; i++ ) {
    const j = ((i === 0) || (i === n)) ? 0 : (rnd() - 0.5) * jag;
    pts.push([lerp(x1, x2, i / n) + (nx * j), lerp(y1, y2, i / n) + (ny * j)]);
  }
  ctx.lineJoin = ctx.lineCap = "round";
  for ( const [w, c] of [[width * 4, `rgba(${rgb},${a * 0.25})`], [width, `rgba(235,248,255,${a})`]] ) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }
}

const cellCache = new Map();
/** Hexagon centers that tile a bubble of radius 1. */
function cells() {
  if ( cellCache.has(1) ) return cellCache.get(1);
  const s = 0.17;
  const list = [];
  for ( let q = -8; q <= 8; q++ ) for ( let w = -8; w <= 8; w++ ) {
    const x = s * Math.sqrt(3) * (q + (w / 2));
    const y = s * 1.5 * w;
    if ( Math.hypot(x, y) < 1.02 ) list.push([x, y]);
  }
  cellCache.set(1, list);
  return list;
}
function hex(ctx, x, y, s, turn = 0) {
  ctx.beginPath();
  for ( let i = 0; i < 6; i++ ) {
    const a = turn + (Math.PI / 6) + ((i * Math.PI) / 3);
    ctx[i ? "lineTo" : "moveTo"](x + (Math.cos(a) * s), y + (Math.sin(a) * s));
  }
  ctx.closePath();
}

/**
 * A small spray of blood that lands and dries up. Drops fly out, hit the floor, and fade.
 * throws: [{ wait, angle, spread, count, far }]
 */
function blood(ctx, t, { x, y, r, seed, throws }) {
  ctx.globalCompositeOperation = "source-over";
  throws.forEach(({ wait, angle, spread, count, far }, n) => {
    const s = t - wait;
    if ( s <= 0 ) return;
    const rnd = random(seed + 555 + (n * 77));
    for ( let i = 0; i < count; i++ ) {
      const a = angle + ((rnd() + rnd() - 1) * spread);
      const d = r * far * (0.25 + (rnd() ** 1.6));
      const size = r * (0.03 + ((rnd() ** 3) * 0.13));
      const flight = 110 + (rnd() * 150);
      const shade = 95 + Math.floor(rnd() * 60);
      const odd = rnd();
      const k = clamp(s / flight);
      const dry = 1 - span(s, 750 + (odd * 250), 1500);
      if ( dry <= 0 ) continue;
      const e = out(k);
      const px = x + (Math.cos(a) * d * e);
      const py = y + (Math.sin(a) * d * e);
      ctx.fillStyle = `rgba(${shade},${Math.round(shade * 0.06)},${Math.round(shade * 0.09)},${0.92 * dry})`;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.beginPath();
      if ( k < 1 ) {
        // In the air: a streak
        const tail = size * lerp(7, 2, k);
        ctx.moveTo(size, 0);
        ctx.quadraticCurveTo(0, size, -tail, 0);
        ctx.quadraticCurveTo(0, -size, size, 0);
      } else {
        // On the floor: a drop stretched the way it was going, with a dot ahead of it
        ctx.ellipse(0, 0, size * (1.25 + (odd * 0.8)), size * 0.85, 0, 0, TAU);
        ctx.ellipse(size * (2.1 + odd), size * (odd - 0.5), size * 0.3, size * 0.25, 0, 0, TAU);
      }
      ctx.fill();
      ctx.restore();
    }
  });
}

const facing = p => Math.atan2(p.to.y - p.from.y, p.to.x - p.from.x);
const SILVER = "190,215,255";
const PULSE = "80,175,255";

/* ---------------------------------------------- */

const blade = {
  length: 1700,
  draw(ctx, t, p) {
    const { x, y, r } = p.to;
    const dir = facing(p);
    const flip = (p.seed % 2) ? 1 : -1;
    const R = r * 1.55;
    // A curved cut across the target, drawn as a crescent that chases its own tip
    const at = u => {
      const a = lerp(-1.15, 1.15, u) * flip;
      const cx = x - (Math.cos(dir) * R * 0.55);
      const cy = y - (Math.sin(dir) * R * 0.55);
      return [cx + (Math.cos(dir + a) * R), cy + (Math.sin(dir + a) * R)];
    };
    const head = out(span(t, 0, 130));
    const tail = inn(span(t, 70, 330));
    const fade = 1 - span(t, 170, 420);
    if ( p.blood ) {
      const [wx, wy] = at(0.62);
      const way = dir + (flip * 1.15);
      blood(ctx, t, { x: lerp(x, wx, 0.6), y: lerp(y, wy, 0.6), r, seed: p.seed, throws: [
        { wait: 85, angle: way, spread: 0.55, count: p.critical ? 30 : 15, far: p.critical ? 2.5 : 1.9 },
        { wait: 95, angle: dir, spread: 1.3, count: p.critical ? 14 : 7, far: 1.4 }
      ] });
    }
    ctx.globalCompositeOperation = "lighter";
    if ( (head > tail) && (fade > 0) ) {
      const pts = [];
      for ( let i = 0; i <= 30; i++ ) pts.push(at(lerp(tail, head, i / 30)));
      const big = p.critical ? 1.5 : 1;
      sliver(ctx, pts, r * 0.62 * big, `rgba(${SILVER},${0.16 * fade})`);
      sliver(ctx, pts, r * 0.3 * big, `rgba(${SILVER},${0.45 * fade})`);
      sliver(ctx, pts, r * 0.11 * big, `rgba(255,255,255,${fade})`);
      const [hx, hy] = at(head);
      glow(ctx, hx, hy, r * 0.55, "255,255,255", 0.7 * (1 - span(t, 110, 220)));
    }
    // The mark it leaves: a hairline that lingers
    const line = span(t, 110, 150) * (1 - span(t, 260, 540));
    if ( line > 0 ) {
      const pts = [];
      for ( let i = 0; i <= 20; i++ ) pts.push(at(lerp(0.14, 0.86, i / 20)));
      sliver(ctx, pts, r * 0.06, `rgba(255,120,110,${line * 0.9})`);
    }
    glow(ctx, x, y, r * 1.3, "255,255,255", (p.calm ? 0.12 : 0.4) * (1 - span(t, 70, 210)) * span(t, 40, 80));
    const [ex, ey] = at(0.85);
    sparks(ctx, t - 90, { x: ex, y: ey, r, angle: dir + (flip * 1.35), spread: 1.1, count: p.critical ? 34 : 18, seed: p.seed, rgb: "255,240,215" });
  }
};

const whip = {
  length: 1950,
  draw(ctx, t, p) {
    const { from, to } = p;
    const dir = facing(p);
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const r = to.r;
    const flip = (p.seed % 2) ? 1 : -1;
    const reach = out(span(t, 0, 230));
    const back = inn(span(t, 330, 620));
    const nx = -Math.sin(dir) * flip;
    const ny = Math.cos(dir) * flip;
    const start = from.r * 0.7;
    // Loose at first, dead straight when it lands, slack again as it comes home
    const loose = (1 - span(t, 60, 235)) + (Math.sin(span(t, 330, 620) * Math.PI) * 0.45);
    const at = u => {
      const d = lerp(start, dist, u * reach * (1 - back));
      const wave = Math.sin((u * 7.5) - (t * 0.021)) * r * 0.95 * loose * Math.sin(Math.min(1, u * 1.3) * Math.PI * 0.62);
      const curl = Math.max(0, u - 0.8) * 5 * loose * r * 0.7;
      return [from.x + (Math.cos(dir) * d) + (nx * (wave + curl)), from.y + (Math.sin(dir) * d) + (ny * (wave + curl))];
    };
    if ( p.blood ) blood(ctx, t, { x: to.x, y: to.y, r, seed: p.seed, throws: [
      { wait: 228, angle: dir, spread: 0.8, count: p.critical ? 24 : 12, far: p.critical ? 2.2 : 1.7 },
      // A little more comes back with the whip
      { wait: 345, angle: dir + Math.PI, spread: 0.5, count: p.critical ? 12 : 6, far: 1.6 }
    ] });
    ctx.globalCompositeOperation = "source-over";
    const alpha = 1 - span(t, 560, 640);
    if ( alpha > 0 ) {
      const pts = [];
      for ( let i = 0; i <= 60; i++ ) pts.push(at(i / 60));
      ctx.lineJoin = ctx.lineCap = "round";
      const trace = (w, c) => {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.stroke();
      };
      trace(r * 0.34, `rgba(${SILVER},${0.16 * alpha})`);
      trace(r * 0.17, `rgba(38,46,60,${0.95 * alpha})`);
      trace(r * 0.1, `rgba(214,226,242,${alpha})`);
      // Linked blade segments
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      for ( let i = 3; i < 60; i += 3 ) {
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i + 1];
        const a = Math.atan2(by - ay, bx - ax);
        const w = r * 0.14 * (1 - (i / 95));
        ctx.save();
        ctx.translate(pts[i][0], pts[i][1]);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(w * 1.5, 0); ctx.lineTo(-w * 0.6, w); ctx.lineTo(-w * 0.2, 0); ctx.lineTo(-w * 0.6, -w);
        ctx.fill();
        ctx.restore();
      }
    }
    // The crack
    ctx.globalCompositeOperation = "lighter";
    const hit = t - 225;
    if ( hit > 0 ) {
      const k = span(hit, 0, 190);
      glow(ctx, to.x, to.y, r * 1.2, "255,255,255", (p.calm ? 0.2 : 0.75) * (1 - k));
      ctx.strokeStyle = `rgba(230,240,255,${(1 - k) * 0.9})`;
      ctx.lineWidth = r * 0.07 * (1 - k);
      ctx.beginPath();
      ctx.arc(to.x, to.y, r * (0.25 + (out(k) * 1.1)), 0, TAU);
      ctx.stroke();
      sparks(ctx, hit, { x: to.x, y: to.y, r, angle: dir, spread: 2.2, count: p.critical ? 32 : 18, seed: p.seed, rgb: "255,244,220" });
    }
  }
};

/** The bubble itself. tint is an "r,g,b" string. */
function bubble(ctx, x, y, R, tint, a) {
  const g = ctx.createRadialGradient(x, y, R * 0.55, x, y, R);
  g.addColorStop(0, `rgba(${tint},0)`);
  g.addColorStop(0.75, `rgba(${tint},${0.12 * a})`);
  g.addColorStop(0.96, `rgba(${tint},${0.6 * a})`);
  g.addColorStop(1, `rgba(${tint},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fill();
}

const shield = {
  length: 720,
  draw(ctx, t, p) {
    const { x, y, r } = p.to;
    const R = r * 1.38;
    const side = facing(p) + Math.PI;
    const ix = Math.cos(side) * 0.94;
    const iy = Math.sin(side) * 0.94;
    const rise = span(t, 0, 50);
    const fade = 1 - span(t, 260, 700);
    ctx.globalCompositeOperation = "lighter";
    bubble(ctx, x, y, R, PULSE, rise * fade);
    // Hexagons light up in a wave that starts where it was struck
    const front = out(span(t, 0, 430)) * 2.1;
    for ( const [cx, cy] of cells() ) {
      const d = Math.hypot(cx - ix, cy - iy);
      const wave = Math.exp(-(((d - front) / 0.2) ** 2));
      const near = Math.exp(-((d / 0.5) ** 2)) * (1 - span(t, 60, 420));
      const a = (wave * 0.75 * (1 - (d / 2.6)) + near) * fade;
      if ( a < 0.02 ) continue;
      hex(ctx, x + (cx * R), y + (cy * R), R * 0.155);
      ctx.fillStyle = `rgba(${PULSE},${a * 0.4})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(190,232,255,${a})`;
      ctx.lineWidth = Math.max(0.8, R * 0.012);
      ctx.stroke();
    }
    const hx = x + (ix * R);
    const hy = y + (iy * R);
    glow(ctx, hx, hy, r * 0.95, "200,235,255", (p.calm ? 0.35 : 0.95) * (1 - span(t, 20, 260)));
    const rnd = random(p.seed + Math.floor(t / 45));
    if ( t < 320 ) for ( let i = 0; i < 3; i++ ) {
      const a = side + ((rnd() - 0.5) * 1.8);
      bolt(ctx, hx, hy, x + (Math.cos(a) * R), y + (Math.sin(a) * R), rnd, R * 0.2, r * 0.03, PULSE, 0.85 * (1 - span(t, 120, 320)));
    }
    sparks(ctx, t, { x: hx, y: hy, r, angle: side, spread: 1.9, count: 14, seed: p.seed, rgb: "170,222,255", speed: 0.7 });
  }
};

const overheat = {
  length: 1500,
  draw(ctx, t, p) {
    const { x, y, r } = p.to;
    const R = r * 1.38;
    const POP = 430;
    ctx.globalCompositeOperation = "lighter";
    if ( t < POP ) {
      const k = t / POP;
      const flick = p.calm ? 0.85 : 0.6 + (0.4 * Math.sin(t * 0.09));
      const tint = [lerp(80, 255, k), lerp(175, 60, k), lerp(255, 25, k)].map(Math.round).join(",");
      const swell = R * (1 + (inn(k) * 0.12));
      bubble(ctx, x, y, swell, tint, 1.25 * flick);
      bubble(ctx, x, y, swell, tint, 0.8 * k);
      for ( const [cx, cy] of cells() ) {
        const rnd = random(p.seed + Math.round((cx * 991) + (cy * 7919)));
        const a = clamp((k * 1.6) - (rnd() * 0.9)) * flick;
        if ( a <= 0.02 ) continue;
        hex(ctx, x + (cx * swell), y + (cy * swell), swell * 0.155);
        ctx.fillStyle = `rgba(${tint},${a * 0.32})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(255,${Math.round(lerp(210, 150, k))},${Math.round(lerp(255, 90, k))},${a * 0.8})`;
        ctx.lineWidth = Math.max(0.8, R * 0.014);
        ctx.stroke();
      }
      const rnd = random(p.seed + Math.floor(t / 60));
      for ( let i = 0; i < 4; i++ ) {
        const a = rnd() * TAU;
        const b = a + 0.5 + (rnd() * 1.2);
        bolt(ctx, x + (Math.cos(a) * swell), y + (Math.sin(a) * swell), x + (Math.cos(b) * swell), y + (Math.sin(b) * swell), rnd, R * 0.25, r * 0.03, tint, k * 0.8);
      }
      return;
    }
    // Shatter
    const s = t - POP;
    glow(ctx, x, y, R * 1.7, "255,150,90", (p.calm ? 0.25 : 0.9) * (1 - span(s, 0, 200)));
    const ring = span(s, 0, 380);
    if ( ring < 1 ) {
      ctx.strokeStyle = `rgba(255,150,90,${(1 - ring) * 0.85})`;
      ctx.lineWidth = R * 0.07 * (1 - ring);
      ctx.beginPath();
      ctx.arc(x, y, R * (1 + (out(ring) * 0.85)), 0, TAU);
      ctx.stroke();
    }
    const rnd = random(p.seed);
    for ( const [cx, cy] of cells() ) {
      const speed = 0.35 + (rnd() * 1.15);
      const spin = (rnd() - 0.5) * 9;
      const life = 480 + (rnd() * 520);
      const k = s / life;
      if ( k >= 1 ) continue;
      const a = Math.atan2(cy, cx) + ((rnd() - 0.5) * 0.5);
      const d = R * speed * out(k);
      const heat = Math.round(lerp(150, 40, k));
      hex(ctx, x + (cx * R) + (Math.cos(a) * d), y + (cy * R) + (Math.sin(a) * d) + (R * 0.3 * k * k), R * 0.15 * (1 - (k * 0.65)), spin * k);
      ctx.fillStyle = `rgba(255,${heat},${Math.round(heat * 0.45)},${(1 - k) * 0.5})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,${heat + 70},${heat},${1 - k})`;
      ctx.lineWidth = Math.max(0.7, R * 0.013);
      ctx.stroke();
    }
    // Steam off the generator
    ctx.globalCompositeOperation = "source-over";
    for ( let i = 0; i < 7; i++ ) {
      const wait = rnd() * 260;
      const k = span(s, 120 + wait, 780 + wait);
      const dx = (rnd() - 0.5) * r * 1.1;
      if ( (k <= 0) || (k >= 1) ) continue;
      glow(ctx, x + dx, y - (r * 1.3 * k), r * (0.3 + (k * 0.5)), "205,205,210", 0.28 * Math.sin(k * Math.PI));
    }
  }
};

const emp = {
  length: 1900,
  draw(ctx, t, p) {
    const { x, y } = p.to;
    const r = p.to.r;
    const R = p.radius;
    // The lights dip for a moment
    const dip = Math.sin(span(t, 90, 900) * Math.PI) * 0.42;
    if ( dip > 0 ) {
      ctx.globalCompositeOperation = "source-over";
      const g = ctx.createRadialGradient(x, y, 0, x, y, R * 1.35);
      g.addColorStop(0, `rgba(4,8,22,${dip})`);
      g.addColorStop(0.7, `rgba(4,8,22,${dip * 0.8})`);
      g.addColorStop(1, "rgba(4,8,22,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, R * 1.35, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "lighter";
    // It pulls in, then goes off
    const pull = span(t, 0, 110);
    if ( pull < 1 ) glow(ctx, x, y, r * lerp(2.2, 0.4, pull), "150,205,255", pull * 0.9);
    glow(ctx, x, y, r * 3, "215,238,255", (p.calm ? 0.25 : 1) * span(t, 100, 125) * (1 - span(t, 130, 420)));
    for ( const [begin, size] of [[110, 1], [210, 0.62]] ) {
      const k = span(t, begin, begin + 560);
      if ( (k <= 0) || (k >= 1) ) continue;
      const rr = R * out(k);
      const a = (1 - (k ** 2)) * size;
      const g = ctx.createRadialGradient(x, y, Math.max(0, rr * 0.72), x, y, rr);
      g.addColorStop(0, "rgba(90,165,255,0)");
      g.addColorStop(1, `rgba(120,195,255,${a * 0.4})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, TAU);
      ctx.fill();
      const rnd = random(p.seed + Math.floor(t / 40) + begin);
      const n = 26;
      const edge = [];
      for ( let i = 0; i < n * 2; i++ ) {
        const q = (i / (n * 2)) * TAU;
        const wob = rr + ((rnd() - 0.5) * r * 0.5);
        edge.push([x + (Math.cos(q) * wob), y + (Math.sin(q) * wob)]);
      }
      ctx.lineJoin = "round";
      for ( const [w, c] of [[r * 0.24, `rgba(${PULSE},${a * 0.3})`], [r * 0.055, `rgba(235,248,255,${a})`]] ) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        edge.forEach(([ex, ey], i) => i ? ctx.lineTo(ex, ey) : ctx.moveTo(ex, ey));
        ctx.closePath();
        ctx.stroke();
      }
    }
    // Dead gear spits sparks on everyone it caught
    (p.targets ?? []).forEach((target, n) => {
      const begin = 130 + (560 * clamp(Math.hypot(target.x - x, target.y - y) / R) * 0.5);
      const s = t - begin;
      if ( (s < 0) || (s > 1150) ) return;
      const rnd = random(p.seed + (n * 97) + Math.floor(t / 55));
      const on = p.calm || (rnd() > (0.2 + (0.55 * (s / 1150))));
      const a = 1 - (s / 1150);
      if ( on ) for ( let i = 0; i < 4; i++ ) {
        const q = rnd() * TAU;
        const w = q + 0.9 + (rnd() * 2.2);
        bolt(ctx, target.x + (Math.cos(q) * target.r * 0.95), target.y + (Math.sin(q) * target.r * 0.95),
          target.x + (Math.cos(w) * target.r * 0.95), target.y + (Math.sin(w) * target.r * 0.95), rnd, target.r * 0.55, target.r * 0.035, PULSE, a);
      }
      for ( const wait of [0, 330, 640] ) sparks(ctx, s - wait, {
        x: target.x, y: target.y, r: target.r, angle: -Math.PI / 2, spread: 3.4, count: 9, seed: p.seed + (n * 31) + wait, rgb: "185,228,255", speed: 0.75, life: 460
      });
    });
  }
};

export const EFFECTS = { blade, whip, shield, overheat, emp };

/** When the blow actually lands, so a shield can answer it at the right moment. */
export const LANDS = { blade: 90, whip: 225 };
