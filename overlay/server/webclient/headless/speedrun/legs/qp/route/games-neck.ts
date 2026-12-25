// route/games-neck.ts — a partly used games necklace counts as the route's necklace_of_minigames_8.
// Seen: 'SHORT necklace_of_minigames_8 3; not coverable': the route rubbed
// one of the 2 staged necklaces (the pack then held necklace_of_minigames_7), and every demand site named the FULL necklace
// (route prep bankVisit, supply-in), so each rub asked for a new one.
// Every rub consumer already takes any charge (route-lib games-burthorpe /^necklace_of_minigames_[1-8]$/, troll-area,
// dp-rb / q-death-plateau rubTele /^necklace_of_minigames_\d$/).
// Range _8.._2: one counted unit always gives >= 2 rubs. _1 is excluded: Death Plateau (dp-rb / cp-death) rubs TWICE per
// is full necklaces), then the partials, most charges first.
// Pure (no imports): route-lib bankVisit, existing.ts supply-in/source, cp-death's bank stop and games-neck.test.ts use it.
// SR_GAMES_NECK_ANY=0 reverts to the exact full necklace everywhere.
type Env = Record<string, string | undefined>;
export const GAMES_NECK = 'necklace_of_minigames_8';
export const GAMES_NECK_ANY: readonly string[] = [8, 7, 6, 5, 4, 3, 2].map(k => `necklace_of_minigames_${k}`);
export const gamesNeckAnyOn = (env: Env = process.env): boolean => env.SR_GAMES_NECK_ANY !== '0';
export const anyOfGamesNeck = (name: string, env: Env = process.env): string[] | undefined =>
    name === GAMES_NECK && gamesNeckAnyOn(env) ? [...GAMES_NECK_ANY] : undefined;
/** how many counted units of the family `count` holds (pack, bank, or both) */
export const gamesNeckHeld = (count: (name: string) => number): number => GAMES_NECK_ANY.reduce((a, nm) => a + Math.max(0, count(nm)), 0);

/** route-lib bankVisit: split every necklace_of_minigames_8 need over (1) the necklaces the pack already holds (any counted
 *  charge: a held _7 is kept, not banked for a fresh _8), (2) the bank's full ones, (3) the bank's partials (7 -> 2). Units
  */
export function gamesNeckSplit<T extends { name: string; n: number }>(need: T[], held: (name: string) => number, bank: (name: string) => number): T[] {
    const usedH = new Map<string, number>(), usedB = new Map<string, number>();
    const take = (src: (n: string) => number, used: Map<string, number>, want: number, out: T[], it: T): number => {
        for (const nm of GAMES_NECK_ANY) {
            if (want <= 0) break;
            const k = Math.min(want, Math.max(0, src(nm)) - (used.get(nm) ?? 0));
            if (k <= 0) continue;
            used.set(nm, (used.get(nm) ?? 0) + k);
            const prev = out.find(o => o.name === nm);
            if (prev) prev.n += k; else out.push({ ...it, name: nm, n: k });
            want -= k;
        }
        return want;
    };
    return need.flatMap(it => {
        if (it.name !== GAMES_NECK || it.n <= 0) return [it];
        const out: T[] = [];
        let left = take(held, usedH, it.n, out, it);
        left = take(bank, usedB, left, out, it);
        if (left > 0) { const prev = out.find(o => o.name === GAMES_NECK); if (prev) prev.n += left; else out.push({ ...it, n: left }); }
        return out;
    });
}
