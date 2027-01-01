/** The Combat tab, and the extra boxes on armor item sheets. */
import { MOD, ACT, PROPS } from "./const.mjs";
import * as R from "./rules.mjs";
import * as S from "./state.mjs";
import { setForm } from "./combat.mjs";
import { playEmp, playHit } from "./fx.mjs";
import * as K from "./classes.mjs";
import * as A from "./aspera.mjs";
import { addColorConfig } from "./colors.mjs";
import { empActor, reboot, TIERS } from "./emp.mjs";

const PART = "rrCombat";
const TEMPLATE = `modules/${MOD}/templates/combat-tab.hbs`;

/** Put the Combat tab on character and NPC sheets, and hide the empty Spells tab. */
export function addTab() {
  const { CharacterActorSheet, NPCActorSheet } = dnd5e.applications.actor;
  for ( const Sheet of [CharacterActorSheet, NPCActorSheet] ) {
    const { tabs, warnings, ...rest } = Sheet.PARTS;
    Sheet.PARTS = {
      ...rest,
      [PART]: { container: { classes: ["tab-body"], id: "tabs" }, template: TEMPLATE, scrollable: [""] },
      ...(warnings ? { warnings } : {}),
      ...(tabs ? { tabs } : {})
    };
    const list = Sheet.TABS.map(t => t.tab !== "spells" ? t : {
      ...t,
      condition: (doc, o) => (!t.condition || t.condition(doc, o))
        && (!S.setting("hideSpells") || !!doc.itemTypes?.spell?.length)
    });
    list.splice(1, 0, { tab: PART, label: "Combat", icon: "fa-solid fa-swords" });
    Sheet.TABS = list;
  }
  Hooks.on("dnd5e.prepareSheetContext", (sheet, partId, context) => {
    if ( partId === PART ) context.rr = prepare(sheet.actor, sheet.isEditable);
  });
  Hooks.on("renderCharacterActorSheet", activate);
  Hooks.on("renderNPCActorSheet", activate);
  Hooks.on("renderItemSheet5e", itemFields);
}

/* ---------------------------------------------- */

function prepare(actor, editable) {
  const now = S.clock();
  const left = t => R.timerText(t, now);
  const d = S.defenses(actor);
  const pct = (a, b) => b ? Math.round(Math.clamp(a / b, 0, 1) * 100) : 0;
  const rr = { editable, isGM: game.user.isGM, classes: K.prepare(actor), aspera: A.prepare(actor) };

  if ( d.armor ) {
    const g = S.gearState(actor, d.armor.id);
    const down = S.isDown(actor, d.armor);
    let status = "Up";
    if ( down ) status = g.emp ? `No power, ${left(g.emp)}` : "Broken";
    else if ( g.shieldOff ) status = `${g.shieldOff.reason === "generator" ? "Generator hit" : "Overheated"}, ${left(g.shieldOff)}`;
    rr.armor = {
      id: d.armor.id, name: d.armor.name, img: d.armor.img, dr: d.dr, down,
      shield: d.shieldMax ? {
        value: d.shieldPoints, max: d.shieldMax, up: d.shieldUp, status, pct: d.shieldUp ? pct(d.shieldPoints, d.shieldMax) : 0
      } : null,
      hull: d.hullMax ? { value: d.hull, max: d.hullMax, pct: pct(d.hull, d.hullMax), status: down ? status : "Working" } : null,
      seal: S.itemFlags(d.armor).woundSeal ? { used: !!g.sealUsed } : null
    };
  }

  const razors = S.razorsOf(actor);
  if ( razors.length ) {
    const block = S.parryBlock(actor);
    const mode = S.parryMode(actor);
    rr.parry = {
      ready: !block, why: block,
      modes: [["never", "By hand"], ["ask", "Ask me"], ["always", "Always"]].map(([value, label]) => ({
        value, label, selected: value === mode
      }))
    };
  }

  if ( S.combatOf(actor) ) rr.reaction = { ready: K.canReact(actor) };

  rr.weapons = (actor.itemTypes.weapon ?? []).filter(i => i.system.equipped).map(item => {
    const razor = item.system.activities.has(ACT.whip);
    const uses = item.system.uses;
    const max = Number(uses?.max) || 0;
    const acts = item.system.activities.filter(a => a.canUse).map(a => ({
      id: a.id, name: a.name || "Attack",
      detail: a.labels?.damages?.map(x => x.formula).filter(Boolean).join(" + ") ?? "",
      current: razor && (a.id === ACT[S.formOf(item)])
    }));
    return {
      id: item.id, name: item.name, img: item.img, razor, form: S.formOf(item), acts,
      ammo: S.itemFlags(item).gun && max ? { value: uses.value, max, empty: uses.value <= 0 } : null,
      down: S.isDown(actor, item), left: left(S.gearState(actor, item.id).emp)
    };
  });

  rr.powered = actor.items.filter(S.isPowered).map(item => {
    const g = S.gearState(actor, item.id);
    const worn = item.system.equipped;
    const on = S.isSwitchedOn(actor, item);
    const toggles = !!S.itemFlags(item).toggles;
    let status = "On";
    if ( g.emp ) status = `${g.emp.fried ? "Fried" : "No power"}, ${left(g.emp)}`;
    else if ( !worn ) status = "Not equipped";
    else if ( !on ) status = "Off";
    else if ( S.itemFlags(item).gravBoots ) status = "On, flying speed 60 ft.";
    return { id: item.id, name: item.name, img: item.img, down: !!g.emp, off: !worn || !on, toggles, status };
  });
  rr.anyDown = rr.powered.some(p => p.down);
  return rr;
}

/* ---------------------------------------------- */

/** Folded parts somebody opened, so they don't snap shut every time the sheet redraws. */
const unfolded = new Set();

function activate(sheet, element) {
  const root = element.querySelector(".rr-combat");
  if ( !root || root.dataset.rrBound ) return;
  root.dataset.rrBound = "1";
  const actor = sheet.actor;
  for ( const fold of root.querySelectorAll("details[data-rr-fold]") ) {
    const key = `${actor.uuid}:${fold.dataset.rrFold}`;
    fold.open = unfolded.has(key);
    fold.addEventListener("toggle", () => fold.open ? unfolded.add(key) : unfolded.delete(key));
  }
  if ( !sheet.isEditable ) return;
  root.addEventListener("click", event => {
    const button = event.target.closest("[data-rr]");
    if ( !button || (button.tagName !== "BUTTON") ) return;
    event.preventDefault();
    event.stopPropagation();
    onClick(actor, button, event);
  });
  root.addEventListener("change", event => {
    const field = event.target.closest("[data-rr]");
    if ( !field ) return;
    event.stopPropagation();
    onChange(actor, field);
  });
}

async function onClick(actor, button, event) {
  const { rr: action, item: id, act } = button.dataset;
  const item = id ? actor.items.get(id) : null;
  if ( ["pool", "use", "react", "ask"].includes(action) ) return K.click(actor, button.dataset);
  if ( ["aspera", "asperaPool", "asperaRound"].includes(action) ) return A.click(actor, button.dataset);
  if ( (action === "move") ) return item?.system.activities.get(act)?.use({ event });
  switch ( action ) {
    case "attack": return item.system.activities.get(act)?.use({ event });
    case "form": return setForm(item, S.formOf(item) === "whip" ? "blade" : "whip");
    case "reload":
      await item.update({ "system.uses.spent": 0 });
      return S.say(actor, `<strong>${S.esc(actor.name)}</strong> reloads the ${S.esc(item.name)}.`);
    case "block": return actor.update({ [`flags.${MOD}.parry.blocked`]: !S.actorFlags(actor).parry?.blocked });
    case "shieldUp": return S.setGear(actor, id, { shield: null, shieldOff: null });
    case "shieldDown":
      playHit({ target: actor, shieldBroke: true });
      return S.setGear(actor, id, { shield: 0, shieldOff: { ...S.after(actor, S.die(4)), reason: "overheat" } });
    case "repair": return S.setGear(actor, id, { hull: null });
    case "seal": return S.setGear(actor, id, { sealUsed: S.gearState(actor, id).sealUsed ? null : true });
    case "toggle": return S.toggleGear(actor, item);
    case "reboot": return reboot(actor, id);
    case "emp": {
      playEmp([actor], TIERS.basic.radius);
      const text = await empActor(actor, "basic", S.die(4));
      return S.say(actor, `<h4>${TIERS.basic.label}</h4><p>${text}</p>`);
    }
  }
}

async function onChange(actor, field) {
  const { rr: action, item: id } = field.dataset;
  if ( action === "parryMode" ) return actor.setFlag(MOD, "parryMode", field.value);
  const armor = actor.items.get(id);
  if ( !armor ) return;
  const f = S.itemFlags(armor);
  const max = Number(action === "shield" ? f.shield : f.hull) || 0;
  const old = action === "shield" ? S.defenses(actor).shieldPoints : S.defenses(actor).hull;
  const raw = field.value.trim();
  let value = /^[+-]/.test(raw) ? old + Number(raw) : Number(raw);
  if ( !Number.isFinite(value) ) return field.value = old;
  value = Math.clamp(Math.round(value), 0, max);
  if ( action === "hull" ) return S.setGear(actor, id, { hull: value });
  const change = { shield: value };
  if ( value > 0 ) change.shieldOff = null;
  else change.shieldOff = { ...S.after(actor, S.die(4)), reason: "overheat" };
  return S.setGear(actor, id, change);
}

/* ---------------------------------------------- */

/** Let the GM set DR, pulseShield and hull on any armor, so homebrew suits work too. */
function itemFields(app, element) {
  const item = app.item ?? app.document;
  if ( (item?.type !== "equipment") || !item.system.isArmor || (item.system.type.value === "shield") ) return;
  const tab = element.querySelector('.tab[data-tab="details"]');
  if ( !tab || tab.querySelector(".rr-fields") ) return;
  const f = S.itemFlags(item);
  const box = (key, label) => `<div class="form-group label-top"><label>${label}</label><div class="form-fields">
    <input type="number" min="0" step="1" name="flags.${MOD}.${key}" value="${Number(f[key]) || 0}" ${app.isEditable ? "" : "disabled"}></div></div>`;
  tab.insertAdjacentHTML("beforeend", `<fieldset class="rr-fields"><legend>Red Rising</legend>
    <div class="form-group split-group"><label>Protection</label><div class="form-fields">
    ${box("dr", "DR")}${box("shield", "PulseShield")}${box("hull", "Hull")}</div></div></fieldset>`);
}

export function addConfig() {
  const C = CONFIG.DND5E;
  for ( const [key, { label, on }] of Object.entries(PROPS) ) {
    C.itemProperties[key] = { label };
    for ( const type of on ) C.validProperties[type].add(key);
  }
  // Razors are their own proficiency. Martial weapon training doesn't cover them.
  C.weaponTypes.rrRazor = "Razor";
  C.weaponTypeMap.rrRazor = "melee";
  C.weaponProficiencies.rrRazor = "Razors";
  C.weaponProficienciesMap.rrRazor = "rrRazor";
  addColorConfig();
  C.consumableTypes.rrDevice = { label: "Explosive or Device" };
  // One credit takes the place of one gold piece.
  Object.assign(C.currencies.gp, { label: "Credits", abbreviation: "cr" });
}

/** A whip is always Finesse, even when the blade isn't. */
export function patchWhip() {
  const proto = dnd5e.dataModels.activity.AttackActivityData.prototype;
  const original = Object.getOwnPropertyDescriptor(proto, "availableAbilities");
  Object.defineProperty(proto, "availableAbilities", {
    configurable: true,
    get() {
      const set = this._id === ACT.whip ? new Set(["str", "dex"]) : new Set(original.get.call(this));
      // Commanding Blade
      if ( S.hasProp(this.item, "rrRazor") && K.has(this.actor, "archon/commanding-blade") ) set.add("cha");
      return set;
    }
  });
}
