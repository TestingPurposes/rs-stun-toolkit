// stall-splice.ts: re-route only the stalled stretch of a long leg. Seen (White Wolf Mountain ->
// multi-level leg STALL re-plan (leanbot.ts doTravel, the `this.mlGoal && this.mlPlan` branch, dEndStall > 8): it re-plans the
// tile to the leg end 450+ tiles away. From (2934,3320) west, the White Wolf Mountain danger circles (route-danger.ts
// WWM_DANGER, 27 x cost 1500) make A* flood most of Asgarnia before it pays the detour: 0.5-2.4 s per plan on 
// (~390k expansions), ~2x on the live bot, more under load. The exact-tile routeCache and the suffix memo cannot hit: each stall
// tile is new and the leg being walked came from planMultiLevel (rsmod findLongPath), not navgrid.
// The splice re-routes only the stalled stretch instead: the engine pathfinder (rsmod, under the same npc-tile masks, guarded
// by guardRaw so it never cuts into a danger circle) from the bot to the leg path AHEAD tiles further on, then the leg's own
// path unchanged from there. A splice that does not END ON the target tile is refused (a 1-short end + an unchecked last hop
// could step through a wall: the castle-pocket trap) and the old full
// re-plan runs; after SPLICE_MAX splices within 8 tiles of each other the full re-plan runs too (a real wall, not a blocker).
// env FB_STALL_SPLICE=0. Knobs: FB_STALL_SPLICE_AHEAD (40 path tiles), FB_STALL_SPLICE_MAX (3).

export type XZ = { x: number; z: number };

/** Pure: the spliced path [me, ...route to path[j], ...path after j] or null (no rejoin -> caller does the full re-plan).
 *  `path` is the densified leg being walked, `idx` the walker cursor; `route(tx,tz)` = corners from me to (tx,tz) (no start). */
export function stallSplice(path: XZ[] | null, idx: number, me: XZ, ahead: number, route: (tx: number, tz: number) => XZ[]): { path: XZ[]; j: number } | null {
    if (!path || path.length < 2 || ahead <= 0) return null;
    const i0 = Math.max(0, Math.min(idx, path.length - 1));
    const j = Math.min(path.length - 1, i0 + ahead);
    if (j <= i0) return null;
    const t = path[j]!;
    if (t.x === me.x && t.z === me.z) return null;
    const r = route(t.x, t.z);
    const end = r[r.length - 1];
    if (!end || end.x !== t.x || end.z !== t.z) return null;   // exact rejoin only: no unchecked hop onto the path
    return { path: [{ x: me.x, z: me.z }, ...r.map(w => ({ x: w.x, z: w.z })), ...path.slice(j + 1)], j };
}

/** Per-bot splice budget: true = splice allowed now. Splices within 8 tiles of the last one count up; SPLICE_MAX reached ->
 *  false (the full re-plan runs, and the count restarts). */
export class SpliceBudget {
    private at: XZ | null = null; private n = 0;
    constructor(public max = 3) { }
    allow(me: XZ): boolean {
        if (this.at && Math.max(Math.abs(me.x - this.at.x), Math.abs(me.z - this.at.z)) <= 8) this.n++;
        else this.n = 1;
        this.at = { x: me.x, z: me.z };
        if (this.n > this.max) { this.n = 0; return false; }
        return true;
    }
}
