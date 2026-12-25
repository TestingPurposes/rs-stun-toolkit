// TROLL STRONGHOLD DRIVER — "Death Plateau complete" -> "law talisman in the pack", and afterwards the
// Dunstan re-issue ("Can I have another law talisman?") that makes the quest a durable LAW TALISMAN SOURCE for
// the law-rune crafters. Modelled on rm-driver.ts (an async orchestration over a LeanBot-derived bot, many
// accounts per process, one shared pathfinder) — but the step list is NOT quest-runner: most of this quest
// is scripted locs (agility rocks, a teleporting cave, a stronghold door, stairs, a key-gated prison door) and two
// fights, which quest-runner cannot express. Instead every decision is a PURE function of OBSERVABLE state
// (position/plane, pack, journal colour) plus what the bot has LEARNED this run from dialog/game text — so a
// restarted bot resumes from wherever it stands (decideTroll()).
//
// ⛔ OFFLINE-DERIVED, NOT LIVE-PROVEN. Every id/tile below is cited to the content and every walking leg was
// routed offline with rsmod (findLongPath / findPathToLoc / reachedLoc incl. forceapproach) — see
// sim/quest-troll-geo.test.ts. The fights, the rock-climb failure loop and the dialog texts need a live smoke.
//
// CONTENT (server/content/scripts/quests/quest_troll/scripts/*.rs2 unless noted):
//   start   Denulth (npc 1060 death_ig_commander) @ (2896,3528) [m45_55 "0 16 8"] — death_ig_commander.rs2:52-55
//           multi3 "How goes your fight with the trolls?" -> denulth_troll (:79-100) p_choice2 "Is there anything I
//           can do to help?" -> p_choice2 "I'll get Godric back!" -> %troll_quest = ^troll_started (10).
//           Once started, opnpc1 short-circuits into denulth_trollquest (:2-4, :28-48) whose FIRST LINE NAMES THE
//           STAGE — the driver's quest-state oracle (the varp is not transmitted, quest-state.ts:632).
//   boots   death_climbingboots (obj 3105) WORN. Spiked boots (3107) do NOT count and cannot be worn
//           (quest_death.rs2:127-128). After Death Plateau the climbing boots are GONE (Dunstan swapped them for the
//           spiked boots, which Tenzing kept: death_smithy.rs2:183-185, death_sherpa.rs2:100-106), so the driver
//           buys a pair from Tenzing (npc 1071 @ (2820,3556) [m44_55 "0 4 36"]) for 12 gp: death_sherpa.rs2:5-27.
//   route   Burthorpe -> death_climbingrocks_bottom 3723 @ (2880,3594) (worn boots, quest_death.rs2:167-174)
//           -> troll_climbingrocks 3748 @ (2856,3612) (rockslide_obstacle; quest started + worn boots when standing
//           at z=3611, quest_troll.rs2:1-15) -> troll_climbingrocks_top 3790 @ (2859,3626) (:17-43) ->
//           troll_climbingrocks_bottom 3791 @ (2878,3622) (:45-72) -> arena entrance 3782 @ (2897,3618) (:74-88).
//   Dad     troll_champion npc 1125 (lvl 101, hp 120, att 60 str 120 def 50, attackbonus 40 strbonus 70, crush,
//           attackrate 8 -> max hit 27; quest_troll.npc [troll_champion]). Beaten at <20 hp (troll_champion.rs2
//           :104-131: "Stop! You win." + p_choice2 "I'll be going now."). Arena exit 3785 @ (2916,3629) opens only
//           at >= ^troll_defeated_dad (quest_troll.rs2:90-106).
//   north   troll_pass_entrance 3757 @ (2903,3644) -> (2907,10019) underground; troll_pass_exit 3758 @ (2906,10036)
//           -> (2908,3654) (quest_troll.rs2:121-127); walk to troll_stronghold_door 3771 @ (2839,3689) -> level 2
//           (2837,10090) (:197-199).
//   key     Troll General (1115/1116/1117, lvl 113, hp 140, max hit 38!) drops troll_key_prison 3135 while
//           troll_quest < entered_prison (drop tables/troll_commander.rs2:1-7).
//   prison  L2 stairstop 3789 @ (2843,10108) -> L1 (2841,10108); prison door 3780 @ (2848,10107) L1 (key consumed
//           once, sets ^troll_entered_prison: quest_troll.rs2:222-233); L1 stairstop 3789 @ (2852,10107) -> L0
//           (2852,10105) (:204-211).
//   Godric  pickpocket Twig (1128, op3, thieving 30; 99 = never fails: troll_stronghold_camp_guard.rs2:41-71) for
//           troll_key_godric 3136 (or kill: mountain_troll.rs2:5-8), op1 cell door 3767 @ (2832,10078)
//           (quest_troll.rs2:241,261-280) -> ^troll_freed_godric.
//   out     troll_stronghold_exit 3761 @ (2823,10048) -> (2827,3646) (:116-119), back over 3748 @ (2834,3628),
//           3748 @ (2856,3612), death_climbingrocks_top 3722 @ (2880,3595) (worn boots).
//   reward  Dunstan (npc 1082 death_smithy) @ (2919,3574) [m45_55 "0 39 54"] at ^troll_freed_godric ->
//           troll_quest_complete: inv_add(law_talisman 1458) (death_smithy.rs2:1-9, quest_troll.rs2:364-369).
//   reissue Dunstan multi5 "Can I have another law talisman?" — only when complete AND ~obj_gettotal(law_talisman)=0
//           (pack + BANK + worn) AND death map >= given_supplies (death_smithy.rs2:70-90).
//
// Coordinates: mX_Z.jm2 "level lx lz: id shape angle" -> (X*64+lx, Z*64+lz); underground = z+6400.
import { LeanBot, levelForDisplayedXp } from './leanbot.js';

const sleepMs = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// ---- ids (server/content/pack/*.pack) -------------------------------------------------------------------------
export const TROLL_IDS = {
    // npc.pack
    DENULTH: 1060, DUNSTAN: 1082, TENZING: 1071, DAD: 1125,
    GENERALS: [1115, 1116, 1117] as readonly number[],
    TWIG_ASLEEP: 1128, TWIG_AWAKE: 1126, BERRY_ASLEEP: 1129, BERRY_AWAKE: 1127, GODRIC: 1114,
    // obj.pack
    LAW_TALISMAN: 1458, CLIMBING_BOOTS: 3105, SPIKED_BOOTS: 3107,
    PRISON_KEY: 3135, CELL_KEY_GODRIC: 3136, CELL_KEY_EADGAR: 3137, SHARK: 385, COINS: 995,
} as const;

/** %troll_quest stages (quest_troll.constant + general/configs/quest.constant:61). */
export const TROLL_STAGE = { NOT_STARTED: 0, STARTED: 10, DEFEATED_DAD: 20, ENTERED_PRISON: 30, FREED_GODRIC: 40, COMPLETE: 50 } as const;

/** NPC anchors: a walkable tile beside each NPC's spawn (offline-routed from Burthorpe). */
export const TROLL_NPC_AT = {
    DENULTH: { x: 2896, z: 3530 }, DUNSTAN: { x: 2919, z: 3576 }, TENZING: { x: 2821, z: 3557 },
    DAD: { x: 2908, z: 3614 },                      // spawn 0_45_56_32_29 (2912,3613) / map (2911,3612), size 3
    GENERAL_HALL: { x: 2826, z: 10086 },            // L2 west hall: generals @ (2831,10086) (2822,10073) (2829,10100)
    TWIG: { x: 2834, z: 10079 },                    // L0, Twig (2832,10079) size 2; cells x<=2831
} as const;

// ---- geometry --------------------------------------------------------------------------------------------------
export type TrollRegion =
    | 'south' | 'plateau' | 'band' | 'xpocket' | 'mid' | 'east' | 'arena' | 'north' | 'pass' | 'troll'
    | 'L2' | 'L1w' | 'L1e' | 'prison' | 'L0east' | 'unknown';

/**
 * The connected component the bot stands in, between the scripted transitions. Pure; rectangles + one diagonal
 * rule, verified tile-for-tile against rsmod connectivity in sim/quest-troll-geo.test.ts.
 *
 * The one ambiguous strip is z 3585-3611 x 2830-2885: the Death Plateau shelf ('south', walkable from Burthorpe)
 * interleaves with the corridor ABOVE the Death Plateau rocks ('plateau', reachable only by climbing 3723). The
 * west diagonal path (z - x >= 761) and the east corridor (x >= 2880 or x + z >= 6478, z >= 3596) belong to
 * 'plateau'; so does everything at z >= 3607.
 */
export function classifyRegion(level: number, x: number, z: number): TrollRegion {
    if (z > 6400) {
        if (level === 0 && x >= 2880 && x <= 2935 && z >= 10000 && z <= 10045) return 'pass';
        if (x >= 2816 && x <= 2879 && z >= 10046 && z <= 10112) {
            if (level === 2) return 'L2';
            if (level === 1) return (x >= 2848 && x <= 2858 && z >= 10100) ? 'L1e' : 'L1w';
            if (level === 0) return (x <= 2843 || z >= 10102) ? 'prison' : 'L0east';
        }
        return 'unknown';
    }
    if (level !== 0) return 'unknown';
    if (x >= 2897 && x <= 2924 && z >= 3598 && z <= 3628) return 'arena';      // troll_champion.rs2:44 inzone
    if (z >= 3648 && z <= 3720 && x >= 2816 && x <= 2940) return 'troll';
    if (z >= 3629 && z <= 3647 && x >= 2880 && x <= 2935) return 'north';
    if (x >= 2880 && x <= 2896 && z >= 3612 && z <= 3628) return 'east';
    if (x >= 2861 && x <= 2877 && z >= 3615 && z <= 3628) return 'mid';
    if (x >= 2821 && x <= 2836 && z >= 3629 && z <= 3647) return 'xpocket';
    if (x >= 2826 && x <= 2858 && z >= 3612 && z <= 3628) return 'band';
    if (x >= 2830 && x <= 2885 && z >= 3585 && z <= 3611) {
        const plateau = z >= 3607 || (z >= 3596 && (x >= 2880 || x + z >= 6478)) || (z - x >= 761);
        return plateau ? 'plateau' : 'south';
    }
    return 'south';
}

/** The lowest %troll_quest stage that standing in `r` proves (you cannot get there otherwise). */
export function regionFloor(r: TrollRegion): number {
    switch (r) {
        case 'band': case 'xpocket': case 'mid': case 'east': case 'arena': return TROLL_STAGE.STARTED;   // 3748 checks started
        case 'north': case 'pass': case 'troll': case 'L2': case 'L1w': case 'L0east': return TROLL_STAGE.DEFEATED_DAD;
        case 'L1e': case 'prison': return TROLL_STAGE.ENTERED_PRISON;
        default: return -1;
    }
}

export interface Pos { level: number; x: number; z: number }
const cheb = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

/** A scripted loc the driver walks up to (EXACT stand tile, rsmod reachedLoc incl. forceapproach) and OPLOCs. */
export interface TrollTransition {
    id: string; level: number;
    stand: { x: number; z: number };
    loc: { id: number; x: number; z: number; op: number };
    landed: (p: Pos) => boolean;
    needsBoots?: boolean;
    /** game/dialog text that means "refused" — the transition stops early and the knowledge is updated */
    refuse?: RegExp;
    cite: string;
}

export const TROLL_T: Record<string, TrollTransition> = {
    DP_UP: { id: 'DP_UP', level: 0, stand: { x: 2880, z: 3593 }, loc: { id: 3723, x: 2880, z: 3594, op: 1 }, needsBoots: true,
        // z >= 3596: the script force-moves to z+2 (3595, still 'south' in classifyRegion) and only then teleports to z+3 — a
        // landing at 3595 re-chose DP_UP, which returned 'ok' at once, a hot loop that froze the process
        landed: p => p.level === 0 && p.z >= 3596 && cheb(p, { x: 2880, z: 3596 }) <= 1, refuse: /need climbing boots/i,
        cite: 'death_climbingrocks_bottom m45_56 "0 0 10: 3723 22"; quest_death.rs2:167-174 force z+2 then +1' },
    DP_DOWN: { id: 'DP_DOWN', level: 0, stand: { x: 2880, z: 3596 }, loc: { id: 3722, x: 2880, z: 3595, op: 1 }, needsBoots: true,
        landed: p => p.level === 0 && cheb(p, { x: 2880, z: 3593 }) <= 1, refuse: /need climbing boots/i,
        cite: 'death_climbingrocks_top m45_56 "0 0 11: 3722 22"; quest_death.rs2:158-165 exactmove z-3' },
    RS_N: { id: 'RS_N', level: 0, stand: { x: 2856, z: 3611 }, loc: { id: 3748, x: 2856, z: 3612, op: 1 }, needsBoots: true,
        landed: p => p.level === 0 && p.z >= 3613 && cheb(p, { x: 2856, z: 3613 }) <= 2, refuse: /need some climbing boots|need a good reason/i,
        cite: 'troll_climbingrocks m44_56 "0 40 28: 3748 10 2"; quest_troll.rs2:1-15 + upass_obstacles.rs2 rockslide_obstacle (agility 160/300, 3 dmg on a slip)' },
    RS_S: { id: 'RS_S', level: 0, stand: { x: 2856, z: 3613 }, loc: { id: 3748, x: 2856, z: 3612, op: 1 },
        landed: p => p.level === 0 && p.z <= 3611 && cheb(p, { x: 2856, z: 3611 }) <= 2,
        cite: 'same rock from the north (no boots check: coordz != 3611)' },
    R2834_S: { id: 'R2834_S', level: 0, stand: { x: 2834, z: 3629 }, loc: { id: 3748, x: 2834, z: 3628, op: 1 },
        landed: p => p.level === 0 && p.z <= 3627 && cheb(p, { x: 2834, z: 3627 }) <= 2, refuse: /need a good reason/i,
        cite: 'troll_climbingrocks m44_56 "0 18 44: 3748 10 2"' },
    CLIMB1_E: { id: 'CLIMB1_E', level: 0, stand: { x: 2858, z: 3626 }, loc: { id: 3790, x: 2859, z: 3626, op: 1 },
        landed: p => p.level === 0 && p.x >= 2861 && p.x <= 2877 && p.z >= 3615 && p.z <= 3628,
        cite: 'troll_climbingrocks_top m44_56 "0 43 42: 3790 22 2"; quest_troll.rs2:17-43 exactmove x+3 (agility 15, 170/253)' },
    CLIMB1_W: { id: 'CLIMB1_W', level: 0, stand: { x: 2861, z: 3626 }, loc: { id: 3791, x: 2860, z: 3626, op: 1 },
        landed: p => p.level === 0 && p.x <= 2858 && p.z >= 3612 && p.z <= 3628,
        cite: 'troll_climbingrocks_bottom m44_56 "0 44 42: 3791 22 2"; quest_troll.rs2:45-72 forcemove x-2 then x-1' },
    CLIMB2_E: { id: 'CLIMB2_E', level: 0, stand: { x: 2877, z: 3622 }, loc: { id: 3791, x: 2878, z: 3622, op: 1 },
        landed: p => p.level === 0 && p.x >= 2880 && p.x <= 2896 && p.z >= 3612 && p.z <= 3628,
        cite: 'troll_climbingrocks_bottom m44_56 "0 62 38: 3791 22 3"; quest_troll.rs2:45-72 forcemove x+2 then x+1' },
    CLIMB2_W: { id: 'CLIMB2_W', level: 0, stand: { x: 2880, z: 3622 }, loc: { id: 3790, x: 2879, z: 3622, op: 1 },
        landed: p => p.level === 0 && p.x <= 2877 && p.x >= 2861 && p.z >= 3615 && p.z <= 3628,
        cite: 'troll_climbingrocks_top m44_56 "0 63 38: 3790 22 1"; exactmove x-3' },
    ARENA_IN: { id: 'ARENA_IN', level: 0, stand: { x: 2896, z: 3618 }, loc: { id: 3782, x: 2897, z: 3618, op: 1 },
        landed: p => p.level === 0 && classifyRegion(p.level, p.x, p.z) === 'arena',
        cite: 'troll_stronghold_arena_entrance_left m45_56 "0 17 34: 3782 0"; quest_troll.rs2:74-88 (door teleports you onto (2897,3618))' },
    ARENA_OUT_W: { id: 'ARENA_OUT_W', level: 0, stand: { x: 2897, z: 3618 }, loc: { id: 3782, x: 2897, z: 3618, op: 1 },
        landed: p => p.level === 0 && classifyRegion(p.level, p.x, p.z) === 'east',
        cite: 'same door from ON its tile: check_axis true -> dest (2896,3618)' },
    ARENA_EXIT: { id: 'ARENA_EXIT', level: 0, stand: { x: 2916, z: 3628 }, loc: { id: 3785, x: 2916, z: 3629, op: 1 },
        landed: p => p.level === 0 && classifyRegion(p.level, p.x, p.z) === 'north', refuse: /No human pass through arena/i,
        cite: 'troll_stronghold_arena_exit_left m45_56 "0 36 45: 3785 0 3"; quest_troll.rs2:90-106' },
    PASS_IN: { id: 'PASS_IN', level: 0, stand: { x: 2904, z: 3643 }, loc: { id: 3757, x: 2903, z: 3644, op: 1 },
        landed: p => p.level === 0 && classifyRegion(p.level, p.x, p.z) === 'pass',
        cite: 'troll_pass_entrance m45_56 "0 23 60: 3757 10" (3x2); quest_troll.rs2:121-123 -> 0_45_156_27_35 (2907,10019)' },
    PASS_OUT: { id: 'PASS_OUT', level: 0, stand: { x: 2907, z: 10035 }, loc: { id: 3758, x: 2906, z: 10036, op: 1 },
        landed: p => p.level === 0 && classifyRegion(p.level, p.x, p.z) === 'troll',
        cite: 'troll_pass_exit m45_156 "0 26 52: 3758 10"; quest_troll.rs2:125-127 -> 0_45_57_28_6 (2908,3654)' },
    SH_DOOR: { id: 'SH_DOOR', level: 0, stand: { x: 2840, z: 3690 }, loc: { id: 3771, x: 2839, z: 3689, op: 1 },
        landed: p => p.level === 2 && p.z > 6400,
        cite: 'troll_stronghold_door m44_57 "0 23 41: 3771 10" (1x3); quest_troll.rs2:197-199 -> 2_44_157_21_42 (2837,10090)' },
    L2_DOWN: { id: 'L2_DOWN', level: 2, stand: { x: 2845, z: 10108 }, loc: { id: 3789, x: 2843, z: 10108, op: 1 },
        landed: p => p.level === 1 && p.z > 6400,
        cite: 'troll_stronghold_stairstop m44_157 "2 27 60: 3789 10 1" (2x2, forceapproach north rotated -> east face); quest_troll.rs2:204-211 -> L1 (2841,10108)' },
    L1_UP: { id: 'L1_UP', level: 1, stand: { x: 2841, z: 10108 }, loc: { id: 3788, x: 2842, z: 10108, op: 1 },
        landed: p => p.level === 2 && p.z > 6400,
        cite: 'troll_stronghold_stairs m44_157 "1 26 60: 3788 10 1"; quest_troll.rs2:213-220 -> L2 (2845,10108)' },
    PRISON_DOOR: { id: 'PRISON_DOOR', level: 1, stand: { x: 2847, z: 10107 }, loc: { id: 3780, x: 2848, z: 10107, op: 1 },
        landed: p => p.level === 1 && classifyRegion(p.level, p.x, p.z) === 'L1e', refuse: /^You need a key\.$/,
        cite: 'troll_stronghold_prison_door_closed m44_157 "1 32 59: 3780 0"; quest_troll.rs2:222-233' },
    L1_DOWN: { id: 'L1_DOWN', level: 1, stand: { x: 2852, z: 10109 }, loc: { id: 3789, x: 2852, z: 10107, op: 1 },
        landed: p => p.level === 0 && classifyRegion(p.level, p.x, p.z) === 'prison',
        cite: 'troll_stronghold_stairstop m44_157 "1 36 59: 3789 10" (forceapproach north); -> L0 (2852,10105)' },
    PRISON_EXIT: { id: 'PRISON_EXIT', level: 0, stand: { x: 2823, z: 10050 }, loc: { id: 3761, x: 2823, z: 10048, op: 1 },
        landed: p => p.level === 0 && p.z < 6400,
        cite: 'troll_stronghold_exit m44_157 "0 7 0: 3761 10 2"; quest_troll.rs2:116-119 -> 0_44_56_11_62 (2827,3646)' },
};

/** Godric's cell door (op1 Unlock with Cell key 1 in the pack) and its stand tile (reachedLoc-verified). */
export const GODRIC_CELL = { stand: { x: 2832, z: 10078 }, loc: { id: 3767, x: 2832, z: 10078, op: 1 } } as const;

// ---- knowledge -----------------------------------------------------------------------------------------------
/** What this run has PROVEN about %troll_quest: an interval [lb, ub]. The varp is never transmitted. */
export interface TrollKnowledge {
    lb: number; ub: number;
    oracleDone: boolean;        // Denulth consulted this run (his first line names the stage)
    prereqMissing: boolean;     // Denulth answered with the not-started-Death-Plateau menu
    bootsRefused: boolean;
    claimNotOffered: boolean;   // Dunstan had no "another law talisman" option
    noRoom: boolean;
    claimed: boolean;
}
export function newKnowledge(): TrollKnowledge {
    return { lb: -1, ub: TROLL_STAGE.COMPLETE, oracleDone: false, prereqMissing: false, bootsRefused: false, claimNotOffered: false, noRoom: false, claimed: false };
}
const raise = (k: TrollKnowledge, v: number) => { if (v > k.lb) k.lb = v; if (k.ub < k.lb) k.ub = k.lb; };
const cap = (k: TrollKnowledge, v: number) => { if (v < k.ub) k.ub = v; if (k.lb > k.ub) k.lb = k.ub; };
const exact = (k: TrollKnowledge, v: number) => { k.lb = v; k.ub = v; };

/** Every server line (dialog page text or game message) this driver understands. Pure; updates `k`. */
export function learnFromText(k: TrollKnowledge, text: string, ctx: { cellKeyHeld?: boolean } = {}): string | null {
    const t = text.replace(/<[^>]*>/g, '').trim();
    const S = TROLL_STAGE;
    // Denulth (death_ig_commander.rs2:28-48) — the oracle
    if (/I have freed Godric!|You should hurry to tell Dunstan/i.test(t)) { exact(k, S.FREED_GODRIC); k.oracleDone = true; return 'freed (Denulth)'; }
    if (/I've found my way into the prison\.|Find a way to free Godric/i.test(t)) { exact(k, S.ENTERED_PRISON); k.oracleDone = true; return 'entered prison (Denulth)'; }
    if (/I've defeated the troll champion!|I've found my way into the stronghold!/i.test(t)) { exact(k, S.DEFEATED_DAD); k.oracleDone = true; return 'defeated Dad (Denulth)'; }
    if (/How are you getting on with rescuing Godric\?|I haven't found a way to climb up yet|God speed friend/i.test(t)) { exact(k, S.STARTED); k.oracleDone = true; return 'started (Denulth)'; }
    if (/We are busy preparing for an attack/i.test(t)) { exact(k, S.COMPLETE); k.oracleDone = true; return 'complete (Denulth)'; }
    if (/We were ambushed by trolls coming from the north/i.test(t)) { cap(k, S.NOT_STARTED); k.oracleDone = true; return 'not started (Denulth)'; }
    if (/Hello citizen/i.test(t)) { k.prereqMissing = true; k.oracleDone = true; return 'Death Plateau NOT complete (Denulth)'; }
    // Dad (troll_champion.rs2:104-131, :151-154)
    if (/Stop! You win\. Not hurt Dad\.|You don't need to fight him again/i.test(t)) { raise(k, S.DEFEATED_DAD); return 'Dad defeated'; }
    if (/No human pass through arena without defeating Dad/i.test(t)) { cap(k, S.DEFEATED_DAD - 1); return 'arena exit refused (Dad not beaten)'; }
    // prison (quest_troll.rs2:222-233, :303-309; troll_stronghold_camp_guard.rs2:64-67)
    if (/^You need a key\.$/.test(t)) { cap(k, S.ENTERED_PRISON - 1); return 'prison door refused (no key, not entered)'; }
    if (/You unlock the prison door/i.test(t)) { raise(k, S.ENTERED_PRISON); return 'entered prison'; }
    if (/Thank you, my friend\.|You have no need to do this\./i.test(t)) { raise(k, S.FREED_GODRIC); return 'Godric freed'; }
    if (/You pick the guard's pocket but find nothing/i.test(t) && !ctx.cellKeyHeld) { raise(k, S.FREED_GODRIC); return 'Twig had no key -> Godric already freed'; }
    // Dunstan (death_smithy.rs2:1-15, :54-68)
    if (/He is safe and sound, thanks to you/i.test(t)) { exact(k, S.COMPLETE); return 'quest complete (Dunstan)'; }
    if (/Have you managed to rescue Godric yet\?/i.test(t)) { cap(k, S.FREED_GODRIC - 1); raise(k, S.STARTED); return 'Dunstan: Godric not freed yet'; }
    if (/Dunstan hands you a law talisman/i.test(t)) { k.claimed = true; return 'law talisman re-issued'; }
    if (/don't have any room to carry it/i.test(t)) { k.noRoom = true; return 'no room for the talisman'; }
    // rocks
    if (/That looks dangerous\. I'll need a good reason/i.test(t)) { cap(k, S.NOT_STARTED); k.oracleDone = false; return 'rocks refused: quest not started'; }
    if (/need (some )?climbing boots/i.test(t)) { k.bootsRefused = true; return 'rocks refused: boots not worn'; }
    if (/You have completed[\s\S]{0,4}Troll Stronghold/i.test(t)) { exact(k, S.COMPLETE); return 'quest complete'; }   // quest_troll.rs2:369 scroll
    return null;
}

// ---- observation + decision ---------------------------------------------------------------------------------
export interface TrollObs {
    pos: Pos;
    region: TrollRegion;
    journal: 'COMPLETE' | 'IN_PROGRESS' | 'NOT_STARTED' | 'NOT_OBSERVABLE';
    lawTalisman: number; bootsWorn: boolean; bootsHeld: number; coins: number;
    prisonKey: number; cellKey: number; food: number;
}
export type TrollAction =
    | { kind: 'done' }
    | { kind: 'fail'; why: string }
    | { kind: 'transition'; t: TrollTransition }
    | { kind: 'talkDenulth' } | { kind: 'buyBoots' } | { kind: 'wearBoots' }
    | { kind: 'fightDad' } | { kind: 'getPrisonKey' } | { kind: 'getCellKey' } | { kind: 'freeGodric' }
    | { kind: 'dunstanComplete' } | { kind: 'dunstanClaim' };

/**
 * THE STEP TABLE. Pure: the next thing to do from what is observable plus what this run has learned.
 * goal 'quest' = complete the quest (its reward IS a law talisman); 'claim' = the Dunstan re-issue only.
 */
export function decideTroll(o: TrollObs, k: TrollKnowledge, goal: 'quest' | 'claim' | 'descend' = 'quest'): TrollAction {
    const S = TROLL_STAGE;
    if (k.prereqMissing) return { kind: 'fail', why: 'Death Plateau is not complete (Denulth offers the Death Plateau menu)' };
    const complete = o.journal === 'COMPLETE' || k.lb >= S.COMPLETE;
    if (o.lawTalisman > 0 && (complete || goal === 'claim')) return { kind: 'done' };
    if (goal === 'claim' && k.claimNotOffered) return { kind: 'fail', why: 'Dunstan offered no law talisman (one exists in the bank/worn, or the quest is not complete)' };
    if (goal === 'claim' && k.noRoom) return { kind: 'fail', why: 'pack full — Dunstan cannot hand the talisman over' };
    if (goal === 'quest' && complete && k.claimNotOffered) return { kind: 'fail', why: 'quest complete but no talisman in the pack and Dunstan will not re-issue (one is banked?)' };
    // 'descend': just get OFF the plateau/stronghold to the south region (the law chain's melee training on the
    // Lumbridge cows: a bot sat at (2881,3596) for 8 h — "route has 0 tiles" — the way down is the boots-only rocks 3722).
    const returning = complete || goal === 'claim' || goal === 'descend' || k.lb >= S.FREED_GODRIC;
    const lb = Math.max(k.lb, regionFloor(o.region));
    const T = TROLL_T;
    const go = (t: TrollTransition): TrollAction => {
        if (t.needsBoots && !o.bootsWorn) {
            if (o.bootsHeld > 0) return { kind: 'wearBoots' };
            if (o.region === 'south') return { kind: 'buyBoots' };
            return { kind: 'fail', why: `climbing boots needed for ${t.id} but none held (region ${o.region})` };
        }
        return { kind: 'transition', t };
    };
    switch (o.region) {
        case 'prison':
            if (returning) return go(T.PRISON_EXIT!);
            return o.cellKey > 0 ? { kind: 'freeGodric' } : { kind: 'getCellKey' };
        case 'L1e': return go(T.L1_DOWN!);
        case 'L1w':
            if (o.prisonKey > 0 || lb >= S.ENTERED_PRISON || k.ub >= S.ENTERED_PRISON) return go(T.PRISON_DOOR!);   // unknown -> try: the door tells
            return go(T.L1_UP!);
        case 'L2':
            if (o.prisonKey > 0 || lb >= S.ENTERED_PRISON || k.ub >= S.ENTERED_PRISON) return go(T.L2_DOWN!);
            return { kind: 'getPrisonKey' };
        case 'troll': return go(T.SH_DOOR!);
        case 'pass': return go(T.PASS_OUT!);
        case 'north': return go(T.PASS_IN!);
        case 'arena':
            if (returning) return go(T.ARENA_OUT_W!);
            if (lb >= S.DEFEATED_DAD || k.ub >= S.DEFEATED_DAD) return go(T.ARENA_EXIT!);   // unknown -> try: refusal says fight
            return { kind: 'fightDad' };
        case 'east': return go(returning ? T.CLIMB2_W! : T.ARENA_IN!);
        case 'mid': return go(returning ? T.CLIMB1_W! : T.CLIMB2_E!);
        case 'band': return go(returning ? T.RS_S! : T.CLIMB1_E!);
        case 'xpocket': return go(T.R2834_S!);
        case 'plateau': return go(returning ? T.DP_DOWN! : T.RS_N!);
        case 'south': {
            if (goal === 'descend') return { kind: 'done' };
            if (goal === 'claim' || complete) return { kind: 'dunstanClaim' };
            if (lb >= S.FREED_GODRIC) return { kind: 'dunstanComplete' };
            if (!k.oracleDone && o.journal !== 'NOT_STARTED') return { kind: 'talkDenulth' };   // learn the exact stage
            if (k.ub < S.STARTED) return { kind: 'talkDenulth' };                               // start it
            if (!o.bootsWorn) return o.bootsHeld > 0 ? { kind: 'wearBoots' } : { kind: 'buyBoots' };
            return go(T.DP_UP!);
        }
        case 'L0east': return { kind: 'fail', why: 'in the stronghold L0 east wing (no route from there is modelled)' };
        default: return { kind: 'fail', why: `position (${o.pos.x},${o.pos.z},L${o.pos.level}) is outside the modelled Troll Stronghold area` };
    }
}

// ---- fight policy ---------------------------------------------------------------------------------------------
export const TROLL_FIGHT = { eatFrac: 0.5, fleeFrac: 0.25, protectMinPrayerLevel: 43 } as const;
export interface FightObs { hp: number; maxHp: number; food: number; prayerPts: number; prayerLevel: number; protectOn: boolean; wantProtect: boolean; targetVisible: boolean }
export interface FightPlan { flee: boolean; eat: boolean; pray: boolean; attack: boolean }
/** Pure: eat at <=50% (a shark heals 20), flee at <=25% with no food, keep Protect from Melee lit while points last. */
export function fightPlan(o: FightObs, t: { eatFrac: number; fleeFrac: number; protectMinPrayerLevel: number } = TROLL_FIGHT): FightPlan {
    const known = o.maxHp > 0 && o.hp >= 0;
    const low = known && o.hp <= Math.floor(o.maxHp * t.eatFrac);
    const critical = known && o.hp <= Math.floor(o.maxHp * t.fleeFrac);
    const flee = critical && o.food === 0 && !(o.protectOn && o.prayerPts > 0);
    return {
        flee,
        eat: !flee && low && o.food > 0,
        pray: !flee && o.wantProtect && !o.protectOn && o.prayerPts > 0 && o.prayerLevel >= t.protectMinPrayerLevel,
        attack: !flee && o.targetVisible,
    };
}

// ---- dialog policy --------------------------------------------------------------------------------------------
/**
 * Which option to click on a choice page, by LABEL (never by position — option order varies with state the bot
 * cannot see). Pure. Unknown pages fall to a safe "leave" option, never to option 1.
 */
export function trollDialogPick(options: readonly string[], s: { wantBoots: boolean; claim: boolean }): RegExp | null {
    const order: Array<RegExp | null> = [
        /^How goes your fight with the trolls\?/,             // death_ig_commander.rs2:8
        /^Is there anything I can do to help\?/,              // :87
        /^I'll get Godric back!/,                             // :92
        s.claim ? /^Can I have another law talisman\?/ : null, // death_smithy.rs2:86
        s.wantBoots ? /^Can I buy some Climbing boots\?/ : null, // death_sherpa.rs2:5
        s.wantBoots ? /^OK, sounds good\./ : null,             // death_sherpa.rs2:10
        /^I'll be going now\./,                              // troll_champion.rs2:116
        /^Nothing, thanks/,                                  // Dunstan / Tenzing exits
        /^No, thanks\./, /^See you about Denulth!/, /^That's all, thanks\./, /^You can't, thanks\./, /^No thanks/,
    ];
    for (const re of order) if (re && options.some(o => re.test(o.trim()))) return re;
    return null;
}

// ---- the bot -------------------------------------------------------------------------------------------------
/**
 * LeanBot shell for the driver: never travels on its own (arrived stays true), heals every tick, and answers
 * choice pages by label via `trollPick` (waiting a tick for labels that trail IF_OPENCHAT).
 */
export class TrollQuestBot extends LeanBot {
    trollPick: ((options: string[]) => RegExp | null) | null = null;
    trollStage = '-';
    tsq = 'idle';
    private labelWait = 0;
    constructor() {
        super();
        this.mode = 'combat'; this.arrived = true; this.quiet = true;
        this.foodObj = TROLL_IDS.SHARK; this.healFrac = TROLL_FIGHT.eatFrac;
    }
    protected override doCombat(): void { if (this.tryHeal()) return; this.warm(); }
    protected override driveDialog(): void {
        const opts = this.dialogOptions();
        if (opts.length && opts.some(o => o.text === '') && this.labelWait < 5) { this.labelWait++; this.warm(); return; }
        this.labelWait = 0;
        if (opts.length && this.trollPick) {
            const re = this.trollPick(opts.map(o => o.text));
            this.dialogPolicy = re ? [{ match: re, label: 'troll' }] : [];
        }
        super.driveDialog();
    }
    trollStatus(): string { return `${this.loginUser}:troll[${this.trollStage}] ${this.tsq}`; }
}

// ---- the driver ----------------------------------------------------------------------------------------------
export interface TrollDriveOpts {
    findLongPath: (level: number, sx: number, sz: number, dx: number, dz: number) => Array<{ x: number; z: number }>;
    timeoutMs: number;
    shouldStop?: () => boolean;
    log?: (s: string) => void;
    /** one game tick (default 600 ms); the sim injects a harness-synchronised tick */
    tick?: () => Promise<void>;
    /** use Protect from Melee in the Dad / General / Twig fights (default true) */
    prayer?: boolean;
    guard?: TrollGuard;
}

// ---- guards ----------------------------------------------------
// The driver walked a bot up the Death Plateau shelf path, whose troll camp (27 death_troll_* spawns at x 2851-2876,
// z 3584-3600: throwers huntrange 8 / attackrange 8, aggressive_ranged) sits ON the only route to the DP_UP stand
// (2880,3593); the bot died, respawned in Lumbridge, and the step table (every unmodelled L0 tile is 'south') chose DP_UP
// again: walkTo (a 400-tick LOCAL corner walker) from Lumbridge timed out,
// and the next attempt walked on into the camp. The guards turn each of those into a NAMED
// stop: DIED (death message / Lumbridge respawn), LOW_HP (no food left and hp low), FAR (a 'south' tile far from Burthorpe:
// the driver never long-travels, the leg prep does), NO_FOOD (too few sharks to climb past the camp).
//
// Past DP_UP, `walk to (2856,3611,L0) WEDGED at (2880,3596)`
// option_nodef, on by default). Every thrower hit queues playerhit_n_retaliate -> p_opnpc(2) on a troll behind the rocks
// (auto_retaliate.rs2:7-25), and our walk is a MOVE_OPCLICK, which the server deliberately does NOT clear the pending action
// for (MoveClickHandler.ts:30): the player keeps chasing an unreachable troll and never takes our path (
// correct, boots are checked by decideTroll before RS_N). Fix: retaliateOff (controls:com_3 = if_button 151, restored at the
// end) + walkTo alternates a MOVE_GAMECLICK (clears the pending action) when stuck. And any failure in the camp RETREATS:
//
//   `DP_UP: could not stand on (2880,3593) - at
// (2870,3604)`, ~60 sharks eaten in place, then NO_FOOD. The stand tile is fine (rsmod routes it; sim passes). (2870,3604) is the
// east end of the shelf corridor (2850..2870, 3604), the ONLY way to the stand: findLongPath Denulth -> stand = ... 2850,3604
// 2870,3604 2874,3600 2874,3596 2878,3592 2880,3593. The corridor runs 4 tiles north of the thrower line (m44_56.jm2 "0 38 16: 1101"
// .. "0 54 16: 1105" = death_troll_thrower1-5 at (2851..2870, 3598..3600), wanderrange 0, attackrange 8) behind a wall (rows
// 3601-3602), and its exit (2871..2874, 3603..3600) is a 1-2 tile neck past the size-2 guards (1097 @2872,3598 / 1098 @2875,3598)
// and the wandering melee trolls (1106-1112, wanderrange 5; npcs block players). Throwers NEVER miss and bypass defence but check
// prayer (death_troll_thrower.rs2:30 -> npc_combat_ranged.rs2:49 `~check_protect_prayer(^ranged_style)` -> damage 0); max hit 7
// (ranged 60 + 9, no bonus), one rock per 7 t each, 2-3 reach (2870,3604): ~1.5 hp/t = a shark per ~13 t for as long as the bot
// stands there. walkTo's only bounds were 40 t on ONE tile or 400 t in all (and a dialog modal skips even the tile count), so any
// stall that is not a clean same-tile wedge ate the pack in place; the [fb] lines read hp 43-49 only because LeanBot logs only
// when it eats (<= 50%). Fix (guard.protectMissiles + guard.stallTicks): Protect from Missiles while inside the camp's reach
// (prayer 40; the leg needs 43); walkTo inside the camp fails after stallTicks without the remaining route getting shorter
// (STALL, counted before the dialog skip); a DP_UP failure in the camp steps back to CAMP_SAFE (out of every thrower's reach),
// heals to 70% there and retries, bounded by TROLL_TRANSITION_FAILS -> STAND_FAIL naming the last STALL.
//
//   After the fix above: STALL at (2870,3604), "15 steps left" = blocked on the first hop of the
// normal route, hp flat under Protect from Missiles, 0 sharks. (2870,3604) is the closest corridor tile to thrower5 (2870,3600). Not
// reproduced in the sim (retaliate ON + a 40-t idle hold still lands on try 2), so the cause is open; the pin that fits it: a blocked rock
// still queues playerhit_n_retaliate (npc_combat_ranged.rs2), p_opnpc(2) lands on an idle corner tick (busy2 = no waypoints and no
// interaction), and pathToPathingTarget replaces a 1-hop MOVE_OPCLICK (always the last waypoint) with the npc path. guard.campGameclick:
// in the camp, one MOVE_GAMECLICK carrying the whole remaining route (clears a pending action, no idle corner tick); ensureRetaliateOff
// before every transition; the STALL line prints the path, varp 172 and the last move kind. Npcs never block players (blockwalk=npc).
export interface TrollGuard { failOnDeath?: boolean; minHpFrac?: number; maxFromBurthorpe?: number; minFoodUp?: number; retaliateOff?: boolean; retreat?: boolean; protectMissiles?: boolean; stallTicks?: number;
    /** inside the camp zone every walk send is a multi-waypoint MOVE_GAMECLICK of the whole remaining route (see campWalkSend) */
    campGameclick?: boolean;
    /** in the camp, an open chat/main modal is closed (logged) after 2 t instead of idling under it, and moves keep going out */
    campModalClose?: boolean;
    /** in the camp, the 'path' send carries every 1-step tile of the route (<= 24), not the compressed corners */
    campDense?: boolean;
    /** in the camp, after N t on one tile every other send is a single-tile MOVE_GAMECLICK to the next route tile (0 = off) */
    campStep1?: number;
    /** a compact per-tick walk trace (tile, modal, branch, packet) is kept and printed on STALL and on any failed transition walk */
    campTrace?: boolean;
    /** troll-oscillation (a bot running to and fro): walkTo flushes its MOVE at once. The driver decides after the tick's
     *  flush (tick waiters wake in microtasks), so live a send otherwise leaves with the NEXT tick's flush, is applied 2 t after the read,
     *  and its path[0] (= the tile the bot read) drags a running bot 2 tiles back (see walkLateModel) */
    walkFlush?: boolean;
    /** walkTo never sends on consecutive ticks: at least N t between two sends (0 = off) */
    walkMinGap?: number;
    /** in the camp, a whole-route 'path' send is not repeated just because the next corner changed (only stuck / every 5 t) */
    campNoChurn?: boolean;
    /** a failed run returns only out of combat (safeEnd): no hit for 16 t and out of thrower reach */
    safeEnd?: boolean;
    /** on the L0 path (not inside the stronghold) the driver itself eats at <= this hp fraction every tick
     *  (walkTo never ate outside a retreat; LeanBot's own heal runs only in its doCombat branch) */
    eatFrac?: number;
    /** Protect from Missiles as soon as a thrower can reach (not only after 25% hp is gone), while points > 10 */
    missilesEarly?: boolean;
    /** death also = LeanBot deathCount up, a > 60-tile jump out of the troll country, or the pack losing its
     *  sharks AND coins in one tick (a death keeps 3 items); always with failOnDeath (TROLL_DEATH_DETECT=0 = message/Lumbridge only) */
    deathDetect?: boolean }
/** death_troll_thrower1-5 spawns (m44_56.jm2 NPC section; wanderrange 0, attackrange 8) */
export const TROLL_THROWERS: ReadonlyArray<{ x: number; z: number }> = [{ x: 2851, z: 3598 }, { x: 2854, z: 3600 }, { x: 2859, z: 3600 }, { x: 2863, z: 3600 }, { x: 2867, z: 3600 }, { x: 2870, z: 3600 }];
/** a tile ON the Denulth -> DP_UP route, out of every thrower's reach (> 8) and outside inTrollCampDanger: the step-back spot */
export const CAMP_SAFE = { x: 2840, z: 3587 } as const;
export function inThrowerReach(p: { x: number; z: number }, margin = 0): boolean { return TROLL_THROWERS.some(t => cheb(p, t) <= 8 + margin); }
/** Pure: remaining route length (Chebyshev steps along the corners) from `me` to the end of `corners` (or straight to dest). */
export function routeLen(me: { x: number; z: number }, corners: ReadonlyArray<{ x: number; z: number }>, dest: { x: number; z: number }): number {
    let n = 0, at = me;
    for (const w of corners.length ? corners : [dest]) { n += cheb(at, w); at = w; }
    return n;
}
export const BURTHORPE_CENTRE = { x: 2880, z: 3560 } as const;   // Denulth 32, Tenzing 59, Dunstan 39, DP_UP stand 33 tiles away
export function inLumbridgeRespawn(p: Pos): boolean { return p.level === 0 && p.x >= 3200 && p.x <= 3245 && p.z >= 3195 && p.z <= 3240; }
/** the Death Plateau troll camp (spawns x 2851-2876, z 3584-3600) and its thrower reach: the plateau corridor + the shelf */
export const TROLL_CAMP = { x: 2864, z: 3594 } as const;
export function inTrollCampDanger(p: Pos): boolean {
    if (p.level !== 0 || p.z > 6400) return false;
    const r = classifyRegion(p.level, p.x, p.z);
    return r === 'plateau' || (r === 'south' && cheb(p, TROLL_CAMP) <= 20);
}
export function defaultTrollGuard(env: Record<string, string | undefined> = process.env): TrollGuard | undefined {
    if (env.TROLL_DPUP_SAFE === '0') return undefined;
    return { failOnDeath: true, minHpFrac: Number(env.TROLL_MIN_HP_FRAC ?? 0.4), maxFromBurthorpe: Number(env.TROLL_MAX_FROM_BURTHORPE ?? 90),
        minFoodUp: Number(env.TROLL_MIN_FOOD_UP ?? 8), retaliateOff: env.TROLL_RETALIATE_OFF !== '0', retreat: true,
        protectMissiles: env.TROLL_PROTECT_MISSILES !== '0', stallTicks: Number(env.TROLL_STALL_T ?? 20),
        campGameclick: env.TROLL_CAMP_GAMECLICK !== '0', campTrace: env.TROLL_CAMP_TRACE !== '0', campModalClose: env.TROLL_CAMP_MODAL_CLOSE !== '0',
        campDense: env.TROLL_CAMP_DENSE !== '0', campStep1: Number(env.TROLL_CAMP_STEP1 ?? 5),
        walkFlush: env.TROLL_WALK_FLUSH !== '0', walkMinGap: Number(env.TROLL_WALK_GAP ?? 2), campNoChurn: env.TROLL_CAMP_NOCHURN !== '0',
        safeEnd: env.TROLL_SAFE_END !== '0', eatFrac: Number(env.TROLL_PATH_EAT_FRAC ?? 0.6), missilesEarly: env.TROLL_MISSILES_EARLY !== '0',
        deathDetect: env.TROLL_DEATH_DETECT !== '0' };
}
/** Pure: a death seen from two consecutive observations (deathDetect). null = alive. */
export function deathJump(prev: { pos: Pos; food: number; coins: number; deaths: number } | undefined, cur: { pos: Pos; food: number; coins: number; deaths: number }): string | null {
    if (!prev) return null;
    if (cur.deaths > prev.deaths) return `death count ${prev.deaths} -> ${cur.deaths}`;
    const d = cheb(prev.pos, cur.pos), troll = (p: Pos) => p.z > 6400 || cheb(p, BURTHORPE_CENTRE) <= 150;
    if (d > 60 && prev.pos.level === cur.pos.level && troll(prev.pos) && !troll(cur.pos)) return `jumped ${d} tiles (${prev.pos.x},${prev.pos.z}) -> (${cur.pos.x},${cur.pos.z})`;
    if (prev.food >= 3 && cur.food === 0 && prev.coins > 0 && cur.coins === 0) return `pack lost ${prev.food} sharks + ${prev.coins} coins in one tick`;
    return null;
}
/** varp 172 option_nodef: 0 = auto-retaliate on, 1 = off; if_button 150 = controls:com_2 (on), 151 = controls:com_3 (off) */
export const RETALIATE = { VARP: 172, ON: 0, OFF: 1, BTN_ON: 150, BTN_OFF: 151 } as const;
/** Pure: a named reason to stop the driver now ("KIND: detail"), or null. `next` = the action about to run. */
export function trollGuardCheck(g: TrollGuard, o: { pos: Pos; region: TrollRegion; food: number; hp: number; maxHp: number }, next?: string): string | null {
    const at = `(${o.pos.x},${o.pos.z},L${o.pos.level})`;
    if (g.minHpFrac && o.maxHp > 0 && o.hp >= 0 && o.food === 0 && o.hp <= Math.floor(o.maxHp * g.minHpFrac)) return `LOW_HP: hp ${o.hp}/${o.maxHp} and no food at ${at}`;
    if (g.maxFromBurthorpe && o.region === 'south' && o.pos.z < 6400) {
        const d = cheb(o.pos, BURTHORPE_CENTRE);
        if (d > g.maxFromBurthorpe) return `FAR: ${at} is ${d} tiles from Burthorpe (max ${g.maxFromBurthorpe}); the driver only walks locally, the leg prep travels`;
    }
    if (g.minFoodUp && next === 'DP_UP' && o.food < g.minFoodUp) return `NO_FOOD: ${o.food} sharks (< ${g.minFoodUp}) before the Death Plateau troll camp, at ${at}`;
    return null;
}

interface Ctx {
    bot: any; o: TrollDriveOpts; k: TrollKnowledge; goal: 'quest' | 'claim' | 'descend';
    t0: number; lastTexts: Map<number, string>; chatSince: number; seenChat: Set<string>;
    wantBoots: boolean; protectClicks: number; refusals: Map<string, number>;
    /** a guard's named failure: set once, ends every loop (stopped()) */
    abort: string; transFails: Map<string, number>; startLumby: boolean;
    /** walking OUT of the camp: hp/food guards paused (a death still counts) */
    retreating?: boolean;
    missilesAt?: number; missilesClicks?: number;
    /** the last camp STALL (walkTo gave up: no progress inside the throwers' reach) */
    stall?: string;
    /** the last walk packet walkTo sent: 'op' (MOVE_OPCLICK 1 hop), 'game' (MOVE_GAMECLICK 1 hop), 'path<N>' (GAMECLICK N corners) */
    lastMove?: string;
    /** the walk trace of the last failed walkTo (campTrace), printed by runTransition on 'could not stand on' */
    walkTrace?: string;
    /** hit tracking for the safe end (troll-oscillation scope 2): hp last tick, tick of the last hp drop */
    hpPrev?: number; lastHitT?: number;
    /** auto-retaliate was switched off by this run (restore it at the end) */
    retalFlipped?: boolean;
    /** the newest dialog/game text observe() saw (named when a camp modal is closed) */
    lastText?: string;
    /** deathDetect: the previous tick's observation */
    deathPrev?: { pos: Pos; food: number; coins: number; deaths: number };
}

const P = TROLL_IDS;
function prayerBase(bot: any): number { const xp = bot.statXp?.[5]; return typeof xp === 'number' && xp > 0 ? levelForDisplayedXp(xp) : 99; }
function plane(bot: any): number { return typeof bot.minusedlevel === 'number' ? bot.minusedlevel : 0; }
function pos(bot: any): Pos { const t = bot.tile(); return { level: plane(bot), x: t.x, z: t.z }; }
function log(c: Ctx, s: string): void { (c.o.log ?? ((m: string) => console.log(`[troll] ${c.bot.loginUser ?? ''}: ${m}`)))(s); }
function stopped(c: Ctx): boolean { return !!c.abort || !!c.o.shouldStop?.() || Date.now() - c.t0 > c.o.timeoutMs; }
async function tick(c: Ctx): Promise<void> { await (c.o.tick ? c.o.tick() : sleepMs(600)); noteHit(c); observe(c); guardTick(c); }
/** an hp drop since the last tick = a hit landed (misses are not seen; thrower reach covers those in combatSafe) */
function noteHit(c: Ctx): void {
    const hp = c.bot.hp ?? -1;
    if (hp >= 0 && c.hpPrev !== undefined && c.hpPrev >= 0 && hp < c.hpPrev) c.lastHitT = c.bot.tickCount ?? 0;
    c.hpPrev = hp;
}
/** Pure: the session may end only out of combat: out of every thrower's reach and no hit for >= quiet ticks (default 16). */
export function combatSafe(o: { tick: number; lastHitT?: number; inReach: boolean; quiet?: number }): boolean {
    return !o.inReach && o.tick - (o.lastHitT ?? -1e9) >= (o.quiet ?? 16);
}
/** Every tick: a death (message or Lumbridge respawn) or no-food low hp ends the run with a named failure. */
function guardTick(c: Ctx): void {
    const g = c.o.guard; if (!g || c.abort) return;
    const bot = c.bot, p = pos(bot);
    if (g.failOnDeath && inLumbridgeRespawn(p) && !c.startLumby) c.abort = `DIED: respawned at (${p.x},${p.z}) during ${bot.trollStage ?? '-'}`;
    const food = bot.countOf?.(P.SHARK) ?? 0;
    if (g.failOnDeath && g.deathDetect && !c.abort) {
        const cur = { pos: p, food, coins: bot.countOf?.(P.COINS) ?? 0, deaths: Number(bot.deathCount ?? 0) };
        const why = deathJump(c.deathPrev, cur);
        if (why) c.abort = `DIED: ${why} during ${bot.trollStage ?? '-'} at (${p.x},${p.z},L${p.level})`;
        c.deathPrev = cur;
    }
    if (c.abort) return;
    // the driver eats on the L0 path itself (walkTo / stand / op loops never did outside a retreat)
    if (g.eatFrac && food > 0 && p.z < 6400 && (bot.maxHp ?? 0) > 0 && (bot.hp ?? -1) >= 0 && bot.hp <= Math.floor(bot.maxHp * g.eatFrac)) {
        if (!(bot.healFrac >= g.eatFrac)) bot.healFrac = g.eatFrac;
        bot.tryHeal?.();
    }
    if (c.retreating) return;
    const why = trollGuardCheck({ minHpFrac: g.minHpFrac }, { pos: p, region: classifyRegion(p.level, p.x, p.z), food, hp: bot.hp ?? -1, maxHp: bot.maxHp ?? -1 });
    if (why) { c.abort = why; return; }
    // continuous: out of food anywhere the throwers reach (live: hit at hp 46-49 while eating on the plateau)
    if (g.minFoodUp && food === 0 && inTrollCampDanger(p)) c.abort = `NO_FOOD: out of sharks in the troll camp at (${p.x},${p.z},L${p.level}), hp ${bot.hp}/${bot.maxHp}`;
    if (!c.abort) protectTick(c, p);
}
/** Protect from Missiles inside the camp's reach (the throwers check it: npc_combat_ranged.rs2:49), off again outside it. */
function protectTick(c: Ctx, p: Pos): void {
    const g = c.o.guard, bot = c.bot;
    if (!g?.protectMissiles || typeof bot.activatePrayer !== 'function') return;
    // only where a rock can land AND once the rocks have cost a quarter of the hp: the points belong to the Dad / General fights'
    // Protect from Melee (sim ktsf2: lit for the whole transit, prayer 99 -> 22 before Dad, then LOW_HP at the generals)
    const on = !!bot.isPrayerActive?.('protectfrommissiles'), t = bot.tickCount ?? 0, inReach = p.level === 0 && p.z < 6400 && inThrowerReach(p);
    // missilesEarly: lit on entering reach while points > 10
    const early = !!g.missilesEarly && (bot.statLevel?.[5] ?? 0) > 10;
    const camp = p.level === 0 && p.z < 6400 && inThrowerReach(p, 2), hurt = early || ((bot.maxHp ?? 0) > 0 && (bot.hp ?? 99) <= Math.floor(bot.maxHp * 0.75));
    if (inReach && hurt && !on && (bot.statLevel?.[5] ?? 0) > 0 && prayerBase(bot) >= 40 && t - (c.missilesAt ?? -9) >= 3 && (c.missilesClicks ?? 0) < 20) {
        c.missilesAt = t; c.missilesClicks = (c.missilesClicks ?? 0) + 1;
        if (bot.activatePrayer('protectfrommissiles') && c.missilesClicks === 1) log(c, `Protect from Missiles ON at (${p.x},${p.z}) (prayer ${bot.statLevel?.[5]})`);
    } else if (on) c.missilesClicks = 0;
    if (!camp && on && t - (c.missilesAt ?? -9) >= 3) { c.missilesAt = t; bot.deactivatePrayer?.('protectfrommissiles'); }
}

/** Set auto-retaliate; resolves true when the varp shows the wanted state (the button is ignored while busy: retried). */
async function setRetaliate(c: Ctx, on: boolean): Promise<boolean> {
    const bot = c.bot, want = on ? RETALIATE.ON : RETALIATE.OFF;
    for (let k = 0; k < 6; k++) {
        if ((bot.getVarp?.(RETALIATE.VARP) ?? -1) === want) return true;
        bot.ifButton?.(on ? RETALIATE.BTN_ON : RETALIATE.BTN_OFF);
        await (c.o.tick ? c.o.tick() : sleepMs(600)); await (c.o.tick ? c.o.tick() : sleepMs(600));
    }
    return (bot.getVarp?.(RETALIATE.VARP) ?? -1) === want;
}

/** guard.retaliateOff, re-checked before every transition walk (not only once per run): the varp must read OFF, else switch it
 *  off again. A run that inherits ON, or anything that flips it back, would re-arm the thrower pin (see campWalkSend). */
async function ensureRetaliateOff(c: Ctx, where: string): Promise<void> {
    const g = c.o.guard, bot = c.bot;
    if (!g?.retaliateOff || typeof bot.getVarp !== 'function') return;
    const v = bot.getVarp(RETALIATE.VARP);
    if (v === RETALIATE.OFF) return;
    const ok = await setRetaliate(c, false);
    if (ok) c.retalFlipped = true;
    log(c, `auto-retaliate ${ok ? 'OFF' : 'NOT switched off'} before ${where} (varp ${v} -> ${bot.getVarp(RETALIATE.VARP)})`);
}
/** Pure: walkTo's packet inside the troll camp. 'path' = one MOVE_GAMECLICK carrying every remaining corner (no idle tick at a
 *  corner, and a GAMECLICK clears any pending action); else the old single-hop send ('op' MOVE_OPCLICK, or 'game' when stuck). */
export function campWalkSend(o: { inCamp: boolean; campGameclick: boolean; hasSendPath: boolean; stuck: number; stuckSends: number; step1?: number }): 'path' | 'game' | 'op' | 'step' {
    // step1 (live: 0 progress on (2870,3604) under a whole-route GAMECLICK): a 1-tile GAMECLICK every other send once stuck
    if (o.inCamp && o.campGameclick && o.step1 && o.stuck >= o.step1 && o.stuckSends % 2 === 0) return 'step';
    if (o.inCamp && o.campGameclick) return o.hasSendPath ? 'path' : 'game';
    return o.stuck < 2 || o.stuckSends % 2 === 1 ? 'op' : 'game';
}
/** Pure: the remaining corners from `me` (corners at me dropped), ending on the destination. */
export function remainingCorners(me: { x: number; z: number }, corners: ReadonlyArray<{ x: number; z: number }>, dest: { x: number; z: number }): Array<{ x: number; z: number }> {
    const out = corners.filter(w => cheb(w, me) >= 1).map(w => ({ x: w.x, z: w.z }));
    const last = out[out.length - 1];
    if (!last || last.x !== dest.x || last.z !== dest.z) out.push({ x: dest.x, z: dest.z });
    return out;
}

/** Pure: the remaining route as 1-step tiles from `me` (each hop a legal single step, the LeanBot.sendPath rule), at most `max`.
 *  Corners are joined diagonal-first, which is also how the engine walks toward a waypoint (PathingEntity.takeStep). */
export function denseRoute(me: { x: number; z: number }, corners: ReadonlyArray<{ x: number; z: number }>, dest: { x: number; z: number }, max = 24): Array<{ x: number; z: number }> {
    const out: Array<{ x: number; z: number }> = []; let x = me.x, z = me.z;
    for (const w of remainingCorners(me, corners, dest)) {
        while ((x !== w.x || z !== w.z) && out.length < max) { x += Math.sign(w.x - x); z += Math.sign(w.z - z); out.push({ x, z }); }
        if (out.length >= max) break;
    }
    return out;
}
/** Pure: one camp trace entry: `<tick>:<x>,<z><flags>` (D<id> chat modal skip, M<id> main modal, C close sent, O door, H test hold,
 *  S<kind><n>[<first>><last>] walk packet, u<n> UNSET_MAP_FLAG packets since the last entry (a move dropped while delayed)). */
export function campTraceEntry(o: { t: number; x: number; z: number; chat: number; main: number; branch: string; umf: number }): string {
    return `${o.t % 10000}:${o.x},${o.z}${o.chat !== -1 ? `D${o.chat}` : ''}${o.main !== -1 ? `M${o.main}` : ''}${o.branch}${o.umf > 0 ? `u${o.umf}` : ''}`;
}

/** A DP_UP walk failed inside the camp: walk back to CAMP_SAFE (out of every thrower's reach), heal to 70% there, then retry. */
async function stepBack(c: Ctx, n: number): Promise<void> {
    const bot = c.bot, from = pos(bot);
    log(c, `DP_UP try ${n} failed in the troll camp at (${from.x},${from.z}): step back to (${CAMP_SAFE.x},${CAMP_SAFE.z}), heal, retry`);
    c.retreating = true;
    try { await walkTo(c, 0, CAMP_SAFE.x, CAMP_SAFE.z, 1, 120); } finally { c.retreating = false; }
    for (let w = 0; w < 40 && !stopped(c) && (bot.hp ?? 0) < Math.floor((bot.maxHp ?? 0) * 0.7) && (bot.countOf?.(P.SHARK) ?? 0) > 0; w++) { bot.tryHeal?.(); await tick(c); }
    const p = pos(bot); log(c, `step back: at (${p.x},${p.z}) hp ${bot.hp}/${bot.maxHp} sharks ${bot.countOf?.(P.SHARK)}`);
}

async function retreat(c: Ctx): Promise<string> {
    const bot = c.bot, why = c.abort;
    if (!inTrollCampDanger(pos(bot))) return 'not in the camp';
    log(c, `RETREAT from (${pos(bot).x},${pos(bot).z}) after: ${why || bot.trollFail || 'failure'}`);
    c.retreating = true; c.abort = ''; c.t0 = Date.now(); c.o = { ...c.o, timeoutMs: Math.max(c.o.timeoutMs, 10 * 60_000), shouldStop: undefined };
    let out = 'failed';
    try {
        if (classifyRegion(0, pos(bot).x, pos(bot).z) === 'plateau' && !c.abort) await runTransition(c, TROLL_T.DP_DOWN!, 4);
        if (!c.abort && classifyRegion(0, pos(bot).x, pos(bot).z) === 'south') {
            const d = TROLL_NPC_AT.DENULTH;
            if (await walkTo(c, 0, d.x, d.z, 3, 300)) out = 'ok';
        }
    } finally {
        c.retreating = false;
        const died = /^DIED/.test(c.abort) ? c.abort : '';
        c.abort = died ? `${died} (while retreating after: ${why})` : why;
    }
    const at = pos(bot); out = `${out} at (${at.x},${at.z},L${at.level})`;
    log(c, `RETREAT ${out}`);
    bot.trollRetreat = out;
    return out;
}
/** SAFE END .
 *  A failed driver run returns only out of combat (combatSafe): it eats, walks S to CAMP_SAFE and then Denulth with the walker (no
 *  stall bound, no timeout), 1-tile steps when a walk gets nowhere, and keeps moving with no food. Bounded by maxT (default 3000 t,
 *  TROLL_SAFE_END_T) so a session can never hang for ever; hitting the bound is logged as SAFE END TIMEOUT. */
export async function safeEnd(c: Ctx, maxT = Number(process.env.TROLL_SAFE_END_T ?? 3000)): Promise<string> {
    const bot = c.bot, t0 = bot.tickCount ?? 0, why = c.abort;
    const safe = (): boolean => combatSafe({ tick: bot.tickCount ?? 0, lastHitT: c.lastHitT, inReach: pos(bot).level === 0 && pos(bot).z < 6400 && inThrowerReach(pos(bot)) });
    if (safe()) return 'safe';
    log(c, `SAFE END: in combat at (${pos(bot).x},${pos(bot).z}) hp ${bot.hp}/${bot.maxHp} sharks ${bot.countOf?.(P.SHARK) ?? '?'} (last hit ${(bot.tickCount ?? 0) - (c.lastHitT ?? -1e9)} t ago): moving away before the session ends`);
    const o0 = c.o; c.retreating = true; c.abort = ''; c.t0 = Date.now(); c.o = { ...c.o, timeoutMs: 1e12, shouldStop: undefined, guard: c.o.guard ? { ...c.o.guard, stallTicks: 0 } : c.o.guard };
    let out = 'timeout', lastAt = '', same = 0;
    try {
        while ((bot.tickCount ?? 0) - t0 < maxT && !(bot as any).disposed) {
            if (safe()) { out = 'safe'; break; }
            const p = pos(bot);
            // only the Death Plateau camp / plateau side is walked away from; anywhere else (the stronghold, Dad's arena) the driver's
            // own fight logic owns the escape: eat and give it at most 32 t, never a long hang under hits
            const campSide = p.level === 0 && p.z < 6400 && (inTrollCampDanger(p) || classifyRegion(0, p.x, p.z) === 'plateau' || cheb(p, CAMP_SAFE) <= 30);
            if (!campSide) {
                if ((bot.tickCount ?? 0) - t0 >= 32) { out = 'not camp side'; break; }
                if ((bot.maxHp ?? 0) > 0 && (bot.hp ?? 99) < Math.floor(bot.maxHp * 0.6)) bot.tryHeal?.();
                await tick(c); continue;
            }
            if (classifyRegion(0, p.x, p.z) === 'plateau') { await runTransition(c, TROLL_T.DP_DOWN!, 2); if (classifyRegion(0, pos(bot).x, pos(bot).z) === 'plateau') await tick(c); continue; }
            const tgt = cheb(p, CAMP_SAFE) > 1 && p.z > CAMP_SAFE.z ? CAMP_SAFE : TROLL_NPC_AT.DENULTH;
            const k = `${p.x},${p.z}`; same = k === lastAt ? same + 1 : 0; lastAt = k;
            if (same >= 3) {
                // the walker got nowhere: one raw tile toward the target (no planner)
                const nx = p.x + Math.sign(tgt.x - p.x), nz = p.z + Math.sign(tgt.z - p.z);
                bot.sendMove(nx, nz, false); try { (bot as any).flush?.(); } catch { /* gone */ }
                if ((bot.maxHp ?? 0) > 0 && (bot.hp ?? 99) < Math.floor(bot.maxHp * 0.6)) bot.tryHeal?.();
                await tick(c); continue;
            }
            if (cheb(p, tgt) <= 2) {   // at Denulth (or CAMP_SAFE) and still not safe: wait there, eating
                if ((bot.maxHp ?? 0) > 0 && (bot.hp ?? 99) < Math.floor(bot.maxHp * 0.6)) bot.tryHeal?.();
                await tick(c); continue;
            }
            await walkTo(c, 0, tgt.x, tgt.z, 2, 12);
        }
    } finally {
        c.retreating = false; c.o = o0;
        c.abort = /^DIED/.test(c.abort) ? c.abort : why;
    }
    const at = pos(bot);
    log(c, out === 'safe' ? `SAFE END: out of combat at (${at.x},${at.z}) after ${(bot.tickCount ?? 0) - t0} t, hp ${bot.hp}/${bot.maxHp}` : `SAFE END ${out === 'timeout' ? 'TIMEOUT' : `GAVE UP (${out})`}: still in combat after ${(bot.tickCount ?? 0) - t0} t at (${at.x},${at.z}), hp ${bot.hp}/${bot.maxHp}`);
    return out;
}
function dialogOpen(bot: any): boolean { return (bot.chatModalId ?? -1) !== -1; }
function journal(bot: any): TrollObs['journal'] {
    try { const s = bot.questState?.('troll')?.status; return s === 'COMPLETE' || s === 'IN_PROGRESS' || s === 'NOT_STARTED' ? s : 'NOT_OBSERVABLE'; } catch { return 'NOT_OBSERVABLE'; }
}

/** Fold every NEW dialog text / game message into the knowledge. */
function observe(c: Ctx): void {
    const bot = c.bot;
    const cellKeyHeld = (bot.countOf?.(P.CELL_KEY_GODRIC) ?? 0) > 0;
    const texts: string[] = [];
    const it: Map<number, string> | undefined = bot.ifText;
    if (it) for (const [com, t] of it) if (c.lastTexts.get(com) !== t) { c.lastTexts.set(com, t); if (t) texts.push(t); }
    try {
        for (const m of (bot.getChat?.({ types: [0], limit: 40 }) ?? []) as Array<{ text: string; tick: number }>) {
            const key = `${m.tick}:${m.text}`;
            if (m.tick >= c.chatSince && !c.seenChat.has(key)) { c.seenChat.add(key); texts.push(m.text); }
        }
        if (c.seenChat.size > 400) c.seenChat = new Set([...c.seenChat].slice(-200));
    } catch { /* no chat log */ }
    if (texts.length) c.lastText = texts[texts.length - 1]!.replace(/<[^>]*>/g, '').slice(0, 60);
    for (const t of texts) {
        if (c.o.guard?.failOnDeath && !c.abort && /Oh dear,? you are dead/i.test(t)) c.abort = `DIED: "${t.replace(/<[^>]*>/g, '').slice(0, 40)}" during ${bot.trollStage ?? '-'} at (${bot.tile().x},${bot.tile().z})`;
        const why = learnFromText(c.k, t, { cellKeyHeld });
        if (why) log(c, `learned: ${why} -> stage in [${c.k.lb}, ${c.k.ub}]  ("${t.replace(/<[^>]*>/g, '').slice(0, 70)}")`);
    }
}

function obs(c: Ctx): TrollObs {
    const bot = c.bot; const p = pos(bot);
    const count = (id: number) => bot.countOf?.(id) ?? 0;
    const region = classifyRegion(p.level, p.x, p.z);
    raise(c.k, regionFloor(region));
    return {
        pos: p, region, journal: journal(bot),
        lawTalisman: count(P.LAW_TALISMAN) + (bot.isWorn?.(P.LAW_TALISMAN) ? 1 : 0),
        bootsWorn: !!bot.isWorn?.(P.CLIMBING_BOOTS), bootsHeld: count(P.CLIMBING_BOOTS), coins: count(P.COINS),
        prisonKey: count(P.PRISON_KEY), cellKey: count(P.CELL_KEY_GODRIC), food: count(P.SHARK),
    };
}

/** Corner-walk on the current plane (rm-driver cornerWalkToTrapdoor pattern), opening tracked doors when stuck. */
async function walkTo(c: Ctx, level: number, x: number, z: number, tol = 0, maxTicks = 400): Promise<boolean> {
    const bot = c.bot; let lastKey = ''; let stuck = 0; let sentTo = ''; let sentAt = -100; let stuckSends = 0;
    const stallT = c.o.guard?.stallTicks ?? 0; let best = 1e9, bestAt = 0, hp0 = bot.hp ?? -1;
    // camp probe (live: STALL at (2870,3604) with 'last move path6' = the corridor send; walkTo never re-sent from the
    // exit tile, so for 20 t the loop sat in a skip branch): per-tick trace + modal close + dense route + 1-step fallback
    const g = c.o.guard, trace: string[] = []; let umf0 = -1, modalT = 0, modalLogged = false, sendsInCamp = 0, branch = '';
    const umfNow = (): number => 0;
    if (g?.campTrace) umf0 = umfNow();
    // troll-oscillation: a send is flushed at once (walkFlush); TROLL_SIM_LATE=1 (sim only) models the live deferred flush instead
    const late = walkLateModel(!!g?.walkFlush); let lateQ: (() => void) | null = null; let lastKind = '', osc = 0;
    const hist: string[] = [];
    const ship = (fn: () => void): void => {
        if (late) { lateQ = fn; return; }
        fn();
        if (g?.walkFlush) { try { (bot as any).flush?.(); } catch { /* socket gone */ } }
    };
    const note = (me: Pos): void => {
        // A-B-A-B on two tiles = the stale-path[0] oscillation (counted everywhere, printed in the trace header)
        hist.push(`${me.x},${me.z}`); if (hist.length > 4) hist.shift();
        if (hist.length === 4 && hist[0] === hist[2] && hist[1] === hist[3] && hist[0] !== hist[1]) osc++;
        if (!g?.campTrace) { branch = ''; return; }
        const u = umfNow();
        trace.push(campTraceEntry({ t: bot.tickCount ?? 0, x: me.x, z: me.z, chat: bot.chatModalId ?? -1, main: bot.mainModalId ?? -1, branch, umf: Math.max(0, u - umf0) }));
        umf0 = u; branch = '';
        if (trace.length > 30) trace.shift();
    };
    c.walkTrace = undefined;
    const failTrace = (why: string): boolean => {
        if (g?.campTrace) c.walkTrace = `WALK TRACE (${why}; to (${x},${z}); ${sendsInCamp} camp sends; osc ${osc}; last move ${c.lastMove ?? '-'}): ${trace.slice(-24).join(' ')}`;
        return false;
    };
    for (let i = 0; i < maxTicks && !stopped(c); i++) {
        if (lateQ) { const f: () => void = lateQ; lateQ = null; f(); }   // sim late model: decided last tick, written now
        // camp STALL : inside the throwers' reach, stallTicks without a shorter remaining route = give
        // up HERE (the caller steps back out of reach), never 400 t of eating in place; counted before the dialog skip
        const me0 = pos(bot);
        // a retreat / safe-end walk eats on the way (the driver's tick guard is off while retreating)
        if (c.retreating && (bot.maxHp ?? 0) > 0 && (bot.hp ?? 99) < Math.floor(bot.maxHp * 0.6) && (bot.countOf?.(P.SHARK) ?? 0) > 0) bot.tryHeal?.();
        if (stallT > 0 && !c.retreating && me0.level === level && inTrollCampDanger(me0)) {
            let cs: Array<{ x: number; z: number }> = [];
            try { cs = c.o.findLongPath(level, me0.x, me0.z, x, z); } catch { /* straight */ }
            const rem = routeLen(me0, cs, { x, z });
            if (rem < best) { best = rem; bestAt = i; hp0 = bot.hp ?? -1; }
            else if (i - bestAt >= stallT) {
                const left = remainingCorners(me0, cs, { x, z }).slice(0, 8).map(w => `${w.x},${w.z}`).join(' ');
                c.stall = `STALL: no progress toward (${x},${z}) for ${i - bestAt} t at (${me0.x},${me0.z}) in the troll camp (${rem} steps left, hp ${hp0}->${bot.hp}, sharks ${bot.countOf?.(P.SHARK) ?? '?'}${dialogOpen(bot) ? ', dialog open' : ''}; path ${left}; retaliate varp ${bot.getVarp?.(RETALIATE.VARP) ?? '?'}; last move ${c.lastMove ?? '-'})`;
                log(c, c.stall);
                if (osc >= 3) log(c, `walk OSCILLATION: ${osc} A-B-A-B ticks on two tiles (stale path[0] of a late MOVE drags a running bot back)`);
                if (g?.campTrace) log(c, `STALL TRACE (${sendsInCamp} camp sends; osc ${osc}; chat ${bot.chatModalId ?? '?'} main ${bot.mainModalId ?? '?'}; last text "${c.lastText ?? ''}"): ${trace.slice(-24).join(' ')}`);
                return false;
            }
        } else { best = 1e9; bestAt = i; }
        const inCampNow = me0.level === level && inTrollCampDanger(me0);
        const modalUp = dialogOpen(bot) || (inCampNow && g?.campModalClose && (bot.mainModalId ?? -1) !== -1);
        if (modalUp && inCampNow && g?.campModalClose) {
            // a modal in thrower reach: the engine freezes a player with a modal open AND a queued script (every rock queues one;
            // Player.updateMovement), and walkTo would idle under it; give it 1 t, then close it and keep walking
            if (++modalT < 2) { note(me0); await tick(c); continue; }
            if (!modalLogged) { modalLogged = true; log(c, `camp modal at (${me0.x},${me0.z}): chat ${bot.chatModalId ?? -1} main ${bot.mainModalId ?? -1} ("${c.lastText ?? ''}") for ${modalT} t -> CLOSE`); }
            bot.sendCloseModalPublic?.(); bot.chatModalId = -1; bot.mainModalId = -1; modalT = 0; branch += 'C';
        } else { modalT = 0; if (dialogOpen(bot)) { note(me0); await tick(c); continue; } }
        const me = pos(bot);
        if (me.level !== level) return failTrace('level changed');
        if (cheb(me, { x, z }) <= tol) { if (osc >= 2) log(c, `walk to (${x},${z}) arrived after ${osc} A-B-A-B oscillation ticks (${sendsInCamp} camp sends)`); return true; }
        const key = `${me.x},${me.z}`; stuck = key === lastKey ? stuck + 1 : 0; lastKey = key;
        bot.travelLevel = level;
        if (stuck >= 3 && stuck % 4 === 3 && bot.doorTracker && typeof bot.tryOpenDoor === 'function' && bot.tryOpenDoor(me.x, me.z, 4)) { branch += 'O'; note(me); await tick(c); continue; }
        // quest gates/doors are not in TRAVEL_DOORS;
        // the tracker knows them, and nearestClosed prefers the orthogonal leaf of a 2-leaf gate
        if (stuck >= 5 && stuck % 4 === 1 && bot.doorTracker) { const cd = bot.doorTracker.nearestClosed(level, me.x, me.z, 2); if (cd) { log(c, `wedged @ (${me.x},${me.z}) — opening ${cd.locId}@(${cd.x},${cd.z})`); bot.opLoc(cd.x, cd.z, cd.locId, cd.op); branch += 'O'; note(me); await tick(c); continue; } }
        if (stuck >= 40) { log(c, `walk to (${x},${z},L${level}) WEDGED at (${me.x},${me.z})`); return failTrace('wedged'); }
        let corners: Array<{ x: number; z: number }> = [];
        try { corners = c.o.findLongPath(level, me.x, me.z, x, z); } catch { /* direct */ }
        const tgt = corners.find(w => cheb(w, me) >= 1) ?? { x, z };
        // Re-send only on a new corner, a stall, or every 5 ticks: a MOVE every tick re-queues the route from the
        // start tile and the server spends the tick popping it (the player never steps — sim-caught).
        if (stallTestHold(c, me)) { branch += 'H'; note(me); await tick(c); continue; }
        const tk = `${tgt.x},${tgt.z}`;
        // stuck: alternate a MOVE_GAMECLICK, which clears a pending action (an auto-retaliate p_opnpc on an unreachable troll
        // swallows every MOVE_OPCLICK: MoveClickHandler.ts:30; live 'WEDGED at (2880,3596)')
        // camp (live, 4 x STALL at (2870,3604)): one MOVE_GAMECLICK with the whole remaining route
        // troll-oscillation: in the camp a whole-route send already holds every corner, so a corner change alone is no reason to
        // re-send (campNoChurn); and never two sends on consecutive ticks (walkMinGap)
        const cornerResend = tk !== sentTo && !(g?.campNoChurn && lastKind === 'path' && inCampNow);
        if ((cornerResend || (stuck >= 2 && i - sentAt >= 3) || i - sentAt >= 5) && i - sentAt >= (g?.walkMinGap ?? 0)) {
            const inCamp = !!c.o.guard?.campGameclick && inTrollCampDanger(me);
            const kind = campWalkSend({ inCamp, campGameclick: !!c.o.guard?.campGameclick, hasSendPath: typeof bot.sendPath === 'function', stuck, stuckSends, step1: g?.campStep1 });
            if (stuck >= 2) stuckSends++;
            let pts: Array<{ x: number; z: number }> = [];
            if (kind === 'path') { pts = g?.campDense ? denseRoute(me, corners, { x, z }) : remainingCorners(me, corners, { x, z }); const q = pts; ship(() => bot.sendPath(q)); c.lastMove = `${g?.campDense ? 'dense' : 'path'}${pts.length}`; }
            else if (kind === 'step') { pts = denseRoute(me, corners, { x, z }, 1); const q = pts; if (q.length) ship(() => bot.sendPath(q)); c.lastMove = 'step1'; }
            else { pts = [tgt]; const t0 = tgt, op = kind === 'op'; ship(() => bot.sendMove(t0.x, t0.z, op)); c.lastMove = kind; }
            lastKind = kind;
            if (inCampNow) sendsInCamp++;
            { const f = pts[0], l = pts[pts.length - 1]; branch += `S${c.lastMove}${f ? `[${f.x},${f.z}>${l!.x},${l!.z}]` : ''}${g?.walkFlush && !late ? 'F' : ''}`; }
            sentTo = tk; sentAt = i;
        }
        note(me);
        await tick(c);
    }
    const okEnd = cheb(pos(bot), { x, z }) <= tol && pos(bot).level === level;
    return okEnd || failTrace(`out of ticks (${maxTicks})`);
}

/** TEST TROLL_SIM_LATE=1 (sim only): model the LIVE deferred flush. The driver wakes after LeanBot's per-tick flush, so live its MOVE leaves
 *  with the next tick's flush and is applied 2 t after the read (the lockstep sim ships it with the ack: 1 t). Off when walkFlush is on,
 *  because the flush is what removes the delay live. */
export function walkLateModel(walkFlush: boolean): boolean { return process.env.TROLL_SIM_LATE === '1' && !walkFlush; }

/** TEST TROLL_STALL_TEST=N (sim only): on the first arrival at the corridor exit (2866..2870, 3604) send no moves for N ticks
 *  and keep 'stepping' between two tiles there (defeats the same-tile wedge count), as the live stall did. */
function stallTestHold(c: Ctx, me: Pos): boolean {
    const n = Number(process.env.TROLL_STALL_TEST ?? 0), bot = c.bot;
    if (!(n > 0) || bot.trollStallTestDone || c.retreating) return false;
    const atExit = me.level === 0 && me.z === 3604 && me.x >= 2866 && me.x <= 2870;
    if (bot.trollStallTestT === undefined) {
        if (!atExit) return false;
        bot.trollStallTestT = bot.tickCount ?? 0; log(c, `TEST: holding the DP_UP walk at (${me.x},${me.z}) for ${n} t`);
    }
    if ((bot.tickCount ?? 0) - bot.trollStallTestT >= n) { bot.trollStallTestDone = true; return false; }
    if (!atExit) return false;
    if (((bot.tickCount ?? 0) - bot.trollStallTestT) % 6 === 0) bot.sendMove(me.x === 2870 ? 2869 : 2870, 3604, true);
    return true;
}

/** Walk onto the stand tile, OPLOC, wait for the landing; bounded retries (rock climbs can slip). */
export async function runTransition(c: Ctx, t: TrollTransition, maxOps = 12): Promise<'ok' | 'refused' | 'fail'> {
    const bot = c.bot;
    if (t.id === 'DP_UP' && c.o.guard?.campModalClose && (dialogOpen(bot) || (bot.mainModalId ?? -1) !== -1)) {
        // the camp walk must not start under a modal (a server-side modal + a queued rock = no movement at all)
        log(c, `DP_UP: modal open before the camp walk (chat ${bot.chatModalId} main ${bot.mainModalId}, "${c.lastText ?? ''}") -> CLOSE`);
        bot.sendCloseModalPublic?.(); bot.chatModalId = -1; bot.mainModalId = -1; await tick(c);
    }
    for (let op = 0; op < maxOps && !stopped(c); op++) {
        if (t.landed(pos(bot))) return 'ok';
        if (!(await walkTo(c, t.level, t.stand.x, t.stand.z, 0))) {
            if (t.landed(pos(bot))) return 'ok';
            log(c, `${t.id}: could not stand on (${t.stand.x},${t.stand.z},L${t.level}) — at (${pos(bot).x},${pos(bot).z},L${pos(bot).level})`);
            if (c.walkTrace) log(c, c.walkTrace);
            return 'fail';
        }
        const ubBefore = c.k.ub, bootsBefore = c.k.bootsRefused;
        bot.opLoc(t.loc.x, t.loc.z, t.loc.id, t.loc.op);
        for (let w = 0; w < 7 && !stopped(c); w++) {
            await tick(c);
            if (t.landed(pos(bot))) { log(c, `${t.id}: landed @ (${pos(bot).x},${pos(bot).z},L${pos(bot).level})`); return 'ok'; }
            if (t.refuse && (c.k.ub < ubBefore || (!bootsBefore && c.k.bootsRefused))) { log(c, `${t.id}: REFUSED (stage now [${c.k.lb},${c.k.ub}])`); return 'refused'; }
        }
    }
    return t.landed(pos(bot)) ? 'ok' : 'fail';
}

function nearestNpc(bot: any, types: readonly number[]): { index: number; x: number; z: number; dist: number; type: number } | null {
    const me = bot.tile(); let best: { index: number; x: number; z: number; dist: number; type: number } | null = null;
    for (let i = 0; i < (bot.npcCount ?? 0); i++) {
        const idx = bot.npcIndices[i]; const n = bot.npcs[idx];
        if (!n || !types.includes(n.typeId)) continue;
        const w = bot.npcTileOf(n); const d = cheb(w, me);
        if (!best || d < best.dist) best = { index: idx, x: w.x, z: w.z, dist: d, type: n.typeId };
    }
    return best;
}

/** Talk to an NPC (walk-before-op) and let the bot's dialog policy drive the pages; resolves once a dialog was seen and closed. */
async function talkTo(c: Ctx, npc: number, at: { x: number; z: number }, maxTicks = 200): Promise<boolean> {
    const bot = c.bot;
    if (pos(bot).level !== 0 || cheb(pos(bot), at) > 3) if (!(await walkTo(c, 0, at.x, at.z, 2))) return false;
    // An NPC line identical to one already on a component would not register as NEW (observe() diffs values), so a
    // second oracle talk would learn nothing: blank every stale line the oracle understands before talking.
    const it: Map<number, string> | undefined = bot.ifText;
    if (it) for (const [com, t] of it) if (t && learnFromText(newKnowledge(), t) !== null) { it.set(com, ''); c.lastTexts.set(com, ''); }
    let saw = false, lastOp = -100, closedFor = 0;
    for (let i = 0; i < maxTicks && !stopped(c); i++) {
        if (dialogOpen(bot) || (bot.mainModalId ?? -1) !== -1) { saw = true; closedFor = 0; await tick(c); continue; }
        if (saw && ++closedFor >= 3) { if (c.o.guard?.campTrace) log(c, `talk ${npc}: dialog closed at (${pos(bot).x},${pos(bot).z}) after ${i} t (chat ${bot.chatModalId ?? -1} main ${bot.mainModalId ?? -1})`); return true; }
        if (!saw && i - lastOp >= 8) {
            const n = nearestNpc(bot, [npc]);
            if (n) { bot.sendMove(n.x, n.z, true); bot.opNpc(n.index, 1); lastOp = i; }
            else if (i - lastOp >= 30) { log(c, `npc ${npc} not in scene near (${at.x},${at.z})`); lastOp = i; }
        }
        await tick(c);
    }
    return saw;
}

/** Melee loop with Protect from Melee + sharks until `until()`; 'gone' when no target has been visible for a while. */
async function fight(c: Ctx, types: readonly number[], until: () => boolean, label: string, maxTicks = 900): Promise<'won' | 'fled' | 'gone' | 'timeout'> {
    const bot = c.bot; let lastAtk = -100, missing = 0, lastLog = -100;
    const wantProtectBase = c.o.prayer !== false;
    for (let i = 0; i < maxTicks && !stopped(c); i++) {
        if (until()) { if (bot.isPrayerActive?.('protectfrommelee')) bot.deactivatePrayer?.('protectfrommelee'); return 'won'; }
        const n = nearestNpc(bot, types);
        const plan = fightPlan({
            hp: bot.hp ?? -1, maxHp: bot.maxHp ?? -1, food: bot.countOf(P.SHARK),
            prayerPts: bot.statLevel?.[5] ?? 0, prayerLevel: prayerBase(bot),
            protectOn: !!bot.isPrayerActive?.('protectfrommelee'), wantProtect: wantProtectBase && c.protectClicks < 8,
            targetVisible: !!n,
        });
        if (plan.flee) { log(c, `${label}: FLEEING — hp ${bot.hp}/${bot.maxHp}, no food`); return 'fled'; }
        if (plan.eat) bot.tryHeal?.();
        if (plan.pray && bot.activatePrayer?.('protectfrommelee')) c.protectClicks++;
        if (bot.isPrayerActive?.('protectfrommelee')) c.protectClicks = 0;
        if (plan.attack && n) {
            missing = 0;
            if (!dialogOpen(bot) && i - lastAtk >= 4) { if (n.dist >= 2) bot.sendMove(n.x, n.z, true); bot.opNpc(n.index, 2); lastAtk = i; }
        } else if (!n && ++missing > 60) return 'gone';
        if (i - lastLog >= 25) { log(c, `${label}: hp ${bot.hp}/${bot.maxHp} food ${bot.countOf(P.SHARK)} prayer ${bot.statLevel?.[5]} protect ${!!bot.isPrayerActive?.('protectfrommelee')} target ${n ? `${n.type}@${n.x},${n.z}` : '-'}`); lastLog = i; }
        await tick(c);
    }
    return 'timeout';
}

/** Take a ground item (walk-before-op OPOBJ3) until it is in the pack. */
async function loot(c: Ctx, obj: number, maxTicks = 60): Promise<boolean> {
    const bot = c.bot; const before = bot.countOf(obj);
    for (let i = 0; i < maxTicks && !stopped(c); i++) {
        if (bot.countOf(obj) > before) return true;
        const g = bot.findGroundItem?.(obj, 14);
        if (!g) { if (i > 10) return false; await tick(c); continue; }
        if (i % 3 === 0) { if (cheb(g, bot.tile()) >= 1) bot.sendMove(g.x, g.z, true); bot.opObj(g.x, g.z, obj, 3); }
        await tick(c);
    }
    return bot.countOf(obj) > before;
}

// ---- action executors ---------------------------------------------------------------------------------------
async function doBuyBoots(c: Ctx): Promise<boolean> {
    const bot = c.bot;
    if (bot.countOf(P.CLIMBING_BOOTS) > 0 || bot.isWorn?.(P.CLIMBING_BOOTS)) return true;
    if (bot.countOf(P.COINS) < 12) {
        log(c, 'need 12 coins for climbing boots (Tenzing)');
        // the driver never
        // banks, so no retry inside this session can change the pack. A named abort ends the session at once; the route leg tops the
        // coins up from the bank and re-drives (route/troll-boots-coins.ts). TROLL_BOOTS_COINS=0 = the old 6-failure loop.
        if (process.env.TROLL_BOOTS_COINS !== '0') c.abort = `NO_COINS: ${bot.countOf(P.COINS)} coins in the pack, no climbing boots (Tenzing wants 12) at (${bot.tile().x},${bot.tile().z})`;
        return false;
    }
    c.wantBoots = true;
    //  Tenzing is INSIDE his hut and its door (death_sherpa_door 3745 @ (2822,3555)) is closed; a talk from
    // the doorstep was discarded. After Death Plateau (map >= spoken_tenzing) op1 just opens it (quest_death.rs2:46-51).
    // ⛔ INSIDE = the hut's floor tiles (quest-death.ts POCKET_TILES.hut, rsmod flood fill), NOT "x <= 2821": the door
    // TELEPORTS you onto (2822,3555), which is inside. The old test kept looping there and the next op1 teleported the bot
    // back OUT (sim, clean checkout: 6 ops = in/out x3, ends outside, Tenzing's talk discarded through the wall).
    const inHut = () => { const t = bot.tile(); return pos(bot).level === 0 && ((t.z === 3554 && t.x >= 2819 && t.x <= 2821) || ((t.z === 3555 || t.z === 3556) && t.x >= 2819 && t.x <= 2822) || (t.z === 3557 && t.x >= 2820 && t.x <= 2821)); };
    // (a sim run trollsh 'driver failed (15,367 t in the driver session)': 18 x buyBoots, every one
    // 'walk to (2823,3555) WEDGED at (2825,3556)' + 'ACK-NOACK-OPLOC ... target=3725' (the closed leaf was not there)).
    // CAUSE (fence + gate from m44_55.jm2 and gates.rs2 ~open_gate): the yard gate (3725 @2824,3555 / 3726 @2824,3554, angle
    // east) was OPEN (SIM_DOORS random boot state; on live a player leaves it so). An open gate puts both leaves EAST of the
    // fence as walls on the NORTH edge of (2825,3555) and (2826,3555); the fence runs on the west edge of (2825,3556). The
    // bot comes from Denulth (north-east) and stops on (2825,3556): south and west are walls, the naive 1-step route toward
    // (2823,3555) never moves, and the gate op is discarded (nothing closed to open). It only got in once a door flip shut the
    // gate. 299a TROLL_GATE_DETOUR: north of the gate line with the gate open (tracker) or after a wedge, walk round the open
    // leaves: (2827,3556) -> (2827,3555) -> (2825,3555), then west through the gap. =0 reverts.
    // 299b TROLL_BOOTS_MAX_T (default 400 t): one buyBoots call stops when its budget is spent (was 6 x up to ~300 t);
    // TROLL_BOOTS_SESSION_T (default 1000 t): past that much buyBoots time in one driver session, runTroll fails at once (every
    // attempt), so a wedge here costs ~1,000 t + the route retry instead of 15,000 t. 0 = unbounded (old).
    // TEST TROLL_GATE_TEST=1: open the gate from the east and park on (2825,3556), north of the open leaves (the sim run spot).
    const tB = bot.tickCount ?? 0, maxT = Number(process.env.TROLL_BOOTS_MAX_T ?? 400);
    const left = () => maxT > 0 ? maxT - ((bot.tickCount ?? 0) - tB) : 1e9;
    const lim = (n: number) => Math.max(1, Math.min(n, left()));
    const detour = process.env.TROLL_GATE_DETOUR !== '0';
    const gateOpen = () => bot.doorTracker?.isOpen?.(0, 2825, 3555) === true || bot.doorTracker?.isOpen?.(0, 2824, 3555) === true;
    const northOfGate = () => { const t = bot.tile(); return pos(bot).level === 0 && t.x >= 2825 && t.x <= 2830 && t.z >= 3556 && t.z <= 3560; };
    try {
    if (process.env.TROLL_GATE_TEST === '1' && !bot.trollGateTested && !inHut()) {
        bot.trollGateTested = true;
        await walkTo(c, 0, 2825, 3555, 0, 200);
        if (!gateOpen()) { bot.opLoc(2824, 3555, 3725, 1); for (let w = 0; w < 3; w++) await tick(c); }
        await walkTo(c, 0, 2827, 3555, 0, 20); await walkTo(c, 0, 2827, 3556, 0, 20); await walkTo(c, 0, 2825, 3556, 0, 20);
        log(c, `TEST: Tenzing's gate open ${gateOpen()} (tracker 2825,3555 ${bot.doorTracker?.isOpen?.(0, 2825, 3555)} / 2824,3555 ${bot.doorTracker?.isOpen?.(0, 2824, 3555)}), parked at ${bot.tile().x},${bot.tile().z}`);
    }
    for (let k = 0; k < 6 && !inHut() && left() > 0; k++) {
        if (detour && northOfGate() && (gateOpen() || k > 0)) {
            log(c, `at ${bot.tile().x},${bot.tile().z} north of Tenzing's gate (open ${gateOpen()}, try ${k + 1}): round the open leaves via 2827,3556 -> 2825,3555`);
            await walkTo(c, 0, 2827, 3556, 0, lim(25)); await walkTo(c, 0, 2827, 3555, 0, lim(15)); await walkTo(c, 0, 2825, 3555, 0, lim(20));
        }
        if (bot.tile().x !== 2823 || bot.tile().z !== 3555) await walkTo(c, 0, 2823, 3555, 0, lim(200));
        // (the tracker learns the gate state only once the zone is in view, so try 1 starts blind: detour right after the wedge)
        if (detour && northOfGate() && left() > 0) {
            log(c, `wedged at ${bot.tile().x},${bot.tile().z} north of Tenzing's gate (open ${gateOpen()}): round the open leaves`);
            await walkTo(c, 0, 2827, 3556, 0, lim(25)); await walkTo(c, 0, 2827, 3555, 0, lim(15)); await walkTo(c, 0, 2825, 3555, 0, lim(20));
            await walkTo(c, 0, 2823, 3555, 0, lim(60));
        }
        // (a chaos run: 'walk to (2823,3555) WEDGED at (2825,3556)' x ~50, 6,578 t: the double GATE in
        // front of the hut (3725 @2824,3555 / 3726 @2824,3554, a2) was shut again (doors revert 500 t after an op; the route
        // walker had opened it before the session). Open it from the east and walk again. TROLL_TENZING_GATE=0 reverts.
        if ((bot.tile().x !== 2823 || bot.tile().z !== 3555) && process.env.TROLL_TENZING_GATE !== '0' && bot.tile().x >= 2824 && Math.abs(bot.tile().z - 3555) <= 3) {
            if (bot.tile().x !== 2825 || bot.tile().z !== 3555) await walkTo(c, 0, 2825, 3555, 0, lim(40));
            if (!(detour && gateOpen())) { bot.opLoc(2824, 3555, 3725, 1); for (let w = 0; w < 3; w++) await tick(c); }
            await walkTo(c, 0, 2823, 3555, 0, lim(60));
            log(c, `Tenzing's gate opened: now at ${bot.tile().x},${bot.tile().z}`);
        }
        bot.opLoc(2822, 3555, 3745, 1);
        for (let w = 0; w < 6 && !inHut(); w++) await tick(c);
    }
    if (inHut() || left() > 0) await talkTo(c, P.TENZING, TROLL_NPC_AT.TENZING);
    else log(c, `buyBoots budget ${maxT} t spent, not in the hut (at ${bot.tile().x},${bot.tile().z}; gate open ${gateOpen()})`);
    } finally { bot.trollBootsSpent = (bot.trollBootsSpent ?? 0) + ((bot.tickCount ?? 0) - tB); }
    c.wantBoots = false;
    return bot.countOf(P.CLIMBING_BOOTS) > 0;
}
async function doWearBoots(c: Ctx): Promise<boolean> {
    const bot = c.bot;
    for (let i = 0; i < 3 && !bot.isWorn?.(P.CLIMBING_BOOTS); i++) {
        if (typeof bot.equipItem === 'function') { const r = await bot.equipItem(P.CLIMBING_BOOTS); if (!r?.success) log(c, `wear boots: ${r?.message}`); }
        else { const s = bot.slotOf(P.CLIMBING_BOOTS); if (s >= 0) bot.opHeld2(P.CLIMBING_BOOTS, s); await tick(c); await tick(c); }
    }
    c.k.bootsRefused = false;
    return !!bot.isWorn?.(P.CLIMBING_BOOTS);
}
async function doFightDad(c: Ctx): Promise<boolean> {
    const r = await fight(c, [P.DAD], () => c.k.lb >= TROLL_STAGE.DEFEATED_DAD, 'Dad');
    if (r === 'gone' && c.k.lb < TROLL_STAGE.DEFEATED_DAD) { log(c, 'Dad not visible — re-trying the arena exit'); c.k.ub = TROLL_STAGE.COMPLETE; }
    return r === 'won' || r === 'gone';
}
async function doGetPrisonKey(c: Ctx): Promise<boolean> {
    const bot = c.bot;
    if (await loot(c, P.PRISON_KEY, 4)) return true;
    if (cheb(pos(bot), TROLL_NPC_AT.GENERAL_HALL) > 8 || !nearestNpc(bot, P.GENERALS)) {
        await walkTo(c, 2, TROLL_NPC_AT.GENERAL_HALL.x, TROLL_NPC_AT.GENERAL_HALL.z, 4, 300);
    }
    const r = await fight(c, P.GENERALS, () => bot.countOf(P.PRISON_KEY) > 0 || !!bot.findGroundItem?.(P.PRISON_KEY, 14), 'Troll General');
    if (r === 'fled') return false;
    const got = await loot(c, P.PRISON_KEY, 40);
    if (!got) { log(c, 'a general died but no prison key dropped (one banked? stage >= entered_prison?) — trying the door'); c.k.ub = TROLL_STAGE.COMPLETE; }
    return got;
}
async function doGetCellKey(c: Ctx): Promise<boolean> {
    const bot = c.bot;
    if (await loot(c, P.CELL_KEY_GODRIC, 4)) return true;
    if (cheb(pos(bot), TROLL_NPC_AT.TWIG) > 3) await walkTo(c, 0, TROLL_NPC_AT.TWIG.x, TROLL_NPC_AT.TWIG.z, 1, 300);
    let lastOp = -100, awakeFor = 0;
    for (let i = 0; i < 200 && !stopped(c); i++) {
        if (bot.countOf(P.CELL_KEY_GODRIC) > 0 || c.k.lb >= TROLL_STAGE.FREED_GODRIC) return true;
        const asleep = nearestNpc(bot, [P.TWIG_ASLEEP]);
        if (asleep) {
            awakeFor = 0;
            if (!dialogOpen(bot) && i - lastOp >= 5) { if (asleep.dist >= 2) bot.sendMove(asleep.x, asleep.z, true); bot.opNpc(asleep.index, 3); lastOp = i; }
        } else if (nearestNpc(bot, [P.TWIG_AWAKE]) && ++awakeFor > 60) {
            log(c, 'Twig stays awake — killing him for the key (mountain_troll.rs2:5-8)');
            await fight(c, [P.TWIG_AWAKE, P.TWIG_ASLEEP], () => bot.countOf(P.CELL_KEY_GODRIC) > 0 || !!bot.findGroundItem?.(P.CELL_KEY_GODRIC, 14), 'Twig');
            return loot(c, P.CELL_KEY_GODRIC, 40);
        }
        await tick(c);
    }
    return bot.countOf(P.CELL_KEY_GODRIC) > 0;
}
async function doFreeGodric(c: Ctx): Promise<boolean> {
    const bot = c.bot; const g = GODRIC_CELL;
    for (let a = 0; a < 8 && !stopped(c); a++) {
        if (c.k.lb >= TROLL_STAGE.FREED_GODRIC) return true;
        if (!(await walkTo(c, 0, g.stand.x, g.stand.z, 0))) return false;
        const before = bot.countOf(P.CELL_KEY_GODRIC);
        bot.opLoc(g.loc.x, g.loc.z, g.loc.id, g.loc.op);
        for (let w = 0; w < 8; w++) {
            await tick(c);
            if (before > 0 && bot.countOf(P.CELL_KEY_GODRIC) < before) { raise(c.k, TROLL_STAGE.FREED_GODRIC); log(c, 'Godric FREED (cell key consumed)'); return true; }
            if (c.k.lb >= TROLL_STAGE.FREED_GODRIC) return true;
        }
    }
    return c.k.lb >= TROLL_STAGE.FREED_GODRIC;
}
async function doDunstan(c: Ctx, claim: boolean): Promise<boolean> {
    const bot = c.bot; const before = bot.countOf(P.LAW_TALISMAN);
    await talkTo(c, P.DUNSTAN, TROLL_NPC_AT.DUNSTAN);
    for (let i = 0; i < 6 && bot.countOf(P.LAW_TALISMAN) <= before; i++) await tick(c);
    const got = bot.countOf(P.LAW_TALISMAN) > before;
    if (got) { if (!claim) exact(c.k, TROLL_STAGE.COMPLETE); return true; }
    if (claim && !c.k.noRoom) c.k.claimNotOffered = true;
    if (!claim && c.k.ub < TROLL_STAGE.FREED_GODRIC) c.k.oracleDone = false;   // Dunstan says Godric is still captive
    return false;
}

function makeCtx(bot: any, o: TrollDriveOpts, goal: 'quest' | 'claim' | 'descend' = 'quest'): Ctx {
    // texts already on screen / in the chat log when the driver starts are NOT evidence about this run
    return { bot, o, k: newKnowledge(), goal, t0: Date.now(), lastTexts: new Map(bot.ifText ?? []), chatSince: (bot.tickCount ?? 0) + 1,
        seenChat: new Set(), wantBoots: false, protectClicks: 0, refusals: new Map(),
        abort: '', transFails: new Map(), startLumby: (() => { try { return inLumbridgeRespawn(pos(bot)); } catch { return false; } })() };
}

async function runTroll(bot: any, o: TrollDriveOpts, goal: 'quest' | 'claim' | 'descend'): Promise<boolean> {
    const c = makeCtx(bot, o, goal), g = o.guard;
    bot.trollFail = ''; bot.trollRetreat = '';
    try {
        if (g?.retaliateOff && (bot.getVarp?.(RETALIATE.VARP) ?? RETALIATE.ON) !== RETALIATE.OFF) {
            c.retalFlipped = await setRetaliate(c, false);
            log(c, `auto-retaliate ${c.retalFlipped ? 'OFF' : 'NOT switched off (varp ' + bot.getVarp?.(RETALIATE.VARP) + ')'}`);
        } else if (g?.retaliateOff) log(c, `auto-retaliate already off (varp ${bot.getVarp?.(RETALIATE.VARP)})`);
        const ok = await runTrollCore(c);
        if (!ok && g?.retreat && !/^(DIED|FAR)/.test(bot.trollFail ?? '') && inTrollCampDanger(pos(bot))) {
            if (!bot.trollFail) bot.trollFail = `STAND_FAIL: driver failed in the troll camp at ${bot.trollStage}`;
            await retreat(c);
            if (/^DIED/.test(c.abort)) bot.trollFail = c.abort;
        }
        // never hand a failed run back (the caller destroys the session) while a rock / hit is still landing
        if (!ok && g?.safeEnd && !/^DIED/.test(bot.trollFail ?? '')) bot.trollSafeEnd = await safeEnd(c);
        return ok;
    } finally {
        if (c.retalFlipped) {
            try { await Promise.race([setRetaliate(c, true), sleepMs(15_000)]); log(c, `auto-retaliate restored: varp ${bot.getVarp?.(RETALIATE.VARP)}`); } catch { /* session gone */ }
        }
    }
}

async function runTrollCore(c: Ctx): Promise<boolean> {
    const bot = c.bot, o = c.o, goal = c.goal;
    bot.foodObj = P.SHARK; if (!(bot.healFrac > 0)) bot.healFrac = TROLL_FIGHT.eatFrac;
    bot.trollPick = (opts: string[]) => trollDialogPick(opts, { wantBoots: c.wantBoots && bot.countOf(P.CLIMBING_BOOTS) === 0 && !bot.isWorn?.(P.CLIMBING_BOOTS), claim: goal === 'claim' || c.k.lb >= TROLL_STAGE.COMPLETE || journal(bot) === 'COMPLETE' });
    if (!(bot instanceof TrollQuestBot)) {
        // a plain LeanBot has no label-wait hook: a static policy is the best it can do
        bot.dialogPolicy = [/^How goes your fight with the trolls\?/, /^Is there anything I can do to help\?/, /^I'll get Godric back!/, /^Can I have another law talisman\?/, /^I'll be going now\./, /^Nothing, thanks/].map(match => ({ match }));
    }
    bot.travelEnabled = false; bot.arrived = true;
    if (journal(bot) === 'COMPLETE') exact(c.k, TROLL_STAGE.COMPLETE);
    else if (journal(bot) === 'NOT_STARTED') cap(c.k, TROLL_STAGE.NOT_STARTED);
    let failures = 0, last = '';
    bot.trollFail = '';
    while (!stopped(c)) {
        observe(c); guardTick(c);
        if (c.abort) break;
        if (dialogOpen(bot)) { await tick(c); continue; }
        const ob = obs(c);
        const act = decideTroll(ob, c.k, goal);
        const name = act.kind === 'transition' ? act.t.id : act.kind;
        bot.trollStage = name;
        if (name !== last) { log(c, `-> ${name} @ (${ob.pos.x},${ob.pos.z},L${ob.pos.level}) region=${ob.region} stage=[${c.k.lb},${c.k.ub}] journal=${ob.journal}`); last = name; }
        if (o.guard) { const why = trollGuardCheck(o.guard, { pos: ob.pos, region: ob.region, food: ob.food, hp: bot.hp ?? -1, maxHp: bot.maxHp ?? -1 }, name); if (why) { c.abort = why; break; } }
        let ok = true;
        switch (act.kind) {
            case 'done': log(c, `DONE — law talisman x${ob.lawTalisman} @ (${ob.pos.x},${ob.pos.z})`); return true;
            case 'fail': log(c, `FAIL — ${act.why}`); bot.trollFail = `FAIL: ${act.why}`; return false;
            case 'transition': {
                await ensureRetaliateOff(c, act.t.id);
                const r = await runTransition(c, act.t);
                ok = r !== 'fail';
                if (r === 'fail' && !c.abort) {
                    const n = (c.transFails.get(act.t.id) ?? 0) + 1; c.transFails.set(act.t.id, n);
                    if (n >= TROLL_TRANSITION_FAILS) { c.abort = `STAND_FAIL: ${act.t.id} could not reach its stand (${act.t.stand.x},${act.t.stand.z}) ${n} times, last at (${pos(bot).x},${pos(bot).z},L${pos(bot).level})${c.stall ? ` (last ${c.stall})` : ''}`; break; }
                    if (act.t.id === 'DP_UP' && o.guard?.stallTicks && inTrollCampDanger(pos(bot))) await stepBack(c, n);
                }
                await tick(c);   // never spin: a transition that is 'already landed' returns without awaiting a tick
                if (r === 'refused') {
                    const n = (c.refusals.get(act.t.id) ?? 0) + 1; c.refusals.set(act.t.id, n);
                    if (n >= 6) { log(c, `FAIL — ${act.t.id} refused ${n} times`); return false; }
                }
                break;
            }
            case 'talkDenulth': {
                const before = c.k.oracleDone;
                ok = await talkTo(c, P.DENULTH, TROLL_NPC_AT.DENULTH);
                if (!c.k.oracleDone && ok && !before && journal(bot) === 'IN_PROGRESS') { raise(c.k, TROLL_STAGE.STARTED); c.k.oracleDone = true; log(c, 'Denulth: no stage line recognised — journal is yellow, assuming started'); }
                break;
            }
            case 'buyBoots': {
                // TROLL_BOOTS_SESSION_T: a bounded failure, not 3 attempts x 6 x ~850 t
                const cap = Number(process.env.TROLL_BOOTS_SESSION_T ?? 1000);
                if (cap > 0 && (bot.trollBootsSpent ?? 0) > cap) { log(c, `FAIL — buyBoots spent ${bot.trollBootsSpent} t in this driver session (cap ${cap} t), at ${ob.pos.x},${ob.pos.z}`); return false; }
                ok = await doBuyBoots(c); break;
            }
            case 'wearBoots': ok = await doWearBoots(c); break;
            case 'fightDad': ok = await doFightDad(c); break;
            case 'getPrisonKey': ok = await doGetPrisonKey(c); break;
            case 'getCellKey': ok = await doGetCellKey(c); break;
            case 'freeGodric': ok = await doFreeGodric(c); break;
            case 'dunstanComplete': ok = await doDunstan(c, false); break;
            case 'dunstanClaim': ok = await doDunstan(c, true); break;
        }
        if (c.abort) break;
        if (!ok) { failures++; log(c, `${name} did not succeed (${failures})`); if (failures >= 6) { log(c, 'FAIL — too many failed actions'); bot.trollFail = `FAIL: ${name} failed ${failures} times in a row`; return false; } await tick(c); }
        else failures = 0;
    }
    if (c.abort) { bot.trollFail = c.abort; log(c, `FAIL — ${c.abort}`); return false; }
    log(c, `stopped/timed out at ${bot.trollStage}`);
    return false;
}
/** a transition whose stand tile cannot be reached this many times in one driver run is a named failure */
export const TROLL_TRANSITION_FAILS = Number(process.env.TROLL_TRANSITION_FAILS ?? 4);

/** Drive Troll Stronghold from "Death Plateau complete" to "law talisman in the pack". Resumable from any point. */
export async function driveTrollStronghold(bot: any, opts: TrollDriveOpts): Promise<boolean> {
    return runTroll(bot, opts, 'quest');
}

/**
 * After completion: walk to Dunstan and take "Can I have another law talisman?" (offered only when the account holds
 * NONE anywhere, bank included — death_smithy.rs2:87). Resolves true once a law talisman is in the pack.
 */
export async function descendToSouth(bot: any, opts: TrollDriveOpts): Promise<boolean> {
    return runTroll(bot, opts, 'descend');
}
export async function requestLawTalisman(bot: any, opts: TrollDriveOpts): Promise<boolean> {
    return runTroll(bot, opts, 'claim');
}

/** @internal test hooks */
export const __troll = { runTransition, walkTo, ensureRetaliateOff, talkTo, fight, loot, doGetPrisonKey, doGetCellKey, doFreeGodric, doDunstan, observe, obs,
    makeCtx, guardTick, stepBack };
