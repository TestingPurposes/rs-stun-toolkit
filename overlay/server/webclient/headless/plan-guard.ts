// plan-guard.ts: keeps slow path searches from freezing the packet loop.
// planRoute is SYNCHRONOUS and runs in the packet loop. A search that FAILS is the worst case: it
// exhausts maxExpansions on every arrive rung before giving up. Measured:
//     Falador bank -> Entrana          3 x planRoute(600k) = 2,960 ms -> null   (raw findLongPath: 26 ms)
//     Draynor  -> Brimhaven surface 3 x planRoute(600k) = 2,415 ms -> null   (raw: 52 ms)
//     Ardougne bank -> volcano rim      3 x planRoute(600k) = 2,075 ms -> null   (raw: 47 ms)
// and those four failed searches grew the heap 392 -> 853 MB (RSS 1.46 -> 2.5 GB). The planner never cached a
// failure ("one transient failure poisons the exact start tile forever"), so every re-plan paid it again: a walker
// re-planning on each wedge, a bot stepping one tile and re-planning from the NEW start tile, several bots at once.
// A dozen of those back-to-back is a 30 s stall.
//
// The memo: after navgrid fails (start zone, dest) the next calls for the same pair skip navgrid for `ttlMs` and go
// straight to the planner's raw fallback (which is what they reached after the 2-3 s anyway). Keyed on the 8x8 start
// ZONE, not the exact tile, so a bot that walks on keeps the benefit. TTL'd, so it can never poison a pair for good.
export class FailedPlanMemo {
    private m = new Map<string, number>();
    constructor(private ttlMs = 60_000, private max = 5_000, private now: () => number = () => Date.now()) { }
    static key(level: number, sx: number, sz: number, dx: number, dz: number): string { return `${level},${sx >> 3},${sz >> 3}>${dx},${dz}`; }
    /** true = navgrid failed for this pair within the TTL: skip it */
    failed(key: string): boolean {
        if (this.ttlMs <= 0) return false;
        const t = this.m.get(key);
        if (t === undefined) return false;
        if (this.now() - t > this.ttlMs) { this.m.delete(key); return false; }
        return true;
    }
    note(key: string): void {
        if (this.ttlMs <= 0) return;
        if (this.m.size >= this.max) this.m.clear();
        this.m.set(key, this.now());
    }
    get size(): number { return this.m.size; }
}

// ROUTE SUFFIX MEMO (live, Taverley -> (2738,3560)): a long haul that SUCCEEDS but costs
// 0.5-2.3 s (525 waypoints) was re-planned from every tile the bot wedged or stalled
// on, and the exact-start-tile routeCache can never hit for that (a bot that walked 3 tiles has a new key). A re-plan from a
// tile ON the last route to the same destination is answered with that route's SUFFIX: navgrid's costs are static (roads,
// clearance, danger circles), so the suffix of an optimal route is an optimal route from that tile - same answer, ~0 ms.
// Exact tile match only (a neighbour can be across a fence edge). Process-wide (any bot on the route benefits), TTL'd,
// bounded by points (oldest out). MC_ROUTE_SUFFIX_TTL_MS=0 = off.
export class RouteSuffixMemo {
    private m = new Map<string, { wps: { x: number; z: number }[]; at: number }>();
    private pts = 0;
    hits = 0; misses = 0;
    constructor(private ttlMs = 120_000, private maxPoints = 200_000, private now: () => number = () => Date.now()) { }
    static key(level: number, dx: number, dz: number): string { return `${level}>${dx},${dz}`; }
    put(key: string, wps: { x: number; z: number }[]): void {
        if (this.ttlMs <= 0 || wps.length < 2 || wps.length > this.maxPoints) return;
        const old = this.m.get(key); if (old) { this.pts -= old.wps.length; this.m.delete(key); }
        this.m.set(key, { wps, at: this.now() }); this.pts += wps.length;
        for (const [k, v] of this.m) { if (this.pts <= this.maxPoints) break; this.m.delete(k); this.pts -= v.wps.length; }
    }
    /** the remembered route from (sx,sz) on (starting AT that tile, like a fresh plan), or null */
    get(key: string, sx: number, sz: number): { x: number; z: number }[] | null {
        if (this.ttlMs <= 0) return null;
        const e = this.m.get(key);
        if (!e) { this.misses++; return null; }
        if (this.now() - e.at > this.ttlMs) { this.m.delete(key); this.pts -= e.wps.length; this.misses++; return null; }
        // the LAST occurrence: a route never revisits a tile, but be safe and take the furthest-along one
        for (let i = e.wps.length - 2; i >= 0; i--) {
            const w = e.wps[i]!;
            if (w.x === sx && w.z === sz) { this.hits++; return e.wps.slice(i); }
        }
        this.misses++;
        return null;
    }
    get size(): number { return this.m.size; }
    get points(): number { return this.pts; }
}

// REPLAN BACKOFF, per bot and destination (the same slow long haul is not re-planned every few ticks;
// only an EXPENSIVE one (>= minMs) is a strike - a cheap re-plan (a suffix-memo hit, a short leg) costs the loop nothing and
// the unwedge ladder (re-plan, door, sidestep) must keep its rungs. `n` strikes within `windowMs` BLOCK the destination for
// this bot for baseMs, doubling per block of the same destination (cap maxMs): no re-plans on the event loop meanwhile, and
export class ReplanBackoff {
    private dest = ''; private hits: number[] = [];
    private blocksBy = new Map<string, number>();   // blocks per destination (the exponent survives a bank trip in between)
    blockedUntil = 0;
    constructor(private n = 3, private windowMs = 120_000, private baseMs = 30_000, private maxMs = 600_000,
        private minMs = 250, private now: () => number = () => Date.now()) { }
    private get blocks(): number { return this.blocksBy.get(this.dest) ?? 0; }
    private set blocks(v: number) { if (this.blocksBy.size >= 64 && !this.blocksBy.has(this.dest)) this.blocksBy.clear(); this.blocksBy.set(this.dest, v); }
    private use(dest: string): void { if (dest !== this.dest) { this.dest = dest; this.hits = []; this.blockedUntil = 0; } }
    /** a wedge/stall re-plan toward `dest` cost `ms`. Returns the new block length in ms when this note trips it, else 0. */
    note(dest: string, ms: number): number {
        if (this.n <= 0) return 0;
        this.use(dest);
        if (ms < this.minMs) return 0;
        const t = this.now();
        this.hits = this.hits.filter(at => t - at <= this.windowMs);
        this.hits.push(t);
        if (this.hits.length < this.n) return 0;
        const len = Math.min(this.maxMs, this.baseMs * 2 ** this.blocks);
        this.blocks++; this.hits = []; this.blockedUntil = t + len;
        return len;
    }
    /** true = no re-plans toward `dest` right now */
    blocked(dest: string): boolean { return dest === this.dest && this.now() < this.blockedUntil; }
    /** ms left on the block for `dest` (0 = not blocked) */
    remaining(dest: string): number { return dest === this.dest ? Math.max(0, this.blockedUntil - this.now()) : 0; }
    get blockCount(): number { return this.blocks; }
    /** ARRIVED at `dest`: the route works, forget its strikes and its exponent */
    arrived(dest: string): void { this.blocksBy.delete(dest); if (dest === this.dest) { this.dest = ''; this.hits = []; this.blockedUntil = 0; } }
}

// MULTI-LEVEL PLAN GUARD : a brain's
// multi-level planner (planMultiLevel with LB_PLAN_OPTS: closed doors, toll cut, v3 cuts + faces, travel network) ran
// outside every timer. This wraps an injected multiLevelPlanFn: every call is timed into `stats` (SLOW PLAN lines name the
// pair), and a NULL answer is remembered for `memo`'s TTL keyed on the EXACT start tile + goal + the call's options, so the
// same question from the same tile is not searched again (a parked / wedged bot asks it every trip). Exact tile only: a
// plan that succeeds today can never be answered from the memo. MC_ML_FAIL_TTL_MS=0 = no memo (timing stays).
export type MlPlanFn = (from: { level: number; x: number; z: number }, to: { level: number; x: number; z: number }, o?: any) => any[] | null;
export function guardMlPlanner(fn: MlPlanFn, memo: FailedPlanMemo, stats: PlanStats, tag = 'ML'): MlPlanFn {
    return (from, to, o) => {
        const key = `${from.level},${from.x},${from.z}>${to.level},${to.x},${to.z}|${optsSig(o)}`;
        if (memo.failed(key)) { stats.skipped++; return null; }
        const t0 = performance.now();
        let r: any[] | null = null;
        try { r = fn(from, to, o); return r; }
        finally {
            const ms = performance.now() - t0;
            if (!r || !r.length) { memo.note(key); stats.navFails++; }
            stats.record(ms, `${tag} L${from.level}(${from.x},${from.z})->L${to.level}(${to.x},${to.z})${r && r.length ? '' : ' NULL'}`);
        }
    };
}
/** a stable signature of a multi-level call's options (transport/teleport caps, closed doors) for the failed-plan key */
export function optsSig(o: any): string {
    if (!o) return '';
    const norm = (v: any): any => Array.isArray(v) ? [...v].sort().map(norm) : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v).sort().map(k => [k, norm(v[k])])) : v;
    try { return JSON.stringify(norm(o)); } catch { return String(Math.random()); }
}

export class PlanStats {
    calls = 0; navFails = 0; skipped = 0; reused = 0; slow = 0; totalMs = 0; worstMs = 0; worstWhat = '';
    private said = new Map<string, number>();
    constructor(private slowMs = 1_000, private log: (s: string) => void = s => console.error(s)) { }
    record(ms: number, what: string): void {
        this.calls++; this.totalMs += ms;
        if (ms > this.worstMs) { this.worstMs = ms; this.worstWhat = what; }
        if (ms < this.slowMs) return;
        this.slow++;
        const at = this.said.get(what) ?? 0;
        if (Date.now() - at > 60_000) { if (this.said.size > 500) this.said.clear(); this.said.set(what, Date.now()); this.log(`⛔ SLOW PLAN ${Math.round(ms)} ms ${what} (synchronous, in the packet loop)`); }
    }
    take(): string {
        const s = `plans=${this.calls} navFail=${this.navFails} navSkip=${this.skipped} reused=${this.reused} slow>=${this.slowMs}ms=${this.slow} planMs=${Math.round(this.totalMs)} worst=${Math.round(this.worstMs)}ms${this.worstWhat ? ` ${this.worstWhat}` : ''}`;
        this.calls = 0; this.navFails = 0; this.skipped = 0; this.reused = 0; this.slow = 0; this.totalMs = 0; this.worstMs = 0; this.worstWhat = '';
        return s;
    }
}

export class ReachMemo {
    private m = new Map<string, { ok: boolean; at: number }>();
    hits = 0; misses = 0;
    constructor(private ttlMs = 600_000, private max = 4_000, private now: () => number = () => Date.now()) { }
    /** answer from the memo, or run `search` (true = reachable) and remember its answer. A throw is never remembered. */
    get(target: { level?: number; x?: number; z?: number }, caps: unknown, search: () => boolean): boolean {
        if (this.ttlMs <= 0) return search();
        const key = `${target.level ?? 0},${target.x},${target.z}|${optsSig(caps)}`;
        const t = this.now(), e = this.m.get(key);
        if (e && t - e.at < this.ttlMs) { this.hits++; return e.ok; }
        this.misses++;
        const ok = search();
        if (this.m.size >= this.max) this.m.clear();
        this.m.set(key, { ok, at: t });
        return ok;
    }
    get size(): number { return this.m.size; }
    take(): string { const s = `reachMemo=${this.hits}/${this.misses}/${this.m.size}`; this.hits = 0; this.misses = 0; return s; }
}

// ---- COMBAT PLAN GATE: no uncached plan in combat -------------------------------------
// ⛔ WHY: brain() runs synchronously on every PLAYER_INFO (leanbot.ts PLAYER_INFO case), so a 2-3 s plan freezes EVERY bot
// (auto-retaliating, never eating) until the no-response logout. Live: a 60+ tile escape plan 2.3-3.2 s, a
// failed leanbot lazy plan 3 arrives x 600k expansions = 2-3 s (FailedPlanMemo numbers above).
// Switches are read PER CALL (process.env).
const envNum = (k: string, d: number): number => { const v = process.env[k]; const n = v === undefined || v === '' ? d : Number(v); return Number.isFinite(n) ? n : d; };
/** LB_COMBAT_PLAN_BLOCK (default 1): while in combat an UNCACHED plan does not run; 0 = off (the old behaviour) */
export const combatPlanBlockOn = (): boolean => process.env.LB_COMBAT_PLAN_BLOCK !== '0';
/** LB_COMBAT_PLAN_HOLD_T (default 50 ticks): a bot blocked this long in one combat gets ONE real plan (a monster that never
 *  stops hitting must not pin a bot to local legs forever); then the hold clock restarts. 0 = never release. */
export const combatPlanHoldT = (): number => Math.max(0, envNum('LB_COMBAT_PLAN_HOLD_T', 50));
/** LB_COMBAT_LOCAL_R (default 10): the cheap local leg a blocked plan walks instead (the rsmod pathfinder to a point this
 *  many tiles along the straight line toward the goal: a bounded search, ~ms) */
export const combatLocalR = (): number => Math.max(2, Math.min(30, envNum('LB_COMBAT_LOCAL_R', 10)));
/** LOW HP = A REAL PLAN (a restock walk in combat that takes straight-line local legs can wedge at a door
 *  and die there). LB_COMBAT_PLAN_LOWHP_FRAC (default 0.6; 0 = off): in combat
 *  below this fraction of max hp the uncached real plan runs at once instead of the local leg, at most one per
 *  LB_COMBAT_PLAN_LOWHP_GAP_T (default 5) ticks (a failing 2-3 s plan must not run every tick).
 *  ⛔ It is a PLAN gate, not a trigger: planGated() is asked only where an uncached plan would run, so a bot walking an existing
 *  route never consults it. */
export const combatLowHpFrac = (): number => Math.max(0, Math.min(1, envNum('LB_COMBAT_PLAN_LOWHP_FRAC', 0.6)));
export const combatLowHpGapT = (): number => Math.max(1, envNum('LB_COMBAT_PLAN_LOWHP_GAP_T', 5));
/** true = the low-hp rule grants a real plan this tick (pure; hp/maxHp < 0 = unknown -> no) */
export function lowHpPlanUngate(v: { hp: number; maxHp: number; tick: number; lastGrant: number }, frac = combatLowHpFrac(), gapT = combatLowHpGapT()): boolean {
    if (frac <= 0 || v.hp < 0 || v.maxHp <= 0 || v.hp >= v.maxHp * frac) return false;
    return v.lastGrant === v.tick || v.tick - v.lastGrant >= gapT;
}
/** LB_BACKLOG_REFLEX (default 1): when a catch-up burst (socket backlog) has drained, eat / pray on the freshest hp before
 *  the next brain tick; 0 = off */
export const backlogReflexOn = (): boolean => process.env.LB_BACKLOG_REFLEX !== '0';
/** the 16-tick combat block of ~combat_preventlogout (login_logout/logout.rs2:28-29: p_preventlogout(..., 16)), refreshed by
 *  every hit (skill_combat/scripts/player/auto_retaliate.rs2: playerhit_n_retaliate / pvp_retaliate call it first) */
export const COMBAT_BLOCK_T = 16;
/** a straight-line point at most r tiles (chebyshev) from (sx,sz) toward (dx,dz) */
export function towardPoint(sx: number, sz: number, dx: number, dz: number, r: number): { x: number; z: number } {
    const ddx = dx - sx, ddz = dz - sz, d = Math.max(Math.abs(ddx), Math.abs(ddz));
    if (d <= r) return { x: dx, z: dz };
    return { x: sx + Math.round(ddx * r / d), z: sz + Math.round(ddz * r / d) };
}
/** a planner fn may carry `peek`: the CACHED answer for the same question, or null (never searches) */
export type PeekFn = (level: number, sx: number, sz: number, dx: number, dz: number) => { x: number; z: number }[] | null;

