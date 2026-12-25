// cd server/webclient && bun test headless/sim/medds-manor-geo.test.ts      (~20-40 s pathfinder init)
//
// poison (obj 273, L0 3097,3366) and fish food (obj 272, L1 3108,3356) are single
// spawns inside Draynor Manor. The front doors (haunteddoorl/r 134/135 @3108-3109,3353) open only from the SOUTH
// (quest_haunted.rs2: coordz(coord) > coordz(loc_coord) -> "The doors won't open."), so the plan enters by the front doors and
// LEAVES by the back door (hauntedbackdoor 136 @3123,3360, category door_open_and_close). Stairs: 0_48_52_36_35 (3108,3363)
// -> L1 z+4; 1_48_52_36_36 (3108,3364) -> L0 z-4 (stairs.rs2). This proves on the real rev-289 collision that every leg of
// that trip is plannable, and that the way OUT never needs the front doors.
import { describe, test, expect, beforeAll } from 'bun:test';
import { initPathfinding, findLongPath, isTileWalkable } from '../../../../sdk/pathfinding';
import { planMultiLevel } from '../../../../sdk/navgrid/levels';
import { doorEdgeOnPath, densifyCorners } from '../leanbot';

type XZ = { x: number; z: number };
beforeAll(() => { initPathfinding(); }, 180_000);

const FRONT = [{ x: 3108, z: 3353 }, { x: 3109, z: 3353 }];
const nearFront = (p: XZ) => FRONT.some(f => Math.abs(p.x - f.x) <= 1 && Math.abs(p.z - f.z) <= 1);
const path = (l: number, a: XZ, b: XZ) => findLongPath(l, a.x, a.z, b.x, b.z).map(p => ({ x: p.x, z: p.z }));
const end = (r: XZ[]) => r[r.length - 1]!;
const near = (a: XZ, b: XZ, d = 1) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) <= d;

describe('Draynor Manor poison + fish food route (real collision)', () => {
    test('Draynor bank -> the front doors -> the poison spawn (L0 3097,3366)', () => {
        const toDoor = path(0, { x: 3092, z: 3245 }, { x: 3108, z: 3351 });
        expect(toDoor.length).toBeGreaterThan(0);
        expect(near(end(toDoor), { x: 3108, z: 3351 })).toBe(true);
        const inside = path(0, { x: 3108, z: 3355 }, { x: 3097, z: 3366 });
        expect(inside.length).toBeGreaterThan(0);
        expect(near(end(inside), { x: 3097, z: 3366 })).toBe(true);
        console.log(`  to door ${toDoor.length} wp, door -> poison ${inside.length} wp, poison tile walkable=${isTileWalkable(0, 3097, 3366)}`);
    }, 120_000);
    test('poison -> the stairs (3108,3363) -> L1 fish food (3108,3356): planMultiLevel', () => {
        const legs = planMultiLevel({ level: 0, x: 3097, z: 3366 }, { level: 1, x: 3108, z: 3356 }, { maxPortals: 2 });
        expect(legs && legs.length).toBeTruthy();
        const last = legs![legs!.length - 1]!.waypoints;
        expect(near(end(last as XZ[]), { x: 3108, z: 3356 })).toBe(true);
        console.log(`  ${legs!.length} legs: ${legs!.map((l: any) => `L${l.level ?? '?'}:${l.waypoints.length}wp`).join(' ')}`);
    }, 120_000);
    test('the way OUT: L0 inside -> the back door (3123,3360) without the front doors', () => {
        const r = path(0, { x: 3108, z: 3359 }, { x: 3122, z: 3360 });
        expect(r.length).toBeGreaterThan(0);
        expect(near(end(r), { x: 3122, z: 3360 })).toBe(true);
        expect(r.some(nearFront)).toBe(false);
        const out = path(0, { x: 3124, z: 3360 }, { x: 3092, z: 3245 });
        expect(out.length).toBeGreaterThan(0);
        const d = doorEdgeOnPath(0, { x: 3124, z: 3360 }, densifyCorners([{ x: 3124, z: 3360 }, ...out]), 1, 40);
        console.log(`  inside -> back door ${r.length} wp; back door -> bank ${out.length} wp; first door edge on the way out: ${JSON.stringify(d)}`);
        expect(out.some(nearFront)).toBe(false);
    }, 120_000);
});
