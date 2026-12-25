// legends/rune-door.ts — Legends' Quest C: which side of the marked wall (lgancientwalldoor 2927) the bot is on.
// Content: quest_legends.rs2 [label,enter_marked_wall]: the wall at 0_43_145_24_23 (2776,9303) teleports to 2780,9306 (the small
// cavern), any other one (the cavern-side wall at 2779,9305, the one segC ops) to 0_43_145_22_21 = (2774,9301), the pool room
// ("a large cavern like room filled with pools of water": the gem room with the magic-trial gate). A diagonal rock band
// (m43_145 cave walls 1417/1434) cuts the two apart. The pool room is big (nav flood 618 tiles, x 2754-2785,
// z 9282-9313), so "past the door" = nav-connected to the landing, never "within 1 of the landing".
//   'segC rune door: not done after 131 t at {2777,9302,0} msgs=["I can't reach that!" x3]'.
// Pure (nav passed in): rune-door.test.ts runs it on the real collision map.
export type T = { x: number; z: number };
export type LongPathNav = { findLongPath(level: number, sx: number, sz: number, dx: number, dz: number, max: number): T[] };
export const POOL_LANDING: T = { x: 2774, z: 9301 };
/** the pool room's box (flood bounds + 1); outside it never counts, so the A* stays local */
export const POOL_BOX = { x0: 2752, x1: 2787, z0: 9280, z1: 9314 } as const;
export function pastRuneDoor(n: LongPathNav, me: T, level = 0): boolean {
    if (level !== 0 || me.x < POOL_BOX.x0 || me.x > POOL_BOX.x1 || me.z < POOL_BOX.z0 || me.z > POOL_BOX.z1) return false;
    if (me.x === POOL_LANDING.x && me.z === POOL_LANDING.z) return true;
    let p: T[] = [];
    try { p = n.findLongPath(0, me.x, me.z, POOL_LANDING.x, POOL_LANDING.z, 500); } catch { p = []; }
    const e = p[p.length - 1];
    return !!e && e.x === POOL_LANDING.x && e.z === POOL_LANDING.z;
}
