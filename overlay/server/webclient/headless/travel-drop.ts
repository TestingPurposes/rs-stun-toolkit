// TRAVEL DROP REACHED. LeanBot.mlTravelFailCheck drops the travel rows (gliders, spirit trees, carts) of a trip
// that restarted without arriving. Old rule: every row the trip had not TAKEN. Live several bots (a goal,
// Mort Myre -> Ardougne bank): the trip wedged on leg 0 at the Mort Myre gate, and the gliders on legs 4-5, which it never got
// near, were dropped for 30 min. New rule: drop only rows whose approach leg the trip actually reached (leg index <= the
// furthest leg it started). control.json {"all": {"travelDropReached": false}} (or per account) = the old rule, read live.

/** Pure: the travel row ids to drop. legOf = row id -> index of the leg that ends at that row's portal; maxLeg = furthest leg
 *  index the trip started (-1 = none). on=false (or a row with no leg index) = the old rule: every row not taken. */
export function travelDropIds(ids: string[], taken: Set<string>, legOf: Map<string, number>, maxLeg: number, on: boolean): string[] {
    return ids.filter(id => !taken.has(id) && (!on || !legOf.has(id) || legOf.get(id)! <= maxLeg));
}

/** Pure: the effective toggle for one account: the account's own travelDropReached over all's; not a boolean = def. */
export function travelDropReachedCfg(control: Record<string, any> | null | undefined, user: string, def: boolean): boolean {
    const a = user.toLowerCase();
    const per = Object.entries(control ?? {}).find(([k]) => k.toLowerCase() === a)?.[1]?.travelDropReached;
    if (typeof per === 'boolean') return per;
    const all = control?.['all']?.travelDropReached;
    return typeof all === 'boolean' ? all : def;
}

// DIALOG TELE SETTLE. The bot answered "Yes please.", the bark
// page (359) did not advance, 5 re-drives + DIALOG-STUCK force-close took ~60 t, and on the FIRST tick after the close the
// travel hook never ran and the clock's twSince stayed at the arrival tick. The wedge set arrived=true, the replan dropped the
// spirit-tree edge, and the server's teleport to (2542,3169) landed a tick later. Two rules, one toggle:
//   (1) a tick with a chat page open (or the force-close tick) is not a tick "stuck on this tile": the wedge clock restarts;
//   (2) a teleport (tile jump > DIALOG_TELE_JUMP or a plane change) while a page is held = the server moved past the page:
//       drop our view of it instead of re-driving / DIALOG-STUCK.
// control.json {"all": {"dialogTeleSettle": false}} (or per account) = the old behaviour, read live. Base LeanBot: env
// FB_DIALOG_TELE_SETTLE=0 = off.

/** tiles: a jump bigger than this while a page is held is a teleport, not a walk step (a walk tick moves <= 2) */
export const DIALOG_TELE_JUMP = 16;
/** ticks after the last dialog tick that still restart the wedge clock (the server's answer to the close lands 1-2 t later) */
export const DIALOG_WEDGE_GRACE_T = 2;

/** Pure: does this travel tick restart the wedge clock because a chat page was open on (or just before) it? */
export function dialogHoldsWedgeClock(tick: number, lastDialogTick: number, on: boolean): boolean {
    return on && tick - lastDialogTick <= DIALOG_WEDGE_GRACE_T;
}

/** Pure: did we teleport since the page opened at `at`? (null = no page tile recorded) */
export function teleSincePage(at: { x: number; z: number; level: number } | null, now: { x: number; z: number; level: number }): boolean {
    if (!at) return false;
    return at.level !== now.level || Math.max(Math.abs(now.x - at.x), Math.abs(now.z - at.z)) > DIALOG_TELE_JUMP;
}

/** Pure: one boolean control key for one account: the account's own over all's; not a boolean = def. */
export function controlBoolCfg(control: Record<string, any> | null | undefined, user: string, key: string, def: boolean): boolean {
    const a = user.toLowerCase();
    const per = Object.entries(control ?? {}).find(([k]) => k.toLowerCase() === a)?.[1]?.[key];
    if (typeof per === 'boolean') return per;
    const all = control?.['all']?.[key];
    return typeof all === 'boolean' ? all : def;
}

/** Pure: the effective dialogTeleSettle toggle for one account (default ON). */
export function dialogTeleSettleCfg(control: Record<string, any> | null | undefined, user: string, def = true): boolean {
    return controlBoolCfg(control, user, 'dialogTeleSettle', def);
}
