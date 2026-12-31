# Red Rising 5e (stage 1 of 6)

Version 0.2.0 adds animations and sounds for razor hits, pulseShields and EMPs. Volume, blood, flashes and the razor sound are under Configure Settings, and each player has their own.

Needs Foundry version 14 (14.367 or newer) and the D&D 5e system 6.1 or newer.

## Install
On Foundry's setup screen, open Add-on Modules, click Install Module, and paste this into Manifest URL:

    https://raw.githubusercontent.com/SendronRRD/Red-Rising-Foundry/main/module.json

Then open a D&D 5e world, go to Manage Modules, tick Red Rising 5e, and save.

## Update
On the setup screen, open Add-on Modules and click Update on Red Rising 5e. Your worlds and characters are not affected.

## Try it
Import Test Gold A and Test Gold B from the "Red Rising: Test Characters" compendium, put them on a scene, and start a fight.

1. Open Test Gold A and find the Combat tab (crossed swords).
2. Target B and attack with Blade. A window should pop up on a hit. Press Roll Damage. B should be asked to Parry, and the shield should be ignored.
3. Attack with Whip. The shield should soak it.
4. Put the PulseFist in A's hand and shoot. The shield should lose twice the damage.
5. Drop B's shield to 0. It should say how many rounds, then come back by itself.
6. Target B and throw an EMP Grenade. B's armor, Aegis and PulseFist should die, B's speed should drop to 5, and it should all come back.
7. Press Undo on a damage card.
8. Shoot "Test Red, No Armor" with a PulseFist. It should be an Overkill critical.

If something breaks, press F12, open the Console tab, and copy the red text.
