// =====================================================================================================
// legs/legends/b-supply.ts — segment B's gold-bar budget + belt-meeting room plan (pure: no engine, no route imports)
// =====================================================================================================
// Legends B failed 'out of gold bars at (2790,3100)' after 1,112 t
// (one forge try fails ~9%). The golden bowl (quest_legends.rs2 [label,make_golden_bowl]) needs 2 bars + a hammer per try,
// the roll is stat_random(smithing, 31, 256) and a failure eats 1 bar (121/256) or 2 (135/256). stat_random (engine
// PlayerOps.ts STAT_RANDOM, CURRENT level clamped to 99): success = floor(31*(99-L)/98) + floor(256*(L-1)/98) + 1 out of 256.
// --existing's bank kit only added spare bars in slots left over after the food (often none).
//   P(run out) by bars carried:   N=2    4      6      8      10     12
//     smithing 50               43.8%  16.7%  6.1%   2.2%   0.78%  0.28%
//     smithing 70               25.8%  5.5%   1.1%   0.22%  0.04%
//     smithing 89                9.0%  0.64%  0.04%
// Expected bars used at smithing 50: 3.2. Gold bars do not stack (1 slot each).
export type Item = { name: string; n: number };

/** stat_random(stat, low, high) success chance (engine PlayerOps.ts STAT_RANDOM): value > floor(rand*256) */
export function statRandomChance(level: number, low: number, high: number): number {
    const L = Math.max(1, Math.min(level, 99));
    const value = Math.floor((low * (99 - L)) / 98) + Math.floor((high * (L - 1)) / 98) + 1;
    return Math.min(256, Math.max(0, value)) / 256;
}
/** golden bowl: one forge try succeeds (quest_legends.rs2: stat_random(smithing, 31, 256)) */
export const bowlChance = (smithing: number): number => statRandomChance(smithing, 31, 256);
/** P(no bowl before the bars run out) starting with `bars` gold bars (a try needs 2; a failure eats 1 at 121/256, 2 at 135/256) */
export function pOutOfBars(smithing: number, bars: number): number {
    const p = bowlChance(smithing), q = 1 - p, memo = new Map<number, number>();
    const f = (b: number): number => {
        if (b < 2) return 1;
        const m = memo.get(b); if (m !== undefined) return m;
        const v = q * ((121 / 256) * f(b - 1) + (135 / 256) * f(b - 2));
        memo.set(b, v); return v;
    };
    return f(bars);
}
/** fewest bars (>= 2, <= cap) that leave P(run out) <= risk */
export function barsFor(smithing: number, risk: number, cap = 14): number {
    for (let n = 2; n <= cap; n++) if (pOutOfBars(smithing, n) <= risk) return n;
    return cap;
}
/** per trip (belt meeting / anvil restock): carry enough for a 5% run-out risk; a run-out restocks from the bank at the anvil */
export const B_TRIP_RISK = Number(process.env.LG_B_TRIP_RISK ?? 0.05);
/** the bank stock (--existing staging): < 1% overall at Legends' minimum smithing 50 (10 bars) + 2 for a retry = 12 */
export const B_BAR_STOCK = Number(process.env.LG_B_BAR_STOCK ?? (barsFor(50, 0.01) + 2));
/** restock trips from the anvil before segment B parks for supply */
export const B_RESTOCKS = Number(process.env.LG_B_RESTOCKS ?? 2);

/** belt meeting room (helper/bank mode): which held stacks to BANK so the quest kit fits. Never a protected name (the route's
 *  protect set: current leg + in-progress quests , plus the kit/fight/travel items the caller adds).
 *  Picks the stacks with the most slots first (non-stackables held several times free several slots). */
export function roomDeposits(held: Array<{ name: string; slots: number }>, protect: Set<string>, need: number): { deposit: string[]; freed: number } {
    const by = new Map<string, number>();
    for (const h of held) if (!protect.has(h.name)) by.set(h.name, (by.get(h.name) ?? 0) + h.slots);
    const deposit: string[] = []; let freed = 0;
    for (const [name, s] of [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
        if (freed >= need) break;
        deposit.push(name); freed += s;
    }
    return { deposit, freed };
}
/** the park marker a segment puts in its failure (route-legs legends turns it into a routeStop with supplyShort = exit 77) */
export const parkMarker = (items: Item[]): string => `[park: ${items.map(i => `${i.name} x${i.n}`).join(', ')}]`;
export function parkOf(msg: string): Item[] {
    const m = /\[park: ([^\]]+)\]/.exec(msg ?? '');
    if (!m) return [];
    return m[1]!.split(',').map(x => /^\s*([a-z0-9_]+) x(\d+)\s*$/i.exec(x)).filter((r): r is RegExpExecArray => !!r).map(r => ({ name: r[1]!, n: Number(r[2]) }));
}
