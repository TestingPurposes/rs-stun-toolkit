/// <reference types="bun" />
// route-keep.ts — the ROUTE runner's generic quest-item guard (four failures with one root cause:
// Witch's House magnet, Grand Tree items, Underground Pass spade, Sheep Herder poisoned feed + bones). Each was fixed with a
// per-leg keep list; this file makes the rule generic for every route bank visit (route-lib bankVisit + the runner's own
// deposits). A route bank visit never deposits:
//   (a) items of the CURRENT leg (supply / wear / keep / bank- and helper-staged),
//   (b) items of any route quest that is IN_PROGRESS per the quest journal (or attempted and unobservable): its leg.keep
//       + its supply/wear minus the shared route commodities (food, runes, coins, glories, the route weapons: the bank always
//       has more of those, and holding 20 sharks of a skipped quest would starve every later kit),
//   (c) worn items the next leg needs (wear list),
// When a visit still lacks room after depositing everything outside that set, it parks 'waiting: supply/slots' (exit 77)
// instead of depositing a protected item (route-lib SlotsPark). Exact-pack legs (Waterfall tomb, MM) are exempt: their pack
// must hold only the kit; the banked items come back through leg.keep + existing.ts resumePull.
// QUEST_UNIQUE (audit): every obj a route quest's content script counts with ~obj_gettotal / inv_total(bank, ..)
// (inv + worn + BANK): the quest refuses or skips a re-issue while one sits in the bank. Merged into leg.keep (route-legs.ts).
// SR_ROUTE_KEEP=0 reverts the whole guard (old per-leg keep lists only). Pure: no engine, no route imports.
import { objId } from '../../../core.js';
import { gearFor, wearposConflicts, type GearItem } from '../../../../gear-table.js';

export const routeKeepOn = (env: Record<string, string | undefined> = process.env): boolean => env.SR_ROUTE_KEEP !== '0';

/** quest-content audit: objs counted inv+worn+bank (~obj_gettotal /
 *  inv_total(bank, ..)) by the quest's own scripts, per route leg id. Other quests'
 *  objs a script also counts (death: law_talisman, trollromance_toboggon; biohazard: regicide_alchemy) are left out. */
export const QUEST_UNIQUE: Record<string, string[]> = {
    witchhouse: ['magnet', 'witches_shedkey'],
    biohazard: ['birdfeed', 'distillator', 'doctor_gown', 'touch_paper'],
    arrav: ['arravshield1', 'arravshield2'],
    chompy: ['ogre_bow'],
    crest: ['avan_crest', 'caleb_crest', 'steel_gauntlets'],
    deathplat: ['death_climbingboots', 'death_combination', 'death_entrancecert', 'death_iou', 'death_secretwaymap', 'death_spikedboots'],
    demon: ['silverlight_key_1', 'silverlight_key_3'],
    touristtrap: ['slave_shirt', 'slave_robe', 'slave_boots', 'metal_key', 'tentipineapple', 'thbedobinkey', 'thcaptplans', 'thprotodart', 'thprotodarttip'],
    dragon: ['antidragonbreathshield', 'dragonmap', 'mappart1', 'mappart3'],
    naturespirit: ['silver_sickle_blessed', 'druid_pouch_empty', 'druid_pouch'],   // the pouch (Filliman gives one, once)
    eadgar: ['eadgar_dirty_druid_robe', 'eadgar_drunk_parrot', 'eadgar_troll_storeroom_key'],
    plague: ['ardougnescroll', 'gasmask', 'turnip_book'],
    gertrude: ['gertrudekittens'],
    grail: ['holy_grail'],
    grandtree: ['grandtree_daconiarock', 'grandtree_gloughskey', 'grandtree_invasionplans', 'grandtree_journal', 'grandtree_order', 'grandtree_translationbook',
        'grandtree_twigo', 'grandtree_twigt', 'grandtree_twigu', 'grandtree_twigz'],
    hazeel: ['carnillean_armour', 'mark_of_hazeel'],
    heros: ['blamish_oil', 'blamish_snail_slime', 'hot_feather', 'ice_gloves', 'id_papers', 'lava_eel', 'master_thief_armband', 'misc_key', 'oily_fishing_rod',
        'petecandlestick', 'raw_lava_eel'],
    horror: ['guthixbook_complete', 'horror_casket', 'saradominbook_complete', 'unfinished_guthixbook', 'unfinished_saradominbook', 'unfinished_zamorakbook',
        'zamorakbook_complete'],
    ikov: ['ikov_pendantofarmardyl', 'ikov_pendantoflucien', 'ikov_staffofarmardyl'],
    digsite: ['digexpertscroll', 'digplainletter', 'recommendedletter'],
    observatory: ['keep_key', 'lens_mould'],
    watchtower: ['ogretooth', 'powering_crystal1', 'powering_crystal2', 'powering_crystal3', 'powering_crystal4'],   // + crystal 1 (2380; live: banked c1 = 'I had another crystal but I lost it')
    legends: ['bullroarer', 'deathdagger', 'goldbowlbless_pure', 'heartcrystal', 'heartcrystal_glow', 'heartcrystal_sectiona', 'heartcrystal_sectionb',
        'heartcrystal_sectionc', 'holyforce', 'machette', 'thkaramjamap', 'thkaramjamapcomp', 'thtotempole', 'thtotempolegift', 'yommiseeds', 'yommiseeds_germ'],
    throne: ['misc_ghrimbook', 'misc_treaty'],
    mm: ['mm_gnome_royal_seal'],
    mortton: ['serum_book'],
    murder: ['murderbook', 'murderbottle', 'murdercup', 'murdernecklace', 'murderneedle', 'murderpot', 'murderpot2', 'murderweapon'],
    ghost: ['ghostskull'],
    regicide: ['regicide_alchemy', 'regicide_barrel_lid_fused', 'regicide_crystal_pendant', 'regicide_iorwerth_message'],
    knight: ['faladian_sword'],
    tbwt: ['tbwt_burnt_jogre_bones_marinated_in_karambwanji', 'tbwt_seaweed_in_monkey_skin_sandwich', 'tbwt_sliced_banana_in_karamja_rum'],
    totem: ['tribal_totem'],
    tgv: ['orb_of_protection', 'orbs_of_protection'],
    upass: ['brokenibanstaff', 'ibandoll', 'ibanstaff', 'klanks_gauntlets'],
    fremennik: ['viking_another_map', 'viking_beerkeg', 'viking_bowstring', 'viking_champion_token', 'viking_draugen_talisman', 'viking_draugen_talisman_uncharged',
        'viking_enchanted_strung_lyre', 'viking_golden_fleece', 'viking_golden_wool', 'viking_legendary_cocktail', 'viking_map_to_hunting_grounds',
        'viking_musical_tree_branch', 'viking_new_boots', 'viking_promissary_note', 'viking_promissary_note2', 'viking_promissary_note3', 'viking_rare_flower',
        'viking_song', 'viking_strung_lyre', 'viking_unique_fish', 'viking_unstrung_lyre', 'viking_weather_forecast', 'vt_useless_rock'],
    shilo: ['charcoal', 'mosol_wampum_belt', 'papyrus', 'zqberviriusscroll', 'zqberviriusscroll2', 'zqbevsword', 'zqbonebeads', 'zqbonekey', 'zqboneshard', 'zqcorpse',
        'zqcrystal', 'zqdeadbeads', 'zqplaque', 'zqrashiliyiascroll', 'zqzadimusbones'],
};

/** per bot: the protect set of the bank visit in progress (Runner.refreshProtect sets it before every prep / mid-quest bank) */
export const ROUTE_PROTECT = new WeakMap<object, Map<string, string>>();
/** per bot: the names the route took off and means to wear again (Runner.tookOff; legends no-drop.ts never drops them) */
export const ROUTE_TOOK_OFF = new WeakMap<object, Set<string>>();
export function protectIdsOf(bot: object, env: Record<string, string | undefined> = process.env): Set<number> {
    const p = routeKeepOn(env) ? ROUTE_PROTECT.get(bot) : undefined;
    const s = new Set<number>();
    for (const n of p?.keys() ?? []) { try { s.add(objId(n)); } catch { /* unknown name */ } }
    return s;
}

export interface Slot { obj: number; count: number }
/** the deposit decision of one bank burst: every held stack outside keep ∪ protect goes; `saved` = held stacks that only the
 *  protect set kept (would have been banked by the old keep lists) */
export function depositSplit(inv: Slot[], keepIds: Set<number>, protIds: Set<number>): { deposit: number[]; kept: number[]; saved: number[] } {
    const deposit = new Set<number>(), kept = new Set<number>(), saved = new Set<number>();
    for (const s of inv) {
        if (keepIds.has(s.obj)) kept.add(s.obj);
        else if (protIds.has(s.obj)) { kept.add(s.obj); saved.add(s.obj); }
        else deposit.add(s.obj);
    }
    return { deposit: [...deposit], kept: [...kept], saved: [...saved] };
}
/** room check after every allowed deposit: `free` now, `want` slots the withdrawal needs, `protectedSlots` held slots that only
 *  the protect set holds. ok | park (protected items block the kit: 'waiting: supply/slots') | fail (too small even without them) */
export function slotsVerdict(free: number, want: number, protectedSlots: number): { verdict: 'ok' | 'park' | 'fail'; deficit: number } {
    const deficit = Math.max(0, want - free);
    if (deficit === 0) return { verdict: 'ok', deficit: 0 };
    return { verdict: protectedSlots > 0 ? 'park' : 'fail', deficit };
}
/** slots the withdrawal still takes + the leg's reserve (Priest in Peril: 27 kit slots + ONE free slot for the golden key)
 *  - the free slots now. 0 = fits with the reserve kept. */
export function slotDeficit(free: number, want: number, reserve = 0): number {
    return Math.max(0, want + Math.max(0, reserve) - free);
}
/** Priest in Peril's restock (27 essence) may bank the leg's own spent rune stacks. SR_PIP_RESTOCK_RELEASE=0 reverts */
export const pipRestockReleaseOn = (env: Record<string, string | undefined> = process.env): boolean => env.SR_PIP_RESTOCK_RELEASE !== '0';
/** the park line item (supply-wait.ts routeWaitMsg turns a free_slots-only shortfall into 'waiting: supply/slots: ...') */
export const SLOTS_ITEM = 'free_slots';

// ---- kit fit (route-lib bankVisit) ------------------------------------------------------------------------------------
/**  a bot Seers prep heros, rc=75 'pack too small ... free 17'): held harralandervial, airrune, coins
 *  and 8 SHARKS = all kit items (Black Arm SUPPLY shark x8 already held, so never in the withdrawal), want 18 slots: the kit is
 *  29 slots. an earlier fix trims food only from the WITHDRAWAL; this trims HELD kit food down to the room. */
export const KIT_FOOD_RE = /^(shark|lobster|swordfish|trout|tuna|bass|monkfish)$/;
/** slots the withdrawal still takes: a stackable already held costs 0, a new stack 1, a non-stackable n (= route-lib fits()) */
export function wantSlots(short: Array<{ obj: string; n: number }>, held: (name: string) => number, isStack: (name: string) => boolean): number {
    let want = 0;
    for (const w of short) want += isStack(w.obj) ? (held(w.obj) > 0 ? 0 : 1) : w.n;
    return want;
}
/** held kit food to bank so the withdrawal fits: the biggest held food stack the kit names, cut by the deficit, never below
 *  `floor` (the heros module eats down to 3 itself). null = no deficit / no held kit food / nothing above the floor. */
export function heldFoodTrim(free: number, want: number, held: Array<{ name: string; count: number }>, needNames: Set<string>, floor = 3,
    quest: Map<string, number> = QUEST_FOOD): { name: string; held: number; keep: number; cut: number } | null {
    const deficit = want - free;
    if (deficit <= 0) return null;
    const tot = new Map<string, number>();
    for (const h of held) if (KIT_FOOD_RE.test(h.name) && needNames.has(h.name)) tot.set(h.name, (tot.get(h.name) ?? 0) + h.count);
    // crest-caleb: never below a quest's own count of that food (the floor covers 1 today; a larger quest count must hold too)
    const room = (n: string, c: number) => Math.max(0, c - Math.max(floor, quest.get(n) ?? 0));
    const best = [...tot].sort((a, b) => room(b[0], b[1]) - room(a[0], a[1]))[0];
    if (!best) return null;
    const cut = Math.min(deficit, room(best[0], best[1]));
    return cut > 0 ? { name: best[0], held: best[1], keep: best[1] - cut, cut } : null;
}
/**  a bot crest, 2 tries 'caleb 1: chat not done (options [])' at Caleb): the Catherby prep was
 *  1 slot over, an earlier fix took the FIRST food line of the withdrawal = the crest's swordfish x1 (SUPPLY lists the fish before the
 *  sharks) and cut it to 0. Caleb at stage 2 without all 5 fish says "Remember, I want..." and ends the chat with no options
 *  (crest_caleb.rs2:64-85). Food a QUEST hands in (not eats) is never trimmed below the quest's count. Name -> count. */
export const QUEST_FOOD: Map<string, number> = new Map([
    // Family Crest, Caleb (crest_caleb.rs2:66-70 inv_total >= 1 each; q-family-crest SUPPLY)
    ['swordfish', 1], ['bass', 1], ['tuna', 1], ['salmon', 1], ['shrimp', 1],
]);
/** 's withdrawal food trim, pure: the kit food line with the most cuttable units (was: the first one), cut by the
 *  deficit, never taking the account (held + withdrawn) below a quest's own count (QUEST_FOOD). null = nothing cuttable. */
export function withdrawFoodTrim(short: Array<{ obj: string; n: number }>, deficit: number, held: (name: string) => number,
    quest: Map<string, number> = QUEST_FOOD): { obj: string; cut: number } | null {
    if (deficit <= 0) return null;
    const room = (w: { obj: string; n: number }) => Math.max(0, Math.min(w.n, w.n + held(w.obj) - (quest.get(w.obj) ?? 0)));
    const f = short.filter(w => KIT_FOOD_RE.test(w.obj) && room(w) > 0).sort((a, b) => room(b) - room(a))[0];
    return f ? { obj: f.obj, cut: Math.min(room(f), deficit) } : null;
}
/** why each held stack stayed in the pack (the 'pack too small' line): 'shark x8 (kit), rope (protect: quest)' */
export function keptWhy(held: Array<{ name: string; count: number }>, kit: Set<string>, prot: Map<string, string> | undefined, precious: Set<string>): string {
    const tot = new Map<string, number>();
    for (const h of held) tot.set(h.name, (tot.get(h.name) ?? 0) + h.count);
    return [...tot].map(([n, c]) => {
        const why = kit.has(n) ? 'kit' : prot?.has(n) ? `protect: ${prot.get(n)}` : precious.has(n) ? 'precious/always-keep' : 'not deposited?';
        return `${n}${c > 1 ? ' x' + c : ''} (${why})`;
    }).join(', ');
}

// ---------------------------------------------------------------------------------------------------------------------
// STRIP KIT KEEP (LIVE ~ a long run Nature Spirit retry after a resume): the prep strip
// took off rune_full_helm, amulet_of_strength, rune_chainbody, antidragonbreathshield, rune_platelegs (none in the leg's WEAR
// rune_scimitar + amulet_of_ghostspeak), the retry keep-all kept all 5 in the pack, resumePull then withdrew 11 prayer
// restores: 0 free, 'pears 0, stems 0'. Worn KIT armour that shares no wearpos with the leg's WEAR costs no pack slot worn:
// it stays worn on a non-exact leg. Quest leftovers (gas mask, Khazard armour, priest robes) are not kit and still come off.
// SR_STRIP_KIT_KEEP=0 = the old strip.
// ---------------------------------------------------------------------------------------------------------------------
export const KIT_ARMOUR_RE = /^(bronze|iron|steel|black|white|mithril|adamant|rune|dragon)_(full_helm|med_helm|chainbody|platebody|platelegs|plateskirt|sq_shield|kiteshield)$|^amulet_of_(strength|power|accuracy|defence|magic)$|^antidragonbreathshield$|^(blue_|red_|black_)?dragonhide_(body|chaps)$|^(blue_|red_|black_)?dragon_vambraces$|^(leather|studded)_(body|chaps|vambraces)$|^coif$/;
export function gearByName(n: string): GearItem | undefined { try { return gearFor(objId(n)); } catch { return undefined; } }
/** a worn kit piece the prep strip leaves on: kit armour/jewellery (KIT_ARMOUR_RE, in the gear table) that no WEAR item of the
 *  leg would knock off (wearpos_conflicts). A WEAR name missing from the gear table = unknown slot = strip (the old rule). */
export function keepWornKit(worn: string, wear: string[], gear: (n: string) => GearItem | undefined = gearByName): boolean {
    if (!KIT_ARMOUR_RE.test(worn)) return false;
    const g = gear(worn);
    if (!g || g.slot === 3) return false;
    for (const w of wear) { const gw = gear(w); if (!gw || wearposConflicts(gw, g)) return false; }
    return true;
}
/** the food floor of one bank visit: QUEST_FOOD + the leg's own floor (leg.foodFloor), the larger count per name */
export function foodFloorMap(floor: Record<string, number> | undefined, env: Record<string, string | undefined> = process.env, base: Map<string, number> = QUEST_FOOD): Map<string, number> {
    const m = new Map(base);
    if (env.SR_LEG_FOOD_FLOOR === '0' || !floor) return m;
    for (const [n, c] of Object.entries(floor)) m.set(n, Math.max(m.get(n) ?? 0, c));
    return m;
}
/** shilo-food-floor (LIVE: shilo: the retry's keep-all pack held rope x5 - all protected leg.keep tools - so
 *  cut the shark x8 line to 0 and k-tomb was entered with NO food). A floor alone would only turn that into 'pack too
 *  small': spare copies of protected TOOLS are banked first (leg.foodFloorSpare, name -> keep), in order, until `deficit` slots
 *  are free. Pure; held = one entry per pack slot (non-stackables). */
export function spareDeposits(held: Array<{ name: string; count: number }>, spare: Array<{ name: string; keep: number }>, deficit: number): Array<{ name: string; n: number }> {
    const out: Array<{ name: string; n: number }> = [];
    let left = deficit;
    for (const s of spare) {
        if (left <= 0) break;
        const n = Math.min(Math.max(0, held.filter(h => h.name === s.name).length - s.keep), left);
        if (n > 0) { out.push({ name: s.name, n }); left -= n; }
    }
    return out;
}
/** PACK KIT WEAR (same live pack: rune_full_helm in the PACK. Underground Pass' temple door takes everything but the
 *  Zamorak robes off in the MODULE (q-underground-pass unequipExcept), so the route never listed it in tookOff and rewearTaken
 *  never put it back; the retry's keep-all then carried it into Regicide). Kit armour held in the pack that keepWornKit allows
 *  (no WEAR conflict) and that knocks off nothing worn now goes back on at the prep: one slot each. One piece per wear slot.
 *  SR_PACK_KIT_WEAR=0 reverts. */
export function packKitWearPlan(held: string[], wear: string[], wornNow: string[], need: Set<string>, gear: (n: string) => GearItem | undefined = gearByName, env: Record<string, string | undefined> = process.env): string[] {
    if (env.SR_PACK_KIT_WEAR === '0') return [];
    const out: string[] = [], worn = [...wornNow];
    for (const n of [...new Set(held)]) {
        if (need.has(n) || !keepWornKit(n, wear, gear)) continue;
        const g = gear(n)!;
        if (worn.some(w => { const gw = gear(w); return !gw || wearposConflicts(g, gw); })) continue;
        out.push(n); worn.push(n);
    }
    return out;
}
