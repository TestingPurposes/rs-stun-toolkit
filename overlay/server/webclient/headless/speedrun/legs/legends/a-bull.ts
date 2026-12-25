// legends/a-bull.ts — segment A's forester step (A10): getting the bullroarer, and getting it AGAIN after a loss.
// Content (rev 289, quest_legends/scripts/jungle_forester.rs2): using the COMPLETED map (thkaramjamapcomp) on a jungle forester
// (opnpcu, jungleforester_m/_f) with ~obj_gettotal(bullroarer) = 0 opens "Yes, go ahead make a copy!" -> inv_add(inv, bullroarer)
// + %legendsquest raised to ^legends_got_bullroarer (3). NO stage gate: any time the map is held and the account owns no
// bullroarer, the forester hands out a new one = the bullroarer is RE-OBTAINABLE until Radimus takes the map (radimus_erkle.rs2:145,
// stage 45). obj_gettotal = inv + bank + worn (inv_procs.rs2:233), so:
//   - a bullroarer in the BANK: the forester only says "It's a great map, thanks for letting me take a copy!" (no item);
//   - a FULL pack: inv_add has no space check (jungle_forester.rs2:37,41) and the engine puts the overflow on the floor under
//     the player (InvOps INV_ADD -> World.addObj, private 200 t). The pack still counts 0, the next try gets another one onto
//     the floor: every try "fails" (14 copy dialogs in 160 t fits this; the live pack line was not seen).
// So A10 now (LG_A_BULL=0 reverts): makes one free slot first (spent logs/papyrus/charcoal/true junk, then one shark; never gear,
// route-taken-off items or the quest kit), picks a floor bullroarer up, and fails AT ONCE with the reason when the forester
// says the account already owns one (bank) or refuses the item (no completed map). Pure: a-bull.test.ts.
import { TRUE_JUNK_RE, NEVER_DROP } from './no-drop.js';

export const bullFixOn = (env: Record<string, string | undefined> = process.env) => env.LG_A_BULL !== '0';

export type ForesterReply = 'offer' | 'owned' | 'refused' | '';
/** the forester's answer to the used map (dialog text of one page) */
export function foresterReply(text: string): ForesterReply {
    if (/It's a great map, thanks for letting me take a copy|You show the completed map of Kharazi Jungle/i.test(text)) return 'owned';
    if (/Sorry, but I have no use for that/i.test(text)) return 'refused';
    if (/Do\s*you mind if I make a copy of it|takes out a strange looking object|Here, I won't be needing this/i.test(text)) return 'offer';
    return '';
}

export interface RoomPlan { drop: string[]; shark: 'eat' | 'drop' | ''; ok: boolean }
/**
 * Pure: how A frees ONE slot for the bullroarer. slots = held names (one per slot). mapComplete: papyrus/charcoal are spent
 * (A drops them at stage 5 anyway). Never: gear (wearable), route-taken-off names, NEVER_DROP, the keep set.
 */
export function bullRoomPlan(slots: string[], free: number, o: { mapComplete: boolean; hurt: boolean; keep?: Set<string>;
    wearable?: (n: string) => boolean; tookOff?: Set<string> }): RoomPlan {
    if (free >= 1) return { drop: [], shark: '', ok: true };
    const wearable = o.wearable ?? (() => false), off = o.tookOff ?? new Set<string>(), keep = o.keep ?? new Set<string>();
    const spent = new Set(['logs', ...(o.mapComplete ? ['papyrus', 'charcoal'] : [])]);
    const drop: string[] = [];
    for (const n of slots) {
        if (drop.includes(n) || keep.has(n) || NEVER_DROP.has(n) || wearable(n) || off.has(n)) continue;
        if (spent.has(n) || TRUE_JUNK_RE.test(n)) drop.push(n);
    }
    if (drop.length) return { drop, shark: '', ok: true };
    if (slots.includes('shark')) return { drop: [], shark: o.hurt ? 'eat' : 'drop', ok: true };
    return { drop: [], shark: '', ok: false };
}

/** the fail text once the tries are spent (names the cause instead of 'no bullroarer') */
export function bullFailWhy(o: { tries: number; reply: ForesterReply; mapHeld: boolean; free: number; onFloor: boolean }): string {
    const base = `forester: no bullroarer (${o.tries} tries)`;
    if (!o.mapHeld) return `${base}: no completed map held (the forester only trades for thkaramjamapcomp)`;
    if (o.reply === 'owned') return `${base}: the account already owns one (bank or worn: the forester gives one only when inv+bank+worn hold none)`;
    if (o.reply === 'refused') return `${base}: the forester refused the item (not the completed map)`;
    if (o.free < 1) return `${base}: pack full (inv_add overflows to the floor${o.onFloor ? ', one lies here' : ''})`;
    return o.reply === '' ? `${base}: no forester dialog` : base;
}
