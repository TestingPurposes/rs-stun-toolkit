/// <reference types="bun" />
// morytania/mort-materials.ts — Shades of Mort'ton: the temple's building materials from Razmire's own store, inside the quest.
// Razmire opens his building store the moment he has taken the shade remains (stage 45, razmire_keelgan.rs2:16-25,99-112;
// op4 = the store, all.inv [razmirebuildingstore]: 1,000 planks, 1,000 bricks, 1,000 swamp paste, shared). So the kit carries coins.
import { objId, type SpeedBot } from '../../../core.js';
import { drive, inDialog, dismiss, npcsOf } from '../../q-lib.js';

export const MORT_COINS = 6000;   // mort-money
/** mort-money: too little for one more repair set and not enough coins to buy some: a retry must see the bank first */
export const mortPoor = (count: (n: string) => number): boolean => count('coins') < 1500 && MATERIALS.some(([n, k]) => count(n) < k / MORT_SETS);
/** repair sets the quest gets: 1 plank + 1 brick + 5 paste each (route-legs an earlier fix: 6 for crafting 50-99) */
export const MORT_SETS = 6;
export const MATERIALS: Array<[string, number]> = [['limestonebrick', MORT_SETS], ['woodplank', MORT_SETS], ['swamppaste', 5 * MORT_SETS]];
/** mort-sets: what the next whole set lacks, paste first; null = nothing missing */
export function nextMaterial(count: (n: string) => number): [string, number] | null {
    for (let s = 1; s <= MORT_SETS; s++) for (const [n, k] of [...MATERIALS].reverse()) { const want = k / MORT_SETS * s - count(n); if (want > 0) return [n, want]; }
    return null;
}
export const missingMaterials = (count: (n: string) => number): Array<[string, number]> =>
    MATERIALS.map(([n, k]) => [n, k - count(n)] as [string, number]).filter(([, k]) => k > 0);

/** Buy what is missing. Call with Razmire cleared by the serum; his store menu may still be open from the talk before.
 *  Returns what is still missing ([] = complete). */
export async function buyMaterials(bot: SpeedBot, razmire: number[], log: (s: string) => void): Promise<Array<[string, number]>> {
    const miss = () => missingMaterials(n => bot.count(n));
    // mort-sets: empty vials make room for the bricks and planks (paste is one stack)
    const slots = () => miss().reduce((s, [n, k]) => s + (n === 'swamppaste' ? (bot.count(n) ? 0 : 1) : k), 0);
    for (let k = 0; k < 12 && !bot.shopIsOpen() && bot.free() < slots() && bot.count('vial_empty') > 0; k++) {
        const c = bot.count('vial_empty'), s = bot.inv().find(x => x.obj === objId('vial_empty')); if (!s) break;
        if (inDialog(bot)) { dismiss(bot); await bot.tick(1); }
        bot.dropItem(s.obj, s.slot); bot.queueFlush(); await bot.until(() => bot.count('vial_empty') < c, 6);
    }
    const t0 = bot.tickCount, gp0 = bot.count('coins'), waits = process.env.MORT_STORE_WAIT !== '0';
    // mort-store: a double buy filled the pack: only what is over the need goes, and only when there is no room
    const room = () => miss().reduce((s, [n, k]) => s + (n === 'swamppaste' ? (bot.count(n) ? 0 : 1) : k), 0);   // slots the missing things take
    if (waits && miss().length && bot.free() < room() && !bot.shopIsOpen()) for (const name of ['woodplank', 'limestonebrick']) {
        for (let k = 0; k < 12 && bot.free() < room() && bot.count(name) > MORT_SETS; k++) {
            const c = bot.count(name), s = bot.inv().find(x => x.obj === objId(name)); if (!s) break;
            if (inDialog(bot)) { dismiss(bot); await bot.tick(1); }
            bot.dropItem(s.obj, s.slot); bot.queueFlush(); await bot.until(() => bot.count(name) < c, 6);
            log(`store: dropped 1 ${name} over the need (${bot.count(name)} left)`);
        }
    }
    let clicked = '', clickAt = -99, had = 0;
    for (let k = 0; k < 4 && miss().length && !bot.shopIsOpen(); k++) {
        if (bot.dialogOptions().some(o => /building store/i.test(o.text))) { await drive(bot, () => bot.shopIsOpen(), [/building store/i], 12); continue; }
        if (inDialog(bot)) { dismiss(bot); await bot.tick(1); }
        const n = npcsOf(bot, [razmire[1]!])[0]; if (!n) { log(`store: Razmire is not cleared (round ${k + 1})`); return miss(); }
        bot.opNpc(n.idx, 4); bot.queueFlush();
        await bot.until(() => bot.shopIsOpen() || inDialog(bot), 12);
    }
    let seen = '', seenAt = bot.tickCount;   // mort-sets: 14 ticks without a new item = the coins are gone
    for (let k = 0; k < 160 && bot.shopIsOpen() && miss().length; k++) {
        const [name, n] = nextMaterial(x => bot.count(x)) ?? miss()[0]!, id = objId(name), c = bot.count(name);   // mort-sets
        if (seen !== `${name} ${c}`) { seen = `${name} ${c}`; seenAt = bot.tickCount; } else if (bot.tickCount - seenAt > 14) { log(`store: no more ${name} for ${bot.count('coins')} coins`); break; }
        if (bot.shopStockOf(id) <= 0) { log(`store: ${name} is sold out`); break; }
        if (bot.free() === 0 && !(name === 'swamppaste' && c > 0)) { log('store: the pack is full'); break; }
        if (waits && clicked === name && c === had && bot.tickCount - clickAt < 6) { await bot.tick(1); continue; }   // mort-store: the last click is still on its way
        if (bot.shopClickReady()) { clicked = name; clickAt = bot.tickCount; had = c; bot.shopBuy(id, n); bot.queueFlush(); }
        await bot.tick(1);
    }
    if (bot.shopIsOpen()) { bot.closeModal(); await bot.tick(1); }
    log(`store: ${MATERIALS.map(([n]) => `${n} ${bot.count(n)}`).join(', ')}; ${gp0 - bot.count('coins')} gp, ${bot.tickCount - t0} t`);
    return miss();
}
