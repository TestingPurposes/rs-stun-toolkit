// rg-still-resume.ts — Regicide resume after the quicklime dust (pure, no engine, no imports).
//
// done): quicklime dust OK -> coal OK -> walk to the Rimmington still -> '[stuck regicide] 30 t at 2928,3213' -> 'tar into the still
// ... msgs []'. The pack held coal x7, the dust and regicide_alchemy but NO regicide_barrel_tar: a route prep had banked it (the
// route keeps only KEEP_ALWAYS + leg.keep; route-products pulls back only products that cover a kit LACK, and nothing in the kit
// becomes the tar). useOnLoc found no tar slot, sent nothing, and the server said nothing (regicide_fractionalizing_still.rs2:4-8
// answers only an op that arrives). Attempt 2 then parked in its prep: 'supply/slots FULL: free 2, want sharkx3,
// pestle_and_mortarx1,pot_emptyx1,airrunex6,earthrunex2': the furnace-phase kit the coal room had banked was wanted again.
//
// (1) RG_STILL_RESUME (q-regicide segOutside): before the still, the 'outside' products that only Isafdar makes (the tar chain,
//     the cloth, the sulphur dust) come out of the bank (Falador, on the way); none anywhere -> the runner goes back to segIsaf1
//     (has()-guarded: it makes only what is missing); a still op with no tar fails at once with the pack named.
// (2) RG_RESUME_KIT (route.ts Runner.need via leg.kitDrop, existing-lib.ts): kit items whose step is DONE by the pack's products
//     are not wanted again: pot + limestone once the quicklime dust (or later) exists, the pestle once both dusts exist, the wool
//     once the cloth exists, the logs once the rabbit is cooked, and the earth runes (Regicide never casts earth: coal room v2).
// (3) RG_RABBIT_LOGS (LIVE: attempt 2: isaf2 resume -> 'lazy guard already fed: false' -> hub -> raw rabbit ->
//     'rabbit: no logs left for a fire (... held 0)'): the coal room banked the logs once the cooked rabbit (3228 = cooked_rabbit,
//     quest_regicide.obj; raw is 3226) was held, the failed attempt's route prep then BANKED that cooked rabbit too (no leg.keep),
//     and (2) counted held + BANKED -> the cooked rabbit in the bank dropped the logs from the retry kit while nothing pulled the
//     rabbit back. Now: the logs drop only on a cooked rabbit IN THE PACK (or stage >= Tyras); the kit carries 2 logs (a failed or
//     dropped light keeps a spare); leg.keep holds/pulls cooked_rabbit; getRabbit fails at once with no logs. =0 reverts all.
//
// obj ids: <rs-sdk checkout> content quest_regicide.obj (pack 3206-3230), as q-regicide.ts O.
declare const process: { env: Record<string, string | undefined> };
type Env = Record<string, string | undefined>;

export const RGI = {
    quicklime: 3213, quickDust: 3214, sulphur: 3209, sulphurDust: 3215, barrelEmpty: 3216, tar: 3220, naphtha: 3221,
    mixS: 3222, mixQ: 3223, bomb: 3218, fused: 3219, cloth: 3224, rabbit: 3228,
} as const;
/** each 'outside' input group, most advanced product FIRST (a bank pull takes the first one banked) */
export type Group = 'tar' | 'cloth' | 'sulphur' | 'quick';
export const STILL_GROUPS: Record<Group, number[]> = {
    /** the quicklime chain: pulled before the furnace only when the last bank view shows it (a fresh run has none anywhere) */
    quick: [RGI.fused, RGI.bomb, RGI.mixQ, RGI.quickDust, RGI.quicklime],
    tar: [RGI.fused, RGI.bomb, RGI.mixQ, RGI.mixS, RGI.naphtha, RGI.tar],
    cloth: [RGI.fused, RGI.cloth],
    sulphur: [RGI.fused, RGI.bomb, RGI.mixS, RGI.sulphurDust],
};
export const stillResumeOn = (env: Env = process.env): boolean => env.RG_STILL_RESUME !== '0';
export const resumeKitOn = (env: Env = process.env): boolean => env.RG_RESUME_KIT !== '0';
export const rabbitLogsOn = (env: Env = process.env): boolean => env.RG_RABBIT_LOGS !== '0';
/** the rabbit fire's logs in the kit (RG_RABBIT_LOGS: 2, one spare for a failed/dropped light; off: 1 as before) */
export const rabbitLogsN = (env: Env = process.env): number => rabbitLogsOn(env) ? 2 : 1;

export type Count = (id: number) => number;
/** the still's groups (made only in Isafdar) */
export const STILL_ONLY: Group[] = ['tar', 'cloth', 'sulphur'];
/** the groups (of `groups`) with nothing of theirs in the pack */
export function stillMissing(held: Count, groups: Group[] = STILL_ONLY): Group[] {
    return groups.filter(g => !STILL_GROUPS[g].some(id => held(id) > 0));
}
/** what to withdraw for the missing groups: per group the most advanced product the bank holds (one, deduplicated) */
export function stillPullPlan(held: Count, banked: Count, groups: Group[] = STILL_ONLY): number[] {
    const out: number[] = [];
    for (const g of stillMissing(held, groups)) {
        const id = STILL_GROUPS[g].find(i => banked(i) > 0);
        if (id != null && !out.includes(id)) out.push(id);
    }
    return out;
}
/** after the pull: groups still missing = segIsaf1 must make them again (back there, once) */
export const backToIsaf1 = (held: Count): boolean => stillMissing(held).length > 0;

/** quest stage varp regicide_quest (328): ^regicide_killed_tyras = 12 (the bomb has left the pack: every kit input is done) */
export const RG_TYRAS = 12;
/** the kit items done by the pack's products (held, or banked when the bank view is known: segOutside pulls those back, the
 *  quicklime chain before the furnace and the rest before the still), or by the stage */
export function resumeKitDrop(have: Count, stage = 0, env: Env = process.env, held: Count = have): string[] {
    if (!resumeKitOn(env)) return [];
    const any = (...ids: number[]) => stage >= RG_TYRAS || ids.some(i => have(i) > 0);
    const dust = any(RGI.quickDust, RGI.mixQ, RGI.bomb, RGI.fused);
    const sulphur = any(RGI.sulphurDust, RGI.mixS, RGI.bomb, RGI.fused);
    const out: string[] = [];
    if (dust) out.push('pot_empty', 'limestone', 'earthrune');
    else if (any(RGI.quicklime)) out.push('limestone');
    if (dust && sulphur) out.push('pestle_and_mortar');
    if (any(RGI.cloth, RGI.fused)) out.push('ball_of_wool');
    // RG_RABBIT_LOGS: a BANKED cooked rabbit is not in the pack at the lazy guard: the logs stay until one is HELD (or stage >= Tyras)
    if (rabbitLogsOn(env) ? (stage >= RG_TYRAS || held(RGI.rabbit) > 0) : any(RGI.rabbit)) out.push('logs');
    return out;
}
/** RG_RABBIT_LOGS: logs (obj 1511) held + banked >= 1 -> a retry prep short of the 2nd log runs lenient with the one there
 *  (resumeOptionalFn) instead of sourcing/parking on the spare; none at all -> the lack is sourced as before */
export const LOGS_OBJ = 1511;
export function rabbitLogsLenient(have: Count, env: Env = process.env): string[] {
    return rabbitLogsOn(env) && have(LOGS_OBJ) >= 1 ? ['logs'] : [];
}
/** RG_RABBIT_LOGS: why the rabbit fire cannot be made from this pack ('' = it can): checked BEFORE a rabbit is hunted */
export function rabbitFireBlock(p: { cooked: number; logs: number; groundLog: boolean; fireNear: boolean; tinderbox: number }, env: Env = process.env): string {
    if (!rabbitLogsOn(env) || p.cooked > 0 || p.fireNear) return '';
    if (p.logs <= 0 && !p.groundLog) return 'no logs in the pack for the rabbit fire (the kit/prep brought none)';
    if (p.tinderbox <= 0) return 'no tinderbox in the pack for the rabbit fire';
    return '';
}
/** room for a bank pull: held stacks the pull may bank (one slot per held slot), spent kit first, never a quest item, the coal,
 *  the pass kit (bow, arrows, tinderbox, rope: isaf2 runs the pass again) or the teleport runes */
export function stillRoomPlan(held: string[], deficit: number, dropable: string[]): string[] {
    const out: string[] = []; let freed = 0;
    for (const n of dropable) { if (freed >= deficit) break; const c = held.filter(h => h === n).length; if (c) { out.push(n); freed += c; } }
    return out;
}
