/** The sounds, made from scratch with Web Audio. Nothing to download and nobody else's recordings. */

const noiseCache = new WeakMap();
function noise(ctx) {
  if ( noiseCache.has(ctx) ) return noiseCache.get(ctx);
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for ( let i = 0; i < data.length; i++ ) data[i] = (Math.random() * 2) - 1;
  noiseCache.set(ctx, buffer);
  return buffer;
}

/** Small helpers bound to one sound at one moment. */
function kit(ctx, dest, at) {
  const env = (points) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    for ( const [t, v, how] of points ) {
      const value = Math.max(0.0001, v);
      if ( how === "set" ) g.gain.setValueAtTime(value, at + t);
      else g.gain.exponentialRampToValueAtTime(value, at + t);
    }
    g.connect(dest);
    return g;
  };
  const sweep = (param, points) => points.forEach(([t, v], i) => i
    ? param.exponentialRampToValueAtTime(v, at + t) : param.setValueAtTime(v, at + t));
  return {
    tone(type, freq, points, start = 0, stop = 1) {
      const o = ctx.createOscillator();
      o.type = type;
      sweep(o.frequency, Array.isArray(freq) ? freq : [[start, freq]]);
      o.connect(env(points));
      o.start(at + start);
      o.stop(at + stop);
      return o;
    },
    hiss(kind, freq, q, points, start = 0, stop = 1) {
      const s = ctx.createBufferSource();
      s.buffer = noise(ctx);
      s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = kind;
      f.Q.value = q;
      sweep(f.frequency, Array.isArray(freq) ? freq : [[start, freq]]);
      s.connect(f).connect(env(points));
      s.start(at + start, Math.random());
      s.stop(at + stop);
    },
    /** Steel being dragged: noise forced through a crowd of narrow, uneven bands. No band is a clean note. */
    scrape(low, high, count, q, points, start, stop, slide = 0.9) {
      const s = ctx.createBufferSource();
      s.buffer = noise(ctx);
      s.loop = true;
      const g = env(points);
      for ( let i = 0; i < count; i++ ) {
        const spread = (i + (((i * 0.618) % 1) * 0.9)) / count;
        const f = low * ((high / low) ** spread);
        const b = ctx.createBiquadFilter();
        b.type = "bandpass";
        b.Q.value = q * (0.7 + (((i * 0.37) % 1) * 0.6));
        b.frequency.setValueAtTime(f, at + start);
        b.frequency.exponentialRampToValueAtTime(f * slide, at + stop);
        const a = ctx.createGain();
        a.gain.value = Math.sqrt(q) * (1 - (spread * 0.35)) / Math.sqrt(count);
        s.connect(b).connect(a).connect(g);
      }
      s.start(at + start, Math.random());
      s.stop(at + stop);
    },
    /** Energy spitting off the blade: hundreds of tiny random pops that thin out. */
    crackle(start, length, perSecond, level, low, high) {
      const n = Math.ceil(ctx.sampleRate * length);
      const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buffer.getChannelData(0);
      let e = 0;
      let sign = 1;
      for ( let i = 0; i < n; i++ ) {
        const left = 1 - (i / n);
        if ( Math.random() < ((perSecond * left * left) / ctx.sampleRate) ) {
          e = (0.25 + (Math.random() ** 3)) * Math.sqrt(left);
          sign = -sign;
        }
        d[i] = e * sign * (0.35 + (Math.random() * 0.65));
        e *= 0.985;
      }
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = low;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = high;
      const g = ctx.createGain();
      g.gain.value = level * 2;
      s.connect(hp).connect(lp).connect(g).connect(dest);
      s.start(at + start);
    },
    /** Meat on a hot plate: hiss that flutters and sinks. */
    sizzle(start, length, level, freq) {
      const n = Math.ceil(ctx.sampleRate * length);
      const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buffer.getChannelData(0);
      let flutter = 0.6;
      let aim = 0.6;
      for ( let i = 0; i < n; i++ ) {
        if ( !(i % 190) ) aim = 0.12 + (Math.random() * 0.88);
        flutter += (aim - flutter) * 0.012;
        d[i] = ((Math.random() * 2) - 1) * flutter * ((1 - (i / n)) ** 1.7) * Math.min(1, i / 300);
      }
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 0.55;
      f.frequency.setValueAtTime(freq, at + start);
      f.frequency.exponentialRampToValueAtTime(freq * 0.45, at + start + length);
      const g = ctx.createGain();
      g.gain.value = level * 1.6;
      s.connect(f).connect(g).connect(dest);
      s.start(at + start);
    },
    /** Wet flesh: thick noise through a throat that keeps opening and closing. */
    flesh(start, length, level, gulps) {
      const s = ctx.createBufferSource();
      s.buffer = noise(ctx);
      s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at + start);
      f.frequency.setValueAtTime(1500, at + start);
      const step = length / gulps;
      for ( let i = 0; i < gulps; i++ ) {
        const t = at + start + (step * i) + (i ? (Math.random() - 0.5) * step * 0.5 : 0);
        const v = level * 1.35 * ((1 - (i / gulps)) ** 0.9) * (0.6 + (Math.random() * 0.4));
        g.gain.linearRampToValueAtTime(Math.max(0.0002, v), t + 0.004);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v * 0.12), t + (step * 0.8));
        f.frequency.linearRampToValueAtTime(650 + (Math.random() * 750), t + 0.006);
        f.frequency.exponentialRampToValueAtTime(170 + (Math.random() * 130), t + (step * 0.8));
      }
      g.gain.linearRampToValueAtTime(0, at + start + length + (step * 0.6));
      s.connect(f).connect(g).connect(dest);
      s.start(at + start, Math.random());
      s.stop(at + start + length + step);
    },
    /** The low electric throb of the weapon. */
    hum(freq, start, stop, level) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 4;
      f.frequency.setValueAtTime(950, at + start);
      f.frequency.exponentialRampToValueAtTime(150, at + stop);
      level *= 0.5;
      const g = env([[start, 0.0001, "set"], [start + 0.012, level], [start + ((stop - start) * 0.45), level * 0.5], [stop, 0.0001]]);
      f.connect(g);
      for ( const d of [1, 1.031, 1.5, 2.02] ) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(freq * d, at + start);
        o.frequency.exponentialRampToValueAtTime(freq * d * 0.72, at + stop);
        const a = ctx.createGain();
        a.gain.value = 0.4;
        o.connect(a).connect(f);
        o.start(at + start);
        o.stop(at + stop);
      }
    },
    /** The impact itself, felt more than heard. */
    slam(start, from, to, length, amount, knock = 1) {
      const level = amount * 0.42;
      // A knock higher up, so small speakers still carry the weight
      this.tone("triangle", [[start, from * 3.2], [start + (length * 0.3), to * 3.4]], [[start, 0.0001, "set"], [start + 0.002, Math.max(0.0002, amount * 0.55 * knock)], [start + (length * 0.42), 0.0001]], start, start + (length * 0.45));
      this.tone("sine", [[start, from], [start + (length * 0.55), to]], [[start, 0.0001, "set"], [start + 0.004, level], [start + (length * 0.4), level * 0.45], [start + length, 0.0001]], start, start + length + 0.02);
      this.hiss("lowpass", [[start, 900], [start + 0.09, 160]], 0.8, [[start, 0.0001, "set"], [start + 0.002, level * 1.3], [start + 0.1, 0.001]], start, start + 0.11);
    },
    /** Something tearing: low noise chopped into uneven bursts. */
    tear(freq, q, level, start, stop, bursts) {
      const pts = [[start, 0.0001, "set"]];
      for ( let i = 0; i < bursts; i++ ) {
        const t = start + 0.002 + (((stop - start) * i) / bursts);
        const v = level * (1 - (i / bursts)) * (0.55 + (((i * 0.71) % 1) * 0.45));
        pts.push([t, v], [t + (((stop - start) / bursts) * 0.7), v * 0.18]);
      }
      pts.push([stop, 0.0001]);
      this.hiss("bandpass", freq, q, pts, start, stop + 0.01);
    },
    buzz(freq, cut, points, stop) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 3;
      sweep(f.frequency, cut);
      const g = env(points);
      f.connect(g);
      for ( const d of [1, 1.007, 1.5] ) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        sweep(o.frequency, freq.map(([t, v]) => [t, v * d]));
        o.connect(f);
        o.start(at);
        o.stop(at + stop);
      }
    }
  };
}

const SOUNDS = {
  // Blade A: the energy is loudest. It burns its way in and keeps spitting
  "blade.a"(k) {
    k.hum(74, 0, 0.75, 0.5);
    // The slash: air pulled ahead of the edge, then one long stroke that falls as it goes through
    k.hiss("bandpass", [[0, 700], [0.083, 4600]], 1.3, [[0.03, 0.12], [0.078, 1.43], [0.1, 0.001]], 0, 0.11);
    k.hiss("bandpass", [[0.078, 4600], [0.248, 850]], 1, [[0.078, 0.0001, "set"], [0.081, 2.6], [0.138, 1.56], [0.248, 0.001]], 0.078, 0.260);
    k.tear(1500, 0.9, 1.17, 0.09, 0.226, 7);
    k.slam(0.084, 105, 40, 0.24, 0.75, 0.15);
    k.flesh(0.1, 0.26, 0.75, 4);
    k.sizzle(0.09, 0.72, 0.95, 2900);
    k.crackle(0.085, 0.8, 330, 1.15, 420, 4200);
  },
  // The same, with more edge
  "blade.a2"(k) {
    k.hum(74, 0, 0.75, 0.5);
    // The slash: air pulled ahead of the edge, then one long stroke that falls as it goes through
    k.hiss("bandpass", [[0, 700], [0.083, 6200]], 1.3, [[0.03, 0.12], [0.078, 2.09], [0.1, 0.001]], 0, 0.11);
    k.hiss("bandpass", [[0.078, 6200], [0.298, 850]], 1, [[0.078, 0.0001, "set"], [0.081, 3.8], [0.155, 2.28], [0.298, 0.001]], 0.078, 0.310);
    k.tear(1500, 0.9, 1.71, 0.09, 0.266, 7);
    k.slam(0.084, 105, 40, 0.22, 0.5, 0.15);
    k.flesh(0.1, 0.26, 0.75, 4);
    k.sizzle(0.09, 0.72, 0.95, 2900);
    k.crackle(0.085, 0.8, 330, 1.15, 420, 4200);
  },
  // Whip A: the energy is loudest. It comes in buzzing, cracks, and burns
  "whip.a"(k) {
    k.hum(66, 0, 1, 0.42);
    k.crackle(0, 0.19, 420, 0.3, 700, 4800);
    // The lash winds up faster and faster
    k.hiss("bandpass", [[0, 260], [0.12, 700], [0.2, 3400]], 2.2, [[0.08, 0.19], [0.16, 0.45], [0.196, 0.75], [0.21, 0.001]], 0, 0.212);
    k.tone("sine", [[0.05, 180], [0.214, 950]], [[0.05, 0.0001, "set"], [0.19, 0.06], [0.208, 0.0001]], 0.05, 0.22);
    // The crack: the tip breaking the sound barrier, and the slap that comes back off the walls
    k.hiss("highpass", 1300, 0.7, [[0.2245, 0.0001, "set"], [0.2249, 5], [0.231, 1.40], [0.25, 0.001]], 0.2245, 0.26);
    k.tone("sine", [[0.2245, 3400], [0.236, 210]], [[0.2245, 0.0001, "set"], [0.2249, 2.75], [0.243, 0.0001]], 0.2245, 0.25);
    k.hiss("bandpass", 1700, 0.7, [[0.262, 0.0001, "set"], [0.2628, 1.50], [0.285, 0.06], [0.36, 0.001]], 0.262, 0.37);
    k.slam(0.226, 125, 42, 0.24, 0.6, 0.3);
    k.flesh(0.24, 0.26, 0.8, 4);
    k.sizzle(0.245, 0.85, 0.95, 2900);
    k.crackle(0.24, 0.95, 340, 1.15, 420, 4200);
  },
  // The same, with more snap
  "whip.a2"(k) {
    k.hum(66, 0, 1, 0.42);
    k.crackle(0, 0.19, 420, 0.3, 700, 4800);
    // The lash winds up faster and faster
    k.hiss("bandpass", [[0, 260], [0.12, 700], [0.2, 4800]], 2.2, [[0.08, 0.25], [0.16, 0.60], [0.196, 1.0], [0.21, 0.001]], 0, 0.212);
    k.tone("sine", [[0.05, 180], [0.214, 950]], [[0.05, 0.0001, "set"], [0.19, 0.06], [0.208, 0.0001]], 0.05, 0.22);
    // The crack: the tip breaking the sound barrier, and the slap that comes back off the walls
    k.hiss("highpass", 1300, 0.7, [[0.2245, 0.0001, "set"], [0.2249, 9], [0.231, 2.52], [0.25, 0.001]], 0.2245, 0.26);
    k.tone("sine", [[0.2245, 3400], [0.236, 210]], [[0.2245, 0.0001, "set"], [0.2249, 4.95], [0.243, 0.0001]], 0.2245, 0.25);
    k.hiss("bandpass", 1700, 0.7, [[0.262, 0.0001, "set"], [0.2628, 2.70], [0.285, 0.06], [0.36, 0.001]], 0.262, 0.37);
    k.slam(0.226, 125, 42, 0.24, 0.6, 0.3);
    k.flesh(0.24, 0.26, 0.8, 4);
    k.sizzle(0.245, 0.85, 0.95, 2900);
    k.crackle(0.24, 0.95, 340, 1.15, 420, 4200);
  },
  // A zap that sinks into a hum
  shield(k) {
    k.tone("sine", [[0, 190], [0.12, 62]], [[0.004, 0.8], [0.2, 0.001]], 0, 0.22);
    k.tone("sawtooth", [[0, 2400], [0.14, 260]], [[0.004, 0.22], [0.16, 0.001]], 0, 0.18);
    k.buzz([[0, 128], [0.6, 96]], [[0, 2600], [0.55, 260]], [[0.01, 0.26], [0.2, 0.17], [0.62, 0.001]], 0.65);
    [0.03, 0.07, 0.1, 0.16, 0.21, 0.29].forEach((t, i) => k.hiss("bandpass", 3200 + ((i % 3) * 1500), 3,
      [[t, 0.0001, "set"], [t + 0.003, 0.6 - (i * 0.07)], [t + 0.022, 0.001]], t, t + 0.03));
  },
  // It strains, breaks, and winds down
  overheat(k) {
    k.buzz([[0, 150], [0.42, 520]], [[0, 500], [0.42, 4200]], [[0.1, 0.12], [0.42, 0.24], [0.44, 0.001]], 0.46);
    [0, 0.14, 0.28].forEach(t => k.tone("square", 1250, [[t, 0.0001, "set"], [t + 0.005, 0.07], [t + 0.075, 0.06], [t + 0.085, 0.0001]], t, t + 0.09));
    k.hiss("highpass", 2400, 0.5, [[0.43, 0.0001, "set"], [0.434, 0.8], [0.52, 0.2], [0.85, 0.001]], 0.43, 0.87);
    k.tone("sine", [[0.43, 170], [0.62, 45]], [[0.43, 0.0001, "set"], [0.435, 0.8], [0.7, 0.001]], 0.43, 0.72);
    for ( let i = 0; i < 14; i++ ) {
      const t = 0.44 + (0.34 * ((i / 14) ** 1.4));
      const f = 2600 + ((i * 1777) % 5200);
      k.tone("sine", f, [[t, 0.0001, "set"], [t + 0.002, 0.075], [t + 0.12, 0.0001]], t, t + 0.13);
    }
    k.tone("sawtooth", [[0.46, 760], [1.4, 48]], [[0.46, 0.0001, "set"], [0.52, 0.11], [1.1, 0.07], [1.42, 0.001]], 0.46, 1.45);
    k.tone("sine", [[0.46, 1520], [1.35, 90]], [[0.46, 0.0001, "set"], [0.52, 0.12], [1.38, 0.001]], 0.46, 1.4);
    k.hiss("highpass", 4000, 0.4, [[0.55, 0.0001, "set"], [0.65, 0.07], [1.4, 0.001]], 0.55, 1.42);
  },
  // A breath in, the drop, and the last sparks
  emp(k) {
    k.hiss("bandpass", [[0, 500], [0.11, 5200]], 1.5, [[0.1, 0.35], [0.112, 0.001]], 0, 0.115);
    k.tone("sine", [[0, 300], [0.11, 1500]], [[0.1, 0.16], [0.112, 0.001]], 0, 0.115);
    k.hiss("lowpass", [[0.112, 7000], [0.5, 180]], 0.6, [[0.112, 0.0001, "set"], [0.118, 0.9], [0.55, 0.001]], 0.112, 0.57);
    k.tone("sine", [[0.112, 185], [0.45, 46], [1.35, 27]], [[0.112, 0.0001, "set"], [0.12, 1.1], [0.6, 0.65], [1.4, 0.001]], 0.112, 1.42);
    k.tone("triangle", [[0.112, 370], [0.5, 60]], [[0.112, 0.0001, "set"], [0.12, 0.4], [0.6, 0.001]], 0.112, 0.62);
    k.tone("sawtooth", [[0.13, 1900], [0.95, 40]], [[0.13, 0.0001, "set"], [0.16, 0.09], [0.97, 0.001]], 0.13, 1);
    [0.4, 0.47, 0.62, 0.78, 0.83, 1.02, 1.26].forEach((t, i) => k.hiss("bandpass", 2600 + ((i % 4) * 1400), 3.5,
      [[t, 0.0001, "set"], [t + 0.003, 0.42 - (i * 0.045)], [t + 0.02, 0.001]], t, t + 0.03));
  }
};

/** Measured so they all sit at a similar level. */
export const LEVEL = { "blade.a2": 0.8, "whip.a2": 0.7, "blade.a": 0.8, "whip.a": 0.74, shield: 1.1, overheat: 0.6, emp: 0.52 };

/** Which razor sounds to use unless a player picks the sharper ones ("a2"). */
export const STYLE = { blade: "a", whip: "a" };

let curve = null;
/** A gentle overdrive. It rounds off the very top and gives the razors some bite. */
function edge(ctx) {
  curve ??= Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i / 512) - 1) * 2.6) / Math.tanh(2.6));
  const w = ctx.createWaveShaper();
  w.curve = curve;
  w.oversample = "4x";
  return w;
}

const rooms = new WeakMap();
/** A short, dark room, so a hit has weight around it instead of stopping in dead air. */
function room(ctx) {
  if ( rooms.has(ctx) ) return rooms.get(ctx);
  const n = Math.ceil(ctx.sampleRate * 0.6);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  let low = 0;
  for ( let i = 0; i < n; i++ ) {
    low += (((Math.random() * 2) - 1) - low) * 0.16;
    d[i] = low * ((1 - (i / n)) ** 3);
  }
  rooms.set(ctx, buffer);
  return buffer;
}

export function synth(name, ctx, dest, { at = ctx.currentTime, volume = 1, style } = {}) {
  const key = SOUNDS[name] ? name : `${name}.${style ?? STYLE[name]}`;
  const make = SOUNDS[key];
  if ( !make ) return;
  const master = ctx.createGain();
  master.gain.value = volume * LEVEL[key];
  master.connect(dest);
  let first;
  if ( key.includes(".") ) {
    // Razors skip the compressor, which would blunt the front edge
    const drive = ctx.createGain();
    drive.gain.value = 0.5;
    first = drive;
    const bitten = drive.connect(edge(ctx));
    bitten.connect(master);
    const echo = ctx.createConvolver();
    echo.buffer = room(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    bitten.connect(echo).connect(wet).connect(master);
  } else {
    first = ctx.createDynamicsCompressor();
    first.threshold.value = -8;
    first.ratio.value = 8;
    first.attack.value = 0.002;
    first.release.value = 0.12;
    first.connect(master);
  }
  make(kit(ctx, first, at + 0.005));
}
export const SOUND_NAMES = ["blade", "whip", "shield", "overheat", "emp"];
