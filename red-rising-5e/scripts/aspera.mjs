/** Aspera: points heroes spend to act when it isn't their turn. Chapter 5 of the handbook. */
import { MOD } from "./const.mjs";
import * as R from "./rules.mjs";
import * as S from "./state.mjs";
import * as K from "./classes.mjs";

export const OPTIONS = {
  move: { cost: 1, name: "Move", what: "Move up to half your speed. This doesn't provoke opportunity attacks." },
  grab: { cost: 1, name: "Grab or Shove", what: "Try to grapple or shove one creature within your reach." },
  use: { cost: 1, name: "Use Something", what: "Use an item or something around you: a grenade, a reload, resFlesh, an airlock. No weapon attacks." },
  help: { cost: 1, name: "Help", what: "A friend within 30 feet has advantage on their next attack, check, or save before your next turn." },
  strike: { cost: 2, name: "Strike", what: "Make one weapon attack. If that sets off a charge, you can run up to your speed in a straight line first." },
  ability: { cost: 2, name: "Use an Ability", what: "Use one ability that takes an action, a bonus action, or one of your attacks. You still pay its normal cost." }
};

/** Only heroes have Aspera. Bosses have legendary actions. */
export const hasAspera = actor => actor?.type === "character";
export const maxOf = actor => actor?.system.attributes?.prof ?? 2;

export function get(actor) {
  const a = S.actorFlags(actor).aspera ?? {};
  const max = maxOf(actor);
  const spent = Math.clamp(a.spent ?? 0, 0, max);
  return { max, spent, value: max - spent, used: !!a.used, now: a.now ?? null };
}
const keys = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [`flags.${MOD}.aspera.${k}`, v]));
export const set = (actor, changes) => actor.update(keys(changes));

/** Is this actor acting on Aspera right now? It only lasts for the turn it was spent in. */
export function acting(actor) {
  const now = S.actorFlags(actor).aspera?.now;
  return !!now && (now === K.turnKey(actor));
}

const OUT = ["unconscious", "incapacitated", "stunned", "paralyzed", "petrified", "dead", "surprised"];
/** Why this actor can't use Aspera right now, or null if they can. */
export function block(actor) {
  const a = get(actor);
  if ( !S.combatOf(actor) ) return "Only in a fight";
  if ( K.isMyTurn(actor) ) return "It's your turn";
  if ( a.used ) return "Used this round";
  if ( ((actor.system.attributes?.hp?.value ?? 0) <= 0) || OUT.some(s => actor.statuses.has(s)) ) return "Can't act";
  return a.value ? null : "None left";
}

/* ---------------------------------------------- */
/*  Spending it                                   */
/* ---------------------------------------------- */

const pick = (title, text, options) => foundry.applications.api.DialogV2.wait({
  window: { title, icon: "fa-solid fa-star" }, classes: ["rr-popup", "rr-pick"],
  position: { width: 380, left: Math.max(20, Math.round((window.innerWidth - 380) / 4)) },
  content: `<p>${text}</p>`,
  buttons: [
    ...options.map((o, i) => ({ action: `o${i}`, class: "rr-wide", label: o.label, callback: () => ({ index: i }) })),
    { action: "no", class: "rr-wide", label: "Never mind", default: true, callback: () => null }
  ],
  rejectClose: false
}).then(answer => options[answer?.index] ?? null);

/** Attacks with whatever is in hand. `kind` can narrow it to a gun or a razor's whip. */
export function attacks(actor, kind = null) {
  return (actor.itemTypes?.weapon ?? []).filter(i => i.system.equipped && !S.isDown(actor, i)).flatMap(item =>
    item.system.activities.filter(a => a.type === "attack").map(a => ({ activity: a, label: `${item.name}${a.name ? `: ${a.name}` : ""}` }))
  ).filter(({ activity }) => {
    if ( kind === "gun" ) return !!S.itemFlags(activity.item).gun;
    if ( kind === "whip" ) return K.formUsed(activity) === "whip";
    return true;
  });
}
async function chooseAttack(actor, kind) {
  const list = attacks(actor, kind);
  if ( !list.length ) {
    ui.notifications.warn(kind === "gun" ? "You need a working gun in hand." : kind === "whip" ? "You need a razor in hand." : "You need a working weapon in hand.");
    return null;
  }
  return list.length === 1 ? list[0] : pick("Aspera: Strike", "Which attack?", list);
}

/** Abilities that end in an attack, and what it has to be made with. */
const THEN = { "Extra Swing": "any", Lash: "whip", Heartshot: "gun", "One Breath": "gun" };
/** These take the place of an attack, so they count even though they aren't an action or bonus action. */
const IN_PLACE = ["Spin the Drill", "Heartshot", "One Breath"];
/** More than one attack, or only good on your own turn. */
const NEVER = ["Flurry", "Find the Seam"];

/** Class and path abilities that work with Aspera. Gadgets from the Rig count as Use Something, so they cost 1. */
export function abilities(actor) {
  const list = [];
  for ( const item of actor.items ) {
    const key = S.itemFlags(item).feature;
    if ( !key || ((key === "nemesis/rig") && K.has(actor, "sapper/field-kit")) ) continue;
    const gadget = ["nemesis/rig", "sapper/field-kit"].includes(key);
    for ( const activity of item.system.activities ?? [] ) {
      const takes = activity.activation?.type;
      if ( NEVER.includes(activity.name) || !K.canPay(activity) ) continue;
      if ( !gadget && !["action", "bonus"].includes(takes) && !IN_PLACE.includes(activity.name) ) continue;
      const then = THEN[activity.name];
      if ( then && !attacks(actor, then === "any" ? null : then).length ) continue;
      if ( (activity.name === "Spin the Drill") && !K.drillWeapon(actor) ) continue;
      const cost = gadget ? OPTIONS.use.cost : OPTIONS.ability.cost;
      const price = K.priceText(activity);
      list.push({ activity, cost, gadget, label: `${activity.name}${price ? ` (${price})` : ""}` });
    }
  }
  return list;
}

async function spend(actor, cost, text, extra = {}) {
  await set(actor, { spent: get(actor).spent + cost, used: true, ...extra });
  return S.say(actor, `<p><strong>${S.esc(actor.name)}</strong> spends ${cost} Aspera. ${text}</p>`);
}

let busy = false;
/** Use one of the options. Nothing is spent until a choice is made. */
export async function act(actor, key) {
  const option = OPTIONS[key];
  const why = block(actor) ?? (get(actor).value < option.cost ? `${option.name} costs ${option.cost} Aspera` : null);
  if ( why ) return ui.notifications.warn(`${actor.name} can't do that: ${why}.`);
  if ( busy ) return;
  busy = true;
  try { await run(actor, key); } finally { busy = false; }
}

async function run(actor, key) {
  const { cost, name, what } = OPTIONS[key];
  const now = K.turnKey(actor);
  const target = K.targetActor();
  if ( key === "strike" ) {
    const choice = await chooseAttack(actor);
    if ( !choice || block(actor) ) return;
    await spend(actor, cost, `<strong>Strike:</strong> ${S.esc(choice.label)}.`, { now });
    return choice.activity.use();
  }
  if ( (key === "ability") || (key === "use") ) {
    const gadgets = key === "use";
    const list = abilities(actor).filter(a => a.gadget === gadgets);
    if ( !gadgets && !list.length ) return ui.notifications.warn(`${actor.name} has no ability ready that works with Aspera.`);
    let choice = null;
    if ( list.length ) {
      const other = { label: "An item, or something around you", other: true };
      choice = await pick(`Aspera: ${name}`, gadgets ? "What are you using?" : "You still pay its normal cost.", gadgets ? [...list, other] : list);
      if ( !choice || block(actor) ) return;
    }
    if ( choice && !choice.other ) return useAbility(actor, choice, now);
    return spend(actor, cost, `<strong>${name}:</strong> ${what}`);
  }
  if ( key === "move" ) {
    const half = Math.floor((Number(actor.system.attributes.movement?.speeds?.walk) || 0) / 2);
    return spend(actor, cost, `<strong>Move:</strong> up to ${half ? `${half} feet` : "half their speed"}, without provoking opportunity attacks.`);
  }
  if ( key === "grab" ) {
    await spend(actor, cost, `<strong>Grab or Shove:</strong> ${target ? S.esc(target.name) : "one creature within reach"}.`);
    return actor.rollSkill?.({ skill: "ath" }, { configure: false });
  }
  if ( !target || (target.uuid === actor.uuid) ) return ui.notifications.warn("Target the friend you want to help first.");
  const feet = K.distance(actor, target);
  if ( (feet !== null) && (feet > 30) ) return ui.notifications.warn(`${target.name} is more than 30 feet away.`);
  await spend(actor, cost, `<strong>Help:</strong> ${S.esc(target.name)} has advantage on their next attack, check, or save before ${S.esc(actor.name)}'s next turn.`);
  return K.askGM("help", { from: actor.uuid, to: target.uuid });
}

async function useAbility(actor, { activity, cost }, now) {
  const before = get(actor);
  const kind = THEN[activity.name];
  // Pick the attack first, so backing out costs nothing
  const then = kind ? await chooseAttack(actor, kind === "any" ? null : kind) : null;
  if ( (kind && !then) || block(actor) ) return;
  // Marked as spent up front, because the ability checks whether it's allowed off-turn
  await set(actor, { spent: before.spent + cost, used: true, now });
  const done = await activity.use();
  if ( !done ) return set(actor, { spent: before.spent, used: false, now: null });
  await S.say(actor, `<p><strong>${S.esc(actor.name)}</strong> spends ${cost} Aspera on <strong>${S.esc(activity.name)}</strong>.</p>`);
  if ( then ) return then.activity.use();
  return set(actor, { now: null });
}

/* ---------------------------------------------- */
/*  Help                                          */
/* ---------------------------------------------- */

/** GM side of Help: mark the friend. */
export async function help({ from, to }) {
  const [helper, friend] = [await fromUuid(from), await fromUuid(to)];
  if ( !helper || !friend ) return false;
  await friend.update({ [`flags.${MOD}.helped`]: { by: helper.uuid, until: S.after(helper, 1) } });
  return true;
}
export const isHelped = actor => {
  const h = S.actorFlags(actor).helped;
  return !!h && !R.timerDone(h.until, S.clock());
};
export const clearHelp = actor => S.actorFlags(actor).helped ? actor.update({ [`flags.${MOD}.helped`]: null }) : null;

const actorOf = subject => subject?.documentName === "Actor" ? subject : subject?.actor ?? null;
export function registerAspera() {
  Hooks.on("dnd5e.preRollD20Test", config => {
    if ( config.hookNames?.includes("initiativeDialog") || !isHelped(actorOf(config.subject)) ) return;
    for ( const roll of config.rolls ?? [] ) (roll.options ??= {}).advantage = true;
  });
  // An attack clears it in the class code, along with everything else an attack uses up
  for ( const name of ["SavingThrow", "AbilityCheck", "Skill", "ToolCheck"] ) {
    Hooks.on(`dnd5e.roll${name}`, (rolls, data) => {
      const actor = actorOf(data?.subject);
      if ( actor?.isOwner && isHelped(actor) ) clearHelp(actor);
    });
  }
  Hooks.on("dnd5e.restCompleted", onRest);
}

/* ---------------------------------------------- */
/*  Getting it back                               */
/* ---------------------------------------------- */

/** 1 back on a short rest, all of it on a long rest. */
export function onRest(actor, result) {
  if ( !hasAspera(actor) ) return;
  const a = get(actor);
  const long = result?.longRest || (result?.type === "long");
  const spent = long ? 0 : Math.max(0, a.spent - 1);
  if ( (spent !== a.spent) || a.used ) return set(actor, { spent, used: false, now: null });
}

/** A new turn for this actor: they can use Aspera again, and anyone they helped loses it. Active GM only. */
export async function startTurn(actor, everyone) {
  if ( S.actorFlags(actor).aspera?.used ) await set(actor, { used: false, now: null });
  for ( const a of everyone ) if ( S.actorFlags(a).helped?.by === actor.uuid ) await clearHelp(a);
}
export async function reset(actor) {
  if ( S.actorFlags(actor).aspera?.used ) await set(actor, { used: false, now: null });
  await clearHelp(actor);
}

/* ---------------------------------------------- */
/*  The sheet                                     */
/* ---------------------------------------------- */

export function prepare(actor) {
  if ( !hasAspera(actor) ) return null;
  const a = get(actor);
  const why = block(actor);
  return {
    value: a.value, max: a.max, ready: !why, status: why ?? "Ready", used: a.used,
    pips: Array.from({ length: a.max }, (_, i) => ({ n: i + 1, on: i < a.value })),
    rows: Object.entries(OPTIONS).map(([key, o]) => ({ key, ...o, off: !!why || (a.value < o.cost) })),
    notes: actor.items.filter(i => S.itemFlags(i).aspera).map(i => ({ name: i.name, ...S.itemFlags(i).aspera }))
  };
}

export function click(actor, data) {
  const a = get(actor);
  if ( data.rr === "aspera" ) return act(actor, data.act);
  if ( data.rr === "asperaRound" ) return set(actor, { used: !a.used, now: null });
  const n = Number(data.n);
  const value = Math.clamp(data.set ? (a.value === n ? n - 1 : n) : a.value + n, 0, a.max);
  return set(actor, { spent: a.max - value });
}
