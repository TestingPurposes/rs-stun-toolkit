// lc-selfpos.test.ts — the leanclient's view of its OWN tile across walk-driven scene rebuilds.
//
// Seen once: the same 360-tile route south re-planned every 6 t; then the next status read (3007,3717) idx=131.
// The question was whether the CLIENT's own position (mapBuildBase + localPlayer.routeX[0]) had gone stale while the server
// walked it. This suite drives the REAL LeanBot decode loop (CoopHarness, which re-centres the scene on a WALK exactly like
// BuildArea.rebuildNormal: outside zones centre-4 .. centre+5 -> REBUILD_NORMAL before that cycle's PLAYER_INFO) along that
// exact trip and checks the client tile against the server tile EVERY tick, through ~10 rebuilds and a mid-walk teleport.
//
// Plus the new instruments: the rebuild audit (our tile must lie in the centre zone the server just built around us), the
// self-pos diagnostics on every travel-wedge rung.
import { describe, test, expect, afterEach } from 'bun:test';
import { CoopWorld, CoopHarness } from './coop.ts';
import { LeanBot } from '../leanbot.ts';
import { openField } from './world.ts';
import { linePath } from './harness.ts';

class TravelBot extends LeanBot {
    constructor() { super(); this.mode = 'combat'; this.quiet = true; this.arrived = true; }
    protected override doCombat(): void { this.warm(); }
}

const START = { x: 3007, z: 3849 };   // the live freeze tile (x 3007 = last column of map square 46)
const RALLY = { x: 3094, z: 3491 };   // the live destination
const tileOf = (b: LeanBot) => ({ x: b.mapBuildBaseX + b.localPlayer.routeX[0]!, z: b.mapBuildBaseZ + b.localPlayer.routeZ[0]! });

let h: CoopHarness | null = null;
afterEach(async () => { await h?.stop(); h = null; });

/** capture stderr lines for the duration of fn */
async function withErrors<T>(fn: (lines: string[]) => Promise<T>): Promise<T> {
    const lines: string[] = []; const orig = console.error;
    console.error = (...a: unknown[]) => { lines.push(a.map(String).join(' ')); };
    try { return await fn(lines); } finally { console.error = orig; }
}

async function boot(name: string, index: number, canTravel = openField()): Promise<{ bot: TravelBot; world: CoopWorld }> {
    const world = new CoopWorld(canTravel);
    h = new CoopHarness(world);
    const bot = new TravelBot();
    bot.findLongPathFn = (_l, sx, sz, dx, dz) => linePath(sx, sz, dx, dz);
    h.add({ bot: bot as any, name, index, x: START.x, z: START.z });
    await h.start();
    bot.travelDest = { ...RALLY }; bot.travelPath = null; bot.arrived = false;
    return { bot, world };
}

describe('leanclient self-position across walk rebuilds', () => {
    test('(3007,3849) -> (3094,3491): the client tile equals the server tile EVERY tick, through every rebuild', async () => {
        const { bot } = await boot('selfpos1', 11);
        let ticks = 0, mismatches = 0, first = '';
        const zones = new Set<string>();
        while (!bot.arrived && ticks < 600) {
            await h!.tick(); ticks++;
            const srv = h!.playerOf('selfpos1'), cli = tileOf(bot);
            if (srv.x !== cli.x || srv.z !== cli.z) { mismatches++; first ||= `t${ticks}: server (${srv.x},${srv.z}) client (${cli.x},${cli.z})`; }
            zones.add(`${bot.mapBuildCentreZoneX},${bot.mapBuildCentreZoneZ}`);
        }
        expect(first).toBe('');
        expect(mismatches).toBe(0);
        expect(bot.arrived).toBe(true);
        expect(bot.rebuildCount).toBeGreaterThanOrEqual(8);   // ~358 tiles south / ~40 per re-centre, plus the login one
        expect(zones.size).toBeGreaterThanOrEqual(8);
        expect(bot.selfPosDesyncs).toBe(0);                    // every rebuild audit passed
        expect(bot.selfMoveTick).toBeGreaterThan(0);
    }, 60_000);

    test('a teleport mid-walk (out of scene) re-anchors exactly, and the walk after it still tracks', async () => {
        const { bot } = await boot('selfpos2', 12);
        let ticks = 0, mismatches = 0;
        for (; ticks < 30; ticks++) await h!.tick();
        h!.playerOf('selfpos2').teleport(3087, 3500);   // a glory-style jump next to the rally
        while (!bot.arrived && ticks < 200) {
            await h!.tick(); ticks++;
            const srv = h!.playerOf('selfpos2'), cli = tileOf(bot);
            if (srv.x !== cli.x || srv.z !== cli.z) mismatches++;
        }
        expect(mismatches).toBe(0);
        expect(bot.arrived).toBe(true);
        expect(bot.selfPosDesyncs).toBe(0);
    }, 60_000);

    test('the rebuild audit catches a stale own tile (the old base/routeX travel-desync shape)', async () => {
        await withErrors(async (errs) => {
            const { bot } = await boot('selfpos3', 13);
            for (let t = 0; t < 10; t++) await h!.tick();
            // corrupt OUR tile by one zone, the shape of the old un-rebased REBUILD bug: base and routeX disagree
            for (let i = 0; i < 10; i++) bot.localPlayer.routeZ[i]! += 8;
            let ticks = 0;
            while (bot.selfPosDesyncs === 0 && ticks < 120) { await h!.tick(); ticks++; }
            expect(bot.selfPosDesyncs).toBeGreaterThanOrEqual(1);
            expect(bot.lastSelfPosDesync).not.toBeNull();
            await h!.tick();
            expect(errs.some(l => l.includes('SELF-POS DESYNC after REBUILD') && l.includes('selfpos base='))).toBe(true);
        });
    }, 60_000);

    test('a wedge rung logs the self-pos diagnostics', async () => {
        await withErrors(async (errs) => {
            const { bot } = await boot('selfpos4', 14, () => false);   // nothing is walkable: the server never moves us
            for (let t = 0; t < 40; t++) await h!.tick();
            const rung = errs.find(l => l.includes('TRAVEL WEDGED'));
            expect(rung).toBeDefined();
            for (const k of ['selfpos base=(', 'centreZone=(', 'route0=(', 'abs=(3007,3849)', 'lastPI=t', 'selfOp=idle', 'rebuilds=']) expect(rung!).toContain(k);
            expect(bot.selfPosDesyncs).toBe(0);
        });
    }, 90_000);
});
