// bounded-cache.ts - a Map with a size budget (entries AND points), oldest-out eviction (Map insertion order) and a TTL.
// Without a budget the planner's route caches grow for as long as the process lives (whole Leg[] arrays per start tile + goal).
// `null` is a CACHED VALUE ("no route"): get() returns undefined only for a miss (or an expired entry, which is deleted).
// evict:false = the OLD behaviour, byte-for-byte: refuse new keys at size >= maxEntries, never expire, never evict.

export interface BoundedCacheOpts {
    evict: boolean;
    maxEntries: number;
    /** total budget over every entry's weight (see weigh) */
    maxPoints: number;
    /** 0 = no TTL */
    ttlMs: number;
    /** injectable clock (tests) */
    now?: () => number;
}

type Entry<V> = { v: V; at: number; w: number };

export class BoundedCache<V> {
    private m = new Map<string, Entry<V>>();
    private pts = 0;
    evictions = 0;
    expired = 0;
    constructor(readonly o: BoundedCacheOpts, private weigh: (v: V) => number = () => 1) {}
    private now(): number { return this.o.now ? this.o.now() : Date.now(); }
    get size(): number { return this.m.size; }
    get points(): number { return this.pts; }
    get(k: string): V | undefined {
        const e = this.m.get(k);
        if (e === undefined) return undefined;
        if (this.o.evict && this.o.ttlMs > 0 && this.now() - e.at > this.o.ttlMs) { this.m.delete(k); this.pts -= e.w; this.expired++; return undefined; }
        return e.v;
    }
    set(k: string, v: V): void {
        if (!this.o.evict) {   // OLD: `if (cache.size < CACHE_MAX) cache.set(k, v)`
            if (this.m.size < this.o.maxEntries) { const old = this.m.get(k); if (old) this.pts -= old.w; const w = this.weigh(v); this.m.set(k, { v, at: this.now(), w }); this.pts += w; }
            return;
        }
        const old = this.m.get(k); if (old) { this.pts -= old.w; this.m.delete(k); }
        const w = this.weigh(v);
        if (w > this.o.maxPoints) return;
        const now = this.now();
        this.m.set(k, { v, at: now, w }); this.pts += w;
        for (const [ok, e] of this.m) {
            const stale = this.o.ttlMs > 0 && now - e.at > this.o.ttlMs;
            if (!stale && this.pts <= this.o.maxPoints && this.m.size <= this.o.maxEntries) break;
            this.m.delete(ok); this.pts -= e.w; if (stale) this.expired++; else this.evictions++;
        }
    }
    clear(): void { this.m.clear(); this.pts = 0; }
}

/** weight of a cached plan: total waypoints over its legs (null / empty = 1) */
export function legPoints(v: Array<{ waypoints: unknown[] }> | null): number {
    if (!v) return 1;
    let n = 0; for (const l of v) n += l.waypoints?.length ?? 0;
    return Math.max(1, n);
}
