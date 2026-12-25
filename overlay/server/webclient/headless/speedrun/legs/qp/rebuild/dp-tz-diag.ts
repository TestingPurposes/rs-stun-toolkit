// dp-tz-diag.ts - pure parts of the Death Plateau lost-boots Tenzing talk diagnostics + recovery ladder
// Talk ops to Tenzing (1071) inside his 1-wide hut sometimes open no
// dialog; the sim opens it every time except from OUTSIDE the closed hut door (2823,3555). So
// every silent op logs one compact line, and the leg climbs a bounded ladder before it fails.
// Kept apart so the unit test does not import the engine-bound module. Pure.
export type Tile = { x: number; z: number };

/** Tenzing's hut interior as q-death-plateau inHut reads it (x 2819-2822, z 3554-3557, level 0); (2822,3555) = the door's landing */
export function hutSide(t: Tile | null, level = 0): 'hut' | 'yard' | 'off' {
    if (!t || level !== 0) return 'off';
    if (t.x >= 2819 && t.x <= 2822 && t.z >= 3554 && t.z <= 3557) return 'hut';
    return Math.max(Math.abs(t.x - 2823), Math.abs(t.z - 3555)) <= 8 ? 'yard' : 'off';
}

/** other players within r tiles (chebyshev) of me: a COUNT only, never names */
export function playersNear(me: Tile, others: Tile[], r = 3): number {
    let n = 0;
    for (const o of others) if (Math.max(Math.abs(o.x - me.x), Math.abs(o.z - me.z)) <= r) n++;
    return n;
}

/** one silent op's state (built by q-death-plateau from the live client) */
export interface TzSnap {
    /** bot tile per routeX[0] (the stale-tile rule) and the tile the server last moved us to + ticks since */
    me: Tile; srvAge: number;
    /** rendered tile (x>>7): diagnostics only, never used for a decision */
    rend: Tile | null;
    /** the last 1-tile route we sent and whether the server echoed it ('-' = none sent) */
    ack: 'y' | 'n' | '-';
    /** the Tenzing ref we opped: idx, tile, ticks since his npc entry updated (upd) and since his tile changed (mv); refs = how many Tenzing refs */
    tz: { idx: number; x: number; z: number; upd: number; mv: number } | null; refs: number;
    /** hut door: door tracker belief (open/closed/? = not tracked) + the live loc on its tile ('map' = none) */
    door: 'open' | 'closed' | '?'; doorLoc: string;
    /** client modals: chat / main id, a blocking page, the holdDialogs flag */
    chat: number; main: number; page: boolean; held: boolean;
    /** other players within 3 tiles (count) */
    players: number;
    /** game messages since the op (last 2) */
    msgs: string[];
}
export function diagLine(miss: number, ops: number, s: TzSnap): string {
    const side = (t: Tile | null) => hutSide(t)[0];
    const tz = s.tz ? `${s.tz.idx}@${s.tz.x},${s.tz.z} upd ${s.tz.upd} mv ${s.tz.mv}` : 'none';
    // the lean client never interpolates its own x/z (sim: rend stayed at the last teleport): show it only when it is near and differs
    const rd = s.rend ? Math.max(Math.abs(s.rend.x - s.me.x), Math.abs(s.rend.z - s.me.z)) : 0;
    const rend = s.rend && rd > 0 && rd <= 8 ? ` rend ${s.rend.x},${s.rend.z}` : '';
    return `tz-diag miss ${miss}/${ops}: me ${s.me.x},${s.me.z} srv-age ${s.srvAge}${rend} ack ${s.ack} | tz ${tz} refs ${s.refs}`
        + ` | door ${s.door}/${s.doorLoc} side ${side(s.me)}${s.tz ? side(s.tz) : '-'}${s.tz && hutSide(s.me) !== hutSide(s.tz) ? ' SPLIT' : ''}`
        + ` | modal ${s.chat}/${s.main}${s.page ? ' page' : ''}${s.held ? ' held' : ''} | players ${s.players}`
        + (s.msgs.length ? ` | msgs ${JSON.stringify(s.msgs.slice(-2))}` : '');
}

export type TzStep = 'reop' | 'modal' | 'reenter' | 'reconnect' | 'fail';
/** What to do after the miss-th silent op. Ladder: 2 = close modals + re-read the npc, 4 = out to the yard and in through the door,
 *  6 = reconnect when safe in place and the leg framework can (it cannot today: reconnectAvail false -> fail). recover false
 *  (DP_TZ_RECOVER=0) = plain re-ops, fail at 6. */
export function tzRecoverStep(miss: number, o: { recover: boolean; safe: boolean; reconnectAvail: boolean; reconnected?: boolean }): TzStep {
    if (miss >= 8) return 'fail';
    if (!o.recover) return miss >= 6 ? 'fail' : 'reop';
    if (miss === 2) return 'modal';
    if (miss === 4) return 'reenter';
    if (miss === 6) return o.safe && o.reconnectAvail && !o.reconnected ? 'reconnect' : 'fail';
    return 'reop';
}

/** compact fail summary: the distinct diag facts over all misses */
export function tzSummary(snaps: TzSnap[]): string {
    if (!snaps.length) return 'no misses logged';
    const uniq = <T>(a: T[]) => [...new Set(a)];
    const tzs = uniq(snaps.map(s => s.tz ? `${s.tz.idx}@${s.tz.x},${s.tz.z}` : 'none'));
    const mes = uniq(snaps.map(s => `${s.me.x},${s.me.z}`));
    const split = snaps.filter(s => s.tz && hutSide(s.me) !== hutSide(s.tz)).length;
    const maxUpd = Math.max(0, ...snaps.map(s => s.tz?.upd ?? 0));
    const modal = snaps.filter(s => s.chat !== -1 || s.main !== -1 || s.page).length;
    const msgs = uniq(snaps.flatMap(s => s.msgs)).slice(-3);
    return `${snaps.length} misses; me ${mes.join(' ')}; tz ${tzs.join(' ')} (max upd ${maxUpd}); split ${split}; modal ${modal};`
        + ` players max ${Math.max(...snaps.map(s => s.players))}; door ${uniq(snaps.map(s => `${s.door}/${s.doorLoc}`)).join(' ')};`
        + ` ack ${uniq(snaps.map(s => s.ack)).join('')}${msgs.length ? `; msgs ${JSON.stringify(msgs)}` : ''}`;
}
