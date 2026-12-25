#!/usr/bin/env bun
// PLAYER-RELATIVE STAIRS CASES -> relative-stairs.json. Loaded by levels.ts allPortals() = the BASE graph.
//
// WHY: stairs.rs2 has `case <coord> : p_telejump(movecoord(coord, dx, dlevel, dz))` cases (Carnillean + Arlena's houses,
// Yanille west gate, Falador smith + pub, Draynor Manor, Varrock west of the lumber mill, the 2505,38xx/3871 L1-L2
// ladders). `coord` is the PLAYER's tile at op time (after p_arrivedelay), so the landing depends on the face you climb
// from. extract-portals.mjs used to add the delta to the LOC tile ("estimate"): Carnillean (2568,3268) -> (1,2568,3264),
// which is upper-plane AIR (blocked since upper-air.ts), so those houses became dead ends. Here every map placement of
// such a case becomes one portal PER ENGINE-VALID FACE (the generic-ladders.json model): stand = a walkable tile from
// which reachedLoc accepts the op (shape/angle/forceapproach honoured), dest = stand + delta, kept only if the dest is
// walkable WITH the upper-air mask (so a landing is always real floor). `stand` is carried on the portal; the planner
// routes to that exact tile. extract-portals.mjs now skips these cases (no estimate twin).
// @stair_options(movecoord.., movecoord..) menu lines (op1) are skipped: the same stairs have direct op2/op3 cases.
//
// Run from the repo root (<rs-sdk checkout>): bun sdk/navgrid/extract-relative-stairs.ts
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { initPathfinding, isTileWalkable, reachedLoc } from '../pathfinding.js';
import { locDims, locForceApproach } from './locmeta.js';

const ROOT = 'server/content';
const DIR = `${ROOT}/scripts/ladders+stairs/scripts`;
const idByName = new Map<string, number>();
for (const line of readFileSync(`${ROOT}/pack/loc.pack`, 'utf8').split('\n')) { const m = line.match(/^(\d+)=(\S+)/); if (m) idByName.set(m[2]!, +m[1]!); }
const C = (s: string) => { const [l, mx, mz, lx, lz] = s.split('_').map(Number) as number[]; return { level: l!, x: mx! * 64 + lx!, z: mz! * 64 + lz! }; };

// 1. relative cases: (locId, op, src tile, delta)
type Case = { locId: number; name: string; op: number; level: number; x: number; z: number; dx: number; dl: number; dz: number; file: string; line: number };
const cases: Case[] = [];
for (const f of readdirSync(DIR)) {
    if (!f.endsWith('.rs2')) continue;
    let locId: number | undefined, name = '', op = 1;
    readFileSync(`${DIR}/${f}`, 'utf8').split('\n').forEach((line, i) => {
        const hdr = /^\[oploc(\d),(\w+)\]/.exec(line);
        if (hdr) { op = +hdr[1]!; name = hdr[2]!; locId = idByName.get(name); return; }
        if (/^\[/.test(line)) { locId = undefined; return; }
        const m = /case\s+(\d+_\d+_\d+_\d+_\d+)\s*:\s*(?:p_telejump|~climb_ladder)\(movecoord\(coord(?:\(\))?,\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\)/.exec(line);
        if (!m || locId === undefined) return;
        cases.push({ locId, name, op, ...C(m[1]!), dx: +m[2]!, dl: +m[3]!, dz: +m[4]!, file: f, line: i + 1 });
    });
}
console.log(`[relative-stairs] ${cases.length} relative cases`);

// 2. placements (shape/angle; the LINK_BELOW bridge rule exactly as extract-portals.mjs applies it)
const LINK_BELOW = 0x2;
const want = new Set(cases.map(c => `${c.level},${c.x},${c.z},${c.locId}`));
const placement = new Map<string, { shape: number; angle: number }>();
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
        const level = (lvl1[lx! * 64 + lz!]! & LINK_BELOW) === LINK_BELOW ? lvl! - 1 : lvl!;
        const k = `${level},${bx + lx!},${bz + lz!},${+parts[0]!}`;
        if (want.has(k)) placement.set(k, { shape: parts.length > 1 ? +parts[1]! : 10, angle: parts.length > 2 ? +parts[2]! : 0 });
    }
}

// 3. one portal per engine-valid face whose landing is walkable (upper-air mask on: real floor only)
initPathfinding();
const out: any[] = [];
for (const c of cases) {
    const g = placement.get(`${c.level},${c.x},${c.z},${c.locId}`);
    if (!g) { console.log(`  SKIP ${c.name}/op${c.op} (${c.level},${c.x},${c.z}) ${c.file}:${c.line}: loc not placed on the map`); continue; }
    const { w, l } = locDims(c.locId); const fa = locForceApproach(c.locId); const m = Math.max(w, l);
    const faces: string[] = [];
    for (let sx = c.x - 1; sx <= c.x + m; sx++) for (let sz = c.z - 1; sz <= c.z + m; sz++) {
        if (!isTileWalkable(c.level, sx, sz)) continue;
        if (!reachedLoc(c.level, sx, sz, c.x, c.z, w, l, g.angle, g.shape, fa)) continue;
        const dest = { level: c.level + c.dl, x: sx + c.dx, z: sz + c.dz };
        if (dest.level < 0 || dest.level > 3 || !isTileWalkable(dest.level, dest.x, dest.z)) continue;
        out.push({ x: c.x, z: c.z, level: c.level, dest, stand: { x: sx, z: sz }, locId: c.locId, op: c.op, trust: 'exact', shape: g.shape, angle: g.angle, label: `${c.file} relative ${c.name}${c.op !== 1 ? ' op' + c.op : ''}` });
        faces.push(`(${sx},${sz})->(${dest.level},${dest.x},${dest.z})`);
    }
    console.log(`  ${c.name}/op${c.op} (${c.level},${c.x},${c.z}) d(${c.dx},${c.dl},${c.dz}) ${c.file}:${c.line}: ${faces.length ? faces.join(' ') : 'NO VALID FACE'}`);
}
writeFileSync('sdk/navgrid/relative-stairs.json', JSON.stringify(out));
console.log(`[relative-stairs] ${out.length} face-portals -> sdk/navgrid/relative-stairs.json`);
