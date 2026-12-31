/** Plays the pictures and sounds in Foundry, on every player's screen at once. */
import { MOD } from "./const.mjs";
import { EFFECTS, LANDS } from "./fx-draw.mjs";
import { synth, SOUND_NAMES } from "./fx-sound.mjs";

const SOCKET = `module.${MOD}`;
const get = key => game.settings.get(MOD, key);
/** A core setting, or a fallback if this Foundry version doesn't have it. */
const core = (key, fallback) => {
  try { return game.settings.get("core", key) ?? fallback; }
  catch { return fallback; }
};
let live = [];
let layer = null;
let running = false;
let audio = null;

const LABELS = {
  blade: "Razor blade", whip: "Razor whip", shield: "PulseShield hit", overheat: "Shield overheating", emp: "EMP"
};

export function registerFx() {
  const mine = { scope: "client", config: true };
  game.settings.register(MOD, "fxShow", { ...mine, name: "Show combat animations", type: Boolean, default: true });
  game.settings.register(MOD, "fxVolume", {
    ...mine, name: "Combat sound volume", hint: "Set to 0 for silence.", type: Number, default: 0.6, range: { min: 0, max: 1, step: 0.05 }
  });
  game.settings.register(MOD, "fxRazor", {
    ...mine, name: "Razor sound", type: String, default: "a", choices: { a: "Standard", a2: "Sharper" }
  });
  game.settings.register(MOD, "fxCalm", {
    ...mine, name: "Reduce flashes and screen shake", hint: "Also happens on its own in Foundry's photosensitive mode.", type: Boolean, default: false
  });
  game.settings.register(MOD, "fxBlood", {
    ...mine, name: "Show blood", hint: "A small splatter when a razor draws blood.", type: Boolean, default: true
  });
  for ( const name of SOUND_NAMES ) game.settings.register(MOD, `fxFile.${name}`, {
    scope: "world", config: true, name: `Sound file: ${LABELS[name]}`, hint: "Leave empty to use the built-in sound.",
    type: String, default: "", filePicker: "audio"
  });
  Hooks.once("ready", () => game.socket?.on(SOCKET, run));
  Hooks.on("canvasTearDown", () => { live = []; });
}

/* ---------------------------------------------- */
/*  Starting effects                              */
/* ---------------------------------------------- */

const tokenOf = actor => actor?.token ?? actor?.getActiveTokens?.(false, true)?.find(t => t.parent === canvas.scene) ?? null;

/** Send a list of effects to everyone looking at this scene. */
function send(scene, steps) {
  if ( !scene || !steps.length ) return;
  const data = { scene: scene.id, steps };
  game.socket?.emit(SOCKET, data);
  run(data);
}

const seed = () => Math.floor(Math.random() * 1e9);

/** One hit: the razor, then the shield it struck, then the shield giving out. */
export function playHit({ attacker, target, form, critical, bleeds, shieldHit, shieldBroke }) {
  const to = tokenOf(target);
  if ( !to ) return;
  const from = tokenOf(attacker);
  const steps = [];
  let wait = 0;
  if ( form && from ) {
    steps.push({ name: form, from: from.id, to: to.id, critical, bleeds, seed: seed(), wait });
    wait = LANDS[form];
  }
  if ( shieldHit ) steps.push({ name: "shield", from: from?.id, to: to.id, seed: seed(), wait });
  if ( shieldBroke ) steps.push({ name: "overheat", from: from?.id, to: to.id, seed: seed(), wait: wait + 150 });
  send(to.parent, steps);
}

export function playEmp(actors, feet) {
  const tokens = actors.map(tokenOf).filter(Boolean);
  if ( tokens.length ) send(tokens[0].parent, [{ name: "emp", targets: tokens.map(t => t.id), feet, seed: seed(), wait: 0 }]);
}

/* ---------------------------------------------- */
/*  Playing them                                  */
/* ---------------------------------------------- */

function spot(id) {
  const token = canvas.tokens?.get(id);
  if ( !token ) return null;
  return { x: token.center.x, y: token.center.y, r: Math.min(token.w, token.h) / 2, seen: token.visible };
}

function run({ scene, steps }) {
  if ( !canvas?.ready || (canvas.scene?.id !== scene) ) return;
  const calm = get("fxCalm") || !!core("photosensitiveMode", false);
  for ( const step of steps ) {
    const effect = EFFECTS[step.name];
    if ( !effect ) continue;
    const p = { seed: step.seed, critical: step.critical, blood: !!step.bleeds && get("fxBlood"), calm };
    if ( step.name === "emp" ) {
      p.targets = step.targets.map(spot).filter(t => t?.seen);
      if ( !p.targets.length ) continue;
      const middle = k => p.targets.reduce((sum, t) => sum + t[k], 0) / p.targets.length;
      p.to = { x: middle("x"), y: middle("y"), r: canvas.dimensions.size / 2 };
      p.radius = step.feet * canvas.dimensions.distancePixels;
    } else {
      p.to = spot(step.to);
      p.from = spot(step.from) ?? (p.to && { ...p.to, x: p.to.x - (p.to.r * 3) });
      // Nobody should learn where a hidden enemy is from an animation
      if ( !p.to?.seen || (step.from && !p.from.seen) ) continue;
    }
    sound(step.name, step.wait);
    if ( !get("fxShow") ) continue;
    live.push({ effect, p, begin: performance.now() + step.wait });
    if ( step.critical && !calm && (step.name in LANDS) ) setTimeout(shake, step.wait + LANDS[step.name]);
  }
  if ( live.length && !running ) {
    running = true;
    requestAnimationFrame(frame);
  }
}

function sound(name, wait) {
  const volume = get("fxVolume") * core("globalInterfaceVolume", 1);
  if ( !(volume > 0) ) return;
  const file = get(`fxFile.${name}`);
  if ( file ) {
    setTimeout(() => foundry.audio.AudioHelper.play({ src: file, volume, loop: false }, false), wait);
    return;
  }
  audio ??= new AudioContext();
  if ( audio.state === "suspended" ) audio.resume();
  synth(name, audio, audio.destination, { at: audio.currentTime + (wait / 1000), volume, style: get("fxRazor") });
}

function shake() {
  const steps = [0, 7, -6, 4, -2, 0].map((d, i) => ({ transform: `translate(${d}px, ${i % 2 ? -d / 2 : d / 2}px)` }));
  for ( const el of [canvas.app?.canvas ?? canvas.app?.view, layer] ) el?.animate?.(steps, { duration: 190 });
}

/** A see-through sheet over the map and under the interface. */
function sheet() {
  const board = canvas.app?.canvas ?? canvas.app?.view;
  if ( !layer?.isConnected ) {
    layer = document.createElement("canvas");
    layer.id = "rr-fx";
    Object.assign(layer.style, { position: "fixed", inset: "0", width: "100%", height: "100%", pointerEvents: "none" });
    layer.style.zIndex = getComputedStyle(board).zIndex;
    board.after(layer);
  }
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(window.innerWidth * ratio);
  const h = Math.round(window.innerHeight * ratio);
  if ( (layer.width !== w) || (layer.height !== h) ) Object.assign(layer, { width: w, height: h });
  return { ctx: layer.getContext("2d"), ratio };
}

function frame(now) {
  try {
    live = live.filter(f => (now - f.begin) < f.effect.length);
    const { ctx, ratio } = sheet();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, layer.width, layer.height);
    // Follow the map as people pan and zoom
    const m = canvas.stage?.worldTransform;
    if ( m ) for ( const f of live ) {
      const t = now - f.begin;
      if ( t < 0 ) continue;
      ctx.save();
      ctx.setTransform(m.a * ratio, m.b * ratio, m.c * ratio, m.d * ratio, m.tx * ratio, m.ty * ratio);
      f.effect.draw(ctx, t, f.p);
      ctx.restore();
    }
  } catch ( err ) {
    console.error(`${MOD} | Animation failed`, err);
    live = [];
  }
  if ( live.length ) requestAnimationFrame(frame);
  else {
    running = false;
    layer?.remove();
    layer = null;
  }
}
