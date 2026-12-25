# Quest scripts: 70 quests, 72 launchers

Every quest has a launcher `run-<quest>.ts` and, next to it, a notes file `run-<quest>.share.md`: requirements, items, measured
times, known limits. Read the notes before a run on a real server. All commands run from `server/webclient`:

```sh
bun ../../tools/lockstep/run-sim.ts <launcher>      # local simulator (start tools/lockstep/sim-engine.ts first)
bun <launcher> --supply                             # print the items to carry
bun <launcher> --live <account>                     # a real server, no cheats; reads bots/<account>/bot.env in the checkout root
```

How often each launcher passed, with ticks and known limits: [QUEST-RESULTS.md](QUEST-RESULTS.md).

In the simulator the launcher sets up everything in the "needs" column by itself. On a real server that is your job. Without
`LC_HOST=<host:port>`, `--live` goes to the public demo server.

"Needs" lists quests and levels; levels in (brackets) are recommended, or what our runs used. Items: `--supply`.
Exit code 0 means the quest is complete.

| quest | needs | launcher |
|---|---|---|
| Alfred Grimhand's Barcrawl (miniquest) | Tree Gnome Village, The Grand Tree, Plague City; Magic 58 | `headless/speedrun/legs/qp/troll/run-barcrawl.ts` |
| Big Chompy Bird Hunting | Ranged 30, Cooking 30, Fletching 5, Crafting 5 (Prayer 43) | `headless/speedrun/legs/qp/south/run-big-chompy-bird-hunting.ts` |
| Biohazard | Plague City with its scroll read; Magic 51 | `headless/speedrun/legs/qp/ardougne/run-biohazard.ts` |
| Black Knights' Fortress | 12 quest points; Magic 37 (Defence 40, Hitpoints 40) | `headless/speedrun/legs/qp/f2p-b/run-black-knights-fortress.ts` |
| Clock Tower | no quests or levels | `headless/speedrun/legs/qp/ardougne/run-clock-tower.ts` |
| Cook's Assistant | no quests or levels | `headless/speedrun/legs/qp/f2p-a/run-cooks-assistant.ts` |
| Creature of Fenkenstrain | Priest in Peril, The Restless Ghost; Crafting 20, Thieving 25 (combat 60s) | `headless/speedrun/legs/qp/morytania/run-creature-of-fenkenstrain.ts` |
| Death Plateau (from anywhere, gathers its food) | iron bar, about 3,500 coins, Fishing 20, Cooking 15 | `headless/quests-share/run-death-plateau.ts` |
| Death Plateau (short: starts in Burthorpe with all items) | no quests or levels | `headless/speedrun/legs/qp/rebuild/run-death-plateau.ts` |
| Demon Slayer | combat level 41, Attack 20, Magic 31 | `headless/speedrun/legs/qp/f2p-a/run-demon-slayer.ts` |
| The Dig Site | Thieving 25, Agility 10, Herblore 10 (Magic 25) | `headless/speedrun/legs/qp/south/run-the-digsite.ts` |
| Doric's Quest | no quests or levels (Magic 37 when you start far away) | `headless/speedrun/legs/run-doric.ts` |
| Dragon Slayer | 32 quest points; Magic 37, Prayer 43, Attack 40 (melee 80) | `headless/speedrun/legs/qp/spine/run-dragon-slayer.ts` |
| Druidic Ritual | Magic 37 (Prayer 43) | `headless/speedrun/legs/run-druidic.ts` |
| Dwarf Cannon | no quests or levels; food | `headless/speedrun/legs/run-mcannon.ts` |
| Eadgar's Ruse | Druidic Ritual, Death Plateau, Troll Stronghold, Plague City; Herblore 31, Thieving 30, Agility 15, Magic 51, Prayer 43 | `headless/speedrun/legs/qp/troll/run-eadgar.ts` |
| Elemental Workshop | Crafting 20, Mining 20, Smithing 20 (Attack 40) | `headless/speedrun/legs/qp/kandarin/run-elemental-workshop.ts` |
| Ernest the Chicken | no quests or levels | `headless/speedrun/legs/qp/f2p-a/run-ernest-the-chicken.ts` |
| Family Crest | Magic 59, Mining 40, Smithing 40, Crafting 40 (Prayer 43); enters the Wilderness | `headless/speedrun/legs/qp/spine/run-family-crest.ts` |
| Fight Arena | no quests or levels are checked; combat gear | `headless/speedrun/legs/qp/ardougne/run-fight-arena.ts` |
| Fishing Contest | Fishing 10, Magic 45 | `headless/speedrun/legs/qp/kandarin/run-fishing-contest.ts` |
| The Fremennik Trials | Woodcutting 40, Crafting 40, Fletching 25, Magic 45 (combat 80) | `headless/speedrun/legs/qp/troll/run-fremennik.ts` |
| Gertrude's Cat | (Magic 25) | `headless/speedrun/legs/qp/f2p-a/run-gertrudes-cat.ts` |
| Goblin Diplomacy | (Magic 37) | `headless/speedrun/legs/qp/f2p-b/run-goblin-diplomacy.ts` |
| The Grand Tree | Tree Gnome Village; Agility 25, Magic 25 (melee 70, Hitpoints 60, Prayer 43) | `headless/speedrun/legs/run-grandtree.ts` |
| Haunted Mine | Priest in Peril; Prayer 43 (combat 85) | `headless/speedrun/legs/qp/morytania/run-haunted-mine.ts` |
| Hazeel Cult | no quests or levels | `headless/speedrun/legs/qp/ardougne/run-hazeel-cult.ts` |
| Hero's Quest | **two accounts**, each: 55 quest points, Shield of Arrav (one per gang), Lost City, Dragon Slayer, Merlin's Crystal, Plague City; Magic 59, Fishing 53, Mining 50; more in its notes | `headless/speedrun/legs/qp/spine/run-heros-quest.ts` |
| Holy Grail | Merlin's Crystal and Excalibur; Attack 20, Prayer 43, Magic 45 | `headless/speedrun/legs/qp/kandarin/run-holy-grail.ts` |
| Horror from the Deep | Alfred Grimhand's Barcrawl; Agility 35, Prayer 40, Magic 75 (Attack and Strength 80) | `headless/speedrun/legs/qp/troll/run-horror.ts` |
| Imp Catcher | no quests or levels; the four beads | `headless/speedrun/legs/run-imp.ts` |
| In Search of the Myreque | Nature Spirit; Agility 25 (combat 70) | `headless/speedrun/legs/qp/morytania/run-in-search-of-the-myreque.ts` |
| Jungle Potion and Shilo Village | Druidic Ritual; Herblore 3, Agility 32, Crafting 20, Smithing 4 | `headless/speedrun/legs/run-shilo.ts` |
| The Knight's Sword | Mining 10 (Magic 37) | `headless/speedrun/legs/qp/f2p-b/run-knights-sword.ts` |
| Legends' Quest | 107 quest points, Family Crest, Hero's Quest, Shilo Village, Underground Pass, Waterfall Quest; many levels at 45-52, see its notes | `headless/speedrun/legs/legends/run-legends.ts` |
| Lost City | Woodcutting 36, Crafting 31, an axe, good melee for an unarmed fight | `headless/quests-share/run-lost-city.ts` |
| Mage Arena (miniquest) | Magic 60, a staff of fire (Prayer 43, Hitpoints 80); in the Wilderness | `headless/speedrun/legs/run-magearena.ts` |
| Merlin's Crystal | Magic 45 (Attack 40) | `headless/speedrun/legs/qp/kandarin/run-merlins-crystal.ts` |
| Monk's Friend | no quests or levels | `headless/speedrun/legs/qp/kandarin/run-monks-friend.ts` |
| Monkey Madness | The Grand Tree, Tree Gnome Village; Magic 75, Agility 68, Prayer 43 (Defence 70, Hitpoints 70) | `headless/speedrun/legs/run-monkey-madness.ts` |
| Murder Mystery | no quests or levels | `headless/speedrun/legs/qp/kandarin/run-murder-mystery.ts` |
| Nature Spirit | Priest in Peril, The Restless Ghost (combat 40) | `headless/speedrun/legs/qp/morytania/run-nature-spirit.ts` |
| Observatory Quest | no quests or levels | `headless/speedrun/legs/qp/ardougne/run-observatory.ts` |
| Pirate's Treasure | Attack, Strength and Hitpoints 15 (Magic 37) | `headless/speedrun/legs/qp/f2p-b/run-pirates-treasure.ts` |
| Plague City | no quests or levels | `headless/speedrun/legs/qp/ardougne/run-plague-city.ts` |
| Priest in Peril | Magic 25 (combat 40) | `headless/speedrun/legs/qp/morytania/run-priest-in-peril.ts` |
| Prince Ali Rescue | (Attack 40, Strength 40, Defence 50, Hitpoints 50) | `headless/speedrun/legs/qp/f2p-b/run-prince-ali-rescue.ts` |
| Regicide | Underground Pass and **one new login after it**, Plague City; Agility 56, Crafting 10, Magic 75 | `headless/speedrun/legs/qp/west/run-regicide.ts` |
| The Restless Ghost | (Magic 31) | `headless/speedrun/legs/qp/f2p-a/run-restless-ghost.ts` |
| Romeo & Juliet | (Magic 25) | `headless/speedrun/legs/qp/f2p-a/run-romeo-juliet.ts` |
| Rune Mysteries | no quests, levels or items | `headless/quests-share/run-rune-mysteries.ts` |
| Rune Mysteries (short: teleports) | Magic 25. **A good first one** | `headless/speedrun/legs/qp/rebuild/run-rune-mysteries.ts` |
| Scorpion Catcher | Alfred Grimhand's Barcrawl; Prayer 31, Magic 45 | `headless/speedrun/legs/qp/kandarin/run-scorpion-catcher.ts` |
| Sea Slug | Firemaking 30, Magic 45 | `headless/speedrun/legs/run-seaslug.ts` |
| Shades of Mort'ton | Priest in Peril; Herblore 15, Crafting 20, Firemaking 5 (Prayer 43, combat 70) | `headless/speedrun/legs/qp/morytania/run-shades-of-mortton.ts` |
| Sheep Herder | no quests or levels | `headless/speedrun/legs/qp/ardougne/run-sheep-herder.ts` |
| Sheep Shearer | no quests or levels | `headless/speedrun/legs/qp/f2p-a/run-sheep-shearer.ts` |
| Shield of Arrav | **two accounts**; the Phoenix one (combat 30s) and 20 coins | `headless/speedrun/legs/qp/f2p-b/run-shield-of-arrav.ts` |
| Tai Bwo Wannai Trio | Jungle Potion; Agility 15, Magic 43, Cooking 30, Fishing 5 | `headless/speedrun/legs/qp/south/run-tai-bwo-wannai-trio.ts` |
| Temple of Ikov | Thieving 42, Ranged 40 (Prayer 37) | `headless/speedrun/legs/qp/south/run-temple-of-ikov.ts` |
| Throne of Miscellania | The Fremennik Trials, Hero's Quest; Herblore 35; a male character | `headless/speedrun/legs/qp/troll/run-throne.ts` |
| The Tourist Trap | Smithing 20, Fletching 10 (combat level 87, Thieving 51) | `headless/speedrun/legs/qp/south/run-the-tourist-trap.ts` |
| Tree Gnome Village | Magic 45 (melee 60, Hitpoints 60, Prayer 43) | `headless/speedrun/legs/run-treegnome.ts` |
| Tribal Totem | Thieving 21 | `headless/speedrun/legs/qp/ardougne/run-tribal-totem.ts` |
| Troll Romance | Death Plateau, Troll Stronghold, Eadgar's Ruse; Agility 28, Magic 61, Prayer 43 (combat 80) | `headless/speedrun/legs/qp/troll/run-romance.ts` |
| Troll Stronghold | Death Plateau; Agility 15, Thieving 30, Prayer 43, strong melee | `headless/quests-share/run-troll-stronghold.ts` |
| Underground Pass | Biohazard, Plague City; Ranged 25, Thieving 50, Magic 75 (Agility 75, combat 70s) | `headless/speedrun/legs/qp/west/run-underground-pass.ts` |
| Vampire Slayer | (Magic 25, Attack 40, Strength 40, Defence 20, Hitpoints 30) | `headless/speedrun/legs/qp/f2p-a/run-vampire-slayer.ts` |
| Watch Tower | Agility 25, Thieving 15, Herblore 14, Magic 14, Mining 40 (combat 70s) | `headless/speedrun/legs/qp/west/run-watch-tower.ts` |
| Waterfall Quest | Magic 45 (Prayer 43); no weapon or armour with you | `headless/speedrun/legs/run-waterfall.ts` |
| Witch's House | Magic 37 (combat 40-60) | `headless/speedrun/legs/run-witchhouse.ts` |
| Witch's Potion | no quests or levels | `headless/speedrun/legs/qp/f2p-b/run-witchs-potion.ts` |

Some quests come twice: the versions in `quests-share/` start from anywhere and fetch what they can; the short ones expect
you at the start, with the items, and are faster.

## Special cases

- **Two accounts.** Shield of Arrav and Hero's Quest are played by two accounts at once, because the game asks for a member of
  each gang. `--sim` makes both. Live: `--live <phoenix account> <black arm account>`.
- **Monkey Madness.** Guards can knock you out and throw you in jail. The script gets out of the usual ones; if it stops, start
  it again with `MM_START=<stage>`. The stages, in order, are the `ORDER` list in `run-monkey-madness.ts`; the last log lines
  name the stage that failed. In the simulator only the stages with a checkpoint work, and the launcher lists them.
- **Regicide.** The game sends the King's messenger only after a login that follows Underground Pass, 400 to 1200 ticks later. So
  the launcher logs out and in once and then waits. That is how the quest works, not an error.
- **Legends' Quest.** The items come in five hand-offs, some deep in the jungle. In the simulator they are given; live, the script
  stops and names what is missing, and `--from <segment>` continues.
- **Mage Arena, Family Crest and Merlin's Crystal** enter the Wilderness. Bring only what you can lose.
