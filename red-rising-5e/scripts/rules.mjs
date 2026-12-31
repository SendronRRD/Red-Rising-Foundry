/**
 * The handbook's combat math, with no Foundry code in it so it can be tested alone.
 * Order: Parry, pulseShield, armor DR, starShell hull, then hit points.
 */
import { DR_TYPES } from "./const.mjs";

/**
 * Work out what one hit does to one target.
 * @param {object} o
 * @param {{value:number, type:string}[]} o.parts  Damage by type, after resistances.
 * @param {object} [o.hit]     What the weapon does (see describeHit).
 * @param {object} [o.target]  { shield, dr, hull, vehicle, starShell }. Pools are 0 when absent or off.
 * @param {boolean} [o.parry]  Did the target Parry?
 * @param {object} [o.guard]   { flat, phys, halve } taken off at the end by class features.
 */
export function soak({ parts, hit = {}, target = {}, parry = false, guard = {} }) {
  let phys = 0;
  let other = 0;
  let free = 0; // Crossfire goes around shields and armor
  for ( const { value, type, bypass } of parts ) {
    if ( bypass ) free += value;
    else if ( DR_TYPES.has(type) ) phys += value;
    else other += value;
  }
  free = Math.floor(free);
  const rest = Math.floor(phys + other);
  const incoming = rest + free;
  phys = Math.min(rest, Math.floor(phys));
  other = rest - phys;

  const r = { incoming, doubled: false, parried: 0, shield: 0, dr: 0, hull: 0 };

  // Hull-Cutter, StarShell Killer, Shell Cracker
  if ( (hit.doubleVehicle && target.vehicle) || (hit.doubleStarShell && target.starShell) ) {
    phys *= 2;
    other *= 2;
    free *= 2;
    r.doubled = true;
  }

  // Parry halves the hit, rounding down
  if ( parry ) {
    const total = phys + other + free;
    const half = Math.floor(total / 2);
    free = Math.min(half, Math.floor(free / 2));
    phys = Math.min(half - free, Math.floor(phys / 2));
    other = half - free - phys;
    r.parried = total - half;
  }

  // PulseShield
  let shieldLeft = Math.max(0, target.shield ?? 0);
  if ( (shieldLeft > 0) && !hit.skipShield ) {
    const factor = hit.shieldFactor ?? 1;
    const total = phys + other;
    const stopped = Math.min(total, Math.ceil(shieldLeft / factor));
    const cost = (stopped < total) ? shieldLeft : Math.min(shieldLeft, Math.floor(stopped * factor));
    r.shield = stopped;
    r.shieldCost = cost;
    shieldLeft -= cost;
    const fromOther = Math.min(other, stopped);
    other -= fromOther;
    phys -= stopped - fromOther;
  }
  r.shieldLeft = shieldLeft;
  r.overheated = ((target.shield ?? 0) > 0) && (shieldLeft === 0);

  // Armor DR
  if ( target.dr && !hit.skipDR && !(hit.shellKiller && target.starShell) ) {
    r.dr = Math.min(phys, Math.floor(target.dr * (hit.drFactor ?? 1)));
    phys -= r.dr;
  }

  // StarShell hull
  let through = phys + other + free;
  let hullLeft = Math.max(0, target.hull ?? 0);
  if ( hullLeft > 0 ) {
    r.hull = Math.min(hullLeft, through);
    hullLeft -= r.hull;
    through -= r.hull;
  }
  r.hullLeft = hullLeft;
  r.hullBroken = ((target.hull ?? 0) > 0) && (hullLeft === 0);

  // Class features come last, and razors don't get around them
  const tough = Math.min(through, (guard.flat ?? 0) + Math.min(guard.phys ?? 0, phys + free));
  through -= tough;
  if ( tough ) r.tough = tough;
  if ( guard.halve ) {
    r.halved = Math.ceil(through / 2);
    through -= r.halved;
  }
  r.hp = through;
  return r;
}

/** Turn a weapon's properties and flags into the facts that matter for damage. */
export function describeHit({ props, flags = {}, whip = false, critical = false, razorsCrackShells = false }) {
  const has = p => props.has(p);
  const blade = has("rrRazor") && !whip;
  const hit = {
    razor: has("rrRazor"),
    form: has("rrRazor") ? (whip ? "whip" : "blade") : null,
    rail: has("rrRail"),
    critical,
    skipShield: blade || has("rrShieldPiercing") || (critical && !!flags.critSkipsShield),
    skipDR: blade || has("rrArmorPiercing") || has("rrMelt"),
    shieldFactor: flags.shieldFactor ?? (has("rrPulse") ? 2 : 1),
    doubleVehicle: blade || !!flags.antiHull || !!flags.hullCutter,
    doubleStarShell: ((blade || !!flags.hullCutter) && razorsCrackShells) || !!flags.antiHull,
    // The starShell entry says razors ignore its DR, in either form
    shellKiller: has("rrRazor") || !!flags.shellKiller,
    beatsDuro: has("rrRazor") || has("rrIon") || has("rrPulse"),
    overkill: has("rrRail") || has("rrPulse") || has("rrMelt")
  };
  return hit;
}

/* ---------------------------------------------- */
/*  Timers                                        */
/* ---------------------------------------------- */

/** One number for "where are we in the fight", so timers can be compared. */
export const tick = (round, turn) => (round * 1000) + (turn ?? 0);

/**
 * Timers always carry every key. Foundry merges saved objects, so a missing key would keep its old value.
 */
export const timer = t => ({ combat: null, at: null, time: null, fried: false, reason: null, ...t });

/** A timer that ends N rounds from now, at this same point in the round. */
export function roundsTimer(rounds, { combat, time, seconds } = {}) {
  if ( combat ) return timer({ combat: combat.id, at: tick(combat.round + rounds, combat.turn) });
  return timer({ time: time + (seconds ?? (rounds * 6)) });
}

/** A timer that ends when the creature finishes its next turn. */
export function endOfNextTurnTimer(index, { combat, time }) {
  if ( !combat || !(index >= 0) ) return timer({ time: time + 6 });
  const round = index > (combat.turn ?? 0) ? combat.round : combat.round + 1;
  return timer({ combat: combat.id, at: tick(round, index + 1) });
}

/** @returns {boolean} Has this timer run out? `combats` maps id to { round, turn }. */
export function timerDone(t, { combats, time }) {
  if ( !t ) return true;
  if ( t.time != null ) return time >= t.time;
  const c = combats.get(t.combat);
  if ( !c ) return true;
  return tick(c.round, c.turn) >= t.at;
}

/** Keep whichever timer lasts longer. A clock timer longer than a minute beats any combat timer. */
export function longer(a, b, now) {
  if ( !a ) return b;
  if ( !b ) return a;
  if ( (a.at != null) && (b.at != null) && (a.combat === b.combat) ) return a.at >= b.at ? a : b;
  if ( (a.time != null) && (b.time != null) ) return a.time >= b.time ? a : b;
  const clock = a.time != null ? a : b;
  const other = clock === a ? b : a;
  return (clock.time - now) > 60 ? clock : other;
}

/** Plain words for how long is left. */
export function timerText(t, { combats, time }) {
  if ( !t ) return "";
  if ( t.time != null ) {
    const s = Math.max(0, t.time - time);
    if ( s >= 3600 ) return `${Math.ceil(s / 3600)} h`;
    if ( s >= 60 ) return `${Math.ceil(s / 60)} min`;
    return `${s} s`;
  }
  const c = combats.get(t.combat);
  if ( !c ) return "";
  const left = t.at - tick(c.round, c.turn);
  if ( left <= 0 ) return "now";
  const rounds = Math.ceil(left / 1000);
  return `${rounds} round${rounds === 1 ? "" : "s"}`;
}
