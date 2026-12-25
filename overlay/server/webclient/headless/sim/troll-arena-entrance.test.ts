// TROLL ARENA WEST ENTRANCE. The double door 3782/3783 @(2897,3618)/(2897,3619)
// (troll_stronghold_arena_entrance_left/right, m45_56 s0a0) is FREE (quest_troll.rs2:74-88: no requirement) but a
// teleport-through door: open_and_close_door_dir swaps the leaf to an inviswall for 3 t and p_teleports you across, so it has
// no open variant, no door-states.json row, and the door tracker never sees it. Masked open, the v3 planner walked straight
// through it and every walk from Trollheim to a bank wedged there 60-109 t under troll hits (sim).
// Now: a v3 cut per leaf + free transports in/out per leaf, like the arena north exit.
import { describe, test, expect } from 'bun:test';
import { planMultiLevel, describePlan, transportUsable, allTransports, v3DoorCuts, type TransportCaps, type PlanOpts } from '../../../../sdk/navgrid/levels.ts';
import { getDoorAt } from '../../../../sdk/pathfinding.ts';
import { componentAt } from '../../../../sdk/navgrid/reach.ts';

const HUB = { level: 0, x: 3222, z: 3219 };
const TROLLHEIM = { level: 0, x: 2892, z: 3675 };
const V3 = (caps: TransportCaps): PlanOpts => ({ graph: 'v3', reachGate: true, maxPortals: 12, transports: caps, cache: false });
const CAPS: TransportCaps = { items: [952, 995, 385, 1333], worn: [1333], coins: 1160, stats: { agility: 15 }, quests: ['death', 'troll'], canSlash: true };
const row = (id: string) => allTransports().find(t => t.id === id);

describe('troll arena west entrance 3782/3783', () => {
    test('rows + cuts: both leaves, free both ways, teleport geometry from the script', () => {
        for (const [side, lid, z] of [['l', 3782, 3618], ['r', 3783, 3619]] as const) {
            const tin = row(`troll-arena-entrance-${side}-in`)!, tout = row(`troll-arena-entrance-${side}-out`)!;
            expect(tin).toMatchObject({ locId: lid, x: 2897, z, stand: { x: 2896, z }, dest: { level: 0, x: 2897, z }, phase: 3 });
            expect(tout).toMatchObject({ locId: lid, x: 2897, z, stand: { x: 2897, z }, dest: { level: 0, x: 2896, z }, phase: 3 });
            expect(transportUsable(tin, {})).toBe(true);
            expect(transportUsable(tout, {})).toBe(true);
            expect(v3DoorCuts().find(c => c.id === `troll-arena-entrance-${side}`)).toMatchObject({ locId: lid, x: 2897, z, a: { x: 2897, z }, b: { x: 2896, z } });
            expect(getDoorAt(0, 2897, z)).toBeDefined();   // masked open in the base collision, so the cut has a wall to close
        }
    }, 60_000);

    test('v3 plans cross it as a transport (out to the bank and in from the hub); non-v3 still sees it masked open', () => {
        const back = planMultiLevel(TROLLHEIM, HUB, V3(CAPS));
        expect(back).not.toBeNull();
        expect(describePlan(back)).toMatch(/Troll arena north exit, in[\s\S]*Troll arena west entrance, out/);
        const there = planMultiLevel(HUB, TROLLHEIM, V3(CAPS));
        expect(there).not.toBeNull();
        expect(describePlan(there)).toMatch(/Troll arena west entrance, in[\s\S]*Troll arena north exit, out/);
        expect(componentAt(0, 2896, 3618)).toBe(componentAt(0, 2897, 3618));
    }, 180_000);
});
