import { CLASS_ICON as IMG, ICONS, iconFor } from "../red-rising-5e/scripts/icons.mjs";
import { createHash } from "node:crypto";
// Turns Chapter 3 of the handbook into class, path and feature items.
const hash = o => createHash("sha256").update(JSON.stringify(o)).digest("hex").slice(0, 12);
export function buildClasses({ text, id, slug, stats, MOD, activity, save, part }) {
  const all = text.split("\n");
  const from = all.indexOf("# Chapter 3: Classes"), to = all.indexOf("# Chapter 4: Backgrounds");
  let fence = false;
  const lines = all.slice(from, to).filter(l => !/^\\page|^<|^```|src=|style=/.test(l.trim()));
  const inline = s => s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>").replace(/\[(\w+)\]\(#p\d+\)/g, "$1");
  const cells = l => l.split("|").slice(1, -1).map(c => c.trim());
  function html(ls) {
    const out = []; let list = [], rows = [];
    const flush = () => {
      if ( list.length ) out.push(`<ul>${list.map(x => `<li>${inline(x)}</li>`).join("")}</ul>`);
      if ( rows.length ) { const [h, , ...b] = rows; out.push(`<table><thead><tr>${h.map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${b.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`); }
      list = []; rows = [];
    };
    for ( const l of ls ) {
      if ( !l.trim() || l.startsWith(">") || l.startsWith("#") ) continue;
      if ( l.startsWith("- ") ) { if ( rows.length ) flush(); list.push(l.slice(2)); }
      else if ( l.startsWith("|") ) { if ( list.length ) flush(); rows.push(cells(l)); }
      else { flush(); out.push(`<p>${inline(l)}</p>`); }
    }
    flush(); return out.join("");
  }
  /** Split lines into { heading: lines } at one heading depth. */
  function parts(ls, mark) {
    const found = {}; let now = "";
    for ( const l of ls ) { if ( l.startsWith(`${mark} `) ) { now = l.slice(mark.length + 1).trim(); found[now] = []; } else if ( now || !mark ) (found[now] ??= []).push(l); else (found[""] ??= []).push(l); }
    return found;
  }
  const big = parts(lines, "##");

  /* ---- what each feature can do ---- */
  const DC = { berserker: "str", zephyr: "dex", nemesis: "dex", orion: "dex", archon: "cha" };
  const A = (name, takes, text, o = {}) => ({ name, takes, text, ...o });
  const uses = (max, period) => ({ max, period });
  const gadgets = () => [
    A("Flash", "special", "Within 60 feet, 20-foot radius. An enemy that fails is blinded until the end of its next turn. If you've blinded it this way already this fight, it has advantage.", { save: ["con"], spend: 1 }),
    A("Smoke", "special", "Within 60 feet, 20 feet across. You can Fade inside it, even in bright light. It lasts 1d4 + 1 rounds, or 10 minutes outside combat.", { spend: 1 }),
    A("EMP", "special", "Within 60 feet, one target. Dexterity save, or its powered gear is disabled until the end of its next turn.", { spend: 1, do: "rigEmp" })
  ];
  const once = uses("1", "sr"), RIG = { rig: 1 };
  const F = {
    "berserker/all-in": { acts: [A("Go All In", "special", "Before your first attack this turn. You have advantage on your melee attacks this turn. Until the start of your next turn, attacks against you have advantage and you can't Parry.", { do: "allIn" })] },
    "helldiver/spin-the-drill": { acts: [A("Spin the Drill", "special", "Replaces one attack of your Attack action. Charge up to 30 feet in a straight line through your enemies without provoking. Each enemy in your path takes your weapon's dice + Strength, or half on a success.", { cost: { momentum: 1 }, save: ["dex"], onSave: "half", damage: [[1, 8, "slashing", "@abilities.str.mod"]], do: "drill" })] },
    "berserker/momentum-moves": { acts: [
      A("Break Loose", "special", "End one grapple or restraint on yourself, or stand up without spending movement.", { cost: { momentum: 1 } }),
      A("Drag", "bonus", "One enemy within 5 feet makes a Strength save or is grappled by you. Hauling it doesn't slow you this turn.", { cost: { momentum: 1 }, save: ["str"] }),
      A("Shoulder Check", "bonus", "One enemy within 5 feet makes a Strength save or falls prone. It can't Parry until it stands up.", { cost: { momentum: 1 }, save: ["str"] }),
      A("Extra Swing", "bonus", "Make one weapon attack.", { cost: { momentum: 3 } }),
      A("War Cry", "bonus", "Each enemy within 10 feet that can hear you makes a Wisdom save or is frightened until the end of your next turn.", { cost: { momentum: 3 }, save: ["wis"] })] },
    "berserker/relentless": { grants: [["system.attributes.movement.bonus", 10]] },
    "berserker/first-to-blood": { grants: [["system.attributes.init.roll.mode", 1]] },
    "berserker/unbroken": { grants: [["system.abilities.str.value", 3], ["system.abilities.con.value", 3]] },
    "fever-cloud/fever-cloud": { uses: uses("@prof", "lr"), acts: [A("Take a Dose", "bonus", "Lasts 1 minute. You gain 1 Momentum and can't be frightened, and each hit's bludgeoning, piercing and slashing damage is lowered by your proficiency bonus. When it ends, you gain one level of exhaustion.", { spend: 1, gain: { momentum: 1 }, do: "dose" })] },
    "fever-cloud/war-chant": { acts: [A("Chant", "bonus", "Until the start of your next turn, allies within 30 feet who can hear you add 1d4 to their weapon damage.")] },
    "fever-cloud/touch-of-winter": { acts: [A("Touch of Winter", "special", "Once on each of your turns, after a melee hit. On a failure, until the start of your next turn, its speed is halved and it can't Parry or take reactions.", { save: ["con"] })] },
    "minotaur/horns-down": { acts: [A("Horns Down", "special", "After moving 20 feet straight at a creature and hitting it in melee. On a failure, it's thrown 15 feet and knocked prone.", { save: ["str"] })] },
    "zephyr/slip": { acts: [A("Slip", "bonus", "You take the Disengage action and gain 1 Cadence.", { gain: { cadence: 1 } })] },
    "zephyr/cadence-moves": { acts: [
      A("Lunge", "special", "One blade attack you make has 10 more feet of reach.", { cost: { cadence: 1 } }),
      A("Lash", "bonus", "Make one whip attack. Your next whip hit leaves out your ability modifier.", { cost: { cadence: 1 }, do: "lash" }),
      A("Bind", "special", "On a whip hit. On a failure, the target has disadvantage on attacks until the end of your next turn.", { cost: { cadence: 2 }, save: ["str"] }),
      A("Disarm", "special", "On a whip hit. On a failure, the target drops its weapon. It can pick it up on its turn without using an action.", { cost: { cadence: 2 }, save: ["str"] }),
      A("Flurry", "bonus", "Make two blade attacks. Your next two blade hits leave out your ability modifier and don't build or reset Cadence.", { cost: { cadence: 3 }, do: "flurry" })] },
    "zephyr/quicksilver": { grants: [["system.abilities.dex.save.roll.mode", 1]] },
    "zephyr/afterimage": { uses: uses("2", "sr") },
    "zephyr/the-west-wind": { grants: [["system.abilities.dex.value", 3]] },
    "duelist-of-the-bleeding-place/declare": { acts: [A("Declare", "bonus", "Your target is now your opponent. Cadence Moves against it cost 1 less, and you have disadvantage on attacks against anyone else.", { do: "foe" })] },
    "duelist-of-the-bleeding-place/the-elm-breaks": { uses: uses("1", "lr") },
    "venusian-rapier/find-the-seam": { acts: [A("Find the Seam", "bonus", "Your next blade attack this turn ignores the target's Aegis, and it can't use Duelist's Guard.", { cost: { cadence: 1 }, do: "seam" })] },
    "lashmaster/tangle": { acts: [A("Tangle", "bonus", "One creature within 20 feet. On a failure, its speed is 0 until the start of your next turn. You can't attack anyone else with the whip while it's tangled.", { cost: { cadence: 1 }, save: ["dex"] })] },
    "lashmaster/thracian-tempest": { acts: [A("Thracian Tempest", "action", "Each enemy within 20 feet. On a failure, it also falls prone. The damage uses a 2d8 whip, so adjust it for other razors.", { cost: { cadence: 3 }, save: ["dex"], onSave: "half", damage: [[4, 8, "slashing", "@mod"]] })] },
    "nemesis/fade": { acts: [A("Fade", "bonus", "You hide. You need dim light, darkness, or light cover, and no enemy within 5 feet.", { do: "hide" })] },
    "nemesis/rig": { uses: uses("@scale.nemesis.rig-charges", "sr"), acts: gadgets() },
    "nemesis/wallcrawler": { grants: [["system.attributes.movement.speeds.climb", "@attributes.movement.speed", "upgrade"]] },
    "nemesis/smoke-and-mirrors": { acts: [A("Smoke and Mirrors", "bonus", "You Fade even with an enemy within 5 feet of you.", { cost: RIG, do: "hide" })] },
    "nemesis/ghost-in-the-room": { uses: uses("2", "sr"), acts: [A("Fade After an Ambush", "special", "After an Ambush hit, you Fade as part of that attack.", { spend: 1, do: "hide" })] },
    "nemesis/ghost-of-the-society": { grants: [["system.abilities.dex.value", 3]] },
    "howler/mark-the-prey": { acts: [A("Mark the Prey", "bonus", "Your target is marked. If an ally has hit it since your last turn, your Crossfire triggers on it even if you haven't switched weapons.", { do: "foe" })] },
    "howler/wolfcloak": { acts: [A("Wolfcloak Fade", "reaction", "When an ally drops an enemy and no enemy is within 5 feet of you, you Fade.", { do: "hide" })] },
    "howler/bring-it-down": { uses: once, acts: [A("Bring It Down", "special", "Your marked enemy dropped below half. Each ally who can see it can use its reaction to move up to half its speed toward it and make one attack.", { spend: 1 })] },
    "umbra/eyes-of-the-dark": { grants: [["system.attributes.senses.ranges.darkvision", 60]] },
    "umbra/kill-the-lights": { uses: once, acts: [A("Kill the Lights", "action", "Every light within 60 feet goes out. Creatures without darkvision or night vision are blinded for 1 round. After that, the area is dim light.", { spend: 1 })] },
    "umbra/nightfall": { uses: once, acts: [A("Nightfall", "bonus", "Lasts 3 rounds, or 5 minutes outside combat. When you drop an enemy, you Fade and can move 20 feet. An enemy you hit while hidden can't see you until the end of your next turn.", { spend: 1 })] },
    "sapper/field-kit": { uses: uses("@scale.sapper.rig-charges", "sr"), acts: gadgets(), smart: true },
    "sapper/rigged-to-blow": { smart: true, acts: [A("Plant a Charge", "action", "It goes off when an enemy comes within 5 feet, or when you trigger it as a bonus action. Each creature within 10 feet makes the save. If an enemy fails, it counts as a ranged hit for Crossfire.", { cost: RIG, save: ["dex"], onSave: "half", damage: [[4, 6, "force"]] })] },
    "sapper/overcharge": { acts: [A("Overcharge", "special", "Pick one for this gadget. Wider: double its area. Longer: double its rounds. Nastier: +2 to its save DC. Harder: two more of its damage dice.", { cost: RIG })] },
    "sapper/chain-reaction": { uses: once, acts: [A("Chain Reaction", "action", "Everything you've placed goes off at once. Each blast deals an extra 3d8. Powered armor caught in two or more is disabled until its owner finishes a long rest.", { spend: 1 })] },
    "orion/draw-a-bead": { acts: [A("Draw a Bead", "bonus", "Your target is marked. Each gun hit on it gives you 1 Bead point.", { do: "bead" })] },
    "orion/slide-to-cover": { acts: [A("Slide to Cover", "bonus", "Move up to 15 feet to a spot with cover, without provoking opportunity attacks.")] },
    "orion/suppressing-fire": { acts: [A("Suppressing Fire", "action", "Each enemy in a 15-foot square within your gun's normal range. On a failure, it has disadvantage on attacks until the start of your next turn.", { save: ["dex"] })] },
    "orion/spending-bead": { acts: [
      A("Snap Shot", "reaction", "Your marked enemy left cover or attacked someone other than you. Shoot it once.", { cost: { bead: 1 }, do: "snap" }),
      A("Pin Down", "bonus", "Your marked enemy saves with Strength or Dexterity, its choice. On a failure, its speed is halved until the start of your next turn.", { cost: { bead: 1 }, save: ["str", "dex"] }),
      A("Bank Shot", "special", "Your next shot this turn ignores cover.", { cost: { bead: 2 } }),
      A("Heartshot", "special", "Your next gun attack against your marked enemy spends every point. On a hit, it deals an extra 2d10 per point in place of your Bead damage.", { do: "heartshot" })] },
    "orion/loadout": { uses: uses("@scale.orion.special-rounds", "sr"), acts: [A("Load a Special Round", "special", "Pick any type from the Ammunition table that your gun can fire.", { spend: 1 })] },
    "orion/hunter-in-the-stars": { grants: [["system.abilities.dex.value", 3]] },
    "gemini/lead-rain": { uses: once, acts: [A("Lead Rain", "action", "Each enemy within 15 feet. On a failure, it takes one hit from each gun, or half on a success. Roll each gun's damage.", { spend: 1, save: ["dex"], do: "leadRain" })] },
    "longshot/one-breath": { uses: once, acts: [A("One Breath", "special", "Your next attack is a Heartshot with d12s. The target can't use an Aegis against it, and if you were hidden, you stay hidden.", { spend: 1, do: "oneBreath" })] },
    "rifle-line/kill-lane": { acts: [A("Kill Lane", "bonus", "Choose a line 60 feet long. Until the start of your next turn, when an enemy enters it, use your reaction to shoot it. On a hit, it saves with Strength or Dexterity. On a failure it can't move any farther this turn, and on a success its speed is halved.", { save: ["str", "dex"] })] },
    "rifle-line/not-one-step": { uses: once, acts: [A("Not One Step", "action", "For 3 rounds, nothing can move you or knock you prone. When an enemy moves within 60 feet, you can shoot it once without your reaction, up to three times per round.", { spend: 1 })] },
    "archon/orders": { uses: uses("@prof", "sr"), acts: [A("Give an Order", "bonus", "One ally who can hear you uses its reaction to move up to half its speed or make one attack.", { spend: 1 })] },
    "archon/hold-the-line": { uses: uses("max(1, @abilities.cha.mod)", "lr") },
    "archon/rally": { uses: once, acts: [A("Rally", "bonus", "Each ally within 60 feet heals, even at 0 hit points. Allies who are prone can stand up for free.", { spend: 1, heal: "10 * @abilities.cha.mod" })] },
    "archon/the-banner-stands": { uses: once },
    "archon/imperator": { grants: [["system.abilities.cha.value", 3]] },
    "legate/formation": { acts: ["Wedge|Allies within 50 feet have +10 feet of speed when they move toward an enemy.", "Testudo|Allies within 50 feet have +1 AC while within 5 feet of another ally.", "Pincer|Allies within 50 feet have +2 on attack rolls against an enemy within 5 feet of two or more of your side."].map(s => A(s.split("|")[0], "special", `${s.split("|")[1]} It lasts until the start of your next turn.`, { do: "formation" })) },
    "legate/cannae": { uses: once, acts: [A("Cannae", "bonus", "For 2 rounds, an enemy within 50 feet of you has disadvantage on attacks and can't take reactions while it's within 5 feet of two or more of your side.", { spend: 1 })] },
    "primus/lead-from-the-front": { acts: [A("Lead From the Front", "special", "Part of a melee hit, once per turn. If the ally attacks, its first attack has advantage, and it adds your Charisma modifier to the damage of each hit.", { cost: { orders: 1 } })] },
    "primus/my-house-my-shield": { acts: [A("My House, My Shield", "reaction", "An attack would hit an ally within 30 feet. You swap places and take the hit instead.")] },
    "primus/take-the-standard": { uses: once, acts: [A("Take the Standard", "bonus", "For 3 rounds, you and each ally within 50 feet add your Charisma modifier to damage rolls.", { spend: 1 })] },
    "praetor/countermand": { acts: [A("Countermand", "bonus", "One enemy within 50 feet. On a failure, it can't Parry or take reactions until the start of its next turn.", { cost: { orders: 1 }, save: ["wis"] })] },
    "praetor/break-their-nerve": { acts: [A("Break Their Nerve", "bonus", "One enemy within 30 feet that can hear you. Your Charisma (Intimidation) check against its Wisdom save. If you win, it's frightened until the end of its next turn. If it wins, it's immune for 24 hours.")] },
    "praetor/false-opening": { uses: uses("max(1, @abilities.cha.mod)", "lr"), acts: [A("False Opening", "reaction", "An enemy within 50 feet attacks an ally. That attack has disadvantage.", { spend: 1 })] },
    "praetor/rout": { uses: once, acts: [A("Rout", "action", "Each enemy within 50 feet that can hear you. On a failure, it's frightened until the end of its next turn and must move away from you. Ends early on a creature that takes damage.", { spend: 1, save: ["wis"] })] }
  };
  const used = new Set();

  function makeActs(key, cls, spec) {
    const out = {};
    (spec.acts ?? []).forEach((a, i) => {
      const _id = id(`act:${key}:${a.name}`);
      const calc = spec.smart ? { calculation: "", formula: "8 + @prof + max(@abilities.int.mod, @abilities.dex.mod)" } : { calculation: DC[cls], formula: "" };
      const base = {
        sort: i, img: iconFor(cls, key, a.name), activation: { type: a.takes, value: a.takes === "special" ? null : 1, condition: "", override: false },
        description: { chatFlavor: a.text, value: "" },
        flags: { [MOD]: { cost: a.cost ?? null, gain: a.gain ?? null, do: a.do ?? null } }
      };
      if ( a.spend ) base.consumption = { targets: [{ type: "itemUses", target: "", value: String(a.spend), scaling: { mode: "", formula: "" } }], scaling: { allowed: false, max: "" }, spellSlot: true };
      if ( a.save ) {
        const s = save(_id, a.name, a.save[0], 0, a.onSave ?? "none", (a.damage ?? []).map(([number, denomination, type, bonus = ""]) => part({ number, denomination, type }, bonus)), null, base);
        s.save = { ability: a.save, dc: calc };
        out[_id] = s;
      } else if ( a.heal ) out[_id] = activity(_id, "heal", a.name, { ...base, healing: { number: null, denomination: 0, bonus: "", types: ["healing"], custom: { enabled: true, formula: a.heal }, scaling: { mode: "", number: null, formula: "" } } });
      else out[_id] = activity(_id, "utility", a.name, { ...base, roll: { formula: "", name: "", prompt: false, visible: false } });
    });
    return out;
  }
  const item = (name, type, img, uid, system, flags) => ({ _id: id(uid), _key: `!items!${id(uid)}`, name, type, img, effects: [], folder: null, sort: 0, ownership: { default: 0 }, flags: { [MOD]: flags }, _stats: stats, system: { source: { custom: "Red Rising Player's Handbook", rules: "2014" }, ...system } });
  function feature(name, body, cls, owner, level, isPath, img) {
    const key = `${owner}/${slug(name)}`, spec = F[key] ?? {}; if ( F[key] ) used.add(key);
    const made = item(name, "feat", iconFor(cls, key) ?? (() => { throw new Error(`No icon: ${key}`); })(), `feat:${key}`, {
      description: { value: html(body), chat: "" }, identifier: `${owner}-${slug(name)}`, type: { value: "class", subtype: "" },
      requirements: `${isPath ? isPath : cls[0].toUpperCase() + cls.slice(1)} ${level}`, prerequisites: { level, items: [], repeatable: false }, properties: [],
      uses: { max: spec.uses?.max ?? "", spent: 0, recovery: spec.uses ? [{ period: spec.uses.period, type: "recoverAll" }] : [] }, activities: makeActs(key, cls, spec)
    }, { feature: key, cls, ...(spec.grants ? { grants: spec.grants.map(([k, value, type = "add"]) => ({ key: k, value: String(value), type })) } : {}) });
    // Changes whenever the feature does, so characters with an older copy can be brought up to date
    made.flags[MOD].rev = hash([made.system.description, made.system.activities, made.system.uses.max]);
    return made;
  }
  const adv = (_id, type, o) => ({ _id, type, configuration: {}, value: {}, hint: "", flags: {}, name: "", ...o });
  const SKILL = { Acrobatics: "acr", "Animal Handling": "ani", Athletics: "ath", Deception: "dec", History: "his", Insight: "ins", Intimidation: "itm", Investigation: "inv", Medicine: "med", Perception: "prc", Performance: "prf", Persuasion: "per", "Sleight of Hand": "slt", Stealth: "ste", Survival: "sur" };
  const ABIL = { Strength: "str", Dexterity: "dex", Constitution: "con", Intelligence: "int", Wisdom: "wis", Charisma: "cha" };
  const SCALE = { berserker: { Momentum: "momentum" }, zephyr: { Cadence: "cadence", "Cadence AC": "cadence-ac", "Rhythm Strike": "rhythm-strike" }, nemesis: { Crossfire: "crossfire", "Rig Charges": "rig-charges" }, orion: { "Bead Maximum": "bead", "Special Rounds": "special-rounds" }, archon: { "Allies per Order": "allies" } };
  const grant = (uid, level, docs, name) => adv(id(uid), "ItemGrant", { level, name, configuration: { items: docs.map(d => ({ uuid: `Compendium.${MOD}.classes.Item.${d._id}`, optional: false, sort: 0 })), optional: false, spell: null, sorting: "m" } });
  const scale = (uid, name, identifier, steps) => { const dice = Object.values(steps).some(v => /d/.test(v)); const s = {}; for ( const [l, v] of Object.entries(steps) ) s[l] = dice ? { number: +v.split("d")[0], faces: +v.split("d")[1], modifiers: [] } : { value: +String(v).replace("+", "") }; return adv(id(uid), "ScaleValue", { name, configuration: { identifier, type: dice ? "dice" : "number", distance: { units: "" }, scale: s } }); };
  const wrap = list => Object.fromEntries(list.map(a => [a._id, a]));

  // "Aspera and Your Class" from Chapter 5
  const calls = {};
  for ( const l of all.slice(all.indexOf("## Aspera and Your Class")).filter(l => l.startsWith("| **")) ) {
    const [who, works, not] = cells(l); calls[who.replaceAll("*", "").toLowerCase()] ??= { works: inline(works), waits: inline(not) };
  }
  const classes = [], paths = [], features = [], folders = [];
  for ( const [cls, Name] of Object.entries({ berserker: "Berserker", zephyr: "Zephyr", nemesis: "Nemesis", orion: "Orion", archon: "Archon" }) ) {
    const main = big[Name], sub = parts(main, "###"), intro = [];
    for ( const l of main ) { if ( l.startsWith("#") ) break; intro.push(l); }
    const at = main.findIndex(l => l.startsWith(`##### The ${Name}`)), rows = [];
    for ( const l of main.slice(at + 1) ) { if ( l.startsWith("|") ) rows.push(cells(l)); else if ( rows.length ) break; }
    const [head, , ...body] = rows; if ( body.length !== 20 ) throw new Error(`${Name}: ${body.length} levels`);
    const facts = Object.fromEntries(sub["Class Features"].map(l => l.match(/^\*\*(.+?):?\*\*:?\s*(.+)$/)).filter(Boolean).map(m => [m[1].replace(":", ""), m[2]]));
    const byLevel = {}, seen = new Set(), advs = [adv(id(`${cls}:hp`), "HitPoints", {})];
    body.forEach((r, i) => r[2].split(/,\s*(?![^(]*\))/).forEach(f => {
      const n = f.replace(/ \(.*\)/, "");
      if ( n === "Path feature" ) return;
      if ( n === "Ability Score Increase" ) return advs.push(adv(id(`${cls}:asi:${i}`), "AbilityScoreImprovement", { level: i + 1, value: { type: "asi" }, configuration: { points: 2, fixed: {}, cap: 2, locked: [], recommendation: null } }));
      if ( n === `${Name} Path` ) return advs.push(adv(id(`${cls}:path`), "Subclass", { level: i + 1, hint: html(sub[n]).replace(/<[^>]+>/g, "") }));
      if ( seen.has(n) || (n === "Rhythm Strike") ) return; seen.add(n);
      if ( !sub[n] ) throw new Error(`${Name}: no text for ${n}`);
      const doc = feature(n, sub[n], cls, cls, i + 1, null, IMG[cls]); features.push(doc); (byLevel[i + 1] ??= []).push(doc);
    }));
    for ( const [l, docs] of Object.entries(byLevel) ) advs.push(grant(`${cls}:grant:${l}`, +l, docs, "Class Features"));
    for ( const [col, identifier] of Object.entries(SCALE[cls]) ) {
      const c = head.indexOf(col), steps = {}; let last = null; if ( c < 0 ) throw new Error(`${Name}: no column ${col}`);
      body.forEach((r, i) => { if ( (r[c] !== last) && (r[c] !== "-") ) { steps[i + 1] = r[c]; } last = r[c]; });
      advs.push(scale(`${cls}:scale:${identifier}`, col, identifier, steps));
    }
    const trait = (uid, name, grants, choices = [], r = "") => adv(id(`${cls}:${uid}`), "Trait", { level: 1, name, classRestriction: r, value: { chosen: [] }, configuration: { mode: "default", allowReplacements: false, grants, choices } });
    const [, count, list] = facts.Skills.match(/Choose (\w+) from (.+)$/), shields = /shield|Aegis/i.test(facts.Armor);
    const pool = list.replace(/,? and /, ", ").split(/,\s*/).map(s => { if ( !SKILL[s] ) throw new Error(`Skill ${s}`); return `skills:${SKILL[s]}`; });
    advs.push(trait("saves", "Saving Throws", facts["Saving Throws"].split(", ").map(s => `saves:${ABIL[s]}`), [], "primary"), trait("skills", "Skills", [], [{ count: { two: 2, three: 3 }[count], pool }], "primary"),
      trait("weapons", "Weapons", ["weapon:sim", "weapon:mar"]), trait("armor", "Armor", ["armor:lgt", "armor:med", "armor:hvy", ...(shields ? ["armor:shl"] : [])]));
    const key = { berserker: ["str", "con"], archon: ["cha"] }[cls] ?? ["dex"];
    classes.push(item(Name, "class", IMG[cls], `class:${cls}`, {
      description: { value: `${html(intro)}<p><strong>Equipment:</strong> ${facts.Equipment}</p>`, chat: "" }, identifier: cls, levels: 1, advancement: wrap(advs), startingEquipment: [], wealth: "",
      spellcasting: { progression: "none", ability: "", preparation: { formula: "" } }, primaryAbility: { value: key, all: false }, hd: { denomination: facts["Hit Dice"].match(/d\d+/)[0], spent: 0, additional: "" }, properties: []
    }, { table: { head, rows: body }, razor: /razor/i.test(facts.Equipment.replace(/other than a razor/g, "")), aspera: calls[cls] ?? (() => { throw new Error(`${Name}: no Aspera row`); })() }));

    const psec = parts(big[`${Name} Paths`], "###");
    for ( const [path, ls] of Object.entries(psec) ) {
      if ( !path ) continue;
      const pk = slug(path), fs = parts(ls, "####"), lv = {}, padv = [];
      const pi = []; for ( const l of ls ) { if ( l.startsWith("#") ) break; pi.push(l); }
      for ( const [n, t] of Object.entries(fs) ) {
        if ( !n ) continue;
        const m = t.join(" ").match(/(\d+)(?:rd|th|st|nd) level/); if ( !m ) throw new Error(`${path}: level of ${n}`);
        const doc = feature(n, t, cls, pk, +m[1], path, IMG[cls]); features.push(doc); (lv[+m[1]] ??= []).push(doc);
      }
      if ( Object.keys(lv).join() !== "3,6,10,14" ) throw new Error(`${path}: ${Object.keys(lv)}`);
      for ( const [l, docs] of Object.entries(lv) ) padv.push(grant(`${pk}:grant:${l}`, +l, docs, "Path Features"));
      if ( pk === "sapper" ) padv.push(scale("sapper:scale", "Rig Charges", "rig-charges", { 3: "3", 5: "4", 9: "5" }));
      paths.push(item(path, "subclass", ICONS[cls][`path/${pk}`], `path:${pk}`, { description: { value: html(pi), chat: "" }, identifier: pk, classIdentifier: cls, advancement: wrap(padv), spellcasting: { progression: "none", ability: "", preparation: { formula: "" } } }, {}));
    }
  }
  const lost = Object.keys(F).filter(k => !used.has(k)); if ( lost.length ) throw new Error(`Unused: ${lost}`);
  return { classes, paths, features };
}
