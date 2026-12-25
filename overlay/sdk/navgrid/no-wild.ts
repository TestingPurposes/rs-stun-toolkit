// NO WILDERNESS: plan a walk that never enters the wilderness (the short way between two safe places can cross it).
// OPT-IN per call: nothing here runs unless the caller asks (planMultiLevel opts.noWild, closedPath).
//   start and goal outside -> no tile inside; no other way = no route + a `[no-wild] NO WAY` line.
//   start inside           -> the shortest way out first, then a closed way from there.
//   goal inside            -> no route, unless the caller allows it  or the start is inside too.
import { withMaskedTiles } from '../pathfinding.js';
import * as rsmod from '../../server/vendor/rsmod-pathfinder';
import { CollisionType } from '../../server/vendor/rsmod-pathfinder';

export type XZ = { x: number; z: number };
/** wilderness_zones.dbrow 'main wilderness' (any plane). Its dungeon (z 9920+) is not barred. */
export const WILD = { x0: 2944, x1: 3391, z0: 3520, z1: 6399 };
export const inWild = (x: number, z: number): boolean => x >= WILD.x0 && x <= WILD.x1 && z >= WILD.z0 && z <= WILD.z1;
/** zone tiles on a way given as corner points (straight or diagonal pieces); `from` itself is not counted */
export function wildTiles(from: XZ, corners: readonly XZ[]): number {
    let n = 0, { x, z } = from;
    for (const c of corners) while (x !== c.x || z !== c.z) { x += Math.sign(c.x - x); z += Math.sign(c.z - z); if (inWild(x, z)) n++; }
    return n;
}
/** the outermost tiles of the zone's land (z 3520-3967): walled, nobody gets in */
export const BORDER: XZ[] = [];
for (let x = WILD.x0; x <= WILD.x1; x++) BORDER.push({ x, z: WILD.z0 });
for (let z = WILD.z0 + 1; z <= 3967; z++) BORDER.push({ x: WILD.x0, z }, { x: WILD.x1, z });
/** run a synchronous search with the zone walled off (one plane) */
export const withWildShut = <T>(level: number, fn: () => T): T => withMaskedTiles(level, BORDER, fn);

const said = new Map<string, number>();
/** one line per question per 10 minutes */
export function sayNoWild(key: string, line: string): void {
    const now = Date.now(); if (now - (said.get(key) ?? -1e12) < 600_000) return;
    if (said.size > 500) said.clear(); said.set(key, now); console.log(`[no-wild] ${line}`);
}
const far = (a: XZ | undefined, d: XZ): number => a ? Math.max(Math.abs(a.x - d.x), Math.abs(a.z - d.z)) : Infinity;

const EXIT_MAX_TILES = 60_000;
/** the nearest tiles outside the zone from a tile inside it, with the way there (start excluded): breadth first over the server's collision, >= 12 tiles apart */
export function wildExits(level: number, sx: number, sz: number, max = 4): XZ[][] {
    if (!inWild(sx, sz)) return [];
    const W = 1 << 14, start = sx * W + sz, prev = new Map<number, number>([[start, -1]]), queue = [start], out: XZ[][] = [];
    for (let i = 0; i < queue.length && queue.length < EXIT_MAX_TILES && out.length < max; i++) {
        const c = queue[i]!, x = Math.floor(c / W), z = c % W;
        if (!inWild(x, z)) {
            if (out.every(p => far(p.at(-1), { x, z }) >= 12)) {
                const p: XZ[] = []; for (let k = c; k !== start; k = prev.get(k)!) p.push({ x: Math.floor(k / W), z: k % W });
                out.push(p.reverse());
            }
            continue;   // never walk on outside: the closed way starts here
        }
        for (const [dx, dz] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
            const n = (x + dx) * W + z + dz;
            if (prev.has(n) || !rsmod.canTravel(level, x, z, dx, dz, 1, 0, CollisionType.NORMAL)) continue;
            prev.set(n, c); queue.push(n);
        }
    }
    return out;
}

/** One plane, any planner. `open` = the planner as it is; `shut` = the same with the zone closed (default: rsmod with the border walled). `goalOk` = a goal inside is wanted. */
export function closedPath<P extends XZ>(level: number, sx: number, sz: number, dx: number, dz: number, goalOk: boolean,
    open: (sx: number, sz: number) => P[], shut: (sx: number, sz: number) => P[] = (x, z) => withWildShut(level, () => open(x, z))): P[] {
    const sIn = inWild(sx, sz), dIn = inWild(dx, dz), d = { x: dx, z: dz }, key = `${level}:${sx},${sz}>${dx},${dz}`;
    if (dIn) {
        if (sIn || goalOk) return open(sx, sz);
        sayNoWild(key, `NO WAY (${sx},${sz}) -> (${dx},${dz}): the goal lies in the Wilderness: not walked`); return [];
    }
    if (sIn) {
        for (const e of wildExits(level, sx, sz)) {
            const at = e.at(-1)!, q = at.x === dx && at.z === dz ? [] : shut(at.x, at.z);
            if ((q.length || (at.x === dx && at.z === dz)) && !wildTiles(at, q)) return [...e as P[], ...q];
        }
        sayNoWild(key, `(${sx},${sz}) -> (${dx},${dz}): inside the Wilderness and no way straight out: the planner's own way`);
        return open(sx, sz);
    }
    const s = { x: sx, z: sz }, p = open(sx, sz), n = wildTiles(s, p);
    if (!n) return p;
    const q = shut(sx, sz);
    // (a goal nobody can stand on ends short both ways: only an end further off than the crossing one is 'no way')
    if (!q.length || wildTiles(s, q) || far(q.at(-1), d) > Math.max(1, far(p.at(-1), d))) {
        sayNoWild(key, `NO WAY (${sx},${sz}) -> (${dx},${dz}) outside the Wilderness (the short one has ${n} tiles in it): not walked`); return [];
    }
    sayNoWild(key, `(${sx},${sz}) -> (${dx},${dz}): ${n} Wilderness tiles on the short way, going round`);
    return q;
}
/** may this MOVE go out? A step from outside onto a zone tile does not, whatever planned it. (Inside already: any move may.) */
export const moveEnters = (me: XZ, pts: readonly XZ[]): boolean => !inWild(me.x, me.z) && wildTiles(me, pts) > 0;

/** Held in the zone (another player's entangle: up to 24 t on one tile): fed once per tick, true = leave now. sinceMove = ticks since the last MOVE went out
 *  (standing on purpose is not 'held') */
export const STUCK_T = 4, HIT_T = 6, MOVE_T = 4;
export class StuckWatch {
    private at = ''; private since = 0;
    see(l: { tick: number; x: number; z: number; sinceHit: number; sinceMove: number }): boolean {
        const k = `${l.x},${l.z}`; if (k !== this.at) { this.at = k; this.since = l.tick; }
        return inWild(l.x, l.z) && l.tick - this.since >= STUCK_T && l.sinceHit <= HIT_T && l.sinceMove <= MOVE_T;
    }
}
