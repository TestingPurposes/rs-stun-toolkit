// GNOME STRONGHOLD UPPER FLOORS -> GROUND. A bot
// standing on (2476,3424,L1) = the GNOME AGILITY COURSE net platform (L1 x 2471-2476, z 3422-3424; not the Grand Tree, not
// Glough's house). Its walk to (2615,3332) wedged: the planner tried the staircase at
// (2461,3417), another room. The platform's only way out is the course itself (gnome_course.rs2): tree branch 2313 L1 -> L2,
// balancing rope 2312 L2 +6 x, tree branch 2314 L2 -> (2487,3420,L0) (transports.json gnomecourse-*). The Grand Tree trunk
// L1..L3 had its ladders but no way out of the trunk on the v2 graph (grandtree-door-out was phase 2): now phase 1.
import { describe, test, expect, setDefaultTimeout } from 'bun:test';
import { planMultiLevel, allTransports, type Leg, type TransportCaps } from '../../../../sdk/navgrid/levels.ts';
import { isTileWalkable, reachedLoc } from '../../../../sdk/pathfinding.ts';
import { locDims, locForceApproach } from '../../../../sdk/navgrid/locmeta.ts';

setDefaultTimeout(120_000);
const CAPS: TransportCaps = { items: [995], coins: 5000, stats: { agility: 1 }, hasAxe: false };
const SAFE = { level: 0, x: 2615, z: 3332 };
const plan = (level: number, x: number, z: number, graph: 'v2' | 'v3') =>
    planMultiLevel({ level, x, z }, SAFE, { graph, reachGate: true, maxPortals: 8, transports: CAPS, cache: false });
const first = (p: Leg[] | null) => p?.find(l => l.portal)?.portal;
const ids = (p: Leg[] | null) => (p ?? []).flatMap(l => (l.portal?.id ? [l.portal.id] : []));

describe('gnome agility course rows', () => {
    test('stands and landings walkable, locs operable from the stand', () => {
        const rows = allTransports().filter(t => t.id?.startsWith('gnomecourse-'));
        expect(rows.map(t => t.id ?? '').sort()).toEqual(['gnomecourse-branch-up', 'gnomecourse-rope-e', 'gnomecourse-tree-down']);
        for (const t of rows) {
            expect(t.phase).toBeUndefined();   // the v2 lane graph sees them
            expect(isTileWalkable(t.level, t.stand!.x, t.stand!.z)).toBe(true);
            expect(isTileWalkable(t.dest.level, t.dest.x, t.dest.z)).toBe(true);
            const { w, l } = locDims(t.locId!);
            expect(reachedLoc(t.level, t.stand!.x, t.stand!.z, t.x, t.z, w, l, t.angle ?? 0, t.shape ?? 10, locForceApproach(t.locId!))).toBe(true);
        }
    });
});

for (const graph of ['v2', 'v3'] as const) describe(`upper floors -> safe tile (${graph})`, () => {
    for (const [x, z] of [[2476, 3424], [2471, 3422]]) test(`course net platform (${x},${z},L1) plans down, tree branch first`, () => {
        const p = plan(1, x, z, graph);
        expect(p).not.toBeNull();
        expect(first(p)?.locId).toBe(2313);
        expect(ids(p).slice(0, 3)).toEqual(['gnomecourse-branch-up', 'gnomecourse-rope-e', 'gnomecourse-tree-down']);
    });
    test("Glough's house L1 starts with his ladder", () => {
        const p = plan(1, 2478, 3462, graph);
        expect(p).not.toBeNull();
        const f = first(p)!;
        expect([f.x, f.z, f.dest.level]).toEqual([2476, 3463, 0]);
    });
    for (const [level, x, z] of [[3, 2465, 3501], [2, 2466, 3496], [1, 2449, 3484]]) test(`Grand Tree trunk L${level} (${x},${z}) -> ground, out the trunk door`, () => {
        const p = plan(level, x, z, graph);
        expect(p).not.toBeNull();
        expect(first(p)!.x).toBe(2466);   // the trunk ladder stack (2466,3495)
        expect(ids(p)).toContain('grandtree-door-out');
    });
});
