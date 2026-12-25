// A trip to (2961,3024) inside the Karamja shipyard: "travel to (2961,3024,L0) keeps ending
// 75 tiles short (17 plans)", standing at (2925,2949).
// (2925,2949) is the MIDDLE Shilo river stepping stone (loc 2334; 2335 @z2948, 2333 @z2950; shortcuts.rs2:228-271): a
// mid-chain stop. All 8 neighbours are river, so reach.ts minPortalsTo had no start component and refused every plan,
// although the CHAIN RESUME rows shilo-stones-north@2 / shilo-stones-south@2 stand exactly there. Fix: reach.ts ISLAND
// POCKET (seed hop 1 from the edges standing on the source tile). The route: stones north -> shipyard gate (Grand Tree) -> the goal.
// Offline (no engine):
//   bun test server/webclient/headless/sim/shilo-stone-pocket.test.ts
import { test, expect, setDefaultTimeout } from 'bun:test';
setDefaultTimeout(180_000);
const { initPathfinding } = await import('../../../../sdk/pathfinding');
const { planMultiLevel, reachCheck } = await import('../../../../sdk/navgrid/levels.ts');
initPathfinding();
const STONE = { level: 0, x: 2925, z: 2949 }, GOAL = { level: 0, x: 2961, z: 3024 }, BANK = { level: 0, x: 2655, z: 3283 };
const CAPS = { items: [975, 952, 1359, 995], coins: 3000, worn: [], quests: ['grandtree'], questsStarted: [], stats: { agility: 50, woodcutting: 50 }, hasAxe: true };
const O = (caps: any) => ({ graph: 'v3', reachGate: true, maxPortals: 20, transports: caps, cache: false } as any);
const plan = (from: any, to: any, caps: any = CAPS) => planMultiLevel(from, to, O(caps));
const ids = (p: any[] | null) => (p ?? []).map(l => l.portal?.id ?? '-');
const end = (p: any[] | null) => p?.at(-1)?.waypoints.at(-1);
const cheb = (a: any, b: any) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

test('the middle stone (2925,2949) plans to the shipyard: resume the stones north, then the shipyard gate', () => {
    expect(reachCheck(STONE, GOAL, O(CAPS))).not.toBeNull();
    const p = plan(STONE, GOAL);
    expect(ids(p)[0]).toBe('shilo-stones-north@2');
    expect(ids(p)).toContain('karamja-shipyard-in');
    expect(cheb(end(p), GOAL)).toBeLessThanOrEqual(1);
});

test('the middle stone plans to the Ardougne bank, and the bank plans to the goal', () => {
    const b = plan(STONE, BANK);
    expect(b).not.toBeNull();
    expect(cheb(end(b), BANK)).toBeLessThanOrEqual(1);
    const d = plan(BANK, GOAL);
    expect(d).not.toBeNull();
    expect(cheb(end(d), GOAL)).toBeLessThanOrEqual(1);
});

test('the south stone side: (2925,2947) and the south bank reach the goal too', () => {
    for (const from of [{ level: 0, x: 2925, z: 2947 }, { level: 0, x: 2925, z: 2944 }]) {
        const p = plan(from, GOAL);
        expect(cheb(end(p), GOAL)).toBeLessThanOrEqual(1);
    }
});

test('gates unchanged: no Grand Tree = no way to the goal (bank still plans); chainResume=false = the old null', () => {
    const noGt = { ...CAPS, quests: [] };
    expect(plan(STONE, GOAL, noGt)).toBeNull();
    expect(plan(STONE, BANK, noGt)).not.toBeNull();
    expect(plan(STONE, GOAL, { ...CAPS, chainResume: false })).toBeNull();
    // a pure river tile with no stand row is still refused (no 0-portal walk across the river)
    expect(reachCheck({ level: 0, x: 2926, z: 2949 }, GOAL, O(CAPS))).toBeNull();
});
