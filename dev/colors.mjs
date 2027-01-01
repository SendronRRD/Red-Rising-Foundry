// Turns Chapter 2 of the handbook into Color items, their traits, and the gear they start with.
import { createHash } from "node:crypto";
const hash = o => createHash("sha256").update(JSON.stringify(o)).digest("hex").slice(0, 12);
export const COLORS = ["Gold", "Silver", "Copper", "White", "Blue", "Yellow", "Violet", "Green", "Orange", "Gray", "Brown", "Obsidian", "Pink", "Red"];
const ABIL = { Strength: "str", Dexterity: "dex", Constitution: "con", Intelligence: "int", Wisdom: "wis", Charisma: "cha" };
const SKILL = { Arcana: "arc", Athletics: "ath", History: "his", Insight: "ins", Intimidation: "itm", Investigation: "inv", Medicine: "med", Nature: "nat", Perception: "prc", Performance: "prf", Persuasion: "per", Religion: "rel", "Sleight of Hand": "slt", Stealth: "ste", Survival: "sur", Technology: "tec" };
const LANG = { HighLingo: "highlingo", Nagal: "nagal", "digital sync": "digitalsync", binary: "binary", "military hand signs": "handsigns" };
const OWN = ["highlingo", "lowlingo", "nagal", "tetkjr", "latin", "greek", "handsigns", "binary", "digitalsync"];
// Everything on a Color's weapon line. Simple weapons already cover the Needlegun, ionScalpel and slingBlade, and martial melee covers ionBlades.
const WEAPON = { Razors: "rrRazor", "Simple weapons": "sim", "martial ranged weapons": "rrMarR", "martial melee weapons": "rrMarM", Scorchers: "rrScorcher", MultiPistol: "rrMultiPistol", KnifeRing: "rrKnifeRing", Needlegun: null, ionScalpel: null, slingBlade: null, "ionBlades (never razors)": null };
const GEAR = {
  Gold: ["Standard Razor"], Silver: ["Needlegun", "Datapad"], Copper: ["Slug Shooter", "Datapad", "Official Seal"], White: ["StunFist", "Ritual Vestments", "Iron Dagger"], Blue: ["Scorcher (Rail Pistol)", "EVO Suit"],
  Yellow: ["IonScalpel", "Medkit", "Stim"], Violet: ["Needlegun", ["Artist's Tools", "Carver's Tools"]], Green: ["Scorcher (Rail Pistol)", "Datapad", "Hacking Kit"], Orange: ["MultiPistol", "Engineer's Tools", "Guild Collar"], Gray: ["Ambi-Rifle", "ScarabSkin"],
  Brown: ["Slug Shooter", ["Cook's Tools", "Farming Tools"]], Obsidian: ["DuroSteel Axe", "SealSkin"], Pink: ["KnifeRing", "Fine Clothes"], Red: ["SlingBlade", ["Frysuit", "Work Tools"]]
};
// If the book's gear line changes, the build stops so this list gets checked too
const GEAR_TEXT = { Gold: "Standard Razor.", Silver: "Needlegun, datapad, 500 extra credits.", Copper: "Slug Shooter, datapad, official seal.", White: "StunFist, ritual vestments, iron dagger.", Blue: "Scorcher, EVO Suit.", Yellow: "ionScalpel, medkit, 2 stims.", Violet: "Needlegun, artist's or Carver's tools.", Green: "Scorcher, datapad, hacking kit.", Orange: "MultiPistol, engineer's tools, guild collar.", Gray: "Ambi-Rifle, ScarabSkin.", Brown: "Slug Shooter, cook's or farming tools.", Obsidian: "DuroSteel axe (greataxe), SealSkin.", Pink: "KnifeRing (hidden), fine clothes.", Red: "slingBlade, Frysuit (lowRed) or work tools." };
const ICON = {
  gold: "commodities/treasure/statue-gold-laurel-wreath", silver: "commodities/treasure/medal-ribbon-silver-blue", copper: "commodities/currency/coin-engraved-sun-smile-copper", white: "commodities/gems/pearl-rough-white", blue: "commodities/gems/gem-faceted-teardrop-blue", yellow: "commodities/gems/gem-faceted-octagon-yellow", violet: "commodities/gems/gem-rough-cushion-purple",
  green: "commodities/gems/gem-faceted-large-green", orange: "commodities/gems/gem-amber-insect-orange", gray: "commodities/treasure/token-runed-os-grey", brown: "commodities/gems/pearl-rock", obsidian: "commodities/gems/gem-faceted-round-black", pink: "commodities/gems/gem-rough-cushion-purple-pink", red: "commodities/gems/gem-rough-oval-red",
  "gold/pinnacle-of-humanity": "magic/control/buff-strength-muscle-damage-orange", "gold/conqueror-s-constitution": "magic/life/heart-cross-strong-flame-purple-orange", "gold/aureate-physiology": "magic/symbols/star-solid-gold", "gold/born-to-command": "magic/control/control-influence-crown-gold", "gold/social-standing": "sundries/flags/banner-symbol-sun-gold-red",
  "gold/peerless-scarred": "commodities/treasure/crown-gold-laurel-wreath", "gold/graduate": "commodities/treasure/medal-ribbon-gold-blue", "gold/shamed": "magic/perception/silhouette-stealth-shadow",
  "silver/market-sense": "tools/hand/scale-balances-merchant-brown", "silver/line-of-credit": "skills/social/diplomacy-writing-letter", "silver/social-standing": "skills/social/diplomacy-handshake-gray",
  "copper/red-tape": "sundries/documents/envelope-sealed-red-white", "copper/paper-trail": "tools/scribal/magnifying-glass", "copper/social-standing": "sundries/documents/document-sealed-red-yellow",
  "white/arbiter-s-eye": "magic/perception/eye-ringed-glow-angry-large-teal", "white/detached-mind": "commodities/treasure/statue-bust-stone-grey", "white/social-standing": "skills/social/trading-injustice-scale-gray",
  "blue/synaptic-drift": "magic/control/energy-stream-link-large-blue", "blue/void-born": "magic/control/buff-flight-wings-blue", "blue/social-standing": "environment/settlement/ship",
  "yellow/medicus-training": "magic/life/cross-embers-glow-yellow-purple", "yellow/diagnostician": "tools/laboratory/vials-blue-pink", "yellow/social-standing": "consumables/potions/potion-bottle-labeled-medicine-capped-red-black",
  "violet/artist-s-hand": "tools/hand/brush-paint-brown-tan", "violet/carver-s-knowledge": "equipment/head/mask-carved-wood-pink", "violet/social-standing": "skills/trades/music-singing-voice-blue",
  "green/digital-sync": "magic/symbols/squares-3d-green", "green/neural-implants": "magic/perception/eye-ringed-green", "green/social-standing": "commodities/tech/antenna-powered-purple",
  "orange/guild-training": "tools/hand/wrench-steel", "orange/bladeweaver-s-right": "skills/trades/smithing-tongs-metal-red", "orange/social-standing": "sundries/misc/pet-collar-red",
  "gray/legion-discipline": "environment/people/infantry", "gray/squad-tactics": "environment/people/group", "gray/social-standing": "skills/social/wave-halt-stop",
  "brown/overlooked": "tools/hand/broom-straw-brown", "brown/household-ears": "sundries/misc/key-ring-long-gold", "brown/social-standing": "tools/cooking/pot-camping-iron-black",
  "obsidian/ice-born": "magic/water/snowflake-ice-blue-white", "obsidian/unbroken": "skills/wounds/anatomy-organ-heart-red", "obsidian/god-fear": "magic/holy/prayer-hands-glowing-yellow", "obsidian/social-standing": "creatures/birds/corvid-flying-wings-purple",
  "pink/read-the-room": "magic/control/hypnosis-mesmerism-eye", "pink/shadow-dancing": "magic/perception/shadow-stealth-eyes-purple", "pink/fragile-beauty": "magic/life/heart-broken-red", "pink/social-standing": "equipment/neck/choker-chain-thick-silver",
  "red/hardened": "magic/defensive/armor-stone-skin", "red/social-standing": "environment/wilderness/mine-exterior-entrance", "red/lowred": "skills/trades/mining-pickaxe-yellow-blue", "red/highred": "environment/people/commoner", "red/ultraheavy": "magic/control/silhouette-grow-shrink-tan"
};
const per = (max, period) => ({ max, period });
const spend1 = { targets: [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }], scaling: { allowed: false, max: "" }, spellSlot: true };
/** What runs by itself. Everything else is the handbook's text. */
const RULES = {
  "gold/pinnacle-of-humanity": { grants: Object.values(ABIL).map(a => [`system.abilities.${a}.max`, 25, "override"]) },
  "gold/conqueror-s-constitution": { grants: [["system.attributes.hp.bonuses.level", 4]] },
  "gold/aureate-physiology": { grants: [["system.abilities.con.save.roll.mode", 1], ["system.attributes.encumbrance.multipliers.overall", 2, "override"]] },
  "gold/born-to-command": { uses: per("@prof", "lr"), act: ["Born to Command", "bonus", "Target an ally within 60 feet who can hear you. It adds 1d4 to its next attack roll or saving throw.", { do: "command" }] },
  "gold/peerless-scarred": { grants: [["system.skills.itm.bonuses.check", 1], ["system.skills.per.bonuses.check", 1]] },
  "silver/line-of-credit": { uses: per("1", "lr"), act: ["Line of Credit", "special", "Buy an item worth up to 500 cr x your level on credit. The GM decides when the debt comes due."] },
  "copper/red-tape": { uses: per("1", "sr"), act: ["Red Tape", "action", "A creature that can understand you. On a failure, it wastes its next action.", { save: "wis", dc: "8 + @prof + @abilities.int.mod" }] },
  "white/arbiter-s-eye": { uses: per("@prof", "lr"), act: ["Arbiter's Eye", "reaction", "When you hear a statement, learn whether the speaker believes it is a lie."] },
  "yellow/medicus-training": { uses: per("@prof", "lr"), act: ["Treat", "action", "A creature within 5 feet regains 1d8 + your Intelligence modifier hit points.", { heal: true }] },
  "green/digital-sync": { act: ["Hack", "action", "Hack a device within 30 feet. The GM sets the DC.", { roll: "1d20 + @abilities.int.mod + (2 * @prof)" }] },
  "orange/guild-training": { uses: per("@prof", "lr"), act: ["Restore Gear", "action", "Restore one EMP-disabled item you can touch. Target the person wearing it, or nobody for your own.", { do: "restoreGear" }] },
  "gray/squad-tactics": { act: ["Squad Tactics", "reaction", "An ally within 5 feet of you is attacked by a creature you can see. That attack has disadvantage."] },
  "obsidian/ice-born": { grants: [["flags.dnd5e.powerfulBuild", 1, "override"]] },
  "obsidian/unbroken": { uses: per("1", "lr") },
  "pink/fragile-beauty": { grants: [["system.attributes.hp.bonuses.level", -1]] },
  "red/ultraheavy": { grants: [["flags.dnd5e.powerfulBuild", 1, "override"]] }
};
const FIELDS = ["Ability Score Increase", "Size and Speed", "Languages", "Skills", "Weapons and Armor", "Starting Gear"];

export function buildColors({ text, id, slug, stats, MOD, activity, save, part, gear }) {
  // Joshua, December 31: Golds don't start with an Aegis. This can go once the handbook says so too.
  text = text.replace("**Starting Gear.** Standard Razor, Aegis.", "**Starting Gear.** Standard Razor.");
  const all = text.split("\n"), lines = all.slice(all.indexOf("# Chapter 2: Colors"), all.indexOf("# Chapter 3: Classes")).map(l => l.trim()).filter(l => l && !/^\\page|^<|^```/.test(l));
  const inline = s => s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>");
  const html = ls => ls.map(l => l.startsWith("###") ? `<h4>${l.replace(/^#+ /, "")}</h4>` : `<p>${inline(l)}</p>`).join("");
  const glance = Object.fromEntries(lines.filter(l => /^\| \w+ \| .+ \| \d+ \|$/.test(l)).map(l => { const c = l.split("|").map(x => x.trim()); return [c[1], +c[3]]; }));
  const img = k => { if ( !ICON[k] ) throw new Error(`No icon: ${k}`); return `icons/${ICON[k]}.webp`; };
  const item = (name, type, uid, key, system, flags) => ({ _id: id(uid), _key: `!items!${id(uid)}`, name, type, img: img(key), effects: [], folder: null, sort: 0, ownership: { default: 0 }, flags: { [MOD]: flags }, _stats: stats, system: { source: { custom: "Red Rising Player's Handbook", rules: "2014" }, ...system } });
  const adv = (uid, type, o) => ({ _id: id(uid), type, level: 0, configuration: {}, value: {}, hint: "", flags: {}, name: "", ...o });
  const wrap = list => Object.fromEntries(list.map(a => [a._id, a]));
  const trait = (uid, title, grants, choices = [], mode = "default") => adv(uid, "Trait", { name: title, value: { chosen: [] }, configuration: { mode, allowReplacements: false, grants, choices } });
  const gearId = n => { const g = gear.find(i => i.name === n); if ( !g ) throw new Error(`No starting gear: ${n}`); return `Compendium.${MOD}.gear.Item.${g._id}`; };
  const traitId = d => `Compendium.${MOD}.colors.Item.${d._id}`;
  const grant = (uid, title, uuids) => adv(uid, "ItemGrant", { name: title, configuration: { items: uuids.map(uuid => ({ uuid, optional: false })), optional: false, spell: null } });
  const choose = (uid, title, hint, uuids) => adv(uid, "ItemChoice", { name: title, hint, value: { added: {}, replaced: {} }, configuration: { allowDrops: false, choices: { 0: { count: 1, replacement: false } }, pool: uuids.map(uuid => ({ uuid })), restriction: { level: "", list: [], school: [], subtype: "", type: "" }, spell: null, type: null } });
  const used = new Set(), colors = [], traits = [];

  function feature(Color, name, body, extra = {}) {
    const color = Color.toLowerCase(), key = `${color}/${slug(name)}`, rule = RULES[key] ?? {}; if ( RULES[key] ) used.add(key);
    const activities = {};
    if ( rule.act ) {
      const [label, takes, flavor, o = {}] = rule.act, _id = id(`act:${key}`);
      const base = { img: img(key), activation: { type: takes, value: takes === "special" ? null : 1, condition: "", override: false }, description: { chatFlavor: flavor, value: "" }, flags: { [MOD]: { cost: null, gain: null, do: o.do ?? null } }, ...(rule.uses ? { consumption: spend1 } : {}) };
      activities[_id] = o.save ? { ...save(_id, label, o.save, 0, "none", [], null, base), save: { ability: [o.save], dc: { calculation: "", formula: o.dc } } }
        : o.heal ? activity(_id, "heal", label, { ...base, healing: part({ number: 1, denomination: 8, type: "healing" }, "@abilities.int.mod") })
        : activity(_id, "utility", label, { ...base, roll: { formula: o.roll ?? "", name: o.roll ? "Technology" : "", prompt: false, visible: !!o.roll } });
    }
    const d = item(name, "feat", `color:${key}`, key, {
      description: { value: html(body), chat: "" }, identifier: `${color}-${slug(name)}`, type: { value: "race", subtype: "" }, requirements: Color, prerequisites: { level: null, items: [], repeatable: false }, properties: [],
      uses: { max: rule.uses?.max ?? "", spent: 0, recovery: rule.uses ? [{ period: rule.uses.period, type: "recoverAll" }] : [] }, activities, ...extra
    }, { feature: key, cls: color, ...(rule.grants ? { grants: rule.grants.map(([k, value, type = "add"]) => ({ key: k, value: String(value), type })) } : {}) });
    d.flags[MOD].rev = hash([d.system.description, d.system.activities, d.system.uses.max]);
    traits.push(d); return d;
  }

  for ( const Color of COLORS ) {
    const color = Color.toLowerCase(), at = lines.indexOf(`## ${Color}`), end = lines.findIndex((l, i) => (i > at) && l.startsWith("## ")), own = lines.slice(at + 1, end < 0 ? undefined : end);
    const split = own.indexOf(`### ${Color} Traits`), stop = own.findIndex((l, i) => (i > split) && /^#/.test(l)), rows = own.slice(split + 1, stop < 0 ? undefined : stop), rest = stop < 0 ? [] : own.slice(stop);
    const named = ls => Object.fromEntries(ls.map(l => l.match(/^\*\*(.+?)\.\*\* (.+)$/)).filter(Boolean).map(m => [m[1], m[2]]));
    const has = named(rows); for ( const f of FIELDS ) if ( !has[f] ) throw new Error(`${Color}: no ${f}`);

    const fixed = Object.fromEntries(Object.values(ABIL).map(a => [a, 0])), asi = has["Ability Score Increase"];
    if ( /Each of your ability scores increases by 3/.test(asi) ) for ( const a in fixed ) fixed[a] = 3;
    else for ( const m of asi.matchAll(/(\w+) score increases by (\d)/g) ) fixed[ABIL[m[1]]] = +m[2];
    if ( !Object.values(fixed).some(Boolean) ) throw new Error(`${Color}: abilities`);
    const size = { Large: "lg", Medium: "med" }[has["Size and Speed"].match(/size is (\w+)/)[1]], walk = +has["Size and Speed"].match(/(\d+) feet/)[1];
    if ( walk !== glance[Color] ) throw new Error(`${Color}: speed doesn't match the table`);

    const langs = ["languages:standard:common"], langPick = [];
    for ( const l of has.Languages.replace(/\.$/, "").split(", ") ) { const n = { one: 1, two: 2 }[l.match(/^(one|two) of your choice$/)?.[1]]; if ( n ) langPick.push({ count: n, pool: OWN.map(k => `languages:redrising:${k}`) }); else if ( l !== "Common" ) { if ( !LANG[l] ) throw new Error(`${Color}: ${l}`); langs.push(`languages:redrising:${LANG[l]}`); } }
    const skill = s => { const k = SKILL[s.replace(/ \(.*\)/, "")]; if ( !k ) throw new Error(`${Color}: skill ${s}`); return `skills:${k}`; };
    const skills = [], skillPick = [];
    for ( const s of has.Skills.replace(/\.$/, "").split(", ") ) { if ( s.startsWith("one of ") ) skillPick.push({ count: 1, pool: s.slice(7).split(" or ").map(skill) }); else skills.push(skill(s)); }
    const [arms, armor] = has["Weapons and Armor"].split(". "), weapons = arms.replace(/, ?ionScalpel.*| ?\(1d\d.*\)/g, m => m.startsWith(",") ? "" : "").split(", ").map(w => { if ( !(w in WEAPON) ) throw new Error(`${Color}: weapon ${w}`); return WEAPON[w]; }).filter(Boolean);
    const suits = [["light", "lgt"], ["medium", "med"], ["heavy", "hvy"]].filter(([w]) => armor.toLowerCase().includes(w)).map(([, k]) => `armor:${k}`);
    if ( has["Starting Gear"] !== GEAR_TEXT[Color] ) throw new Error(`${Color}: starting gear changed: ${has["Starting Gear"]}`);

    const docs = Object.entries(has).filter(([n]) => !FIELDS.includes(n)).map(([n, t]) => feature(Color, n, [t]));
    const advs = [
      adv(`${color}:asi`, "AbilityScoreImprovement", { value: { type: "asi" }, configuration: { points: 0, fixed, cap: 2, locked: [], max: color === "gold" ? 25 : null, recommendation: null } }),
      adv(`${color}:size`, "Size", { configuration: { sizes: [size] }, value: { size: "" } }),
      trait(`${color}:lang`, "Languages", langs, langPick), trait(`${color}:skills`, "Skills", skills, skillPick),
      trait(`${color}:arms`, "Weapons and Armor", [...weapons.map(w => `weapon:${w}`), ...suits]),
      grant(`${color}:traits`, `${Color} Traits`, docs.map(traitId))
    ];
    if ( color === "orange" ) advs.push(trait("orange:tools", "Guild Training", ["tool:art:rrEngineer"], [], "forcedExpertise"));
    const pick = rest.findIndex(l => l === "Choose one.");
    if ( pick > 0 ) {
      const title = rest[pick - 1].replace(/^#+ /, ""), options = Object.entries(named(rest.slice(pick + 1))).map(([n, t]) => feature(Color, n, [t], `${color}/${slug(n)}` === "red/highred" ? { advancement: wrap([trait("highred:pick", "HighRed", [], [{ count: 1, pool: ["tool:*"] }, { count: 1, pool: ["skills:*"] }])]) } : {}));
      advs.push(choose(`${color}:pick`, title, "Choose one.", options.map(traitId)));
    }
    const kit = GEAR[Color];
    advs.push(grant(`${color}:gear`, "Starting Gear", kit.filter(g => !Array.isArray(g)).map(gearId)));
    for ( const g of kit.filter(Array.isArray) ) advs.push(choose(`${color}:gear-pick`, "Starting Gear", "Choose one.", g.map(gearId)));

    const c = item(Color, "race", `color:${color}`, color, {
      description: { value: html(own), chat: "" }, identifier: `rr-${color}`, advancement: wrap(advs), type: { value: "humanoid", subtype: color, custom: "" },
      movement: { speeds: { walk }, units: "ft", hover: false }, senses: { ranges: color === "green" ? { darkvision: 60 } : {}, units: "ft", special: "" }
    }, { color, credits: +(has["Starting Gear"].match(/(\d+) extra credits/)?.[1] ?? 0) });
    if ( (color === "green") && !/darkvision 60 ft/.test(has["Neural Implants"]) ) throw new Error("Green: darkvision");
    c.flags[MOD].rev = hash([c.system.description, c.system.movement, c.system.senses]);
    colors.push(c);
  }
  const spare = Object.keys(RULES).filter(k => !used.has(k)); if ( spare.length ) throw new Error(`Rules for traits that aren't in the book: ${spare}`);
  return { colors, traits };
}
