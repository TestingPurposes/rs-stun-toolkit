// GATE CUT (live): skill / worn-kit gated doors (sdk/navgrid/skill-gated-doors.json) close for a
// planner caller whose transports caps cannot open them. The door list must carry the SAME gate the route judge reads
// (data/obstacles.json, route-feasibility.ts): any drift fails here.
// bun test server/webclient/headless/sim/gated-doors.test.ts
import { test, expect, describe } from 'bun:test';
import { readFileSync } from 'fs';
import { planMultiLevel, gateCutIds, skillGatedDoors, gateStats, type Leg } from '../../../../sdk/navgrid/levels.ts';

const OBST = JSON.parse(readFileSync(new URL('../data/obstacles.json', import.meta.url), 'utf8')) as
    { entries: Array<{ locId: number; internal: string; name: string; cls: string; ops: Array<{ op: number; source: string | null; reqs: any[] }> }> };
const byId = new Map(OBST.entries.map(e => [e.locId, e]));
/** the obstacles.json op1 gate in TransportReq form (null = it holds something a door cut cannot model) */
function reqOf(locId: number): { stats?: Record<string, number>; worn?: number[]; members?: boolean } | null {
    const op = byId.get(locId)?.ops.find(o => o.op === 1);
    if (!op) return null;
    const r: { stats?: Record<string, number>; worn?: number[]; members?: boolean } = {};
    for (const q of op.reqs) {
        if (q.kind === 'level' && typeof q.level === 'number') (r.stats ??= {})[q.skill] = q.level;
        else if (q.kind === 'item' && q.worn && !q.strength) r.worn = [...(r.worn ?? []), ...q.objIds];
        else if (q.kind === 'members') r.members = true;
        else return null;
    }
    return r.stats || r.worn ? r : null;
}
const APRON = 1757;
const NO = { items: [], coins: 0, stats: { crafting: 1 }, worn: [] as number[] };
const APRON_ONLY = { items: [APRON], coins: 0, stats: { crafting: 1 }, worn: [APRON] };
const LVL_ONLY = { items: [], coins: 0, stats: { crafting: 40 }, worn: [] as number[] };
const OK = { items: [APRON], coins: 0, stats: { crafting: 40 }, worn: [APRON] };
const CRAFT_ID = 'crafting_guild_door@2933,3289';
const OUT = { level: 0, x: 2933, z: 3286 }, IN = { level: 0, x: 2933, z: 3292 };   // the door's wall: z 3288|3289, guild north
const crosses = (p: Leg[] | null) => !!p && p.some(l => l.waypoints.some(w => w.x === 2933 && w.z >= 3289));

describe('skill-gated-doors.json = the route judge gate (obstacles.json)', () => {
    test('every entry: same req + cite as obstacles.json op1', () => {
        const g = skillGatedDoors();
        expect(g.length).toBeGreaterThanOrEqual(17);
        for (const d of g) {
            const r = reqOf(d.locId);
            expect({ id: d.id, req: r }).toEqual({ id: d.id, req: d.req as any });
            expect(byId.get(d.locId)!.ops.find(o => o.op === 1)!.source).toBe(`server/content/scripts/${d.cite}`);
        }
    });
    test('sweep: every level / worn-kit only door or gate in obstacles.json is listed (or excluded with a reason)', () => {
        const EXCLUDED: Record<number, string> = {
            4787: 'mm_bamboo_largedoor: a shape-10 loc (Ape Atoll), not a masked wall door',
            4788: 'mm_bamboo_largedoor_left: same',
            5131: 'waa_trapdoor: the trapdoor down to the werewolf agility course (ring of charos), a ladder and not a wall door',
            5132: 'waa_trapdoor_open: same',
        };
        const listed = new Set(skillGatedDoors().map(d => d.locId));
        const missing = OBST.entries.filter(e => /door|gate/i.test(`${e.name} ${e.internal}`) && reqOf(e.locId) && !listed.has(e.locId) && !EXCLUDED[e.locId])
            .map(e => `${e.locId} ${e.internal}`);
        expect(missing).toEqual([]);
    });
    test('the crafting guild gate is crafting 40 AND a worn brown apron (crafting_guild.rs2:1)', () => {
        expect(skillGatedDoors().find(d => d.id === CRAFT_ID)!.req).toEqual({ stats: { crafting: 40 }, worn: [APRON] });
    });
});

describe('gate cut in the planner', () => {
    test('gateCutIds: closed unless BOTH the level and the worn apron are met; no caps = nothing cut', () => {
        expect(gateCutIds({})).toEqual([]);
        expect(gateCutIds({ transports: NO })).toContain(CRAFT_ID);
        expect(gateCutIds({ transports: APRON_ONLY })).toContain(CRAFT_ID);
        expect(gateCutIds({ transports: LVL_ONLY })).toContain(CRAFT_ID);
        expect(gateCutIds({ transports: OK })).not.toContain(CRAFT_ID);
    });
    test('gateStats reads the engine stat order', () => {
        const lv = Array.from({ length: 21 }, (_, i) => i + 1);
        expect(gateStats(lv)).toEqual({ strength: 3, ranged: 5, magic: 7, cooking: 8, fishing: 11, crafting: 13, mining: 15 });
    });
    test('crafting 1: no plan walks into the guild; crafting 40 + apron worn: it does; the door re-opens after the query', () => {
        expect(crosses(planMultiLevel(OUT, IN, { cache: false }))).toBe(true);           // no caps: the old open mask
        expect(crosses(planMultiLevel(OUT, IN, { cache: false, transports: NO }))).toBe(false);
        expect(crosses(planMultiLevel(IN, OUT, { cache: false, transports: APRON_ONLY }))).toBe(false);
        expect(crosses(planMultiLevel(OUT, IN, { cache: false, transports: OK }))).toBe(true);
        expect(crosses(planMultiLevel(OUT, IN, { cache: false }))).toBe(true);           // restored in finally
    }, 120_000);
    test('the cut key keeps cached plans apart (a crafting-1 null never served to an apron bot, or the reverse)', () => {
        const a = planMultiLevel(OUT, IN, { transports: OK });
        const b = planMultiLevel(OUT, IN, { transports: NO });
        expect(crosses(a)).toBe(true);
        expect(crosses(b)).toBe(false);
    }, 120_000);
});
