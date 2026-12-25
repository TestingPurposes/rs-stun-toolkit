/// <reference types="bun" />
// waterfall-tomb.ts — what Glarial's tomb refuses (Waterfall Quest), computed from the REAL configs.
//
// The gate: proc waterfall_can_enter_glarials_tomb (content quest_waterfall.rs2:44-100) runs when the pebble is used on the
// tombstone; any hit = "But nothing happens." (l.113) and no teleport down. A bot failed
// there twice: Nature Spirit had taken its rune armour off INTO the pack, and the resume path only dropped spare runes.
//   inv OR worn : the 24 categories in GATE.both (armour_* / weapon_* / arrows)
//   worn only   : flowers                       (the script checks inv_totalcat(worn, flowers) only)
//   inv only    : runes (category_149), unstrung_bow, every trail_clue_* / trail_casket_* category, cannon_parts, and the
//                 named objs in GATE.invNames (knife, needle, thread, ball_of_wool, leathers, bow string, shafts, logs)
// Not refused: jewellery (amulet of strength, glory), potions, food, quest items, noted gear (the engine's toCertificate never
// copies the category: ObjType.ts:295; a cert is its own id, so the named-obj checks miss it too), rope, the druid pouch.
// The obj -> category table lives in waterfall-tomb-refuse.json (only the gate's categories), generated from the .obj configs
// the gate's own category list from quest_waterfall.rs2, so a content change fails the test instead of a live bot.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

export const GATE = {
    both: ['armour_hands', 'weapon_staff', 'armour_helmet', 'armour_body', 'armour_legs', 'armour_shield', 'armour_cape', 'armour_godcape',
        'weapon_slash', 'weapon_blunt', 'weapon_stab', 'weapon_crossbow', 'weapon_axe', 'weapon_pickaxe', 'weapon_javelin', 'weapon_2h_sword',
        'weapon_spear', 'weapon_spiked', 'weapon_thrown', 'weapon_scythe', 'weapon_bow', 'weapon_claws', 'weapon_polearm', 'arrows'],
    wornOnly: ['flowers'],
    invOnly: ['category_149', 'unstrung_bow', 'trail_clue_easy', 'trail_clue_medium', 'trail_clue_hard', 'trail_casket_easy', 'trail_casket_medium',
        'trail_casket_hard', 'cannon_parts'],
    invNames: ['headless_arrow', 'arrow_shaft', 'bow_string', 'knife', 'ball_of_wool', 'needle', 'thread', 'leather', 'hard_leather', 'dragon_leather',
        'dragon_leather_blue', 'dragon_leather_red', 'dragon_leather_black', 'logs', 'magic_logs', 'yew_logs', 'maple_logs', 'willow_logs', 'oak_logs'],
};
export const GATE_CATS = [...GATE.both, ...GATE.wornOnly, ...GATE.invOnly];

/** every obj of the gate's categories in the .obj configs under `dir` (content/scripts): name -> category (sorted keys) */
export function objCategories(dir: string, cats: string[] = GATE_CATS): Record<string, string> {
    const want = new Set(cats), out: Record<string, string> = {};
    const walk = (d: string) => {
        for (const f of readdirSync(d)) {
            const p = join(d, f);
            if (statSync(p).isDirectory()) { walk(p); continue; }
            if (!f.endsWith('.obj')) continue;
            let name = '';
            for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
                const h = /^\[([^\]]+)\]/.exec(line);
                if (h) { name = h[1]!; continue; }
                const c = /^category=(\S+)/.exec(line);
                if (c && name && want.has(c[1]!)) out[name] = c[1]!;
            }
        }
    };
    walk(dir);
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** the gate's own lists, parsed from quest_waterfall.rs2 (the test compares them with GATE) */
export function gateFromScript(src: string): typeof GATE {
    const body = src.slice(src.indexOf('[proc,waterfall_can_enter_glarials_tomb]'));
    const proc = body.slice(0, body.indexOf('return(true);'));
    const inv = new Set<string>(), worn = new Set<string>(), names: string[] = [];
    for (const m of proc.matchAll(/inv_totalcat\((inv|worn),\s*(\w+)\)/g)) (m[1] === 'inv' ? inv : worn).add(m[2]!);
    for (const m of proc.matchAll(/inv_total\(inv,\s*(\w+)\)/g)) names.push(m[1]!);
    return {
        both: [...inv].filter(c => worn.has(c)),
        wornOnly: [...worn].filter(c => !inv.has(c)),
        invOnly: [...inv].filter(c => !worn.has(c)),
        invNames: names,
    };
}

let TABLE: Record<string, string> | null = null;
/** waterfall-tomb-refuse.json (name -> category); `file` for tests */
export function refuseTable(file = resolve(import.meta.dir, 'waterfall-tomb-refuse.json')): Record<string, string> {
    return (TABLE ??= JSON.parse(readFileSync(file, 'utf8')).objs as Record<string, string>);
}

export interface Refused { name: string; where: 'inv' | 'worn'; why: string }
/** what the gate would refuse among `inv` (pack obj names) and `worn` (worn obj names): pure */
export function tombRefused(inv: string[], worn: string[], table: Record<string, string> = refuseTable()): Refused[] {
    const both = new Set(GATE.both), wornOnly = new Set(GATE.wornOnly), invOnly = new Set(GATE.invOnly), names = new Set(GATE.invNames);
    const out: Refused[] = [];
    for (const n of new Set(inv)) {
        const c = table[n];
        if (c && (both.has(c) || invOnly.has(c))) out.push({ name: n, where: 'inv', why: c === 'category_149' ? 'rune' : c });
        else if (names.has(n)) out.push({ name: n, where: 'inv', why: n });
    }
    for (const n of new Set(worn)) {
        const c = table[n];
        if (c && (both.has(c) || wornOnly.has(c))) out.push({ name: n, where: 'worn', why: c });
    }
    return out;
}
/** the tomb refuses clue scrolls; one is never dropped, so the script stops and says so */
export const isClueName = (n: string) => /^trail_clue_/.test(n);

/** the Waterfall quest items (obj 292..298, waterfall.obj; all tradeable=no). A resumed route leg keeps them through a prep and
 *  pulls them back from the bank (route/existing-lib.ts LEGS.waterfall.keep -> existing.ts resumePull). */
export const WF_QUEST_ITEMS = ['baxtorian_book_waterfall_quest', 'golrie_key_waterfall_quest', 'glarials_pebble_waterfall_quest',
    'glarials_amulet_waterfall_quest', 'glarials_urn_full_waterfall_quest', 'baxtorian_key_waterfall_quest'];

/**  a bot ('no pebble for the tombstone (resume)'): journal stage 4 (it had entered the tomb once) but on
 *  the tomb must be entered again. The bank pull (resumePull) brings the pebble back when the own bank holds it; when it is
 *  nowhere, the pebble comes from Golrie again (golrie.rs2:10 re-gives it whenever none is in the INVENTORY; his crate gives
 *  the key at any stage >= 3). true = take the S <= 3 pebble path (phase C). WF_PEBBLE_GOLRIE=0 reverts. */
export function pebbleFromGolrie(s: { S: number; resuming: boolean; inTomb: boolean; pebble: boolean; amulet: boolean; urn: boolean },
    env: Record<string, string | undefined> = process.env): boolean {
    if (s.pebble) return false;
    if (s.S <= 3) return true;
    return env.WF_PEBBLE_GOLRIE !== '0' && s.resuming && s.S === 4 && !s.inTomb && !(s.amulet && s.urn);
}

if (import.meta.main) {
    const i = process.argv.indexOf('--gen');
    const dir = i >= 0 ? process.argv[i + 1] : undefined;
    if (!dir) { console.error('usage: bun waterfall-tomb.ts --gen <rs-sdk server/content/scripts>'); process.exit(2); }
    const objs = objCategories(dir);
    const out = resolve(import.meta.dir, 'waterfall-tomb-refuse.json');
    writeFileSync(out, JSON.stringify({ _doc: 'Glarial\'s tomb gate (quest_waterfall.rs2 waterfall_can_enter_glarials_tomb): obj -> category for the gate\'s categories, from the rev-289 .obj configs. Regenerate: bun waterfall-tomb.ts --gen <server/content/scripts>', objs }, null, 0).replace(/,"/g, ',\n"') + '\n');
    console.log(`wrote ${out}: ${Object.keys(objs).length} objs`);
}
