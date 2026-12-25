/// <reference types="node" />
// run-creature-of-fenkenstrain.ts: launcher for q-creature-of-fenkenstrain.ts.
//   --live <account>   real account, cheats throw. Needs Priest in Peril, The Restless Ghost, SUPPLY in the pack and the amulet of ghostspeak
//                      (held, or in the Canifis bank; without one the script fetches a new one from Father Urhney). Start at the Canifis bank.
//   --sim [name]       LOCAL engine only: sets the two quests and the stats, hands over SUPPLY and a weapon, teleports.
//   --supply           prints the supply list.
import { launch } from './mo-lib.js';
import { KEEP, QUEST, REQUIREMENTS, SUPPLY, WEAR, run } from './q-creature-of-fenkenstrain.js';

const TRAVEL = [{ name: 'lawrune', n: 10 }, { name: 'airrune', n: 60 }, { name: 'waterrune', n: 10 }];   // the furnace is in Falador
await launch({
    quest: QUEST, reqs: REQUIREMENTS, supply: [...SUPPLY, ...TRAVEL], wear: WEAR, tag: 'fenkenstrain',
    simVarps: [['priestperil', 61], ['prieststart', 5]], simKeep: KEEP,
    simStats: { attack: 70, strength: 70, defence: 70, hitpoints: 70, magic: 37, prayer: 43, crafting: 20, thieving: 25 },
    run: (bot, o) => run(bot, o),
});
