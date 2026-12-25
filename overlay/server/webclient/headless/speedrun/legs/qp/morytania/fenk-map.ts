/// <reference types="node" />
// fenk-map.ts - the ground of Creature of Fenkenstrain: Fenkenstrain's castle (3 floors), its graveyard, the island and the caverns.
// 1. loadFenkMap: collision for a client tree whose map data is older than upstream. The planner has nothing there
//    otherwise: every walk east of Canifis ends 'no route'. Written into the shared rsmod map once per process, after initNav (which
//    rewrites the whole map). On a tree with new map data the same values are written again, except that the castle's doors stay WALLED:
// 2. goTo crosses each door, staircase, ladder and memorial itself (LINKS) and confirms every one by the tile it lands on. The door
//    tables of the older trees do not list these doors, and a door may stand open or shut when the bot comes (500 t, other players).
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { resolve } from 'path';
import { cheb, initNav, type SpeedBot } from '../../../core.js';
import { dismiss, nav, walkOp } from '../../q-lib.js';
import * as rsmod from '../../../../../../vendor/rsmod-pathfinder';

export type T = { x: number; z: number; level: number };
const at = (x: number, z: number, level = 0): T => ({ x, z, level });
const unpack = (s: string): Int32Array => { const b = gunzipSync(Buffer.from(s, 'base64')); return new Int32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

/** a way between two walled-off areas. `id` 'door' = opens, then one step across; 'pass' = the op itself puts the player on the other side */
export interface Link { name: string; loc: { id: number; x: number; z: number }; from: T; to: T; kind: 'door' | 'pass' }
const door = (name: string, id: number, x: number, z: number, level: number, dx: number, dz: number, kind: Link['kind'] = 'door'): Link[] => {
    const a = at(x, z, level), b = at(x + dx, z + dz, level), loc = { id, x, z };
    return [{ name, loc, from: a, to: b, kind }, { name, loc, from: b, to: a, kind }];
};
const pass = (name: string, id: number, x: number, z: number, from: T, to: T): Link => ({ name, loc: { id, x, z }, from, to, kind: 'pass' });
export const LINKS: Link[] = [
    ...door('front door', 5183, 3548, 3535, 0, 0, 1), ...door('hall door', 5183, 3548, 3543, 0, 0, 1), ...door('back door', 5183, 3548, 3551, 0, 0, 1),
    ...door('garden door', 5186, 3548, 3558, 0, 0, -1), ...door('shed door', 5174, 3548, 3565, 0, -1, 0, 'pass'),
    ...door('west room', 1530, 3545, 3555, 0, -1, 0), ...door('west stairs room', 1530, 3540, 3555, 0, -1, 0),
    ...door('east room', 1530, 3552, 3555, 0, 1, 0), ...door('east stairs room', 1530, 3557, 3555, 0, 1, 0),
    ...door('west library', 1530, 3539, 3554, 1, 1, 0), ...door('east library', 1530, 3558, 3554, 1, -1, 0),
    ...door('tower door', 5172, 3548, 3551, 1, 0, 1, 'pass'), ...door('conductor door', 5186, 3548, 3543, 1, 0, -1, 'pass'),
    pass('west stairs up', 5206, 3537, 3551, at(3537, 3550), at(3537, 3554, 1)), pass('west stairs down', 5207, 3537, 3552, at(3537, 3554, 1), at(3537, 3550)),
    pass('east stairs up', 5206, 3559, 3551, at(3559, 3550), at(3559, 3554, 1)), pass('east stairs down', 5207, 3559, 3552, at(3559, 3554, 1), at(3559, 3550)),
    pass('conductor ladder up', 1747, 3548, 3539, at(3548, 3540, 1), at(3548, 3540, 2)), pass('conductor ladder down', 1746, 3548, 3539, at(3548, 3540, 2), at(3548, 3540, 1)),
    pass('tower ladder up', 1747, 3548, 3554, at(3548, 3553, 1), at(3548, 3553, 2)), pass('tower ladder down', 1746, 3548, 3554, at(3548, 3553, 2), at(3548, 3553, 1)),
    pass('memorial', 5167, 3578, 3527, at(3578, 3526), at(3577, 9927)), pass('cavern ladder', 1757, 3578, 9927, at(3577, 9927), at(3577, 3527)),
    ...door('mausoleum door', 5170, 3510, 9957, 0, 1, 0, 'pass'),
    pass('mausoleum ladder', 1757, 3504, 9970, at(3504, 9969), at(3504, 3569)), pass('island memorial', 5167, 3505, 3571, at(3504, 3571), at(3504, 9969)),
];

/** "level,x,z" -> area number; the surface area the front door stands in (= the rest of Morytania) is OUT */
const AREA = new Map<number, number>();
const key = (t: T) => (t.level << 28) | (t.x << 14) | t.z;
let OUT = -1;
const BOXES = [[3456, 3520, 3583, 3583], [3456, 9920, 3583, 9983]] as const;
function flood(s: T, n: number): void {
    const box = BOXES.find(b => s.x >= b[0] && s.x <= b[2] && s.z >= b[1] && s.z <= b[3]);
    if (!box || AREA.has(key(s))) return;
    AREA.set(key(s), n);
    for (const q = [s]; q.length;) {
        const a = q.pop()!;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const b = at(a.x + dx, a.z + dz, a.level);
            if (b.x < box[0] || b.x > box[2] || b.z < box[1] || b.z > box[3] || AREA.has(key(b)) || !rsmod.canTravel(a.level, a.x, a.z, dx, dz, 1, 0, 0)) continue;
            AREA.set(key(b), n); q.push(b);
        }
    }
}
/** the area of a tile; OUT for the surface around the castle and south of it, -1 = unknown ground */
export function areaOf(t: T): number {
    const a = AREA.get(key(t));
    if (a !== undefined) return a;
    return t.level === 0 && t.z < 6400 && t.x >= 3421 && t.z < 3530 ? OUT : -1;
}
export const isOut = (t: T): boolean => areaOf(t) === OUT;
export const posT = (bot: SpeedBot): T => { const t = bot.tile(); return at(t.x, t.z, bot.minusedlevel); };

let done: Promise<void> | null = null;
export function loadFenkMap(): Promise<void> {
    return done ??= (async () => {
        await initNav(); await nav();
        const j = JSON.parse(readFileSync(resolve(import.meta.dir, 'fenk-map.json'), 'utf8')), Z = unpack(j.zones), M = unpack(j.tiles);
        for (let i = 0; i < Z.length; i += 3) rsmod.allocateIfAbsent(Z[i + 1]!, Z[i + 2]!, Z[i]!);
        for (let i = 0; i < M.length; i += 4) rsmod.__set(M[i + 1]!, M[i + 2]!, M[i]!, M[i + 3]!);
        OUT = 0; flood(at(3548, 3532), OUT);
        let n = 1;
        for (const l of LINKS) for (const t of [l.from, l.to]) if (!AREA.has(key(t))) flood(t, n++);
        console.log(`[fenk] map: ${M.length / 4} tiles, ${n} areas`);
    })();
}

/** shortest chain of links from `a` to the area of `b` (tiles walked + 6 per link); null = no way */
export function linksTo(a: T, b: T): Link[] | null {
    const goal = areaOf(b), start = areaOf(a);
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [];
    const best = new Map<Link, { d: number; prev: Link | null }>(), open = new Set<Link>();
    for (const l of LINKS) if (areaOf(l.from) === start) { best.set(l, { d: cheb(a, l.from) + 6, prev: null }); open.add(l); }
    while (open.size) {
        const l = [...open].sort((p, q) => best.get(p)!.d - best.get(q)!.d)[0]!; open.delete(l);
        if (areaOf(l.to) === goal) { const out: Link[] = []; for (let c: Link | null = l; c; c = best.get(c)!.prev) out.unshift(c); return out; }
        for (const m of LINKS) if (areaOf(m.from) === areaOf(l.to)) {
            const d = best.get(l)!.d + cheb(l.to, m.from) + 6;
            if (d < (best.get(m)?.d ?? Infinity)) { best.set(m, { d, prev: l }); open.add(m); }
        }
    }
    return null;
}

async function cross(bot: SpeedBot, l: Link): Promise<boolean> {
    const want = areaOf(l.to), there = () => areaOf(posT(bot)) === want, near = areaOf(l.from);
    for (let k = 0; k < 10 && !there(); k++) {
        if (areaOf(posT(bot)) !== near) return false;   // moved somewhere else: plan again
        if (cheb(bot.tile(), l.from) > 0) await walkOp(bot, l.from, null, there, { rsmodFirst: true, maxTicks: 200, level: l.from.level });
        if (bot.chatModalId !== -1 || bot.mainModalId !== -1) { dismiss(bot); await bot.tick(1); }
        // an open door first: one step (most doors were opened by somebody before, or by our own op a moment ago)
        // ('pass' doors too: while somebody else holds one open its closed id is gone and only the step works)
        if (l.kind === 'door' || k % 2 && cheb(l.from, l.to) === 1 && l.from.level === l.to.level) { bot.sendRoute([{ x: l.to.x, z: l.to.z }], false); bot.queueFlush(); if (await bot.until(there, 2)) return true; }
        bot.opLoc(l.loc.x, l.loc.z, l.loc.id, 1); bot.queueFlush();
        if (l.kind === 'pass') await bot.until(there, 7); else await bot.tick(1);
    }
    return there();
}
/** Walk to `to` through every door, stair and ladder on the way; `near` = close enough. Starts from any known area. */
export async function goTo(bot: SpeedBot, to: T, near = 0, stop: () => boolean = () => false): Promise<boolean> {
    await loadFenkMap();
    for (let k = 0; k < 24 && !stop(); k++) {
        const me = posT(bot), way = linksTo(me, to);
        if (!way) { if (areaOf(me) < 0) return false; throw new Error(`fenk map: no way from ${JSON.stringify(me)} to ${JSON.stringify(to)}`); }
        if (way.length) { if (!(await cross(bot, way[0]!))) await bot.tick(1); continue; }
        if (cheb(me, to) <= near) return true;
        if (await walkOp(bot, to, null, stop, { rsmodFirst: true, near, maxTicks: 400, level: to.level })) return true;
    }
    return stop() || (areaOf(posT(bot)) === areaOf(to) && cheb(bot.tile(), to) <= near);
}
