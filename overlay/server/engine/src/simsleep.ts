// rs-sdk OFFLINE SIM (default off, only with SIM_LOCKSTEP=1): npcs far from every player skip their turn.
//   SIM_SLEEP=1   skip Npc.turn()            SIM_SLEEP=2   also skip their computeNpc / resetEntity (the hunt loop in processWorld still walks them)
//   SIM_SLEEP_R=<tiles> (32; rounded UP to whole 8x8 zones)   SIM_SLEEP_TIMERS=0 lets npcs with an [ai_timer] script sleep too
//   SIM_SLEEP_STAT=<n>  every n ticks one [simsleep] line: awake counts by reason, ms in near / kept-awake / far turns
// NOT tick-identical to a run without it: a sleeping npc draws no random numbers and does not wander.
// RULE: explore and debug with SIM_SLEEP=2; the FINAL proof of anything that goes live runs with it OFF (npc positions, patrol phases,
// hunt/regen clocks and far scripted walks differ).
import World from '#/engine/World.js';
import NpcType from '#/cache/config/NpcType.js';
import ScriptProvider from '#/engine/script/ScriptProvider.js';
import ServerTriggerType from '#/engine/script/ServerTriggerType.js';
import { NpcMode } from '#/engine/entity/NpcMode.js';

const lock = process.env.SIM_LOCKSTEP === '1';
export const SIM_SLEEP = lock ? Number(process.env.SIM_SLEEP ?? 0) : 0;
const STAT = lock ? Number(process.env.SIM_SLEEP_STAT ?? 0) : 0;
export const SIM_SLEEP_ON = SIM_SLEEP > 0 || STAT > 0;
const ZR = Math.ceil(Number(process.env.SIM_SLEEP_R ?? 32) / 8);
const TIMERS = process.env.SIM_SLEEP_TIMERS !== '0';
if (SIM_SLEEP_ON) console.log(`[simsleep] SIM_SLEEP=${SIM_SLEEP} radius ${ZR} zones, timers ${TIMERS ? 'kept awake' : 'sleep'}`);

// generation-stamped zone grid (x < 8192, z < 16384, 4 floors): stamped = within ZR zones of a player this tick
const grid = SIM_SLEEP_ON ? new Int32Array(1024 * 2048 * 4) : new Int32Array(0);
let gen = 0;
const zones = new Set<number>();
const zkey = (x: number, z: number, l: number) => (((l << 11) | (z >> 3)) << 10) | (x >> 3);
function mark(): void {
    gen++; zones.clear();
    for (const p of World.playerLoop.all()) zones.add(zkey(p.x, p.z, p.level));
    for (const k of zones) {
        const zx = k & 1023, zz = (k >> 10) & 2047, l = k >> 21;
        for (let z = Math.max(0, zz - ZR); z <= Math.min(2047, zz + ZR); z++) for (let x = Math.max(0, zx - ZR); x <= Math.min(1023, zx + ZR); x++) grid[(((l << 11) | z) << 10) | x] = gen;
    }
}
const timerMemo = new Map<number, boolean>();
function hasTimer(type: number): boolean {
    let v = timerMemo.get(type);
    if (v === undefined) { const t = NpcType.get(type); v = !!ScriptProvider.getByTrigger(ServerTriggerType.AI_TIMER, t.id, t.category); timerMemo.set(type, v); }
    return v;
}
export const WHY = ['far', 'near', 'inactive', 'lifecycle', 'script', 'queue', 'target', 'moving', 'hurt', 'timer'] as const;
/** 0 = may sleep, 1 = near a player, >1 = far but kept awake (WHY) */
function why(n: any): number {
    if (grid[zkey(n.x, n.z, n.level)] === gen) return 1;
    if (!n.isActive) return 2;                                                       // respawn countdown (cheap: the turn returns early)
    if (n.lifecycleTick > 0 || n.type !== n.baseType) return 3;                      // despawn / revert timers
    if (n.delayed || n.activeScript) return 4;
    if (n.queue.head() !== null) return 5;
    if (n.target || n.huntTarget || (n.targetOp !== NpcMode.WANDER && n.targetOp !== NpcMode.NONE && n.targetOp !== NpcMode.PATROL)) return 6;
    if ((n.waypointIndex !== -1 && n.targetOp === NpcMode.NONE) || n.walktrigger !== -1 || n.masks !== 0) return 7;   // a scripted walk (a random wander or patrol step may wait); touched from afar
    for (let i = 0; i < n.baseLevels.length; i++) if (n.levels[i] !== n.baseLevels[i]) return 8;
    if (TIMERS && n.timerInterval > 0 && hasTimer(n.type)) return 9;
    return 0;
}
/** steadily asleep and untouched: nothing to publish and nothing to reset */
export const simStill = (n: any): boolean => n.simSlept === 2 && n.masks === 0 && !n.tele && n.lastTickX === n.x && n.lastTickZ === n.z;

const cnt = new Float64Array(WHY.length), ms = new Float64Array(3);
let ticks = 0, seen = 0, missed = 0;
export function simSleepNpcs(fail: (n: any, e: unknown) => void): void {
    mark();
    let cls = -1, t0 = STAT ? performance.now() : 0;
    for (const n of World.npcs as Iterable<any>) {
        const w = why(n);
        if (STAT) {
            cnt[w]++;
            // what an exact 'catch up on waking' would replay: the ticks a far npc missed before a player came near it
            if (w === 1) { if (n.simSeen === undefined) seen++; if (n.simMissed) { missed += n.simMissed; n.simMissed = 0; } n.simSeen = 1; } else if (w === 0) n.simMissed = (n.simMissed ?? 0) + 1;
            const c = w === 1 ? 0 : w > 1 ? 1 : 2;
            if (c !== cls) { const t = performance.now(); if (cls >= 0) ms[cls] += t - t0; t0 = t; cls = c; }
        }
        if (w === 0 && SIM_SLEEP > 0) { n.simSlept = n.simSlept ? 2 : 1; continue; }
        n.simSlept = 0;
        try { n.turn(); } catch (e) { fail(n, e); }
    }
    if (!STAT) return;
    if (cls >= 0) ms[cls] += performance.now() - t0;
    if (++ticks >= STAT) {
        console.log(`[simsleep] tick ${World.currentTick}: per tick npcs ${WHY.map((s, i) => `${s} ${(cnt[i] / ticks).toFixed(0)}`).join(' ')} | ms near ${(ms[0] / ticks).toFixed(2)} kept ${(ms[1] / ticks).toFixed(2)} far ${(ms[2] / ticks).toFixed(2)} | so far: ${seen} npcs ever near a player, ${missed} missed turns to catch up`);
        cnt.fill(0); ms.fill(0); ticks = 0;
    }
}
