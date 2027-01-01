/** The five classes: Momentum, Cadence, Crossfire, Bead and Orders. */
import { MOD, ACT } from "./const.mjs";
import * as R from "./rules.mjs";
import * as S from "./state.mjs";
import * as A from "./aspera.mjs";
import * as C from "./colors.mjs";
import { CLASS_ICON, iconFor } from "./icons.mjs";

export const CLASSES = ["berserker", "zephyr", "nemesis", "orion", "archon"];

/* ---------------------------------------------- */
/*  Reading a character                           */
/* ---------------------------------------------- */

export const featureItem = (actor, key) => actor?.items.find(i => (i.type === "feat") && (S.itemFlags(i).feature === key)) ?? null;
export const has = (actor, key) => !!featureItem(actor, key);
export const levelIn = (actor, cls) => actor?.items.find(i => (i.type === "class") && (i.system.identifier === cls))?.system.levels ?? 0;
const mod = (actor, ab) => actor.system.abilities?.[ab]?.mod ?? 0;
const prof = actor => actor.system.attributes?.prof ?? 2;

/** A number out of the class table, such as maximum Momentum. */
export function scale(actor, cls, id) {
  const s = actor?.system.scale?.[cls]?.[id];
  return Number(s?.value ?? s) || 0;
}
const scaleDice = (actor, cls, id) => actor?.system.scale?.[cls]?.[id]?.number ?? 0;

const POOL = { berserker: "momentum", zephyr: "cadence", orion: "bead" };
const OWNER = { momentum: "berserker", cadence: "zephyr", bead: "orion" };
export const poolMax = (actor, key) => OWNER[key] ? scale(actor, OWNER[key], key) : 0;

/** Points and memory for this character. */
export function get(actor) {
  const c = S.actorFlags(actor).cls ?? {};
  return {
    momentum: c.momentum ?? 0, cadence: c.cadence ?? 0, form: c.form ?? null, streak: c.streak ?? 0,
    prime: c.prime ?? null, beads: c.beads ?? [], carry: c.carry ?? 0, foe: c.foe ?? null, still: !!c.still,
    armed: c.armed ?? {}, react: c.react ?? 0, snaps: c.snaps ?? 0, downs: c.downs ?? 0, foeRound: c.foeRound ?? null,
    lastTurn: c.lastTurn ?? null, dose: c.dose ?? null, chant: c.chant ?? null, standard: c.standard ?? null, allIn: c.allIn ?? null, ask: c.ask !== false
  };
}
export const keys = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [`flags.${MOD}.cls.${k}`, v]));
export const set = (actor, changes) => actor.update(keys(changes));

export const turnKey = actor => {
  const c = S.combatOf(actor);
  return c ? `${c.id}:${c.round}:${c.turn ?? 0}` : null;
};
const freshTurn = key => ({ key, hit: false, attacked: false, cross: [], bead: [], pins: [], weep: null, once: [], spent: false });
/** What has happened so far this turn. Outside a fight, every hit starts fresh. */
export function turnOf(actor) {
  const key = turnKey(actor);
  const saved = S.actorFlags(actor).cls?.turn;
  return key && (saved?.key === key) ? { ...freshTurn(key), ...saved } : freshTurn(key);
}
export function isMyTurn(actor) {
  const c = S.combatOf(actor);
  return !c || (c.turns[c.turn ?? 0]?.actor?.uuid === actor.uuid);
}


/** All In lasts until the start of the Berserker's next turn. */
export const isAllIn = actor => { const a = get(actor).allIn; return !!a && !R.timerDone(a.until, S.clock()); };

const riposte = actor => has(actor, "zephyr/riposte");
export function canReact(actor, snap = false) {
  if ( !S.combatOf(actor) ) return true;
  const c = get(actor);
  if ( snap ) return c.react < (riposte(actor) ? 2 : 1);
  return (c.react - (riposte(actor) ? Math.min(c.snaps, 1) : 0)) < 1;
}

/* ---------------------------------------------- */
/*  Who is where                                  */
/* ---------------------------------------------- */

const tokenOf = actor => S.combatOf(actor)?.combatants.find(c => c.actor?.uuid === actor.uuid)?.token
  ?? actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
const center = (t, at = t) => {
  if ( t.getCenterPoint ) return t.getCenterPoint(at);
  const size = canvas?.grid?.size ?? 100;
  return { x: at.x + ((t.width ?? 1) * size / 2), y: at.y + ((t.height ?? 1) * size / 2) };
};
const measure = (a, b) => canvas?.grid?.measurePath ? canvas.grid.measurePath([a, b]).distance : null;
/** Feet between two creatures, or null when they aren't both on the map. */
export function distance(a, b) {
  const [s, t] = [tokenOf(a), tokenOf(b)];
  return s && t ? measure(center(s), center(t)) : null;
}
const near = (a, b, feet) => { const d = distance(a, b); return (d === null) || (d <= feet); };
const side = c => c.token?.disposition ?? (c.actor?.hasPlayerOwner ? 1 : -1);
function sides(actor) {
  const list = Array.from(S.combatOf(actor)?.combatants ?? []).filter(c => c.actor);
  const me = list.find(c => c.actor.uuid === actor.uuid);
  if ( !me ) return { allies: [], enemies: [] };
  const others = list.filter(c => c !== me);
  return {
    allies: others.filter(c => side(c) === side(me)).map(c => c.actor),
    enemies: others.filter(c => side(c) !== side(me)).map(c => c.actor)
  };
}
export const targetActor = () => Array.from(game.user.targets)[0]?.actor ?? null;

/** Has this creature had a turn yet in this fight? */
function hasActed(target) {
  const c = S.combatOf(target);
  if ( !c || (c.round > 1) ) return true;
  const i = c.turns.findIndex(t => t.actor?.uuid === target.uuid);
  return i <= (c.turn ?? 0);
}

/* ---------------------------------------------- */
/*  Attack rolls                                  */
/* ---------------------------------------------- */

const isWeapon = a => (a?.type === "attack") && (a.item?.type === "weapon");
export function kindOf(activity, mode) {
  if ( mode?.startsWith?.("thrown") ) return "ranged";
  if ( S.itemFlags(activity.item).gun ) return "ranged";
  return activity.attack?.type?.value === "ranged" ? "ranged" : "melee";
}
export const formUsed = a => S.hasProp(a.item, "rrRazor") ? (a.id === ACT.whip ? "whip" : "blade") : null;
const isRifle = item => !!S.itemFlags(item).gun && S.hasProp(item, "two");
const beadOn = (c, target) => target ? c.beads.find(b => b.uuid === target.uuid) : null;

/** What was true when the attack was rolled. Saved on the attack, because attacking gives away your hiding spot. */
export function attackFacts(actor, activity, target) {
  const c = get(actor);
  const hidden = actor.statuses.has("hiding");
  const bead = beadOn(c, target);
  const gun = !!S.itemFlags(activity.item).gun;
  const breath = !!c.armed.breath;
  return {
    hidden, ambush: has(actor, "nemesis/ambush") && !!target && (hidden || !hasActed(target)),
    heart: gun && bead && (c.armed.heartshot || breath) ? { points: bead.points, faces: breath ? 12 : 10 } : null,
    breath, seam: !!c.armed.seam && (formUsed(activity) === "blade"), snap: !!c.armed.snap && (formUsed(activity) === "whip"),
    aspera: A.acting(actor)
  };
}

/** Critical range, advantage and armor class changes that classes cause. */
export function onPreAttack(config, targets) {
  const activity = config.subject;
  if ( !isWeapon(activity) ) return null;
  const actor = activity.actor;
  const target = targets?.length ? resolve(targets[0]) : targetActor();
  const facts = attackFacts(actor, activity, target);
  const kind = kindOf(activity, config.attackMode);
  const c = get(actor);
  const options = (config.rolls[0] ??= {}).options ??= {};
  const range = n => options.criticalSuccess = Math.min(options.criticalSuccess ?? 20, n);
  if ( (kind === "melee") && has(actor, "berserker/brutal-swing") ) range(19);
  if ( (formUsed(activity) === "blade") && has(actor, "venusian-rapier/needlepoint") ) range(19);
  if ( facts.ambush && has(actor, "nemesis/death-from-nowhere") ) range(18);
  if ( S.itemFlags(activity.item).gun && beadOn(c, target) && has(actor, "orion/deadeye") ) range(19);
  if ( c.foe && target && (c.foe.uuid !== target.uuid) && isMyTurn(actor) && has(actor, "duelist-of-the-bleeding-place/declare") ) {
    options.disadvantage = true;
  }
  if ( (kind === "melee") && isAllIn(actor) && (c.allIn.turn === turnKey(actor)) ) options.advantage = true;
  if ( target && isAllIn(target) ) options.advantage = true;
  if ( A.isHelped(actor) ) options.advantage = true;
  for ( const t of targets ?? [] ) {
    const them = resolve(t);
    if ( !them || (t.ac === null) ) continue;
    if ( kind === "melee" ) t.ac += Math.min(get(them).cadence, scale(them, "zephyr", "cadence-ac"));
    const aegis = S.shieldItemOf(them);
    if ( (facts.seam || facts.breath) && aegis && S.isWorking(them, aegis) ) t.ac -= aegis.system.armor.value ?? 0;
  }
  return facts;
}
export const resolve = t => fromUuidSync(t.token ?? "", { strict: false })?.actor ?? fromUuidSync(t.actor ?? "", { strict: false });

/** Things an attack uses up whether or not it hits. */
export async function afterAttack(activity, facts, target) {
  const actor = activity.actor;
  if ( !facts ) return;
  if ( facts.aspera ) await A.set(actor, { now: null });
  await A.clearHelp(actor);
  await C.clearBoost(actor);
  if ( !CLASSES.some(k => levelIn(actor, k)) ) return;
  const c = get(actor);
  const updates = {};
  if ( S.combatOf(actor) ) updates.turn = { ...turnOf(actor), attacked: true };
  if ( facts.heart ) updates.beads = c.beads.map(b => b.uuid === target?.uuid ? { ...b, points: 0 } : b);
  if ( facts.heart ) Object.assign(updates, { "armed.heartshot": false, "armed.breath": false });
  if ( facts.seam ) updates["armed.seam"] = false;
  if ( facts.snap ) updates["armed.snap"] = false;
  if ( Object.keys(updates).length ) await set(actor, updates);
  if ( facts.hidden && !facts.breath ) await actor.toggleStatusEffect("hiding", { active: false });
}

/* ---------------------------------------------- */
/*  What a hit is worth                           */
/* ---------------------------------------------- */

/** Cadence Moves cost less against a Duelist's opponent, and for the first spend each turn at 18th level. */
export function cadenceCost(actor, base, target, aspera = A.acting(actor)) {
  const c = get(actor);
  let cost = base;
  if ( c.foe && target && (c.foe.uuid === target.uuid) && has(actor, "duelist-of-the-bleeding-place/declare") ) cost--;
  if ( has(actor, "zephyr/storm-rhythm") && !aspera && !turnOf(actor).spent ) cost--;
  return Math.max(1, cost);
}

/** Did an ally hit this enemy since my last turn, or earlier this round? */
function struck(target, by, { since, round }) {
  const combat = S.combatOf(target);
  if ( !combat ) return false;
  const list = S.actorFlags(target).struck ?? {};
  return by.some(a => {
    const s = list[a.id];
    return s && (s.combat === combat.id) && (round ? (s.round === combat.round) : (R.tick(s.round, s.turn) > (since ?? -1)));
  });
}

/**
 * Everything a weapon hit does for the attacker's class. Changes nothing by itself.
 * `picks` holds what the player ticked or unticked in the damage window.
 */
export function plan(activity, { target = null, critical = false, facts = null, mode = null, ability = null, parried = false, picks = {} } = {}) {
  const out = { lines: [], rolls: [], parts: [], crit: critical, critDice: 0, hit: {}, state: {}, spend: [], target: target?.uuid ?? null };
  const actor = activity?.actor;
  if ( !isWeapon(activity) || !actor || !S.usable(actor) ) return out;
  const item = activity.item;
  const c = get(actor);
  const t = turnOf(actor);
  const turn = { ...t, cross: [...t.cross], bead: [...t.bead], pins: t.pins.map(p => ({ ...p })), once: [...t.once] };
  facts ??= attackFacts(actor, activity, target);
  const kind = kindOf(activity, mode);
  const form = formUsed(activity);
  const mine = isMyTurn(actor);
  const type = activity.damage?.parts?.[0]?.types?.first?.() ?? item.system.damage?.base?.types?.first?.() ?? "slashing";

  /** Add one line to the damage window. Returns whether it applies. */
  const line = (id, label, { on = true, dice, flat, ...o } = {}) => {
    const active = picks[id] ?? on;
    out.lines.push({ id, label, on: active, detail: dice || (flat ? `${flat > 0 ? "+" : ""}${flat}` : "") });
    if ( !active ) return false;
    if ( dice ) out.rolls.push({ dice, type: o.type ?? type, bypass: !!o.bypass, single: !!o.single });
    if ( flat ) out.parts.push(flat);
    return true;
  };

  /* Choices that turn the hit into a critical come first, since other things depend on them. */
  let momentum = c.momentum;
  let cadence = c.cadence;
  if ( !critical ) {
    if ( (kind === "melee") && has(actor, "helldiver/breakthrough") && momentum && (momentum >= poolMax(actor, "momentum")) ) {
      if ( line("breakthrough", `Breakthrough: spend ${momentum} Momentum to make it a critical`, { on: false }) ) {
        momentum = 0; out.crit = true;
      }
    }
    const gap = cadenceCost(actor, 4, target, !!facts.aspera);
    if ( form && has(actor, "zephyr/cadence-moves") && (cadence >= gap) ) {
      if ( line("gap", `Through the Gap: spend ${gap} Cadence to make it a critical`, { on: false }) ) {
        cadence -= gap; out.crit = true; turn.spent = true; out.readBlade = true;
      }
    }
    const elm = featureItem(actor, "duelist-of-the-bleeding-place/the-elm-breaks");
    if ( elm && target && (c.foe?.uuid === target.uuid) && ((elm.system.uses?.value ?? 0) > 0) ) {
      if ( line("elm", "The Elm Breaks: make it a critical (once per long rest)", { on: false }) ) {
        out.crit = true; out.spend.push(elm.id);
      }
    }
  }

  /* ---- Berserker ---- */
  if ( form && momentum && !parried && has(actor, "helldiver/bore-through") ) {
    if ( line("unparried", "Bore Through: spend 1 Momentum so it can't be Parried", { on: false }) ) { momentum--; out.hit.noParry = true; }
  }
  if ( (kind === "melee") && has(actor, "berserker/momentum") ) {
    turn.hit = true;
    if ( momentum ) line("momentum", "Momentum", { flat: momentum });
    if ( mine && has(actor, "helldiver/bore-through") && !turn.once.includes("bore") ) {
      if ( line("bore", "Bore Through", { flat: prof(actor) }) ) turn.once.push("bore");
    }
    if ( has(actor, "berserker/brutal-swing") ) out.critDice = levelIn(actor, "berserker") >= 17 ? 2 : 1;
  }

  /* ---- Zephyr ---- */
  if ( form && has(actor, "zephyr/cadence") ) {
    const max = poolMax(actor, "cadence");
    const flurry = (form === "blade") && ((c.armed.flurry ?? 0) > 0);
    const lash = (form === "whip") && c.armed.lash;
    if ( (flurry || lash) && line(flurry ? "flurry" : "lash", `${flurry ? "Flurry" : "Lash"}: no ability modifier`) ) {
      const m = mod(actor, ability ?? activity.ability ?? "dex");
      if ( m > 0 ) out.parts.push(-m);
      out.state[`armed.${flurry ? "flurry" : "lash"}`] = flurry ? c.armed.flurry - 1 : false;
    }
    let streak = c.streak;
    if ( !flurry || (picks.flurry === false) ) {
      if ( c.form && (c.form !== form) ) {
        const n = scaleDice(actor, "zephyr", "rhythm-strike") || 1;
        if ( line("rhythm", "Rhythm Strike, and 1 Cadence", { dice: `${n}d6` }) ) {
          cadence = Math.min(max, cadence + 1);
          streak++;
          if ( (streak >= 3) && has(actor, "zephyr/third-strike") ) { line("third", "Third Strike", { dice: "2d8" }); streak = 0; }
          else if ( streak >= 3 ) streak = 0;
        }
      } else {
        streak = 1;
        const safe = !c.form || ((form === "blade") && has(actor, "venusian-rapier/pinpricks")) || (facts.snap && riposte(actor));
        if ( !safe && c.cadence && line("reset", "Same form twice: Cadence drops to 0") ) cadence = 0;
      }
    }
    if ( target && (form === "blade") && has(actor, "venusian-rapier/pinpricks") && mine ) {
      const pin = turn.pins.find(p => p.uuid === target.uuid);
      if ( pin ) { line("pins", "Pinpricks", { dice: `${pin.n}d6`, type: "piercing" }); pin.n++; } else turn.pins.push({ uuid: target.uuid, n: 1 });
    }
    if ( target && !facts.aspera && has(actor, "lashmaster/weeping-lash") ) {
      if ( form === "whip" ) turn.weep = target.uuid;
      else if ( (turn.weep === target.uuid) && !turn.once.includes("weep") && line("weep", "Weeping Lash", { dice: "2d8" }) ) turn.once.push("weep");
    }
    if ( out.crit && (form === "blade") && has(actor, "venusian-rapier/the-killing-thrust") && !turn.once.includes("thrust") ) {
      const cost = cadenceCost(actor, 3, target, !!facts.aspera);
      if ( (cadence >= cost) && line("thrust", `The Killing Thrust: spend ${cost} Cadence`, { on: false, dice: "4d10", type: "piercing" }) ) {
        cadence -= cost; turn.once.push("thrust"); turn.spent = true; out.readBlade = true;
      }
    }
    Object.assign(out.state, { form, streak });
    if ( target && (c.foe?.uuid === target.uuid) && has(actor, "duelist-of-the-bleeding-place/circle-of-sand") ) {
      const combat = S.combatOf(actor);
      const round = combat ? `${combat.id}:${combat.round}` : null;
      if ( !round || (c.foeRound !== round) ) { out.hit.noParry = true; out.state.foeRound = round; }
    }
  }

  /* ---- Nemesis ---- */
  if ( has(actor, "nemesis/crossfire") ) {
    const other = kind === "melee" ? "ranged" : "melee";
    const ambush = has(actor, "nemesis/ambush") && line("ambush", "Ambush hit", { on: facts.ambush });
    const wolf = target && (c.foe?.uuid === target.uuid) && has(actor, "howler/mark-the-prey")
      && struck(target, sides(actor).allies, { since: c.lastTurn });
    const both = has(actor, "nemesis/both-hands-dirty");
    const open = both ? !turn.cross.includes(kind) : !turn.cross.length;
    if ( mine && open && ((c.prime === kind) || wolf) ) {
      let n = scaleDice(actor, "nemesis", "crossfire") || 1;
      if ( turn.cross.length ) n = 2;
      const times = (ambush ? 2 : 1) + (ambush && c.still && has(actor, "umbra/breathless-wait") ? 1 : 0);
      if ( line("cross", wolf && (c.prime !== kind) ? "Crossfire, from the pack" : "Crossfire", { dice: `${n * times}d8`, bypass: true }) ) turn.cross.push(kind);
    }
    if ( ambush && c.still ) out.state.still = false;
    if ( facts.hidden && mine && has(actor, "umbra/eyes-of-the-dark") && !turn.once.includes("dark") ) {
      if ( line("dark", "Eyes of the Dark", { dice: levelIn(actor, "nemesis") >= 9 ? "2d8" : "1d8" }) ) turn.once.push("dark");
    }
    if ( ambush && has(actor, "nemesis/death-from-nowhere") ) out.hit.noParry = true;
    out.state.prime = other;
  }

  /* ---- Orion ---- */
  const bead = beadOn(c, target);
  if ( S.itemFlags(item).gun && bead && has(actor, "orion/draw-a-bead") ) {
    const max = poolMax(actor, "bead");
    const rifle = isRifle(item);
    const long = has(actor, "longshot/distance-is-armor") && rifle;
    if ( facts.heart ) line("heart", `Heartshot with ${facts.heart.points} Bead`, { dice: facts.heart.points ? `${facts.heart.points * 2}d${facts.heart.faces}` : "", single: true });
    else if ( mine && bead.points && !turn.bead.includes(target.uuid) && line("bead", "Bead", { dice: `${bead.points}d6` }) ) turn.bead.push(target.uuid);
    if ( long && ((distance(actor, target) ?? 0) > 120) ) line("far", "Distance Is Armor", { dice: "1d8" });
    if ( has(actor, "orion/through-the-gap") && (bead.points >= (has(actor, "longshot/distance-is-armor") ? 1 : 3)) ) out.hit.skipDR = true;
    else if ( long ) out.hit.drFactor = facts.heart ? 0 : 0.5;
    out.state.beads = c.beads.map(b => b === bead ? { ...b, points: Math.min(max, b.points + 1) } : b);
  }

  /* ---- Help from allies ---- */
  const now = S.clock();
  const live = timer => timer && !R.timerDone(timer, now);
  const { allies } = sides(actor);
  if ( allies.some(a => live(get(a).chant) && near(a, actor, 30)) ) line("chant", "War Chant", { dice: "1d4" });
  const flag = [actor, ...allies].find(a => live(get(a).standard) && near(a, actor, 50));
  if ( flag ) line("standard", "Take the Standard", { flat: mod(flag, "cha") });
  if ( target ) {
    const legate = [actor, ...allies].find(a => has(a, "legate/hammer-and-anvil"));
    if ( legate && !(facts.aspera && (legate === actor)) && struck(target, allies, { round: true }) && !turnOf(legate).once.includes("hammer") ) {
      if ( line("hammer", "Hammer and Anvil", { dice: "2d8" }) && (legate === actor) ) turn.once.push("hammer");
    }
  }

  if ( momentum !== c.momentum ) out.state.momentum = momentum;
  if ( cadence !== c.cadence ) out.state.cadence = cadence;
  if ( S.combatOf(actor) && CLASSES.some(k => levelIn(actor, k)) ) out.state.turn = turn;
  return out;
}

/** Put a plan's damage into a dnd5e damage roll. */
export function addToRoll(config, p, data) {
  const base = config.rolls?.[0];
  if ( base ) {
    if ( p.parts.length ) base.parts = [...base.parts, ...p.parts.map(String)];
    if ( p.critDice ) {
      base.options ??= {};
      base.options.critical = { ...(base.options.critical ?? {}), bonusDice: (base.options.critical?.bonusDice ?? config.critical?.bonusDice ?? 0) + p.critDice };
    }
  }
  for ( const r of p.rolls ) (config.rolls ??= []).push({
    parts: [r.dice], data: data ?? {}, options: {
      type: r.type, types: [r.type], properties: r.bypass ? ["rrBypass"] : [],
      critical: { bonusDice: 0, bonusDamage: "", ...(r.single ? { multiplier: 1 } : {}) }
    }
  });
}

/** The melee weapon Spin the Drill swings, and its dice. A razor uses whichever form it's in. */
export function drillWeapon(actor) {
  const list = (actor.itemTypes?.weapon ?? []).filter(i => i.system.equipped && !S.itemFlags(i).gun && !S.isDown(actor, i)).map(item => {
    const whip = S.hasProp(item, "rrRazor") && (S.formOf(item) === "whip");
    const attack = whip ? item.system.activities.get(ACT.whip) : (item.system.activities.get(ACT.blade) ?? [...item.system.activities].find(a => a.type === "attack"));
    const part = whip ? attack?.damage.parts[0] : item.system.damage?.base;
    if ( !attack || (kindOf(attack) !== "melee") || !part ) return null;
    const dice = part.custom?.enabled ? part.custom.formula : part.number ? `${part.number}d${part.denomination}` : null;
    return dice ? { item, attack, dice, type: Array.from(part.types ?? [])[0] ?? "slashing", worth: (part.number ?? 1) * ((part.denomination ?? 1) + 1) } : null;
  }).filter(Boolean);
  return list.sort((a, b) => b.worth - a.worth)[0] ?? null;
}

/** Put the weapon's dice into the charge's damage roll. Returns what a damaged enemy is worth to the Berserker. */
export function rollDrill(config, weapon) {
  const actor = config.subject.actor;
  const base = config.rolls?.[0] ?? { data: {}, options: {} };
  const m = mod(actor, "str");
  config.rolls = [{ ...base, parts: [weapon.dice, ...(m ? [String(m)] : [])], options: { ...base.options, type: weapon.type, types: [weapon.type] } }];
  return { state: S.combatOf(actor) ? { turn: { ...turnOf(actor), hit: true } } : {}, spend: [] };
}

/** Save what a hit changed about the attacker. */
export async function commit(actor, p) {
  if ( !p ) return;
  const state = { ...p.state };
  if ( p.readBlade && has(actor, "zephyr/read-the-blade") && (S.die(6) === 6) ) {
    state.cadence = Math.min(poolMax(actor, "cadence"), (state.cadence ?? get(actor).cadence) + 1);
    await S.say(actor, `<strong>Read the Blade:</strong> ${S.esc(actor.name)} gets 1 Cadence back.`);
  }
  if ( Object.keys(state).length ) await set(actor, state);
  for ( const id of p.spend ) await spendUse(actor.items.get(id));
}

export const spendUse = (item, n = 1) => item?.update({ "system.uses.spent": Math.max(0, (item.system.uses.spent ?? 0) + n) });

/* ---------------------------------------------- */
/*  Being hit                                     */
/* ---------------------------------------------- */

/** Damage a class shaves off every hit, whatever the weapon. */
export function guard(actor) {
  const c = get(actor);
  const g = { flat: 0, phys: 0 };
  if ( has(actor, "minotaur/plate-and-fury") && (S.armorOf(actor)?.system.type.value === "heavy") ) g.flat = c.momentum;
  if ( c.dose && !R.timerDone(c.dose, S.clock()) ) g.phys = prof(actor);
  return g;
}

/** Class reactions this character could use against the hit that is landing. */
export function defenses(actor, hit) {
  if ( !hit.attack || !get(actor).ask ) return [];
  const c = get(actor);
  const list = [];
  const react = canReact(actor);
  const melee = hit.kind !== "ranged";
  if ( react && has(actor, "berserker/momentum-moves") && (c.momentum >= 2) ) list.push({ id: "take", label: "Take the Hit (2 Momentum)", halve: true });
  if ( react && melee && has(actor, "orion/roll-clear") && c.beads.some(b => b.points > 0) ) list.push({ id: "clear", label: "Roll Clear (1 Bead)", halve: true });
  const after = featureItem(actor, "zephyr/afterimage");
  if ( after && (c.cadence >= 2) && ((after.system.uses?.value ?? 0) > 0) && !turnOf(actor).once.includes("after") ) list.push({ id: "after", label: "Afterimage (2 Cadence)", dodge: true });
  if ( react && has(actor, "berserker/pain-is-a-teacher") && (c.momentum < poolMax(actor, "momentum")) ) list.push({ id: "pain", label: "Take it, gain 1 Momentum" });
  return list;
}

/** What being hit does to this character's points. Returned as update keys, so Undo covers them. */
export function hitUpdates(actor, hit, answer) {
  const c = get(actor);
  const u = {};
  if ( hit.attack && c.cadence && (answer !== "after") ) u.cadence = c.cadence - 1;
  if ( ["take", "clear", "pain"].includes(answer) ) u.react = c.react + 1;
  if ( answer === "take" ) u.momentum = c.momentum - 2;
  if ( answer === "pain" ) u.momentum = Math.min(poolMax(actor, "momentum"), c.momentum + 1);
  if ( answer === "clear" ) {
    const top = c.beads.reduce((a, b) => b.points > a.points ? b : a);
    u.beads = c.beads.map(b => b === top ? { ...b, points: b.points - 1 } : b);
  }
  return keys(u);
}

export async function afterimage(actor) {
  const c = get(actor);
  const t = turnOf(actor);
  await set(actor, { cadence: c.cadence - 2, ...(S.combatOf(actor) ? { turn: { ...t, once: [...t.once, "after"] } } : {}) });
  await spendUse(featureItem(actor, "zephyr/afterimage"));
  return S.say(actor, `<h4>Afterimage</h4><p>The attack misses ${S.esc(actor.name)}, who can slide up to 10 feet and Snap Back.</p>`);
}

/** After damage lands: staying up, Next in Line, and allies who get something out of it. */
export async function afterHit(actor, rr) {
  const before = rr.before.hp.value;
  const hp = () => actor.system.attributes.hp.value;
  if ( (hp() <= 0) && (before > 0) ) {
    if ( has(actor, "berserker/won-t-stay-down") ) {
      const downs = get(actor).downs;
      const dc = 10 + (downs * 10);
      const rolls = await actor.rollSavingThrow({ ability: "con", target: dc }, { configure: false });
      await set(actor, { downs: downs + 1 });
      if ( (rolls?.[0]?.total ?? 0) >= dc ) {
        await actor.update({ "system.attributes.hp.value": 1 });
        rr.notes.push(`<strong>Won't Stay Down.</strong> They make the DC ${dc} save and stand at 1 hit point`);
      } else rr.notes.push(`Won't Stay Down fails against DC ${dc}`);
    }
    if ( (hp() <= 0) && await C.unbroken(actor, { before, lost: rr.result.hp }) ) rr.notes.push("<strong>Unbroken.</strong> They drop to 1 hit point instead. Once per long rest");
    if ( (hp() <= 0) && has(actor, "fever-cloud/fever-dream") && get(actor).dose ) rr.notes.push("<strong>Fever Dream.</strong> They keep fighting until the end of their next turn");
  }
  const banner = featureItem(actor, "archon/the-banner-stands");
  const half = (actor.system.attributes.hp.effectiveMax ?? 0) / 2;
  if ( banner && (hp() < half) && (rr.result.hp > 0) && ((banner.system.uses?.value ?? 0) > 0) && S.combatOf(actor) ) {
    await spendUse(banner);
    rr.notes.push("<strong>The Banner Stands.</strong> Each ally within 60 feet can use its reaction to move up to half its speed or make one attack");
  }
  const attacker = fromUuidSync(rr.hit.source ?? "", { strict: false })?.actor;
  const dropped = (hp() <= 0) && (before > 0);
  if ( dropped ) for ( const a of S.knownActors() ) {
    const c = get(a);
    const bead = c.beads.find(b => b.uuid === actor.uuid);
    if ( !bead && (c.foe?.uuid !== actor.uuid) ) continue;
    await set(a, {
      beads: c.beads.filter(b => b !== bead), carry: bead && has(a, "orion/next-in-line") ? Math.floor(bead.points / 2) : 0,
      ...(c.foe?.uuid === actor.uuid ? { foe: null } : {})
    });
  }
  if ( attacker && (dropped || rr.hit.critical) ) for ( const a of sides(attacker).allies ) {
    const orders = featureItem(a, "archon/orders");
    const t = turnOf(a);
    if ( !orders || !has(a, "archon/seize-the-moment") || t.once.includes("seize") || !(orders.system.uses?.spent > 0) ) continue;
    await spendUse(orders, -1);
    await set(a, { turn: { ...t, once: [...t.once, "seize"] } });
    rr.notes.push(`<strong>Seize the Moment.</strong> ${S.esc(a.name)} gets one Order back`);
  }
}

/** Archons near the target who could still shout a warning. */
export function holders(actor) {
  return sides(actor).allies.filter(a => {
    const f = featureItem(a, "archon/hold-the-line");
    return f && ((f.system.uses?.value ?? 0) > 0) && canReact(a) && near(a, actor, 30);
  }).map(a => ({ uuid: a.uuid, name: a.name, amount: (2 * levelIn(a, "archon")) + mod(a, "cha") }));
}

/** GM side of Hold the Line. */
export async function holdLine({ archon, target, lost, message }) {
  const [a, them] = [await fromUuid(archon), await fromUuid(target)];
  const f = featureItem(a, "archon/hold-the-line");
  const card = game.messages.get(message);
  if ( !f || !them || !card || card.flags?.[MOD]?.held || !((f.system.uses?.value ?? 0) > 0) ) return false;
  const amount = Math.min(lost, (2 * levelIn(a, "archon")) + mod(a, "cha"));
  await card.setFlag(MOD, "held", true);
  const hp = them.system.attributes.hp;
  await them.update({ "system.attributes.hp.value": Math.min(hp.effectiveMax, hp.value + amount) });
  await spendUse(f);
  await set(a, { react: get(a).react + 1 });
  await S.say(them, `<strong>${S.esc(a.name)}</strong> holds the line. ${S.esc(them.name)} takes ${amount} less.`);
  return true;
}

/* ---------------------------------------------- */
/*  Using class features                          */
/* ---------------------------------------------- */

const rigItem = actor => featureItem(actor, "sapper/field-kit") ?? featureItem(actor, "nemesis/rig");
const need = { bead: "Bead", momentum: "Momentum", cadence: "Cadence", rig: "Rig charges", orders: "Orders" };

/** What this would cost right now, as { momentum, cadence, bead, rig, orders }. */
export function costOf(activity, target = targetActor()) {
  const cost = { ...(S.itemFlags(activity).cost ?? {}) };
  if ( cost.cadence ) cost.cadence = cadenceCost(activity.actor, cost.cadence, target);
  const f = S.itemFlags(activity);
  if ( (f.do === "snap") && has(activity.actor, "orion/overwatch") && canUseOverwatch(activity.actor) ) delete cost.bead;
  return cost;
}
function canUseOverwatch(actor) {
  const c = S.combatOf(actor);
  return !c || (S.actorFlags(actor).cls?.overwatch !== `${c.id}:${c.round}`);
}
export function stock(actor, key) {
  const c = get(actor);
  if ( key === "momentum" ) return c.momentum;
  if ( key === "cadence" ) return c.cadence;
  if ( key === "bead" ) return Math.max(0, ...c.beads.map(b => b.points));
  return (key === "rig" ? rigItem(actor) : featureItem(actor, "archon/orders"))?.system.uses?.value ?? 0;
}

export function onPreUse(activity) {
  if ( !S.itemFlags(activity.item).feature ) return;
  const actor = activity.actor;
  const f = S.itemFlags(activity);
  const target = targetActor();
  if ( (S.itemFlags(activity.item).feature === "nemesis/rig") && has(actor, "sapper/field-kit") ) {
    ui.notifications.warn("A Sapper throws gadgets from Field Kit, which already includes Rig.");
    return false;
  }
  for ( const [key, n] of Object.entries(costOf(activity, target)) ) {
    if ( stock(actor, key) >= n ) continue;
    ui.notifications.warn(`${activity.name} costs ${n} ${need[key]}, and ${actor.name} has ${stock(actor, key)}.`);
    return false;
  }
  if ( ["foe", "bead", "rigEmp"].includes(f.do) && !target ) {
    ui.notifications.warn(`Target an enemy first, then use ${activity.name}.`);
    return false;
  }
  if ( ["heartshot", "oneBreath"].includes(f.do) && !stock(actor, "bead") ) {
    ui.notifications.warn(`${activity.name} needs at least 1 Bead point.`);
    return false;
  }
  if ( (activity.item.flags[MOD].feature === "fever-cloud/touch-of-winter") && !isMyTurn(actor) ) {
    ui.notifications.warn("Touch of Winter only works on your own turn.");
    return false;
  }
  if ( f.do === "allIn" ) {
    const why = !S.combatOf(actor) ? "All In needs a fight. Start the combat tracker first."
      : !isMyTurn(actor) ? "You can only go All In on your own turn."
      : turnOf(actor).attacked ? "All In has to come before your first attack." : null;
    if ( why ) { ui.notifications.warn(why); return false; }
  }
  if ( f.do === "drill" ) {
    const why = !drillWeapon(actor) ? "Equip a melee weapon to Spin the Drill."
      : !isMyTurn(actor) && !A.acting(actor) ? "Off your turn, Spin the Drill takes 2 Aspera. Use it from the Aspera table."
      : turnOf(actor).once.includes("drill") ? "You already used Spin the Drill this turn." : null;
    if ( why ) { ui.notifications.warn(why); return false; }
  }
  if ( (activity.activation?.type === "reaction") && !canReact(actor) ) {
    ui.notifications.warn(`${actor.name} already used a reaction this round.`);
    return false;
  }
  return C.preUse(activity, target);
}

export async function onPostUse(activity) {
  if ( !S.itemFlags(activity.item).feature ) return;
  const actor = activity.actor;
  const f = S.itemFlags(activity);
  const c = get(actor);
  const target = targetActor();
  const cost = costOf(activity, target);
  const u = {};
  if ( cost.momentum ) u.momentum = c.momentum - cost.momentum;
  if ( cost.cadence ) {
    u.cadence = c.cadence - cost.cadence;
    if ( has(actor, "zephyr/read-the-blade") && (S.die(6) === 6) ) {
      u.cadence++;
      S.say(actor, `<strong>Read the Blade:</strong> ${S.esc(actor.name)} gets 1 Cadence back.`);
    }
    if ( S.combatOf(actor) ) u.turn = { ...turnOf(actor), spent: true };
  }
  if ( cost.bead ) {
    const from = beadOn(c, target)?.points >= cost.bead ? beadOn(c, target) : c.beads.reduce((a, b) => b.points > a.points ? b : a);
    u.beads = c.beads.map(b => b === from ? { ...b, points: b.points - cost.bead } : b);
  }
  // Momentum only builds on your own turn, even from a Dose
  for ( const [k, n] of Object.entries(f.gain ?? {}) ) if ( (k !== "momentum") || !A.acting(actor) ) u[k] = Math.min(poolMax(actor, k), (u[k] ?? c[k]) + n);
  if ( activity.activation?.type === "reaction" ) u.react = c.react + 1;

  switch ( f.do ) {
    case "dose": u.dose = S.after(actor, 10); break;
    case "allIn": u.allIn = { turn: turnKey(actor), until: S.after(actor, 1) }; break;
    case "drill": if ( S.combatOf(actor) ) { const t = turnOf(actor); u.turn = { ...t, once: [...t.once, "drill"] }; } break;
    case "lash": u["armed.lash"] = true; break;
    case "flurry": u["armed.flurry"] = 2; break;
    case "seam": u["armed.seam"] = true; break;
    case "heartshot": u["armed.heartshot"] = true; break;
    case "oneBreath": Object.assign(u, { "armed.heartshot": true, "armed.breath": true }); break;
    case "foe": u.foe = { uuid: target.uuid, name: target.name }; break;
    case "bead": {
      const old = beadOn(c, target);
      const mark = old ?? { uuid: target.uuid, name: target.name, points: c.carry };
      const keep = has(actor, "orion/hunter-in-the-stars") ? c.beads.filter(b => b !== old).slice(-1) : [];
      u.beads = [...keep, mark];
      u.carry = 0;
      break;
    }
    case "snap": {
      const combat = S.combatOf(actor);
      if ( !cost.bead && combat ) u.overwatch = `${combat.id}:${combat.round}`;
      break;
    }
    case "leadRain": {
      const mark = c.beads.find(b => Array.from(game.user.targets).some(t => t.actor?.uuid === b.uuid));
      if ( mark ) u.beads = c.beads.map(b => b === mark ? { ...b, points: Math.min(poolMax(actor, "bead"), b.points + 1) } : b);
      break;
    }
  }
  const key = S.itemFlags(activity.item).feature;
  if ( key === "fever-cloud/war-chant" ) u.chant = S.after(actor, 1);
  if ( key === "primus/take-the-standard" ) u.standard = S.after(actor, 3);
  if ( Object.keys(u).length ) await set(actor, u);
  if ( cost.rig ) await spendUse(rigItem(actor), cost.rig);
  if ( cost.orders ) await spendUse(featureItem(actor, "archon/orders"), cost.orders);
  if ( f.do === "hide" ) {
    await actor.rollSkill?.({ skill: "ste" }, { configure: false });
    await actor.toggleStatusEffect("hiding", { active: true });
  }
  if ( f.do === "rigEmp" ) {
    const dc = 8 + prof(actor) + (has(actor, "sapper/field-kit") ? Math.max(mod(actor, "int"), mod(actor, "dex")) : mod(actor, "dex"));
    await askGM("rigEmp", { target: target.uuid, dc });
  }
  await C.postUse(activity, target);
}

/** Ask the GM's game to change something this player doesn't own. */
export function askGM(query, data, seconds = 20) {
  const gm = game.users.activeGM;
  if ( !gm ) return ui.notifications.warn("A GM has to be logged in for that.");
  if ( gm.isSelf ) return CONFIG.queries[`${MOD}.${query}`](data);
  return gm.query(`${MOD}.${query}`, data, { timeout: seconds * 1000 });
}

/* ---------------------------------------------- */
/*  Turns                                         */
/* ---------------------------------------------- */

const paths = new Map();
const seen = new Map();

/** Remember each step of the current creature's move. */
export function onMove(token, movement) {
  if ( !S.isActive() ) return;
  const combat = game.combats.find(c => c.started && (c.turns[c.turn ?? 0]?.tokenId === token.id));
  if ( !combat ) return;
  const key = `${combat.id}:${combat.round}:${combat.turn}`;
  let path = paths.get(token.id);
  if ( path?.key !== key ) paths.set(token.id, path = { key, points: [center(token, movement.origin)] });
  for ( const p of movement.passed?.waypoints ?? [] ) path.points.push(center(token, p));
}

/** Did this path end at least 10 feet closer to one enemy without ever backing off from it? */
export function closedIn(points, enemies, dist = measure) {
  if ( !points || (points.length < 2) ) return false;
  return enemies.some(e => {
    const d = points.map(p => dist(p, e));
    if ( d.some(x => x === null) ) return false;
    return ((d[0] - d.at(-1)) >= 10) && d.every((x, i) => !i || (x <= d[i - 1] + 0.01));
  });
}

async function endTurn(combat, was) {
  const actor = was?.actor;
  if ( !actor ) return;
  const c = get(actor);
  const saved = S.actorFlags(actor).cls?.turn;
  const t = saved?.key === `${combat.id}:${was.round}:${was.turn}` ? saved : null;
  const u = {};
  if ( has(actor, "berserker/momentum") ) {
    const path = paths.get(was.tokenId);
    const enemies = sides(actor).enemies.map(tokenOf).filter(Boolean).map(x => center(x));
    const moved = path?.key === `${combat.id}:${was.round}:${was.turn}` && closedIn(path.points, enemies);
    const max = poolMax(actor, "momentum");
    const next = t?.hit || moved ? Math.min(max, c.momentum + 1) : has(actor, "berserker/slow-burn") ? c.momentum - 1 : 0;
    u.momentum = Math.max(next, 0);
  }
  if ( has(actor, "umbra/breathless-wait") ) u.still = actor.statuses.has("hiding") && !t?.attacked;
  if ( has(actor, "nemesis/crossfire") ) u.lastTurn = R.tick(was.round, was.turn);
  for ( const a of ["seam", "snap", "lash"] ) if ( c.armed[a] ) u[`armed.${a}`] = false;
  if ( c.armed.flurry ) u["armed.flurry"] = 0;
  if ( Object.keys(u).length ) await set(actor, u);
}

async function startTurn(actor, combat) {
  if ( !actor ) return;
  // Everybody has a reaction, and a Parry takes it, so this isn't only for people with a class
  const c = get(actor);
  const u = {};
  if ( c.react || c.snaps ) Object.assign(u, { react: 0, snaps: 0 });
  await A.startTurn(actor, Array.from(combat.combatants, x => x.actor).filter(Boolean));
  if ( !CLASSES.some(k => levelIn(actor, k)) ) return Object.keys(u).length ? set(actor, u) : null;
  if ( c.allIn ) u.allIn = null;
  // Unbroken: never start a turn in a fight with less than 2
  if ( (c.momentum < 2) && has(actor, "berserker/unbroken") ) u.momentum = 2;
  if ( c.foe && has(actor, "duelist-of-the-bleeding-place/measured-duel") && (c.cadence < poolMax(actor, "cadence")) ) {
    const foe = await fromUuid(c.foe.uuid);
    if ( (foe?.system.attributes.hp.value ?? 0) > 0 ) u.cadence = c.cadence + 1;
  }
  if ( Object.keys(u).length ) await set(actor, u);
}

async function startFight(combat) {
  for ( const x of combat.combatants ) {
    const actor = x.actor;
    if ( !actor ) continue;
    await A.reset(actor);
    if ( !CLASSES.some(k => levelIn(actor, k)) ) { if ( get(actor).react ) await set(actor, { react: 0, snaps: 0 }); continue; }
    const u = { ...CLEAR };
    if ( has(actor, "zephyr/the-west-wind") ) u.cadence = poolMax(actor, "cadence");
    const first = combat.turns[0]?.actor?.uuid === actor.uuid;
    u.momentum = first && has(actor, "berserker/first-to-blood") ? 1 : 0;
    await set(actor, u);
    const orders = featureItem(actor, "archon/orders");
    if ( orders?.system.uses?.spent && has(actor, "archon/first-command") ) await spendUse(orders, -1);
  }
}

/** Points don't outlast a fight. */
const CLEAR = {
  momentum: 0, cadence: 0, form: null, streak: 0, prime: null, beads: [], carry: 0, foe: null, still: false, react: 0, snaps: 0,
  foeRound: null, lastTurn: null, allIn: null, "armed.lash": false, "armed.flurry": 0, "armed.seam": false, "armed.snap": false,
  "armed.heartshot": false, "armed.breath": false
};

let queue = Promise.resolve();
const run = work => (queue = queue.then(work).catch(err => console.error(`${MOD} | Class points failed`, err)));

/** Take note of whose turn it is, so the next change knows whose turn just ended. */
function remember(combat) {
  const now = combat.turns[combat.turn ?? 0];
  seen.set(combat.id, { round: combat.round, turn: combat.turn ?? 0, actor: now?.actor ?? null, tokenId: now?.tokenId ?? null });
}

export function onTurn(combat) {
  if ( !S.isActive() || !combat.started ) return queue;
  const was = seen.get(combat.id);
  remember(combat);
  const now = seen.get(combat.id);
  if ( !was?.round ) return run(async () => { await startFight(combat); await startTurn(now.actor, combat); });
  // Stepping back in the tracker fixes a mistake. It doesn't end anybody's turn.
  if ( R.tick(now.round, now.turn) <= R.tick(was.round, was.turn) ) return queue;
  return run(async () => { await endTurn(combat, was); await startTurn(now.actor, combat); });
}

export function onEnd(combat) {
  seen.delete(combat.id);
  if ( !S.isActive() ) return queue;
  const list = Array.from(combat.combatants, c => c.actor).filter(Boolean);
  return run(async () => {
    for ( const a of list ) {
      await A.reset(a);
      if ( CLASSES.some(k => levelIn(a, k)) ) await set(a, CLEAR);
      else if ( get(a).react ) await set(a, { react: 0, snaps: 0 });
    }
  });
}

export function onReady() { for ( const c of game.combats ) if ( c.started ) remember(c); }

/** Falling over or being grabbed breaks a Zephyr's rhythm. */
export async function breakRhythm(actor) {
  const n = get(actor).cadence;
  if ( n ) await set(actor, { cadence: n - (has(actor, "zephyr/hard-to-pin") ? 1 : Math.ceil(n / 2)) });
}

export async function onRest(actor) {
  if ( !CLASSES.some(k => levelIn(actor, k)) ) return get(actor).react ? set(actor, { react: 0, snaps: 0 }) : null;
  await set(actor, { ...CLEAR, downs: 0, chant: null, standard: null });
}

/** Class effects that run out. Only the active GM calls this. */
export async function tick(actor, now) {
  const c = get(actor);
  const u = {};
  for ( const k of ["chant", "standard"] ) if ( c[k] && R.timerDone(c[k], now) ) u[k] = null;
  const crash = c.dose && R.timerDone(c.dose, now);
  if ( crash ) u.dose = null;
  if ( Object.keys(u).length ) await set(actor, u);
  if ( !crash ) return;
  await actor.update({ "system.attributes.exhaustion": Math.min(6, (actor.system.attributes.exhaustion ?? 0) + 1) });
  await S.say(actor, `The dose wears off. <strong>${S.esc(actor.name)}</strong> gains one level of exhaustion.`);
}

/* ---------------------------------------------- */
/*  Standing effects                              */
/* ---------------------------------------------- */

const change = (key, value, type = "add") => ({ key, value: String(value), type, priority: null });

export function wanted(actor, list) {
  const c = get(actor);
  const armor = S.armorOf(actor);
  const free = !S.shieldItemOf(actor);
  const held = (actor.itemTypes?.weapon ?? []).filter(i => i.system.equipped);
  const gun = i => !!S.itemFlags(i).gun;
  const ac = (key, on) => {
    const f = on && featureItem(actor, key);
    if ( f ) list.set(`cls:${key}`, { name: f.name, img: f.img, changes: [change("system.attributes.ac.bonus", 2)] });
  };
  ac("zephyr/loose-grip", free && held.some(i => S.hasProp(i, "rrRazor")));
  ac("nemesis/both-hands-full", free && held.some(i => gun(i) && !S.hasProp(i, "two")) && held.some(i => !gun(i)));
  ac("orion/gunhand", free && held.some(gun));

  const hide = featureItem(actor, "berserker/iron-hide");
  if ( hide && (!armor || (armor.system.type.value === "light") || S.isDown(actor, armor)) ) {
    const extra = !armor && has(actor, "fever-cloud/fever-cloud") ? " + 1" : "";
    list.set("cls:iron", { name: hide.name, img: hide.img, changes: [change("system.attributes.ac.formulas", `10 + @abilities.dex.mod + @abilities.con.mod${extra}`)] });
  }
  const zephyr = featureItem(actor, "zephyr/cadence");
  if ( zephyr && c.cadence ) list.set("cls:cadence", { name: `Cadence ${c.cadence}`, img: zephyr.img, changes: [change("system.attributes.movement.bonus", c.cadence * 5)] });

  const immune = new Set();
  if ( c.dose ) immune.add("frightened");
  if ( has(actor, "minotaur/immovable") ) immune.add("prone");
  if ( has(actor, "berserker/unstoppable") && c.momentum && (c.momentum >= poolMax(actor, "momentum")) ) ["frightened", "grappled", "prone"].forEach(x => immune.add(x));
  if ( immune.size ) list.set("cls:immune", {
    name: "Nothing Stops Them", img: "icons/svg/shield.svg", changes: Array.from(immune).sort().map(x => change("system.traits.ci.value", x))
  });
}

/** Give characters made before 0.3.2 the new icons. Anything with a picture someone picked stays as it is. */
export async function refreshIcons(actor) {
  for ( const item of actor.items ) {
    const f = S.itemFlags(item);
    const cls = f.cls ?? (item.type === "subclass" ? item.system.classIdentifier : null);
    if ( !CLASS_ICON[cls] || (item.img !== CLASS_ICON[cls]) ) continue;
    const key = f.feature ?? `path/${item.system.identifier}`;
    const img = iconFor(cls, key);
    if ( !img ) continue;
    const update = { img };
    if ( f.feature ) for ( const a of item.system.activities ?? [] ) update[`system.activities.${a.id}.img`] = iconFor(cls, key, a.name);
    await item.update(update);
  }
}

/**
 * Characters carry their own copies of their class, path and features. When the handbook changes, bring those copies
 * up to date: new wording, new or changed moves, the level table, and any feature that was added at a level they have.
 */
export async function syncWithBook(actor) {
  const owned = actor.items.filter(i => S.itemFlags(i).feature || S.itemFlags(i).table || S.itemFlags(i).color || ((i.type === "subclass") && CLASSES.includes(i.system.classIdentifier)));
  if ( !owned.length ) return;
  const book = [];
  for ( const name of ["classes", "colors"] ) book.push(...(await game.packs.get(`${MOD}.${name}`)?.getDocuments() ?? []));
  const news = [];

  for ( const item of owned ) {
    const f = S.itemFlags(item);
    if ( !f.feature ) continue;
    const fresh = book.find(b => S.itemFlags(b).feature === f.feature);
    if ( !fresh ) continue;
    const rev = S.itemFlags(fresh).rev;
    const same = f.rev ? (f.rev === rev) : (item.system.description.value === fresh.system.description.value);
    if ( same ) continue;
    const data = fresh.toObject();
    const gone = Array.from(item.system.activities ?? [], a => a.id).filter(id => !(id in data.system.activities));
    await item.update({
      "system.description.value": data.system.description.value, "system.activities": data.system.activities,
      "system.uses.max": data.system.uses.max, "system.uses.recovery": data.system.uses.recovery, [`flags.${MOD}.rev`]: rev
    });
    for ( const id of gone ) await item.deleteActivity?.(id);
    news.push(item.name);
  }

  for ( const item of owned ) {
    if ( S.itemFlags(item).feature ) continue;
    const fresh = book.find(b => (b.type === item.type) && (b.system.identifier === item.system.identifier));
    if ( !fresh ) continue;
    const level = levelIn(actor, item.type === "class" ? item.system.identifier : item.system.classIdentifier);
    const data = fresh.toObject();
    if ( S.itemFlags(item).color && (S.itemFlags(item).rev !== data.flags[MOD].rev) ) {
      await item.update({
        "system.description.value": data.system.description.value, "system.movement": data.system.movement, "system.senses": data.system.senses,
        [`flags.${MOD}.rev`]: data.flags[MOD].rev
      });
      news.push(item.name);
    }
    if ( S.itemFlags(item).table && (item.system.description?.value !== data.system.description.value) ) {
      await item.update({ "system.description.value": data.system.description.value });
      news.push(item.name);
    }
    for ( const key of ["table", "aspera", "razor"] ) {
      const now = data.flags?.[MOD]?.[key];
      if ( now && (JSON.stringify(now) !== JSON.stringify(S.itemFlags(item)[key])) ) await item.update({ [`flags.${MOD}.${key}`]: now });
    }
    for ( const grant of Object.values(data.system.advancement).filter(a => a.type === "ItemGrant") ) {
      const mine = item.system.advancement.get(grant._id);
      if ( !mine ) continue;
      const had = new Set(mine.configuration.items.map(i => i.uuid));
      const added = grant.configuration.items.filter(i => !had.has(i.uuid));
      if ( !added.length ) continue;
      // Remembering the new grant is what keeps a feature somebody deletes on purpose from coming back
      const update = { configuration: { items: grant.configuration.items } };
      const make = [];
      if ( grant.level <= level ) for ( const { uuid } of added ) {
        const doc = book.find(b => uuid.endsWith(`.${b.id}`));
        if ( !doc || has(actor, S.itemFlags(doc).feature) ) continue;
        const copy = await mine.createItemData(uuid);
        if ( copy ) make.push({ copy, uuid });
      }
      if ( make.length ) {
        await actor.createEmbeddedDocuments("Item", make.map(m => m.copy), { keepId: true });
        update.value = { added: Object.fromEntries(make.map(m => [m.copy._id, m.uuid])) };
        news.push(...make.map(m => `${m.copy.name} (new)`));
      }
      await item.update({ [`system.advancement.${grant._id}`]: update });
    }
  }
  if ( news.length ) await S.say(actor, `<strong>${S.esc(actor.name)}</strong> now matches the handbook: ${news.map(S.esc).join(", ")}.`);
}

/* ---------------------------------------------- */
/*  The class box on the Combat tab               */
/* ---------------------------------------------- */

/** "3 Momentum", or nothing for a free move. */
export function priceText(activity) {
  const [key, n] = Object.entries(costOf(activity))[0] ?? [];
  return n ? `${n} ${key === "rig" ? "Rig" : key === "orders" ? "Order" : need[key]}` : "";
}
/** Does this character have the points and uses for it right now? */
export function canPay(activity) {
  if ( Object.entries(costOf(activity)).some(([key, n]) => stock(activity.actor, key) < n) ) return false;
  if ( ["heartshot", "oneBreath"].includes(S.itemFlags(activity).do) && !stock(activity.actor, "bead") ) return false;
  const u = activity.item.system.uses;
  return !((activity.consumption?.targets?.length ?? 0) && (Number(u?.max) > 0) && (u.value <= 0));
}

const TAKES = { bonus: "Bonus action", action: "Action", reaction: "Reaction", special: "No action" };

/** The limited uses and buttons of everything that belongs to a class or Color. */
function fill(actor, box) {
  const kit = has(actor, "sapper/field-kit"); // Field Kit takes the place of Rig, so its charges don't stack
  for ( const item of actor.items.filter(i => S.itemFlags(i).cls === box.id) ) {
    if ( kit && (S.itemFlags(item).feature === "nemesis/rig") ) continue;
    const u = item.system.uses;
    if ( Number(u?.max) ) box.uses.push({ id: item.id, name: item.name, value: u.value, max: Number(u.max), empty: u.value <= 0 });
    for ( const a of item.system.activities ?? [] ) {
      box.moves.push({
        item: item.id, act: a.id, name: a.name, img: iconFor(box.id, S.itemFlags(item).feature, a.name) ?? item.img, text: a.description?.chatFlavor ?? "", takes: TAKES[a.activation?.type] ?? "",
        cost: priceText(a), off: !canPay(a)
      });
    }
  }
}

export function prepare(actor) {
  const c = get(actor);
  const boxes = [];
  for ( const cls of actor.items.filter(i => (i.type === "class") && S.itemFlags(i).table) ) {
    const id = cls.system.identifier;
    const level = cls.system.levels;
    const path = actor.items.find(i => (i.type === "subclass") && (i.system.classIdentifier === id));
    const max = POOL[id] ? poolMax(actor, POOL[id]) : 0;
    const box = { id, name: cls.name, level, path: path?.name ?? null, pools: [], facts: [], moves: [], uses: [] };
    const pool = (key, label, value, what, extra = {}) => box.pools.push({
      key, label, value, max, what, pips: Array.from({ length: max }, (_, i) => ({ on: i < value, n: i + 1 })), ...extra
    });
    if ( id === "berserker" ) {
      pool("momentum", "Momentum", c.momentum, c.momentum ? `+${c.momentum} melee damage` : "Hit in melee or close in to build it");
      if ( c.dose ) box.facts.push(["Dose", R.timerText(c.dose, S.clock())]);
      if ( isAllIn(actor) ) box.facts.push(["All In", "attacks against you have advantage, and you can't Parry"]);
      if ( c.downs ) box.facts.push(["Won't Stay Down", `next save is DC ${10 + (c.downs * 10)}`]);
    }
    if ( id === "zephyr" ) {
      const ac = Math.min(c.cadence, scale(actor, "zephyr", "cadence-ac"));
      pool("cadence", "Cadence", c.cadence, c.cadence ? `+${c.cadence * 5} ft. speed, +${ac} AC against melee` : "Switch forms between hits to build it");
      box.facts.push(["Last hit", c.form ?? "none yet"]);
      if ( c.form ) box.facts.push(["Next", `hit with the ${c.form === "blade" ? "whip" : "blade"}`]);
    }
    if ( id === "nemesis" ) box.facts.push([`Crossfire ${scaleDice(actor, "nemesis", "crossfire")}d8`, c.prime ? `ready on your next ${c.prime} hit` : "hit something to prime it"]);
    if ( id === "orion" ) {
      if ( !c.beads.length ) pool("bead", "Bead", 0, "Target an enemy and use Draw a Bead", { none: true });
      c.beads.forEach((b, index) => pool("bead", b.name, b.points, `${b.points}d6 on your first hit each turn`, { index }));
      if ( c.armed.heartshot ) box.facts.push(["Heartshot", "your next shot at your mark"]);
      if ( c.carry ) box.facts.push(["Next in Line", `your next mark starts at ${c.carry}`]);
    }
    if ( c.foe && ((id === "zephyr") || (id === "nemesis")) ) box.facts.push([id === "zephyr" ? "Opponent" : "Marked", c.foe.name]);

    fill(actor, box);
    const { head, rows } = S.itemFlags(cls).table;
    box.table = { head, rows: rows.map((cells, i) => ({ cells, now: (i + 1) === level })) };
    boxes.push(box);
  }
  // A Color only gets a box if it has something to click
  const color = C.colorItem(actor);
  if ( color ) {
    const box = { id: S.itemFlags(color).color, name: color.name, color: true, pools: [], facts: [], moves: [], uses: [] };
    fill(actor, box);
    if ( S.actorFlags(actor).boost ) box.facts.push(["Born to Command", "1d4 on your next attack or save"]);
    if ( box.moves.length || box.uses.length || box.facts.length ) boxes.push(box);
  }
  return boxes.length ? { boxes, ask: c.ask, asks: ["berserker", "zephyr", "orion"].some(k => levelIn(actor, k)) } : null;
}

/** The buttons in the class box. */
export async function click(actor, data) {
  const c = get(actor);
  if ( data.rr === "pool" ) {
    const n = Number(data.n);
    const max = poolMax(actor, data.key);
    const fit = (old, v) => Math.clamp(data.set ? (old === v ? v - 1 : v) : old + v, 0, max);
    if ( data.key === "bead" ) {
      if ( c.beads[data.index] ) return set(actor, { beads: c.beads.map((b, i) => i === Number(data.index) ? { ...b, points: fit(b.points, n) } : b) });
      return ui.notifications.info("Target an enemy and use Draw a Bead first.");
    }
    return set(actor, { [data.key]: fit(c[data.key], n) });
  }
  if ( data.rr === "use" ) return spendUse(actor.items.get(data.item), Number(data.n));
  if ( data.rr === "react" ) return set(actor, canReact(actor) ? { react: 1 } : { react: 0, snaps: 0 });
  if ( data.rr === "ask" ) return set(actor, { ask: !c.ask });
}
