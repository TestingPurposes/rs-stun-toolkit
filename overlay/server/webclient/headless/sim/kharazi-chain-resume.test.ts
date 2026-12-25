// A walk to (2775,2891), inside the Kharazi jungle:
// "EMPTY ROUTE #1..#3 (0,2816,2938)->(2775,2891)", "TRAVEL WEDGED at (2816,2938)", "keeps ending 47 tiles short (17 plans)".
// (2816,2938) is the Kharazi mid-chain pocket: the first chop (plant 2893 @2816,2939) teleports you 2 tiles south onto it
// (jungle_tree.rs2:131-158), plant 2892 @(2816,2937) still stands south. kharazi-jungle-in/out were ONE stand -> dest edge
// each, so a re-plan from the pocket had no edge out: NO PLAN for the goal AND for the bank (2615,3332). CHAIN RESUME
// (levels.ts chainResumeRows) adds `<id>@k` rows: stand = step k's from, the rest of the chain. Offline (no engine):
//   bun test server/webclient/headless/sim/kharazi-chain-resume.test.ts
import { test, expect, setDefaultTimeout } from 'bun:test';
setDefaultTimeout(120_000);
const { initPathfinding } = await import('../../../../sdk/pathfinding');
const { planMultiLevel, allTransports } = await import('../../../../sdk/navgrid/levels.ts');
const { controlBoolCfg } = await import('../travel-drop.js');
initPathfinding();
const POCKET = { level: 0, x: 2816, z: 2938 }, GOAL = { level: 0, x: 2775, z: 2891 }, BANK = { level: 0, x: 2615, z: 3332 };
const CAPS = { items: [975, 1359, 995], coins: 500, worn: [], quests: ['legends'], questsStarted: ['legends'], stats: { agility: 50, woodcutting: 50, strength: 50 }, hasAxe: true };
const plan = (from: any, to: any, caps: any) => planMultiLevel(from, to, { graph: 'v3', reachGate: true, maxPortals: 20, transports: caps, cache: false } as any);
const ids = (p: any[] | null) => (p ?? []).map(l => l.portal?.id ?? '-');
const end = (p: any[] | null) => p?.at(-1)?.waypoints.at(-1);

test('resume rows: one per later chain step, same dest + req, stand = that step\'s from', () => {
    const r = allTransports().filter(t => t.id === 'kharazi-jungle-in@1' || t.id === 'kharazi-jungle-out@1');
    expect(r.map(t => [t.id, t.stand, t.locId, t.dest, (t.action as any).steps.length, t.resumeOf])).toEqual([
        ['kharazi-jungle-in@1', { x: 2816, z: 2938 }, 2892, { level: 0, x: 2816, z: 2936 }, 1, 'kharazi-jungle-in'],
        ['kharazi-jungle-out@1', { x: 2816, z: 2938 }, 2893, { level: 0, x: 2816, z: 2940 }, 1, 'kharazi-jungle-out'],
    ]);
    expect(r.every(t => (t.req as any)?.quests?.[0] === 'legends' && (t.req as any).items?.[0] === 975 && (t.req as any).axe)).toBe(true);
    // a 3-step chain (Shilo stepping stones) gets @1 and @2
    expect(allTransports().filter(t => t.resumeOf === 'shilo-stones-north').map(t => t.id)).toEqual(['shilo-stones-north@1', 'shilo-stones-north@2']);
});

test('the pocket (2816,2938) plans to a goal inside the jungle (chop 2892 = in@1) and out to the bank (chop 2893 = out@1)', () => {
    const d = plan(POCKET, GOAL, CAPS);
    expect(ids(d)[0]).toBe('kharazi-jungle-in@1'); expect(end(d)).toEqual({ x: 2775, z: 2891 });
    const b = plan(POCKET, BANK, CAPS);
    expect(ids(b)[0]).toBe('kharazi-jungle-out@1'); expect(end(b)).toEqual({ x: 2615, z: 3332 });
});

test('toggle chainResume=false = the old edge set (no plan out of the pocket); stand plans unchanged; no Legends = no plan', () => {
    const off = { ...CAPS, chainResume: false };
    expect(plan(POCKET, GOAL, off)).toBeNull();
    expect(plan(POCKET, BANK, off)).toBeNull();
    expect(ids(plan({ level: 0, x: 2816, z: 2940 }, GOAL, off))[0]).toBe('kharazi-jungle-in');
    expect(ids(plan({ level: 0, x: 2816, z: 2940 }, GOAL, CAPS))[0]).toBe('kharazi-jungle-in');   // the full chain still wins from the stand
    expect(plan(POCKET, GOAL, { ...CAPS, quests: [], questsStarted: [] })).toBeNull();
    expect(plan(POCKET, GOAL, { ...CAPS, deny: ['kharazi-jungle-in'] })).toBeNull();   // a denied edge hides its resume rows too
    expect(controlBoolCfg({}, 'acct3', 'chainResume', true)).toBe(true);
    expect(controlBoolCfg({ all: { chainResume: false } }, 'acct3', 'chainResume', true)).toBe(false);
    expect(controlBoolCfg({ all: { chainResume: false }, acct3: { chainResume: true } }, 'acct3', 'chainResume', true)).toBe(true);
});
