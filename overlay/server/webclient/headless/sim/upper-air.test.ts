// UPPER-PLANE AIR: on planes 1-3 a tile with no floor in
// the map data is blocked for every pathfinder. Live, the live bot errand traveller planned Al Kharid -> Jiminua's shop
// (2767,3122, Tai Bwo Wannai) as "climb the Ardougne stairs (2568,3268), walk ~190 tiles on L1 over the sea, climb down
// the Brimhaven stairs (2759,3196)" and wedged at (2568,3267). Offline, the default graph did the same from the Varrock
// stairs (3227,3393 -> L1 3227,3389 -> 28 corners over air -> 2759,3196). Real rsmod collision, ~1 min (failed plans).
// 
import { describe, test, expect, setDefaultTimeout } from 'bun:test';
import { planMultiLevel, describePlan, type Leg, type TransportCaps, type PlanOpts } from '../../../../sdk/navgrid/levels.ts';
import { findLongPath, isTileWalkable } from '../../../../sdk/pathfinding.ts';
import { planRoute, init as navInit } from '../../../../sdk/navgrid/index.ts';
import { loadUpperFloor, hasFloor, upperAirMaskEnabled } from '../../../../sdk/navgrid/upper-air.ts';

setDefaultTimeout(180_000);   // pathfinder boot + two failing default-graph searches (~15-35 s each)
const C = (level: number, x: number, z: number) => ({ level, x, z });
const AL_KHARID = C(0, 3293, 3174), JIMINUA = C(0, 2767, 3122);
const CAPS: TransportCaps = { items: [995], coins: 5000, stats: { agility: 1, woodcutting: 1 }, hasAxe: false };
const cheb = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

/** Every waypoint of every leg that walks on plane > 0 stands on a floor tile, and no such leg spans > 60 tiles. */
function noAirWalk(p: Leg[] | null): void {
    if (!p) return;
    const floor = loadUpperFloor()!;
    let level = AL_KHARID.level;
    for (const leg of p) {
        const w = leg.waypoints;
        if (level > 0) {
            for (const v of w) expect(hasFloor(floor, level, v.x, v.z)).toBe(true);
            expect(cheb(w[0]!, w[w.length - 1]!)).toBeLessThanOrEqual(60);
        }
        if (leg.teleport) level = leg.teleport.dest.level;
        else if (leg.portal) level = leg.portal.dest.level;
    }
}

describe('upper-plane air is blocked', () => {
    test('the mask is on and the floor map is present', () => {
        expect(upperAirMaskEnabled()).toBe(true);
        expect(loadUpperFloor()).not.toBeNull();
        // the two stairs landings of the live wedge are air; the real floors next to them are not
        expect(isTileWalkable(1, 2568, 3264)).toBe(false);   // Carnillean stairs estimate (player-relative stairs)
        expect(isTileWalkable(1, 2650, 3230)).toBe(false);   // over the sea between Ardougne and Brimhaven
        expect(isTileWalkable(1, 2568, 3270)).toBe(true);    // Carnillean house L1 floor
        expect(isTileWalkable(1, 2759, 3195)).toBe(true);    // Brimhaven house L1 floor (stairs 1725 exact dest)
        expect(isTileWalkable(2, 3105, 3161)).toBe(true);    // Wizards' Tower top floor
    });
    test('no L1 walk from the Varrock or Ardougne stairs to the Brimhaven stairs (findLongPath + planRoute)', () => {
        for (const [sx, sz] of [[3227, 3390], [2568, 3270]] as const) {
            const wp = findLongPath(1, sx, sz, 2759, 3195, 600);
            const end = wp[wp.length - 1];
            expect(!end || cheb(end, { x: 2759, z: 3195 }) > 2).toBe(true);
        }
        navInit();
        const r = planRoute(2568, 3270, 2759, 3195, { level: 1 });
        expect(!r || cheb(r.waypoints[r.waypoints.length - 1]!, { x: 2759, z: 3195 }) > 2).toBe(true);
    });
});

describe('Jiminua (Al Kharid -> 2767,3122): never a level-1 crossing', () => {
    test('default graph: no air walk (was: Varrock stairs -> 28 corners on L1 -> Brimhaven stairs)', () => {
        const p = planMultiLevel(AL_KHARID, JIMINUA, { cache: false });
        if (p) console.log(describePlan(p));
        noAirWalk(p);
        for (const leg of p ?? []) if (leg.portal) expect(cheb(leg.portal, leg.portal.dest)).toBeLessThan(40);
    });
    test('maxPortals 8, no gate: no air walk either', () => {
        noAirWalk(planMultiLevel(AL_KHARID, JIMINUA, { cache: false, maxPortals: 8 }));
    });
    test('v3 + transports (coins): the Ardougne -> Brimhaven ship', () => {
        const o: PlanOpts = { graph: 'v3', reachGate: true, maxPortals: 8, transports: CAPS, cache: false };
        const p = planMultiLevel(AL_KHARID, JIMINUA, o);
        expect(p).not.toBeNull();
        console.log(describePlan(p));
        expect(p!.some(l => l.portal?.id === 'ship-ardougne-brimhaven')).toBe(true);
        expect(cheb(p!.at(-1)!.waypoints.at(-1)!, JIMINUA)).toBeLessThanOrEqual(1);
        noAirWalk(p);
    });
});

describe('real upper floors still plan', () => {
    const cases: Array<[string, ReturnType<typeof C>, ReturnType<typeof C>]> = [
        ["Wizards' Tower top floor (L2)", C(0, 3109, 3170), C(2, 3105, 3161)],
        ['Lumbridge castle bank (L2)', C(0, 3222, 3218), C(2, 3208, 3220)],
        ["White Knights' castle L1", C(0, 2965, 3380), C(1, 2960, 3340)],
        ["White Knights' castle L2", C(0, 2965, 3380), C(2, 2962, 3339)],
        ['Camelot castle L1', C(0, 2757, 3480), C(1, 2750, 3513)],
        ['East Ardougne castle L1', C(0, 2575, 3285), C(1, 2571, 3294)],
        ['East Ardougne house L1', C(0, 2660, 3310), C(1, 2665, 3321)],
        ['Draynor Manor L1', C(0, 3108, 3340), C(1, 3105, 3365)],
    ];
    for (const [name, from, to] of cases) test(name, () => {
        const p = planMultiLevel(from, to, { cache: false });
        expect(p).not.toBeNull();
        expect(cheb(p!.at(-1)!.waypoints.at(-1)!, to)).toBeLessThanOrEqual(1);
        noAirWalk(p);
    });
});
