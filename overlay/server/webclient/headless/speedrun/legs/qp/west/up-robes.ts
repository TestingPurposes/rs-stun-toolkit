/// <reference types="bun" />
// up-robes.ts — the Zamorak robes of Underground Pass, taken INSIDE the quest.
//
// Only Iban's temple door needs them (quest_upass.rs2:586: exactly robe top + bottom worn). Iban's disciples (npc 1002, level 13, 20 hp,
// not aggressive) stand on the temple island right in front of that door and ALWAYS drop both (iban_disciple.rs2:30-31), to the player who
// did the most damage. So a bot without robes kills one there; a bot that has them does nothing new. UP_ROBES=0 = robes required again.
import { objId, objDebugName, cheb, type SpeedBot } from '../../../core.js';
import { npcsOf, navSync, type NpcRef, type Tile } from '../../q-lib.js';
import { fail, fight, pickup, wear, foodIds, foodCount, dead, wornIds } from './we-lib.js';
declare const process: { env: Record<string, string | undefined> };

export const ROBES = ['zamrobetop', 'zamrobebottom'];
export const DISCIPLE = 1002;
/** kit items a quest makes for itself: never staged, never a reason to wait (existing-lib needFor, existing.ts prep) */
const IN_QUEST: Record<string, string[]> = { upass: ROBES };
export const robesOn = () => process.env.UP_ROBES !== '0';
export const inQuest = (quest: string, item: string): boolean => robesOn() && !!IN_QUEST[quest]?.includes(item);
export const inQuestAny = (item: string): boolean => Object.keys(IN_QUEST).some(q => inQuest(q, item));

/** the only things dropped for room, besides food above FOOD_FLOOR: this quest's own leftovers. Never a clue item, a tool or gear. */
export const SCRAP = ['damp_cloth', 'unlitarrow', 'litarrow', 'woodplank', 'old_journal', 'upass_journal', 'caverailing', 'vial_empty', 'half_a_meat_pie', 'piedish'];
export const FOOD_FLOOR = 6, MAX_LOST = 8, MAX_TICKS = 1500;

export interface RobeIo {
    arm: () => Promise<unknown>;
    npcs: () => NpcRef[];
    reach: (n: Tile) => boolean;
    /** true = the target is gone, false = no kill in time */
    kill: (n: NpcRef) => Promise<boolean>;
    pick: (name: string, at: Tile) => Promise<boolean>;
    stop: (why: string) => never;
}
/** a melee weapon in hand. The bridge's bow stays worn when the runner's own weapon refuses (sim uprm1: a dragon longsword without Lost
 *  City: 19 fights with an empty quiver, no hit): then any other held one; none at all = the bow comes off, fists do for 20 hp */
const MELEE = /_(scimitar|longsword|sword|battleaxe|mace|warhammer|2h_sword|maul|whip|dagger|spear|halberd)$/;
export async function armForDisciple(bot: SpeedBot, log: (s: string) => void): Promise<void> {
    const worn = () => wornIds(bot).map(objDebugName), ok = () => worn().some(n => MELEE.test(n));
    for (const n of bot.inv().map(s => objDebugName(s.obj)).filter(n => MELEE.test(n) && !/^cert_/.test(n))) { if (ok()) break; await wear(bot, n); }
    if (ok()) return;
    for (const n of worn().filter(n => /bow$|^staff|staff$/.test(n))) { if (await robeRoom(bot, 1, log)) { bot.unequipItem(objId(n)); bot.queueFlush(); await bot.until(() => !bot.isWorn(objId(n)), 6); } }
    log(`robes: no melee weapon to wield (worn ${worn().join(', ') || '-'}): bare hands`);
}
const idOf = (n: string) => { try { return objId(n); } catch { return -1; } };
function realIo(bot: SpeedBot, log: (s: string) => void): RobeIo {
    return {
        arm: () => armForDisciple(bot, log), npcs: () => npcsOf(bot, DISCIPLE).filter(n => n.d <= 16),
        reach: n => { const me = bot.tile(); if (cheb(me, n) <= 1) return true; try { const p = navSync().findLongPath(1, me.x, me.z, n.x, n.z, 4000), e = p[p.length - 1]; return !!e && cheb(e, n) <= 1; } catch { return false; } },
        kill: n => fight(bot, DISCIPLE, { max: 80, label: 'Iban disciple', pick: l => l.find(q => q.idx === n.idx) ?? null }),
        pick: (name, at) => pickup(bot, name, at, 40), stop: why => fail(bot, why),
    };
}
/** `n` free slots: the quest's leftovers first, then a bite when hurt, then the cheapest food above the floor. false = no room */
export async function robeRoom(bot: SpeedBot, n: number, log: (s: string) => void): Promise<boolean> {
    const scrap = new Set(SCRAP.map(idOf).filter(i => i > 0)), f0 = bot.free(), gone: string[] = [];
    for (let k = 0; k < 20 && bot.free() < n; k++) {
        const ids = foodIds(), inv = bot.inv(), food = inv.filter(s => ids.includes(s.obj)).sort((a, b) => ids.indexOf(b.obj) - ids.indexOf(a.obj));
        const j = inv.find(s => scrap.has(s.obj)), hp = bot.stat('hitpoints'), f = food[0];
        if (j) { bot.dropItem(j.obj, j.slot); gone.push(objDebugName(j.obj)); }
        else if (f && hp.cur < hp.level - 8) { bot.opHeld1(f.obj, f.slot); gone.push(`ate ${objDebugName(f.obj)}`); }
        else if (f && food.length > FOOD_FLOOR) { bot.dropItem(f.obj, f.slot); gone.push(objDebugName(f.obj)); }
        else break;
        bot.queueFlush(); await bot.tick(2);
    }
    if (gone.length) log(`robes: room ${f0} -> ${bot.free()} free (${gone.join(', ')})`);
    return bot.free() >= n;
}
/** on the temple island: both robes in the pack (or worn) when this returns. Nothing happens when the bot already has them. */
export async function robesFromDisciple(bot: SpeedBot, log: (s: string) => void, over: Partial<RobeIo> = {}): Promise<void> {
    const missing = () => ROBES.filter(r => bot.count(objId(r)) === 0 && !bot.isWorn(objId(r)));
    if (!robesOn() || !missing().length) return;
    const io = { ...realIo(bot, log), ...over }, t0 = bot.tickCount, hp0 = bot.stat('hitpoints').cur, food0 = foodCount(bot);
    let lost = 0, tries = 0, test = Number(process.env.UP_ROBE_TEST || 0);   // UP_ROBE_TEST=n: the loot of the first n kills counts as somebody else's
    const ignored = new Set<string>(), skip = new Set<number>(); let skipAt = bot.tickCount;
    log(`robes: missing ${missing().join(', ')}: an Iban disciple drops both`);
    await io.arm();
    while (missing().length) {
        if (dead(bot)) return;   // the runner reports the death
        if (lost >= MAX_LOST) io.stop(`robes: ${lost} disciples died without loot for us (other players' kills), still missing ${missing().join(', ')}`);
        if (bot.tickCount - t0 > MAX_TICKS) io.stop(`robes: still missing ${missing().join(', ')} after ${MAX_TICKS} t (${tries} fights, ${lost} without loot)`);
        // on the floor already: our kill, one from before a resume, or a robe somebody left
        const seen = missing().map(r => ({ r, g: bot.findGroundItem(objId(r), 12, ignored) })).filter(x => x.g && io.reach({ x: x.g.x, z: x.g.z }));
        if (seen.length) {
            if (!(await robeRoom(bot, missing().length, log))) io.stop(`robes: pack full (${bot.free()} free, need ${missing().length}) and nothing in it that may be dropped`);
            let got = 0; for (const x of seen) if (await io.pick(x.r, { x: x.g!.x, z: x.g!.z })) got++;
            if (!got) { lost++; await bot.tick(2); }   // taken before we got there
            continue;
        }
        const ids = foodIds();
        for (let k = 0; k < 8 && bot.stat('hitpoints').cur < bot.stat('hitpoints').level * 0.6; k++) {
            const f = bot.inv().filter(s => ids.includes(s.obj)).sort((a, b) => ids.indexOf(a.obj) - ids.indexOf(b.obj))[0];
            if (!f) break;
            bot.opHeld1(f.obj, f.slot); bot.queueFlush(); await bot.tick(3);
        }
        const hp = bot.stat('hitpoints');
        if (hp.cur < hp.level * 0.4 && foodCount(bot) === 0) io.stop(`robes: hp ${hp.cur}/${hp.level} and no food: no fight`);
        if (bot.tickCount - skipAt > 100) { skip.clear(); skipAt = bot.tickCount; }
        const busy = (n: NpcRef) => { const f = (bot.npcs[n.idx] as { faceEntity?: number } | null | undefined)?.faceEntity ?? -1; return f >= 32768 ? 1 : 0; };   // facing a player: probably his fight
        const d = io.npcs().filter(n => !skip.has(n.idx) && io.reach(n)).sort((a, b) => busy(a) - busy(b) || a.d - b.d)[0];
        if (!d) { await bot.tick(5); continue; }
        tries++;
        if (!(await io.kill(d))) { if (dead(bot)) return; skip.add(d.idx); log(`robes: disciple ${d.idx} not killed in 80 t: next one`); continue; }
        const loot = () => missing().map(r => bot.findGroundItem(objId(r), 12, ignored)).find(g => g);
        await bot.until(() => !!loot(), 6);
        const g = loot(); if (g && test > 0) { test--; for (const r of ROBES) ignored.add(`${g.x},${g.z},${objId(r)}`); }
        if (!loot()) { lost++; log(`robes: disciple ${d.idx} died, no robes for us (somebody else's kill?): next one (${lost}/${MAX_LOST})`); }
    }
    // the door also wants everything else off: a slot for each other worn piece (body and legs swap into the robes' slots). Best effort
    const off = wornIds(bot).filter(id => !ROBES.includes(objDebugName(id)) && !/chainbody|platebody|platelegs|plateskirt|_chaps|_body|robe/.test(objDebugName(id))).length;
    if (off > bot.free() && !(await robeRoom(bot, off, log))) log(`robes: only ${bot.free()} free for ${off} worn pieces the temple door wants off`);
    log(`robes: ${ROBES.map(r => `${r} ${bot.count(objId(r)) + (bot.isWorn(objId(r)) ? 1 : 0)}`).join(', ')} in ${bot.tickCount - t0} t, ${tries} fight(s), hp ${hp0} -> ${bot.stat('hitpoints').cur}, food ${food0} -> ${foodCount(bot)}`);
}
