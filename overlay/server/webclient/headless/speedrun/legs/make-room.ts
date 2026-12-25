// legs/make-room.ts: free slots BEFORE something important is handed over or withdrawn. An item given to a full pack lands on the ground,
// a withdraw into a full pack does nothing; both were taken for success or never repaired (Legends' machete, Regicide's letter and runes, Bedobin key).
// Only two things ever leave the pack, by name (an allow list): dead weight (EMPTIES) and spare FOOD down to a floor. Never a clue scroll, glory, gear, rune,
// potion or quest item, because none of them is on the list. At an open bank the food is banked; elsewhere it is eaten when hurt, else dropped.
import { objId, objDebugName, type SpeedBot } from '../core.js';
import { dismiss, inDialog } from './q-lib.js';
export const EMPTIES = ['rotten_food', 'burnt_shark', 'burnt_lobster', 'water_skin0'];
export const FOOD = ['shark', 'lobster'];
/** pure: what leaves the pack to get from `free` to `want` free slots; food first down to `floor` pieces in all, then down to 1 */
export function planRoom(pack: readonly string[], free: number, want: number, floor = 3): string[] {
    const out: string[] = [], held = (n: string) => pack.filter(x => x === n).length - out.filter(x => x === n).length, food = () => FOOD.reduce((a, f) => a + held(f), 0);
    const short = () => free + out.length < want;
    for (const n of EMPTIES) while (short() && held(n) > 0) out.push(n);
    for (const fl of [floor, Math.min(floor, 1)]) for (const n of [...FOOD].reverse()) while (short() && held(n) > 0 && food() > fl) out.push(n);
    return out;
}
/** true = at least `want` slots are free now. Call it outside a dialog the caller still needs (an open dialog is closed). FULL_PACK_ROOM=0 = off. */
export async function makeRoom(bot: SpeedBot, want: number, why: string, o: { floor?: number } = {}): Promise<boolean> {
    if (process.env.FULL_PACK_ROOM === '0' || bot.free() >= want) return bot.free() >= want;
    const f0 = bot.free(), plan = planRoom(bot.inv().filter(s => s.count === 1).map(s => objDebugName(s.obj)), f0, want, o.floor);
    const kinds = [...new Set(plan)], bank = bot.bankOpen();
    if (!bank && inDialog(bot)) { dismiss(bot); await bot.tick(1); }
    for (const n of kinds) {
        const id = objId(n), k = plan.filter(x => x === n).length, h0 = bot.count(id);
        if (bank) {   // deposit all of the kind, take the rest back
            await bot.depositItem(id); await bot.until(() => bot.count(id) === 0, 3);
            if (h0 > k) { await bot.withdraw(id, h0 - k, { noted: false }); await bot.tick(1); }
            continue;
        }
        for (let i = 0; i < k; i++) {
            const c0 = bot.count(id), hp = bot.stat('hitpoints');
            if (FOOD.includes(n) && hp.level - hp.cur >= 20) bot.opHeld1(id, bot.slot(id)); else bot.dropItem(id, bot.slot(id));
            bot.queueFlush(); await bot.until(() => bot.count(id) < c0, 5);
        }
    }
    console.log(`[make-room] ${bot.loginUser} ${why}: free ${f0} -> ${bot.free()} (wanted ${want}), ${bank ? 'banked' : 'eaten/dropped'} ${plan.join(',') || 'nothing: no spare food or empties'}`);
    return bot.free() >= want;
}
