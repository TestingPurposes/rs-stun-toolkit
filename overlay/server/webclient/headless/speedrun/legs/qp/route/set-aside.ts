/// <reference types="bun" />
// route/set-aside.ts: what a quest that stands still left in the bank. A bank visit for ANOTHER quest banks its materials (they used to stay in the
// pack: Haunted Mine began with 17 slots of Mort'ton's bricks and ONE shark) and writes them down here; the quest's own next prep takes exactly them out
// again, in the same process or after a restart (the list is a file). KEEP_IN_BANK=0 = off. No route imports: route-lib.ts and existing.ts both use it.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
export interface Need { name: string; n: number }
export const asideOn = (env: Record<string, string | undefined> = process.env): boolean => env.KEEP_IN_BANK !== '0';
/** per bot: item name -> the quest in progress it belongs to, never the current one (Runner.refreshProtect sets it, also for exact-pack quests) */
export const ROUTE_ASIDE = new WeakMap<object, Map<string, string>>();
let DIR = new URL('./progress/', import.meta.url);
export const setAsideDir = (d: URL): void => { DIR = d; };   // tests
const file = (user: string): URL => new URL(`${user.toLowerCase()}-set-aside.json`, DIR);
type Book = Record<string, Record<string, number>>;
const read = (user: string): Book => { try { return JSON.parse(readFileSync(file(user), 'utf8')); } catch { return {}; } };
function write(user: string, b: Book): void {
    const f = file(user);
    try { if (!Object.keys(b).length) { if (existsSync(f)) rmSync(f); return; } mkdirSync(DIR, { recursive: true }); const t = new URL(f.href + '.tmp'); writeFileSync(t, JSON.stringify(b)); renameSync(t, f); } catch (e) { console.log(`[set-aside] ${user}: list not written: ${(e as Error).message.slice(0, 120)}`); }
}
export const asideOf = (user: string, quest: string): Need[] => asideOn() ? Object.entries(read(user)[quest] ?? {}).map(([name, n]) => ({ name, n })) : [];
export function addAside(user: string, quest: string, items: Need[]): void {
    const b = read(user), q = b[quest] ??= {}; for (const i of items) if (i.n > 0) q[i.name] = (q[i.name] ?? 0) + i.n;
    write(user, b);
}
/** strike out what the quest has again (or what no bank holds any more) */
export function clearAside(user: string, quest: string, names: string[]): void {
    const b = read(user), q = b[quest]; if (!q) return; for (const n of names) delete q[n];
    if (!Object.keys(q).length) delete b[quest]; write(user, b);
}
// never banked by this rule: the King's summons (given once by a messenger)
const NEVER = /^regicide_quest_kings_summons$/;
/** which held names this visit banks: another quest's, not in this visit's need, nor what the running module or the current quest keeps */
export function asidePick(held: string[], owner: Map<string, string> | undefined, need: Set<string>, stay: Set<string>): string[] {
    return owner ? [...new Set(held)].filter(n => owner.has(n) && !need.has(n) && !stay.has(n) && !NEVER.test(n)) : [];
}
export const FOOD = /^(shark|lobster|swordfish|tuna|bass|monkfish)$/;
/** The food floor. kit = food the kit asks; held = food held; own = slots the pack needs for this quest's other things. Kits under 5 food have no real fight.
 *  A kit that is bigger than the pack by itself is not a fault: then the floor is what fits. 0 = fine, else how much is missing. */
export function foodMissing(kit: number, held: number, own: number, slots = 28): number {
    if (kit < 5) return 0;
    const margin = Math.max(2, Math.ceil(kit * 0.15)), room = Math.max(0, Math.min(kit, slots - own));
    return held >= room - margin || held >= kit - margin ? 0 : room - held;
}
