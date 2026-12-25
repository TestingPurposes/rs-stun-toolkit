#!/usr/bin/env bun
//
// WHY: stairs.rs2 [oploc1,spiralstairs_wooden] (1742, climb up) and [oploc1,spiralstairstop_wooden] (1744, climb down) are the
// Tree Gnome Stronghold spiral stairs. They have NO switch_coord cases: the landing is `switch_int (loc_angle)` ->
// p_telejump(movecoord(loc_coord, dx, dlevel, dz)), i.e. relative to the LOC's origin and its placement angle. Neither
// extract-portals.mjs (switch_coord only) nor extract-relative-stairs.ts (movecoord(coord, ..) = player-relative) parses that
// shape, so the stronghold's upper floor (the gnome bank, booths 2444/2447,3424-3427 on level 1) was a dead end for planMultiLevel.
// Here every map placement of such a loc becomes ONE portal (dest = loc origin + the angle's delta; the op routes like any other
// stair: findPathToLoc footprint + angle), kept only if the landing is walkable (upper-air mask on: real floor).
// The LINK_BELOW bridge rule is applied exactly as extract-portals.mjs / extract-relative-stairs.ts do.
//
// Run from the repo root (<rs-sdk checkout> or a sim tree): bun sdk/navgrid/extract-angle-stairs.ts
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { initPathfinding, isTileWalkable } from '../pathfinding.js';

const ROOT = 'server/content';
const FILE = `${ROOT}/scripts/ladders+stairs/scripts/stairs.rs2`;
const idByName = new Map<string, number>();
for (const line of readFileSync(`${ROOT}/pack/loc.pack`, 'utf8').split('\n')) { const m = line.match(/^(\d+)=(\S+)/); if (m) idByName.set(m[2]!, +m[1]!); }

// 1. [oploc<n>,<name>] blocks whose body is switch_int (loc_angle) { case <a> : p_telejump(movecoord(loc_coord, dx, dl, dz)); }
type Rule = { locId: number; name: string; op: number; deltas: Map<number, { dx: number; dl: number; dz: number }> };
const rules: Rule[] = [];
{
    let cur: Rule | null = null, angleSwitch = false;
    for (const line of readFileSync(FILE, 'utf8').split('\n')) {
        const hdr = /^\[oploc(\d),(\w+)\]/.exec(line);
        if (hdr) { cur = idByName.has(hdr[2]!) ? { locId: idByName.get(hdr[2]!)!, name: hdr[2]!, op: +hdr[1]!, deltas: new Map() } : null; angleSwitch = false; if (cur) rules.push(cur); continue; }
        if (/^\[/.test(line)) { cur = null; continue; }
        if (!cur) continue;
        if (/switch_int\s*\(\s*loc_angle\s*\)/.test(line)) { angleSwitch = true; continue; }
        const m = /case\s+(\d)\s*:\s*p_telejump\(movecoord\(loc_coord,\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\)\)/.exec(line);
        if (angleSwitch && m) cur.deltas.set(+m[1]!, { dx: +m[2]!, dl: +m[3]!, dz: +m[4]! });
    }
}
const byId = new Map(rules.filter(r => r.deltas.size).map(r => [r.locId, r]));
console.log(`[angle-stairs] rules: ${[...byId.values()].map(r => `${r.name}(${r.locId})/op${r.op} angles ${[...r.deltas.keys()].join('')}`).join(', ')}`);

// 2. placements
const LINK_BELOW = 0x2;
type Pl = { level: number; x: number; z: number; locId: number; shape: number; angle: number };
const placed: Pl[] = [];
for (const f of readdirSync(`${ROOT}/maps`)) {
    const mm = /^m(\d+)_(\d+)\.jm2$/.exec(f);
    if (!mm) continue;
    const bx = +mm[1]! * 64, bz = +mm[2]! * 64;
    const lvl1 = new Int16Array(64 * 64);
    let section = '';
    for (const line of readFileSync(`${ROOT}/maps/${f}`, 'utf8').split(/\r?\n/)) {
        if (line.startsWith('====')) { section = line.replace(/=/g, '').trim(); continue; }
        if (!line.length || (section !== 'MAP' && section !== 'LOC')) continue;
        const colon = line.indexOf(':');
        if (colon === -1) continue;
        const [lvl, lx, lz] = line.slice(0, colon).split(' ').map(Number) as number[];
        const data = line.slice(colon + 2);
        if (section === 'MAP') { if (lvl === 1) for (const t of data.split(' ')) if (t[0] === 'f') lvl1[lx! * 64 + lz!] = parseInt(t.slice(1)); continue; }
        const parts = data.split(' ');
        const id = +parts[0]!;
        if (!byId.has(id)) continue;
        const level = (lvl1[lx! * 64 + lz!]! & LINK_BELOW) === LINK_BELOW ? lvl! - 1 : lvl!;
        placed.push({ level, x: bx + lx!, z: bz + lz!, locId: id, shape: parts.length > 1 ? +parts[1]! : 10, angle: parts.length > 2 ? +parts[2]! : 0 });
    }
}

// 3. one portal per placement whose landing is real floor
initPathfinding();
const out: any[] = [];
let dropped = 0;
for (const p of placed.sort((a, b) => a.x - b.x || a.z - b.z || a.level - b.level)) {
    const r = byId.get(p.locId)!, d = r.deltas.get(p.angle);
    if (!d) { console.log(`  SKIP ${r.name} (${p.level},${p.x},${p.z}) angle ${p.angle}: no case`); dropped++; continue; }
    const dest = { level: p.level + d.dl, x: p.x + d.dx, z: p.z + d.dz };
    if (dest.level < 0 || dest.level > 3 || !isTileWalkable(dest.level, dest.x, dest.z)) { console.log(`  SKIP ${r.name} (${p.level},${p.x},${p.z}) -> (${dest.level},${dest.x},${dest.z}): landing not walkable`); dropped++; continue; }
    out.push({ x: p.x, z: p.z, level: p.level, dest, locId: p.locId, op: r.op, trust: 'exact', shape: p.shape, angle: p.angle, label: `stairs.rs2 angle ${r.name}` });
}
writeFileSync('sdk/navgrid/angle-stairs.json', '[\n' + out.map(o => '  ' + JSON.stringify(o)).join(',\n') + '\n]\n');
console.log(`[angle-stairs] ${placed.length} placements, ${out.length} portals (${dropped} dropped) -> sdk/navgrid/angle-stairs.json`);
