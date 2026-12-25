// side-modal-guard.ts — close a SIDE window one tick BEFORE a tab-component op (needed since a 2026 change upstream).
//
// THE SERVER RULE (engine Player.isComponentVisible after abaea2dd):
//   visible = com.rootLayer is modalMain / modalChat / modalSide / modalTutorial
//             || (!(modalState & SIDE) && com.rootLayer in player.tabs)
// So while a SIDE modal is up (bank_main+bank_side, shop_template+shop_template_side, trademain/tradeconfirm+tradeside,
// duel windows+duel_side, party_drop_chest+side, our GE) every packet that names a TAB component is dropped SILENTLY:
// IF_BUTTON on a tab com (prayer, spells, combat style, run toggle, LOGOUT 2458), INV_BUTTON on worn items, and every
// OPHELD*/OP*U/OP*T whose com is inventory:inv 3214 or a magic-tab spell. Window components (bank/shop/trade inventories,
// bank_main buttons, shop stock) stay visible and must pass through untouched.
//
// THE TIMING RULE: CLOSE_MODAL only sets `requestModalClose`; the engine applies it in processQueues AFTER every packet of
// that tick was decoded. A CLOSE_MODAL and a tab op in the same tick => the op is still dropped. So: send CLOSE_MODAL, hold
// the op, and release it once the server's IF_CLOSE arrives (written by closeModal() in the same server tick, so anything
// sent after it lands >= 1 tick later). Fallback: no IF_CLOSE within STALE_TICKS => our open flag was stale; release anyway.
//
// COST WHEN NO SIDE WINDOW IS OPEN: one boolean test + one array-length test per op.
import TAB_TABLE from './data/tab-components.289.json';

const RUNS = (TAB_TABLE as unknown as { runs: readonly (readonly [number, number])[] }).runs;

/** Is `com` rooted in a sidebar tab interface (rev 289 interface.pack; see data/extract-tab-components.ts)? */
export function isTabComponent(com: number): boolean {
    let lo = 0, hi = RUNS.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const r = RUNS[mid]!;
        if (com < r[0]) hi = mid - 1; else if (com > r[1]) lo = mid + 1; else return true;
    }
    return false;
}

/** trademain 3323 / tradeconfirm 3443 / duel_select_type 6575 / duel_confirm 6412: closing these DECLINES the trade/duel. */
export const PROTECTED_SIDE_MODALS: ReadonlySet<number> = new Set([3323, 3443, 6575, 6412]);

export type GateResult = 'now' | 'deferred';

interface Pending { write: (late: boolean) => void; what: string; tick: number; key?: string }

export interface SideModalGuardHost {
    /** write CLOSE_MODAL into the outbound buffer (whole packet) */
    sendClose(): void;
    /** current client tick (PLAYER_INFO count) */
    tick(): number;
    log(line: string): void;
}

export class SideModalGuard {
    static STALE_TICKS = 3;   // close sent, no IF_CLOSE after this many ticks => treat the open flag as stale and release
    static HOLD_TTL = 10;     // a held op older than this many ticks is dropped (the moment it was meant for has passed)

    /** true between IF_OPENMAIN_SIDE / IF_OPENSIDE and IF_CLOSE / IF_OPENMAIN (the server's ModalState.SIDE) */
    open = false;
    /** the main modal id that came with the side window (-1 for IF_OPENSIDE alone) */
    modal = -1;
    private closeSentTick = -1;
    private q: Pending[] = [];
    /** counters for the status line / tests */
    fired = 0; released = 0; expired = 0; staleReleases = 0;

    constructor(private readonly host: SideModalGuardHost) {}

    onOpenSide(modal: number): void { this.open = true; this.modal = modal; this.closeSentTick = -1; }
    /** IF_CLOSE (or IF_OPENMAIN, which the engine always precedes with IF_CLOSE when SIDE was set) */
    onClose(): void { this.open = false; this.modal = -1; this.closeSentTick = -1; }

    pending(): number { return this.q.length; }

    /**
     * Send `write` now if it cannot be dropped by the side-window rule; else close the window (once) and hold `write` until
     * the server confirms the close. `coms` = every component id the packet names (inventory 3214, spell com, button com).
     * `write(late)`: late=true on a held release - re-resolve anything that may have moved (inventory slot).
     * `key` de-duplicates a re-pressed op (logout presses every 1.2 s). `force` closes even a trade/duel window (logout).
     */
    gate(coms: number | readonly number[], write: (late: boolean) => void, what: string, opts: { key?: string; force?: boolean } = {}): GateResult {
        if (!this.open) {
            if (this.q.length > 0) this.drain();
            write(false);
            return 'now';
        }
        if (typeof coms === 'number' ? !isTabComponent(coms) : !coms.some(isTabComponent)) { write(false); return 'now'; }
        const t = this.host.tick();
        if (opts.key !== undefined) this.q = this.q.filter(p => p.key !== opts.key);
        this.q.push({ write, what, tick: t, key: opts.key });
        this.fired++;
        const prot = PROTECTED_SIDE_MODALS.has(this.modal) && !opts.force;
        if (!prot && this.closeSentTick < 0) {
            this.host.sendClose();
            this.closeSentTick = t;
        }
        this.host.log(`side-modal guard #${this.fired}: ${what} held while side window ${this.modal} is open` +
            (prot ? ' (trade/duel window: NOT closing it; op waits for it to end)' : ` -> CLOSE_MODAL sent t${this.closeSentTick}, op released on IF_CLOSE`));
        return 'deferred';
    }

    /** once per PLAYER_INFO, before brain(): release, re-close or expire held ops */
    onTick(): void {
        if (this.q.length === 0) return;
        const t = this.host.tick();
        if (this.open && this.closeSentTick >= 0 && t - this.closeSentTick >= SideModalGuard.STALE_TICKS) {
            this.staleReleases++;
            this.host.log(`side-modal guard: no IF_CLOSE ${t - this.closeSentTick} ticks after CLOSE_MODAL for window ${this.modal} - flag treated as stale, releasing ${this.q.length} op(s)`);
            this.onClose();
        }
        if (!this.open) { this.drain(); return; }
        const keep: Pending[] = [];
        for (const p of this.q) {
            if (t - p.tick > SideModalGuard.HOLD_TTL) { this.expired++; this.host.log(`side-modal guard: dropped ${p.what} (held ${t - p.tick} ticks, window ${this.modal} still open)`); }
            else keep.push(p);
        }
        this.q = keep;
    }

    private drain(): void {
        const q = this.q; this.q = [];
        for (const p of q) { this.released++; p.write(true); }
        if (q.length > 0) this.host.log(`side-modal guard: released ${q.map(p => p.what).join(', ')} t${this.host.tick()} (held ${this.host.tick() - q[0]!.tick} t)`);
    }
}
