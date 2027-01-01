// A small stand-in for Foundry. Damage goes through the real applyDamage/calculateDamage code from dnd5e 6.1.2.
import fs from "node:fs";
const src = fs.readFileSync("/home/claude/ref/dnd5e/module/documents/actor/actor.mjs", "utf8").split("\n");
const from = src.findIndex(l => l.startsWith("  async applyDamage("));
const to = src.findIndex((l, i) => i > from && l.startsWith("  async applyTempHP("));
let end = to; while ( !src[end].startsWith("  /* ---") ) end--;
const body = src.slice(from, end).join("\n");
fs.writeFileSync("test/_real.mjs", `const simplifyBonus = v => Number(v) || 0;\nexport default Base => class extends Base {\n${body}\n}`);

const isObj = o => o && typeof o === "object" && (o.constructor === Object);
export const merge = (t, s) => { for ( const [k, v] of Object.entries(s) ) { if ( isObj(v) && isObj(t[k]) ) merge(t[k], v); else t[k] = isObj(v) ? merge({}, v) : v; } return t; };
export const expand = o => { const out = {}; for ( const [k, v] of Object.entries(o) ) { const p = k.split("."); let c = out; while ( p.length > 1 ) c = c[p.shift()] ??= {}; if ( isObj(v) && isObj(c[p[0]]) ) merge(c[p[0]], expand(v)); else c[p[0]] = isObj(v) ? expand(v) : v; } return out; };
const clone = o => o instanceof Set ? new Set(o) : Array.isArray(o) ? o.map(clone) : isObj(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)])) : o;
Math.clamp = (v, a, b) => Math.min(b, Math.max(a, v)); Number.isNumeric = n => n !== null && n !== "" && !Array.isArray(n) && !isObj(n) && Number.isFinite(+n);

const hooks = {};
globalThis.Hooks = {
  on: (n, f) => { (hooks[n] ??= []).push(f); return f; }, off: (n, f) => { hooks[n] = (hooks[n] ?? []).filter(x => x !== f); }, once: (n, f) => Hooks.on(n, f),
  call: (n, ...a) => (hooks[n] ?? []).every(f => f(...a) !== false), callAll: (n, ...a) => { (hooks[n] ?? []).forEach(f => f(...a)); return true; },
  hooks
};
globalThis.foundry = { utils: { deepClone: clone, isEmpty: o => !o || !Object.keys(o).length, escapeHTML: s => s, setProperty: (o, k, v) => { const p = k.split("."); while ( p.length > 1 ) o = o[p.shift()] ??= {}; o[p[0]] = v; return true; }, getProperty: (o, k) => k.split(".").reduce((c, p) => c?.[p], o), mergeObject: merge }, applications: { api: { DialogV2: { wait: async o => { log.dialogs++; log.asked.push(o); return typeof dialogAnswer.value === "function" ? dialogAnswer.value(o) : dialogAnswer.value; } } } } };
export const dialogAnswer = { value: true }; export const log = { dialogs: 0, used: [], asked: [], rolls: [], chat: [], notes: [] };
const settings = {};
class Coll extends Map { find(f) { for ( const v of this.values() ) if ( f(v) ) return v; } filter(f) { return [...this.values()].filter(f); } some(f) { return this.filter(f).length > 0; } map(f) { return [...this.values()].map(f); } forEach(f) { [...this.values()].forEach(f); } [Symbol.iterator]() { return this.values(); } }
const gm = { id: "gm", isSelf: true, isGM: true, active: true, name: "GM", targets: new Set() };
globalThis.game = {
  userId: "gm", user: gm, users: Object.assign([gm], { activeGM: gm }), time: { worldTime: 1000 }, combats: Object.assign([], {}), combat: null, actors: new Coll(), scenes: {}, messages: new Coll(),
  modules: new Map([["red-rising-5e", {}]]), settings: { register: (m, k, d) => settings[k] = d.default, get: (m, k) => settings[k], values: settings }
};
globalThis.canvas = { tokens: { controlled: [] } };
globalThis.window = { innerWidth: 1920 }; globalThis.ui = { notifications: { warn: m => log.notes.push(m), info: m => log.notes.push(m) } };
const uuids = new Map(); globalThis.fromUuidSync = u => uuids.get(u) ?? null; globalThis.fromUuid = async u => uuids.get(u);
export const parryTotal = { value: 30 }; globalThis.Roll = class { constructor(f) { this.formula = f; } async evaluate() { log.rolls.push(this.formula); this.total = parryTotal.value; return this; } async toMessage(d) { log.chat.push({ ...d, content: d.flavor, flags: {} }); } };
export const nextDice = []; globalThis.CONFIG = {
  Dice: { randomUniform: () => nextDice.length ? nextDice.shift() : 0.5 }, queries: {},
  DND5E: { healingTypes: { healing: {}, temphp: {}, maximum: {} }, damageTypes: { slashing: { isPhysical: true }, piercing: { isPhysical: true }, bludgeoning: { isPhysical: true }, force: {}, fire: {}, lightning: {}, poison: {} }, damageResistanceTypes: {}, itemProperties: {}, validProperties: { weapon: new Set(), equipment: new Set(), consumable: new Set() }, weaponTypes: {}, weaponTypeMap: {}, weaponProficiencies: {}, weaponProficienciesMap: {}, consumableTypes: {}, currencies: { gp: {} }, languages: { standard: { children: {} } }, skills: {}, tools: {} }
};
export const attackers = {};
globalThis.ChatMessage = { getSpeaker: () => ({}), create: async d => { const m = { ...d, id: `m${log.chat.length}`, type: d.type ?? "base", setFlag: async (s, k, v) => { (m.flags[s] ??= {})[k] = v; } }; log.chat.push(m); Hooks.callAll("createChatMessage", m); return m; } };
class Sheet { static PARTS = { header: {}, details: {}, spells: {}, warnings: {}, tabs: {} }; static TABS = [{ tab: "details" }, { tab: "spells" }]; }
export class NSheet { static PARTS = { header: {}, features: {}, spells: {}, tabs: {} }; static TABS = [{ tab: "features" }, { tab: "spells" }]; }
class AAD { get availableAbilities() { return new Set(["str"]); } }
export class WD { get proficiencyMultiplier() { return Number(this.parent.actor.system.traits.weaponProf.value.has({ simpleM: "sim", simpleR: "sim", martialM: "mar", martialR: "mar", rrRazor: "rrRazor" }[this.type.value])); } }
globalThis.dnd5e = { applications: { actor: { CharacterActorSheet: Sheet, NPCActorSheet: NSheet } }, dataModels: { activity: { AttackActivityData: AAD }, item: { WeaponData: WD } } };

const all = JSON.parse(fs.readFileSync("tmp-packs/all.json"));
const lib = Object.fromEntries(["razors", "melee", "guns", "armor", "emps"].flatMap(k => all[k]).map(i => [i.name, i]));
const Real = (await import("./_real.mjs")).default;
class BaseActor {
  constructor(name, { type = "character", hp = 95, gear = [], prof = 1, owner = false, dr = [] } = {}) {
    this.name = name; this.documentName = "Actor"; this.id = name; this.uuid = `Actor.${name}`; this.type = type; this.flags = {}; this.statuses = new Set(); this.isOwner = true; this.hasPlayerOwner = owner; this.effects = []; this.items = new Coll();
    this._hp = { value: hp, max: hp, temp: 0, tempmax: 0 }; this.dexSave = 0;
    for ( const n of gear ) this.add(n, prof);
    this.system = { traits: { di: { value: new Set() }, dr: { value: new Set(dr) }, dv: { value: new Set() }, ci: { value: new Set() } }, details: { type: { value: "humanoid" } }, abilities: { dex: { mod: 4 } }, attributes: {} };
    this.prep(); game.actors.set(this.id, this); uuids.set(this.uuid, this);
  }
  add(name, prof = 1) {
    const d = clone(lib[name]); const actor = this;
    const item = { id: `${name}`, uuid: `${this.uuid}.Item.${name}`, name, img: d.img, type: d.type, flags: d.flags, actor: this, parent: this, documentName: "Item", system: { ...d.system, equipped: true, properties: new Set(d.system.properties), proficiencyMultiplier: prof, isArmor: ["light", "medium", "heavy", "shield"].includes(d.system.type.value), uses: { ...d.system.uses, max: d.system.uses.max, value: +d.system.uses.max - d.system.uses.spent } },
      async update(u) { merge(item, expand(u)); actor.prep(); Hooks.callAll("updateItem", item, expand(u), {}, "gm"); } };
    item.system.activities = new Coll(Object.entries(d.system.activities).map(([k, a]) => [k, { ...a, id: k, canUse: true, item, actor, getAttackData: () => ({ parts: ["5"], data: {} }), use: async function() { log.used.push(`${item.name}:${a.name ?? k}`); return true; }, labels: { damages: (a.damage?.parts?.length ? a.damage.parts : [d.system.damage?.base]).filter(p => p?.number).map(p => ({ formula: `${p.number}d${p.denomination}` })) } }]));
    this.items.set(item.id, item); uuids.set(item.uuid, item); return item;
  }
  /** Give this character a class at a level, with every feature the advancement grants. */
  level(cls, level, path = null) {
    const actor = this, C = all.classes.find(c => c.system.identifier === cls), P = path && all.paths.find(p => p.system.identifier === path), scale = this.system.scale ??= {};
    const make = d => {
      const item = { id: d._id, uuid: `${this.uuid}.Item.${d._id}`, name: d.name, img: d.img, type: d.type, flags: clone(d.flags), actor: this, parent: this, documentName: "Item", system: { ...clone(d.system), properties: new Set() } };
      const u = item.system.uses; if ( u ) { const m = { "@prof": 2 + Math.floor((level - 1) / 4), "max(1, @abilities.cha.mod)": Math.max(1, this.system.abilities.cha?.mod ?? 0) }[u.max] ?? (/scale/.test(u.max) ? Number(Object.values(scale[u.max.split(".")[1]]?.[u.max.split(".")[2]] ?? { value: 0 })[0]) : Number(u.max)); u.max = m; Object.defineProperty(u, "value", { get: () => u.max - u.spent, enumerable: true }); }
      item.update = async c => { const e = expand(c); if ( e.system?.uses ) u.spent = e.system.uses.spent; actor.prep(); };
      if ( item.system.activities ) item.system.activities = new Coll(Object.entries(item.system.activities).map(([k, a]) => [k, { ...a, id: k, item, actor, type: a.type }]));
      this.items.set(item.id, item); return item;
    };
    for ( const src of [C, P].filter(Boolean) ) { const me = make(src); if ( src === C ) me.system.levels = level;
      for ( const a of Object.values(src.system.advancement) ) {
        if ( a.type === "ScaleValue" ) { const l = Math.max(...Object.keys(a.configuration.scale).map(Number).filter(x => x <= level), 0); if ( l ) (scale[src.system.identifier] ??= {})[a.configuration.identifier] = a.configuration.scale[l]; }
      }
      for ( const a of Object.values(src.system.advancement) ) if ( (a.type === "ItemGrant") && (a.level <= level) ) for ( const g of a.configuration.items ) make(all.features.find(f => g.uuid.endsWith(f._id)));
    }
    this.system.attributes.prof = this.profBonus = 2 + Math.floor((level - 1) / 4); this.prep(); return this;
  }
  /** Give this character a Color and its traits. */
  color(name) {
    const d = all.colors.find(c => c.name === name), actor = this;
    for ( const src of [d, ...all.traits.filter(t => t.flags["red-rising-5e"].cls === name.toLowerCase())] ) {
      const item = { id: src._id, uuid: `${this.uuid}.Item.${src._id}`, name: src.name, img: src.img, type: src.type, flags: clone(src.flags), actor, parent: actor, documentName: "Item", system: { ...clone(src.system), properties: new Set() } };
      const u = item.system.uses; if ( u ) { u.max = u.max === "@prof" ? (this.profBonus ?? 2) : Number(u.max); Object.defineProperty(u, "value", { get: () => u.max - u.spent, enumerable: true }); }
      item.update = async c => { const e = expand(c); if ( e.system?.uses ) u.spent = e.system.uses.spent; actor.prep(); };
      if ( item.system.activities ) item.system.activities = new Coll(Object.entries(item.system.activities).map(([k, a]) => [k, { ...a, id: k, item, actor }]));
      this.items.set(item.id, item);
    }
    this.prep(); return this;
  }
  get itemTypes() { const o = { weapon: [], equipment: [], spell: [] }; this.items.forEach(i => (o[i.type] ??= []).push(i)); return o; }
  prep() {
    const eq = this.itemTypes.equipment.filter(i => i.system.equipped), armor = eq.find(i => ["light", "medium", "heavy"].includes(i.system.type.value)) ?? null, shield = eq.find(i => i.system.type.value === "shield") ?? null;
    const base = armor ? armor.system.armor.value : 14, bonus = this.effects.flatMap(e => e.system.changes).filter(c => c.key.endsWith("ac.bonus")).reduce((t, c) => t + +c.value, 0);
    const h = this._hp; this.system.attributes = { prof: this.profBonus ?? 2, exhaustion: this.exhaustion ?? 0, hp: { ...h, effectiveMax: h.max + h.tempmax, damage: h.max + h.tempmax - h.value }, ac: { equippedArmor: armor, equippedShield: shield, base, value: base + (shield ? 2 : 0) + bonus, calc: armor ? "armored" : "unarmored" } };
    this.system._source = { attributes: { hp: { ...h } } };
  }
  getRollData() { return {}; } testUserPermission() { return false; } getActiveTokens() { return this.tokens ?? []; }
  async update(u) { const e = expand(u); if ( e.system?.attributes?.hp ) merge(this._hp, e.system.attributes.hp); if ( e.system?.attributes?.exhaustion !== undefined ) this.exhaustion = e.system.attributes.exhaustion; if ( e.flags ) merge(this.flags, e.flags); this.prep(); Hooks.callAll("updateActor", this, e, {}, "gm"); return this; }
  async toggleStatusEffect(s, { active = true } = {}) { if ( active ) this.statuses.add(s); else this.statuses.delete(s); }
  async rollSavingThrow() { return [{ total: this.dexSave }]; }
  async deleteEmbeddedDocuments(t, ids) { this.effects = this.effects.filter(e => !ids.includes(e.id)); this.prep(); }
  async createEmbeddedDocuments(t, d) { d.forEach(x => this.effects.push({ ...x, id: `e${Math.random()}` })); this.prep(); }
}
export const Actor = Real(BaseActor);
export function fight(...actors) { const c = { id: "fight", started: true, round: 1, turn: 0, combatants: actors.map(actor => ({ actor })), turns: actors.map(actor => ({ actor })) }; game.combats.length = 0; game.combats.push(c); game.combat = c; return c; }
export async function go(c, round, turn) { Object.assign(c, { round, turn }); Hooks.callAll("updateCombat", c, { round, turn }); await settle(); }
export const settle = async () => { for ( let i = 0; i < 30; i++ ) await new Promise(r => setImmediate(r)); };
/** An attack roll in chat that hit somebody. */
export function attackMessage(attacker, weapon, act, target, { total = 20, critical = false, flags = {} } = {}) {
  const id = `attack${game.messages.size}x${Math.random()}`, activity = attacker.items.get(weapon).system.activities.get(act);
  const m = { id, type: "attack", flags: { "red-rising-5e": flags }, rolls: [{ total, isCritical: critical }], getAssociatedActivity: () => activity, system: { evaluatedTargets: [{ actor: target.uuid, name: target.name, isMiss: false }], toObject: () => ({ targets: [target.uuid] }) },
    async update(u) { merge(m, expand(u)); Hooks.callAll("updateChatMessage", m); }, async setFlag(s, k, v) { return m.update({ [`flags.${s}.${k}`]: v }); } };
  game.messages.set(id, m); return m;
}
/** Roll damage the way an attack card does, through the module's own hooks. */
export function damageMessage(attacker, weapon, act, dice, { critical = false } = {}) {
  const item = attacker.items.get(weapon), activity = item.system.activities.get(act), config = { subject: activity, isCritical: critical, rolls: [] }, message = { data: {} }, dialog = {};
  Hooks.call("dnd5e.preRollDamage", config, dialog, message);
  const type = activity.damage.parts[0]?.types[0] ?? item.system.damage.base.types[0];
  return { type: "damage", id: "dmg", flags: message.data.flags, config, dialog, rolls: [{ total: dice, isCritical: config.isCritical, options: { type, properties: [] } }], system: { getDamageApplicationOptions: o => ({ ...o, ignore: { immunity: undefined, resistance: undefined, vulnerability: undefined } }) }, setFlag: async () => {} };
}
export async function hit(target, message) {
  const damages = message.rolls.map(r => ({ value: r.total, type: r.options.type, properties: new Set() }));
  await target.applyDamage(damages, { ...message.system.getDamageApplicationOptions({ multiplier: 1 }), isDelta: true, origin: message, originatingMessage: message });
  await settle();
}
await import("../red-rising-5e/scripts/main.mjs");
Hooks.callAll("init"); Hooks.callAll("ready"); await settle();
