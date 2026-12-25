// =====================================================================================================
// legs/legends/belt-room.ts — segment C's belt meeting: make room in the pack for the C kit (pure: no engine, no route imports)
// =====================================================================================================
// Seen: 'helper kit at the belt: FAILED; pack 28/28 sharks 6-8 pots 5' (once right after 'no walk
// route to {2816,2944}' and a mid-quest bank trip). The kit (stafforb, water x30, cosmic x3, vial; the rope for the winch) never
// fitted: the pack was full of food and potions, and the meeting only compared free slots (helper) or banked items off the
// C/D/E list (bank helper, c-room.ts); a sharks/potions surplus was never shed and meetMissing() kept asking the sharks back
// to 6 and the prayer potions to 3. The short-kit retry goes to the same meeting, so it hit the same wall.
// Now, before the meeting: (1) the food/potion ASK is cut to a floor (free), (2) known junk is dropped, (3) held sharks above
// the floor are eaten (hurt) or dropped, (4) held prayer potions above a dose floor are dropped (lowest dose first), (5) the super attack/strength ask goes. Quest items, C_PRECIOUS, the route protect set (other quests,
// next wear) and the keep list are never candidates: only the names listed here can be shed. Still short -> the
// caller logs 'belt: no room for kit: need N, free M' and fails fast. After a failed meeting the retry asks for the critical
// kit only (CRIT) and sheds for that. LG_BELT_ROOM=0 reverts.
import { cRoomPlan } from './c-room.js';
export type Item = { name: string; n: number };

/** the C kit the gate/winch/herbs cannot do without (seg-c's `crit` check after the meeting) */
export const CRIT = ['stafforb', 'waterrune', 'cosmicrune', 'vial_water', 'rope'];
export const PRAY_DOSES: Record<string, number> = { '4doseprayerrestore': 4, '3doseprayerrestore': 3, '2doseprayerrestore': 2, '1doseprayerrestore': 1 };
export const BOOSTS = ['4dose2attack', '4dose2strength'];
/** held items with no Legends use that may be DROPPED for room: no-drop.ts TRUE_JUNK_RE shape + the spent belt logs (seg-c
 *  also runs no-drop.ts legendsDropPlan on each: never gear, route-taken-off, carried or unknown items). vial_empty is C's. */
export const beltJunkName = (n: string) => n === 'logs' || (n !== 'vial_empty' && /^(bones|big_bones|bat_bones|burnt_bones|wolf_bones|ashes|jug_empty|burnt_\w+|\w+_burnt|burntmeat|burnt)$/.test(n));
/** sharks kept (A-D eat ~1-2 at route stats, legends-quest.md lgb1) / prayer doses kept (C ~3 + D ~5 doses) */
export const BELT_SHARK_FLOOR = Number(process.env.LG_BELT_SHARK_FLOOR ?? 4);
export const BELT_POT_DOSES = Number(process.env.LG_BELT_POT_DOSES ?? 8);

/** slots `want` takes in this pack: a stackable (rune, coins) already held = 0, else 1 per stack / n per item */
export function slotsOf(want: Item[], held: (n: string) => number): number {
    return want.reduce((a, i) => a + (i.n <= 0 ? 0 : /rune$|^coins$/.test(i.name) ? (held(i.name) > 0 ? 0 : 1) : i.n), 0);
}

export type Shed = { name: string; how: 'drop' | 'eat' };
export interface BeltRoomIn {
    /** pack slots by name (one entry per slot) */
    slots: string[];
    free: number;
    /** the meeting ask (shortfall, as seg-c meetMissing gives it) */
    want: Item[];
    /** slots on top of the kit (the bank helper's fix-417 glory) */
    extraSlots: number;
    /** names never shed (C_PRECIOUS + route protect + keep list) */
    protect: Set<string>;
    /** hp down 20+: a shed shark is eaten, not dropped */
    hurt: boolean;
    sharkFloor?: number;
    potDoses?: number;
    /** retry: ask only for CRIT (every food/potion/boost ask dropped) */
    critOnly?: boolean;
    /** slots the bank helper frees at the bank (c-room.ts cRoomPlan deposit): counted as free here */
    credit?: number;
    /** droppable junk (default beltJunkName; seg-c adds the no-drop.ts rules) */
    isJunk?: (n: string) => boolean;
}
export interface BeltRoomOut { want: Item[]; shed: Shed[]; need: number; free: number; fits: boolean; short: number; askCut: string[] }

/** what to ask for and what to shed so the C kit fits; `free`/`need` are after the shed */
export function beltRoomPlan(i: BeltRoomIn): BeltRoomOut {
    const held = new Map<string, number>(); for (const s of i.slots) held.set(s, (held.get(s) ?? 0) + 1);
    const count = (n: string) => held.get(n) ?? 0;
    const sharkFloor = i.sharkFloor ?? BELT_SHARK_FLOOR, potDoses = i.potDoses ?? BELT_POT_DOSES;
    let want = i.want.filter(w => w.n > 0).map(w => ({ ...w }));
    if (i.critOnly) want = want.filter(w => CRIT.includes(w.name));
    const askCut: string[] = [];
    const shed: Shed[] = [];
    let free = i.free;
    const credit = i.credit ?? 0;
    const need = () => slotsOf(want, count) + i.extraSlots;
    const short = () => free + credit < need();
    const ok = (n: string) => !i.protect.has(n) || n === 'shark' || n in PRAY_DOSES;   // food/potions: counted, not kept whole
    if (!short()) return { want, shed, need: need(), free, fits: true, short: 0, askCut };
    // 1. the asks, one unit at a time, sharks first, never below the floors (nothing is lost)
    const heldDoses = () => Object.entries(PRAY_DOSES).reduce((a, [n, d]) => a + d * count(n), 0);
    const cut = (name: string, floorOk: (w: Item) => boolean) => {
        const w = want.find(x => x.name === name); let k = 0;
        while (w && w.n > 0 && short() && floorOk(w)) { w.n--; k++; }
        if (k) askCut.push(`${name} -${k}`);
    };
    cut('shark', w => count('shark') + w.n - 1 >= sharkFloor);
    cut('4doseprayerrestore', w => heldDoses() + 4 * (w.n - 1) >= potDoses);
    want = want.filter(w => w.n > 0);
    // 2. junk (allowlist only)
    const isJunk = i.isJunk ?? beltJunkName;
    for (const n of [...held.keys()].filter(n => isJunk(n) && ok(n))) while (short() && count(n) > 0) { shed.push({ name: n, how: 'drop' }); held.set(n, count(n) - 1); free++; }
    // 3. held sharks above the floor (eaten when hurt)
    while (short() && count('shark') > sharkFloor && ok('shark')) { shed.push({ name: 'shark', how: i.hurt ? 'eat' : 'drop' }); held.set('shark', count('shark') - 1); free++; }
    // 4. held prayer potions above the dose floor, lowest dose first (dropped: a drink keeps the slot, the vial stays)
    for (const n of Object.keys(PRAY_DOSES).reverse()) {
        while (short() && count(n) > 0 && heldDoses() - PRAY_DOSES[n]! >= potDoses) { shed.push({ name: n, how: 'drop' }); held.set(n, count(n) - 1); free++; }
    }
    // 5. D's boost asks (super attack / strength)
    for (const b of BOOSTS) { const w = want.find(x => x.name === b); if (w && short()) { askCut.push(`${b} -${w.n}`); w.n = 0; } }
    want = want.filter(w => w.n > 0);
    const n2 = need();
    return { want, shed, need: n2, free, fits: free + credit >= n2, short: Math.max(0, n2 - free - credit), askCut };
}

// ---- the meeting side (engine-free: seg-c passes the pack/helper ops; belt-room.test.ts passes a stub) -------------------
export interface BeltIO {
    slots(): string[];
    free(): number;
    /** eat or drop one of `s.name`; resolves when the slot is gone (or gave up) */
    shed(s: Shed): Promise<void>;
    log(s: string): void;
}
export interface BeltOpts { extraSlots: number; protect: Set<string>; hurt: boolean; critOnly: boolean; label: string; credit?: number; isJunk?: (n: string) => boolean }
/** plan + shed + log; returns the plan (its `want` is what to ask the helper for) */
export async function makeRoom(io: BeltIO, want: Item[], o: BeltOpts): Promise<BeltRoomOut> {
    const free0 = io.free();
    const plan = beltRoomPlan({ slots: io.slots(), free: free0, want, extraSlots: o.extraSlots, protect: o.protect, hurt: o.hurt, critOnly: o.critOnly, credit: o.credit, isJunk: o.isJunk });
    if (plan.shed.length || plan.askCut.length || !plan.fits)
        io.log(`belt room (${o.label}): free ${free0} -> ${plan.free}${o.credit ? ` + ${o.credit} banked` : ''}, need ${plan.need}; ask cut ${plan.askCut.join(',') || '-'}; shed ${plan.shed.map(s => `${s.name}(${s.how})`).join(',') || '-'}${plan.fits ? '' : ` SHORT ${plan.short}`}`);
    for (const s of plan.shed) await io.shed(s);
    return plan;
}
export const noRoomMsg = (need: number, free: number) => `belt: no room for kit: need ${need}, free ${free}`;
export interface RoomFor { want: Item[]; deposit: string[]; freed: number; need: number; fits: boolean; short: number }
/** room for `want`: with the BANK as the helper (`bankProtect` given) bank first (c-room.ts cRoomPlan: spare glories +
 *  items off the C/D/E list, lossless), then shed only for the slots still short; helper mode sheds at once */
export async function roomFor(io: BeltIO, want: Item[], o: BeltOpts & { bankProtect?: Set<string>; mustBank?: string[] }): Promise<RoomFor> {
    let w = (o.critOnly ? want.filter(x => CRIT.includes(x.name)) : want).filter(x => x.n > 0);
    let deposit: string[] = [], freed = 0;
    if (o.bankProtect) {
        const free0 = io.free();
        const p = cRoomPlan({ slots: io.slots(), free: free0, want: w, protect: o.bankProtect, extraSlots: o.extraSlots, mustBank: o.mustBank });
        deposit = p.deposit; freed = p.freed; w = p.want;
        io.log(`C+D kit room (${o.label}): free ${free0} need ${p.need} (extra ${o.extraSlots}): banking ${deposit.join(',') || '-'} (+${freed}), sharks -${p.sharkCut} -> ${p.fits ? 'fits' : `SHORT ${p.short}`}`);
        if (p.fits) return { want: w, deposit, freed, need: p.need, fits: true, short: 0 };
    }
    // never shed what the bank visit deposits anyway (its slots are already counted in `freed`)
    const bp = await makeRoom(io, w, { ...o, protect: new Set([...o.protect, ...deposit]), credit: freed });
    return { want: bp.want, deposit, freed, need: bp.need, fits: bp.fits, short: bp.short };
}
/** after a failed meeting: room for the critical kit only, then ONE more meeting. `noRoom` > 0 = the slots that kit needs and
 *  still do not fit (meet not called; the caller fails with noRoomMsg). */
export async function critRetry(io: BeltIO, critMissing: () => Item[], meet: (want: Item[], deposit: string[], label: string) => Promise<boolean>, o: Omit<BeltOpts, 'critOnly' | 'label'> & { bankProtect?: Set<string> }): Promise<{ ok: boolean; noRoom: number; want: Item[]; short: number }> {
    const miss = critMissing();
    if (!miss.length) return { ok: true, noRoom: 0, want: [], short: 0 };
    const r = await roomFor(io, miss, { ...o, critOnly: true, label: 'kit retry' });
    if (!r.fits) { io.log(noRoomMsg(r.need, io.free())); return { ok: false, noRoom: r.need, want: r.want, short: r.short }; }
    await meet(r.want, r.deposit, 'legends C belt (room retry)');
    return { ok: critMissing().length === 0, noRoom: 0, want: r.want, short: 0 };
}
