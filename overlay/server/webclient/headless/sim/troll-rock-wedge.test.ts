// THE SAME STALL FOR EVER on the Troll country climbing rocks:
//   "leg 5 starts at its end (2861,3626) -> arrived, operating loc 3791 (no 0-tile route)"
//   "⛔ TRAVEL WEDGED at (2861,3626)->(2833,3627) ... (idx=0/29); rung 1: re-planning from this tile"
//   "computed 1-corner / 2-tile route (2861,3626)->(2833,3627)"   <- the last two forever, never rung 2.
//
// Content (rev 289, quest_troll.rs2:45-72 [oploc1,troll_climbingrocks_bottom], loc 3791 at (2860,3626)): from the east
// ~forcemove(x-2) walks the climber ONE TILE PER TICK (agility_walk: p_teleport + p_delay(0)) 2861 -> 2860 -> 2859, THEN
// rolls stat_random(agility, 170, 253); a fail exactmoves it 2 back onto the stand (2861), a pass forcemoves on to 2858
// (= transports.json troll-climb-2860-west dest: the edge data is right). On the 2859 tick the bot was within 1 of dest and
// off the stand, so the same-plane stand landing fired a tick early -> the walk leg from the WEST side, the fail put the bot
// back EAST, and (2861,3626) has no walk west (2860/2859 are blocked). Rung 1's re-plan churned the (tile, idx) progress key
// so #twSteps never left rung 1.
//
// Real collision (rsmod), the real multi-level planner (v3 graph + transports), the real travel code; only the server's
// script is hand-modelled. bun test headless/sim/troll-rock-wedge.test.ts
import { describe, test, expect, beforeAll, beforeEach, afterEach } from 'bun:test';
import { initPathfinding, findLongPath } from '../../../../sdk/pathfinding';
import * as navgrid from '../../../../sdk/navgrid/index';
import { planMultiLevel } from '../../../../sdk/navgrid/levels';
import * as rsmod from '../../../vendor/rsmod-pathfinder';
import { CollisionType } from '../../../vendor/rsmod-pathfinder';
import { LeanBot, type MlLeg } from '../leanbot.ts';

type XZ = { x: number; z: number };
const STAND = { x: 2861, z: 3626 }, ROCK = { x: 2860, z: 3626, loc: 3791 }, DEST = { x: 2858, z: 3626 };
const BANK = { level: 0, x: 2655, z: 3283 };   // the live safe-stop goal
const CAPS = { stats: { agility: 40 }, quests: ['death', 'troll'], members: true };
const plan = (from: { level: number; x: number; z: number }) =>
    planMultiLevel(from, BANK, { transports: CAPS, graph: 'v3', reachGate: true, maxPortals: 20 } as never) as unknown as MlLeg[] | null;

beforeAll(() => { initPathfinding(); navgrid.init(); }, 180_000);

class TravelBot extends LeanBot {
    constructor() { super(); this.mode = 'combat'; this.quiet = true; this.arrived = true; }
    protected override doCombat(): void { /* travel only */ }
}

/** The server, by hand: per-tile MOVE steps through REAL collision; the 3791 op scripted as quest_troll.rs2:45-72. */
class RockWorld {
    pos: XZ; route: XZ[] = []; forced: XZ[] = []; climbs = 0; planCalls = 0; tick = 0;
    constructor(public bot: TravelBot, start: XZ, public fails: number, mlPlan: (from: { level: number; x: number; z: number }) => MlLeg[] | null) {
        this.pos = { ...start };
        const b = bot as unknown as Record<string, unknown>;
        b.playerTile = (): XZ => ({ ...this.pos });
        b.out = { pos: 0, p1Enc(): void { }, p1(): void { }, p2(): void { }, p4(): void { } };
        b.warm = (): void => { };
        b.expectAck = (): void => { };
        b.sendMultiMove = (pts: XZ[]): void => { this.route = pts.map(p => ({ ...p })); };
        b.sendPath = (pts: XZ[]): void => { this.route = pts.map(p => ({ ...p })); };
        b.sendMove = (x: number, z: number): void => { this.route = [{ x, z }]; };
        b.opLoc = (x: number, z: number, loc: number): void => {
            if (loc !== ROCK.loc || x !== ROCK.x || z !== ROCK.z || this.forced.length) return;
            if (this.pos.x !== STAND.x || this.pos.z !== STAND.z) return;   // the engine's approach is the stand (east side)
            const fail = this.climbs++ < this.fails;
            // p_delay(0), then agility_walk one tile per tick, then the roll (fail: exactmove 2 back onto the stand)
            this.forced = [{ x: 2861, z: 3626 }, { x: 2860, z: 3626 }, { x: 2859, z: 3626 }, fail ? { ...STAND } : { ...DEST }];
            this.route = [];
        };
        bot.findLongPathFn = (level, sx, sz, dx, dz) => findLongPath(level, sx, sz, dx, dz).map(w => ({ x: w.x, z: w.z }));
        bot.multiLevelPlanFn = ((from: { level: number; x: number; z: number }) => { this.planCalls++; return mlPlan(from); }) as never;
        (bot as unknown as { exitOnStuck: boolean }).exitOnStuck = false;
        bot.loginUser = 'rockwedge';
    }
    step(): void {
        const b = this.bot as unknown as { travelAssist(): boolean; doTravel(): void; tickCount: number };
        if (!b.travelAssist()) b.doTravel();
        if (this.forced.length) { this.pos = this.forced.shift()!; this.route = []; }   // a delayed script: MOVEs are ignored
        else if (this.route.length) {
            const n = this.route[0]!;
            const dx = Math.sign(n.x - this.pos.x), dz = Math.sign(n.z - this.pos.z);
            if (Math.max(Math.abs(n.x - this.pos.x), Math.abs(n.z - this.pos.z)) > 1) this.route = [];   // naive server drops it
            else if (rsmod.canTravel(0, this.pos.x, this.pos.z, dx, dz, 1, 0, CollisionType.NORMAL)) { this.pos = { ...n }; this.route.shift(); }
            else this.route = [];
        }
        b.tickCount++; this.tick++;
    }
    /** run until west of the rock (walking on) or n ticks */
    runUntilWest(n: number): number { for (let i = 0; i < n; i++) { this.step(); if (this.pos.x <= 2852) return i + 1; } return -1; }
}

let captured: string[] = [];
const realLog = console.log, realErr = console.error;
beforeEach(() => {
    captured = [];
    console.log = (...a: unknown[]): void => { captured.push(a.join(' ')); };
    console.error = (...a: unknown[]): void => { captured.push(a.join(' ')); };
});
afterEach(() => { console.log = realLog; console.error = realErr; });
const said = (re: RegExp): string[] => captured.filter(l => re.test(l));

describe('the data and the map (no bot)', () => {
    test('(2861,3626) has no walk west (2860/2859 blocked): the live 1-corner route; (2858,3626) walks on', () => {
        const ct = (x: number, dx: number) => rsmod.canTravel(0, x, 3626, dx, 0, 1, 0, CollisionType.NORMAL);
        expect(ct(2861, -1)).toBe(false);
        expect(ct(2859, -1)).toBe(true);
        expect(findLongPath(0, 2861, 3626, 2833, 3627).length).toBe(1);   // live: "computed 1-corner / 2-tile route"
        expect(findLongPath(0, 2858, 3626, 2833, 3627).length).toBeGreaterThan(5);
    });
    test('a multi-level re-plan FROM the wedge tile leads with the 3791 climb, stand (2861,3626) -> dest (2858,3626)', () => {
        const p = plan({ level: 0, x: 2861, z: 3626 })!;
        expect(p).not.toBeNull();
        expect(p[0]!.portal).toMatchObject({ id: 'troll-climb-2860-west', locId: 3791, x: 2860, z: 3626, stand: STAND, dest: { level: 0, ...DEST } });
        // and the next leg is the live wedged one: (2858,3626) .. (2833,3627)
        expect(p[1]!.waypoints[p[1]!.waypoints.length - 1]).toMatchObject({ x: 2833, z: 3627 });
    }, 60_000);
});

describe('⛔ the live wedge, on the real travel code', () => {
    test('STAND LANDING SETTLE: a failed 3791 climb (back onto the stand) is not a landing; the retry crosses', () => {
        const bot = new TravelBot();
        const w = new RockWorld(bot, STAND, 1, plan);
        bot.startMultiTravel(BANK.level, BANK.x, BANK.z);
        const t = w.runUntilWest(150);
        realLog(`[troll-rock] settle: west of the rock after ${t} t, ${w.climbs} climb ops`);
        expect(said(/climbed to \(0,2859,3626\)/)).toEqual([]);   // pre-fix: the 2859 tick of the forcemove "landed"
        expect(said(/TRAVEL WEDGED at \(2861,/)).toEqual([]);
        expect(w.climbs).toBe(2);                                // fail, then the re-op on the stand passes
        expect(t).toBeGreaterThan(0);
    }, 60_000);

    test('SAME RE-PLAN ESCALATION: already on the far-side walk leg at (2861,3626), rung 1 escalates to a multi-level re-plan', () => {
        const bot = new TravelBot();
        // the state the false landing left live: the plan's walk leg (2858,3626)..(2833,3627) active while we stand EAST
        const live = plan({ level: 0, x: 2861, z: 3626 })!;
        let first = true;
        const w = new RockWorld(bot, STAND, 0, from => { if (first) { first = false; return live.slice(1); } return plan(from); });
        bot.startMultiTravel(BANK.level, BANK.x, BANK.z);
        const t = w.runUntilWest(600);
        realLog(`[troll-rock] escalation: west of the rock after ${t} t, ${w.planCalls} ML plans, ${captured.filter(l => /rung 1/.test(l)).length} rung-1 lines`);
        const r1 = said(/TRAVEL WEDGED at \(2861,362[67]\)->\(2833,3627\).*rung 1: re-planning from this tile/);
        expect(r1.length).toBeGreaterThan(0);                       // it is the live wedge
        expect(said(/dropping the multi-level plan/).length).toBe(1);  // pre-fix: never; rung 1 forever (40+ min live)
        expect(w.planCalls).toBeGreaterThanOrEqual(2);
        expect(t).toBeGreaterThan(0);                                // crossed the rock and walked on
    }, 120_000);
});
