/** Hooks that run the handbook's combat rules whenever damage is rolled or applied. */
import { MOD, ACT } from "./const.mjs";
import * as R from "./rules.mjs";
import * as S from "./state.mjs";
import { playHit } from "./fx.mjs";
import * as K from "./classes.mjs";

const HEALING = () => CONFIG.DND5E.healingTypes;

/** Facts about the weapon behind an activity, saved on the damage message. */
function hitFrom(activity, ammunition, critical) {
  const item = activity.item;
  const props = new Set([...(item.system.properties ?? []), ...(ammunition?.system?.properties ?? [])]);
  return {
    ...R.describeHit({
      props, critical, flags: S.itemFlags(item),
      whip: activity.id === ACT.whip,
      razorsCrackShells: S.setting("razorsCrackShells")
    }),
    attack: activity.type === "attack",
    kind: activity.type === "attack" ? K.kindOf(activity) : null,
    source: item.uuid
  };
}

const isWeaponAttack = a => (a?.type === "attack") && (a.item?.type === "weapon");

/* ---------------------------------------------- */
/*  Using weapons                                 */
/* ---------------------------------------------- */

/** Gear that an EMP has shut off can't be used. */
function onPreUse(activity, usage, dialog, message) {
  const actor = activity.actor;
  const item = actor?.items.get(activity.item.id);
  if ( !item || !S.usable(actor) ) return;
  if ( K.onPreUse(activity) === false ) return false;
  if ( S.isDown(actor, item) ) {
    ui.notifications.warn(`${item.name} has no power.`);
    return false;
  }
  const armor = S.armorOf(actor);
  if ( (activity.type === "attack") && armor && S.itemFlags(armor).hull && S.isDown(actor, armor) ) {
    ui.notifications.warn(`${armor.name} is dead weight. ${actor.name} can't attack from inside it.`);
    return false;
  }
  // Go straight to the attack roll. The item's description doesn't need to be in chat every swing.
  if ( isWeaponAttack(activity) && message && S.setting("skipItemCard") ) message.create = false;
}

/** Remember which form the razor is in, and say so when a second switch costs a bonus action. */
function onPostUse(activity) {
  const form = { [ACT.blade]: "blade", [ACT.whip]: "whip" }[activity.id];
  const item = activity.actor?.items.get(activity.item.id);
  if ( form && item ) setForm(item, form, { attack: true });
  if ( item ) K.onPostUse(activity).catch(err => console.error(`${MOD} | ${activity.name} failed`, err));
}

export async function setForm(item, form, { attack = false } = {}) {
  if ( S.formOf(item) === form ) return;
  const combat = S.combatOf(item.actor);
  const now = combat ? `${combat.id}:${R.tick(combat.round, combat.turn)}` : null;
  // Loose Grip lets a Zephyr switch as often as they like
  const loose = K.has(item.actor, "zephyr/loose-grip") && !S.shieldItemOf(item.actor);
  const spent = now && !loose && (S.itemFlags(item).toggled === now);
  if ( attack && spent ) {
    ui.notifications.info(`${item.name} already switched form with an attack this turn. This switch costs your bonus action.`);
  }
  const update = { [`flags.${MOD}.form`]: form };
  if ( attack ) update[`flags.${MOD}.toggled`] = now;
  await item.update(update);
}

function onPreAttack(config, dialog, message) {
  const targets = message.data?.system?.targets;
  ignoreDuro(config, targets);
  const facts = K.onPreAttack(config, targets);
  if ( targets?.length === 1 ) config.target = targets[0].ac ?? undefined;
  if ( facts ) foundry.utils.setProperty(message, `data.flags.${MOD}.facts`, facts);
}

/** DuroArmor doesn't help against razors, ion weapons or pulse weapons. */
function ignoreDuro(config, targets) {
  const item = config.subject?.item;
  if ( !item || !targets?.length || !["rrRazor", "rrIon", "rrPulse"].some(p => S.hasProp(item, p)) ) return;
  for ( const target of targets ) {
    const actor = fromUuidSync(target.token ?? "", { strict: false })?.actor ?? fromUuidSync(target.actor ?? "", { strict: false });
    const armor = actor && S.armorOf(actor);
    if ( !armor || !S.itemFlags(armor).obsolete || (target.ac === null) ) continue;
    const ac = actor.system.attributes.ac;
    const bare = 10 + (actor.system.abilities.dex?.mod ?? 0);
    target.ac = Math.min(target.ac, target.ac - ac.base + bare);
  }
}

/* ---------------------------------------------- */
/*  Rolling damage                                */
/* ---------------------------------------------- */

/** Overkill needs a person with no armor at all. */
function isBarePerson(actor) {
  if ( !actor || S.armorOf(actor) ) return false;
  if ( actor.type === "character" ) return true;
  if ( actor.type !== "npc" ) return false;
  return (actor.system.details?.type?.value === "humanoid") && (actor.system.attributes.ac.calc === "unarmored");
}

/** Does this weapon turn a hit on these targets into a critical? */
function isOverkill(activity, actors) {
  const has = p => S.hasProp(activity.item, p);
  return (has("rrRail") || has("rrPulse") || has("rrMelt")) && !!actors.length && actors.every(isBarePerson);
}

const waiting = new Map();
const counted = new Set();

/** The damage is rolled, so the hit counts: save what it did for the attacker. */
function onRolledDamage(rolls, { subject } = {}) {
  const key = subject?.uuid ?? subject?.id;
  const p = waiting.get(key);
  waiting.delete(key);
  if ( p && subject.actor?.isOwner ) K.commit(subject.actor, p).catch(err => console.error(`${MOD} | Could not save class points`, err));
}

function onPreDamage(config, dialog, message) {
  const activity = config.subject;
  if ( !activity?.item || !activity.damage ) return;
  const attack = game.messages.get(message.data?.flags?.[MOD]?.attackId);
  if ( isWeaponAttack(activity) && activity.actor ) {
    const p = K.plan(activity, {
      target: config.rrTarget ? fromUuidSync(config.rrTarget, { strict: false }) : K.targetActor(), critical: !!config.isCritical,
      facts: attack?.flags?.[MOD]?.facts, mode: config.attackMode, ability: config.ability, picks: config.rrPicks ?? {},
      parried: parryTried(attack)
    });
    if ( p.crit ) config.isCritical = true;
    K.addToRoll(config, p, config.rolls?.[0]?.data);
    // Rolling the same attack's damage twice doesn't count as two hits
    waiting.set(activity.uuid ?? activity.id, attack && counted.has(attack.id) ? null : p);
    if ( attack ) counted.add(attack.id);
    message.data ??= {};
    foundry.utils.setProperty(message, `data.flags.${MOD}.extra`, p.hit);
  }
  // Spin the Drill hits with whatever melee weapon is in hand. It's a save, not an attack, so nobody can Parry it.
  const drill = (S.itemFlags(activity).do === "drill") && activity.actor ? K.drillWeapon(activity.actor) : null;
  if ( drill ) waiting.set(activity.uuid ?? activity.id, K.rollDrill(config, drill));
  const hit = hitFrom(drill?.attack ?? activity, config.ammunition, !!config.isCritical);
  if ( drill ) hit.attack = false;
  hit.kind = hit.attack ? K.kindOf(activity, config.attackMode) : null;
  Object.assign(hit, message.data?.flags?.[MOD]?.extra ?? {});
  const linked = !!message.data?.flags?.[MOD]?.attackId;
  if ( hit.attack && !linked && !config.isCritical && isOverkill(activity, Array.from(game.user.targets, t => t.actor)) ) {
    config.isCritical = hit.critical = hit.overkilled = true;
    ui.notifications.info("Overkill: no armor, so this hit is a critical.");
  }
  // A known critical skips the damage window, where the Normal button would quietly halve the dice.
  if ( hit.attack && config.isCritical ) dialog.configure = false;
  message.data ??= {};
  message.data.flags ??= {};
  message.data.flags[MOD] = { ...(message.data.flags[MOD] ?? {}), hit };
}

/* ---------------------------------------------- */
/*  Working out damage                            */
/* ---------------------------------------------- */

function hitOf(options) {
  if ( options.rrHit ) return options.rrHit;
  const message = options.originatingMessage ?? options.origin;
  const saved = message?.flags?.[MOD]?.hit;
  if ( !saved ) {
    const activity = message?.getAssociatedActivity?.();
    if ( !activity?.item || !activity.damage ) return { shieldFactor: 1 };
    return hitFrom(activity, null, !!message.rolls?.some(r => r.isCritical));
  }
  // Read the crit off the dice, since the player can change it in the roll window.
  const critical = message.rolls?.some(r => r.isCritical) ?? saved.critical;
  const source = critical !== saved.critical ? fromUuidSync(saved.source, { strict: false }) : null;
  if ( !source ) return { ...saved, critical };
  const again = R.describeHit({
    props: new Set(source.system.properties), flags: S.itemFlags(source), critical,
    whip: saved.form === "whip", razorsCrackShells: S.setting("razorsCrackShells")
  });
  return { ...saved, ...again, ...(message.flags[MOD].extra ?? {}) };
}

const skip = (actor, options) => !S.usable(actor) || (options.ignore === true) || (options.only === "healing");

function onPreCalculate(actor, damages, options) {
  if ( skip(actor, options) || options.rrDamages ) return;
  options.rrDamages = Array.from(damages, d => ({ ...d }));
}

function onCalculate(actor, damages, options) {
  if ( skip(actor, options) ) return;
  const parts = damages.filter(d => (d.value > 0) && !(d.type in HEALING())).map(d => ({ value: d.value, type: d.type, bypass: !!d.properties?.has?.("rrBypass") }));
  if ( !parts.length ) return;
  const hit = hitOf(options);
  const before = Math.trunc(parts.reduce((t, d) => t + d.value, 0));
  const target = S.defenses(actor);
  const parry = options.rrParry ??= didParry(options, actor);
  const result = R.soak({ parts, hit, target, parry, guard: { ...K.guard(actor), halve: ["take", "clear"].includes(options.rrAnswer) } });
  damages.amount += result.hp - before;
  options.rr = { result, hit, target, parts };
}

/* ---------------------------------------------- */
/*  Applying damage                               */
/* ---------------------------------------------- */

function onPreApply(actor, amount, updates, options) {
  const rr = options.rr;
  if ( !rr || skip(actor, options) ) return;
  const { hit, result, target } = rr;

  // A Parry was settled before the damage roll. Class reactions come now: stop, ask, then apply the same damage again.
  const reactions = options.rrAnswer === undefined ? K.defenses(actor, hit) : [];
  if ( reactions.length ) {
    askDefense(actor, rr, reactions).then(use => (use === "after") ? K.afterimage(actor) : actor.applyDamage(options.rrDamages, {
      ...options, rrAnswer: use ?? null, rr: undefined, rrDamages: undefined, rrHit: hit
    })).catch(err => console.error(`${MOD} | Reaction failed`, err));
    return false;
  }

  rr.before = S.snapshot(actor);
  Object.assign(updates, K.hitUpdates(actor, hit, options.rrAnswer));
  rr.answer = options.rrAnswer;
  const gear = {};
  const id = target.armor?.id;
  const notes = [];
  const fight = S.combatOf(actor);
  const by = hit.attack && fight ? fromUuidSync(hit.source ?? "", { strict: false })?.actor : null;
  if ( by ) Object.assign(updates, Object.fromEntries(Object.entries({ combat: fight.id, round: fight.round, turn: fight.turn ?? 0 })
    .map(([k, v]) => [`flags.${MOD}.struck.${by.id}.${k}`, v])));

  if ( id && target.shieldUp ) {
    let left = result.shieldLeft;
    // Rail: each hit after the first on the same target in a round does 1d8 more to the shield
    if ( hit.rail && !hit.skipShield ) {
      const combat = S.combatOf(actor);
      const last = S.actorFlags(actor).rail ?? {};
      if ( combat ) {
        const again = (last.combat === combat.id) && (last.round === combat.round) && (last.source === hit.source);
        if ( again && (left > 0) ) {
          const extra = S.die(8);
          left = Math.max(0, left - extra);
          notes.push(`Rail deals ${extra} more to the shield`);
        }
        Object.assign(updates, {
          [`flags.${MOD}.rail.combat`]: combat.id,
          [`flags.${MOD}.rail.round`]: combat.round,
          [`flags.${MOD}.rail.source`]: hit.source
        });
      }
    }
    if ( left !== target.shield ) gear.shield = left;
    if ( left === 0 ) {
      const rounds = S.die(4);
      gear.shieldOff = { ...S.after(actor, rounds), reason: "overheat" };
      notes.push(`<strong>PulseShield overheats.</strong> Back in ${rounds} round${rounds === 1 ? "" : "s"}`);
    } else if ( hit.critical && S.itemFlags(target.armor).exposedGenerator ) {
      gear.shieldOff = { ...S.endOfNextTurn(actor), reason: "generator" };
      notes.push("<strong>The critical hits the generator.</strong> PulseShield is off until the end of their next turn");
    }
    rr.shieldNow = left;
  }

  if ( id && (result.hull > 0) ) {
    gear.hull = result.hullLeft;
    if ( result.hullBroken ) notes.push(`<strong>${S.esc(target.armor.name)} stops working.</strong> The pilot has to climb out`);
  }
  if ( id ) Object.assign(updates, S.gearUpdate(id, gear));

  rr.notes = notes;
}

async function onApplied(actor, amount, options) {
  const rr = options.rr;
  if ( !rr?.before ) return;
  playHit({
    attacker: fromUuidSync(rr.hit.source ?? "", { strict: false })?.actor, target: actor,
    form: rr.hit.form, critical: rr.hit.critical,
    // Only when it reaches flesh: not a shield, not a hull, not a machine
    bleeds: (rr.result.hp > 0) && (actor.type !== "vehicle") && (actor.system.details?.type?.value !== "construct"),
    shieldHit: rr.result.shield > 0, shieldBroke: rr.target.shieldUp && (rr.shieldNow === 0)
  });
  await K.afterHit(actor, rr);
  await woundSeal(actor, rr);
  if ( S.setting("damageCards") ) await damageCard(actor, rr);
}

/** Wound Seal works during an EMP, so this only checks that the armor is worn. */
async function woundSeal(actor, rr) {
  const armor = S.armorOf(actor);
  if ( !armor || !S.itemFlags(armor).woundSeal ) return;
  const hp = actor.system.attributes.hp;
  const half = hp.effectiveMax / 2;
  if ( (hp.value <= 0) && (rr.before.hp.value > 0) ) {
    if ( actor.type === "character" ) {
      await actor.toggleStatusEffect("stable", { active: true });
      rr.notes.push("Wound Seal closes. They're down but stable");
    }
    return;
  }
  if ( (hp.value > 0) && (hp.value < half) && (rr.before.hp.value >= half) && !S.gearState(actor, armor.id).sealUsed ) {
    const heal = S.die(4) + S.die(4);
    await actor.update({
      "system.attributes.hp.value": Math.min(hp.effectiveMax, hp.value + heal),
      ...S.gearUpdate(armor.id, { sealUsed: true })
    });
    rr.notes.push(`Wound Seal gives back ${heal} hit points`);
  }
}

async function damageCard(actor, rr) {
  const { result: r, hit, target } = rr;
  const rows = [];
  const row = (label, text) => rows.push(`<li><span>${label}</span><span>${text}</span></li>`);
  row("Hit", `${r.incoming}${hit.form ? ` <em>(razor ${hit.form})</em>` : ""}${hit.critical ? " <em>(critical)</em>" : ""}${r.doubled ? " <em>(doubled)</em>" : ""}`);
  if ( r.parried ) row("Parry", `&minus;${r.parried}`);
  if ( target.shieldUp ) {
    if ( hit.skipShield ) row("PulseShield", hit.form === "blade" ? "the blade passes through" : "bypassed");
    else row("PulseShield", `&minus;${r.shield} <em>(${rr.shieldNow}/${target.shieldMax} left)</em>`);
  }
  if ( r.dr ) row("Armor", `&minus;${r.dr}`);
  else if ( target.dr && (hit.skipDR || hit.shellKiller) ) row("Armor", "cut through");
  if ( r.hull ) row("Hull", `&minus;${r.hull} <em>(${r.hullLeft}/${target.hullMax} left)</em>`);
  if ( r.tough ) row("Toughness", `&minus;${r.tough}`);
  if ( r.halved ) row(rr.answer === "clear" ? "Roll Clear" : "Take the Hit", `&minus;${r.halved}`);
  const holders = r.hp > 0 ? K.holders(actor) : [];
  const html = `<h4>${S.esc(actor.name)} loses ${r.hp} hit points</h4>
    <ul class="rr-math">${rows.join("")}</ul>
    ${rr.notes.map(n => `<p>${n}.</p>`).join("")}
    ${holders.map(h => `<button type="button" data-rr-hold="${h.uuid}" hidden>${S.esc(h.name)}: Hold the Line (&minus;${Math.min(r.hp, h.amount)})</button>`).join("")}
    <button type="button" data-rr-undo hidden><i class="fa-solid fa-rotate-left" inert></i> Undo</button>`;
  return S.say(actor, html, { undo: { uuid: actor.uuid, before: rr.before }, lost: r.hp });
}

/* ---------------------------------------------- */
/*  Parry                                         */
/* ---------------------------------------------- */

const slot = actor => actor.uuid.replaceAll(".", "-");
const resultOf = (message, actor) => message?.flags?.[MOD]?.parry?.[slot(actor)] ?? null;
const parryTried = message => !foundry.utils.isEmpty(message?.flags?.[MOD]?.parry ?? {});
const damageRolled = message => game.messages.some(m => (m.type === "damage") && (m.flags?.[MOD]?.attackId === message.id));

/** Did this actor Parry the attack that caused this damage? */
function didParry(options, actor) {
  const damage = options.originatingMessage ?? options.origin;
  return resultOf(game.messages.get(damage?.flags?.[MOD]?.attackId), actor)?.won === true;
}

/** An attack nobody rolled damage for shouldn't offer a Parry forever. */
const isOld = message => !!message.timestamp && ((Date.now() - message.timestamp) > 600000);

/** Everybody a razor just hit who hasn't tried to Parry, each with the reason they can't, or null if they can. */
function razorHits(message) {
  const activity = message.getAssociatedActivity?.();
  if ( !isWeaponAttack(activity) || !S.hasProp(activity.item, "rrRazor") || isOld(message) || damageRolled(message) ) return [];
  const all = message.rolls?.[0]?.isCritical ? "Critical hits can't be Parried" : message.flags?.[MOD]?.noParry ? "This hit can't be Parried" : null;
  return (message.system.evaluatedTargets ?? []).filter(t => !t.isMiss).map(t => K.resolve(t))
    .filter(actor => actor && !resultOf(message, actor)).map(actor => ({ actor, why: all ?? S.parryBlock(actor) }));
}
/** Who this attack hit that could still Parry it. */
const parriers = message => razorHits(message).filter(h => !h.why).map(h => h.actor);

/** GM side. Ask first if the player wants to be asked, then roll it. Returns whether a Parry was rolled. */
export async function startParry({ message: id, target, ask = false }) {
  const message = game.messages.get(id);
  const actor = await fromUuid(target);
  const ready = () => !!message && parriers(message).some(a => a.uuid === actor?.uuid);
  const late = () => { ui.notifications.warn(`It's too late for ${actor?.name ?? "them"} to Parry that.`); return false; };
  if ( !ready() ) return ask ? false : late();
  if ( ask && (S.parryMode(actor) === "ask") ) {
    const attacker = message.getAssociatedActivity().actor;
    const yes = await askOwner(actor, { name: actor.name, by: attacker?.name ?? "A razor", total: message.rolls[0].total }, false);
    if ( yes !== true ) return false;
    if ( !ready() ) return late();
  }
  await rollParry(message, actor);
  return true;
}

const SHAKY = ["poisoned", "frightened", "prone", "restrained", "blinded", "blind"];
async function rollParry(message, actor) {
  const razor = S.razorsOf(actor).find(i => (i.system.proficiencyMultiplier ?? 0) >= 1);
  const attack = razor.system.activities.get(ACT.blade) ?? razor.system.activities.find(a => a.type === "attack");
  const { parts, data } = attack.getAttackData({});
  // A Parry has advantage, so anything that gives disadvantage on attacks evens it out to a single die
  const shaky = SHAKY.some(s => actor.statuses.has(s));
  const roll = await new Roll([shaky ? "1d20" : "2d20kh", ...parts].join(" + "), data).evaluate();
  const against = message.rolls[0].total;
  const won = roll.total >= against;
  // The reaction is gone either way
  await K.set(actor, { react: K.get(actor).react + 1 });
  await message.update({ [`flags.${MOD}.parry.${slot(actor)}`]: { name: actor.name, total: roll.total, against, won } });
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `${actor.name} Parries: ${roll.total} against ${against}. ${won ? "Half damage." : "It gets through."}`,
    ...(actor.hasPlayerOwner ? {} : { whisper: game.users.filter(u => u.isGM).map(u => u.id) })
  });
}

const parryText = p => `<strong>${S.esc(p.name)}</strong> ${p.won ? "Parries" : "fails to Parry"}: ${p.total} against ${p.against}.${p.won ? " Half damage." : ""}`;

/** A Parry button on the attack roll, for whoever was hit, and how it went afterward. */
function addParry(message, html) {
  if ( message.type !== "attack" ) return;
  const box = html.querySelector(".message-content") ?? html;
  for ( const p of Object.values(message.flags?.[MOD]?.parry ?? {}) ) {
    const note = document.createElement("p");
    note.className = "rr-applied";
    note.innerHTML = parryText(p);
    box.append(note);
  }
  for ( const { actor, why } of razorHits(message) ) {
    if ( !actor.isOwner ) continue;
    if ( why ) {
      // Only worth saying to somebody who is holding a razor
      if ( !S.razorsOf(actor).length ) continue;
      const note = document.createElement("p");
      note.className = "rr-applied";
      note.textContent = `${actor.name} can't Parry: ${why}.`;
      box.append(note);
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rr-parry-button";
    button.innerHTML = `<i class="fa-solid fa-shield-halved" inert></i> Parry with ${S.esc(actor.name)} (reaction)`;
    button.addEventListener("click", () => { button.disabled = true; K.askGM("startParry", { message: message.id, target: actor.uuid }); });
    box.append(button);
  }
}

/* ---------------------------------------------- */
/*  Asking the player who got hit                 */
/* ---------------------------------------------- */

/** Put the question to whoever plays this character. */
async function askOwner(actor, data, none) {
  const owner = game.users.find(u => u.active && !u.isGM && (u.character?.uuid === actor.uuid))
    ?? game.users.find(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  if ( !owner || owner.isSelf ) return hitDialog(data);
  try {
    return (await owner.query(`${MOD}.parry`, data, { timeout: S.setting("parryTimeout") * 1000 })) ?? none;
  } catch {
    ui.notifications.warn(`${owner.name} didn't answer in time, so ${actor.name} takes the hit.`);
    return none;
  }
}

/** Left of center, so the window doesn't cover the fight. */
const leftSide = width => Math.max(20, Math.round((window.innerWidth - width) / 4));

/** Class reactions that could help against this damage. Returns the one they picked, or null. */
async function askDefense(actor, rr, reactions) {
  const { hit, result, target, parts } = rr;
  const parry = !!result.parried;
  const worth = r => r.dodge ? 0 : R.soak({ parts, hit, target, parry, guard: { ...K.guard(actor), halve: !!r.halve } }).hp;
  const options = reactions.map(r => ({ use: r.id, label: r.label, hp: worth(r) }));
  const answer = await askOwner(actor, { name: actor.name, now: result.hp, options }, null);
  return answer?.use ?? null;
}

export function hitDialog({ name, now, options, by, total }) {
  if ( options ) return foundry.applications.api.DialogV2.wait({
    window: { title: `${name} is hit`, icon: "fa-solid fa-shield-halved" }, classes: ["rr-popup"], position: { width: 380, left: leftSide(380) },
    content: `<p><strong>${S.esc(name)}</strong> is about to lose <strong>${now}</strong> hit points.</p>`,
    buttons: [
      ...options.map((o, i) => ({ action: `o${i}`, class: "rr-wide", label: `${o.label}: lose ${o.hp}`, callback: () => ({ use: o.use }) })),
      { action: "no", class: "rr-wide", label: `Take ${now}`, default: true, callback: () => null }
    ],
    rejectClose: false
  }).then(answer => (answer && (typeof answer === "object")) ? answer : null);
  return foundry.applications.api.DialogV2.wait({
    window: { title: `Parry: ${name}`, icon: "fa-solid fa-shield-halved" }, classes: ["rr-popup"], position: { width: 380, left: leftSide(380) },
    content: `<p><strong>${S.esc(by)}</strong> hits <strong>${S.esc(name)}</strong> with a <strong>${total}</strong>.</p>
      <p>Parry uses your reaction. Roll your razor with advantage: match ${total} or better and you take half damage.</p>`,
    buttons: [
      { action: "yes", label: "Parry", icon: "fa-solid fa-shield-halved", default: true, callback: () => true },
      { action: "no", label: "Take the Hit", icon: "fa-solid fa-droplet", callback: () => false }
    ],
    rejectClose: false
  }).then(answer => answer === true);
}

/* ---------------------------------------------- */
/*  From attack roll to damage roll               */
/* ---------------------------------------------- */

/** Everything needed to roll damage for an attack that is already in chat. */
function damageFor(message) {
  const activity = message.getAssociatedActivity();
  if ( !isWeaponAttack(activity) ) return null;
  const { ability, ammunitionItem: ammunition, mode: attackMode } = message.system;
  const all = message.system.evaluatedTargets ?? [];
  const hits = all.filter(t => !t.isMiss);
  const actors = hits.map(t => fromUuidSync(t.token ?? "", { strict: false })?.actor
    ?? fromUuidSync(t.actor ?? "", { strict: false })).filter(Boolean);
  const natural = !!message.rolls[0]?.isCritical;
  const overkill = !natural && isOverkill(activity, actors);
  return { message, activity, all, hits, actors, natural, overkill, facts: message.flags?.[MOD]?.facts, config: {
    ability: ability ?? undefined, ammunition, attackMode: attackMode ?? undefined, isCritical: natural || overkill
  } };
}

/** The dice this will roll, with a critical already doubled. */
function formulaFor({ message, activity, config, actors, facts }, picks = {}) {
  try {
    const process = activity.getDamageConfig({ ...config });
    const p = K.plan(activity, { target: actors[0], critical: config.isCritical, facts, mode: config.attackMode, ability: config.ability, picks, parried: parryTried(message) });
    config = { ...config, isCritical: config.isCritical || p.crit };
    K.addToRoll(process, p, process.rolls?.[0]?.data);
    process.critical ??= {};
    process.critical.multiplyNumeric ??= game.settings.get("dnd5e", "criticalDamageModifiers");
    process.critical.powerfulCritical ??= game.settings.get("dnd5e", "criticalDamageMaxDice");
    return process.rolls.map(r => {
      const options = { ...(r.options ?? {}), isCritical: config.isCritical };
      return CONFIG.Dice.DamageRoll.fromConfig({ ...r, options }, process).formula;
    }).join(" + ");
  } catch ( err ) {
    console.warn(`${MOD} | Could not preview damage`, err);
    return "";
  }
}

export async function rollDamageFor(message, extra = "", picks = {}) {
  const found = damageFor(message);
  if ( !found ) return;
  const { activity, config } = found;
  Object.assign(config, { rrPicks: picks, rrTarget: found.actors[0]?.uuid });
  if ( extra ) {
    if ( !Roll.validate(extra) ) return ui.notifications.warn(`"${extra}" isn't something Foundry can roll.`);
    const type = activity.damage.parts[0]?.types?.first?.() ?? activity.item.system.damage.base.types.first();
    config.rolls = [{ parts: [extra], data: activity.getRollData(), options: { type, types: [type], properties: [] } }];
  }
  return activity.rollDamage(config, { configure: false }, { data: {
    flags: { [MOD]: { attackId: message.id } }, system: { targets: message.system.toObject().targets }
  } });
}

const planFor = ({ message, activity, actors, config, facts }, picks = {}) => K.plan(activity, {
  target: actors[0], critical: config.isCritical, facts, mode: config.attackMode, ability: config.ability, picks, parried: parryTried(message)
});

/** Some features stop a Parry, and so does choosing to make the hit a critical. Save that on the attack as it changes. */
async function lockParry(found, picks) {
  const p = planFor(found, picks);
  const locked = !!(p.hit.noParry || p.crit);
  if ( locked !== !!found.message.flags?.[MOD]?.noParry ) await found.message.setFlag(MOD, "noParry", locked);
}

/** The class bonuses on a hit, each with a box to turn it off. */
function linesFor(found, picks = {}) {
  const p = planFor(found, picks);
  return p.lines.map(l => `<label class="rr-line-pick"><input type="checkbox" name="rr-${l.id}" ${l.on ? "checked" : ""}>
    <span>${S.esc(l.label)}</span><em>${S.esc(l.detail)}</em></label>`).join("");
}
const picksIn = root => Object.fromEntries(Array.from(root.querySelectorAll?.(".rr-line-pick input") ?? [], b => [b.name.slice(3), b.checked]));

/** After a hit, put the damage roll right in front of whoever attacked. */
async function onPostAttack(rolls, { subject }) {
  if ( !isWeaponAttack(subject) ) return;
  const message = rolls[0]?.parent;
  const facts = message?.flags?.[MOD]?.facts;
  if ( facts && subject.actor ) {
    const first = message.system?.evaluatedTargets?.[0];
    await K.afterAttack(subject, facts, first ? K.resolve(first) : K.targetActor());
  }
  if ( message?.type !== "attack" ) return;
  const found = damageFor(message);
  if ( !found || (found.all.length && !found.hits.length) ) return;
  const { hits, natural, overkill, activity } = found;
  if ( !natural && S.hasProp(activity.item, "rrRazor") ) await lockParry(found, {});
  // People who want to be asked get their window now. The Roll Damage button waits for them.
  const asking = parriers(message).filter(a => S.parryMode(a) !== "never");
  let waiting = asking.length > 0;
  let redraw = () => {};
  Promise.allSettled(asking.map(a => K.askGM("startParry", { message: message.id, target: a.uuid, ask: true }, S.setting("parryTimeout") + 10)))
    .then(() => { waiting = false; redraw(); });
  if ( !S.setting("damagePopup") ) return;
  const who = hits.map(t => S.esc(t.name)).join(", ");
  const head = natural ? "Critical hit!" : overkill ? "Overkill!" : hits.length ? "Hit!" : `Rolled ${rolls[0].total}`;
  const why = overkill ? "<p>No armor, so this counts as a critical.</p>" : "";
  const watch = Hooks.on("updateChatMessage", m => { if ( m.id === message.id ) redraw(); });
  const whip = activity.id === ACT.whip;
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: `${subject.item.name}: ${subject.name || "Attack"}`, icon: "fa-solid fa-burst" },
    classes: ["rr-popup"], position: { width: 360, left: leftSide(360) },
    content: `<div class="rr-hit"><h3>${head}</h3>
      <p>${who ? `You hit <strong>${who}</strong>.` : "No target was picked. If it hits, roll damage."}</p>${why}
      <p class="rr-dice">${S.esc(formulaFor(found))}</p>
      <div class="rr-lines">${linesFor(found)}</div>
      <div class="rr-parry-note"></div>
      <label>Extra damage <input type="text" name="extra" placeholder="none, or something like 1d4"></label></div>`,
    buttons: [
      { action: "roll", label: "Roll Damage", icon: "fa-solid fa-burst", default: true, class: "rr-big",
        callback: (event, button) => ({ roll: true, extra: button.form.elements.extra.value.trim(), picks: picksIn(button.form) }) },
      ...(whip && S.hasProp(subject.item, "rrRazor") ? [{
        action: "grapple", label: "Grapple Instead", icon: "fa-solid fa-link", callback: (event, button) => ({ grapple: true, picks: picksIn(button.form) })
      }] : []),
      { action: "no", label: hits.length ? "Not Now" : "It Missed", icon: "fa-solid fa-xmark", callback: () => null }
    ],
    render: (event, dialog) => {
      const root = dialog?.element ?? event?.target?.element;
      const box = root?.querySelector(".rr-lines");
      if ( !box ) return;
      redraw = () => {
        const picks = picksIn(box);
        box.innerHTML = linesFor(found, picks);
        root.querySelector(".rr-dice").textContent = formulaFor(found, picks);
        const note = root.querySelector(".rr-parry-note");
        const done = Object.values(message.flags?.[MOD]?.parry ?? {}).map(p => `<p>${parryText(p)}</p>`);
        const able = parriers(message);
        note.innerHTML = done.join("") + (waiting && able.length ? `<p>Waiting to see if ${able.map(a => S.esc(a.name)).join(" and ")} will Parry.</p>`
          : able.map(a => a.isOwner ? `<button type="button" data-rr-parry="${a.uuid}"><i class="fa-solid fa-shield-halved" inert></i> ${S.esc(a.name)} Parries</button>`
            : `<p>${S.esc(a.name)} can still Parry. Give them a second.</p>`).join(""));
        const roll = root.querySelector('button[data-action="roll"]');
        if ( roll ) roll.disabled = waiting;
      };
      box.addEventListener("change", async () => { await lockParry(found, picksIn(box)); redraw(); });
      root.querySelector(".rr-parry-note").addEventListener("click", event => {
        const button = event.target.closest("[data-rr-parry]");
        if ( !button ) return;
        button.disabled = true;
        K.askGM("startParry", { message: message.id, target: button.dataset.rrParry });
      });
      redraw();
    },
    rejectClose: false
  });
  Hooks.off("updateChatMessage", watch);
  redraw = () => {};
  if ( answer?.roll ) return rollDamageFor(message, answer.extra, answer.picks);
  if ( answer?.grapple ) {
    // A grapple is still a hit, so it still builds Cadence
    const p = K.plan(subject, { target: found.actors[0], facts: found.facts, picks: answer.picks });
    if ( !counted.has(message.id) ) await K.commit(subject.actor, p);
    counted.add(message.id);
    const a = subject.actor.system;
    const dc = 8 + a.attributes.prof + Math.max(a.abilities.str.mod, a.abilities.dex.mod);
    return S.say(subject.actor, `<strong>${S.esc(subject.actor.name)}</strong> wraps the whip around ${who || "the target"} instead of dealing damage. Large or smaller creatures are grappled, escape DC ${dc}.`);
  }
}

/** A full-size damage button on the attack roll itself, for rolling later. */
function addDamageButton(message, html) {
  if ( (message.type !== "attack") || !(message.isAuthor || game.user.isGM) ) return;
  const found = damageFor(message);
  if ( !found || (found.all.length && !found.hits.length) ) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "rr-roll-damage";
  button.innerHTML = `<i class="fa-solid fa-burst" inert></i> Roll Damage${found.config.isCritical ? " (Critical)" : ""}`;
  button.addEventListener("click", () => rollDamageFor(message));
  (html.querySelector(".message-content") ?? html).append(button);
}

/* ---------------------------------------------- */
/*  Applying hits on their own                    */
/* ---------------------------------------------- */

/** Once damage is rolled, it's too late to Parry. */
function closeParry(message) {
  const id = (message.type === "damage") && message.flags?.[MOD]?.attackId;
  if ( id ) globalThis.document?.querySelectorAll(`[data-message-id="${id}"] .rr-parry-button`).forEach(b => b.remove());
}

/** When attack damage is rolled, the active GM's game applies it to every target that was hit. */
async function onMessage(message) {
  if ( !S.isActive() || (message.type !== "damage") || !S.setting("autoApply") ) return;
  if ( !message.flags?.[MOD]?.hit?.attack ) return;
  let attack = game.messages.get(message.flags[MOD].attackId);
  if ( !attack ) {
    const origin = message.getOriginatingMessage();
    if ( origin && (origin !== message) ) attack = origin.getAssociatedRolls("attack").pop();
  }
  const targets = (attack?.system.evaluatedTargets ?? []).filter(t => !t.isMiss);
  if ( !targets.length ) return;
  const damages = message.rolls.filter(r => !(r.options.type in HEALING())).map(r => ({
    value: Math.max(0, r.total), type: r.options.type, properties: new Set(r.options.properties ?? [])
  }));
  if ( !damages.length ) return;
  const names = [];
  for ( const t of targets ) {
    const actor = fromUuidSync(t.token ?? "", { strict: false })?.actor ?? fromUuidSync(t.actor ?? "", { strict: false });
    if ( !actor ) continue;
    const options = message.system.getDamageApplicationOptions({ multiplier: 1 });
    await actor.applyDamage(damages, {
      ...options, isDelta: true, origin: message, originatingMessage: message, rrParry: resultOf(attack, actor)?.won === true
    });
    names.push(t.name);
  }
  if ( names.length ) await message.setFlag(MOD, "applied", names);
}

function onRenderMessage(message, html) {
  addParry(message, html);
  addDamageButton(message, html);
  const f = message.flags?.[MOD];
  if ( !f ) return;
  if ( f.applied?.length ) {
    const note = document.createElement("p");
    note.className = "rr-applied";
    note.textContent = `Already applied to ${f.applied.join(", ")}`;
    (html.querySelector(".message-content") ?? html).append(note);
  }
  for ( const button of html.querySelectorAll("[data-rr-hold]") ) {
    const archon = fromUuidSync(button.dataset.rrHold, { strict: false });
    if ( !archon?.isOwner || f.held || f.undone ) continue;
    button.hidden = false;
    button.addEventListener("click", () => {
      button.disabled = true;
      K.askGM("holdLine", { archon: archon.uuid, target: f.undo.uuid, lost: f.lost, message: message.id });
    });
  }
  const snap = html.querySelector("[data-rr-snap]");
  if ( snap && f.snap ) {
    const actor = fromUuidSync(f.snap.uuid, { strict: false });
    if ( !actor?.isOwner ) snap.remove();
    else snap.addEventListener("click", async () => {
      const razor = S.razorsOf(actor)[0];
      if ( !razor || !K.canReact(actor, true) ) return ui.notifications.warn(`${actor.name} has no reaction left.`);
      snap.disabled = true;
      fromUuidSync(f.snap.at ?? "", { strict: false })?.object?.setTarget(true, { releaseOthers: true });
      const c = K.get(actor);
      await K.set(actor, { react: c.react + 1, snaps: c.snaps + 1, "armed.snap": true });
      razor.system.activities.get(ACT.whip)?.use();
    });
  }
  const undo = html.querySelector("[data-rr-undo]");
  if ( undo && f.undo && game.user.isGM ) {
    undo.hidden = false;
    if ( f.undone ) {
      undo.disabled = true;
      undo.textContent = "Undone";
    } else undo.addEventListener("click", async () => {
      undo.disabled = true;
      const actor = await fromUuid(f.undo.uuid);
      if ( !actor ) return ui.notifications.warn("That creature is gone.");
      await S.restore(actor, f.undo.before);
      if ( (f.undo.before.hp.value > 0) && actor.statuses.has("stable") ) await actor.toggleStatusEffect("stable", { active: false });
      await message.setFlag(MOD, "undone", true);
    });
  }
}

/** Class moves post one short card: the move's name and what it does. */
function onCreateUsage(activity, message) {
  if ( !S.itemFlags(activity.item).feature || !activity.description?.chatFlavor ) return;
  const system = message.data?.system;
  if ( !system ) return;
  system.description = "";
  if ( system.item && activity.name ) system.item.name = activity.name;
  if ( system.item && activity.img?.startsWith("icons/") ) system.item.img = activity.img;
}

/** An enemy misses a Zephyr: offer the Snap Back. */
async function offerSnapBack(message) {
  if ( (message.type !== "attack") || !S.isActive() ) return;
  const attacker = message.getAssociatedActivity?.()?.actor;
  for ( const t of (message.system.evaluatedTargets ?? []).filter(t => t.isMiss) ) {
    const actor = K.resolve(t);
    if ( !attacker || !actor || !K.has(actor, "zephyr/snap-back") || !K.canReact(actor, true) || !S.razorsOf(actor).length ) continue;
    const feet = K.distance(actor, attacker);
    if ( (feet !== null) && (feet > (K.has(actor, "lashmaster/long-lash") ? 20 : 15)) ) continue;
    const at = S.combatOf(attacker)?.combatants.find(c => c.actor?.uuid === attacker.uuid)?.token?.uuid ?? null;
    await S.say(actor, `<p><strong>${S.esc(attacker.name)}</strong> misses ${S.esc(actor.name)}.</p>
      <button type="button" data-rr-snap><i class="fa-solid fa-bolt" inert></i> Snap Back (reaction)</button>`, { snap: { uuid: actor.uuid, at } });
  }
}

/** Resting refills shields, resets Wound Seal and clears anything but fried gear. */
async function onRest(actor) {
  await K.onRest(actor);
  const gear = S.actorFlags(actor).gear;
  if ( !gear ) return;
  const updates = {};
  for ( const [id, g] of Object.entries(gear) ) {
    const change = { shield: null, shieldOff: null, sealUsed: null };
    if ( g?.emp && !g.emp.fried ) change.emp = null;
    Object.assign(updates, S.gearUpdate(id, change));
  }
  await actor.update(updates);
}

export function registerCombat() {
  Hooks.on("dnd5e.preUseActivity", onPreUse);
  Hooks.on("dnd5e.postUseActivity", onPostUse);
  Hooks.on("dnd5e.preCreateUsageMessage", onCreateUsage);
  Hooks.on("dnd5e.preRollAttack", onPreAttack);
  Hooks.on("dnd5e.postRollAttack", onPostAttack);
  Hooks.on("dnd5e.preRollDamage", onPreDamage);
  Hooks.on("dnd5e.rollDamage", onRolledDamage);
  Hooks.on("createChatMessage", offerSnapBack);
  Hooks.on("dnd5e.preCalculateDamage", onPreCalculate);
  Hooks.on("dnd5e.calculateDamage", onCalculate);
  Hooks.on("dnd5e.preApplyDamage", onPreApply);
  Hooks.on("dnd5e.applyDamage", onApplied);
  Hooks.on("dnd5e.restCompleted", onRest);
  Hooks.on("createChatMessage", onMessage);
  Hooks.on("createChatMessage", closeParry);
  Hooks.on("dnd5e.renderChatMessage", onRenderMessage);
}
