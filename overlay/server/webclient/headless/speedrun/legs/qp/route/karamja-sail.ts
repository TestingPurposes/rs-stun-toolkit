// without a glory the way onto Karamja is the ship
import { onKaramjaIsland } from '../../karamja-area.js';
type T = { x: number; z: number; level?: number };

/** pure: noglory.ts glory hop to Karamja (SR_NO_GLORY=1) -> sail Port Sarim -> Musa Point instead of failing (NG_KARAMJA_SAIL=0
 *  reverts to the planner-only hop, which has no way onto the island). LIVE: a long run pirate
 *  leg: "[noglory] glory hop to karamja replaced by 'none' 0 t (est Infinity) ok=false at (3048,3251)" (Port Sarim docks). */
export function noGloryKaramjaSail(dest: string, at: T, env: Record<string, string | undefined> = process.env): boolean {
    return dest === 'karamja' && env.NG_KARAMJA_SAIL !== '0' && (at.level ?? 0) === 0 && at.z < 6400 && !onKaramjaIsland(at);
}
