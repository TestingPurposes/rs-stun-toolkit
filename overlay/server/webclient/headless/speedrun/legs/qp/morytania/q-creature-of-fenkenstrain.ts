/// <reference types="node" />
// q-creature-of-fenkenstrain.ts - Creature of Fenkenstrain (2 QP, live , upstream; scripts quests/quest_fenk).
// Cheat-free. %fenk_quest and %fenk_flags are TRANSMITTED, so every step is chosen from the two varps + the pack: a restart, a death or a
// second attempt simply goes on with the first thing still missing (all quest items can be had again).
//   0 interview at the castle -> 1 star amulet from the two libraries, memorial, caverns (kill one Experiment, lvl 51, for the key),
//   island graves: torso, arms, legs; head from the Haunted Woods + pickled brain from the Canifis inn -> 2 needle + 5 thread
//   -> 3 shed key from the headless gardener (ghostspeak WORN), brush + 3 canes + 3 bronze wire, conductor mould from the chimney,
//   cast it from a silver bar at a furnace (none in Morytania: the one trip out) -> 4 repaired -> 5 tower -> 6 pick his pocket -> 8.
// Object, npc and loc ids are NUMBERS on purpose: the content packs of the older client trees do not have the quest's names.
import { objId, cheb, componentId, type SpeedBot } from '../../../core.js';
import { dismiss, inDialog, locAt, npcsOf, opNpcGo, useOnLocGo, walkOp, msgsSince } from '../../q-lib.js';
import { failHook } from '../journal.js';
import { fail, stamp, FOODS, type Item, type QuestMeta, type Reqs, type RunResult } from './mo-lib.js';
import { areaOf, goTo, loadFenkMap, posT, type T } from './fenk-map.js';

export const QUEST: QuestMeta = { name: 'Creature of Fenkenstrain', dir: 'quest_fenk', qp: 2 };
export const REQUIREMENTS: Reqs = {
    quests: ['pip', 'ghost'], qp: 0,
    skills: { crafting: [20, 'canes on the brush + conductor (fenk_castle.rs2, jewellery.rs2)'], thieving: [25, "Fenkenstrain's pocket (fenk_fenkenstrain.rs2)"] },
    start: { x: 3512, z: 3480, level: 0 }, end: { x: 3512, z: 3480, level: 0 },
};
/** everything the quest eats (+ the spade). All tradeable. The ghostspeak amulet (KEEP) comes from the bank or Urhney. */
export const SUPPLY: Item[] = [{ name: 'spade', n: 1 }, { name: 'needle', n: 1 }, { name: 'thread', n: 5 }, { name: 'bronzecraftwire', n: 3 }, { name: 'silver_bar', n: 1 }, { name: 'coins', n: 150 }, { name: 'shark', n: 8 }];
export const KEEP: Item[] = [{ name: 'amulet_of_ghostspeak', n: 1 }];
export const WEAR = ['rune_scimitar'];

const V = { quest: 399, flags: 400 } as const;
export const COMPLETE = 8;
const F = { arms: 0, legs: 1, torso: 2, head: 3, needle: 4, coffin: 8, tower: 20, cavern: 21, shed: 22 } as const;
const O = { star: 4183, cavernKey: 4184, towerKey: 4185, shedKey: 4186, marble: 4187, obsidian: 4188, cane: 4189, brush: [4190, 4191, 4192, 4193], torso: 4194, arms: 4195, legs: 4196,
    headEmpty: 4197, headFull: 4198, brain: 4199, mould: 4200, conductor: 4201, ring: 4202 } as const;
const NPC = { gardener: [1666, 1667], fenk: 1668, creature: 1671, experiment: 1676 };
/** never bank or drop these between two attempts (names: known to trees with the quest's content only) */
export const QUEST_ITEMS = ['fenk_star_amulet', 'fenk_mausoleum_key', 'fenk_tower_key', 'fenk_shed_key', 'fenk_marble_amulet', 'fenk_obsidian_amulet', 'fenk_cane', 'fenk_brush0', 'fenk_brush1', 'fenk_brush2', 'fenk_brush3',
    'fenk_torso', 'fenk_arms', 'fenk_legs', 'fenk_head_empty', 'fenk_head_full', 'fenk_brain', 'fenk_lightning_mould', 'fenk_conductor', 'ring_of_charos'];
const t = (x: number, z: number, level = 0): T => ({ x, z, level });
const FRONT = t(3548, 3532), HALL = t(3550, 3548), CAVERN = t(3556, 9930), BANK = t(3512, 3480);
const FURNACES = [{ x: 3272, z: 3185, near: t(3275, 3185) }, { x: 3226, z: 3255, near: t(3226, 3253) }, { x: 2975, z: 3368, near: t(2973, 3369) }];

export const stage = (bot: SpeedBot) => bot.getVarp(V.quest);
const flag = (bot: SpeedBot, b: number) => ((bot.getVarp(V.flags) >>> b) & 1) === 1;
const threads = (bot: SpeedBot) => (bot.getVarp(V.flags) >>> 5) & 7;
const n = (bot: SpeedBot, o: number | string) => Math.max(0, bot.count(objId(o)));

const GHOSTSPEAK = 'amulet_of_ghostspeak';
const heldOrWorn = (bot: SpeedBot, o: string) => n(bot, o) > 0 || bot.isWorn(objId(o));
/** the gardener is still to be asked for the shed key */
const needsAmulet = (bot: SpeedBot) => stage(bot) < 3 || stage(bot) === 3 && !flag(bot, F.shed) && !n(bot, O.shedKey) && !n(bot, O.mould) && !n(bot, O.conductor);

/** the supply names a resumed attempt no longer needs, by the varps + the pack (route runner: resumeOptionalFn) */
export function doneKit(bot: SpeedBot): string[] {
    const q = stage(bot), out: string[] = [];
    if (q >= 2) out.push('spade');
    if (q >= 3 || flag(bot, F.needle)) out.push('needle');
    if (q >= 3 || threads(bot) >= 5) out.push('thread');
    const mould = n(bot, O.mould) + n(bot, O.conductor) > 0;
    if (q >= 4 || mould) out.push('bronzecraftwire');
    // a death takes the untradeable amulet along: with none left the module gets a new one itself (ghostspeak() below)
    if (!needsAmulet(bot) || !heldOrWorn(bot, GHOSTSPEAK) && bot.bankCount(GHOSTSPEAK) <= 0) out.push(GHOSTSPEAK);
    if (q >= 4 || n(bot, O.conductor) > 0) out.push('silver_bar');
    return out;
}

const TRACE = process.env.FENK_TRACE === '1';
/** eat at half hitpoints, and turn a death into an error at once. Lumbridge is a place this quest may travel to (furnace, Urhney), so
 *  only the death message or a sudden stand in Lumbridge outside that trip counts. */
async function guarded<R>(bot: SpeedBot, trip: () => boolean, body: () => Promise<R>): Promise<R> {
    const tick0 = bot.tick.bind(bot), since = bot.tickCount; let on = true, dead = '', lastEat = -9;
    const lumby = () => { const p = bot.tile(); return p.x >= 3200 && p.x <= 3245 && p.z >= 3195 && p.z <= 3240; };
    let away = !lumby();
    (bot as any).tick = async (k = 1) => { await tick0(k); if (dead) throw new Error(dead); };
    void (async () => {
        while (on && !bot.disposed) {
            if (trip()) away = false; else if (!lumby()) away = true;
            if (!dead && (msgsSince(bot, since).some(m => /Oh dear,? you are dead/i.test(m)) || (away && lumby()))) dead = `fenkenstrain: DIED (now at ${JSON.stringify(bot.pos())})`;
            if (TRACE) console.log(`[fenk-t] ${bot.tickCount} ${JSON.stringify(bot.pos())} hp ${bot.stat('hitpoints').cur} chat ${bot.chatModalId} main ${bot.mainModalId} ${msgsSince(bot, bot.tickCount - 1).join(';').slice(0, 100)}`);
            const hp = bot.stat('hitpoints');
            if (hp.cur > 0 && hp.cur <= Math.floor(hp.level * 0.5) && (bot.chatModalId === -1 || hp.cur <= hp.level * 0.3) && bot.tickCount - lastEat >= 3) {
                for (const f of FOODS) { let id = -1; try { id = objId(f); } catch { continue; } const s = bot.slot(id); if (s >= 0) { bot.opHeld1(id, s); bot.queueFlush(); lastEat = bot.tickCount; break; } }
            }
            await tick0(1);
        }
    })();
    // auto retaliate OFF while the quest runs (as in Haunted Mine): one hit of a vampire at the head's grave held the bot in its fight for
    // ~37 t, every walk refused (sim fks1-3). Back ON at the end, whatever the outcome.
    bot.ifButton(151); bot.queueFlush();
    try { return await body(); } catch (e) { if (dead) throw new Error(dead); throw e; } finally { on = false; (bot as any).tick = tick0; if (!bot.disposed) { bot.ifButton(150); bot.queueFlush(); } }
}

/** one page or choice of the open dialog; a choice page is clicked once per 4 ticks (two pages in a row can share one interface) */
let lastSig = '', lastClick = -99;
function page(bot: SpeedBot, answers: RegExp[]): void {
    const o = bot.dialogOptions();
    if (!o.length) bot.resumeDialogPage();
    else {
        const sig = o.map(q => q.text).join('|');
        if (sig === lastSig && bot.tickCount - lastClick < 4) return;
        for (const re of answers) if (bot.clickDialogByText(re) > 0) { lastSig = sig; lastClick = bot.tickCount; break; }
    }
    bot.queueFlush();
}
/** From `stand`: send() until done(), reading every page it opens. Re-sent after `every` quiet ticks (longer than the longest dig). */
async function act(bot: SpeedBot, what: string, stand: T | null, send: () => void, done: () => boolean, o: { answers?: RegExp[]; every?: number; max?: number } = {}): Promise<void> {
    const t0 = bot.tickCount; let last = -99, walked = 0;   // `max` counts from the stand: the way there has its own limits (at most 600 t here)
    while (!done()) {
        if (bot.tickCount - t0 - Math.min(walked, 600) > (o.max ?? 150)) fail(bot, `${what}: no result after ${bot.tickCount - t0} t (${walked} walking)`);
        if (inDialog(bot)) { page(bot, o.answers ?? []); last = Math.max(last, bot.tickCount - (o.every ?? 8) + 3); await bot.tick(1); continue; }
        if (stand && (areaOf(posT(bot)) !== areaOf(stand) || cheb(bot.tile(), stand) > 0)) { const w0 = bot.tickCount, ok = await goTo(bot, stand, 0, done); walked += bot.tickCount - w0; if (!ok && !done()) { await bot.tick(2); continue; } }
        if (!done() && bot.tickCount - last >= (o.every ?? 8)) { dismiss(bot); send(); bot.queueFlush(); last = bot.tickCount; }
        await bot.tick(1);
    }
}
const op = (bot: SpeedBot, id: number, x: number, z: number, k = 1) => () => bot.opLoc(x, z, id, k);
const use = (bot: SpeedBot, obj: number, id: number, x: number, z: number) => () => { const s = bot.slot(obj); if (s >= 0) bot.useItemOnLoc(x, z, id, obj, s); };
/** npc op + the talk that follows; follows the npc if it has wandered (also through a door someone left open) */
async function npcAct(bot: SpeedBot, what: string, type: number | number[], home: T, k: 1 | 3, done: () => boolean, answers: RegExp[] = [], max = 200): Promise<void> {
    const t0 = bot.tickCount; let last = -99;
    while (!done()) {
        if (bot.tickCount - t0 > max) fail(bot, `${what}: no result after ${bot.tickCount - t0} t`);
        if (inDialog(bot)) { page(bot, answers); last = bot.tickCount - 3; await bot.tick(1); continue; }
        const m = npcsOf(bot, type)[0], spot = m ? t(m.x, m.z, bot.minusedlevel) : home;
        if (areaOf(posT(bot)) !== areaOf(spot) || areaOf(spot) < 0) { if (!(await goTo(bot, areaOf(spot) < 0 || areaOf(home) !== areaOf(spot) && !m ? home : spot, 2, () => false))) await bot.tick(2); }
        else if (!m) { if (!(await goTo(bot, home, 1))) await bot.tick(1); await bot.tick(1); }
        else if (bot.tickCount - last >= 6) { dismiss(bot); opNpcGo(bot, m, k); bot.queueFlush(); last = bot.tickCount; }
        await bot.tick(1);
    }
}
async function combine(bot: SpeedBot, a: number, b: number, done: () => boolean, what: string): Promise<void> {
    await act(bot, what, null, () => { const s = bot.slot(a), u = bot.slot(b); if (s >= 0 && u >= 0) bot.useItemOnItem(a, s, b, u); }, done, { every: 4, max: 40 });
}

/** a free slot: the quest's item would land on the ground (or not at all) with a full pack. One food goes. */
async function room(bot: SpeedBot): Promise<void> {
    if (bot.free() > 0) return;
    for (const f of FOODS) { let id = -1; try { id = objId(f); } catch { continue; } const s = bot.slot(id); if (s >= 0) { bot.dropItem(id, s); bot.queueFlush(); await bot.until(() => bot.free() > 0, 4); return; } }
    fail(bot, 'the pack is full and holds no food to drop');
}
/** short of a supply item: stand at the Canifis bank first (the runner's next try starts from there), then say what is missing */
async function short(bot: SpeedBot, what: string): Promise<never> {
    if (areaOf(posT(bot)) >= 0) await goTo(bot, BANK, 2);
    return fail(bot, `needs ${what}`);
}

interface C { bot: SpeedBot; at: (k: string) => void; done: Set<string>; trip: boolean }
/** outside of the quest's ground: travel to the castle's front (teleport + Paterdomus as the runner plans it) */
async function toMorytania(c: C, to: T, near = 2): Promise<void> {
    const { bot } = c;
    if (areaOf(posT(bot)) >= 0) { if (await goTo(bot, to, near)) return; }
    const r = await (await import('../route/route-lib.js')).travelTo(bot, { x: to.x, z: to.z, level: 0 }, c.done, { near: Math.max(2, near), tag: 'fenk' });
    if (!r.ok) fail(bot, `travel to ${to.x},${to.z} (${r.how})`);
}
async function inside(c: C): Promise<void> { if (areaOf(posT(c.bot)) < 0) await toMorytania(c, FRONT); }

async function starAmulet({ bot, at }: C): Promise<void> {
    const book = async (what: string, x: number, stand: T, re: RegExp, obj: number) => { await room(bot); await act(bot, what, stand, op(bot, 5166, x, 3558), () => n(bot, obj) > 0 || n(bot, O.star) > 0, { answers: [re] }); };
    if (!n(bot, O.star)) {
        if (!n(bot, O.marble)) await book('marble amulet', 3542, t(3542, 3557, 1), /^The Joy of Gravedigging/i, O.marble);
        if (!n(bot, O.obsidian)) await book('obsidian amulet', 3555, t(3555, 3557, 1), /^Handy Maggot Avoidance/i, O.obsidian);
        await combine(bot, O.marble, O.obsidian, () => n(bot, O.star) > 0, 'star amulet');
        at('star');
    }
    await act(bot, 'star amulet on the memorial', t(3578, 3526), use(bot, O.star, 5167, 3578, 3527), () => flag(bot, F.coffin));
    at('memorial');
}
async function cavernKey({ bot, at }: C): Promise<void> {
    await goTo(bot, CAVERN, 3, () => npcsOf(bot, NPC.experiment).length > 0 && cheb(bot.tile(), CAVERN) < 20);
    const t0 = bot.tickCount; let last = -99, target = -1;
    while (!n(bot, O.cavernKey)) {
        if (bot.tickCount - t0 > 700) fail(bot, 'no key from the experiments');
        if (bot.chatModalId !== -1) { bot.resumeDialogPage(); bot.queueFlush(); }
        const g = bot.findGroundItem(O.cavernKey, 12);
        if (g) { if (bot.tickCount - last >= 4) { const { pickupGo } = await import('../../q-lib.js'); pickupGo(bot, O.cavernKey, g); last = bot.tickCount; } await bot.tick(1); continue; }
        const all = npcsOf(bot, NPC.experiment).filter(m => areaOf(t(m.x, m.z)) === areaOf(CAVERN)), m = all.find(q => q.idx === target) ?? all[0];
        if (!m) { await goTo(bot, CAVERN, 2, () => npcsOf(bot, NPC.experiment).length > 0); await bot.tick(1); continue; }
        if (m.idx !== target || bot.tickCount - last >= (m.d > 2 ? 4 : 12)) { opNpcGo(bot, m, 2); bot.queueFlush(); target = m.idx; last = bot.tickCount; }
        await bot.tick(1);
    }
    at('key');
}
const GRAVES = [{ part: 'torso', x: 3502, stand: t(3503, 3576), z: 3576 }, { part: 'arms', x: 3504, stand: t(3504, 3576), z: 3577 }, { part: 'legs', x: 3506, stand: t(3505, 3576), z: 3576 }] as const;

async function parts(c: C): Promise<void> {
    const { bot, at } = c;
    const lack = GRAVES.filter(g => !flag(bot, F[g.part]) && !n(bot, O[g.part]));
    if (lack.length) {
        if (!n(bot, 'spade')) await short(bot, 'a spade');
        if (!flag(bot, F.coffin)) { await starAmulet(c); return; }
        if (!flag(bot, F.cavern) && !n(bot, O.cavernKey)) { await cavernKey(c); return; }
        for (const g of lack) { await room(bot); await act(bot, `grave: ${g.part}`, g.stand, op(bot, 5168, g.x, g.z, 2), () => n(bot, O[g.part]) > 0, { every: 11 }); }
        at('island'); return;
    }
    if (!flag(bot, F.head) && !n(bot, O.headFull)) {
        if (!n(bot, O.headEmpty)) {
            if (!n(bot, 'spade')) await short(bot, 'a spade');
            await room(bot);
            await act(bot, 'grave: head', t(3608, 3490), op(bot, 5169, 3608, 3491, 2), () => n(bot, O.headEmpty) > 0, { every: 11, max: 300 });
            at('head');
        }
        if (!n(bot, O.brain)) {
            if (n(bot, 'coins') < 50) await short(bot, '50 coins for the brain');
            await room(bot);
            await act(bot, 'pickled brain', t(3493, 3474), () => bot.opObj(3492, 3474, O.brain, 3), () => n(bot, O.brain) > 0, { answers: [/^I'll buy one/i], max: 300 });
            at('brain');
        }
        await combine(bot, O.brain, O.headEmpty, () => n(bot, O.headFull) > 0, 'brain into the head');
        return;
    }
    await npcAct(bot, 'body parts', NPC.fenk, HALL, 1, () => stage(bot) !== 1, [/^I have some body parts/i]);
    at('parts-given');
}
async function sewing({ bot, at }: C): Promise<void> {
    if (!flag(bot, F.needle) && !n(bot, 'needle')) await short(bot, 'a needle');
    if (threads(bot) + n(bot, 'thread') < 5) await short(bot, `${5 - threads(bot)} thread`);
    await npcAct(bot, 'needle and thread', NPC.fenk, HALL, 1, () => stage(bot) !== 2);
    at('sewn');
}
/** Priest in Peril's gate 3444 northward, ONE op, then still for 3 t */
async function goGate(bot: SpeedBot): Promise<boolean> {
    await walkOp(bot, { x: 3405, z: 9894 }, null, () => false, { maxTicks: 60 });
    await bot.tick(3); dismiss(bot); bot.opLoc(3405, 9895, 3444, 1); bot.queueFlush();
    await bot.until(() => bot.tile().z >= 9895, 8); await bot.tick(3);
    return bot.tile().z >= 9895;
}
/** Morytania -> anywhere else. `there` = close enough. */
async function out(c: C, to: T, near: number, tag: string, there: () => boolean): Promise<void> {
    const { bot } = c, lib = await import('../route/route-lib.js');
    // no teleport: the runner's way out starts on the surface in front of the castle
    if (areaOf(posT(bot)) > 0 && !lib.TELES.some(q => lib.canTele(bot, q, c.done))) await goTo(bot, FRONT, 1);
    let r = await lib.travelTo(bot, to, c.done, { near, tag });
    // on foot: the crypt gate's op is sent twice by the walker and the second one walks the bot back in (sim fkb2): one op here
    for (let k = 0; k < 3 && !r.ok && !there() && bot.tile().x <= 3431 && bot.tile().z > 9880 && bot.tile().z <= 9894; k++) {
        if (await goGate(bot) && await lib.leaveMorytania(bot)) r = await lib.travelTo(bot, to, c.done, { near, tag });
    }
    if (!r.ok && !there()) fail(bot, `travel ${tag} (${r.how})`);
}
async function furnace(c: C): Promise<void> {
    const { bot, at } = c;
    if (!n(bot, 'silver_bar')) await short(bot, 'a silver bar');
    const lib = await import('../route/route-lib.js');
    c.trip = true;
    const here = bot.pos();
    let best = FURNACES[0]!, est = Infinity;
    for (const f of FURNACES) { const p = await lib.planTravel(bot, { x: here.x, z: here.z, level: here.level }, f.near, c.done); if (p.est < est) { est = p.est; best = f; } }
    const near = () => cheb(bot.tile(), best) <= 3 && bot.minusedlevel === 0;
    if (!near()) await out(c, best.near, 1, 'fenk:furnace', near);
    at('furnace');
    const loc = locAt(2781, best.x, best.z), t0 = bot.tickCount; let last = -99;
    while (!n(bot, O.conductor)) {
        if (bot.tickCount - t0 > 90) fail(bot, 'the conductor was not cast');
        const open = (['skill_multi4', 'skill_multi3'] as const).find(i => bot.chatModalId === componentId(i));
        if (open) { bot.ifButton(componentId(open === 'skill_multi4' ? 'skill_multi4:make1_d' : 'skill_multi3:make1_c')); bot.queueFlush(); last = bot.tickCount; await bot.until(() => n(bot, O.conductor) > 0 || bot.chatModalId !== componentId(open), 6); continue; }
        if (inDialog(bot)) { bot.resumeDialogPage(); bot.queueFlush(); await bot.tick(1); continue; }
        if (bot.tickCount - last >= 7) { if (!n(bot, 'silver_bar')) fail(bot, 'the silver bar is gone'); useOnLocGo(bot, 'silver_bar', loc); last = bot.tickCount; }
        await bot.tick(1);
    }
    at('cast');
}
/** The amulet is no runner supply (untradeable: a bot without one would wait for it for ever). From the Canifis bank, else Father Urhney
 *  (swamp shack south of Lumbridge) gives a new amulet when the bot owns none in pack, worn or bank (father_urhney.rs2). */
async function ghostspeak(c: C): Promise<void> {
    const { bot, at } = c; if (!needsAmulet(bot) || heldOrWorn(bot, GHOSTSPEAK)) return;
    c.trip = true;   // through Lumbridge, there and back: stays set until the bot stands in Morytania again
    await room(bot); await toMorytania(c, BANK);
    await (await import('../../run-lib.js')).openBooth(bot, 60);
    if (bot.bankCount(GHOSTSPEAK) > 0) await bot.withdraw(GHOSTSPEAK, 1);
    bot.closeBank(); await bot.tick(2);
    if (heldOrWorn(bot, GHOSTSPEAK)) { c.trip = false; return; }
    const home = { x: 3235, z: 3153 };
    await out(c, { ...home, level: 0 }, 5, 'fenk:urhney', () => cheb(bot.tile(), home) <= 8);
    const { converse } = await import('../f2p-a/fa-lib.js');
    const ok = await converse(bot, 458, { plan: [], stand: home, near: 6, label: 'urhney', maxTicks: 200, answers: [/^I've lost the amulet/i], done: () => n(bot, GHOSTSPEAK) > 0 });
    if (!ok) fail(bot, 'Father Urhney gave no amulet of ghostspeak (is one in the bank?)');
    dismiss(bot); at('ghostspeak');
}
async function brush({ bot, at }: C): Promise<void> {
    if (!flag(bot, F.shed)) {
        if (!n(bot, O.shedKey)) {
            const gs = objId('amulet_of_ghostspeak');
            if (!bot.isWorn(gs)) {
                if (!n(bot, gs)) await short(bot, 'the amulet of ghostspeak');
                await act(bot, 'wear ghostspeak', null, () => { bot.opHeld2(gs, bot.slot(gs)); }, () => bot.isWorn(gs), { every: 3, max: 20 });
            }
            await npcAct(bot, 'shed key', NPC.gardener, t(3551, 3560), 1, () => n(bot, O.shedKey) > 0 || flag(bot, F.shed), [/^Do you know where the key to the shed/i]);
            at('shed-key');
        }
    }
    const have = () => O.brush.findIndex(b => n(bot, b) > 0);
    if (have() < 0) {
        await room(bot); let k = 0;   // op1 opens the cupboard, op2 searches it (it may stand open already)
        await act(bot, 'brush', t(3547, 3563), () => { if (k++ % 2) bot.opLoc(3546, 3563, 5156, 1); else bot.opLoc(3546, 3563, 5157, 2); }, () => have() >= 0, { every: 3 });
    }
    const need = 3 - have();
    if (need > 0) {
        if (n(bot, 'bronzecraftwire') < need) await short(bot, `${need} bronze wire`);
        for (let k = have(); k < 3; k++) {
            if (!n(bot, O.cane)) { await room(bot); await act(bot, 'cane', t(3551, 3563), op(bot, 5158, 3551, 3564), () => n(bot, O.cane) > 0, { every: 4 }); }
            await combine(bot, O.cane, O.brush[k]!, () => n(bot, O.brush[k + 1]!) > 0, 'longer brush');
        }
    }
    at('brush');
}
async function conductor(c: C): Promise<void> {
    const { bot, at } = c;
    if (n(bot, O.conductor)) {
        await toMorytania(c, FRONT); c.trip = false;
        await act(bot, 'repair the conductor', t(3548, 3538, 2), op(bot, 5176, 3548, 3536), () => stage(bot) !== 3);
        at('repaired'); return;
    }
    if (n(bot, O.mould)) return furnace(c);
    await inside(c); c.trip = false;
    if (!n(bot, O.brush[3]!)) return brush(c);
    await act(bot, 'sweep the chimney', t(3543, 3555, 1), use(bot, O.brush[3]!, 5165, 3544, 3555), () => n(bot, O.mould) > 0, { every: 9 });
    at('mould');
}

export interface FenkOpts { log?: boolean; sim?: boolean; from?: string; done?: Set<string> }
export async function run(bot: SpeedBot, o: FenkOpts = {}): Promise<RunResult> {
    const t0 = bot.tickCount, v = o.log !== false;
    bot.holdDialogs = true;
    const lib = await import('../route/route-lib.js');
    const c: C = { bot, at: k => { stamp(bot, t0, `${k} (stage ${stage(bot)})`, v); failHook(k); }, done: new Set([...(o.done ?? lib.DONE_OF.get(bot) ?? []), 'pip', 'ghost']), trip: false };
    await loadFenkMap();
    if (stage(bot) === 3 && n(bot, O.conductor) + n(bot, O.mould) > 0 && areaOf(posT(bot)) < 0) c.trip = true;
    c.at('start');
    try {
        await guarded(bot, () => c.trip, async () => {
            await ghostspeak(c);
            for (let k = 0; k < 60 && stage(bot) < COMPLETE; k++) {
                const q = stage(bot);
                if (q !== 3) { await inside(c); c.trip = false; }
                if (q === 0) { await npcAct(bot, 'interview', NPC.fenk, HALL, 1, () => stage(bot) > 0, [/^Yes/i, /^What job/i, /^Braindead/i, /^Grave-digging/i]); c.at('hired'); }
                else if (q === 1) await parts(c);
                else if (q === 2) await sewing(c);
                else if (q === 3) await conductor(c);
                else if (q === 4) { await npcAct(bot, 'after the lightning', NPC.fenk, HALL, 1, () => stage(bot) !== 4); c.at('tower-key'); }
                else if (q === 5) {
                    if (!flag(bot, F.tower) && !n(bot, O.towerKey)) await npcAct(bot, 'another tower key', NPC.fenk, HALL, 1, () => n(bot, O.towerKey) > 0);
                    await npcAct(bot, 'the creature', NPC.creature, t(3547, 3555, 2), 1, () => stage(bot) !== 5); c.at('creature');
                } else {
                    await room(bot);
                    await npcAct(bot, "Fenkenstrain's pocket", NPC.fenk, HALL, 3, () => stage(bot) >= COMPLETE); c.at('complete');
                }
            }
            if (stage(bot) < COMPLETE) fail(bot, `stage ${stage(bot)} after 60 steps`);
            await bot.tick(2); dismiss(bot); await bot.tick(1);
            for (const x of [O.brush[3]!, O.mould]) if (n(bot, x)) { bot.dropItem(x, bot.slot(x)); bot.queueFlush(); }   // of no use any more
            if (areaOf(posT(bot)) >= 0) await goTo(bot, BANK, 1);
            c.at('bank');
        });
    } catch (e) { return { ok: stage(bot) >= COMPLETE, ticks: bot.tickCount - t0, msg: `fenkenstrain: ${(e as Error).message} (stage ${stage(bot)})` }; }
    return { ok: true, ticks: bot.tickCount - t0, msg: `Creature of Fenkenstrain complete in ${bot.tickCount - t0} t` };
}

/** a resumed attempt goes on where it stands (castle, graveyard, island, caverns) when it holds all it still needs, or cannot teleport out */
export function resumeHere(bot: SpeedBot, canTeleport: boolean): boolean {
    const p = bot.tile();
    if (!(p.x >= 3456 && p.x <= 3583 && ((p.z >= 3520 && p.z <= 3583) || (p.z >= 9920 && p.z <= 9983)))) return false;
    const over = new Set([...doneKit(bot), 'shark']);
    if (n(bot, O.headFull) + n(bot, O.brain) > 0 || stage(bot) >= 2) over.add('coins');
    const kit = [...SUPPLY, ...KEEP].filter(i => !over.has(i.name)).every(i => n(bot, i.name) + (bot.isWorn(objId(i.name)) ? 1 : 0) >= (i.name === 'thread' ? i.n - threads(bot) : i.name === 'coins' ? 50 : i.name === 'bronzecraftwire' ? 1 : i.n));
    return kit || !canTeleport;
}
