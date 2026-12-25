// FAST NO-ROUTE + RELATIVE STAIRS.
// 1. A plan that cannot reach gives up in milliseconds on EVERY graph (levels.ts planWalk REACH EXIT): before, the
// 2. The player-relative stairs.rs2 cases (relative-stairs.json, extract-relative-stairs.ts) plan UP and DOWN from a
//    stand face to a real floor tile with the upper-air mask on, and the absolute cases the old extractor mis-read
//    (extract-portals.mjs window fix) land on floor too.
// 
import { describe, test, expect, setDefaultTimeout } from 'bun:test';
import { planMultiLevel, reachCheck, allPortals, reachExitCount, type Leg, type PlanOpts } from '../../../../sdk/navgrid/levels.ts';
import { isTileWalkable, reachedLoc } from '../../../../sdk/pathfinding.ts';
import { locDims, locForceApproach } from '../../../../sdk/navgrid/locmeta.ts';
import RELATIVE from '../../../../sdk/navgrid/relative-stairs.json';

setDefaultTimeout(180_000);
const C = (level: number, x: number, z: number) => ({ level, x, z });
const cheb = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
const end = (p: Leg[]) => p[p.length - 1]!.waypoints.at(-1)!;
const FAST_MS = 250;

describe('no-route plans fail fast', () => {
    test('warm-up: pathfinder + reach labels (once per process)', () => {
        expect(reachCheck(C(0, 3222, 3218), C(0, 3210, 3214))).not.toBeNull();
    });
    const cases: Array<[string, ReturnType<typeof C>, ReturnType<typeof C>, PlanOpts]> = [
        ['Al Kharid -> Jiminua, default graph', C(0, 3293, 3174), C(0, 2767, 3122), {}],
        ['Al Kharid -> Jiminua, maxPortals 8', C(0, 3293, 3174), C(0, 2767, 3122), { maxPortals: 8 }],
        ['Lumbridge -> Karamja Musa Point, default', C(0, 3222, 3218), C(0, 2918, 3176), {}],
        ['Lumbridge -> Entrana, default', C(0, 3222, 3218), C(0, 2834, 3335), {}],
        ['Varrock -> Brimhaven, maxPortals 2', C(0, 3212, 3428), C(0, 2760, 3178), { maxPortals: 2 }],
    ];
    for (const [name, from, to, o] of cases) test(name, () => {
        const before = reachExitCount();
        const t = performance.now();
        const p = planMultiLevel(from, to, { ...o, cache: false });
        const ms = performance.now() - t;
        console.log(`  ${name}: ${p ? 'PLAN' : 'null'} in ${ms.toFixed(1)} ms`);
        expect(p).toBeNull();
        expect(ms).toBeLessThan(FAST_MS);
        expect(reachExitCount()).toBe(before + 1);
    });
    test('a reachable plan is unaffected (Lumbridge -> Varrock, default graph)', () => {
        const p = planMultiLevel(C(0, 3222, 3218), C(0, 3210, 3424), { cache: false });
        expect(p).not.toBeNull();
        expect(cheb(end(p!), { x: 3210, z: 3424 })).toBeLessThanOrEqual(1);
    });
});

describe('relative stairs: one stand-face portal per valid face, landing on floor', () => {
    const rel = RELATIVE as Array<{ x: number; z: number; level: number; dest: { level: number; x: number; z: number }; stand: { x: number; z: number }; locId: number; shape: number; angle: number; label: string }>;
    test('44 face portals from 22 cases; every stand is engine-valid and every landing walkable', () => {
        expect(rel.length).toBe(44);
        for (const p of rel) {
            expect(isTileWalkable(p.level, p.stand.x, p.stand.z)).toBe(true);
            const { w, l } = locDims(p.locId);
            expect(reachedLoc(p.level, p.stand.x, p.stand.z, p.x, p.z, w, l, p.angle, p.shape, locForceApproach(p.locId))).toBe(true);
            expect(isTileWalkable(p.dest.level, p.dest.x, p.dest.z)).toBe(true);
        }
        // in the base graph; no estimate twin of a relative case is left
        const base = allPortals();
        expect(base.filter(p => (p as any).stand && rel.some(r => r.x === p.x && r.z === p.z)).length).toBe(44);
        for (const r of rel) expect(base.some(p => p.x === r.x && p.z === r.z && p.level === r.level && p.trust === 'estimate')).toBe(false);
    });
    test('no base portal lands on upper-plane air', () => {
        for (const p of allPortals()) if (p.dest.level > 0) expect(isTileWalkable(p.dest.level, p.dest.x, p.dest.z)).toBe(true);
    });
    // [name, ground tile outside, upstairs floor tile] — plans UP and back DOWN, default graph
    const houses: Array<[string, ReturnType<typeof C>, ReturnType<typeof C>]> = [
        ['Carnillean house (2568,3268)', C(0, 2568, 3275), C(1, 2570, 3270)],
        ["Arlena's house (2575,3331)", C(0, 2570, 3334), C(1, 2579, 3333)],
        ['Yanille west gate south (2537,3085)', C(0, 2533, 3090), C(1, 2537, 3083)],
        ['Yanille west gate north (2537,3096)', C(0, 2533, 3091), C(1, 2537, 3100)],
        ['Falador smith (2971,3370)', C(0, 2971, 3366), C(1, 2971, 3374)],
        ['Falador pub (2959,3369)', C(0, 2959, 3366), C(1, 2959, 3373)],
        ['Draynor Manor (3108,3363)', C(0, 3108, 3355), C(1, 3108, 3367)],
        ['Varrock, west of the lumber mill (3285,3493)', C(0, 3285, 3500), C(1, 3285, 3491)],
        ["Elena's house (absolute, was mis-read)", C(0, 2590, 3338), C(1, 2594, 3334)],
        ['Blue Moon inn (absolute, was mis-read)', C(0, 3225, 3397), C(1, 3230, 3393)],
        ['Yanille wizard tower (absolute, was mis-read)', C(0, 2590, 3094), C(1, 2590, 3092)],
    ];
    for (const [name, ground, up] of houses) test(name, () => {
        expect(isTileWalkable(up.level, up.x, up.z)).toBe(true);
        const a = planMultiLevel(ground, up, { cache: false });
        expect(a).not.toBeNull();
        expect(cheb(end(a!), up)).toBeLessThanOrEqual(1);
        const b = planMultiLevel(up, ground, { cache: false });
        expect(b).not.toBeNull();
        expect(cheb(end(b!), ground)).toBeLessThanOrEqual(1);
    });
    test('spiral stairs 2505,3848/3871: L1 -> L2 -> L3 and down to L0 via the op2/op3 faces', () => {
        for (const [from, to] of [[C(1, 2504, 3849), C(3, 2504, 3849)], [C(2, 2506, 3870), C(0, 2506, 3870)]] as const) {
            if (!isTileWalkable(from.level, from.x, from.z) || !isTileWalkable(to.level, to.x, to.z)) continue;
            const p = planMultiLevel(from, to, { cache: false });
            expect(p).not.toBeNull();
        }
    });
});
