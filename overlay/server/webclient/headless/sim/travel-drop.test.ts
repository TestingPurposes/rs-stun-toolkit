// MORT MYRE GATE + TRAVEL DROP REACHED.
// (1) every transports.json row ops a loc id that the REAL map places on its tile (locId or altLocId; OpLocHandler's
//     World.getLoc(x, z, level, id) discards the op otherwise). The Mort Myre gate rows had 3506 @3443,3458: the map has 3507.
// (2) travelDropIds: a trip that failed on leg 0 keeps the glider rows of legs 4-5 (the old rule dropped them for 30 min).
import { describe, test, expect } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { travelDropIds, travelDropReachedCfg } from '../travel-drop.js';

const ROOT = join(import.meta.dir, '..', '..', '..', '..');
const MAPS = join(ROOT, 'server', 'content', 'maps');
const cache = new Map<string, Set<string>>();
function locsIn(mx: number, mz: number): Set<string> {
    const key = `m${mx}_${mz}`; if (cache.has(key)) return cache.get(key)!;
    const out = new Set<string>(); let sec = '';
    const f = join(MAPS, `${key}.jm2`);
    if (existsSync(f)) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
        const h = line.match(/^==== (\w+) ====/); if (h) { sec = h[1]!; continue; }
        const m = line.match(/^(\d+) (\d+) (\d+): (\d+)/);
        if (m && sec === 'LOC') out.add(`${m[1]},${mx * 64 + Number(m[2])},${mz * 64 + Number(m[3])},${m[4]}`);
    }
    cache.set(key, out); return out;
}
// the row's level first; any plane as a fallback (bridge tiles: the jm2 level of a loc can differ from the walk plane)
const placed = (level: number, x: number, z: number, id: number) => [level, 0, 1, 2, 3].some(l => locsIn(x >> 6, z >> 6).has(`${l},${x},${z},${id}`));

describe('transports.json loc ids exist on their tiles (jm2)', () => {
    const rows = JSON.parse(readFileSync(join(ROOT, 'sdk', 'navgrid', 'transports.json'), 'utf8')) as any[];
    test('the Mort Myre gate rows op 3507 (mortmyre_metalgateclosed_r @3443,3458)', () => {
        for (const id of ['mortmyre-gate-in', 'mortmyre-gate-out']) {
            const r = rows.find(t => t.id === id)!;
            expect(r.locId).toBe(3507);
            expect(placed(r.level, r.x, r.z, r.locId)).toBe(true);
        }
    });
    test('every row with a locId: locId or altLocId is placed on (x,z)', () => {
        const bad = rows.filter(r => r.locId !== undefined && !placed(r.level, r.x, r.z, r.locId) && !(r.altLocId !== undefined && placed(r.level, r.x, r.z, r.altLocId)))
            .map(r => `${r.id} ${r.locId}@${r.x},${r.z}`);
        expect(bad).toEqual([]);
    });
});

describe('travelDropIds (TRAVEL DROP REACHED)', () => {
    // the live plan: leg0 walk -> Mort Myre gate, ... legs 4/5 end at the gliders
    const ids = ['glider-karhewo-taquirpriw', 'glider-taquirpriw-sindarpos'];
    const legOf = new Map([['glider-karhewo-taquirpriw', 4], ['glider-taquirpriw-sindarpos', 5]]);
    test('wedged on leg 0: nothing dropped (old rule dropped both)', () => {
        expect(travelDropIds(ids, new Set(), legOf, 0, true)).toEqual([]);
        expect(travelDropIds(ids, new Set(), legOf, 0, false)).toEqual(ids);
    });
    test('reached leg 4 (walking to the first glider): only that row drops; taken rows never drop', () => {
        expect(travelDropIds(ids, new Set(), legOf, 4, true)).toEqual(['glider-karhewo-taquirpriw']);
        expect(travelDropIds(ids, new Set(['glider-karhewo-taquirpriw']), legOf, 5, true)).toEqual(['glider-taquirpriw-sindarpos']);
    });
    test('control.json toggle: per account over all, default when not a boolean', () => {
        expect(travelDropReachedCfg({}, 'Bot', true)).toBe(true);
        expect(travelDropReachedCfg({ all: { travelDropReached: false } }, 'Bot', true)).toBe(false);
        expect(travelDropReachedCfg({ all: { travelDropReached: false }, bot: { travelDropReached: true } }, 'BOT', true)).toBe(true);
        expect(travelDropReachedCfg({ all: { travelDropReached: 'no' } }, 'Bot', true)).toBe(true);
    });
});
