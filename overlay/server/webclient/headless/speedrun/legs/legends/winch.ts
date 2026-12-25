// legends/winch.ts — Legends' Quest C: the winch room after the magic-trial gate -> climb down to the Viyeldi caves.
// Content (the rev-289 engine quest_legends.rs2):
//   [label,legends_cast_orb_door] ~1530-1554: water orb on the gate -> ~agility_exactmove(...0_43_145_11_40 = (2763,9320))
//     (p_exactmove + p_delay: the player is DELAYED, OPLOC/OPLOCU are dropped), then ~objbox(stafforb, "The orb shatters ...
//     It seems that the gate was a test of magical ability.") and ~mesbox("As soon as you enter the room ... a large gaping
//     hole ..."): two plain pages, nothing after them (resume and close are equivalent).
//   [oploc1,lg_winchdown_norope] (2934 at (2759,9329), 4x5): tied bit (legends_tied_rope_winch) set -> "You search the wooden
//     beams and find the rope you attached." + loc_change(2935, 30); unset -> "You see nothing special ..." / "Perhaps with a
//     rope, it might be a bit more functional."
//   [oplocu,lg_winchdown_norope] rope: "You throw a rope around the winch." (rope used, bit set) or "You have already thrown a
//     rope ..." (rope kept); both loc_change(2935, 30) -> it REVERTS to 2934 after 30 t, and the change is world-visible.
//   [oploc1,lg_winchdown_rope] (2935): bit unset (another player's rope) -> "The rope snaps ..." -> 2934; else the mesbox
//     "The climb down looks pretty dangerous ..." + p_choice2_header("Yes, I'll shimmy down ...") -> bravery bit set:
//     p_teleport(0_37_73_9_40) = (2377,4712) level 0; unset -> "But a terrible fear grips you ... you can go no further."
//   Seen: 'segC climb down: not done after 41 t at {2761,9328} modal="...test of magical ability
// ... large gaping hole..."': the gate pages arrived inside the climb-down step (so 'rope on winch' had returned during the
// exactmove) and the winch's own dialog never came: the op on id 2935 hit a 2934 and was dropped (World.getLoc null).
// Pure: winch.test.ts drives the decision.
export type T = { x: number; z: number };
export const WINCH = { x: 2759, z: 9329, norope: 2934, rope: 2935 } as const;
export const VIYELDI_LANDING: T = { x: 2377, z: 4712 };

/** done: on level 0 in the Viyeldi caves (the p_teleport landing, generous box; the winch room is ~400 tiles east) */
export function climbedDown(t: T, level: number): boolean {
    return level === 0 && Math.abs(t.x - VIYELDI_LANDING.x) <= 40 && Math.abs(t.z - VIYELDI_LANDING.z) <= 40;
}

export type WinchAct = { kind: 'useRope' | 'search' | 'climb'; id: number };
/** One attempt: the loc id live at the winch (undefined = static 2934), rope in the pack, and `flip` = the previous attempt
 *  got no answer at all (no modal, no message: the op's id did not exist there) -> try the other id. */
export function winchAction(s: { liveId?: number; hasRope: boolean; flip?: boolean }): WinchAct {
    let up = s.liveId === WINCH.rope;
    if (s.flip) up = !up;
    if (up) return { kind: 'climb', id: WINCH.rope };
    return s.hasRope ? { kind: 'useRope', id: WINCH.norope } : { kind: 'search', id: WINCH.norope };
}

/** messages that end the step at once (no retry can help): returns the reason, or null */
export function winchFail(msgs: string[]): string | null {
    if (msgs.some(m => /Perhaps with a rope/i.test(m))) return 'no rope in the pack and none tied on the winch (supply gap: rope)';
    if (msgs.some(m => /terrible fear grips you|can go no further/i.test(m))) return 'no bravery potion drunk (too scary to climb down)';
    return null;
}

/** Plain-page drain: what to do this tick with the chat modal. `pageAge` = ticks the same page has stayed without a new
 *  modal packet (stale resume buttons -> close, as segC's step does at 5 t). */
export function pageAction(s: { modalOpen: boolean; hasOptions: boolean; pageAge: number }): 'none' | 'resume' | 'close' {
    if (!s.modalOpen) return 'none';
    if (s.hasOptions || s.pageAge >= 5) return 'close';
    return 'resume';
}

/** id flip for the next attempt: the last op was sent AT the winch (no walk) and nothing answered (no modal, no message) ->
 *  its id was not there; any answer -> trust the live loc again */
export function nextFlip(s: { near: boolean; answered: boolean; flip: boolean }): boolean {
    return s.near && !s.answered ? !s.flip : false;
}
