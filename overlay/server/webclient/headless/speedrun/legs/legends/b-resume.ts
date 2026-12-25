// =====================================================================================================
// legs/legends/b-resume.ts — segment B resume entry + strength gate retry (pure: no engine, no route imports)
// =====================================================================================================
// Root cause (quest_legends.rs2 [label,open_inner_ancient_gate] + [label,inner_ancient_gate_stuck]): every failed force
// (stat_random(strength, 0, 255)) drains strength by 2-3 (stat_sub 1, then 1-2 more). Below 50 the gate no longer offers the
// force; coming from the SOUTH (the way back, z < the gate's z) it offers "Yes, I'll try to push through." instead: a sure pass
// (p_teleport 0_43_145_58_34 = (2810,9314), 8 damage). B's dialog only knew the force line -> 'unplanned choice' x10 -> fail.
// (The "You're spun around mid air" message is the crumbled/jagged wall's agility fail - it still lands you on the far side.)
// Attempt 2 (resume, 'segments done earlier A', standing at (2653,2957) off Karamja): the step-8 'walk to 2781,2933' ran before
// enterCave()'s fix-415 belt travel + jungle chop -> 'no route (island)' after ~6 replans of 1.4-2.1 s navFindPath each.
// Kill switches: LG_B_RESUME_ENTRY=0 (old step-8 walk, no island pre-check, no book skip), LG_B_GATE_RETRY=0 (old gate loops).

export type Isle = 'under' | 'karamja' | 'entrana' | 'crandor' | 'main';

/** Same classes as core.ts travel()'s island guard (SR_ISLAND_GUARD): Karamja (incl. the Kharazi jungle), Entrana, Crandor, under. */
export function isleOf(t: { x: number; z: number }): Isle {
    if (t.z >= 6400) return 'under';
    if (t.x >= 2740 && t.x <= 2970 && t.z >= 2870 && t.z <= 3235) return 'karamja';
    if (t.x >= 2800 && t.x <= 2870 && t.z >= 3320 && t.z <= 3395) return 'entrana';
    if (t.x >= 2810 && t.x <= 2870 && t.z >= 3220 && t.z <= 3310) return 'crandor';
    return 'main';
}

/** A walk from `from` to `to` that can only end in 'no route (island)': fail it once, before any path search. */
export function islandWalk(from: { x: number; z: number }, to: { x: number; z: number }): boolean {
    const a = isleOf(from), b = isleOf(to);
    return a !== b && a !== 'under' && b !== 'under';
}

/** Step 8 (the cave + trials) on entry: what to run.
 *  - walkRocks: the plain walk to the cave rocks (2781,2933) is only safe from inside the jungle; from outside, enterCave()'s
 *    fix-415 path (belt travel + jungle chop) must run first, so the plain walk is skipped.
 *  - skipTrials: the Book of Binding is held (a resume after the gem room): trials, gems and the way back are done; the cave
 *    rocks drop us into the main cave, so step 11 follows directly. */
export function bStep8Plan(o: { enabled: boolean; insideJungle: boolean; inCave: boolean; bookHeld: boolean }): { walkRocks: boolean; enterCave: boolean; skipTrials: boolean } {
    if (!o.enabled) return { walkRocks: true, enterCave: true, skipTrials: false };
    return { walkRocks: o.insideJungle && !o.inCave, enterCave: !o.inCave, skipTrials: o.bookHeld };
}

export const GATE_FORCE = /^Yes, I'm very strong, I'll force them open\.$/;
export const GATE_PUSH = /^Yes, I'll try to push through\.$/;

/** Dialog answers for the strength gate. Way back (from the south) with the retry on: the push-through line too (str < 50). */
export function gateAnswers(back: boolean, retry: boolean): RegExp[] {
    return back && retry ? [GATE_FORCE, GATE_PUSH] : [GATE_FORCE];
}

/** Bounded in-place retries. Way in (from the north): below strength 50 the gate refuses outright (no stuck option), so stop
 *  there; way back: keep going (the push-through is a sure pass). `tries` = attempts made so far. */
export function gateTryAgain(o: { back: boolean; retry: boolean; tries: number; maxTries: number; strength: number }): boolean {
    if (o.tries >= o.maxTries) return false;
    if (!o.retry) return true;
    return o.back || o.strength >= 50;
}

/** Default bounds: old loops had 4 (in) and 10 (back). */
export function gateMaxTries(back: boolean, retry: boolean, env = process.env.LG_B_GATE_TRIES): number {
    if (!retry) return back ? 10 : 4;
    const n = Number(env ?? '');
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : (back ? 12 : 8);
}
