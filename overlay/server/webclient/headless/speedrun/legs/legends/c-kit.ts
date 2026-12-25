// legends/c-kit.ts — Legends' Quest C: the magic-trial gate kit, and which branch a retry takes at journal stage 15.
// Seen: 'segC magic gate: not done after 432 t at {2763,9312}' with "You must be
// holding an orb to enchant it." x N. The pack held no stafforb, water/cosmic runes, vial or rope: the C kit never reached it.
// Cause (inferred from the code + the pack) (seg-c.ts 293b stage-15 resume): the belt meeting drops the bullroarer BEFORE it takes the kit, and a retry read
// "bullroarer gone + no vial/herbs/bravery potion held" as "meeting done + bravery drunk" (pd15 false -> doHerbs false -> no
// meeting, no herbs, no bravery) and went straight into the catacombs. Any try that ended between the drop and a complete kit
// (crit park, short bank, a fail on the way) did this. Also every catacomb resume (rp / start 'gate') ran with no kit check.
// (Alternative that also fits: the kit was spent on an earlier pass and the bot came back south through the gate (its op1 from
// the north side pulls you through, quest_legends.rs2:955-960). The pack also lacked the lockpick + pickaxe. Both cases end
// in the same guards below.)
// Content (rev 289): charge_orb.rs2 needs a stafforb held ("You must be holding an orb to enchant it."), magic_spells.dbrow
// magic_spell_charge_water_orb = water x30 + cosmic x3, magic 56; quest_legends.rs2 legends_cast_orb_door deletes the orb and the
// runes. The vial is used at the snake-weed mix (overworld, before the gate); the rope once at the winch (the tied bit
// %legends_bits legends_tied_rope_winch persists, the search gives it back); the winch needs legends_drank_bravery_potion
// ('too scary' otherwise), a bit no client packet shows and the journal does not tell apart (legends_journal.rs2:237-243).
// So "bravery drunk" is remembered by us (progress/<acct>-legends-c.json, written after the drink).
// Pure: c-kit.test.ts.
export type Item = { name: string; n: number };

/** what the magic-trial gate consumes (Charge Water Orb on lgmagictrialgateclosed) */
export const GATE_KIT: Item[] = [{ name: 'stafforb', n: 1 }, { name: 'waterrune', n: 30 }, { name: 'cosmicrune', n: 3 }];

export function gateKitMissing(count: (name: string) => number, kit: Item[] = GATE_KIT): Item[] {
    return kit.filter(i => count(i.name) < i.n).map(i => ({ name: i.name, n: i.n - count(i.name) }));
}
export const itemsStr = (l: Item[]) => l.map(i => i.n > 1 ? `${i.name} x${i.n}` : i.name).join(',');

/** stage-15 (Gujuo gave the recipe) overworld branch: herbs + bravery again? belt meeting? `fix` false = the old rule. */
export function stage15Plan(o: { ow: number; preDrink: boolean; braveryMark: boolean; bullroarer: boolean; helper: boolean; gateMissing: number; vialHeld: boolean; fix: boolean }): { pd15: boolean; doHerbs: boolean; meet: boolean } {
    // old: bravery "not drunk yet" only while a bravery input is held; new: also when we never recorded the drink AND the gate
    // kit is short (= the meeting never completed, so the vial never came either). A bot holding the kit with no mark (drank
    // before this fix) keeps the old rule: no re-brew.
    const pd15 = o.ow === 15 && (o.preDrink || (o.fix && !o.braveryMark && o.gateMissing > 0));
    const doHerbs = o.ow < 15 || pd15;
    const old = o.helper && doHerbs && (o.ow < 15 || o.bullroarer);
    // new: a stage-15 retry also meets when the gate kit is short, or when the herbs are redone and the vial is gone
    const meet = old || (o.fix && o.helper && o.ow === 15 && (o.gateMissing > 0 || (doHerbs && !o.vialHeld && !o.preDrink)));
    return { pd15, doHerbs, meet };
}

/** a resume that starts inside the catacombs before the gate (rp bookcase/lockgate, start 'gate'): what to do about the kit */
export function catacombKitAction(o: { gateAhead: boolean; resumeInCaves: boolean; missing: number; helper: boolean; fix: boolean; outOk: boolean }): 'ok' | 'out' | 'fail' {
    if (!o.fix || !o.gateAhead || !o.resumeInCaves || o.missing === 0) return 'ok';
    return o.helper && o.outOk ? 'out' : 'fail';
}
