// bank-near.ts: travel to the nearest bank this bot can reach and open it (Temple of Ikov's way out)
import type { SpeedBot } from '../../../core.js';
import { dismiss } from '../../q-lib.js';
import { travelTo, planBank, say } from './route-lib.js';

export async function openBankNear(bot: SpeedBot, done: Set<string>, tag: string): Promise<boolean> {
    const plan = await planBank(bot, { ...bot.tile(), level: 0 }, done, []);
    if (!plan) { say(tag, `no reachable bank from ${JSON.stringify(bot.pos())}`); return false; }
    const tr = await travelTo(bot, plan.bank.at, done, { near: 4, tag });
    for (let k = 0; k < 6; k++) {
        if (bot.chatModalId !== -1 || (bot.mainModalId !== -1 && !bot.bankOpen())) { dismiss(bot); await bot.tick(1); }
        const r = await bot.openBank({ radius: 16, kind: k % 2 === 0 ? 'npc' : 'any', maxTicks: 15 });
        if (r.ok) { say(tag, `bank ${plan.bank.id} open (${tr.how}, ${tr.ticks} t)`); return true; }
        await bot.walkTo(plan.bank.at.x, plan.bank.at.z, { near: 1, maxTicks: 20 });
    }
    return false;
}
