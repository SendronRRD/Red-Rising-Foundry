/** Colors: the parts that dnd5e's own species rules don't cover. Chapter 2 of the handbook. */
import { MOD } from "./const.mjs";
import * as S from "./state.mjs";
import * as K from "./classes.mjs";
import { reboot } from "./emp.mjs";

const LANGUAGES = {
  highlingo: "HighLingo", lowlingo: "LowLingo", nagal: "Nagal", tetkjr: "Tetkjr (ask your GM)", latin: "Latin", greek: "Greek",
  handsigns: "Hand Signs", binary: "Binary", digitalsync: "Digital Sync"
};
/** Weapons a Color is trained with that D&D has no group for. */
const TRAINING = {
  rrMarR: ["Martial Ranged Weapons", item => item.system.type.value === "martialR"],
  rrMarM: ["Martial Melee Weapons", item => item.system.type.value === "martialM"],
  rrScorcher: ["Scorchers", item => item.system.identifier?.startsWith("scorcher")],
  rrMultiPistol: ["MultiPistol", item => item.system.identifier === "multipistol"],
  rrKnifeRing: ["KnifeRing", item => item.system.identifier === "knifering"]
};
const TOOLS = { rrEngineer: ["int", "rrToolEngineer00"], rrCarver: ["dex", "rrToolCarver0000"], rrHacking: ["int", "rrToolHacking000"] };

export function addColorConfig() {
  const C = CONFIG.DND5E;
  C.languages.redrising = { label: "Red Rising", selectable: false, children: { ...LANGUAGES } };
  C.skills.tec = { label: "Technology", ability: "int", fullKey: "technology", reference: "", icon: "icons/commodities/tech/cog-steel.webp" };
  for ( const [key, [label]] of Object.entries(TRAINING) ) C.weaponProficiencies[key] = label;
  for ( const [key, [ability, id]] of Object.entries(TOOLS) ) C.tools[key] = { ability, id: `Compendium.${MOD}.gear.Item.${id}` };

  const proto = dnd5e.dataModels.item.WeaponData.prototype;
  const original = Object.getOwnPropertyDescriptor(proto, "proficiencyMultiplier");
  Object.defineProperty(proto, "proficiencyMultiplier", {
    configurable: true,
    get() {
      const value = original.get.call(this);
      if ( value || Number.isFinite(this.proficient) ) return value;
      const trained = this.parent.actor?.system.traits?.weaponProf?.value;
      return Number(!!trained && Object.entries(TRAINING).some(([key, [, fits]]) => trained.has(key) && fits(this.parent)));
    }
  });
}

export const colorItem = actor => actor?.items.find(i => (i.type === "race") && S.itemFlags(i).color) ?? null;

/* ---------------------------------------------- */
/*  Adding a Color                                */
/* ---------------------------------------------- */

/** Extra credits, and a speed somebody typed in while there weren't any Colors yet would hide the Color's own. */
export async function onAdded(item) {
  const actor = item.parent;
  const { color, credits } = S.itemFlags(item);
  if ( !color || (actor?.documentName !== "Actor") || (actor.type !== "character") ) return;
  const update = {};
  const notes = [];
  if ( actor._source.system.attributes.movement?.speeds?.walk ) {
    update["system.attributes.movement.speeds.walk"] = null;
    notes.push("The speed that was typed in by hand was cleared, so the Color's speed is used.");
  }
  if ( credits && !S.actorFlags(actor).credits ) {
    update["system.currency.gp"] = (actor.system.currency?.gp ?? 0) + credits;
    update[`flags.${MOD}.credits`] = true;
    notes.push(`${credits} extra credits were added.`);
  }
  if ( !notes.length ) return;
  await actor.update(update);
  return S.say(actor, `<p><strong>${S.esc(actor.name)}</strong> is a ${S.esc(item.name)}. ${notes.join(" ")}</p>`);
}

/** A Gold whose first class also gives a razor gets credits instead of a second one. Works in either order, once. */
export async function razorCredits(actor) {
  if ( (actor?.documentName !== "Actor") || (actor.type !== "character") || S.actorFlags(actor).razorCredits ) return;
  const amount = S.itemFlags(colorItem(actor)).razorCredits;
  const classes = actor.items.filter(i => i.type === "class");
  const first = classes.length === 1 ? classes[0] : classes.find(i => i.id === actor.system.details?.originalClass);
  if ( !amount || !S.itemFlags(first).razor ) return;
  await actor.update({ "system.currency.gp": (actor.system.currency?.gp ?? 0) + amount, [`flags.${MOD}.razorCredits`]: true });
  return S.say(actor, `<p><strong>${S.esc(actor.name)}</strong> gets ${amount} extra credits instead of a second razor.</p>`);
}

/* ---------------------------------------------- */
/*  Traits with a button                          */
/* ---------------------------------------------- */

const downGear = actor => actor.items.filter(i => S.gearState(actor, i.id).emp);

export function preUse(activity, target) {
  const { do: what } = S.itemFlags(activity);
  const actor = activity.actor;
  let why = null;
  if ( what === "command" ) {
    if ( !target || (target.uuid === actor.uuid) ) why = "Target an ally first, then use Born to Command.";
    else if ( (K.distance(actor, target) ?? 0) > 60 ) why = `${target.name} is more than 60 feet away.`;
  }
  if ( (what === "restoreGear") && !downGear(target ?? actor).length ) why = `${(target ?? actor).name} has nothing that an EMP shut off.`;
  if ( why ) ui.notifications.warn(why);
  return !why;
}

export async function postUse(activity, target) {
  const { do: what } = S.itemFlags(activity);
  const actor = activity.actor;
  if ( what === "command" ) return K.askGM("boost", { from: actor.uuid, to: target.uuid });
  if ( what !== "restoreGear" ) return;
  const wearer = target ?? actor;
  const list = downGear(wearer);
  let item = list[0];
  if ( list.length > 1 ) {
    const choice = await foundry.applications.api.DialogV2.wait({
      window: { title: "Restore Gear", icon: "fa-solid fa-wrench" }, classes: ["rr-popup", "rr-pick"], position: { width: 360 },
      content: `<p>What are you fixing on <strong>${S.esc(wearer.name)}</strong>?</p>`,
      buttons: list.map((i, n) => ({ action: `o${n}`, class: "rr-wide", label: i.name, callback: () => ({ index: n }) })), rejectClose: false
    });
    item = list[choice?.index];
  }
  // Closing the window gives the use back
  if ( !item ) return K.spendUse(activity.actor.items.get(activity.item.id), -1);
  return K.askGM("restoreGear", { from: actor.uuid, to: wearer.uuid, item: item.id });
}

/** GM side. */
export async function restoreGear({ from, to, item: id }) {
  const [fixer, wearer] = [await fromUuid(from), await fromUuid(to)];
  const item = wearer?.items.get(id);
  if ( !fixer || !item ) return false;
  await reboot(wearer, id);
  await S.say(fixer, `<p><strong>${S.esc(fixer.name)}</strong> gets ${S.esc(wearer.name)}'s ${S.esc(item.name)} working again.</p>`);
  return true;
}
export async function boost({ from, to }) {
  const [leader, ally] = [await fromUuid(from), await fromUuid(to)];
  if ( !leader || !ally ) return false;
  await ally.update({ [`flags.${MOD}.boost`]: { by: leader.uuid } });
  await S.say(leader, `<p><strong>${S.esc(ally.name)}</strong> adds 1d4 to its next attack or saving throw.</p>`);
  return true;
}
export const clearBoost = actor => S.actorFlags(actor).boost ? actor.update({ [`flags.${MOD}.boost`]: null }) : null;

/** Obsidian's Unbroken: drop to 1 instead of 0, unless the hit would kill outright. */
export async function unbroken(actor, { before, lost }) {
  const trait = K.featureItem(actor, "obsidian/unbroken");
  const hp = actor.system.attributes.hp;
  if ( !trait || !((trait.system.uses?.value ?? 0) > 0) || ((lost - before) >= (hp.effectiveMax ?? hp.max)) ) return false;
  await K.spendUse(trait);
  await actor.update({ "system.attributes.hp.value": 1 });
  return true;
}

const actorOf = subject => subject?.documentName === "Actor" ? subject : subject?.actor ?? null;
export function registerColors() {
  Hooks.on("dnd5e.preRollD20Test", config => {
    if ( !config.hookNames?.some(n => ["attack", "SavingThrow"].includes(n)) ) return;
    const roll = config.rolls?.[0];
    if ( roll && S.actorFlags(actorOf(config.subject)).boost ) roll.parts = [...(roll.parts ?? []), "1d4"];
  });
  // An attack uses it up in the class code, with everything else an attack uses up
  Hooks.on("dnd5e.rollSavingThrow", (rolls, data) => {
    const actor = actorOf(data?.subject);
    if ( actor?.isOwner ) clearBoost(actor);
  });
  Hooks.on("dnd5e.restCompleted", actor => clearBoost(actor));
  Hooks.on("createItem", (item, options, userId) => {
    if ( (userId !== game.userId) || !["race", "class"].includes(item.type) ) return;
    Promise.resolve(item.type === "race" ? onAdded(item) : null).then(() => razorCredits(item.parent)).catch(err => console.error(`${MOD} | Could not finish adding ${item.name}`, err));
  });
}
