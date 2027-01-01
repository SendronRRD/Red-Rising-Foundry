// Reads the current Player's Handbook text and writes the module's compendium packs.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { buildClasses } from "./classes.mjs";
import { buildColors } from "./colors.mjs";
const OUT = path.resolve("red-rising-5e"), TMP = path.resolve("tmp-packs");
const text = fs.readFileSync("/home/claude/work/phb.txt", "utf8").replaceAll("&nbsp;", " ").replaceAll("\r", "");
const MOD = "red-rising-5e";
// Raise this for every release. Foundry offers an update when the number on GitHub is higher.
const VERSION = "0.5.3";
const REPO = "https://github.com/SendronRRD/Red-Rising-Foundry";
const RAW = "https://raw.githubusercontent.com/SendronRRD/Red-Rising-Foundry/main";
const ACT = { blade: "rrBlade000000000", whip: "rrWhip0000000000", fire: "rrFire0000000000", extra: "rrExtraShot00000", spray: "rrSpray000000000" };
const A62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const id = s => Array.from(crypto.createHash("sha256").update(s).digest().subarray(0, 16), b => A62[b % 62]).join("");
const slug = s => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const stats = { coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2" };

/* ---- reading the book ---- */
function table(title) {
  const lines = text.split("\n");
  const at = lines.findIndex((l, n) => (l.trim() === `##### ${title}`) && lines.slice(n + 1, n + 6).some(x => x.startsWith("|")));
  if ( at < 0 ) throw new Error(`No table: ${title}`);
  const from = lines.findIndex((l, n) => (n > at) && l.startsWith("|"));
  const rows = [];
  for ( const line of lines.slice(from) ) {
    if ( !line.startsWith("|") ) break;
    rows.push(line.split("|").slice(1, -1).map(c => c.trim()));
  }
  const [head, , ...body] = rows;
  let group = "";
  return body.flatMap(r => {
    if ( r[0].startsWith("**") ) { group = r[0].replaceAll("*", ""); return []; }
    return [{ group, ...Object.fromEntries(head.map((h, i) => [h, r[i]])) }];
  });
}
const inline = s => s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>");
function entry(name) {
  const lines = text.split("\n");
  const at = lines.findIndex(l => l === `#### ${name}` || l.startsWith(`#### ${name} (`));
  if ( at < 0 ) throw new Error(`No entry: ${name}`);
  let rarity = "";
  const html = []; let list = [];
  const flush = () => { if ( list.length ) html.push(`<ul>${list.map(l => `<li>${l}</li>`).join("")}</ul>`); list = []; };
  for ( const l of lines.slice(at + 1) ) {
    if ( /^#|^\\page|^<|^\||^```/.test(l) ) break;
    if ( !l.trim() ) continue;
    if ( /^\*[^*]/.test(l) && !rarity && !html.length ) { rarity = l.match(/very rare|uncommon|common|rare|legendary/)?.[0] ?? ""; continue; }
    if ( l.startsWith("- ") ) { list.push(inline(l.slice(2))); continue; }
    flush(); html.push(`<p>${inline(l)}</p>`);
  }
  flush();
  return { rarity: rarity === "very rare" ? "veryRare" : rarity, html: html.join("") };
}
const num = s => Number(String(s).replace(/[^\d.]/g, "")) || 0;
const weight = s => s.includes("1/2") ? 0.5 : s.includes("tons") ? num(s) * 2000 : num(s);
const dmg = s => { const m = s.match(/(\d+)d(\d+)\s*(\w+)?/); return m ? { number: +m[1], denomination: +m[2], type: m[3] } : null; };

/* ---- item parts ---- */
const part = (d, bonus = "") => ({ number: d?.number ?? null, denomination: d?.denomination ?? 0, bonus, types: d?.type ? [d.type] : [], custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } });
const activity = (_id, type, name, extra = {}) => ({
  _id, type, name, sort: 0, img: "",
  activation: { type: "action", value: 1, condition: "", override: false },
  consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
  description: { chatFlavor: "", value: "" }, duration: { concentration: false, value: "", units: "inst", special: "", override: false },
  effects: [], range: { units: "ft", special: "", override: false },
  target: { template: { count: "", contiguous: false, type: "", size: "", width: "", height: "", units: "ft" }, affects: { count: "", type: "", choice: false, special: "" }, prompt: true, override: false },
  uses: { spent: 0, max: "", recovery: [] }, ...extra
});
const spend = n => ({ targets: [{ type: "itemUses", target: "", value: String(n), scaling: { mode: "", formula: "" } }], scaling: { allowed: false, max: "" }, spellSlot: true });
const attack = (_id, name, kind, includeBase, parts, extra = {}) => activity(_id, "attack", name, {
  attack: { ability: "", bonus: "", critical: { threshold: extra.threshold ?? null }, flat: false, type: { value: kind, classification: "weapon" } },
  damage: { critical: { bonus: "" }, includeBase, parts }, ...extra.more
});
const save = (_id, name, ability, dc, onSave, parts, template, more = {}) => activity(_id, "save", name, {
  damage: { onSave, parts }, save: { ability: [ability], dc: { calculation: "", formula: String(dc) } },
  target: { template: { count: "", contiguous: false, type: template?.type ?? "", size: template ? String(template.size) : "", width: "", height: "", units: "ft" }, affects: { count: "", type: template ? "" : "creature", choice: false, special: "" }, prompt: false, override: true }, ...more
});
const item = (name, type, img, system, flags, rules) => ({
  _id: id(`item:${name}`), _key: `!items!${id(`item:${name}`)}`, name, type, img, effects: [], folder: null, sort: 0, ownership: { default: 0 },
  flags: { [MOD]: flags }, _stats: stats,
  system: { description: { value: rules.html, chat: "" }, source: { custom: "Red Rising Player's Handbook", rules: "2014" }, identifier: slug(name), quantity: 1, identified: true, rarity: rules.rarity, attunement: "", equipped: false, ...system }
});
const PROP = { Finesse: "fin", Light: "lgt", Heavy: "hvy", "Two-Handed": "two", Reach: "rch", Loading: "lod", Powered: "rrPowered", "EMP-Proof": "rrEmpProof", Rail: "rrRail", Pulse: "rrPulse", Melt: "rrMelt", "Armor-Piercing": "rrArmorPiercing", Ion: "rrIon", "Semi-Auto": "rrSemiAuto", Automatic: "rrAutomatic", "Multi-Ammo": "rrMultiAmmo", "Stun Setting": "rrStun", Sealed: "rrSealed", Undersuit: "rrUndersuit" };
const splitProps = s => s.split(/,\s*(?![^(]*\))/).map(p => p.trim()).filter(p => p && p !== "-");
const notes = props => props.filter(p => !(p.replace(/ \(.*/, "") in PROP) && !/^(Versatile|Thrown|Blast|DR|PulseShield|Customizable)/.test(p));
const withNotes = (rules, props) => { const n = notes(props); return n.length ? { ...rules, html: `<p><em>${n.join(", ")}.</em></p>${rules.html}` } : rules; };
const I = f => `icons/${f}.webp`;

/* ---- razors ---- */
const RAZOR_ART = { "Training Razor": "sword-guard-worn", Kitari: "shortsword-guard-silver", "Standard Razor": "sword-katana", "Close-Quarters Razor": "shortsword-broad", "Martian Broadblade": "sword-broad-red", "Venusian Rapier": "sword-guard-flanged", "SlingBlade Razor": "sword-hooked", "Serrated Razor": "sword-guard-serrated", "Crescent Razor": "scimitar-guard", "Long Razor": "greatsword-guard", Hasta: "", Thickblade: "greatsword-crossguard-steel", "Giant's Razor": "greatsword-crossguard-silver" };
const razors = table("Razors").map(r => {
  const props = splitProps(r.Properties), blade = dmg(r.Blade), whip = dmg(r.Whip), training = r.Razor === "Training Razor";
  const ver = props.find(p => p.startsWith("Versatile")), thr = props.find(p => p.startsWith("Thrown"));
  const properties = [...props.map(p => PROP[p]).filter(Boolean), ...(ver ? ["ver"] : []), ...(thr ? ["thr"] : []), ...(training ? [] : ["rrRazor", "rrEmpProof"])];
  const range = thr?.match(/(\d+)\/(\d+)/);
  const activities = { [ACT.blade]: attack(ACT.blade, "Blade", "melee", true, []) };
  if ( thr ) activities[ACT.blade].attack.type.value = "";
  if ( whip ) {
    activities[ACT.whip] = attack(ACT.whip, "Whip", "melee", false, [part(whip, "@mod")]);
    activities[ACT.whip].range = { value: String(num(r.Reach)), units: "ft", special: "", override: true };
    activities[ACT.whip].sort = 1;
  }
  return item(r.Razor, "weapon", r.Razor === "Hasta" ? I("weapons/polearms/spear-simple-engraved") : I(`weapons/swords/${RAZOR_ART[r.Razor]}`), {
    type: { value: "rrRazor", baseItem: "" }, properties, price: { value: num(r.Cost), denomination: "gp" }, weight: { value: weight(r.Weight), units: "lb" },
    damage: { base: part(blade), versatile: part(ver ? { ...dmg(ver), type: undefined } : null) },
    range: { value: range ? +range[1] : null, long: range ? +range[2] : null, reach: props.includes("Reach") ? 10 : null, units: "ft" },
    uses: { spent: 0, max: "", recovery: [] }, magicalBonus: null, mastery: "", proficient: null, activities
  }, { form: "blade" }, withNotes(entry(r.Razor), props));
});

/* ---- other melee ---- */
const MELEE = {
  SlingBlade: ["sickles/sickle-curved"], Thumper: ["hammers/shorthammer-double-steel-embossed"], VibroKnife: ["daggers/dagger-black"], StunPike: ["polearms/trident-silver-blue"], KnifeRing: ["fist/claw-gauntlet-gray"],
  IonScalpel: ["daggers/dagger-straight-blue"], IonDagger: ["daggers/dagger-magical-glowing-blue"], IonFist: ["fist/claw-gauntlet-gray"], IonBlade: ["swords/sword-flanged-lightning"], IonSpear: ["polearms/spear-flared-blue"], IonPike: ["polearms/spear-ice-crystal-blue"],
  PulseDagger: ["daggers/dagger-glowing-white", { critSkipsShield: true }], PulseShaft: ["polearms/spear-ornate-gold"], PulseBlade: ["swords/sword-runed-glowing"], PulseSpear: ["polearms/spear-flared-silver-pink"], PulseAxe: ["axes/axe-double-blue"], PulseHammer: ["hammers/hammer-double-glowing-yellow"],
  ForcePike: ["polearms/pike-flared-red", { antiHull: true }], "Blackspår": ["polearms/spear-barbed-silver", { hullCutter: true }]
};
const melee = table("Melee Weapons").map(r => {
  const [art, flags = {}] = MELEE[r.Weapon], props = splitProps(r.Properties), base = dmg(r.Damage);
  const ver = props.find(p => p.startsWith("Versatile")), thr = props.find(p => p.startsWith("Thrown")), range = thr?.match(/(\d+)\/(\d+)/);
  const a = attack(ACT.fire, "Attack", thr ? "" : "melee", true, [], { threshold: r.Weapon === "VibroKnife" ? 19 : null });
  return item(r.Weapon, "weapon", I(`weapons/${art}`), {
    type: { value: r.Type === "Simple" ? "simpleM" : "martialM", baseItem: "" },
    properties: [...props.map(p => PROP[p]).filter(Boolean), ...(ver ? ["ver"] : []), ...(thr ? ["thr"] : []), ...(r.Weapon === "Blackspår" ? ["rrShieldPiercing"] : [])],
    price: { value: num(r.Cost), denomination: "gp" }, weight: { value: weight(r.Weight), units: "lb" },
    damage: { base: part(base), versatile: part(ver ? { ...dmg(ver), type: undefined } : null) },
    range: { value: range ? +range[1] : null, long: range ? +range[2] : null, reach: r.Weapon === "ForcePike" ? 15 : props.includes("Reach") ? 10 : null, units: "ft" },
    uses: { spent: 0, max: "", recovery: [] }, magicalBonus: null, mastery: "", proficient: null, activities: { [ACT.fire]: a }
  }, flags, withNotes(entry(r.Weapon), props));
});

/* ---- guns ---- */
const SIMPLE = new Set(["Slug Shooter", "Needlegun", "StunFist"]);
const guns = table("Firearms").map(r => {
  const name = r.Weapon, props = splitProps(r.Properties), base = dmg(r["Damage"]);
  if ( base && !base.type ) base.type = "piercing";
  if ( name === "Needlegun" ) base.type = "piercing";
  const oneHand = /Sidearms|Gauntlets/.test(r.group), mounted = props.includes("Mounted");
  const holds = r.Holds.includes("x") ? r.Holds.split("x").reduce((t, n) => t * num(n), 1) : num(r.Holds);
  const blast = props.find(p => p.startsWith("Blast")), [near, far] = r["Range (ft.)"].split("/").map(num);
  const activities = {};
  if ( blast ) activities[ACT.fire] = save(ACT.fire, "Fire", "dex", 15, "half", [part(base)], { type: "sphere", size: num(blast) }, { consumption: spend(1) });
  else if ( base ) activities[ACT.fire] = attack(ACT.fire, "Fire", "ranged", true, [], { more: { consumption: spend(1) } });
  else activities[ACT.fire] = save(ACT.fire, name === "GravFist" ? "Gravity Well" : "Null Field", "str", name === "GravFist" ? 14 : 15, "none", [], name === "GravFist" ? null : { type: "sphere", size: 15 }, { consumption: spend(1) });
  if ( props.includes("Semi-Auto") ) activities[ACT.extra] = attack(ACT.extra, "Extra Shot", "ranged", false, [part(base)], { more: { sort: 1, consumption: spend(1), activation: { type: "bonus", value: 1, condition: "", override: false } } });
  if ( props.includes("Automatic") ) activities[ACT.spray] = save(ACT.spray, "Spray", "dex", 15, "none", [part(base, "@abilities.dex.mod")], { type: "cube", size: name.startsWith("RecoilRifle") ? 15 : 10 }, { sort: 2, consumption: spend(10) });
  const flags = { gun: true };
  if ( name.startsWith("RecoilRifle") ) flags.shieldFactor = 0.5;
  if ( name === "Uranium Rifle" ) flags.antiHull = true;
  if ( name.startsWith("Sarissa") ) Object.assign(flags, { antiHull: true, shellKiller: true });
  const art = /Fist/.test(name) ? "equipment/hand/gauntlet-tooled-steel-grey" : oneHand ? "weapons/guns/gun-purple" : "weapons/guns/gun-blunderbuss-gold";
  return item(name, "weapon", I(art), {
    type: { value: SIMPLE.has(name) ? "simpleR" : "martialR", baseItem: "" },
    properties: ["fir", ...props.map(p => PROP[p]).filter(Boolean), ...(blast ? ["rrBlast"] : []), ...(!oneHand && !mounted ? ["two"] : [])],
    price: { value: num(r["Cost (cr)"]), denomination: "gp" }, weight: { value: weight(r["Weight (lb.)"]), units: "lb" },
    damage: { base: part(base), versatile: part(null) }, range: { value: near, long: far ?? null, reach: null, units: "ft" },
    uses: { spent: 0, max: String(holds), recovery: [] }, magicalBonus: null, mastery: "", proficient: null, activities
  }, flags, withNotes(entry(name.replace(/ \(.*/, "")), [...props, ...(oneHand ? ["Sidearm"] : [])]));
});

/* ---- armor ---- */
const g = (key, value, type = "add") => ({ key, value: String(value), type });
const servo = g("system.abilities.str.value", 2), ste = g("system.skills.ste.roll.mode", 1), base = { woundSeal: true, exposedGenerator: true, grants: [servo] };
const ARMOR = {
  Frysuit: ["chest/breastplate-quilted-brown", { grants: [g("system.traits.dr.value", "fire")] }], "EVO Suit": ["chest/robe-layered-white", {}],
  ScarabSkin: ["chest/breastplate-layered-gilded-black", { grants: [ste] }], LizardSkin: ["chest/breastplate-layered-leather-green", { grants: [ste] }],
  SealSkin: ["chest/breastplate-layered-leather-blue", { grants: [ste, g("system.attributes.movement.speeds.swim", "@attributes.movement.speed", "upgrade")] }],
  "Grasshopper Suit": ["chest/breastplate-layered-steel-green", {}], IonArmor: ["chest/breastplate-metal-scaled-grey", { grants: [g("system.traits.dr.value", "lightning")] }],
  DuroArmor: ["chest/breastplate-banded-steel", { obsolete: true }], RecoilArmor: ["chest/breastplate-collared-steel-grey", { woundSeal: true }],
  PulseArmor: ["chest/breastplate-layered-gold", base], "SI-7 PulseArmor": ["chest/breastplate-gorget-steel-white", base], Vanguard: ["chest/breastplate-layered-steel", base], "GodKiller Armor": ["chest/breastplate-layered-steel-black", base],
  StarShell: ["chest/breastplate-helmet-metal", { hull: 120, grants: [g("system.abilities.str.value", 30, "override"), g("system.attributes.movement.speeds.fly", 60, "upgrade"), g("system.traits.size", "lg", "override")] }],
  Aegis: ["shield/buckler-wooden-boss-glowing-blue", { toggles: true }], DemonHelm: ["head/helm-barbute-horned-tan", { toggles: true, grants: [g("system.attributes.senses.ranges.darkvision", 120, "upgrade")] }],
  GravBoots: ["feet/boots-armored-steel-purple", { toggles: true, gravBoots: true, grants: [g("system.attributes.movement.speeds.fly", 60, "upgrade")] }]
};
const armor = table("Armor").filter(r => r.Armor in ARMOR).map(r => {
  const [art, extra] = ARMOR[r.Armor], props = splitProps(r.Properties), flags = { ...extra };
  for ( const p of props ) { if ( /^DR/.test(p) ) flags.dr = num(p); if ( /^PulseShield/.test(p) ) flags.shield = num(p); }
  const kind = r.group.startsWith("Light") ? "light" : r.group.startsWith("Medium") ? "medium" : /Heavy|Mech/.test(r.group) ? "heavy" : r.Armor === "Aegis" ? "shield" : "wondrous";
  return item(r.Armor, "equipment", I(`equipment/${art}`), {
    type: { value: kind, baseItem: "" }, armor: { value: kind === "wondrous" ? null : num(r["Armor Class"].match(/\d+/)?.[0]), magicalBonus: null, dex: kind === "medium" ? 2 : kind === "heavy" ? 0 : null },
    strength: r.Strength.startsWith("Str") ? num(r.Strength) : null, attunement: r.Armor.startsWith("GodKiller") ? "required" : "",
    properties: [...props.map(p => PROP[p]).filter(Boolean), ...(r.Stealth === "Disadvantage" ? ["stealthDisadvantage"] : [])],
    price: { value: num(r.Cost), denomination: "gp" }, weight: { value: weight(r.Weight), units: "lb" }, proficient: null, uses: { spent: 0, max: "", recovery: [] }, activities: {}
  }, flags, withNotes(entry(r.Armor), props));
});

/* ---- EMP grenades ---- */
const empText = { "EMP Grenade": ["basic", ""], "Heavy EMP": ["heavy", ""], "Burnout EMP": ["burnout", "<p><strong>Fried.</strong> Each creature in the area makes a DC 16 Dexterity save. On a failure, its Powered gear stays dead for 24 hours. On a success, the gear is disabled for 1d4 rounds instead.</p>"] };
const emps = table("EMP Grenades").map(r => {
  const [tier, more] = empText[r.Grenade], radius = num(r.Radius), a = id(`emp:${tier}`);
  return item(r.Grenade, "consumable", tier === "burnout" ? I("magic/lightning/orb-ball-purple") : tier === "heavy" ? I("magic/lightning/orb-ball-spiral-blue") : I("magic/lightning/orb-ball-blue"), {
    type: { value: "rrDevice", subtype: "" }, properties: [], price: { value: num(r.Cost), denomination: "gp" }, weight: { value: 1, units: "lb" }, magicalBonus: null,
    damage: { base: part(null), replace: false }, uses: { spent: 0, max: "1", autoDestroy: true, recovery: [] },
    activities: { [a]: activity(a, "utility", "Throw", {
      activation: { type: "bonus", value: 1, condition: "", override: false }, consumption: spend(1), range: { value: "60", units: "ft", special: "", override: false },
      target: { template: { count: "", contiguous: false, type: "sphere", size: String(radius), width: "", height: "", units: "ft" }, affects: { count: "", type: "", choice: false, special: "" }, prompt: false, override: false },
      roll: { formula: "", name: "", prompt: false, visible: false } }) }
  }, { emp: tier }, { rarity: "", html: `<p>Shuts down every Powered item within ${radius} feet, including yours. Lasts ${r["Disables Gear For"].replace(" (fried)", "")}.</p>${more}<p><em>Target the tokens in the blast before you throw it, and the module does the rest.</em></p>` });
});

/* ---- ready-made test actors ---- */
const all = [...razors, ...melee, ...guns, ...armor, ...emps];
const get = n => { const f = all.find(i => i.name === n); if ( !f ) throw new Error(`No item ${n}`); return f; };
function actor(name, type, img, abilities, hp, gear, more) {
  const _id = id(`actor:${name}`);
  const items = gear.map(([n, equipped, quantity = 1]) => {
    const i = structuredClone(get(n)); i._id = id(`${name}:${n}`); i._key = `!actors.items!${_id}.${i._id}`;
    i.system.equipped = equipped; i.system.quantity = quantity; i._stats = { ...stats, compendiumSource: `Compendium.${MOD}.gear.Item.${id(`item:${n}`)}` };
    return i;
  });
  const [str, dex, con, int, wis, cha] = abilities, max = more.max;
  const ab = Object.fromEntries(Object.entries({ str, dex, con, int, wis, cha }).map(([k, value]) => [k, { value, proficient: +(more.saves ?? []).includes(k), max }]));
  return { _id, _key: `!actors!${_id}`, name, type, img, items, effects: [], folder: null, sort: 0, ownership: { default: 0 }, flags: {}, _stats: stats,
    prototypeToken: { name, actorLink: type === "character", disposition: more.disposition ?? 0, displayBars: 50, displayName: 50, bar1: { attribute: "attributes.hp" }, width: more.size === "lg" ? 2 : 1, height: more.size === "lg" ? 2 : 1, texture: { src: img } },
    system: { abilities: ab, attributes: { ac: { calc: "default" }, hp: { value: hp, max: hp }, movement: { speeds: { walk: more.speed }, units: "ft" } }, details: { biography: { value: `<p>${more.note}</p>` }, ...(more.details ?? {}) }, traits: { size: more.size ?? "med", ...(more.traits ?? {}) } } };
}
const goldTraits = { weaponProf: { value: ["sim", "mar", "rrRazor"] }, armorProf: { value: ["lgt", "med", "hvy", "shl"] } };
const gold = (n, d) => actor(n, "character", I("environment/people/infantry-armored"), [20, 18, 18, 14, 14, 16], 95,
  [["Standard Razor", true], ["PulseArmor", true], ["Aegis", true], ["PulseFist", false], ["RecoilArmor", false], ["GravBoots", false], ["EMP Grenade", false, 3], ["Burnout EMP", false, 1]],
  { max: 25, speed: 90, size: "lg", saves: ["str", "con"], traits: goldTraits, disposition: d, note: "A stand-in Gold for testing shields, Parry and EMPs. Not a real build: the class and Color come in later stages." });
const npc = (n, ab, hp, gear, cr, note, d = -1, more = {}) => actor(n, "npc", I("environment/people/infantry-armored"), ab, hp, gear, { speed: 30, note, disposition: d, details: { cr, type: { value: "humanoid", subtype: "" } }, ...more });
const actors = [
  gold("Test Gold A", 1), gold("Test Gold B", -1),
  npc("Test Gray Rifleman", [14, 16, 14, 11, 13, 10], 45, [["RailRifle", true], ["VibroKnife", true], ["DuroArmor", true]], 3, "Shoots a RailRifle. Wears duroArmor, which razors, ion and pulse weapons ignore."),
  npc("Test Red, No Armor", [14, 14, 14, 10, 12, 10], 22, [["SlingBlade", true]], 0.5, "Wears nothing, so rail, pulse and melt guns cause Overkill."),
  npc("Test StarShell Pilot", [20, 18, 18, 14, 14, 14], 95, [["StarShell", true], ["PulseCannon", true]], 12, "For testing the hull, and what an EMP does to a starShell.", -1, { size: "lg", max: 25 })
];

const { classes, paths, features } = buildClasses({ text, id, slug, stats, MOD, activity, save, part });

/* ---- what a new character starts with ---- */
const starter = (name, type, art, cost, lb, html, system, _id) => { const d = item(name, type, I(art), { price: { value: cost, denomination: "gp" }, weight: { value: lb, units: "lb" }, ...system }, {}, { rarity: "", html: html.startsWith("<") ? html : `<p>${html}</p>` }); if ( _id ) { d._id = _id; d._key = `!items!${_id}`; } return d; };
const loot = { type: { value: "gear", subtype: "" }, properties: [] };
const tool = (ability, value = "") => ({ type: { value, baseItem: "" }, ability, proficient: null, properties: [], uses: { spent: 0, max: "", recovery: [] }, activities: {}, bonus: "", chatFlavor: "" });
const use1 = { uses: { spent: 0, max: "1", autoDestroy: true, recovery: [] } };
const everyday = n => { const l = text.split("\n").find(x => x.startsWith(`**${n}.**`)); if ( !l ) throw new Error(`No entry: ${n}`); return `<p>${inline(l.replace(/^\*\*.+?\*\* /, ""))}</p>`; };
const blade = (number, denomination, props, value, range = {}) => ({ type: { value, baseItem: "" }, properties: props, damage: { base: part({ number, denomination, type: props.includes("thr") ? "piercing" : "slashing" }), versatile: part(null) }, range: { value: null, long: null, reach: null, units: "ft", ...range }, uses: { spent: 0, max: "", recovery: [] }, magicalBonus: null, mastery: "", proficient: null, activities: { [ACT.fire]: attack(ACT.fire, "Attack", props.includes("thr") ? "" : "melee", true, []) } });
const acts = { stable: id("act:medkit"), stim: id("act:stim") };
const kit = [
  starter("Datapad", "loot", "magic/symbols/squares-3d-green", 100, 1, everyday("Datapad"), loot), starter("Hacking Kit", "tool", "commodities/tech/metal-insert", 250, 2, everyday("Hacking Kit"), tool("int"), "rrToolHacking000"),
  starter("Medkit", "consumable", "containers/bags/case-simple-brown", 75, 3, entry("Medkit").html, { type: { value: "trinket", subtype: "" }, properties: [], magicalBonus: null, damage: { base: part(null), replace: false }, uses: { spent: 0, max: "10", autoDestroy: false, recovery: [] }, activities: { [acts.stable]: activity(acts.stable, "utility", "Stabilize", { consumption: spend(1), description: { chatFlavor: "A creature at 0 hit points is stable, without a check.", value: "" }, roll: { formula: "", name: "", prompt: false, visible: false } }) } }),
  starter("Stim", "consumable", "consumables/potions/potion-tube-corked-blue", 40, 0, entry("Stim").html, { quantity: 2, type: { value: "trinket", subtype: "" }, properties: [], magicalBonus: null, damage: { base: part(null), replace: false }, ...use1, activities: { [acts.stim]: activity(acts.stim, "heal", "Jolt", { activation: { type: "bonus", value: 1, condition: "", override: false }, consumption: spend(1), healing: part({ number: 1, denomination: 8, type: "temphp" }) }) } }),
  starter("Official Seal", "loot", "commodities/treasure/token-brass-round", 0, 0, "It proves which office you speak for.", loot), starter("Ritual Vestments", "loot", "equipment/chest/robe-layered-white", 0, 4, "The robes a White wears to altar and court.", loot),
  starter("Fine Clothes", "loot", "equipment/chest/robe-layered-red", 75, 5, "Good enough for a Gold's table.", loot), starter("Guild Collar", "loot", "sundries/misc/pet-collar-red", 0, 1, "It shows which guild an Orange belongs to.", loot),
  starter("Engineer's Tools", "tool", "tools/hand/wrench-steel", 60, 8, "For building, fixing, and taking apart machines.", tool("int", "art"), "rrToolEngineer00"), starter("Carver's Tools", "tool", "tools/hand/needle-grey", 20, 8, "For reshaping living tissue.", tool("dex", "art"), "rrToolCarver0000"),
  starter("Artist's Tools", "tool", "tools/hand/brush-paint-brown-tan", 20, 8, "Brushes, pigments, and a light table.", tool("dex", "art")), starter("Cook's Tools", "tool", "tools/cooking/pot-camping-iron-black", 20, 8, "Knives, pans, and a good pot.", tool("wis", "art")),
  starter("Farming Tools", "tool", "tools/hand/sickle-steel-grey", 20, 8, "For planting, pruning, and harvest.", tool("wis", "art")), starter("Work Tools", "tool", "tools/hand/shovel-spade-steel-grey", 20, 8, "Whatever your shift needed.", tool("str", "art")),
  starter("Iron Dagger", "weapon", "weapons/daggers/dagger-straight-blue", 0, 1, "A ritual blade that still cuts.", blade(1, 4, ["fin", "lgt", "thr", "rrEmpProof"], "simpleM", { value: 20, long: 60 })),
  starter("DuroSteel Axe", "weapon", "weapons/axes/axe-battle-worn", 0, 7, "A greataxe made for Obsidian hands.", blade(1, 12, ["hvy", "two", "rrEmpProof"], "martialM"))
];
const { colors, traits } = buildColors({ text, id, slug, stats, MOD, activity, save, part, gear: [...all, ...kit] });

/* ---- write ---- */
fs.rmSync(TMP, { recursive: true, force: true });
const folders = {};
const pack = async (name, docs, type) => {
  const dir = path.join(TMP, name); fs.mkdirSync(dir, { recursive: true });
  for ( const d of docs ) fs.writeFileSync(path.join(dir, `${d._id}.json`), JSON.stringify(d, null, 2));
  fs.rmSync(path.join(OUT, "packs", name), { recursive: true, force: true });
  await compilePack(dir, path.join(OUT, "packs", name), { log: false });
};
const folder = (name, docs, color, sort) => { const _id = id(`folder:${name}`); docs.forEach(d => d.folder = _id); return { _id, _key: `!folders!${_id}`, name, type: "Item", color, sorting: "m", sort, folder: null, flags: {}, description: "", _stats: stats }; };
[razors, melee, guns, armor, emps, kit].forEach(l => l.forEach((d, i) => d.sort = i * 100));
const fl = [folder("Razors", razors, "#a3202c", 1), folder("Melee Weapons", melee, "#7a5c2e", 2), folder("Firearms", guns, "#2f5f8f", 3), folder("Armor, Shields and Boots", armor, "#5f6b76", 4), folder("EMP Grenades", emps, "#5a3f8f", 5), folder("Starting Gear", kit, "#4f6f4a", 6)];
await pack("gear", [...all, ...kit, ...fl]);
[colors, traits].forEach(l => l.forEach((d, i) => d.sort = i * 100));
await pack("colors", [...colors, ...traits, folder("Colors", colors, "#a3202c", 1), folder("Color Traits", traits, "#5f6b76", 2)]);
await pack("test-actors", actors);
[classes, paths, features].forEach(l => l.forEach((d, i) => d.sort = i * 100));
await pack("classes", [...classes, ...paths, ...features, folder("Classes", classes, "#a3202c", 1), folder("Paths", paths, "#7a5c2e", 2), folder("Features", features, "#5f6b76", 3)]);
fs.writeFileSync(path.join(OUT, "module.json"), JSON.stringify({
  id: MOD, title: "Red Rising 5e", version: VERSION,
  url: REPO, manifest: `${RAW}/module.json`, download: `${RAW}/releases/red-rising-5e-${VERSION}.zip`,
  description: "Red Rising combat for D&D 5e: razors, pulseShields, damage reduction, Parry and EMPs. All fourteen Colors, five classes with their paths, animations and sounds.",
  authors: [{ name: "Joshua" }], compatibility: { minimum: "14.367", verified: "14" },
  relationships: { systems: [{ id: "dnd5e", type: "system", compatibility: { minimum: "6.1.0", verified: "6.1.2" } }] },
  socket: true, esmodules: ["scripts/main.mjs"], styles: ["styles/red-rising.css"],
  packs: [
    { name: "colors", label: "Red Rising: Colors", path: "packs/colors", type: "Item", system: "dnd5e", ownership: { PLAYER: "OBSERVER", ASSISTANT: "OWNER" }, flags: { dnd5e: { types: ["race", "feat"] } } },
    { name: "classes", label: "Red Rising: Classes", path: "packs/classes", type: "Item", system: "dnd5e", ownership: { PLAYER: "OBSERVER", ASSISTANT: "OWNER" }, flags: { dnd5e: { types: ["class", "subclass", "feat"] } } },
    { name: "gear", label: "Red Rising: Weapons and Armor", path: "packs/gear", type: "Item", system: "dnd5e", ownership: { PLAYER: "OBSERVER", ASSISTANT: "OWNER" } },
    { name: "test-actors", label: "Red Rising: Test Characters", path: "packs/test-actors", type: "Actor", system: "dnd5e", ownership: { PLAYER: "NONE", ASSISTANT: "OWNER" } }
  ],
  packFolders: [{ name: "Red Rising", sorting: "m", color: "#7a1620", packs: ["colors", "classes", "gear", "test-actors"] }]
}, null, 2));
fs.writeFileSync("tmp-packs/all.json", JSON.stringify({ razors, melee, guns, armor, emps, kit, actors, classes, paths, features, colors, traits }, null, 1));
console.log(Object.entries({ razors, melee, guns, armor, emps, kit, actors, classes, paths, features, colors, traits }).map(([k, v]) => `${k}: ${v.length}`).join(", "));
