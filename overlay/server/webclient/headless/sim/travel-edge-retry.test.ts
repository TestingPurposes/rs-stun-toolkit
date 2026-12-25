// TRAVEL EDGE RETRY: a failed glider chain is not planned again for the same goal.
// LIVE: "MULTI-LEVEL plan 3 legs -> (0,2987,3963) from (2655,3283) | leg0: 88wp [2655,3283]..[2847,3498] CLIMB | leg1: 1wp
// [2465,3501]..[2465,3501] CLIMB | leg2: 109wp [3320,3430]..[2987,3963]", then plans "keep ending 642 / 534 / 499 tiles short"
// and "cannot reach". The plan is v3's travel pass (levels.ts planTravel): Grand Tree complete -> walk up White Wolf Mountain to
// the Sindarpos glider, fly to Ta Quir Priw, fly on to Lemanto Andra (the Digsite; that pilot has crashed: no flight back),
// then walk 577 tiles through the Paterdomus members gate and across the whole Wilderness (938 t against the 1053 t walk).
// Every re-plan for the same goal returned the SAME chain: nothing remembered that it had failed.
//
// Fix (leanbot.ts TRAVEL EDGE RETRY): a trip toward a goal that restarts without having arrived drops that trip's untaken
// `travel` rows (gliders, spirit trees, carts: optional by definition, the walk exists) for that goal; the re-plan walks.
import { describe, test, expect, afterEach, beforeAll, setDefaultTimeout } from 'bun:test';
import { initPathfinding, findLongPath, isTileWalkable } from '../../../../sdk/pathfinding';
import { planMultiLevel, type Leg, type TransportCaps, type PlanOpts } from '../../../../sdk/navgrid/levels.ts';
import { LeanBot } from '../leanbot.ts';
import { SimWorld, rsmodCanTravel } from './world.ts';
import { SimHarness } from './harness.ts';

setDefaultTimeout(180_000);
beforeAll(() => { initPathfinding(); }, 180_000);

const BANK = { level: 0, x: 2655, z: 3283 };
const GOAL = { level: 0, x: 2987, z: 3963 };
const GLIDERS = ['glider-sindarpos-taquirpriw', 'glider-taquirpriw-lemantoandra'];
const BASE: TransportCaps = { items: [995], coins: 5000, stats: { agility: 1, woodcutting: 1 }, hasAxe: false };
const LB_V3: PlanOpts = { graph: 'v3', reachGate: true, maxPortals: 20, cache: false };
const ids = (p: Leg[] | null) => (p ?? []).flatMap(l => (l.portal?.id ? [l.portal.id] : []));
const cheb = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
const tiles = (p: Leg[]) => p.flatMap(l => {
    const out: Array<{ x: number; z: number }> = [];
    for (let i = 1; i < l.waypoints.length; i++) {
        let { x, z } = l.waypoints[i - 1]!; const b = l.waypoints[i]!;
        while (x !== b.x || z !== b.z) { x += Math.sign(b.x - x); z += Math.sign(b.z - z); out.push({ x, z }); }
    }
    return out;
});

describe('planner: Ardougne bank -> a goal at (2987,3963)', () => {
    test('Grand Tree complete: the live glider chain (Sindarpos -> Ta Quir Priw -> Lemanto Andra)', () => {
        const p = planMultiLevel(BANK, GOAL, { ...LB_V3, transports: { ...BASE, quests: ['grandtree'] } });
        expect(ids(p)).toEqual(GLIDERS);
        expect(p!.map(l => l.waypoints[0]!)).toEqual([{ x: 2655, z: 3283 }, { x: 2465, z: 3501 }, { x: 3320, z: 3430 }]);
    });
    test('with only the gliders denied the travel pass picks the next chain to the far side (the spirit tree to Varrock)', () => {
        const p = planMultiLevel(BANK, GOAL, { ...LB_V3, transports: { ...BASE, quests: ['grandtree'], deny: GLIDERS } });
        expect(ids(p)).toEqual(['spirittree-stronghold-varrock']);
    });
    test('Grand Tree not complete, or the travel pass off for this goal: one on-foot leg, north through the Wilderness west of the Lava Maze', () => {
        for (const o of [{ transports: { ...BASE, quests: [] } }, { transports: { ...BASE, quests: ['grandtree'], deny: GLIDERS }, travel: false }]) {
            const p = planMultiLevel(BANK, GOAL, { ...LB_V3, ...o });
            expect(p).not.toBeNull();
            expect(ids(p)).toEqual([]);
            expect(p!).toHaveLength(1);
            expect(cheb(p![0]!.waypoints.at(-1)!, GOAL)).toBeLessThanOrEqual(1);
            const t = tiles(p!);
            // the Lava Maze is x 3060-3120, z 3810-3870: deep Wilderness on this route stays west of x 3000
            expect(t.filter(w => w.z >= 3780).every(w => w.x <= 3000)).toBe(true);
            // it never goes east of Taverley (no Varrock / Digsite detour)
            expect(Math.max(...t.map(w => w.x))).toBeLessThan(3000);
        }
    });
    test('the goal tile: walkable, outside the agility course, reached through the wild members gate (2947-2948,3904)', () => {
        expect(isTileWalkable(0, GOAL.x, GOAL.z)).toBe(true);
        const p = planMultiLevel(BANK, GOAL, { ...LB_V3, transports: { ...BASE, quests: [] } })!;
        const t = tiles(p);
        expect(t.some(w => (w.x === 2947 || w.x === 2948) && w.z === 3904)).toBe(true);
        // the wilderness agility course pen is x 2989-3007, z 3931-3965: the route never enters it
        expect(t.some(w => w.x >= 2989 && w.x <= 3007 && w.z >= 3931 && w.z <= 3965)).toBe(false);
    });
});

class TravelBot extends LeanBot {
    logs: string[] = [];
    constructor() { super(); this.mode = 'combat'; this.quiet = true; this.arrived = true; this.enableDoorTracker(); }
    protected override doCombat(): void { this.warm(); }
    // this file pins the OLD drop rule (every untaken row): its short trip never leaves leg 0. TRAVEL DROP REACHED (default ON
    // , travel-drop.ts) would keep the gliders on legs it never reached; that rule has its own test.
    protected override travelDropReachedOn(): boolean { return false; }
}
let h: SimHarness | null = null;
afterEach(async () => { await h?.stop(); h = null; });

async function boot(): Promise<TravelBot> {
    const bot = new TravelBot();
    bot.findLongPathFn = (l, sx, sz, dx, dz) => findLongPath(l, sx, sz, dx, dz).map(w => ({ x: w.x, z: w.z }));
    bot.multiLevelPlanFn = (from, to, o) => planMultiLevel(from, to, { ...o, ...LB_V3 }) as never;
    bot.mlTransports = true;
    bot.mlTransportOpts = { quests: ['grandtree'] };
    bot.travelDest = { x: BANK.x, z: BANK.z };
    h = new SimHarness(bot as never, new SimWorld(BANK.x, BANK.z, rsmodCanTravel()));
    await h.start();
    return bot;
}
async function planned(bot: TravelBot): Promise<Leg[]> {
    for (let i = 0; i < 10 && !(bot as any).mlPlan; i++) await h!.tick();
    expect((bot as any).mlPlan).not.toBeNull();
    return (bot as any).mlPlan as Leg[];
}
async function withLogs<T>(fn: (lines: string[]) => Promise<T>): Promise<T> {
    const lines: string[] = []; const orig = console.log;
    console.log = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    try { return await fn(lines); } finally { console.log = orig; }
}

describe('LeanBot: a failed trip drops its untaken travel rows for that goal', () => {
    test('the re-plan after a short trip walks; the drop is logged once; a mid-trip re-issue drops nothing', async () => {
        await withLogs(async (lines) => {
            const bot = await boot();
            bot.startMultiTravel(GOAL.level, GOAL.x, GOAL.z);
            expect(ids(await planned(bot))).toEqual(GLIDERS);   // trip 1: the live chain
            // the caller re-issues the same goal while the trip is still running: not a failure
            bot.startMultiTravel(GOAL.level, GOAL.x, GOAL.z);
            expect(ids(await planned(bot))).toEqual(GLIDERS);
            expect(lines.some(l => l.includes('TRAVEL EDGE DROPPED'))).toBe(false);
            for (let i = 0; i < 5; i++) await h!.tick();
            bot.arrived = true; bot.travelPath = null;
            bot.startMultiTravel(GOAL.level, GOAL.x, GOAL.z);
            const p3 = await planned(bot);
            expect(ids(p3)).toEqual([]);
            expect(p3).toHaveLength(1);
            expect(cheb(p3[0]!.waypoints.at(-1)!, GOAL)).toBeLessThanOrEqual(1);
            const drop = lines.filter(l => l.includes('TRAVEL EDGE DROPPED'));
            expect(drop).toHaveLength(1);
            expect(drop[0]).toContain('glider-sindarpos-taquirpriw, glider-taquirpriw-lemantoandra');
            expect(bot.mlTravelDenied(`${GOAL.level},${GOAL.x},${GOAL.z}`)).toEqual(GLIDERS);
            // another goal keeps every row (the drop is per goal)
            expect(bot.mlTravelDenied('0,3290,3200')).toEqual([]);
        });
    });
    // A trip cut short on purpose read as a glider failure: "TRAVEL EDGE DROPPED toward (0,2655,3283) for 30 min: glider-...".
    // startMultiTravel(.., cut = true) is no failure: the rows stay, the re-plan is the same chain.
    test('a trip ended by a deliberate cut (startMultiTravel cut=true) drops nothing', async () => {
        await withLogs(async (lines) => {
            const bot = await boot();
            bot.startMultiTravel(GOAL.level, GOAL.x, GOAL.z);
            expect(ids(await planned(bot))).toEqual(GLIDERS);
            for (let i = 0; i < 5; i++) await h!.tick();
            bot.arrived = true; bot.travelPath = null;   // the caller cut the trip on purpose
            bot.startMultiTravel(GOAL.level, GOAL.x, GOAL.z, true);
            expect(ids(await planned(bot))).toEqual(GLIDERS);
            expect(lines.some(l => l.includes('TRAVEL EDGE DROPPED'))).toBe(false);
            expect(bot.mlTravelDenied(`${GOAL.level},${GOAL.x},${GOAL.z}`)).toEqual([]);
        });
    });
});
