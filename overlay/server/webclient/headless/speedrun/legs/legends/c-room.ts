// =====================================================================================================
// legs/legends/c-room.ts — segment C's belt-meeting room plan (pure: no engine, no route imports)
// =====================================================================================================
// Seen: 'segC helper mode: no room for the C+D kit (free 12 < 13)'.
// The pack at step 6 (after the bullroarer/reed/logs drop): map, coins, machete, rune axe, lockpick, empty blessed bowl,
// 3 sharks, a 2-dose + a 4-dose prayer potion, 2 law, 3 germinated seeds, glory_4 AND glory_1 ('s bank trips take a
// charged glory and keep the old one), rune pickaxe = 16; the C+D kit = rope, orb, water, cosmic, vial, 2 more potions,
// super att, super str, air (E's Camelot) + sharks to 6 = 13. C, unlike B since, had no bank-room plan: with the bank
// as the helper the meeting IS a bank visit, so C now banks what no later step (C, D, E) needs and no protected set holds:
// extra glories (the fullest one stays for the trip back), and any other held item off the C/D/E list; then the shark ask
// shrinks to a floor (lgb1: A-D eat ~1-2 sharks at route stats); still short -> park 'waiting: supply/slots' (exit 77).
// D re-needs nothing from this deposit: D's kit is C's meeting kit (no D hand-off in helper mode), and every name D/E use
// (C_D_E_NEED) is never a candidate.
export type Item = { name: string; n: number };

/** every name C, D or E uses after the belt meeting (never banked/dropped for room): C's tools + quest items, the C+D kit, D's
 *  totem/dagger items, E's hand-in + Camelot runes + coins (E's no-teleport fallback pays a cart), food and potions */
export const C_D_E_NEED = new Set([
    'thkaramjamap', 'thkaramjamapcomp', 'machette', 'rune_axe', 'bullroarer', 'lockpick', 'rune_pickaxe', 'rune_scimitar',
    'goldbowlbless_pure', 'goldbowlbless_empty', 'yommiseeds', 'yommiseeds_germ', 'reed_hollow',
    'heartcrystal_sectiona', 'heartcrystal_sectionb', 'heartcrystal_sectionc', 'heartcrystal', 'heartcrystal_glow', 'deathdagger', 'deathdaggerdone',
    'snake_weed', 'ardrigal', 'snakeweed_sol', 'ardrigal_sol', 'bravery_pot', 'vial_water', 'vial_empty', 'unidentified_snake_weed', 'unidentified_ardrigal',
    'rope', 'stafforb', 'waterrune', 'cosmicrune', 'airrune', 'lawrune', 'coins', 'thtotempole', 'thtotempolegift', 'holyforce', 'shark',
    ...[1, 2, 3, 4].flatMap(d => [`${d}doseprayerrestore`, `${d}dose2attack`, `${d}dose2strength`]),
]);
export const GLORIES = ['amulet_of_glory_4', 'amulet_of_glory_3', 'amulet_of_glory_2', 'amulet_of_glory_1', 'amulet_of_glory'];
/** sharks the C+D kit may shrink to when the pack is short (MIN_SHARKS 6 is ~3x the A-D use at route stats) */
export const C_SHARK_FLOOR = Number(process.env.LG_C_SHARK_FLOOR ?? 4);

/** slots the meeting list takes in this pack: a rune already held stacks (0), else 1 per stack / n per non-stackable */
export function slotsFor(want: Item[], held: (n: string) => number): number {
    return want.reduce((a, i) => a + (/rune$|^coins$/.test(i.name) ? (held(i.name) > 0 ? 0 : 1) : i.n), 0);
}

export interface CRoomIn {
    /** pack slots by name (one entry per slot; a stack = one entry) */
    slots: string[];
    free: number;
    /** the meeting list (shortfall, as seg-c meetMissing gives it) */
    want: Item[];
    /** names never banked (route protect set + C_PRECIOUS) */
    protect: Set<string>;
    /** the bank helper's fix-417 extra glory (1 when the fullest held glory is below 4 charges) */
    extraSlots: number;
    sharkFloor?: number;
    /** LIVE (no-drop.ts): items C's step-0 junk drop CARRIED (armour/worn kit, unknowns): banked on this visit always,
     *  first, even when the kit already fits (never protected; protect + C/D/E needs still win) */
    mustBank?: string[];
}
export interface CRoomOut { deposit: string[]; freed: number; want: Item[]; need: number; fits: boolean; short: number; sharkCut: number }
/** what to bank on the meeting's bank visit and how far to shrink the shark ask so the C+D kit fits */
export function cRoomPlan(i: CRoomIn): CRoomOut {
    const count = (n: string) => i.slots.filter(s => s === n).length;
    const want = i.want.map(w => ({ ...w }));
    const need = () => slotsFor(want, count) + i.extraSlots;
    const deposit: string[] = []; let freed = 0;
    for (const n of new Set(i.mustBank ?? [])) if (count(n) > 0 && !i.protect.has(n) && !C_D_E_NEED.has(n)) { deposit.push(n); freed += count(n); }
    if (i.free + freed >= need()) return { deposit, freed, want, need: need(), fits: true, short: 0, sharkCut: 0 };
    // 1. extra glories: keep the fullest held one (the way back from the bank; the 417 rule brings a charged one if it is low)
    const held = GLORIES.filter(g => count(g) > 0);
    for (const g of held.slice(1)) if (!deposit.includes(g)) { deposit.push(g); freed += count(g); }
    // 2. anything off the C/D/E list and not protected (biggest stacks of slots first)
    const by = new Map<string, number>();
    for (const s of i.slots) if (!C_D_E_NEED.has(s) && !GLORIES.includes(s) && !i.protect.has(s) && !deposit.includes(s)) by.set(s, (by.get(s) ?? 0) + 1);
    for (const [n, k] of [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) { if (i.free + freed >= need()) break; deposit.push(n); freed += k; }
    // 3. the shark ask down to the floor
    let sharkCut = 0;
    const sh = want.find(w => w.name === 'shark'), floor = i.sharkFloor ?? C_SHARK_FLOOR;
    while (sh && sh.n > 0 && i.free + freed < need() && count('shark') + sh.n > floor) { sh.n--; sharkCut++; }
    const w2 = want.filter(w => w.n > 0);
    const n2 = slotsFor(w2, count) + i.extraSlots;
    return { deposit, freed, want: w2, need: n2, fits: i.free + freed >= n2, short: Math.max(0, n2 - i.free - freed), sharkCut };
}

// =====================================================================================================
// segment B's belt-meeting room plan; LIVE: Legends B 223 t: 'helper mode: no room for
// the quest kit at the belt meeting (free 2 + ...)' -> parked 'waiting: supply/slots: 1 free slot(s) short'). The plan
// (seg-b) only banked what NO protected set held, and its protect set was the WHOLE route protect map incl. every 'cur:legends'
// name (A's papyrus/charcoal, the helper stock: every glory, every potion, the sharks, E's runes...) + a regex that kept every
// glory and every potion. A retry's pack (resumeTopUp C kit + 417 glories + extra pots) had almost nothing bankable. Now B uses
// C's rule: protected = the route protect entries that are NOT the current leg's own carry (other in-progress quests,
// next wear) + what B..E need; then spare glories (fullest kept), anything off the B..E list, surplus prayer
// potions (the fullest B_POTS kept), and only for the must-have kit: held sharks shed to a floor. C's kit is re-fetched at C's
// own bank meeting (seg-c meetMissing: SEG_C_MEET + E's air/law + sharks), so B banks it freely.
// =====================================================================================================
/** C's meeting kit (+ E's Camelot air): fetched again at C's own bank meeting, so B's belt visit may bank it */
export const B_C_LATER = ['rope', 'stafforb', 'waterrune', 'cosmicrune', 'vial_water', '4dose2attack', '4dose2strength', 'airrune'];
export const PRAYER_POT_NAMES = ['4doseprayerrestore', '3doseprayerrestore', '2doseprayerrestore', '1doseprayerrestore'];
/** names B, C, D or E use after B's belt meeting, minus C's kit (C re-fetches it), sharks and prayer potions (counted, not kept
 *  whole); `kit` = B's quest kit names (seg-b SEG_B_RESUPPLY) */
export function bToENeed(kit: string[]): Set<string> {
    const s = new Set<string>([...C_D_E_NEED, ...kit, 'hammer', 'goldbowl_empty', 'book_of_binding', 'soulrune', 'mindrune', 'earthrune', 'lawrune', 'gold_bar', 'viyeldihat']);
    for (const n of [...B_C_LATER, 'shark', ...PRAYER_POT_NAMES]) s.delete(n);
    return s;
}
/** the route protect entries that still bind inside Legends: not the current leg's own carry ('cur:...') */
export function nonCurProtect(entries: Iterable<[string, string]>): Set<string> {
    return new Set([...entries].filter(([, why]) => !why.startsWith('cur:')).map(([n]) => n));
}
/** one-spade: the held slots of `obj` past the first `keep` (seg A drops them). A live pack entered Legends with TWO
 *  spades (the kept tools + a leg's own spade supply); Legends never digs, and every room plan protects 'spade' by
 *  name (the bank helper deposits by name: all copies or none), so the 2nd spade cost B its 2nd prayer potion and C a shark. */
export function extraCopySlots(inv: Array<{ obj: number; slot: number }>, obj: number, keep = 1): number[] {
    return inv.filter(s => s.obj === obj).sort((a, b) => a.slot - b.slot).slice(keep).map(s => s.slot);
}
export interface BRoomIn {
    slots: string[];
    free: number;
    /** slots the visit MUST free for: B's missing quest kit + the fix-417 glory slot */
    must: number;
    /** slots wanted on top (the trip's spare bars + 1 potion): banked for only from steps 1-3, never by shedding food */
    want: number;
    kit: string[];
    protect: Set<string>;
    potsKeep: number;
    sharkFloor: number;
}
export interface BRoomOut { deposit: string[]; freed: number; sharkShed: number; fits: boolean; short: number }
/** what B banks on the belt visit (by name: the bank helper deposits every held stack of a listed name) and how many held
 *  sharks it sheds (eat if hurt, else drop) so that `must` fits; never a B..E name or a protected name */
export function bRoomPlan(i: BRoomIn): BRoomOut {
    const count = (n: string) => i.slots.filter(s => s === n).length;
    const need = bToENeed(i.kit), target = i.must + i.want;
    const deposit: string[] = []; let freed = 0;
    const room = () => i.free + freed;
    if (room() < target) {
        // 1. spare glories: the fullest stays (the way out to the bank and back)
        const held = GLORIES.filter(g => count(g) > 0);
        for (const g of held.slice(1)) if (!i.protect.has(g)) { deposit.push(g); freed += count(g); }
        // 2. off the B..E list, not protected (biggest slot counts first)
        const by = new Map<string, number>();
        for (const s of i.slots) if (!need.has(s) && !GLORIES.includes(s) && !PRAYER_POT_NAMES.includes(s) && s !== 'shark' && !i.protect.has(s)) by.set(s, (by.get(s) ?? 0) + 1);
        for (const [n, k] of [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) { if (room() >= target) break; deposit.push(n); freed += k; }
        // 3. surplus prayer potions: keep the fullest potsKeep; a dose name goes only when every potion of it is surplus
        let surplus = Math.max(0, PRAYER_POT_NAMES.reduce((a, n) => a + count(n), 0) - i.potsKeep);
        for (const n of [...PRAYER_POT_NAMES].reverse()) {
            const k = count(n);
            if (room() >= target || surplus <= 0) break;
            if (k > 0 && k <= surplus && !i.protect.has(n)) { deposit.push(n); freed += k; surplus -= k; }
        }
    }
    // 4. the must-have kit only: held sharks shed down to the floor
    const sharkShed = Math.max(0, Math.min(count('shark') - i.sharkFloor, i.must - room()));
    const total = room() + sharkShed;
    return { deposit, freed, sharkShed, fits: total >= i.must, short: Math.max(0, i.must - total) };
}
