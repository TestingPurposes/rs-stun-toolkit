// travel-replan-guard.test.ts — the wedge -> re-plan loop.
//   Taverley -> (2738,3560): "525-corner route", "TRAVEL WEDGED idx=1/525; rung 1: re-planning", then slow plans
//   (1.6-2.3 s) from tiles ON that route, and "WEDGED idx=1/464" right after fresh plans.
// (1) CATCH-UP TICKS: a socket backlog decoded after a loop stall is not "no progress" (leanbot catchUpGapMs).
import { test, expect, describe, beforeAll, beforeEach, afterEach } from 'bun:test';
import { initPathfinding } from '../../../../sdk/pathfinding';
beforeAll(() => { initPathfinding(); }, 180_000);
import { LeanBot, TRAVEL_WEDGE_TICKS } from '../leanbot.js';
import { RouteSuffixMemo, ReplanBackoff } from '../plan-guard.js';

type XZ = { x: number; z: number };
function line(sx: number, sz: number, dx: number, dz: number): XZ[] {
    const out: XZ[] = [{ x: sx, z: sz }];   // navgrid routes start AT the start tile
    let x = sx, z = sz;
    while (x !== dx || z !== dz) { if (x < dx) x++; else if (x > dx) x--; if (z < dz) z++; else if (z > dz) z--; out.push({ x, z }); }
    return out;
}

describe('RouteSuffixMemo', () => {
    test('a start tile ON the remembered route gets the suffix from that tile; off-route / other dest / expired = miss', () => {
        let now = 0;
        const m = new RouteSuffixMemo(120_000, 10_000, () => now);
        const k = RouteSuffixMemo.key(0, 2738, 3560);
        const r = line(2881, 3429, 2738, 3560);
        m.put(k, r);
        const s = m.get(k, r[40]!.x, r[40]!.z)!;
        expect(s[0]).toEqual(r[40]!);                  // starts AT the start tile, like a fresh plan
        expect(s.at(-1)).toEqual({ x: 2738, z: 3560 });
        expect(s.length).toBe(r.length - 40);
        expect(m.get(k, r[40]!.x + 1, r[40]!.z + 5)).toBeNull();          // a neighbour is NOT reused (fence edges)
        expect(m.get(RouteSuffixMemo.key(0, 2655, 3283), r[40]!.x, r[40]!.z)).toBeNull();
        expect(m.get(k, 2738, 3560)).toBeNull();       // the destination itself: nothing left to walk -> plan
        now = 120_001;
        expect(m.get(k, r[40]!.x, r[40]!.z)).toBeNull();                   // TTL
        expect(m.size).toBe(0);
        expect(m.hits).toBe(1);
    });
    test('bounded by points, oldest out; off at TTL 0', () => {
        const m = new RouteSuffixMemo(120_000, 250);
        for (let i = 0; i < 5; i++) m.put(RouteSuffixMemo.key(0, 3000 + i, 3000), line(2900, 3000, 3000 + i, 3000));   // ~100-105 pts each
        expect(m.points).toBeLessThanOrEqual(250);
        expect(m.get(RouteSuffixMemo.key(0, 3000, 3000), 2950, 3000)).toBeNull();     // the oldest went first
        expect(m.get(RouteSuffixMemo.key(0, 3004, 3000), 2950, 3000)).not.toBeNull();
        const off = new RouteSuffixMemo(0);
        off.put('k', line(0, 0, 10, 0));
        expect(off.get('k', 5, 0)).toBeNull();
    });
});

describe('ReplanBackoff', () => {
    test('cheap re-plans never block; 3 expensive ones in the window do, for 30 s then 60 s; arrival clears', () => {
        let now = 0;
        const b = new ReplanBackoff(3, 120_000, 30_000, 600_000, 250, () => now);
        const d = '0,2738,3560';
        for (let i = 0; i < 50; i++) expect(b.note(d, 5)).toBe(0);   // suffix hits / short legs: the ladder keeps its rungs
        expect(b.blocked(d)).toBe(false);
        expect(b.note(d, 1600)).toBe(0); now += 10_000;
        expect(b.note(d, 2300)).toBe(0); now += 10_000;
        expect(b.note(d, 1700)).toBe(30_000);
        expect(b.blocked(d)).toBe(true);
        expect(b.blocked('0,2655,3283')).toBe(false);                  // per destination
        now += 30_001;
        expect(b.blocked(d)).toBe(false);
        b.note(d, 900); b.note(d, 900);
        expect(b.note(d, 900)).toBe(60_000);                           // exponential
        expect(b.blockCount).toBe(2);
        b.note('0,2655,3283', 1); b.note(d, 1);                        // a bank trip in between keeps the exponent
        now += 60_001;
        b.note(d, 900); b.note(d, 900);
        expect(b.note(d, 900)).toBe(120_000);
        b.arrived(d);
        expect(b.blocked(d)).toBe(false);
        b.note(d, 900); b.note(d, 900);
        expect(b.note(d, 900)).toBe(30_000);                           // arrival reset the exponent
    });
    test('strikes outside the window expire; cap at maxMs; off at n=0', () => {
        let now = 0;
        const b = new ReplanBackoff(3, 60_000, 30_000, 100_000, 250, () => now);
        b.note('d', 500); now += 61_000; b.note('d', 500); now += 1_000;
        expect(b.note('d', 500)).toBe(0);                              // only 2 inside 60 s
        expect(b.note('d', 500)).toBe(30_000);
        for (let i = 0; i < 6; i++) { now += 200_000; b.note('d', 500); b.note('d', 500); b.note('d', 500); }
        expect(b.remaining('d')).toBe(100_000);
        const off = new ReplanBackoff(0);
        for (let i = 0; i < 10; i++) expect(off.note('d', 5_000)).toBe(0);
    });
});

// ---- doTravel rig (the travel-wedge.test.ts SimWorld, reduced) --------------------------------------------------------
class TravelBot extends LeanBot {
    constructor() { super(); this.mode = 'combat'; this.quiet = true; this.arrived = false; }
    protected override doCombat(): void { }
}
class Rig {
    pos: XZ; route: XZ[] = []; moves = 0; plans = 0; moved = false; frozen = false;
    constructor(public bot: TravelBot, start: XZ, planMs = 0) {
        this.pos = { ...start };
        const b = bot as unknown as Record<string, unknown>;
        b.playerTile = (): XZ => ({ ...this.pos });
        b.out = { pos: 0, p1Enc(): void { }, p1(): void { }, p2(): void { }, p4(): void { } };
        b.warm = (): void => { };
        b.expectAck = (): void => { };
        const mv = (pts: XZ[]): void => { if (!pts.length) return; this.moved = true; this.moves++; this.route = pts.map(p => ({ ...p })); };
        b.sendMultiMove = mv; b.sendPath = mv; b.sendMove = (x: number, z: number): void => mv([{ x, z }]);
        b.opLoc = (): void => { };
        bot.findLongPathFn = (_l, sx, sz, dx, dz) => {
            this.plans++;
            const t = performance.now(); while (performance.now() - t < planMs) { /* a slow synchronous plan */ }
            return line(sx, sz, dx, dz).slice(1);
        };
    }
    /** one decoded PLAYER_INFO; `serverSteps` = whether the server-side world advanced (false = a backlog tick) */
    tick(catchUp = false, serverSteps = true): void {
        this.moved = false;
        this.bot.catchUpTick = catchUp;
        const b = this.bot as unknown as { travelAssist(): boolean; doTravel(): void };
        if (!b.travelAssist()) b.doTravel();
        if (serverSteps && !this.moved && !this.frozen && this.route.length) this.pos = this.route.shift()!;
        (this.bot as unknown as { tickCount: number }).tickCount++;
    }
}
function mk(dest: XZ): TravelBot { const b = new TravelBot(); (b as any).exitOnStuck = false; b.travelDest = { ...dest }; b.loginUser = 'guardtest'; return b; }

let captured: string[] = [];
const realLog = console.log, realErr = console.error;
beforeEach(() => { captured = []; console.log = (...a: unknown[]): void => { captured.push(a.join(' ')); }; console.error = (...a: unknown[]): void => { captured.push(a.join(' ')); }; });
afterEach(() => { console.log = realLog; console.error = realErr; });
const said = (re: RegExp): number => captured.filter(l => re.test(l)).length;

describe('⛔ catch-up ticks: a 30-tick socket backlog after a loop stall', () => {
    const START = { x: 2881, z: 3429 }, DEST = { x: 2738, z: 3560 };
    function backlog(catchUp: boolean): Rig {
        const r = new Rig(mk(DEST), START);
        for (let i = 0; i < 20; i++) r.tick();                       // walking normally
        expect(r.plans).toBe(1);
        r.frozen = true;                                             // the loop stalls: every queued tick carries the same stale tile
        for (let i = 0; i < TRAVEL_WEDGE_TICKS + 6; i++) r.tick(catchUp, false);
        return r;
    }
    test('THE BUG (catch-up off): the backlog reads as a wedge -> stall re-plans', () => {
        const r = backlog(false);
        expect(r.plans).toBeGreaterThan(1);                          // stall re-plans (each a 0.5-2.3 s search live) on a non-wedge
    });
    test('THE FIX: backlog ticks do not count, re-plan nothing, send no MOVE; the next live tick walks on', () => {
        const r = backlog(true);
        const moves = r.moves;
        expect(r.plans).toBe(1);
        expect(said(/TRAVEL WEDGED/)).toBe(0);
        r.frozen = false;
        for (let i = 0; i < 20; i++) r.tick();
        expect(r.plans).toBe(1);
        expect(r.moves).toBeGreaterThanOrEqual(moves);
        expect(said(/TRAVEL WEDGED/)).toBe(0);
    });
});

describe('⛔ replan backoff in doTravel: a frozen bot whose plans each cost 300 ms', () => {
    test('3 expensive re-plans -> TRAVEL BLOCKED once, no more plans while blocked, travelBlocked() for the brain', () => {
        const b = mk({ x: 2738, z: 3560 });
        const r = new Rig(b, { x: 2881, z: 3429 }, 300);
        r.frozen = true;
        for (let i = 0; i < 200; i++) r.tick();
        expect(said(/TRAVEL BLOCKED/)).toBe(1);
        expect(b.travelBlocked()).toBe(true);
        expect(r.plans).toBe(4);                                     // the first plan + 3 re-plans, then nothing
    }, 20_000);
    test('cheap re-plans (a suffix hit) keep the full unwedge ladder', () => {
        const b = mk({ x: 2738, z: 3560 });
        const r = new Rig(b, { x: 2881, z: 3429 }, 0);
        r.frozen = true;
        for (let i = 0; i < 400; i++) r.tick();
        expect(said(/TRAVEL BLOCKED/)).toBe(0);
        expect(said(/rung 4: sidestepping/)).toBeGreaterThan(0);
        expect(b.travelBlocked()).toBe(false);
    });
});
