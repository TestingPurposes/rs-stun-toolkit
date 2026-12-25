//   t0 arrive on the stand (3179,3507) -> t1 the tree's page chain opens -> the bark page (359) does not advance ->
//   5 re-drives x 10 t -> DIALOG-STUCK force-close -> the server's teleport to (2542,3169) lands 2 t after the close.
// Old code: the travel-wedge clock (twSince = arrival tick, never refreshed while branch (b) pinned the brain) fires on the
// first tick after the close -> arrived=true -> TRAVEL EDGE DROPPED. New code: no wedge, the teleport is seen as arrival.
import { describe, test, expect } from 'bun:test';
import { dialogHoldsWedgeClock, teleSincePage, dialogTeleSettleCfg, controlBoolCfg, DIALOG_TELE_JUMP } from '../travel-drop.js';

type Tile = { x: number; z: number; level: number };
const STAND: Tile = { x: 3179, z: 3507, level: 0 }, VILLAGE: Tile = { x: 2542, z: 3169, level: 0 };

/** a tick model of brain(): branch (b) while a page is open, else the travel hook's wedge clock */
function replay(on: boolean, opts: { pageOpen: number; serverTele: (t: number, closedAt: number) => boolean; ticks: number; reop?: boolean }) {
    let tile = STAND, page = false, pageAt: Tile | null = null, dialogPageTick = -1e9;
    let acted = -1, redrives = 0, closedAt = -1, teleAt = -1;
    let twTile = '', twSince = 0, climbStart = opts.pageOpen, lastOp = opts.pageOpen;
    const ev: string[] = [];
    for (let t = 0; t < opts.ticks; t++) {
        // server side this tick (decoded before the brain runs)
        if (teleAt < 0 && opts.serverTele(t, closedAt)) { tile = VILLAGE; teleAt = t; ev.push(`tele@${t}`); }
        if (t === opts.pageOpen) page = true;
        if (page) {   // branch (b)
            dialogPageTick = t;
            if (!pageAt) pageAt = { ...tile };
            if (acted < 0) { acted = t; continue; }
            if (on && teleSincePage(pageAt, tile)) { page = false; pageAt = null; dialogPageTick = t; ev.push(`page-resolved@${t}`); continue; }
            if (t - acted < 10) continue;
            if (redrives >= 5) { page = false; pageAt = null; closedAt = t; if (on) dialogPageTick = t; ev.push(`stuck-close@${t}`); continue; }
            redrives++; acted = t; continue;
        }
        // mlDrive's CLIMB STALLED bound (leanbot.ts: tickCount - mlClimbStartTick > 150, set at the FIRST op of the climb; dialog
        // ticks do not reset it) and its re-op of the tree every 8 t (a stuck server re-opens the same stuck chain)
        if (opts.reop && climbStart >= 0 && t - climbStart > 150) { ev.push(`CLIMB-STALLED@${t}`); break; }
        if (opts.reop && t - lastOp >= 8 && tile !== VILLAGE) { lastOp = t; page = true; acted = -1; redrives = 0; continue; }
        if (dialogHoldsWedgeClock(t, dialogPageTick, on)) { twSince = t; continue; }
        const k = `${tile.x},${tile.z},${tile.level}`;
        if (k !== twTile) { twTile = k; twSince = t; if (tile === VILLAGE) { ev.push(`arrived@${t}`); break; } continue; }
        if (t - twSince >= 60) { ev.push(`WEDGE+EDGE-DROP@${t}`); break; }
    }
    return ev;
}

describe('DIALOG TELE SETTLE: the recorded sequence', () => {
    // the server answers the force-close: its teleport lands 2 t after it (the live order: drop, then RECOVERED, then the far tile)
    const live = { pageOpen: 1, serverTele: (t: number, c: number) => c >= 0 && t >= c + 2, ticks: 200 };
    test('old code: the wedge fires on the tick after the close and the edge is dropped (the live log)', () => {
        const ev = replay(false, live);
        expect(ev.some(e => e.startsWith('stuck-close@'))).toBe(true);
        expect(ev.at(-1)).toMatch(/^WEDGE\+EDGE-DROP@/);
        expect(ev.some(e => e.startsWith('arrived'))).toBe(false);
    });
    test('new code: no wedge, the teleport after the close is the arrival', () => {
        const ev = replay(true, live);
        expect(ev.some(e => e.startsWith('WEDGE'))).toBe(false);
        expect(ev.at(-1)).toMatch(/^arrived@/);
    });
    test('new code: a teleport WHILE the page is held resolves the page (no re-drive to DIALOG-STUCK)', () => {
        const ev = replay(true, { pageOpen: 1, serverTele: t => t === 15, ticks: 200 });
        expect(ev).toContain('page-resolved@15');
        expect(ev.some(e => e.startsWith('stuck-close'))).toBe(false);
        expect(ev.at(-1)).toMatch(/^arrived@/);
    });
    test('new code: a real hold (the server never moves us) still wedges, 60 t after the close', () => {
        const ev = replay(true, { pageOpen: 1, serverTele: () => false, ticks: 300 });
        const close = Number(ev.find(e => e.startsWith('stuck-close@'))!.split('@')[1]);
        const wedge = Number(ev.find(e => e.startsWith('WEDGE'))!.split('@')[1]);
        expect(wedge - close).toBeGreaterThanOrEqual(60);
    });
    test('new code: a server that never answers, re-opped after every close, is still bounded by CLIMB STALLED', () => {
        const ev = replay(true, { pageOpen: 1, serverTele: () => false, ticks: 1000, reop: true });
        expect(ev.at(-1)).toMatch(/^CLIMB-STALLED@/);
        // mlDrive does not run in branch (b): the bound is 150 t + at most one held page cycle (~60 t)
        expect(Number(ev.at(-1)!.split('@')[1])).toBeLessThanOrEqual(220);
    });
    test('no dialog at all: the 60 t wedge is unchanged', () => {
        expect(replay(true, { pageOpen: -1, serverTele: () => false, ticks: 100 }).at(-1)).toBe('WEDGE+EDGE-DROP@60');
        expect(replay(false, { pageOpen: -1, serverTele: () => false, ticks: 100 }).at(-1)).toBe('WEDGE+EDGE-DROP@60');
    });
});

describe('DIALOG TELE SETTLE: gates and toggle', () => {
    test('teleSincePage: walk steps are not teleports; a far jump or a plane change is', () => {
        expect(teleSincePage(null, STAND)).toBe(false);
        expect(teleSincePage(STAND, { ...STAND, x: STAND.x + 2 })).toBe(false);
        expect(teleSincePage(STAND, { ...STAND, x: STAND.x + DIALOG_TELE_JUMP })).toBe(false);
        expect(teleSincePage(STAND, { ...STAND, x: STAND.x + DIALOG_TELE_JUMP + 1 })).toBe(true);
        expect(teleSincePage(STAND, { ...STAND, level: 1 })).toBe(true);
        expect(teleSincePage(STAND, VILLAGE)).toBe(true);
    });
    test('dialogHoldsWedgeClock: off = never; on = the dialog tick and 2 t after', () => {
        expect(dialogHoldsWedgeClock(10, 10, false)).toBe(false);
        expect(dialogHoldsWedgeClock(12, 10, true)).toBe(true);
        expect(dialogHoldsWedgeClock(13, 10, true)).toBe(false);
    });
    test('control.json dialogTeleSettle: default ON, all / per account override, non-boolean ignored', () => {
        expect(dialogTeleSettleCfg(null, 'acct8')).toBe(true);
        expect(dialogTeleSettleCfg({ all: { dialogTeleSettle: false } }, 'acct8')).toBe(false);
        expect(dialogTeleSettleCfg({ all: { dialogTeleSettle: false }, acct8: { dialogTeleSettle: true } }, 'acct8')).toBe(true);
        expect(dialogTeleSettleCfg({ all: { dialogTeleSettle: 'no' } }, 'a')).toBe(true);
        expect(controlBoolCfg({ all: { k: false } }, 'a', 'k', true)).toBe(false);
    });
});
