// UPPER-PLANE AIR MASK: on planes 1-3, a tile with no FLOOR in the map data is BLOCKED for every pathfinder.
//
// WHY: the engine blocks a tile only for BLOCK_MAP_SQUARE (GameMap.ts:222-236), and collision-data.json is the engine's
// collision, so on planes 1-3 every allocated tile with no map data ("air" around and between buildings) was open to
// rsmod. findLongPath, navgrid.planRoute and the multi-level planner all used it: Al Kharid -> Jiminua (2767,3122)
// became "climb the Ardougne stairs (2568,3268), walk ~190 tiles on L1 over the sea,
// climb down the Brimhaven stairs (2759,3196)" and wedged at the real L1 landing (2568,3267).
//
// WHAT: for every allocated zone on planes 1-3, OR CollisionFlag.FLOOR (BLOCK_MAP_SQUARE's rsmod flag) into each tile that
// upper-floor.json (extract-upper-floor.ts: an underlay/overlay or REMOVE_ROOFS on that plane, after the bridge shift) does
// not list. Real floors are untouched, so every upstairs room plans exactly as before; only walks that leave the floor die.
// It is a deliberate deviation from engine collision (like reach.ts): the client never lets a player click air.
//
// ORDER: anything that re-__sets the base collision (pf.initPathfinding / its wasm-trap rebuild, navgrid.init, navgrid
// build) calls applyUpperAirMask() AFTER its __set pass. It uses the guard's RAW mutators: the mask is ~6M tile writes and
// must not land in the trap-recovery journal (the rebuild re-applies it after the replay instead). Idempotent.
//
// NAV_UPPER_AIR=open turns it off (A/B proofs, and the collision oracle that compares raw engine collision).
import { existsSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import * as rsmod from '../../server/vendor/rsmod-pathfinder';
import { collisionZones } from '../collision-store';

const FLOOR = 0x200000;   // rsmod CollisionFlag.FLOOR (= the engine's BLOCK_MAP_SQUARE land flag)

let floorCache: Map<string, Uint8Array> | null | undefined;
/** upper-floor.json as per-(mapsquare, plane) bitmaps, or null when the file is missing. */
export function loadUpperFloor(): Map<string, Uint8Array> | null {
    if (floorCache !== undefined) return floorCache;
    const p = fileURLToPath(new URL('./upper-floor.json', import.meta.url));
    if (!existsSync(p)) return floorCache = null;
    const raw = JSON.parse(readFileSync(p, 'utf8')) as Record<string, string>;
    floorCache = new Map(Object.entries(raw).map(([k, b]) => [k, new Uint8Array(Buffer.from(b, 'base64'))]));
    return floorCache;
}
/** true = (l, x, z) has a floor in the map data (planes 1-3; plane 0 is never asked). */
export function hasFloor(floor: Map<string, Uint8Array>, l: number, x: number, z: number): boolean {
    const bits = floor.get(`${x >> 6}_${z >> 6}_${l}`);
    if (!bits) return false;
    const i = ((x & 63) << 6) + (z & 63);
    return (bits[i >> 3]! & (1 << (i & 7))) !== 0;
}
export function upperAirMaskEnabled(): boolean {
    const e = process.env.NAV_UPPER_AIR?.toLowerCase();
    return e !== 'open' && e !== '0' && e !== 'off';
}

let lastMasked = 0;
/** Block every floor-less tile of planes 1-3 in rsmod. Returns the number of tiles masked (0 when disabled / no file). */
export function applyUpperAirMask(): number {
    if (!upperAirMaskEnabled()) return 0;
    const floor = loadUpperFloor();
    if (!floor) { console.error('[upper-air] upper-floor.json missing: upper-plane AIR stays walkable'); return 0; }
    const g = (rsmod as any).__guard as { raw?: Record<string, (...a: unknown[]) => unknown> } | undefined;
    const changeFloor = (g?.raw?.changeFloor ?? rsmod.changeFloor) as (x: number, z: number, y: number, add: boolean) => void;
    const Z = collisionZones();
    let n = 0;
    for (let i = 0; i < Z.length; i += 3) {
        const l = Z[i]!;
        if (l === 0) continue;
        const zx = Z[i + 1]!, zz = Z[i + 2]!;
        const bits = floor.get(`${zx >> 6}_${zz >> 6}_${l}`);
        for (let dx = 0; dx < 8; dx++) for (let dz = 0; dz < 8; dz++) {
            const x = zx + dx, z = zz + dz;
            if (bits) { const b = ((x & 63) << 6) + (z & 63); if (bits[b >> 3]! & (1 << (b & 7))) continue; }
            changeFloor(x, z, l, true);
            n++;
        }
    }
    lastMasked = n;
    return n;
}
export function upperAirMasked(): number { return lastMasked; }
