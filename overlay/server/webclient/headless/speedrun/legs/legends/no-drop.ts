// legends/no-drop.ts — what Legends' junk drops must never throw away. C's step-0 junk drop (seg-c.ts: dropAllExcept(KEEP2),
// silent) threw away every stack off C's keep list: the armour the route had taken off for Legends (noWeapon leg) and carried in
// the pack (amulet of strength, rune chainbody, climbing boots).
//
// Rule now (LG_NO_DROP=0 reverts to the old allowlist drop): a Legends junk drop only drops
//   - TRUE junk (bones, ashes, empty vials, burnt food), and
//   - Legends' own spent supplies (A's papyrus/charcoal, the belt logs, B's book/hammer/bars/gems/runes, C's reed/
//     lockpick/rope/orb/herb leftovers, the tutorial kit) - what the old drop was written for,
// and NEVER anything wearable (gear table, or a gear name), anything the route took off (route.ts tookOff, ROUTE_TOOK_OFF), or
// anything unknown. Those are CARRIED: seg C banks them at the C+D kit room (bank helper, srBankPrep.deposit), D never drops
// them, and the route re-wears what is still held after Legends (route.ts rewearTaken) or logs what was left in the bank.
// Every drop and every carried item is logged by name.
import { objId, objDebugName, type SpeedBot } from '../../core.js';
import { gearFor } from '../../../gear-table.js';
import { ROUTE_TOOK_OFF } from '../qp/route/route-keep.js';

export const noDropOn = (env: Record<string, string | undefined> = process.env) => env.LG_NO_DROP !== '0';
/** true junk: dropped wherever room is needed */
export const TRUE_JUNK_RE = /^(bones|big_bones|bat_bones|burnt_bones|wolf_bones|ashes|vial_empty|jug_empty|burnt_\w+|\w+_burnt|burntmeat|burnt)$/;
/** Legends' own spent supplies + tutorial kit (the old step-0 / D drop lists): droppable when not wearable */
export const LG_SPENT = new Set([
    'papyrus', 'charcoal', 'logs', 'book_of_binding', 'hammer', 'gold_bar', 'opal', 'jade', 'red_topaz', 'sapphire', 'diamond', 'ruby',
    'emerald', 'goldbowl_empty', 'soulrune', 'mindrune', 'earthrune', 'airrune', 'lawrune', 'bodyrune', 'firerune', 'waterrune', 'cosmicrune',
    'reed_hollow', 'lockpick', 'rope', 'stafforb', 'vial_water', 'snake_weed', 'ardrigal', 'snakeweed_sol', 'ardrigal_sol',
    'unidentified_snake_weed', 'unidentified_ardrigal', 'broken_glass', 'damp_sticks', 'dry_sticks', 'torch_lit', 'bigoysterpearls',
    'tinderbox', 'net', 'shrimp', 'bread', 'bucket_empty', 'pot_empty',
]);
/** LIVE (seg A 'forester: no bullroarer (14 tries)', a-bull.ts): quest items a Legends junk drop NEVER drops, keep
 *  list or not: the bullroarer (Gujuo's summons, A..C step 5; jungle_forester.rs2 re-gives one only while the map is held and the
 *  account owns none) and the jungle kit (map, completed map, machete: jungle_tree.rs2 needs them to chop in/out). A caller past
 *  the item's last use names it in `spentOk` (seg D: Gujuo comes by himself at the totem, quest_legends.rs2:2062). The bullroarer
 *  was in LG_SPENT before (C's leftovers). LG_NEVER_DROP=0 reverts. */
export const NEVER_DROP = new Set(['bullroarer', 'thkaramjamap', 'thkaramjamapcomp', 'machette']);
const neverDropOn = (env: Record<string, string | undefined> = process.env) => env.LG_NEVER_DROP !== '0';
/** names that are gear even when the gear table misses them (fallback only) */
export const GEAR_NAME_RE = /(helm|coif|_hat$|chainbody|platebody|platelegs|plateskirt|kiteshield|sq_shield|_shield$|boots|gloves|gauntlets|vambraces|_cape$|cape_|amulet|necklace|^ring_|_ring$|arrows?$|bolts$|_bow$|bow$|scimitar|sword|dagger|_mace$|warhammer|battleaxe|halberd|_spear$|staff|_body$|_legs$|chaps|_robe)/;

export interface DropPlan { drop: string[]; carry: string[] }
/**
 * Pure: which held stacks (names, one per slot) a Legends junk drop may drop, and which it must carry.
 * keep = the segment's own keep list (never touched); wearable(name) = gear; tookOff = what the route took off.
 */
export function legendsDropPlan(slots: string[], keep: Set<string>, wearable: (n: string) => boolean, tookOff: Set<string> = new Set(),
    spentOk: Set<string> = new Set()): DropPlan {
    const drop: string[] = [], carry: string[] = [], never = neverDropOn();
    for (const n of slots) {
        if (keep.has(n) || drop.includes(n) || carry.includes(n)) continue;
        if (never && NEVER_DROP.has(n) && !spentOk.has(n)) { carry.push(n); continue; }
        const gear = wearable(n) || tookOff.has(n);
        const spent = LG_SPENT.has(n) || spentOk.has(n) || (!never && n === 'bullroarer');
        if (!gear && (TRUE_JUNK_RE.test(n) || spent)) drop.push(n); else carry.push(n);
    }
    return { drop, carry };
}

/** gear table first (rev-289 ids: rune_chainbody 1113, amulet_of_strength 1725, climbing boots 3105 are in it), name fallback */
export function wearableName(n: string): boolean {
    try { if (gearFor(objId(n))) return true; } catch { /* unknown name / table */ }
    return GEAR_NAME_RE.test(n);
}
/** worn gear that is not a weapon (armour, jewellery, ammo): route.ts banks it on a no-weapon leg's retry */
export function armourName(n: string): boolean {
    try { const g = gearFor(objId(n)); if (g) return g.slot !== 3; } catch { /* unknown */ }
    return false;
}
/** the route-taken-off names of this bot (route.ts Runner.tookOff, shared per bot) */
export function tookOffOf(bot: object): Set<string> { return ROUTE_TOOK_OFF.get(bot) ?? new Set(); }

/**
 * Drop what legendsDropPlan allows (by name, logged), never the carried items. LG_NO_DROP=0: the old dropAllExcept(keep).
 * Returns the names dropped and carried (carried = still in the pack, for the caller to bank).
 */
export async function legendsDropJunk(bot: SpeedBot, keep: Array<number | string>, label: string, say: (s: string) => void,
    spentOk: string[] = []): Promise<DropPlan> {
    const keepN = new Set<string>();
    for (const k of keep) { try { keepN.add(typeof k === 'number' ? objDebugName(k) : objDebugName(objId(k))); } catch { /* unknown */ } }
    const slots = () => bot.inv().map(s => objDebugName(s.obj));
    const plan = noDropOn() ? legendsDropPlan(slots(), keepN, wearableName, tookOffOf(bot), new Set(spentOk))
        : { drop: [...new Set(slots().filter(n => !keepN.has(n)))], carry: [] };
    if (plan.drop.length) {
        const ids = new Set(plan.drop.map(n => objId(n)));
        for (let k = 0; k < 4 && bot.inv().some(s => ids.has(s.obj)); k++) {
            for (const s of bot.inv()) if (ids.has(s.obj)) bot.dropItem(s.obj, s.slot);
            bot.queueFlush(); await bot.until(() => !bot.inv().some(s => ids.has(s.obj)), 3);
        }
    }
    if (plan.drop.length || plan.carry.length)
        say(`${label}: dropped ${plan.drop.join(',') || '-'}; carried (never dropped, banked at the next bank visit) ${plan.carry.join(',') || '-'}`);
    return plan;
}
