// AN OPEN GATE'S LEAF THE PLANNER CANNOT SEE.
// A bot stood at (3007,3849) for ~150 s with "TRAVEL WEDGED ... 60t with NO tile and NO waypoint
// progress (idx=1/360)", re-planning the identical 360-tile route south, until it moved on by
// itself. The navgrid route from that tile goes SOUTH along x=3007 (it never passes the gate). The double gate east of it,
// (3008,3849) membergatel 1596 / (3008,3850) membergater 1597, is CLOSED on the map; OPENED, its left leaf loc_1560 lands on
// (3007,3849) with its wall on that tile's SOUTH edge (doubledoors.rs2 open_double_doors_left: door_open(west) = (-1,0),
// angle (0+3)%4 = south) and the right leaf loc_1561 on (3007,3850), north edge. The route's first step
// (3007,3849)->(3007,3848) is then refused by the server, and every planner (static map: gate closed, no leaf) re-plans the
// same step. The gate reverts after 500 ticks (~150 s at the realm's 300 ms tick) = the freeze length.
//
// The fix (leanbot.ts edgeOutReplan, wedge rung 1): mask the route's next tile (the refused step) and re-plan around it on
// the exact rsmod planner. Contrast: a CLOSED gate with no detour is still opened by the door rung (op1 of a closed door).
import { describe, test, expect, afterEach, beforeAll } from 'bun:test';
import { initPathfinding, findLongPath } from '../../../../sdk/pathfinding';
import { LeanBot } from '../leanbot.ts';
import { SimWorld, rsmodCanTravel } from './world.ts';
import { SimHarness } from './harness.ts';

beforeAll(() => { initPathfinding(); }, 180_000);

class TravelBot extends LeanBot {
    constructor() { super(); this.mode = 'combat'; this.quiet = true; this.arrived = true; this.enableDoorTracker(); }
    protected override doCombat(): void { this.warm(); }
}
/** an on-foot follower: walkToExact toward `aim` every tick, the way escortOutTick / walkOnFoot walk (no long trip) */
class FootBot extends LeanBot {
    aim: { x: number; z: number } | null = null; assist = true;
    constructor() { super(); this.mode = 'combat'; this.quiet = true; this.arrived = true; this.enableDoorTracker(); }
    protected override doCombat(): void {
        if (!this.aim) { this.warm(); return; }
        if (this.assist) { const fs = this.footStallAssist(this.aim); if (fs === 'acted') return; if (fs === 'hold') { this.warm(); return; } }
        if (!this.walkToExact(this.aim.x, this.aim.z)) this.warm();
    }
}
const realPlanner = (l: number, sx: number, sz: number, dx: number, dz: number) => findLongPath(l, sx, sz, dx, dz).map(w => ({ x: w.x, z: w.z }));
const START = { x: 3007, z: 3849 };
const cheb = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

let h: SimHarness | null = null;
afterEach(async () => { await h?.stop(); h = null; });

async function withErrors<T>(fn: (lines: string[]) => Promise<T>): Promise<T> {
    const lines: string[] = []; const orig = console.error;
    console.error = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    try { return await fn(lines); } finally { console.error = orig; }
}

async function boot(world: SimWorld, dest: { x: number; z: number }): Promise<TravelBot> {
    const bot = new TravelBot();
    bot.findLongPathFn = realPlanner;
    bot.travelDest = { ...START };
    h = new SimHarness(bot as never, world);
    await h.start();
    bot.travelDest = { ...dest }; bot.travelPath = null; bot.arrived = false;
    return bot;
}
async function runTo(bot: TravelBot, dest: { x: number; z: number }, max: number): Promise<number> {
    let t = 0;
    while (t < max && cheb(h!.world.player, dest) > 6) { await h!.tick(); t++; }
    return t;
}

describe('wedge at an OPEN double gate (its leaf walls our next step)', () => {
    test('rung 1 masks the refused step and walks around the leaf (the live (3007,3849) shape)', async () => {
        await withErrors(async (errs) => {
            const world = new SimWorld(START.x, START.z, rsmodCanTravel());
            // the OPEN gate's leaves: loc_1560 on (3007,3849) south edge, loc_1561 on (3007,3850) north edge
            world.addDoor(3007, 3849, 1560, [[3007, 3849, 0, -1]]);
            world.addDoor(3007, 3850, 1561, [[3007, 3850, 0, 1]]);
            const dest = { x: 3007, z: 3790 };
            const bot = await boot(world, dest);
            // what the client's zone stream said when the gate opened: closed leaves deleted, open leaves added
            const t = bot.doorTracker!;
            t.onLocDel(0, 3008, 3849); t.onLocDel(0, 3008, 3850);
            t.onLocAddChange(0, 3007, 3849, 1560); t.onLocAddChange(0, 3007, 3850, 1561);
            // the static plan really does lead with the walled step
            const plan = realPlanner(0, START.x, START.z, dest.x, dest.z);
            expect(plan.length).toBeGreaterThan(0);
            const ticks = await runTo(bot, dest, 150);
            const wedge = errs.filter(l => l.includes('TRAVEL WEDGED'));
            expect(wedge.length).toBeGreaterThanOrEqual(1);
            expect(wedge[0]!).toContain('masked it');
            expect(wedge[0]!).toContain('doors near:');
            expect(wedge[0]!).toContain('(3008,3849) "Gate" table loc 1596');
            expect(wedge[0]!).toContain('client sees OPEN');
            expect(cheb(h!.world.player, dest)).toBeLessThanOrEqual(6);
            expect(ticks).toBeLessThan(100);   // ONE wedge (24 t) + the walk, not a ladder cycle per sidestep
            expect(world.events.some(e => e.kind === 'door-opened')).toBe(false);   // nothing was opped open (or shut)
        });
    }, 120_000);
});

describe('contrast: a CLOSED gate with no detour is opened', () => {
    test('the bot opens the gate (door rung) and walks through', async () => {
        await withErrors(async () => {
            const world = new SimWorld(START.x, START.z, rsmodCanTravel());
            world.addDoor(3008, 3849, 1596, [[3007, 3849, 1, 0]]);
            world.addDoor(3008, 3850, 1597, [[3007, 3850, 1, 0]]);
            const dest = { x: 3016, z: 3849 };
            const bot = await boot(world, dest);
            await runTo(bot, dest, 200);
            expect(world.events.some(e => e.kind === 'door-opened')).toBe(true);
            expect(cheb(h!.world.player, dest)).toBeLessThanOrEqual(6);
        });
    }, 120_000);
});

describe('ON FOOT (escort-out follow / walkOnFoot): footStallAssist', () => {
    async function foot(world: SimWorld, aim: { x: number; z: number }, assist: boolean, leaf = false): Promise<{ bot: FootBot; t: number }> {
        const bot = new FootBot(); bot.findLongPathFn = realPlanner; bot.assist = assist;
        h = new SimHarness(bot as never, world);
        await h.start();
        if (leaf) { const t = bot.doorTracker!; t.onLocDel(0, 3008, 3849); t.onLocDel(0, 3008, 3850); t.onLocAddChange(0, 3007, 3849, 1560); t.onLocAddChange(0, 3007, 3850, 1561); }
        bot.aim = aim;
        let t = 0;
        while (t < 80 && cheb(h.world.player, aim) > 1) { await h.tick(); t++; }
        return { bot, t };
    }
    const closedGate = () => { const w = new SimWorld(START.x, START.z, rsmodCanTravel()); w.addDoor(3008, 3849, 1596, [[3007, 3849, 1, 0]]); w.addDoor(3008, 3850, 1597, [[3007, 3850, 1, 0]]); return w; };
    const openLeaf = () => { const w = new SimWorld(START.x, START.z, rsmodCanTravel()); w.addDoor(3007, 3849, 1560, [[3007, 3849, 0, -1]]); w.addDoor(3007, 3850, 1561, [[3007, 3850, 0, 1]]); return w; };

    test('a CLOSED gate on the follow path: opened (op1 of the closed loc), then walked through', async () => {
        await withErrors(async () => {
            const world = closedGate();
            const { t } = await foot(world, { x: 3013, z: 3849 }, true);
            expect(world.events.some(e => e.kind === 'door-opened')).toBe(true);
            expect(cheb(h!.world.player, { x: 3013, z: 3849 })).toBeLessThanOrEqual(1);
            expect(t).toBeLessThan(40);
        });
    }, 120_000);
    test('contrast: without the assist the same follower stands at the closed gate', async () => {
        await withErrors(async () => {
            const world = closedGate();
            await foot(world, { x: 3013, z: 3849 }, false);
            expect(cheb(h!.world.player, { x: 3013, z: 3849 })).toBeGreaterThan(1);
        });
    }, 120_000);
    test("an OPEN gate's leaf walls the follow step: walks around it, opens nothing", async () => {
        await withErrors(async () => {
            const world = openLeaf();
            const { t } = await foot(world, { x: 3007, z: 3836 }, true, true);
            expect(cheb(h!.world.player, { x: 3007, z: 3836 })).toBeLessThanOrEqual(1);
            expect(t).toBeLessThan(40);
            expect(world.events.some(e => e.kind === 'door-opened')).toBe(false);
        });
    }, 120_000);
    test("contrast: without the assist the follower stands behind the leaf", async () => {
        await withErrors(async () => {
            const world = openLeaf();
            await foot(world, { x: 3007, z: 3836 }, false, true);
            expect(cheb(h!.world.player, { x: 3007, z: 3836 })).toBeGreaterThan(1);
        });
    }, 120_000);
});
