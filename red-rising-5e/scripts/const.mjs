export const MOD = "red-rising-5e";

/** Fixed activity ids, so the code always knows which attack was used. */
export const ACT = {
  blade: "rrBlade000000000",
  whip: "rrWhip0000000000",
  fire: "rrFire0000000000",
  extra: "rrExtraShot00000",
  spray: "rrSpray000000000"
};

/** Item properties this module adds. `on` lists the item types that can have them. */
export const PROPS = {
  rrPowered: { label: "Powered", on: ["weapon", "equipment", "consumable"] },
  rrEmpProof: { label: "EMP-Proof", on: ["weapon", "equipment"] },
  rrRazor: { label: "Razor", on: ["weapon"] },
  rrArmorPiercing: { label: "Armor-Piercing", on: ["weapon"] },
  rrShieldPiercing: { label: "Shield-Piercing", on: ["weapon"] },
  rrPulse: { label: "Pulse", on: ["weapon"] },
  rrRail: { label: "Rail", on: ["weapon"] },
  rrMelt: { label: "Melt", on: ["weapon"] },
  rrIon: { label: "Ion", on: ["weapon"] },
  rrSemiAuto: { label: "Semi-Auto", on: ["weapon"] },
  rrAutomatic: { label: "Automatic", on: ["weapon"] },
  rrBlast: { label: "Blast", on: ["weapon"] },
  rrStun: { label: "Stun Setting", on: ["weapon"] },
  rrMultiAmmo: { label: "Multi-Ammo", on: ["weapon"] },
  rrSealed: { label: "Sealed", on: ["equipment"] },
  rrUndersuit: { label: "Undersuit", on: ["equipment"] }
};

/** Damage types that armor DR lowers. */
export const DR_TYPES = new Set(["bludgeoning", "piercing", "slashing", "force"]);

export const DAY = 86400;
