// rg-camp-gate.ts — Regicide camp guard: prayer recharge + food gate. Pure, no imports: q-regicide.ts (enterCamp,
// enterIsafdar) and route-legs.ts (regicide resumeHere) both use it; camp-prayer.test.ts covers it.
//
// Seen (prayer level 99, rune kit): 'camp crossing: Protect from Melee (prayer 0/99, ~0 t of cover)' -> the camp
// guard (lvl 110, def 100, 110 hp) fought unprotected, retreat at hp 41 with 2 food (guard 21/110), then the route retried AT ONCE
//
// Fix: (1) PRAYER: the Well of Voyage cave (between the well's drop (2343,9622) and the cave exit 4007 (2312,9623)) holds an altar,
// regicide_voyage_temple_altar = loc 4008 at (2341,9629) (map m36_150 '0 37 29: 4008 10', category prayer_altar -> altar.rs2:1
// @pray_at_altar(stat_base(prayer))). Every entry into Isafdar walks through that cave, so the recharge costs a few ticks and runs
// from any prep bank, after the pass (nothing in the pass code prays: q-underground-pass.ts has no prayer call). From inside
// Isafdar the cave is re-entered by regicide_voyage_temple_entrance 4006 at (2313,3215) (-> 2314,9624, quest_regicide.rs2:25-26).
// RG_PRAY_RECHARGE=0 off. (2) FOOD GATE: no camp op without the cover or the food to survive it; else a supply WAIT (refund).
// RG_NOPRAY_FOOD=0 off.
type Env = Record<string, string | undefined>;
declare const process: { env: Env };
export interface Pray { cur: number; level: number }

/** the voyage temple: altar 4008 (2x1, op1 Pray-at), the Isafdar-side entrance 4006 */
export const VOYAGE = { altar: { id: 4008, x: 2341, z: 9629 }, entrance: { id: 4006, x: 2313, z: 3215 } } as const;
/** the Well of Voyage cave (level 0, the well's drop .. the cave exit) */
export const inVoyageCave = (t: { x: number; z: number }, level: number): boolean => level === 0 && t.x >= 2290 && t.x <= 2350 && t.z >= 9590 && t.z <= 9650;

/** pray at the voyage altar on the way through the cave: any missing point (the stop costs a few ticks). RG_PRAY_RECHARGE=0 off. */
export function prayRecharge(p: Pray, env: Env = process.env): boolean {
    return env.RG_PRAY_RECHARGE !== '0' && p.level > 0 && p.cur < p.level;
}
/** Protect from Melee is usable at the camp: melee (no spell), prayer level >= 43 (prayers.dbrow:127), RG_CAMP_PRAY on */
export const canProtect = (p: Pray, spell: string, env: Env = process.env): boolean => !spell && env.RG_CAMP_PRAY !== '0' && p.level >= 43;
/** points below which the camp counts as UNPROTECTED (1 point / 5 t: 20 = ~100 t, under one kill). RG_NOPRAY_AT (20). */
export const noPrayAt = (env: Env = process.env): number => Number(env.RG_NOPRAY_AT ?? 20);
/** points below which a bot already in Isafdar walks back to the voyage altar before the camp (40 = ~200 t = one kill at 75
 *  melee, sim). RG_CAMP_PRAY_MIN (40). */
export const campPrayMin = (env: Env = process.env): number => Number(env.RG_CAMP_PRAY_MIN ?? 40);
/** go back to the voyage altar from Isafdar before the camp op (pure) */
export function campRecharge(p: Pray, spell: string, env: Env = process.env): boolean {
    return env.RG_PRAY_RECHARGE !== '0' && canProtect(p, spell, env) && p.cur < campPrayMin(env);
}

export interface GateIn { hp: number; level: number; food: number; pray: Pray; spell: string }
export interface Gate { ok: boolean; cover: boolean; need: number; short: number; why: string }
/** Can the camp guard op start? (pure)
 *  - protected (canProtect + points >= RG_NOPRAY_AT): his melee hits 0; only the walk-out rule matters: campRetreat leaves at once
 *    on (food <= RG_CAMP_RESERVE AND hp < RG_CAMP_LOW): such a start is a burned try. Need food > reserve, or hp >= low.
 *    food >= RG_NOPRAY_FOOD_N (12).
 *  - a spell fight: the old rule (no gate).
 *  RG_NOPRAY_FOOD=0 = no gate. `short` = the sharks missing. */
export function campGate(s: GateIn, env: Env = process.env): Gate {
    const okG = (cover: boolean, why: string): Gate => ({ ok: true, cover, need: 0, short: 0, why });
    const cover = canProtect(s.pray, s.spell, env) && s.pray.cur >= noPrayAt(env);
    if (env.RG_NOPRAY_FOOD === '0') return okG(cover, 'gate off (RG_NOPRAY_FOOD=0)');
    if (s.spell) return okG(false, `spell ${s.spell}: no gate`);
    if (cover) {
        const reserve = Number(env.RG_CAMP_RESERVE ?? 2), low = Number(env.RG_CAMP_LOW ?? 0.5);
        if (s.food > reserve || s.hp >= s.level * low) return okG(true, `protected (prayer ${s.pray.cur}/${s.pray.level})`);
        const need = reserve + 1;
        return { ok: false, cover, need, short: need - s.food, why: `protected but hp ${s.hp}/${s.level} < ${low} with food ${s.food} <= reserve ${reserve} (campRetreat would leave at once)` };
    }
    const need = Number(env.RG_NOPRAY_FOOD_N ?? 12);
    if (s.food >= need) return okG(false, `no prayer cover (prayer ${s.pray.cur}/${s.pray.level}), food ${s.food} >= ${need}`);
    return { ok: false, cover, need, short: need - s.food, why: `no prayer cover (prayer ${s.pray.cur}/${s.pray.level}${s.pray.level < 43 ? ', level < 43' : ''}) and food ${s.food} < ${need}` };
}
export const campGateMsg = (g: Gate): string => `camp guard gate (RG_NOPRAY_FOOD): ${g.why}: bank prep lacks shark x${g.short}`;
/** route resumeHere (route-legs regicide): a resume inside Isafdar with the camp still ahead and too little food for the gate
 *  (assuming the voyage altar restores the cover when the account can protect) preps at a bank instead (pure) */
export function resumeFoodShort(s: GateIn, campAhead: boolean, env: Env = process.env): boolean {
    if (!campAhead || env.RG_NOPRAY_FOOD === '0') return false;
    const pray = canProtect(s.pray, s.spell, env) && env.RG_PRAY_RECHARGE !== '0' ? { cur: s.pray.level, level: s.pray.level } : s.pray;
    return !campGate({ ...s, pray }, env).ok;
}
/** q-regicide O.book / O.fused / O.message (obj 3230 / 3219 / 3207): held = past the camp crossing (=10 -> =11 gives the book) */
export const CAMP_PAST_OBJS: readonly number[] = [3230, 3219, 3207];
export const rgSpell = (env: Env = process.env): string => env.REG_SPELL ?? 'fire_wave';
