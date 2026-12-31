/** Reads and writes the state of each actor's gear: shields, hulls, EMPs, razor forms. */
import { MOD, DAY } from "./const.mjs";
import * as R from "./rules.mjs";
import * as K from "./classes.mjs";

export const isActive = () => !!game.users.activeGM?.isSelf;
export const setting = key => game.settings.get(MOD, key);
export const die = faces => Math.ceil(CONFIG.Dice.randomUniform() * faces) || 1;
export const itemFlags = item => item?.flags?.[MOD] ?? {};
export const actorFlags = actor => actor?.flags?.[MOD] ?? {};
export const gearState = (actor, id) => actorFlags(actor).gear?.[id] ?? {};
export const hasProp = (item, p) => !!item?.system?.properties?.has?.(p);
export const isPowered = item => hasProp(item, "rrPowered");
export const usable = actor => ["character", "npc", "vehicle"].includes(actor?.type);

/** The started fight this actor is in, if any. */
export function combatOf(actor) {
  const inIt = c => c?.started && c.combatants.some(x => x.actor === actor || (x.actor?.uuid === actor.uuid));
  if ( inIt(game.combat) ) return game.combat;
  return game.combats.find(inIt) ?? null;
}

export function clock() {
  return {
    time: game.time.worldTime,
    combats: new Map(game.combats.filter(c => c.started).map(c => [c.id, { round: c.round, turn: c.turn ?? 0 }]))
  };
}

export const after = (actor, rounds, seconds) => R.roundsTimer(rounds, {
  combat: combatOf(actor), time: game.time.worldTime, seconds
});

export function endOfNextTurn(actor) {
  const combat = combatOf(actor);
  const index = combat?.turns.findIndex(t => t.actor?.uuid === actor.uuid) ?? -1;
  return R.endOfNextTurnTimer(index, { combat, time: game.time.worldTime });
}

/* ---------------------------------------------- */

export const armorOf = actor => actor?.system?.attributes?.ac?.equippedArmor ?? null;
export const shieldItemOf = actor => actor?.system?.attributes?.ac?.equippedShield ?? null;

/** Is this item knocked out by an EMP, or a broken starShell? */
export function isDown(actor, item) {
  const g = gearState(actor, item.id);
  if ( isPowered(item) && g.emp ) return true;
  return !!itemFlags(item).hull && (g.hull === 0);
}

/** Is this item doing its job right now? */
export const isWorking = (actor, item) => !isDown(actor, item) && isSwitchedOn(actor, item);

/** GravBoots stay off until somebody turns them on. Everything else starts on. */
export function isSwitchedOn(actor, item) {
  const g = gearState(actor, item.id);
  return itemFlags(item).gravBoots ? (g.on === true) : !g.off;
}

/** Turn something on or off. Turning it on also puts it on. */
export async function toggleGear(actor, item) {
  const turnOn = !(item.system.equipped && isSwitchedOn(actor, item));
  if ( turnOn && !item.system.equipped ) await item.update({ "system.equipped": true });
  await setGear(actor, item.id, itemFlags(item).gravBoots ? { on: turnOn } : { off: turnOn ? null : true });
  return turnOn;
}

/** Everything the damage math needs to know about a target. */
export function defenses(actor) {
  const armor = armorOf(actor);
  const none = { shield: 0, shieldMax: 0, dr: 0, hull: 0, hullMax: 0, armor: null };
  const base = { ...none, vehicle: actor.type === "vehicle" };
  if ( !armor ) return base;
  const f = itemFlags(armor);
  const g = gearState(actor, armor.id);
  const shieldMax = Number(f.shield) || 0;
  const hullMax = Number(f.hull) || 0;
  const shieldPoints = Math.min(shieldMax, g.shield ?? shieldMax);
  const shieldUp = (shieldMax > 0) && !g.shieldOff && !isDown(actor, armor);
  return {
    ...base,
    armor,
    shieldMax, shieldPoints, shieldUp,
    shield: shieldUp ? shieldPoints : 0,
    dr: Number(f.dr) || 0,
    hullMax,
    hull: hullMax ? Math.min(hullMax, g.hull ?? hullMax) : 0,
    starShell: hullMax > 0
  };
}

/* ---------------------------------------------- */
/*  Razors and Parry                              */
/* ---------------------------------------------- */

export const razorsOf = actor => (actor.itemTypes?.weapon ?? [])
  .filter(i => hasProp(i, "rrRazor") && i.system.equipped);
export const formOf = item => itemFlags(item).form === "whip" ? "whip" : "blade";

/** Off unless the player picks otherwise. Then a Parry is a button on the damage card. */
export const parryMode = actor => actorFlags(actor).parryMode ?? "never";

/** Why this actor can't Parry right now, or null if they can. */
export function parryBlock(actor) {
  const razor = razorsOf(actor).find(i => (i.system.proficiencyMultiplier ?? 0) >= 1);
  if ( !razor ) return "No proficient razor in hand";
  if ( (actor.system.attributes?.hp?.value ?? 0) <= 0 ) return "Down";
  if ( ["unconscious", "incapacitated", "stunned", "paralyzed", "petrified", "dead"].some(s => actor.statuses.has(s)) ) {
    return "Can't act";
  }
  const p = actorFlags(actor).parry ?? {};
  if ( p.blocked ) return "Blocked";
  if ( K.isAllIn(actor) ) return "Went All In";
  if ( flyingOnBoots(actor) ) return "Flying on gravBoots";
  const combat = combatOf(actor);
  if ( combat && (p.combat === combat.id) && (p.round === combat.round) ) return "Used this round";
  return null;
}

export function flyingOnBoots(actor) {
  const boots = actor.items.find(i => itemFlags(i).gravBoots && i.system.equipped && isWorking(actor, i));
  if ( !boots ) return false;
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0];
  return (token?.elevation ?? 0) > 0;
}

/* ---------------------------------------------- */
/*  Changing gear state                           */
/* ---------------------------------------------- */

/** Update keys for one piece of gear. Uses null, never deletion, so Undo can put things back. */
export function gearUpdate(id, changes) {
  return Object.fromEntries(Object.entries(changes).map(([k, v]) => [`flags.${MOD}.gear.${id}.${k}`, v]));
}
export const setGear = (actor, id, changes) => actor.update(gearUpdate(id, changes));

/** Copy of what a hit can change, for the Undo button. */
export function snapshot(actor) {
  const hp = actor.system._source?.attributes?.hp ?? actor.system.attributes.hp;
  const f = actorFlags(actor);
  return foundry.utils.deepClone({
    hp: { value: actor.system.attributes.hp.value, temp: hp.temp ?? 0 },
    gear: f.gear ?? {}, parry: f.parry ?? {}, rail: f.rail ?? {}, cls: f.cls ?? {}
  });
}

export async function restore(actor, snap) {
  const updates = { "system.attributes.hp.value": snap.hp.value, "system.attributes.hp.temp": snap.hp.temp };
  const now = actorFlags(actor);
  for ( const group of ["parry", "rail", "cls"] ) {
    if ( !snap[group] ) continue;
    for ( const k of new Set([...Object.keys(now[group] ?? {}), ...Object.keys(snap[group])]) ) {
      updates[`flags.${MOD}.${group}.${k}`] = snap[group][k] ?? null;
    }
  }
  for ( const id of new Set([...Object.keys(now.gear ?? {}), ...Object.keys(snap.gear)]) ) {
    const keys = new Set([...Object.keys(now.gear?.[id] ?? {}), ...Object.keys(snap.gear[id] ?? {})]);
    for ( const k of keys ) updates[`flags.${MOD}.gear.${id}.${k}`] = snap.gear[id]?.[k] ?? null;
  }
  return actor.update(updates, { dnd5e: { concentrationCheck: false } });
}

/* ---------------------------------------------- */
/*  Timers running out                            */
/* ---------------------------------------------- */

/** Every actor that could have a timer: world actors, plus tokens in fights and on this scene. */
export function knownActors() {
  const found = new Map();
  const add = a => { if ( a && usable(a) ) found.set(a.uuid, a); };
  game.actors.forEach(add);
  game.combats.forEach(c => c.combatants.forEach(x => add(x.actor)));
  game.scenes.active?.tokens.forEach(t => add(t.actor));
  canvas?.scene?.tokens.forEach(t => add(t.actor));
  return found.values();
}

/** Bring back anything whose time is up. Only the active GM runs this. */
export async function tickActor(actor, now = clock()) {
  if ( actorFlags(actor).cls ) await K.tick(actor, now);
  const gear = actorFlags(actor).gear;
  if ( !gear ) return;
  const updates = {};
  const back = [];
  for ( const [id, g] of Object.entries(gear) ) {
    const item = actor.items.get(id);
    if ( g?.emp && R.timerDone(g.emp, now) ) {
      Object.assign(updates, gearUpdate(id, { emp: null, shield: null, shieldOff: null }));
      if ( item ) back.push(`${item.name} is back online`);
    } else if ( g?.shieldOff && R.timerDone(g.shieldOff, now) ) {
      const change = { shieldOff: null };
      if ( g.shieldOff.reason === "overheat" ) change.shield = null;
      Object.assign(updates, gearUpdate(id, change));
      if ( item && !g.emp ) back.push(`${item.name}'s pulseShield is back up`);
    }
  }
  if ( foundry.utils.isEmpty(updates) ) return;
  await actor.update(updates);
  if ( back.length ) await say(actor, back.join(". ") + ".");
}

let ticking = Promise.resolve();

/** Checks run one after another, so two quick turn changes can't announce the same thing twice. */
export function tickAll() {
  if ( !isActive() ) return ticking;
  ticking = ticking.then(async () => {
    const now = clock();
    for ( const actor of knownActors() ) await tickActor(actor, now);
  }).catch(err => console.error(`${MOD} | Timers failed`, err));
  return ticking;
}

/* ---------------------------------------------- */
/*  Chat                                          */
/* ---------------------------------------------- */

/** Post a short note. Notes about NPCs go to the GM only, so nobody learns a boss's shield by accident. */
export function say(actor, html, flags = {}) {
  const data = {
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="rr-card">${html}</div>`,
    flags: { [MOD]: flags }
  };
  if ( !actor.hasPlayerOwner ) data.whisper = game.users.filter(u => u.isGM).map(u => u.id);
  return ChatMessage.create(data);
}

export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/* ---------------------------------------------- */
/*  Effects the module keeps in step with gear    */
/* ---------------------------------------------- */

const change = (key, value, type = "add") => ({ key, value: String(value), type, priority: null });

/** Which effects should be on this actor right now? */
export function wantedEffects(actor) {
  const wanted = new Map();
  for ( const item of actor.items ) {
    if ( (item.type !== "feat") && !item.system.equipped ) continue;
    const f = itemFlags(item);
    if ( f.grants?.length && isWorking(actor, item) ) {
      wanted.set(`on:${item.id}`, {
        name: f.gravBoots ? `${item.name} (on)` : item.name, img: item.img, changes: f.grants.map(g => change(g.key, g.value, g.type))
      });
    }
  }

  const aegis = shieldItemOf(actor);
  if ( aegis && isPowered(aegis) && !isWorking(actor, aegis) ) {
    wanted.set(`off:${aegis.id}`, {
      name: `${aegis.name} (off)`, img: aegis.img,
      changes: [change("system.attributes.ac.bonus", `-${aegis.system.armor.value ?? 0}`)]
    });
  }

  const armor = armorOf(actor);
  if ( armor && isDown(actor, armor) ) {
    const shell = !!itemFlags(armor).hull;
    const heavy = armor.system.type.value === "heavy";
    if ( shell || heavy ) {
      const changes = ["burrow", "climb", "fly", "swim"].map(m => change(`system.attributes.movement.speeds.${m}`, 0, "override"));
      changes.push(
        ...(!shell && K.has(actor, "minotaur/immovable") ? [change("system.attributes.movement.speeds.walk", 0.5, "multiply")] : [
          change("system.attributes.movement.speeds.walk", shell ? 0 : 5, "override"),
          change("system.attributes.movement.bonus", 0, "override")
        ]),
        change("system.rolls.attack.mode", -1),
        change("system.abilities.dex.save.roll.mode", -1)
      );
      wanted.set(`down:${armor.id}`, { name: `${armor.name} (no power)`, img: armor.img, changes });
    }
  }
  K.wanted(actor, wanted);
  return wanted;
}

const queues = new Map();

/** Add and remove effects until they match. Runs one at a time per actor. */
export function syncEffects(actor) {
  if ( !usable(actor) || (actor.type === "vehicle") || !actor.isOwner || actor.pack ) return Promise.resolve();
  const next = (queues.get(actor.uuid) ?? Promise.resolve()).then(() => runSync(actor)).catch(err => {
    console.error(`${MOD} | Could not update effects on ${actor.name}`, err);
  });
  queues.set(actor.uuid, next);
  return next;
}

async function runSync(actor) {
  const wanted = wantedEffects(actor);
  const stale = [];
  for ( const effect of actor.effects ) {
    const key = effect.flags?.[MOD]?.managed;
    if ( !key ) continue;
    const want = wanted.get(key);
    if ( want && (effect.flags[MOD].sig === JSON.stringify(want.changes)) ) wanted.delete(key);
    else stale.push(effect.id);
  }
  if ( stale.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
  if ( wanted.size ) await actor.createEmbeddedDocuments("ActiveEffect", Array.from(wanted, ([key, w]) => ({
    name: w.name, img: w.img, type: "base", system: { changes: w.changes },
    flags: { [MOD]: { managed: key, sig: JSON.stringify(w.changes) } }
  })));
}

export { DAY };
