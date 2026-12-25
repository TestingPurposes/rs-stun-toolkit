// NO-ROUTE MEMO. A goal that cannot be reached costs a whole failed search (seconds) on every re-plan:
// FailedPlanMemo (60 s) and LeanBot's ReplanBackoff (3 slow re-plans in 120 s) both sit at the edge of the 160 t EMPTY ROUTE
// hold, so a held no-route goal re-paid the whole search every hold. This memo answers "no route" at once
// for a long-haul (level, start 8x8 zone, destination tile) pair whose real search came back EMPTY and cost >= MIN_MS, for
// TTL_MS (default 10 min). Found routes are never touched: only a failed, expensive, long-haul search is remembered, and a
// hit returns exactly what that search returned ([]). Keyed per planner FUNCTION (a WeakMap): bots that share one injected
// planner share its memo, a per-bot closure gets its own, and a bot that swaps planners never mixes them.
// FB_NOROUTE_MEMO=0. Knobs: FB_NOROUTE_MEMO_TTL_MS (600000), FB_NOROUTE_MEMO_MIN_MS (250), FB_NOROUTE_MEMO_MIN_DIST (40).

export class NoRouteMemo {
    private byFn = new WeakMap<object, Map<string, number>>();
    hits = 0; notes = 0;
    constructor(public ttlMs = 600_000, public minMs = 250, public minDist = 40, private max = 5_000, public now: () => number = () => Date.now()) { }
    static key(level: number, sx: number, sz: number, dx: number, dz: number): string { return `${level},${sx >> 3},${sz >> 3}>${dx},${dz}`; }
    /** true = a real search for this pair (same planner fn) came back empty within the TTL: answer [] without searching */
    blocked(fn: object, key: string): boolean {
        if (this.ttlMs <= 0) return false;
        const m = this.byFn.get(fn); const t = m?.get(key);
        if (t === undefined) return false;
        if (this.now() - t > this.ttlMs) { m!.delete(key); return false; }
        this.hits++; return true;
    }
    /** a real search just came back EMPTY after `ms`: remember it when it was expensive and a long haul. true = noted */
    noteEmpty(fn: object, key: string, ms: number, dist: number): boolean {
        if (this.ttlMs <= 0 || ms < this.minMs || dist <= this.minDist) return false;
        let m = this.byFn.get(fn);
        if (!m) { m = new Map(); this.byFn.set(fn, m); }
        if (m.size >= this.max) m.clear();
        m.set(key, this.now()); this.notes++; return true;
    }
    /** a real search for this pair FOUND a route: forget any no-route answer for it */
    found(fn: object, key: string): void { this.byFn.get(fn)?.delete(key); }
}

/** Pure: the effective toggle for one account: the account's own noRouteMemo over all's; not a boolean = def. */
export function noRouteMemoCfg(control: Record<string, any> | null | undefined, user: string, def: boolean): boolean {
    const a = user.toLowerCase();
    const per = Object.entries(control ?? {}).find(([k]) => k.toLowerCase() === a)?.[1]?.noRouteMemo;
    if (typeof per === 'boolean') return per;
    const all = control?.['all']?.noRouteMemo;
    return typeof all === 'boolean' ? all : def;
}
