// dp-lost-boots.ts - pure planner for q-death-plateau.ts phase 6 lost climbing boots.
// Kept apart so the unit test does not import the engine-bound module.
/** deathplat-lost-boots: what phase 6 does when the pack holds no death_climbingboots (LIVE: neither pack
 *  nor bank; Tenzing gives one pair, Dunstan needs it + an iron bar IN THE PACK). Tenzing re-issues a pair only at map stage
 *  ^death_given_cert and only when ~obj_gettotal (inv + bank + worn) of climbing AND spiked boots is 0 (death_sherpa.rs2:110-120):
 *  - 'bank'   the last bank view shows a pair: he would not re-issue (resumePull should have pulled it): fail, say so
 *  - 'full'   no slot for his inv_add
 *  - 'cert'   the certificate is still held (stage ^death_got_entrancecert: Tenzing only asks "Has Dunstan added spikes yet?"):
 *             give it to Dunstan first (death_smithy.rs2:37-45 -> ^death_given_cert), then Tenzing
 *  - 'tenzing' straight to Tenzing. 'none' = boots held or kill switch DP_LOST_BOOTS=0 (old behaviour). Pure. */
export type LostBootsPlan = 'none' | 'bank' | 'full' | 'cert' | 'tenzing';
export function lostBootsPlan(s: { boots: number; banked: number; cert: boolean; free: number; off?: boolean }): LostBootsPlan {
    if (s.off || s.boots > 0) return 'none';
    if (s.banked > 0) return 'bank';
    // the certificate leaves the pack at Dunstan before Tenzing's inv_add, so it frees the slot it needs
    if (s.free < 1 && !s.cert) return 'full';
    return s.cert ? 'cert' : 'tenzing';
}
