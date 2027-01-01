import test from "node:test"; import assert from "node:assert/strict";
import { attackMessage, parryTotal, Actor, fight, go, hit, damageMessage, settle, dialogAnswer, log, nextDice, NSheet } from "./env.mjs";
const S = await import("../red-rising-5e/scripts/state.mjs"), R = await import("../red-rising-5e/scripts/rules.mjs"), E = await import("../red-rising-5e/scripts/emp.mjs"), C = await import("../red-rising-5e/scripts/combat.mjs");
const B = "rrBlade000000000", W = "rrWhip0000000000", F = "rrFire0000000000"; const eq = assert.equal; let n = 0;
const gold = (gear = ["Standard Razor", "PulseArmor", "Aegis"], o = {}) => new Actor(`Gold${n++}`, { gear, ...o });
const hp = a => a.system.attributes.hp.value, d = a => S.defenses(a), names = a => a.effects.map(e => e.name).sort();
const dice4 = v => nextDice.push((v - 0.5) / 4);
const ammo = () => new Actor(`Shooter${n++}`, { gear: ["RailRifle", "PulseRifle", "Plasma Rifle", "RecoilRifle (Coilgun)", "Uranium Rifle", "Blackspår", "PulseDagger", "ForcePike", "Sarissa Missile Launcher", "Standard Razor", "SlingBlade", "Ambi-Rifle"] });

test("the handbook's own example: 22 then 20 into shield 30 and DR 3 costs 9 HP", async () => {
  const g = gold(["PulseArmor"]), s = ammo(); fight(g, s);
  await hit(g, damageMessage(s, "Ambi-Rifle", F, 22)); eq(d(g).shield, 8); eq(hp(g), 95);
  dice4(3); await hit(g, damageMessage(s, "Ambi-Rifle", F, 20)); eq(hp(g), 86); eq(d(g).shieldUp, false);
});
test("an overheated shield comes back full after the rolled rounds, not before", async () => {
  const g = gold(["PulseArmor"]), s = ammo(), c = fight(g, s); await go(c, 2, 1);
  dice4(2); await hit(g, damageMessage(s, "Ambi-Rifle", F, 40));
  await go(c, 3, 1); eq(d(g).shieldUp, false); await go(c, 4, 0); eq(d(g).shieldUp, false); await go(c, 4, 1); eq(d(g).shield, 30);
});
test("razor blade skips shield and DR; whip doesn't", async () => {
  const g = gold(["PulseArmor"]), s = gold(); fight(g, s);
  await hit(g, damageMessage(s, "Standard Razor", B, 18)); eq(hp(g), 77); eq(d(g).shield, 30);
  await hit(g, damageMessage(s, "Standard Razor", W, 12)); eq(hp(g), 77); eq(d(g).shield, 18);
});
test("pulse doubles against shields", () => {
  const h = { shieldFactor: 2 }, p = v => ({ parts: [{ value: v, type: "force" }], hit: h, target: { shield: 30, dr: 3 } });
  let r = R.soak(p(10)); eq(r.shieldLeft, 10); eq(r.hp, 0); r = R.soak(p(20)); eq(r.shieldLeft, 0); eq(r.shield, 15); eq(r.hp, 2);
});
test("pulseRifle through the real pipeline", async () => { const g = gold(["PulseArmor"]), s = ammo(); fight(g, s); await hit(g, damageMessage(s, "PulseRifle", F, 20)); eq(hp(g), 93); eq(d(g).shieldUp, false); });
test("recoilRifle does half to a shield", async () => { const g = gold(["PulseArmor"]), s = ammo(); fight(g, s); await hit(g, damageMessage(s, "RecoilRifle (Coilgun)", F, 20)); eq(d(g).shield, 20); eq(hp(g), 95); });
test("melt ignores DR but the shield still stops it", async () => {
  const g = gold(["RecoilArmor"]), s = ammo(); fight(g, s); await hit(g, damageMessage(s, "Ambi-Rifle", F, 10)); eq(hp(g), 88); await hit(g, damageMessage(s, "Plasma Rifle", F, 10)); eq(hp(g), 78);
  const p = gold(["PulseArmor"]); await hit(p, damageMessage(s, "Plasma Rifle", F, 10)); eq(d(p).shield, 20);
});
test("blackspår passes through shield and DR; pulseDagger only on a crit", async () => {
  const s = ammo(); let g = gold(["PulseArmor"]); fight(g, s); await hit(g, damageMessage(s, "Blackspår", F, 14)); eq(hp(g), 81); eq(d(g).shield, 30);
  g = gold(["PulseArmor"]); await hit(g, damageMessage(s, "PulseDagger", F, 9)); eq(d(g).shield, 12);
  g = gold(["PulseArmor"]); await hit(g, damageMessage(s, "PulseDagger", F, 9, { critical: true })); eq(hp(g), 89);
});
test("DR leaves fire and lightning alone", () => { eq(R.soak({ parts: [{ value: 10, type: "fire" }], target: { dr: 3 } }).hp, 10); eq(R.soak({ parts: [{ value: 5, type: "slashing" }, { value: 5, type: "fire" }], target: { dr: 3 } }).hp, 7); });
test("rail: a second hit in the round does 1d8 more to the shield, a new round doesn't", async () => {
  const g = gold(["PulseArmor"]), s = ammo(), c = fight(g, s); await hit(g, damageMessage(s, "RailRifle", F, 5)); eq(d(g).shield, 25);
  nextDice.push(0.49); await hit(g, damageMessage(s, "RailRifle", F, 5)); eq(d(g).shield, 16); await go(c, 2, 0); await hit(g, damageMessage(s, "RailRifle", F, 5)); eq(d(g).shield, 11);
});
test("a crit hits the generator: off until the end of their next turn, points kept", async () => {
  const s = ammo(), g = gold(["PulseArmor"]), c = fight(s, g); await hit(g, damageMessage(s, "Ambi-Rifle", F, 10, { critical: true })); eq(d(g).shieldUp, false);
  await go(c, 1, 1); eq(d(g).shieldUp, false); await go(c, 2, 0); eq(d(g).shield, 20);
});
const parry = m => t => CONFIG.queries["red-rising-5e.startParry"]({ message: m.id, target: t.uuid });
const cut = (s, t, m, dice = 21) => { const x = damageMessage(s, "Standard Razor", B, dice); x.flags["red-rising-5e"].attackId = m.id; return hit(t, x); };
test("Parry: a reaction, rolled with advantage against the attack roll, for half damage", async () => {
  const g = gold(), s = gold(), c = fight(g, s); parryTotal.value = 20; let m = attackMessage(s, "Standard Razor", B, g, { total: 20 });
  eq(await parry(m)(g), true); eq(log.rolls.at(-1), "2d20kh + 5"); eq(S.parryBlock(g), "Reaction used"); await cut(s, g, m); eq(hp(g), 85); // a tie is enough
  m = attackMessage(s, "Standard Razor", B, g); eq(await parry(m)(g), false); await cut(s, g, m); eq(hp(g), 64);
  await go(c, 2, 1); eq(S.parryBlock(g), "Reaction used"); await go(c, 3, 0); eq(S.parryBlock(g), null);
  parryTotal.value = 19; m = attackMessage(s, "Standard Razor", B, g, { total: 20 }); eq(await parry(m)(g), true); await cut(s, g, m, 10); eq(hp(g), 54); eq(S.parryBlock(g), "Reaction used"); // failing still costs it
});
test("Parry can't touch a critical, comes too late after damage, and needs a real target", async () => {
  const g = gold(), s = gold(), o = gold(); fight(g, s, o); parryTotal.value = 30;
  eq(await parry(attackMessage(s, "Standard Razor", B, g, { critical: true }))(g), false); eq(await parry(attackMessage(s, "Standard Razor", B, g, { flags: { noParry: true } }))(g), false);
  const m = attackMessage(s, "Standard Razor", B, g); eq(await parry(m)(o), false); game.messages.set("late", { id: "late", type: "damage", flags: { "red-rising-5e": { attackId: m.id } } }); eq(await parry(m)(g), false); eq(S.parryBlock(g), null); eq(hp(g), 95);
});
test("no Parry without proficiency, a razor, or against a gun", async () => {
  const s = gold(), t = ammo(); log.dialogs = 0;
  for ( const [g, a, w, k] of [[gold(["Standard Razor"], { prof: 0 }), s, "Standard Razor", B], [gold(["Training Razor"]), s, "Standard Razor", B], [gold(["Standard Razor"]), t, "Ambi-Rifle", F]] ) { fight(g, a); eq(await parry(attackMessage(a, w, k, g))(g), false); await hit(g, damageMessage(a, w, k, 10)); eq(hp(g), 85); }
  eq(log.dialogs, 0);
});
test("the damage window: by hand never asks, Ask me asks, Always just rolls", async () => {
  for ( const [mode, yes, asks, won] of [["never", false, 0, undefined], ["ask", true, 1, true], ["ask", false, 1, undefined], ["always", false, 0, true]] ) {
    const g = gold(), s = gold(); fight(g, s); await g.update({ "flags.red-rising-5e.parryMode": mode }); parryTotal.value = 30; log.asked.length = 0; dialogAnswer.value = o => /Parry/.test(o.window.title) ? yes : null;
    const m = attackMessage(s, "Standard Razor", B, g); Hooks.callAll("dnd5e.postRollAttack", [{ total: 20, parent: m }], { subject: s.items.get("Standard Razor").system.activities.get(B) }); await settle();
    eq(log.asked.filter(o => /Parry/.test(o.window.title)).length, asks, mode); eq(Object.values(m.flags["red-rising-5e"].parry ?? {})[0]?.won, won, mode);
  }
  dialogAnswer.value = true;
});
test("no Parry in the air on gravBoots", () => { const g = gold(["Standard Razor", "GravBoots"]); g.tokens = [{ elevation: 30 }]; eq(S.parryBlock(g), null); g.flags["red-rising-5e"] = { gear: { GravBoots: { on: true } } }; eq(S.parryBlock(g), "Flying on gravBoots"); });
test("resistance applies before the shield, like normal 5e", async () => { const g = gold(["PulseArmor"], { dr: ["fire"] }), s = ammo(); fight(g, s); await hit(g, damageMessage(s, "Plasma Rifle", F, 20)); eq(d(g).shield, 20); });
test("EMP: shield, servos and Aegis die, armor turns into a cage, then all of it comes back", async () => {
  const g = gold(), c = fight(g); await S.syncEffects(g); assert.deepEqual(names(g), ["PulseArmor"]); eq(g.system.attributes.ac.value, 22);
  dice4(2); await E.detonate("basic", [g]); await settle();
  assert.deepEqual(names(g), ["Aegis (off)", "PulseArmor (no power)"]); eq(g.system.attributes.ac.value, 20); eq(d(g).shield, 0);
  const cage = g.effects.find(e => e.name.includes("no power")).system.changes; eq(cage.find(x => x.key.endsWith("walk")).value, "5"); eq(cage.filter(x => x.value === "-1").length, 2);
  await go(c, 2, 0); eq(d(g).shield, 0); await go(c, 3, 0); eq(d(g).shield, 30); await settle(); assert.deepEqual(names(g), ["PulseArmor"]); eq(g.system.attributes.ac.value, 22);
});
test("razors keep working in an EMP and powered guns don't", async () => {
  const s = ammo(); fight(s); dice4(4); await E.detonate("basic", [s]); await settle(); const use = w => Hooks.call("dnd5e.preUseActivity", s.items.get(w).system.activities.values().next().value);
  eq(use("RailRifle"), false); eq(use("Standard Razor"), true); eq(use("Ambi-Rifle"), true); eq(use("SlingBlade"), true);
});
test("burnout: failed save fries for 24 hours, even after the fight; a made save is 1d4 rounds", async () => {
  const bad = gold(), good = gold(); good.dexSave = 20; const c = fight(bad, good); dice4(1); await E.detonate("burnout", [bad, good]); await settle();
  await go(c, 2, 0); eq(d(good).shield, 30); eq(d(bad).shield, 0); game.combats.length = 0; game.combat = null; Hooks.callAll("deleteCombat", c); await settle(); eq(d(bad).shield, 0);
  dice4(1); fight(bad); await E.detonate("basic", [bad]); await settle(); eq(S.gearState(bad, "PulseArmor").emp.fried, true); eq(S.gearState(bad, "PulseArmor").emp.at, null);
  game.combats.length = 0; game.combat = null; game.time.worldTime += 86400; Hooks.callAll("updateWorldTime"); await settle(); eq(d(bad).shield, 30);
});
test("starShell: hull takes the damage, DR 8, and a basic EMP only lasts to the end of its next turn", async () => {
  const p = gold(["StarShell"]), s = ammo(), c = fight(s, p); await hit(p, damageMessage(s, "Ambi-Rifle", F, 20)); eq(d(p).hull, 108); eq(hp(p), 95);
  await hit(p, damageMessage(s, "Uranium Rifle", F, 20)); eq(d(p).hull, 68); await hit(p, damageMessage(s, "Standard Razor", B, 10)); eq(d(p).hull, 58);
  dice4(4); await E.detonate("basic", [p]); await settle(); eq(p.effects.find(e => e.name.includes("no power")).system.changes.find(x => x.key.endsWith("walk")).value, "0");
  await go(c, 1, 1); eq(S.isDown(p, S.armorOf(p)), true); await go(c, 2, 0); eq(S.isDown(p, S.armorOf(p)), false);
  await hit(p, damageMessage(s, "Uranium Rifle", F, 30)); eq(d(p).hull, 0); eq(hp(p), 93); await go(c, 5, 0); eq(S.isDown(p, S.armorOf(p)), true);
});
test("Wound Seal: 2d4 once when dropped below half, and stable at 0", async () => {
  const g = gold(["RecoilArmor"], { hp: 40 }), s = ammo(); fight(g, s); nextDice.push(0.6, 0.6); await hit(g, damageMessage(s, "Ambi-Rifle", F, 28)); eq(hp(g), 21);
  await g.update({ "system.attributes.hp.value": 40 }); await hit(g, damageMessage(s, "Ambi-Rifle", F, 28)); eq(hp(g), 15); await hit(g, damageMessage(s, "Ambi-Rifle", F, 40)); eq(hp(g), 0); assert(g.statuses.has("stable"));
  await g.update({ "system.attributes.hp.value": 40 }); Hooks.callAll("dnd5e.restCompleted", g); await settle(); await hit(g, damageMessage(s, "Ambi-Rifle", F, 28)); eq(hp(g), 19);
});
test("Undo puts back HP, shield, overheating and Parry", async () => {
  const g = gold(), s = ammo(); fight(g, s); const before = JSON.stringify([hp(g), d(g).shield, d(g).shieldUp]); await hit(g, damageMessage(s, "PulseRifle", F, 40)); assert.notEqual(JSON.stringify([hp(g), d(g).shield, d(g).shieldUp]), before);
  const card = log.chat.filter(m => m.flags?.["red-rising-5e"]?.undo?.uuid === g.uuid).pop(); await S.restore(g, card.flags["red-rising-5e"].undo.before); await settle(); eq(JSON.stringify([hp(g), d(g).shield, d(g).shieldUp]), before);
});
test("Overkill crits a person with no armor, but not an armored one", () => {
  const s = ammo(), bare = new Actor(`Red${n++}`, { type: "npc", gear: ["SlingBlade"] }), clad = gold(); game.user.targets = new Set([{ actor: bare }]); eq(damageMessage(s, "RailRifle", F, 5).config.isCritical, true); eq(damageMessage(s, "Ambi-Rifle", F, 5).config.isCritical, false);
  game.user.targets = new Set([{ actor: clad }]); eq(damageMessage(s, "RailRifle", F, 5).config.isCritical, false); game.user.targets = new Set();
});
test("duroArmor counts for nothing against razors, ion and pulse", () => {
  const t = gold(["DuroArmor", "Aegis"]), s = ammo(); const ac = w => { const m = { data: { system: { targets: [{ actor: t.uuid, ac: 19 }] } } }; Hooks.call("dnd5e.preRollAttack", { subject: { item: s.items.get(w) } }, {}, m); return m.data.system.targets[0].ac; };
  eq(ac("Ambi-Rifle"), 19); eq(ac("Standard Razor"), 16); eq(ac("PulseRifle"), 16);
});
test("damage is applied on its own to whoever the attack hit, and nobody else", async () => {
  const s = ammo(), a = gold(["RecoilArmor"]), b = gold(["RecoilArmor"]); fight(s, a, b); const msg = damageMessage(s, "Ambi-Rifle", F, 13);
  const attack = { system: { evaluatedTargets: [{ actor: a.uuid, name: "a", isMiss: false }, { actor: b.uuid, name: "b", isMiss: true }] } }; msg.getOriginatingMessage = () => ({ getAssociatedRolls: () => [attack] });
  Hooks.callAll("createChatMessage", msg); await settle(); eq(hp(a), 85); eq(hp(b), 95);
});
test("form is remembered, and a second switch in one turn is called out", async () => {
  const g = gold(); fight(g); const r = g.items.get("Standard Razor"); await C.setForm(r, "whip", { attack: true }); eq(S.formOf(r), "whip"); log.notes.length = 0; await C.setForm(r, "blade", { attack: true }); eq(log.notes.length, 1); await go(game.combat, 2, 0); log.notes.length = 0; await C.setForm(r, "whip", { attack: true }); eq(log.notes.length, 0);
});
test("typing HP by hand skips all of this", async () => { const g = gold(); await g.applyDamage(10); await settle(); eq(hp(g), 85); eq(d(g).shield, 30); });
test("healing isn't touched", async () => { const g = gold(); await g.update({ "system.attributes.hp.value": 50 }); await g.applyDamage([{ value: 10, type: "healing" }], {}); await settle(); eq(hp(g), 60); });
test("turning the Aegis off drops 2 AC", async () => { const g = gold(); await S.setGear(g, "Aegis", { off: true }); await settle(); eq(g.system.attributes.ac.value, 20); await S.setGear(g, "Aegis", { off: null }); await settle(); eq(g.system.attributes.ac.value, 22); });
test("Combat tab is second, and Spells hides without spells", () => { const T = dnd5e.applications.actor.CharacterActorSheet; eq(T.TABS[1].tab, "rrCombat"); eq(Object.keys(T.PARTS).at(-1), "tabs"); eq(T.TABS.find(t => t.tab === "spells").condition({ itemTypes: { spell: [] } }), false); eq(NSheet.TABS[1].tab, "rrCombat"); });
test("ten thousand random hits: nothing is lost, invented or negative", () => {
  const r = m => Math.floor(Math.random() * m); for ( let i = 0; i < 1e4; i++ ) { const o = { parts: [{ value: r(60), type: "slashing" }, { value: r(20), type: "fire" }], hit: { shieldFactor: [0.5, 1, 2][r(3)], skipDR: !r(3), skipShield: !r(3) }, target: { shield: r(50), dr: r(9), hull: r(2) * r(120) }, parry: !r(2) }; const x = R.soak(o); eq(x.parried + x.shield + x.dr + x.hull + x.hp, x.incoming); assert([x.shield, x.dr, x.hull, x.hp, x.shieldLeft, x.hullLeft].every(v => v >= 0 && Number.isInteger(v)), JSON.stringify([o, x])); }
});

test("starShell: a razor ignores its DR in both forms, so 20 is 20 off the hull", async () => {
  const p = gold(["StarShell"]), s = gold(); fight(s, p); await hit(p, damageMessage(s, "Standard Razor", W, 20)); eq(d(p).hull, 100); await hit(p, damageMessage(s, "Standard Razor", B, 20)); eq(d(p).hull, 80);
});
test("a hit with no saved info still works out the weapon", async () => {
  const p = gold(["PulseArmor"]), s = gold(); fight(s, p); const m = damageMessage(s, "Standard Razor", B, 20); m.flags = {}; m.getAssociatedActivity = () => s.items.get("Standard Razor").system.activities.get(B); await hit(p, m); eq(hp(p), 75); eq(d(p).shield, 30);
});
test("gravBoots: off at first, turning them on equips them and adds the flying effect, EMP removes it", async () => {
  const g = gold(["GravBoots"]), b = g.items.get("GravBoots"), c = fight(g); b.system.equipped = false; await S.syncEffects(g); eq(g.effects.length, 0);
  await S.toggleGear(g, b); await settle(); eq(b.system.equipped, true); assert.deepEqual(names(g), ["GravBoots (on)"]); assert.deepEqual([g.effects[0].system.changes[0].key, g.effects[0].system.changes[0].value], ["system.attributes.movement.speeds.fly", "60"]);
  dice4(1); await E.detonate("basic", [g]); await settle(); eq(g.effects.length, 0); await go(c, 2, 0); await settle(); eq(g.effects.length, 1); await S.toggleGear(g, b); await settle(); eq(g.effects.length, 0); eq(b.system.equipped, true);
});
test("a critical skips the window that could undo it; a normal hit doesn't", () => {
  const s = gold(); let m = damageMessage(s, "Standard Razor", B, 9, { critical: true }); eq(m.dialog.configure, false); eq(m.config.isCritical, true); eq(damageMessage(s, "Standard Razor", B, 9).dialog.configure, undefined);
});
test("weapon attacks don't post the item card", () => { const s = gold(), m = {}; Hooks.call("dnd5e.preUseActivity", Object.assign(s.items.get("Standard Razor").system.activities.get(B), {}), {}, {}, m); eq(m.create, false); });
test("a hit opens the damage window, and the answer rolls a critical with the right targets", async () => {
  const s = gold(), t = gold(), act = s.items.get("Standard Razor").system.activities.get(B); let got; act.rollDamage = async (...a) => { got = a; };
  const attack = { id: "atk1", type: "attack", flags: {}, setFlag: async () => {}, rolls: [{ total: 27, isCritical: true }], getAssociatedActivity: () => act, system: { evaluatedTargets: [{ actor: t.uuid, name: "T", isMiss: false }], toObject: () => ({ targets: ["T"] }) } };
  dialogAnswer.value = { roll: true, extra: "" }; Hooks.callAll("dnd5e.postRollAttack", [{ total: 27, parent: attack }], { subject: act }); await settle();
  eq(got[0].isCritical, true); eq(got[1].configure, false); eq(got[2].data.flags["red-rising-5e"].attackId, "atk1"); assert.deepEqual(got[2].data.system.targets, ["T"]);
  got = null; attack.system.evaluatedTargets[0].isMiss = true; Hooks.callAll("dnd5e.postRollAttack", [{ total: 5, parent: attack }], { subject: act }); await settle(); eq(got, null); dialogAnswer.value = true;
  attack.system.evaluatedTargets[0].isMiss = false; game.messages.set("atk1", attack); const msg = damageMessage(s, "Standard Razor", B, 30); msg.flags["red-rising-5e"].attackId = "atk1"; await t.update({ "flags.red-rising-5e.parryMode": "never" }); Hooks.callAll("createChatMessage", msg); await settle(); eq(hp(t), 65);
});

test("effects: right ones, right order, sent to everyone, and hidden tokens stay hidden", async () => {
  const sent = []; const scene = { id: "s1" }; game.socket = { emit: (n, x) => sent.push(x), on() {} }; const drawn = []; globalThis.requestAnimationFrame = () => drawn.push(1); game.settings.values.core = 0; game.settings.values.globalInterfaceVolume = 0; const spots = {};
  Object.assign(canvas, { ready: true, scene, dimensions: { size: 100, distancePixels: 20 }, tokens: { controlled: [], get: i => spots[i] } });
  const place = (a, visible = true) => { spots[a.id] = { center: { x: 0, y: 0 }, w: 100, h: 100, visible }; a.token = { id: a.id, parent: scene, elevation: 0 }; };
  const g = gold(["PulseArmor"]), s = gold(), gun = ammo(); fight(g, s, gun); [g, s, gun].forEach(a => place(a)); const last = () => sent.at(-1).steps.map(x => x.name);
  await hit(g, damageMessage(s, "Standard Razor", B, 9)); assert.deepEqual(last(), ["blade"]); await hit(g, damageMessage(s, "Standard Razor", W, 9)); assert.deepEqual(last(), ["whip", "shield"]); eq(sent.at(-1).steps[1].wait, 225); eq(sent.at(-1).steps[0].bleeds, false); eq(sent.at(-2).steps[0].bleeds, true);
  await hit(g, damageMessage(gun, "Ambi-Rifle", F, 50)); assert.deepEqual(last(), ["shield", "overheat"]); assert(drawn.length); await E.detonate("heavy", [g, s]); eq(last()[0], "emp"); eq(sent.at(-1).steps[0].feet, 30);
  canvas.ready = false; delete g.token; delete s.token;
});
/* Draws a card the way Foundry and then D&D 5e do: core hook, D&D 5e replaces the content, D&D 5e's hook. */
test("chat buttons survive D&D 5e rebuilding the attack card", async () => {
  const { JSDOM } = await import("jsdom"); const dom = new JSDOM("<body></body>"); globalThis.document = dom.window.document;
  const draw = m => { const html = document.createElement("li"); html.innerHTML = '<div class="message-content">core</div>'; Hooks.callAll("renderChatMessageHTML", m, html); html.querySelector(".message-content").innerHTML = "<div>attack card</div>"; Hooks.callAll("dnd5e.renderChatMessage", m, html); return html; };
  const g = gold(), s = gold(); fight(s, g); parryTotal.value = 30; const m = attackMessage(s, "Standard Razor", B, g); m.isAuthor = true;
  let html = draw(m); eq(html.querySelectorAll(".rr-parry-button").length, 1); eq(html.querySelectorAll(".rr-roll-damage").length, 1);
  html.querySelector(".rr-parry-button").dispatchEvent(new dom.window.Event("click")); await settle(); eq(Object.values(m.flags["red-rising-5e"].parry)[0].won, true);
  html = draw(m); eq(html.querySelectorAll(".rr-parry-button").length, 0); assert.match(html.textContent, /Parries: 30 against 20/);
  assert.match(draw(attackMessage(s, "Standard Razor", B, g)).textContent, /can't Parry: Reaction used/);
  const c = gold(); fight(s, c); assert.match(draw(attackMessage(s, "Standard Razor", B, c, { critical: true })).textContent, /can't Parry: Critical/);
  const gray = ammo(); assert.doesNotMatch(draw(attackMessage(gray, "Ambi-Rifle", F, c)).textContent, /Parry/); assert.doesNotMatch(draw(attackMessage(s, "Standard Razor", B, gold(["PulseArmor"]))).textContent, /Parry/);
  delete globalThis.document;
});
