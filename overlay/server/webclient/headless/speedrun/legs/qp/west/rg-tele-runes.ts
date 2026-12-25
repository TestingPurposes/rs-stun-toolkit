// rg-tele-runes.ts — Regicide TELEPORT RUNE PLAN (pure, no engine). Seen:
// 'isaf2 done in 1190 t' at Iorwerth (2205,3251) with the message (=13), then '[fb] OUT OF WATER RUNES — the cast was REFUSED'
// and 'regicide FAILED: ... Ardougne teleport at (2205,3251) hp 53', retried at once with the same error. The pack held no
// water runes (bank: water 347, law 153). The kit carried law 5 / water 5 = exactly Falador (1 law 1 water 3 air) + Ardougne x2
// (2 law 2 water each, magic_spells.dbrow): no slack, and a resume that skipped the prep (or re-entered by teleport) ran dry.
// Now (1) the prep bank visit withdraws the runes for every teleport the REMAINING segments cast + one spare cast (rgRuneFloor,
// route-legs regicide runeFloor), (2) segOutside tops them up at the Falador bank (the last bank before Tirannwn) when short,
// (3) a refused cast inside Tirannwn walks out (q-regicide rgTele: the Arandar pass) instead of failing at once.
// RG_TELE_RUNES=0 reverts (1)+(2) + the route-keep protection; RG_TELE_WALKOUT=0 reverts (3).
declare const process: { env: Record<string, string | undefined> };
type Env = Record<string, string | undefined>;
export type Item = { name: string; n: number };

/** rune cost per cast (<rs-sdk checkout> content scripts/skill_magic/configs/magic_spells.dbrow: magic_spell_teleport_falador / _ardougne) */
export const TELE_COST: Record<string, Record<string, number>> = {
    falador_teleport: { waterrune: 1, airrune: 3, lawrune: 1 },
    ardougne_teleport: { waterrune: 2, lawrune: 2 },
};
export const TELE_RUNE_NAMES = ['lawrune', 'waterrune', 'airrune'] as const;
export const teleRunesOn = (env: Env = process.env): boolean => env.RG_TELE_RUNES !== '0';
/** q-regicide SEGMENTS order */
export const RG_SEGS = ['msg', 'lathas', 'pass1', 'isafdar', 'isaf1', 'outside', 'isaf2', 'finish'] as const;

/** the teleports the Regicide plan still casts, given the finished segments (progress/<acct>-regicide.json), + the spare.
 *  isaf1 on a resume (isafdar done, so the prep stands at a bank outside): the re-entry Ardougne teleport (segIsaf1 RG_REENTER);
 *  398b (RG_GUARD_HEAL=1, opt-in) adds Falador + Ardougne before the old-camp guard;
 *  outside: Falador out of Isafdar (only when isaf1 still runs first, i.e. the bot will stand in Isafdar);
 *  isaf2: Ardougne towards the pass; finish: Ardougne from Iorwerth to the castle bridge (Arianwyn).
 *  spare: one more Ardougne (the dearest cast in law + water). */
export function rgTeleCasts(segDone: string[], env: Env = process.env): string[] {
    const left = (s: string) => !segDone.includes(s);
    const out: string[] = [];
    if (left('isaf1')) {
        if (segDone.includes('isafdar') && env.RG_REENTER !== '0') out.push('ardougne_teleport');
        if (env.RG_GUARD_HEAL === '1') out.push('falador_teleport', 'ardougne_teleport');
        if (left('outside')) out.push('falador_teleport');
    }
    if (left('isaf2')) out.push('ardougne_teleport');
    if (left('finish')) out.push('ardougne_teleport');
    if (out.length || left('finish')) out.push('ardougne_teleport');   // the spare cast
    return out;
}
/** total runes for a list of casts */
export function runesFor(casts: string[]): Record<string, number> {
    const r: Record<string, number> = {};
    for (const c of casts) for (const [k, v] of Object.entries(TELE_COST[c] ?? {})) r[k] = (r[k] ?? 0) + v;
    return r;
}
/** fire wave x30 (5 air each, blood 30 caps the casts): the spell's own air, never counted for the teleports */
export const SPELL_AIR = 150;
/** the prep's rune FLOOR (min counts the prep withdraws to; Runner.need merges it as a max into need + min). Air is the combat
 *  spell's air (SPELL_AIR: fire wave eats 5 per cast and can use all of it) PLUS the teleports' air. [] = off. */
export function rgRuneFloor(supply: Item[], segDone: string[], env: Env = process.env): Item[] {
    if (!teleRunesOn(env)) return [];
    const need = runesFor(rgTeleCasts(segDone, env));
    const sup = (n: string) => supply.find(i => i.name === n)?.n ?? 0;
    const out: Item[] = [];
    for (const n of TELE_RUNE_NAMES) {
        const t = need[n] ?? 0; if (!t) continue;
        out.push({ name: n, n: n === 'airrune' ? Math.max(sup(n), SPELL_AIR + t) : Math.max(sup(n), t) });
    }
    return out;
}
/** runes short for `casts` given what is held (name -> count); airReserve = air the combat spell may still use */
export function teleShort(casts: string[], held: (n: string) => number, airReserve = 0): Item[] {
    const need = runesFor(casts);
    const out: Item[] = [];
    for (const [n, c] of Object.entries(need)) { const want = c + (n === 'airrune' ? airReserve : 0); const h = held(n); if (h < want) out.push({ name: n, n: want - h }); }
    return out;
}
/** the casts left from inside the module at segment `seg` (in-run top-up at the Falador bank, segOutside: isaf2 + finish + spare) */
export function castsFrom(seg: (typeof RG_SEGS)[number], env: Env = process.env): string[] {
    const i = RG_SEGS.indexOf(seg);
    return rgTeleCasts(RG_SEGS.slice(0, Math.max(0, i)) as unknown as string[], env);
}
export function teleWaitMsg(spell: string, short: Item[], where: string): string {
    const runes = short.map(s => s.name.replace(/rune$/, '')).join('/') || 'law/water';
    return `teleport runes short: ${runes} (${spell} refused at ${where}): bank prep lacks ${short.map(s => `${s.name} x${s.n}`).join(', ') || 'lawrune x2, waterrune x2'}`;
}
