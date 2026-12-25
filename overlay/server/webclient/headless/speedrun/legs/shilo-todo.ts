// shilo-todo.ts — Shilo Village (q-shilo.ts) route resume: which phases a retry must run again because the ITEM a done phase
// made is gone. The route adapter (qp/route/route-legs.ts shilo) skips every phase q-shilo's progress file records as done, so
// an item-only phase stayed skipped after its product left the pack, and k-beads then failed:
//   (both attempts, quest ~60 t): 'k-beads: no Beads of the Dead (crumpled scroll read? crafting 16?)'.
// WHICH input was missing is INFERRED, not proven (the error's inv=[..] tail and the adapter's 'Shilo: ..' / 'resume: pulled ..'
// lines decide it). Proven: the adapter skips phases recorded done even when their product is gone, and k-mound CONSUMES the
// rope (quest_zombiequeen.rs2:465), so RE-SHOP re-runs k-shop on every resume past k-mound; k-shop then buys a bronze bar +
// hammer when no wire is held, but k-smith (done) never ran again -> no wire.
// Content (quest_zombiequeen.rs2): bone beads = pommel (zqbevsword 623) + chisel, Crafting 15 (craft_ivorybeads :1252/:1254);
// Beads of the Dead = bone beads + bronze wire (1794) + %zq_map_mechanisms bit zq_read_crumpled_scroll (6, set by READING the
// crumpled scroll 608: opheld1 -> "Yes please.", :894-898; tested :1265) + Crafting 16 (:1270). The dolmen gives a NEW pommel
// only while ~zqhaspommel is false: no pommel / bone beads in inv+worn+bank, no Beads in inv/bank (:1146, used :1090-1093). So a
// pommel or bone beads IN THE BANK block k-cairn1: not voided, reported instead (resumePull should have pulled it).
// Wire: k-shop (bar + hammer) then k-smith (returns at once with a wire). Chisel: k-shop.
// The crumpled scroll is voided too (below): a lost one re-issues from the sacks.
// (shilo-azr-verify, LIVE: k-azr DONE with no crumpled scroll, then k-beads failed forever) the Ah Za Rhoon
// outputs (quest_zombiequeen.rs2): sacks :882 -> crumpled scroll 608 only while obj_gettotal(608) = 0 (inv+bank+worn, inv_procs.rs2
// :233; else mes "You find nothing in the sacks."); READING it (:894) sets bit 6, which k-beads' wire step tests (:1265); the read
// (k-tomb chisels it into the key, :1283). All re-issue once none is held/banked, so a LOST item = re-run k-mound + k-azr (+ k-bury);
// a BANKED one blocks the re-issue = MANUAL STEP (withdraw it). Bit 6 is a non-transmitted varp: proven only by q-shilo's notes
// (azrCrumpledRead = the scroll text shown after "Yes please."; crumpledUnread = k-beads saw "not really sure how this would fit").
// Pure: shilo-todo.test.ts. SR_SHILO_VOID=0 = off.
export const SHILO_IDS = { chisel: 1755, hammer: 2347, bronzeBar: 2349, wire: 1794, pommel: 623, boneBeads: 618, deadBeads: 616,
    crumpled: 608, zadimus: 610, boneShard: 604, key: 605 } as const;
export type ShiloNotes = { azrCrumpledRead?: boolean; crumpledUnread?: boolean; azrVoids?: number; banked?: string[] };
/** k-azr re-runs at most this many times by a void before the route stops with a MANUAL STEP */
export const AZR_VOID_CAP = 2;

/** phases done earlier whose product is gone -> run them again (in the phase order the caller already has) */
export function shiloVoided(done: readonly string[], count: (id: number) => number, worn: (id: number) => boolean = () => false, bank: (id: number) => number = () => 0, notes: ShiloNotes = {}): Array<{ phase: string; why: string }> {
    const I = SHILO_IDS, out: Array<{ phase: string; why: string }> = [];
    if (done.includes('k-tomb')) return out;
    if (!done.includes('k-azr')) {
        // k-azr failed its verify on a BANKED item (notes.banked, set by the loc's "already have one" reply) and the resume did not
        // pull it: re-entering cannot help (no re-issue while banked) -> MANUAL STEP now, not a k-shop/k-mound/k-azr loop
        const nb = notes.banked ?? [];
        const readProven = notes.azrCrumpledRead === true && notes.crumpledUnread !== true;
        if (nb.includes('crumpled') && count(I.crumpled) === 0 && !readProven) out.push({ phase: 'bank', why: 'crumpled scroll (608) is in the BANK (the sacks said "You find nothing") and its read is unproven' });
        if (nb.includes('bone shard') && count(I.boneShard) === 0 && count(I.key) === 0 && count(I.zadimus) === 0) out.push({ phase: 'bank', why: 'Zadimus corpse / bone shard / bone key is in the BANK (the gallows found nothing)' });
        return out;
    }
    const beadsMade = count(I.deadBeads) > 0 || worn(I.deadBeads) || bank(I.deadBeads) > 0 || done.includes('k-beads');
    const azr = (why: string) => { for (const p of ['k-mound', 'k-azr']) if (done.includes(p) && !out.some(o => o.phase === p)) out.push({ phase: p, why }); };
    // crumpled scroll / bit 6 (only k-beads needs it)
    if (!beadsMade && count(I.crumpled) === 0) {
        const readProven = notes.azrCrumpledRead === true && notes.crumpledUnread !== true;
        if (bank(I.crumpled) > 0 || (notes.banked ?? []).includes('crumpled')) {
            if (!readProven) out.push({ phase: 'bank', why: 'crumpled scroll (608) is in the BANK and its read is unproven: the sacks will not re-issue (obj_gettotal counts the bank)' });
        } else if (!readProven) azr(notes.crumpledUnread ? 'k-beads said the crumpled scroll was never read and none is held/banked (sacks re-issue)' : 'no crumpled scroll held/banked and its read is unproven (sacks re-issue)');
    }
    // bone shard (k-bury's product; k-tomb's key)
    if (done.includes('k-bury') && !done.includes('k-tomb') && count(I.boneShard) === 0 && count(I.key) === 0) {
        if (bank(I.boneShard) > 0 || bank(I.key) > 0 || (notes.banked ?? []).includes('bone shard')) out.push({ phase: 'bank', why: 'bone shard (604) / bone key (605) is in the BANK: the gallows will not re-issue' });
        else if (count(I.zadimus) > 0) out.push({ phase: 'k-bury', why: 'Zadimus corpse held, no bone shard' });
        else if (bank(I.zadimus) > 0) out.push({ phase: 'bank', why: 'Zadimus corpse (610) is in the BANK: the gallows will not re-issue' });
        else { azr('no bone shard / key / corpse held or banked (gallows re-issue)'); out.push({ phase: 'k-bury', why: 'no bone shard (re-bury the new corpse)' }); }
    }
    if (beadsMade || !done.includes('k-cairn1')) return out;
    const beads = count(I.boneBeads) > 0;
    if (!beads && count(I.pommel) === 0) {
        if (bank(I.pommel) > 0 || bank(I.boneBeads) > 0) out.push({ phase: 'bank', why: 'ivory pommel / bone beads are in the BANK (the dolmen will not re-issue; not pulled)' });
        else out.push({ phase: 'k-cairn1', why: 'no ivory pommel / bone beads' });
    }
    const wire = count(I.wire) > 0;
    const needShop = (!wire && !(count(I.bronzeBar) > 0 && count(I.hammer) > 0)) || (!beads && count(I.chisel) === 0);
    if (needShop && done.includes('k-shop')) out.push({ phase: 'k-shop', why: !wire ? 'no bronze wire (bar + hammer)' : 'no chisel' });
    if (!wire && done.includes('k-smith')) out.push({ phase: 'k-smith', why: 'no bronze wire' });
    return out;
}
/** `todo` (phase order) + the voided phases, in ALL's order; `manual` = stop the leg with this reason (a banked quest item the
 *  re-issue checks count, or k-azr voided AZR_VOID_CAP times already) instead of looping k-beads */
export function shiloTodo(all: readonly string[], done: readonly string[], count: (id: number) => number, worn?: (id: number) => boolean, bank?: (id: number) => number, notes: ShiloNotes = {}): { todo: string[]; voided: Array<{ phase: string; why: string }>; manual?: string } {
    const voided = shiloVoided(done, count, worn, bank, notes);
    const v = new Set(voided.map(x => x.phase));
    const todo = all.filter(p => !done.includes(p) || v.has(p));
    const banked = voided.filter(x => x.phase === 'bank');
    let manual: string | undefined;
    if (banked.length) manual = `MANUAL STEP: ${banked.map(b => b.why).join('; ')}. Withdraw it into the pack (free a slot) and READ the crumpled scroll if held ("Yes please."), then relaunch`;
    else if (v.has('k-azr') && (notes.azrVoids ?? 0) >= AZR_VOID_CAP) manual = `MANUAL STEP: k-azr re-run ${notes.azrVoids}x and its outputs are still missing (${voided.filter(x => x.phase === 'k-azr').map(x => x.why).join('; ')}). Check the bank for 608/604/605/610, else enter Ah Za Rhoon, search the sacks (2939,9285) and READ the crumpled scroll, search the gallows (2934,9325), bury the corpse at the sacred ground; then clear k-azr from logs/shilo/<acct>.json and relaunch`;
    return { todo, voided, ...(manual ? { manual } : {}) };
}

// ---- food floor + tomb heal (shilo-food-floor) --------------------------------------------------------------
// key, spade, runes, glory, chisel, rope x5, candle, tinderbox) -> 'route: LOW HP, no food, being hit (escape): hp 30/99' at
// (2892,9486). The leg's supply has shark x8, but the retry's keep-all pack (rope x5 ...) left no room and route-lib an earlier fix
// (withdrawFoodTrim, no floor) cut the shark line to 0; attempt 2's 'kit 2 slot(s) over: shark -2' was the same trim.
/** the q-shilo phases with fights (k-azr's gallows undead, k-tomb's Nazastarool x3) */
export const SHILO_FIGHT_PHASES = ['k-azr', 'k-tomb'] as const;
const SID = { rope: 954, tinderbox: 590, unlitCandle: 36, litCandle: 33, bones: 526 };
/** the shilo kit food policy: floor 4 (SH_FOOD_FLOOR=n overrides, 0 = off) while a fight phase is not done; surplus non-food
 *  banked first, in order: ropes above (k-mound ahead ? 1 : 0) + ropeReserve (the Legends winch), tinderboxes above 1, candles
 *  above 1 each, bones above k-tomb's 3 (0 once k-tomb is done). Item ids (the caller maps them to names). null = no policy. */
export function shiloFoodPolicy(done: readonly string[], ropeReserve = 1, env: Record<string, string | undefined> = process.env):
    { floor: number; surplus: Array<{ id: number; keep: number }>; why: string } | null {
    if (env.SH_FOOD_FLOOR === '0') return null;
    const ahead = SHILO_FIGHT_PHASES.filter(p => !done.includes(p));
    if (!ahead.length) return null;
    const n = Number(env.SH_FOOD_FLOOR);
    const floor = Number.isFinite(n) && n > 0 ? Math.floor(n) : 4;
    return {
        floor, why: `fights ahead: ${ahead.join(',')}`,
        surplus: [
            { id: SID.rope, keep: (done.includes('k-mound') ? 0 : 1) + Math.max(0, ropeReserve) },
            { id: SID.tinderbox, keep: 1 }, { id: SID.unlitCandle, keep: 1 }, { id: SID.litCandle, keep: 1 },
            { id: SID.bones, keep: done.includes('k-tomb') ? 0 : 3 },
        ],
    };
}
/** k-tomb gate: heal/restock first (a bank trip) when hp < 70% and fewer than 3 food are held. SH_TOMB_HEAL=0 = off. */
export function tombHealNeeded(hp: number, hpMax: number, food: number, env: Record<string, string | undefined> = process.env): boolean {
    if (env.SH_TOMB_HEAL === '0' || hpMax <= 0) return false;
    return hp < hpMax * 0.7 && food < 3;
}
/** the todo split around k-tomb in PHASES order: run `before`, then the gate, then `rest` (k-tomb onward). null = no k-tomb in todo or order. */
export function splitAtTomb(todo: readonly string[], order: readonly string[]): { before: string[]; rest: string[] } | null {
    const iT = order.indexOf('k-tomb');
    if (!todo.includes('k-tomb') || iT < 0) return null;
    const pos = (p: string) => { const i = order.indexOf(p); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
    return { before: todo.filter(p => pos(p) < iT), rest: todo.filter(p => pos(p) >= iT) };
}

// ---- k-tomb resume (shilo-food-floor, LIVE: attempt 2 after the tomb no-food escape) ----------------------
// '[shilo + 320] (2893,9480) bones -> door: NOT done after 12 ticks' with 'There are no more recesses to fill, you filled them all.'
// x3, then 'k-tomb: no corpse @ (2892,9486)'. Content (quest_zombiequeen.rs2): [oplocu,_zqtombdoor] says that line once
// %zombiequeen >= zombiequeen_unlocked_tombdoor (:1399-1404): the recesses are DONE and [oploc1,_zqtombdoor] enters (:1351-1357).
// [label,search_tombdolmen] (:1507-1524): quest complete -> "You have already completed this quest."; obj_gettotal(zqcorpse) > 0
// (inv+bank+worn) -> "You find nothing new on the dolmen." (the corpse is BANKED: the dolmen never gives another); bit
// zq_defeated_nazastarool3 set -> the corpse objbox + inv_add (overflow on a full pack goes to the floor); else the showdown, which
// says "The dolmen remains silent." while a Nazastarool form is attacking us (:1526-1533). The defeated bits persist in
// %zq_map_mechanisms, so a resume summons only the forms not yet beaten (:1545-1577). SH_TOMB_RESUME=0 = the old k-tomb.
export const tombResumeOn = (env: Record<string, string | undefined> = process.env): boolean => env.SH_TOMB_RESUME !== '0';
/** the tomb door: the recess step is done (enter by op1, no more bones) */
export function recessesDone(msgs: readonly string[]): boolean { return msgs.some(m => /no more recesses to fill/i.test(m)); }
/** what the dolmen's reply says: 'banked' (corpse elsewhere: withdraw it), 'complete', 'busy' (a form is on us: fight), null */
export function dolmenVerdict(msgs: readonly string[]): 'banked' | 'complete' | 'busy' | null {
    if (msgs.some(m => /already completed this quest|remains have been put to rest/i.test(m))) return 'complete';
    if (msgs.some(m => /find nothing new on the dolmen/i.test(m))) return 'banked';
    if (msgs.some(m => /dolmen remains silent/i.test(m))) return 'busy';
    return null;
}
