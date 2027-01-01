# Red Rising 5e

Version 0.5.3 fixes the Parry, Roll Damage and other chat buttons, which D&D 5e was wiping off attack cards. If a razor hit can't be Parried, the card now says why.

Version 0.5.2 matches the handbook's new starting gear. Golds get a Standard Razor and a datapad, and a Gold whose class also gives a razor gets 500 credits instead.

Version 0.5.1 takes the Aegis out of a Gold's starting gear.

Version 0.5.0 adds all fourteen Colors, with their starting gear, the Technology skill, and the handbook's languages.

Version 0.4.0 adds Aspera and the new Parry.
- Aspera is a folded line at the top of the Combat tab. Open it for the table. It comes back by itself when you rest.
- Parry now uses your reaction and a razor roll against the attacker's roll. The button is on the attack card in chat, and it has to be pressed before damage is rolled.

Version 0.3.4 adds the Berserker's All In and the Helldiver's new Bore Through and Spin the Drill, and brings existing characters up to date when the world opens.

Version 0.3.3 updates the Berserker's Unbroken to the handbook's new wording.

Version 0.3.2 gives every class feature and move its own icon, and stops tokens from turning when they move.

Version 0.3.1 posts short cards for class moves, moves Parry to a button on the damage card, and fixes speed bonuses.

Version 0.3.0 adds the five classes and their fifteen paths, with Momentum, Cadence, Crossfire, Bead and Orders tracked on the Combat tab.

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
2. Target B and attack with Blade. A window should pop up on a hit. Press B's Parry button in it, then Roll Damage. B's razor roll should decide if the hit is halved, and the shield should be ignored.
3. Attack with Whip. The shield should soak it.
4. Put the PulseFist in A's hand and shoot. The shield should lose twice the damage.
5. Drop B's shield to 0. It should say how many rounds, then come back by itself.
6. Target B and throw an EMP Grenade. B's armor, Aegis and PulseFist should die, B's speed should drop to 5, and it should all come back.
7. Press Undo on a damage card.
8. Shoot "Test Red, No Armor" with a PulseFist. It should be an Overkill critical.

## Try Aspera
1. Start a fight with two characters and end the first one's turn.
2. On the first one's Combat tab, open Aspera and press Use next to Strike. Pick an attack.
3. The points should drop by 2, and the table should say Used this round until their next turn starts.
4. Take a short rest. 1 point should come back.

## Try a Color
1. Clear any Color bonuses you typed in by hand, or they count twice.
2. Open the "Red Rising: Colors" compendium and drag a Color onto the sheet. Foundry asks for anything you have to choose.
3. Check the ability scores, speed, and Features tab. The starting gear is in the Inventory tab.
4. On a Gold, target an ally and press Born to Command on the Combat tab. The ally's next attack or save should add 1d4.

## Try a class
1. Make a new character and set the ability scores.
2. Open the "Red Rising: Classes" compendium and drag a class onto the sheet. Foundry asks for skills and level choices, then adds the features. At 3rd level it asks for a path, which you drag in from the same compendium.
3. Open the Combat tab. The class box is at the top, with its points, moves and level table. The + and - buttons change points by hand.
4. Start a fight and hit something. The damage window lists every class bonus with a box you can untick.

Points build and fade by themselves only while the combat tracker is running, and a GM has to be logged in.

If something breaks, press F12, open the Console tab, and copy the red text.
