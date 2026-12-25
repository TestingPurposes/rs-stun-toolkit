// legends/a-guard.ts — segment A1 (the Legends' Guild guard) read from what the server actually said. Pure (unit-tested in
// a-guard.test.ts). Seen: 'guard: not let in at {2725,3347,0}' after 123 t with
// `msgs: []`, nothing else to go on: A1 re-opped the guard for 120 t without ever reading his answer.
//
// rev-289 content (<rs-sdk checkout>/server/content/scripts/quests/quest_legends/scripts):
//   legends_guard.rs2:11-15   opnpc1 -> mes "You approach a nearby guard..." (proof the op landed), then:
//   legends_guard.rs2:28-34   %legendsquest = 0: chatnpc + multi4; "What is this place?" > "Can I go on the quest?"
//   legends_guard.rs2:50-53   eligible = %crestquest >= 11 & %heroquest >= 15 & %zombiequeen >= 15 & %upass >= 10 &
//                             %waterfall_quest >= 10 (quest.constant) AND %qp >= ^legends_required_questpoints (107,
//                             quest_legends.constant:76; %qp = the server's recount of COMPLETED quests at login,
//                             general/scripts/quests.rs2:88-93). No skill, item or other check at the guard.
//   legends_guard.rs2:60      quests done, qp short: "...you also need to have 107 Quest points ... you need N more quest points"
//                             (dialog ENDS, no choice)
//   legends_guard.rs2:65/68   a quest missing: "...you need to complete more quests..." + multi2 "Which quests do I need to
//                             complete?" / "Ok thanks." -> :125-170 names them ("Just one: X." / "...the following quests: X and Y.")
//   legends_guard.rs2:35-38   %legendsquest 1..74 (quest STARTED): NO dialog: mes "A guard nods at you as you walk past." +
//                             npc_say; the guard never opens the gate then: op the gate (legends_gate.rs2:40-45 walks you in).
//   legends_guard.rs2:112-118 "Yes, I'd like to talk to Grand Vizier Erkle." -> the guard opens the gate, p_teleport inside.

/** the answers A1 gives (in order of preference on one page); "Which quests..." makes the guard NAME the missing quests */
export const GUARD_ANSWERS: RegExp[] = [
    /^What is this place\?$/, /^Can I go on the quest\?$/, /^Yes, I'd like to talk to Grand Vizier Erkle\.$/,
    /^Which quests do I need to complete\?$/,
];

export type GuardKind = 'nod' | 'refused-quests' | 'refused-qp' | 'talked' | 'none';
export interface GuardVerdict { kind: GuardKind; why: string }

/** Classify A1 from the game messages (MESSAGE_GAME since the first op) and the dialog pages read (IF_SETTEXT changes while
 *  the guard's chat was open). nod = quest already started (op the gate); refused-* = the guard's own words; talked = the op
 *  landed but no verdict yet; none = the op never landed (no "You approach a nearby guard..."). */
export function guardVerdict(msgs: string[], pages: string[]): GuardVerdict {
    const said = pages.join(' ').replace(/\s+/g, ' ');
    if (msgs.some(m => /A guard nods at you/i.test(m)) || /I hope the quest is going well/i.test(said))
        return { kind: 'nod', why: 'the guard nods: Legends is already STARTED (stage 1..74), he does not open the gate' };
    if (/need to complete more quests/i.test(said)) {
        const list = /Just one: ([^.]+)\./i.exec(said)?.[1] ?? /complete the following quests: ([^.]+)\./i.exec(said)?.[1];
        const qp = /need to gain (one more quest point|\d+ more quest points)/i.exec(said)?.[1] ?? (/You also need a total of 107 quest points/i.test(said) ? 'qp < 107' : '');
        return { kind: 'refused-quests', why: `the guard says quests are missing: ${list ?? '(list not read)'}${qp ? `; also ${qp}` : ''}` };
    }
    if (/also need to have 107 Quest points/i.test(said)) {
        const n = /you need (one more quest point|\d+ more quest points)/i.exec(said)?.[1];
        return { kind: 'refused-qp', why: `the guard says the quests are done but qp < 107${n ? ` (${n})` : ''}` };
    }
    // the GATE op (legends_gate.rs2: a guard within 14, quest not started) says 'A nearby guard approaches you...' instead
    if (msgs.some(m => /You approach a nearby guard|A nearby guard approaches you/i.test(m)) || said) return { kind: 'talked', why: 'talked to the guard, no verdict read' };
    return { kind: 'none', why: 'no "You approach a nearby guard..." message: the guard op never landed' };
}

/** a final verdict: stop talking (nod -> op the gate; refused-* -> fail with the guard's words) */
export const guardFinal = (v: GuardVerdict) => v.kind === 'nod' || v.kind === 'refused-quests' || v.kind === 'refused-qp';

/** Tracks IF_SETTEXT changes (the bot's ifText map is never cleared, so only components that CHANGED since the snapshot count):
 *  each poll returns the texts changed since the last poll, joined in component order (a chatnpc line is split across up to 4
 *  components, chat.rs2 split_init). */
export function ifTextWatcher(ifText: Map<number, string>): () => string {
    const seen = new Map(ifText);
    return () => {
        const fresh: Array<[number, string]> = [];
        for (const [k, v] of ifText) if (seen.get(k) !== v) { seen.set(k, v); if (v) fresh.push([k, v]); }
        return fresh.sort((a, b) => a[0] - b[0]).map(f => f[1]).join(' ');
    };
}
