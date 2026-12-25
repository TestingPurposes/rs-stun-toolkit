// SCRIPTED MENUS:
// a few gates answer an OPLOC with an npc conversation whose right answer is NOT option 1. The navgrid transport carries
// those answers in its `choose` (transports.json 'karamja-shipyard-in'), but `choose` only applies while that exact
// transport leg runs (LeanBot.mlTransportDialog). The walker's blind door openers (openDoorOnWalk / wedgeDoor /
// an on-foot walker) op the gate's OTHER leaf (grandtree_fencegate_r 2439 @(2945,3042), door-table.ts) outside the
// transport, the base driver answered option 1 ("I'm from the Ministry of Health and Safety." -> the worker refuses),
// the walker re-opened, and the holder looped on the dialog.
// Now every brain answers these menus by their FULL option set wherever the bot stands and whoever opened the menu.
// Matching the whole set (not one regex) keeps it from ever firing on another multi3 (modal 2469 = multi3 is generic).
// Bounded: the ENTRY menu of a conversation is answered at most SCRIPTED_MENU_MAX_ENTRIES times per window; past that
// No imports on purpose: scripted-menus.test.ts runs from a bare checkout.

export interface ScriptedMenu {
    /** the conversation this menu belongs to (several menus share one id) */
    id: string;
    /** every option label of the menu, as the content script writes it (order free) */
    options: readonly string[];
    /** the label to click */
    answer: string;
    /** the conversation's first menu: counted by the loop bound */
    entry?: boolean;
    /** the conversation's LAST menu: its answer starts the crossing settle (ScriptedSettle) */
    final?: boolean;
    cite: string;
}

export const SCRIPTED_MENUS: readonly ScriptedMenu[] = [
    // quest_grandtree.rs2:112-127 [oploc1,_shipyard_gate] (both leaves, category shipyard_gate): %grandtree >=
    // grandtree_released_prison, from the west (coordx(coord) < coordx(loc_coord)) with grandtree_shipyardguard within 5
    // and %mm_main <= mm_started -> @shipyardworker_gate. shipyard_password_check: Ka(1) Lu(2) Min(2) -> open_shipyard_gate
    // (p_teleport loc_coord: inside, either leaf); a wrong word -> "You have no idea!" + npc_retaliate.
    { id: 'karamja-shipyard-gate', entry: true, answer: 'Glough sent me.',
        options: ["I'm from the Ministry of Health and Safety.", 'Glough sent me.', "I'm just looking around."],
        cite: 'quest_grandtree/scripts/shipyardworker.rs2:72 (p_choice3 in label shipyardworker_gate)' },
    { id: 'karamja-shipyard-gate', answer: 'Ka.', options: ['Ka.', 'Ko.', 'Ke.'],
        cite: 'shipyardworker.rs2:83 ($first_val must be 1)' },
    { id: 'karamja-shipyard-gate', answer: 'Lu.', options: ['Lo.', 'Lu.', 'Le.'],
        cite: 'shipyardworker.rs2:117 (shipyard_password_2, $second_val must be 2)' },
    { id: 'karamja-shipyard-gate', answer: 'Min.', options: ['Mon.', 'Min.', 'Men.'], final: true,
        cite: 'shipyardworker.rs2:126,134-139 (shipyard_password_3/check, $third_val must be 2)' },
    // GNOME STRONGHOLD GATE / FEMI : gnome_gate.rs2
    // [oploc1,gnome_areagate] (loc 190 @2459,3383) from the south with %femi_help = 0 and Femi within 6 -> @grandtree_femi_boxes.
    // The base driver's option 1 = "Sorry, I'm a bit busy." sets %femi_help = 1 FOREVER (not transmitted, so no client can
    // see it), and later, with the Grand Tree lumber order, the guard refuses the gate and Femi's cart costs 1,000 gp
    // (femi.rs2:23-45). "OK then." sets %femi_help = 2 = her cart is free. This label pair is unique in the content.
    { id: 'gnome-stronghold-femi', entry: true, answer: 'OK then.', options: ["Sorry, I'm a bit busy.", 'OK then.'],
        cite: 'quest_grandtree/scripts/femi.rs2:83-111 (p_choice2 in label grandtree_femi_boxes; case 2 sets %femi_help = 2)' },
];

/** entry menus answered per id per window before the menu is closed instead (5) */
export const SCRIPTED_MENU_MAX_ENTRIES = Number(process.env.FB_SCRIPTED_MENU_MAX ?? 5);
export const SCRIPTED_MENU_WINDOW = Number(process.env.FB_SCRIPTED_MENU_WINDOW ?? 600);

const norm = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** The scripted menu whose option set is exactly `texts` (every label present), with the 1-based option to click. */
export function scriptedMenuAnswer(texts: readonly string[]): { menu: ScriptedMenu; option: number } | null {
    const got = texts.map(norm);
    if (!got.length || got.some(t => !t)) return null;
    for (const menu of SCRIPTED_MENUS) {
        if (menu.options.length !== got.length) continue;
        const want = menu.options.map(norm);
        if (!want.every(w => got.includes(w)) || !got.every(g => want.includes(g))) continue;
        return { menu, option: got.indexOf(norm(menu.answer)) + 1 };
    }
    return null;
}

/** Labels still arriving (IF_SETTEXT can trail IF_OPENCHAT by a tick): some empty, and every label already here belongs
 *  to one scripted menu. The caller spends the tick instead of falling through to the option-1 default. */
export function scriptedMenuPending(texts: readonly string[]): boolean {
    const got = texts.map(norm);
    const here = got.filter(Boolean);
    if (!here.length || here.length === got.length) return false;
    return SCRIPTED_MENUS.some(m => m.options.length === got.length && here.every(h => m.options.map(norm).includes(h)));
}

/** The loop bound: 'answer' = go on, 'exhausted' = the bound just tripped (log it once), 'blocked' = tripped earlier in
 *  this window (close the menu, do not answer). Only entry menus count; follow-up menus are always answered. */
export class ScriptedMenuGuard {
    private readonly seen = new Map<string, { n: number; since: number }>();
    constructor(private readonly max = SCRIPTED_MENU_MAX_ENTRIES, private readonly window = SCRIPTED_MENU_WINDOW) {}
    enter(id: string, tick: number): 'answer' | 'exhausted' | 'blocked' {
        let e = this.seen.get(id);
        if (!e || tick - e.since > this.window) { e = { n: 0, since: tick }; this.seen.set(id, e); }
        e.n++;
        if (e.n <= this.max) return 'answer';
        return e.n === this.max + 1 ? 'exhausted' : 'blocked';
    }
    count(id: string): number { return this.seen.get(id)?.n ?? 0; }
}

// ---- THE CROSSING SETTLE (live: entry 2 on the way in, entry 3 on the way out) -------------------
// The gate never opens: [label,open_shipyard_gate] (quest_grandtree.rs2:130-135) p_teleports the player onto the leaf
// (from the west, x < 2945) or one tile west of it (from the east), and the password ends with two chat pages ("Min.",
// "Sorry to have kept you.") + if_close + p_delay(3) BEFORE that teleport (shipyardworker.rs2:134-139). So:
//  - a walk or OPLOC sent while one of those pages is open runs clearPendingAction -> closeModal, which drops the
//    suspended script (Player.ts closeModal: PAUSEBUTTON -> activeScript = null): no teleport, the password is lost;
//  - an OPLOC of either leaf AFTER the teleport, from the side we landed on, is a crossing back (the else arm teleports
//    you out; from outside it is the menu again). The blind openers (a foot walker's closed-door-within-2, the stall
//    openers, a stale route's door edge) see a CLOSED gate 0-1 tiles away and op it.
// ScriptedSettle: from the final answer (or any op of a gate leaf) every OPLOC and MOVE is held until we land on the
// other side of the gate's column (or SETTLE ticks after the last chat page, capped at SETTLE_MAX); after a landing every
// op of that gate's leaves is held LAND_GUARD ticks so the walk can carry us away from it. Both bounded.

export interface ScriptedGate {
    /** the conversation id (SCRIPTED_MENUS) */
    id: string;
    level: number;
    /** the leaves' loc ids and tiles */
    locs: readonly number[];
    tiles: readonly { x: number; z: number }[];
    /** the column the crossing teleport moves us across: west side x < crossX, inside x >= crossX */
    crossX: number;
    cite: string;
}

export const SCRIPTED_GATES: readonly ScriptedGate[] = [
    { id: 'karamja-shipyard-gate', level: 0, locs: [2438, 2439], tiles: [{ x: 2945, z: 3041 }, { x: 2945, z: 3042 }], crossX: 2945,
        cite: 'quest_grandtree.rs2:130-135 open_shipyard_gate: p_teleport(loc_coord) from the west, movecoord(loc_coord,-1,0,0) from the east' },
];

/** ticks after the last chat page before a settle that saw no landing gives up: 2 pages + if_close + p_delay(3)=4 t + slack */
export const SCRIPTED_SETTLE_TICKS = Number(process.env.FB_SCRIPTED_SETTLE ?? 8);
/** hard cap of one settle, from its start */
export const SCRIPTED_SETTLE_MAX = Number(process.env.FB_SCRIPTED_SETTLE_MAX ?? 30);
/** after a landing: ops of that gate's leaves held this long (a 4-tick stall opener fires inside it otherwise) */
export const SCRIPTED_LAND_GUARD = Number(process.env.FB_SCRIPTED_LAND_GUARD ?? 25);

export function scriptedGateByLoc(level: number, x: number, z: number, locId: number): ScriptedGate | null {
    return SCRIPTED_GATES.find(g => g.level === level && g.locs.includes(locId) && g.tiles.some(t => t.x === x && t.z === z)) ?? null;
}
export function scriptedGateById(id: string): ScriptedGate | null { return SCRIPTED_GATES.find(g => g.id === id) ?? null; }

type Tile = { x: number; z: number };
export type SettleEvent = { kind: 'landed' | 'timeout'; gate: string; from: Tile; me: Tile; ticks: number } | null;

/** Pure state machine; the bot calls begin() on a final answer / a gate op, tick() once per tick, and asks holdAll() /
 *  holdOp() at its OPLOC and MOVE primitives. */
export class ScriptedSettle {
    private s: { gate: ScriptedGate; from: Tile; start: number; lastPage: number; why: string } | null = null;
    private guard: { gate: ScriptedGate; until: number } | null = null;
    constructor(private readonly settle = SCRIPTED_SETTLE_TICKS, private readonly max = SCRIPTED_SETTLE_MAX,
        private readonly landGuard = SCRIPTED_LAND_GUARD) {}
    begin(gate: ScriptedGate, from: Tile, tick: number, why: string): void {
        this.s = { gate, from: { x: from.x, z: from.z }, start: tick, lastPage: tick, why };
    }
    private side(g: ScriptedGate, t: Tile): number { return t.x < g.crossX ? 0 : 1; }
    /** once per tick: `chatOpen` = a chat page/menu is up (it extends the settle: the teleport comes after the pages) */
    tick(me: Tile, tick: number, chatOpen: boolean): SettleEvent {
        // (a clock that went backwards - a fresh tick counter - never leaves a hold standing)
        if (this.guard && (tick >= this.guard.until || this.guard.until - tick > this.landGuard)) this.guard = null;
        if (this.s && tick < this.s.start) this.s = null;
        const s = this.s;
        if (!s) return null;
        if (chatOpen) s.lastPage = tick;
        if (this.side(s.gate, me) !== this.side(s.gate, s.from) && Math.abs(me.z - s.from.z) <= 2) {
            this.s = null; this.guard = { gate: s.gate, until: tick + this.landGuard };
            return { kind: 'landed', gate: s.gate.id, from: s.from, me, ticks: tick - s.start };
        }
        if (tick - s.lastPage > this.settle || tick - s.start > this.max) {
            this.s = null;
            return { kind: 'timeout', gate: s.gate.id, from: s.from, me, ticks: tick - s.start };
        }
        return null;
    }
    /** a crossing is in flight: no OPLOC, no MOVE */
    holdAll(): boolean { return this.s !== null; }
    /** this OPLOC must not go out now (settling, or a leaf of the gate we just landed through) */
    holdOp(level: number, x: number, z: number, locId: number, tick: number): boolean {
        if (this.s) return true;
        const g = this.guard;
        return !!g && tick < g.until && g.gate.level === level && g.gate.locs.includes(locId) && g.gate.tiles.some(t => t.x === x && t.z === z);
    }
    settling(): string | null { return this.s ? `${this.s.gate.id} (${this.s.why})` : null; }
    guardUntil(): number { return this.guard?.until ?? -1; }
}
