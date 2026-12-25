# Quest results in the sim

Every quest launcher in this kit was run in the lockstep sim the way a user would start it: a fresh world, a fresh account that gets the kit from the quest's share page, one launcher per world. **72 of 72 launchers finished their quest in every run without chaos and 71 of 72 in every run with chaos.** Nothing here was measured on a live server.

- **Without chaos**: `bun tools/lockstep/sim-engine.ts --instance N`
- **With chaos**: the same with `--chaos --det --seed S`, a different seed for every run. That gives doors other players leave open or shut, one server restart, two lost connections, late input and competing players for rocks and trees. It does not include `--crowd`.
- **Runs** are finished / started: two full rounds of all launchers without chaos and two with, plus extra runs of the quests that had failed. When a fault was found and fixed, only runs after that fix count for that quest. The list of fixes is below the table.
- **Ticks** are from runs without chaos: the middle value, with the lowest and highest in brackets. One tick is 0.6 s on a normal server. The clock starts with the kit in the pack at the quest's start point, so collecting the items and walking there is not included. The "short launcher" quests count a little high, because they wait in real time.
- A few runs with chaos show that a script can cope with it, not how often it will. Only the quests with more runs say something about the odds.

| Quest | Launcher (under `server/webclient/headless/`) | Without chaos | With chaos | Ticks | Second account | Known limit |
|---|---|---|---|---|---|---|
| Alfred Grimhand's Barcrawl | `speedrun/legs/qp/troll/run-barcrawl.ts` | 2/2 | 2/2 | 1,022 | no | Miniquest, 0 quest points; the drinks lower your stats for a while |
| Big Chompy Bird Hunting | `speedrun/legs/qp/south/run-big-chompy-bird-hunting.ts` | 2/2 | 2/2 | 561 (372-751) | no | A burnt chompy means a second hunt; higher Cooking makes that rarer |
| Biohazard | `speedrun/legs/qp/ardougne/run-biohazard.ts` | 2/2 | 2/2 | 1,146 (1,138-1,154) | no |  |
| Black Knights' Fortress | `speedrun/legs/qp/f2p-b/run-black-knights-fortress.ts` | 2/2 | 2/2 | 304 (303-305) | no |  |
| Clock Tower | `speedrun/legs/qp/ardougne/run-clock-tower.ts` | 2/2 | 2/2 | 401 (399-403) | no |  |
| Cook's Assistant | `speedrun/legs/qp/f2p-a/run-cooks-assistant.ts` | 2/2 | 2/2 | 4 | no | 4 ticks: all ingredients are in the pack and it starts next to the cook |
| Creature of Fenkenstrain | `speedrun/legs/qp/morytania/run-creature-of-fenkenstrain.ts` | 2/2 | 2/2 | 1,355 (1,353-1,358) | no |  |
| Death Plateau | `speedrun/legs/qp/rebuild/run-death-plateau.ts` | 2/2 | 2/2 | 590 | no | The dice are luck (44 % per roll); a Blurberry Special in the pack makes them safe |
| Death Plateau (short launcher) | `quests-share/run-death-plateau.ts` | 12/12 | 7/7 | 1,613 (1,513-1,726) | no | Bring the Blurberry Special: without it Harold's dice are luck (44 % per roll) and some runs lose all their coins. Waits in real time, so a sim run takes 2-10 minutes |
| Demon Slayer | `speedrun/legs/qp/f2p-a/run-demon-slayer.ts` | 2/2 | 2/2 | 529 (527-532) | no |  |
| Doric's Quest | `speedrun/legs/run-doric.ts` | 2/2 | 2/2 | 47 (46-49) | no |  |
| Dragon Slayer | `speedrun/legs/qp/spine/run-dragon-slayer.ts` | 2/2 | 2/2 | 1,108 (1,077-1,139) | no | Other players killing the maze monsters first delay it |
| Druidic Ritual | `speedrun/legs/run-druidic.ts` | 2/2 | 2/2 | 249 (249-250) | no | Does not eat or fight back |
| Dwarf Cannon | `speedrun/legs/run-mcannon.ts` | 2/2 | 2/2 | 1,964 (1,880-2,048) | no | Waits when another player's dwarf child is out of the crate |
| Eadgar's Ruse | `speedrun/legs/qp/troll/run-eadgar.ts` | 2/2 | 2/2 | 1,662 (1,650-1,675) | no | A guard can knock you out in the storeroom; it tries again |
| Elemental Workshop | `speedrun/legs/qp/kandarin/run-elemental-workshop.ts` | 2/2 | 2/2 | 212 (206-218) | no |  |
| Ernest the Chicken | `speedrun/legs/qp/f2p-a/run-ernest-the-chicken.ts` | 2/2 | 2/2 | 282 (281-283) | no |  |
| Family Crest | `speedrun/legs/qp/spine/run-family-crest.ts` | 2/2 | 2/2 | 982 (970-994) | no |  |
| Fight Arena | `speedrun/legs/qp/ardougne/run-fight-arena.ts` | 2/2 | 2/2 | 642 (568-716) | no |  |
| Fishing Contest | `speedrun/legs/qp/kandarin/run-fishing-contest.ts` | 2/2 | 2/2 | 324 (323-325) | no |  |
| Gertrude's Cat | `speedrun/legs/qp/f2p-a/run-gertrudes-cat.ts` | 2/2 | 2/2 | 226 (219-234) | no | Leaves you with a kitten |
| Goblin Diplomacy | `speedrun/legs/qp/f2p-b/run-goblin-diplomacy.ts` | 2/2 | 2/2 | 90 | no |  |
| Haunted Mine | `speedrun/legs/qp/morytania/run-haunted-mine.ts` | 2/2 | 2/2 | 1,232 (1,194-1,271) | no |  |
| Hazeel Cult | `speedrun/legs/qp/ardougne/run-hazeel-cult.ts` | 2/2 | 2/2 | 241 (233-250) | no |  |
| Hero's Quest | `speedrun/legs/qp/spine/run-heros-quest.ts` | 2/2 | 2/2 | 1,596 (1,564-1,629) | **two accounts** | One Phoenix and one Black Arm member, both run by the same launcher process |
| Holy Grail | `speedrun/legs/qp/kandarin/run-holy-grail.ts` | 2/2 | 2/2 | 988 (952-1,025) | no |  |
| Horror from the Deep | `speedrun/legs/qp/troll/run-horror.ts` | 2/2 | 2/2 | 579 (571-587) | no |  |
| Imp Catcher | `speedrun/legs/run-imp.ts` | 2/2 | 2/2 | 107 | no | No fighting or eating |
| In Search of the Myreque | `speedrun/legs/qp/morytania/run-in-search-of-the-myreque.ts` | 2/2 | 2/2 | 593 (576-610) | no | The swamp walk costs druid pouch charges; it refills below 10 |
| Jungle Potion and Shilo Village | `speedrun/legs/run-shilo.ts` | 2/2 | 2/2 | 3,138 (3,037-3,239) | no | Agility rolls can fail and cost hp; if you die it stops, start it again |
| Legends' Quest | `speedrun/legs/legends/run-legends.ts` | 2/2 | 2/2 | 3,974 (3,962-3,986) | no | In `--live` the kits of later parts are pack checks: it stops with a list, you fetch the items and go on with `--from <part>` |
| Lost City | `quests-share/run-lost-city.ts` | 6/6 | 9/10 | 1,496 (1,394-1,713) | no | The way home crosses deep Wilderness (it carries only the staff). Refuses to start the tree spirit fight with too little food left (one run stopped there) or too low a combat level |
| Mage Arena | `speedrun/legs/run-magearena.ts` | 2/2 | 2/2 | 592 (550-634) | no | Deep Wilderness: it ignores other players, and that is where you can die |
| Merlin's Crystal | `speedrun/legs/qp/kandarin/run-merlins-crystal.ts` | 12/12 | 12/12 | 578 (559-624) | no |  |
| Monk's Friend | `speedrun/legs/qp/kandarin/run-monks-friend.ts` | 2/2 | 2/2 | 214 (212-217) | no |  |
| Monkey Madness | `speedrun/legs/run-monkey-madness.ts` | 12/12 | 12/12 | 4,860 (4,241-5,271) | no | **Not certain:** the longest and most dangerous one. It can be boxed in by the temple guards or run out of food. Bring as much food as fits and the listed prayer potions |
| Murder Mystery | `speedrun/legs/qp/kandarin/run-murder-mystery.ts` | 2/2 | 2/2 | 267 (255-279) | no |  |
| Nature Spirit | `speedrun/legs/qp/morytania/run-nature-spirit.ts` | 2/2 | 2/2 | 779 (753-806) | no | The jump to the camp can fail and cost hp |
| Observatory Quest | `speedrun/legs/qp/ardougne/run-observatory.ts` | 2/2 | 2/2 | 376 (372-380) | no |  |
| Pirate's Treasure | `speedrun/legs/qp/f2p-b/run-pirates-treasure.ts` | 2/2 | 2/2 | 276 (269-283) | no |  |
| Plague City | `speedrun/legs/qp/ardougne/run-plague-city.ts` | 2/2 | 2/2 | 320 (313-327) | no |  |
| Priest in Peril | `speedrun/legs/qp/morytania/run-priest-in-peril.ts` | 2/2 | 2/2 | 787 (787-788) | no |  |
| Prince Ali Rescue | `speedrun/legs/qp/f2p-b/run-prince-ali-rescue.ts` | 2/2 | 2/2 | 197 (185-209) | no |  |
| Regicide | `speedrun/legs/qp/west/run-regicide.ts` | 2/2 | 2/2 | 3,697 (3,669-3,725) | no | It logs out and in once (the King's messenger only comes at login) |
| Romeo & Juliet | `speedrun/legs/qp/f2p-a/run-romeo-juliet.ts` | 2/2 | 2/2 | 154 (153-156) | no |  |
| Rune Mysteries | `speedrun/legs/qp/rebuild/run-rune-mysteries.ts` | 2/2 | 2/2 | 216 (214-219) | no | Needs an amulet of glory with 2 or more charges |
| Rune Mysteries (short launcher) | `quests-share/run-rune-mysteries.ts` | 2/2 | 2/2 | 907 (892-923) | no | Holds every sim tick for 150 ms, so a sim run takes 2-3 minutes |
| Scorpion Catcher | `speedrun/legs/qp/kandarin/run-scorpion-catcher.ts` | 2/2 | 2/2 | 911 (906-917) | no |  |
| Sea Slug | `speedrun/legs/run-seaslug.ts` | 2/2 | 2/2 | 346 (345-347) | no |  |
| Shades of Mort'ton | `speedrun/legs/qp/morytania/run-shades-of-mortton.ts` | 2/2 | 2/2 | 1,186 (1,139-1,234) | no | The temple repair total is shared by everyone on the world, so the length varies |
| Sheep Herder | `speedrun/legs/qp/ardougne/run-sheep-herder.ts` | 2/2 | 2/2 | 1,106 (1,088-1,125) | no |  |
| Sheep Shearer | `speedrun/legs/qp/f2p-a/run-sheep-shearer.ts` | 2/2 | 2/2 | 43 | no |  |
| Shield of Arrav | `speedrun/legs/qp/f2p-b/run-shield-of-arrav.ts` | 2/2 | 2/2 | 451 (433-470) | **two accounts** | One account per gang; live also possible with one process per side (`--live-one`) |
| Tai Bwo Wannai Trio | `speedrun/legs/qp/south/run-tai-bwo-wannai-trio.ts` | 2/2 | 2/2 | 1,492 (1,479-1,506) | no | Uses 27 of 28 pack slots: start with nothing else in the pack |
| Temple of Ikov | `speedrun/legs/qp/south/run-temple-of-ikov.ts` | 2/2 | 2/2 | 833 (811-856) | no |  |
| The Dig Site | `speedrun/legs/qp/south/run-the-digsite.ts` | 2/2 | 2/2 | 1,788 (1,374-2,202) | no | Random finds (panning, pickpocketing) move the time a lot |
| The Fremennik Trials | `speedrun/legs/qp/troll/run-fremennik.ts` | 2/2 | 2/2 | 2,074 (2,029-2,119) | no | Luck in two hunts (the Draugen, Koschei) moves the time by several hundred ticks |
| The Grand Tree | `speedrun/legs/run-grandtree.ts` | 3/3 | 8/8 | 2,041 (1,874-2,099) | no | The random root takes 1 to 15 tries |
| The Knight's Sword | `speedrun/legs/qp/f2p-b/run-knights-sword.ts` | 2/2 | 2/2 | 514 (513-516) | no |  |
| The Restless Ghost | `speedrun/legs/qp/f2p-a/run-restless-ghost.ts` | 2/2 | 2/2 | 322 (322-323) | no | Another player can take the skull first; it waits for the next one |
| The Tourist Trap | `speedrun/legs/qp/south/run-the-tourist-trap.ts` | 2/2 | 2/2 | 1,215 (1,215-1,216) | no | No way out of the mine jail: it avoids getting caught, but does not handle it |
| Throne of Miscellania | `speedrun/legs/qp/troll/run-throne.ts` | 2/2 | 2/2 | 1,571 (1,561-1,582) | no | Male character only |
| Tree Gnome Village | `speedrun/legs/run-treegnome.ts` | 2/2 | 2/2 | 941 (923-960) | no |  |
| Tribal Totem | `speedrun/legs/qp/ardougne/run-tribal-totem.ts` | 2/2 | 2/2 | 229 (228-231) | no |  |
| Troll Romance | `speedrun/legs/qp/troll/run-romance.ts` | 2/2 | 2/2 | 1,425 (1,422-1,429) | no | The cold at the ice cave can drop Magic below 61; it then waits up to a few hundred ticks before the teleport |
| Troll Stronghold | `quests-share/run-troll-stronghold.ts` | 2/2 | 2/2 | 1,387 (1,362-1,412) | no | The fights are real: too low a level or too little food stops it with the reason |
| Underground Pass | `speedrun/legs/qp/west/run-underground-pass.ts` | 2/2 | 2/2 | 2,128 (2,118-2,139) | no | The grid is random per player and is probed by falling a few times |
| Vampire Slayer | `speedrun/legs/qp/f2p-a/run-vampire-slayer.ts` | 2/2 | 2/2 | 224 (218-230) | no |  |
| Watch Tower | `speedrun/legs/qp/west/run-watch-tower.ts` | 2/2 | 2/2 | 1,953 (1,935-1,972) | no | Ogres on the plateau can pin you in a fight first |
| Waterfall Quest | `speedrun/legs/run-waterfall.ts` | 2/2 | 2/2 | 980 (978-983) | no | Can only go on from the start or from `part2` (after the tomb) |
| Witch's House | `speedrun/legs/run-witchhouse.ts` | 2/2 | 2/2 | 680 (668-693) | no | Cannot go on from the middle of the quest |
| Witch's Potion | `speedrun/legs/qp/f2p-b/run-witchs-potion.ts` | 2/2 | 2/2 | 74 (70-78) | no |  |

## What was fixed after the first full round

| Where | What went wrong | Now |
|---|---|---|
| all launchers | a lost connection or a server restart left the script waiting forever | the bot logs back in and goes on |
| Monkey Madness | the warehouse spiders kept closing the crate question; a wrong landing square after the monkey minder; a cutscene cut by a reconnect; talks with Daero and Waydar cut short; caught again on the way to the temple, which made it wait there forever; a knockout in the warehouse, or a monster behind its wall, ended the run | asks again until it is answered, and goes on from where the quest stands |
| Horror from the Deep | the mother sometimes vanishes in the middle of the fight and the script waited for her | talks to Jossik again, which brings her back |
| The Fremennik Trials | a reconnect shuts the letter lock | opens the riddle door again |
| The Dig Site | a student talk cut by a reconnect counted as done, so the exam failed | only a finished talk counts |
| Troll Romance | the cold lowered Magic below the teleport's level | waits until Magic is back |
| Jungle Potion + Shilo Village | too little time to light the candle | waits longer |
| Death Plateau (short launcher) | from the second dice round on the result was missed: 300 ticks lost per round, and the script could give up; the dice themselves (44 % per roll) ended about 1 run in 8 | every round is read, and Harold gets a Blurberry Special first: then he loses every roll |
| Grand Tree | a reconnect in the talk with the guard: the rock was never hidden, and the script searched the roots in vain | after one empty round it talks to King Narnode again |
| Merlin's Crystal | a reconnect cut the talk with Thrantax; every try of the crate ride back came in step with a knight's hit | drops the bones again; shifts its tries |
| In Search of the Myreque | a reconnect during the talk with the boatman ended the run | talks to him again |

## Not tested

- A live server, `--crowd`, and the optional helper and gather variants named on the share pages.
- Starting a quest half-way, except where a reconnect or a retry made that happen.
