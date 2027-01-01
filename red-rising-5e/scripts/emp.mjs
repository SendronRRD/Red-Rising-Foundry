/** EMP grenades, and shutting gear down by hand. */
import { MOD, DAY } from "./const.mjs";
import * as R from "./rules.mjs";
import * as S from "./state.mjs";
import { playEmp } from "./fx.mjs";

export const TIERS = {
  basic: { label: "EMP Grenade", radius: 10 },
  heavy: { label: "Heavy EMP", radius: 30, rounds: 3 },
  burnout: { label: "Burnout EMP", radius: 10, dc: 16 }
};

/** Shut down everything Powered that this creature carries. GM only. */
export async function empActor(actor, tier, rounds, until = null) {
  const powered = actor.items.filter(S.isPowered);
  if ( !powered.length ) return `<strong>${S.esc(actor.name)}</strong> has nothing Powered.`;
  const now = game.time.worldTime;
  let timer = until ?? S.after(actor, rounds, 60);
  let text = until ? "until the end of their next turn" : S.combatOf(actor) ? `for ${rounds} round${rounds === 1 ? "" : "s"}` : "for 1 minute";
  let saved = "";

  if ( tier === "burnout" ) {
    const rolls = await actor.rollSavingThrow(
      { ability: "dex", target: TIERS.burnout.dc }, { configure: false }
    );
    if ( (rolls?.[0]?.total ?? 0) < TIERS.burnout.dc ) {
      timer = R.timer({ time: now + DAY, fried: true });
      text = "for 24 hours. It's fried";
    } else saved = " after making the save";
  }

  const updates = {};
  for ( const item of powered ) {
    const old = S.gearState(actor, item.id).emp;
    let next = timer;
    if ( (tier === "basic") && S.itemFlags(item).hull ) next = S.endOfNextTurn(actor);
    Object.assign(updates, S.gearUpdate(item.id, { emp: { ...R.longer(old, next, now) } }));
    if ( S.itemFlags(item).shield ) Object.assign(updates, S.gearUpdate(item.id, { shield: null, shieldOff: null }));
  }
  const falling = S.flyingOnBoots(actor) || (S.defenses(actor).starShell && ((actor.token?.elevation ?? 0) > 0));
  await actor.update(updates);
  const shell = (tier === "basic") && S.defenses(actor).starShell ? " Their starShell comes back at the end of their next turn." : "";
  return `<strong>${S.esc(actor.name)}</strong> loses power ${text}${saved}.${shell}${falling ? " <strong>They fall.</strong>" : ""}`;
}

export async function detonate(tier, actors) {
  const list = Array.from(new Map(actors.filter(a => a && S.usable(a)).map(a => [a.uuid, a])).values());
  if ( !list.length ) return ui.notifications.warn("Select or target the tokens caught in the blast first.");
  const rounds = TIERS[tier].rounds ?? S.die(4);
  playEmp(list, TIERS[tier].radius);
  const lines = [];
  for ( const actor of list ) lines.push(`<p>${await empActor(actor, tier, rounds)}</p>`);
  return ChatMessage.create({ content: `<div class="rr-card"><h4>${TIERS[tier].label}</h4>${lines.join("")}</div>` });
}

/** Bring one item back early (Guild Training, an EMP-shielded reboot, or the GM fixing something). */
export const reboot = (actor, id) => S.setGear(actor, id, { emp: null, off: null, shield: null, shieldOff: null });

/* ---------------------------------------------- */

function onPostUse(activity) {
  const tier = S.itemFlags(activity.item).emp;
  if ( !TIERS[tier] ) return;
  const targets = Array.from(game.user.targets, t => t.document.uuid);
  ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: activity.actor }),
    content: `<div class="rr-card"><h4>${TIERS[tier].label} goes off</h4>
      <p>${targets.length ? "It hits everyone who was targeted." : `Everything Powered within ${TIERS[tier].radius} feet shuts down.`}</p>
      <button type="button" data-rr-emp="${tier}" hidden>Hit selected tokens</button></div>`,
    flags: { [MOD]: { emp: { tier, targets } } }
  });
}

async function onMessage(message) {
  const emp = message.flags?.[MOD]?.emp;
  if ( !emp?.targets?.length || !S.isActive() ) return;
  await detonate(emp.tier, emp.targets.map(uuid => fromUuidSync(uuid, { strict: false })?.actor));
}

function onRenderMessage(message, html) {
  const button = html.querySelector("[data-rr-emp]");
  if ( !button || !game.user.isGM ) return;
  button.hidden = false;
  button.addEventListener("click", () => detonate(button.dataset.rrEmp, canvas.tokens.controlled.map(t => t.actor)));
}

/** A Nemesis gadget: one target, one save, and only until the end of its next turn. GM only. */
export async function rigEmp({ target, dc }) {
  const actor = await fromUuid(target);
  if ( !actor ) return false;
  const rolls = await actor.rollSavingThrow({ ability: "dex", target: dc }, { configure: false });
  const total = rolls?.[0]?.total ?? 0;
  const text = total >= dc ? `<strong>${S.esc(actor.name)}</strong> makes the save (${total} against DC ${dc}).`
    : await empActor(actor, "rig", 1, S.endOfNextTurn(actor));
  if ( total < dc ) playEmp([actor], 5);
  await S.say(actor, `<h4>EMP gadget</h4><p>${text}</p>`);
  return true;
}

export function registerEmp() {
  Hooks.on("dnd5e.postUseActivity", onPostUse);
  Hooks.on("createChatMessage", onMessage);
  Hooks.on("dnd5e.renderChatMessage", onRenderMessage);
}
