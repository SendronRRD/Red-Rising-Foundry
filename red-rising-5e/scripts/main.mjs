import { MOD } from "./const.mjs";
import * as R from "./rules.mjs";
import * as S from "./state.mjs";
import { registerCombat, hitDialog, startParry } from "./combat.mjs";
import * as A from "./aspera.mjs";
import { registerEmp, detonate, empActor, rigEmp } from "./emp.mjs";
import * as K from "./classes.mjs";
import * as C from "./colors.mjs";
import { registerFx } from "./fx.mjs";
import { addTab, addConfig, patchWhip } from "./sheet.mjs";

function settings() {
  const add = (key, name, hint, def, extra = {}) => game.settings.register(MOD, key, {
    name, hint, scope: "world", config: true, type: Boolean, default: def, ...extra
  });
  add("damagePopup", "Pop up the damage roll after a hit",
    "When a weapon attack hits, a window opens with a Roll Damage button. The button is also on the attack roll in chat.", true);
  add("skipItemCard", "Keep item descriptions out of chat when attacking",
    "Attacks go straight to the roll. You can still open the item to read it.", true);
  add("autoApply", "Apply attack damage automatically",
    "When damage is rolled for an attack, everyone it hit takes the damage right away. The GM gets an Undo button. Turn this off to click Apply yourself.", true);
  add("damageCards", "Show the damage breakdown",
    "Post a card showing what Parry, the pulseShield, armor and hull stopped. Cards about NPCs go to the GM only.", true);
  add("razorsCrackShells", "Razors deal double damage to starShells",
    "The handbook gives razors double damage to vehicles and hulls. Turn this on if a starShell counts as one.", false);
  add("noSpin", "Keep tokens from turning when they move",
    "Tokens slide without spinning to face the way they're going. You can still turn one by hand.", true);
  add("hideSpells", "Hide the Spells tab", "The tab still shows on anyone who has a spell.", true, { requiresReload: true });
  add("parryTimeout", "Seconds to answer when hit", "How long a player has to answer a Parry or class reaction window. If they don't, they take the hit.", 30, {
    type: Number, range: { min: 10, max: 120, step: 5 }
  });
}

Hooks.once("init", () => {
  settings();
  addConfig();
  patchWhip();
  addTab();
  registerCombat();
  A.registerAspera();
  C.registerColors();
  registerEmp();
  registerFx();
  CONFIG.queries[`${MOD}.parry`] = data => hitDialog(data);
  CONFIG.queries[`${MOD}.rigEmp`] = data => S.isActive() ? rigEmp(data) : false;
  CONFIG.queries[`${MOD}.startParry`] = data => S.isActive() ? startParry(data) : false;
  CONFIG.queries[`${MOD}.help`] = data => S.isActive() ? A.help(data) : false;
  CONFIG.queries[`${MOD}.boost`] = data => S.isActive() ? C.boost(data) : false;
  CONFIG.queries[`${MOD}.restoreGear`] = data => S.isActive() ? C.restoreGear(data) : false;
  CONFIG.queries[`${MOD}.holdLine`] = data => S.isActive() ? K.holdLine(data) : false;
  game.modules.get(MOD).api = { detonate, empActor, rules: R, state: S, classes: K, aspera: A, colors: C };
});

/** Keep effects in step with whatever gear is worn and working. */
const mine = userId => userId === game.userId;
const parentActor = item => (item.parent?.documentName === "Actor") ? item.parent : null;
const syncItem = (item, userId) => { if ( mine(userId) && parentActor(item) ) S.syncEffects(item.parent); };

Hooks.on("createItem", (item, options, userId) => syncItem(item, userId));
Hooks.on("deleteItem", (item, options, userId) => syncItem(item, userId));
Hooks.on("updateItem", (item, changes, options, userId) => {
  if ( changes.system || changes.flags?.[MOD] ) syncItem(item, userId);
});
Hooks.on("createActor", (actor, options, userId) => { if ( mine(userId) ) S.syncEffects(actor); });
Hooks.on("updateActor", (actor, changes, options, userId) => {
  if ( mine(userId) && (changes.flags?.[MOD]?.gear || changes.flags?.[MOD]?.cls) ) S.syncEffects(actor);
});

/** Timers. Only one GM's game runs these, so nothing happens twice. */
Hooks.on("updateCombat", (combat, changes) => { if ( !("round" in changes) && !("turn" in changes) ) return;
  K.onTurn(combat);
  S.tickAll();
});
Hooks.on("deleteCombat", combat => { K.onEnd(combat); S.tickAll(); });
Hooks.on("preMoveToken", (token, movement) => { if ( S.setting("noSpin") ) movement.autoRotate = false; });
Hooks.on("moveToken", (token, movement) => K.onMove(token, movement));
Hooks.on("createActiveEffect", (effect, options, userId) => {
  const actor = effect.parent;
  if ( !mine(userId) || (actor?.documentName !== "Actor") ) return;
  if ( effect.statuses?.has("prone") || effect.statuses?.has("grappled") ) K.breakRhythm(actor);
});
Hooks.on("updateWorldTime", () => S.tickAll());

Hooks.once("ready", async () => {
  if ( !S.isActive() ) return;
  K.onReady();
  for ( const actor of game.actors ) {
    await K.refreshIcons(actor).catch(err => console.error(`${MOD} | Could not update icons on ${actor.name}`, err));
    await K.syncWithBook(actor).catch(err => console.error(`${MOD} | Could not match the handbook on ${actor.name}`, err));
    await S.syncEffects(actor);
  }
  await S.tickAll();
});
