// A glider trip to a deep-wilderness goal north of Edgeville. Log: "TRAVELING (2739,3369)->(2847,3498)", "policy 'transport' /^Can you take me on
// the glider/i", "transport glider-sindarpos-taquirpriw: IF_BUTTON 825 on modal 802", "climbed to (3,2464,3501) -> leg 1", then
// the same glider prompt again. Read as "the wrong direction + a dialog re-trigger"; it is neither:
//  - the plan is v3's travel pass (levels.ts planTravel): Sindarpos -> Ta Quir Priw -> Lemanto Andra (the Digsite), then walk.
//    Every glider flight has Ta Quir Priw at one end (gnome_glider.rs2:14-19), so the Grand Tree hop is the HUB, not a detour;
//    the chain beats the walk by ~140 tiles here. The second prompt is leg 2 (glider-taquirpriw-lemantoandra) asking for itself.
//  - the 'transport' dialog rule only exists while the running leg IS an npc transport with `choose` (mlTransportDialog).
//  - the defect: mlTransportModal kept its click state per MODAL ID. Leg 2's glidermap is the same modal 802 a few ticks after
//    leg 1's click, so it inherited leg 1's `first` and, past 24 t, was refused unclicked: the dismiss shut the map and the npc
//    re-op asked the pilot again. Now the state is per climb (leg + climb start).
import { describe, test, expect, beforeAll, setDefaultTimeout } from 'bun:test';
import { initPathfinding } from '../../../../sdk/pathfinding';
import { planMultiLevel, planCost, allTransports, type Leg, type TransportCaps, type PlanOpts } from '../../../../sdk/navgrid/levels.ts';
import { LeanBot } from '../leanbot.ts';

setDefaultTimeout(180_000);
beforeAll(() => { initPathfinding(); }, 180_000);

const BANK = { level: 0, x: 2655, z: 3283 };
const DEEP_WILD = { level: 0, x: 3120, z: 3842 };   // wild 41 ((3842-3520)/8+1), north of Edgeville
const BASE: TransportCaps = { items: [995], coins: 5000, stats: { agility: 1, woodcutting: 1 }, hasAxe: false };
const LB_V3: PlanOpts = { graph: 'v3', reachGate: true, maxPortals: 20, cache: false };
const ids = (p: Leg[] | null) => (p ?? []).flatMap(l => (l.portal?.id ? [l.portal.id] : []));
const gliders = (p: Leg[] | null) => ids(p).filter(id => id.startsWith('glider-'));
const cheb = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

describe('planner: Ardougne bank -> a goal in the deep Wilderness north of Edgeville', () => {
    test('no Grand Tree, or the travel pass off: one on-foot plan, no glider', () => {
        for (const o of [{ transports: { ...BASE, quests: [] } }, { transports: { ...BASE, quests: ['grandtree'] }, travel: false }]) {
            const p = planMultiLevel(BANK, DEEP_WILD, { ...LB_V3, ...o });
            expect(p).not.toBeNull();
            expect(gliders(p)).toEqual([]);
            expect(cheb(p!.at(-1)!.waypoints.at(-1)!, DEEP_WILD)).toBeLessThanOrEqual(1);
        }
    });
    test('Grand Tree complete: the glider chain only through the hub AND only because it is cheaper than the walk', () => {
        const walk = planMultiLevel(BANK, DEEP_WILD, { ...LB_V3, transports: { ...BASE, quests: ['grandtree'] }, travel: false })!;
        const p = planMultiLevel(BANK, DEEP_WILD, { ...LB_V3, transports: { ...BASE, quests: ['grandtree'] } })!;
        expect(p).not.toBeNull();
        const g = gliders(p);
        if (g.length) {
            expect(g).toEqual(['glider-sindarpos-taquirpriw', 'glider-taquirpriw-lemantoandra']);
            expect(planCost(p)).toBeLessThanOrEqual(planCost(walk) - 10);   // TRAVEL_MIN_SAVE_TILES
            // the chain ends EAST of the start, nearer the goal than the bank: the Grand Tree hop is the hub, not the destination
            const land = p.find(l => l.waypoints[0]!.x === 3320 && l.waypoints[0]!.z === 3430);
            expect(land).toBeDefined();
            expect(cheb({ x: 3320, z: 3430 }, DEEP_WILD)).toBeLessThan(cheb(BANK, DEEP_WILD));
        }
        expect(cheb(p.at(-1)!.waypoints.at(-1)!, DEEP_WILD)).toBeLessThanOrEqual(1);
    });
});

const T = (id: string) => { const t = allTransports().find(r => r.id === id); if (!t) throw new Error(id); return t; };
class GliderBot extends LeanBot {
    clicks: number[] = [];
    constructor() { super(); this.mode = 'combat'; this.quiet = true; }
    override ifButton(comId: number): void { this.clicks.push(comId); }
    override warm(): void { /* no socket */ }
}
// the live plan's legs: walk to Sindarpos + glider 1, land at Ta Quir Priw + glider 2, land at Lemanto Andra + walk
function gliderPlan(): Leg[] {
    return [
        { waypoints: [{ x: 2655, z: 3283 }, { x: 2847, z: 3498 }], portal: T('glider-sindarpos-taquirpriw') as never },
        { waypoints: [{ x: 2465, z: 3501 }], portal: T('glider-taquirpriw-lemantoandra') as never },
        { waypoints: [{ x: 3320, z: 3430 }, { x: 3120, z: 3842 }] },
    ] as Leg[];
}
function at(bot: GliderBot, leg: number, climbing: boolean, tick: number, modal = -1, climbStart = tick) {
    const b = bot as any;
    b.mlPlan ??= gliderPlan(); b.mlLegIdx = leg; b.mlClimbing = climbing; b.tickCount = tick; b.mainModalId = modal;
    if (climbing && b.mlClimbStartTick !== climbStart) b.mlClimbStartTick = climbStart;
}

describe("LeanBot: the 'transport' dialog rule and the glidermap click follow the plan step", () => {
    test('the glider answer is offered only while the running leg is that npc transport', () => {
        const bot = new GliderBot();
        const rules = () => (bot as any).mlTransportDialog() as Array<{ match: RegExp; label?: string }>;
        expect(rules()).toEqual([]);                                   // no plan
        at(bot, 0, false, 100);
        expect(rules()).toEqual([]);                                   // walking leg 0 toward the pilot: not climbing yet
        at(bot, 2, true, 200);
        expect(rules()).toEqual([]);                                   // the final walk leg: no portal, no rule
        at(bot, 1, true, 150);
        const r = rules();
        expect(r).toHaveLength(1);
        expect(r[0]!.label).toBe('transport');
        expect(r[0]!.match.test('Can you take me on the glider?')).toBe(true);
        (bot as any).mlPlan = null;
        expect(rules()).toEqual([]);                                   // plan dropped (arrived / abandoned)
    });
    test('two glider hops back to back: leg 2 clicks ITS button on the same modal 802 (was refused: leg 1 state)', () => {
        const bot = new GliderBot();
        const modal = () => (bot as any).mlTransportModal() as boolean;
        at(bot, 0, true, 1000, 802, 990);
        expect(modal()).toBe(true);
        expect(bot.clicks).toEqual([825]);                             // Sindarpos -> Ta Quir Priw (com_22)
        // landed; leg 2 starts its climb at 1010 and the pilot's dialog opens the glidermap at 1030 (30 t after leg 1's click)
        at(bot, 1, true, 1030, 802, 1010);
        expect(modal()).toBe(true);
        expect(bot.clicks).toEqual([825, 827]);                        // Ta Quir Priw -> Lemanto Andra (com_24)
        // re-click cadence unchanged: not again within 8 t, again at +8, given back after 24 t on the same climb
        at(bot, 1, true, 1034, 802, 1010); expect(modal()).toBe(true); expect(bot.clicks).toHaveLength(2);
        at(bot, 1, true, 1038, 802, 1010); expect(modal()).toBe(true); expect(bot.clicks).toEqual([825, 827, 827]);
        at(bot, 1, true, 1055, 802, 1010); expect(modal()).toBe(false);
        // not climbing / another modal: never ours
        at(bot, 1, false, 1060, 802); expect(modal()).toBe(false);
        at(bot, 1, true, 1060, 3323, 1010); expect(modal()).toBe(false);
    });
});
