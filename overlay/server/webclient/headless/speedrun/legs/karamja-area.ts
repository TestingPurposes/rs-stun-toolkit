// The Karamja island surface (level-0 coords, no level check), shared by c1-lib whereAmI (dungeon exit / toMainland),
//
// Built from the map squares (server/content/maps/mX_Z.jm2, X = x>>6, Z = z>>6; water = overlay o6 = flo 5 'water'):
//   Karamja = m42..46 x m45..49, plus m42_50 / m43_50 / m44_50 (the Brimhaven north peninsula up to z 3247, the north
//   coast, Crandor's south half). m45_50 + m46_50 are Rimmington / the Asgarnian coast and are left out.
// Two mainland bits reach into the squares and are cut by the strait between them:
//   - Rimmington's south coast in m45_49/m46_49 (z 3184-3199, x >= 2935): Karamja's north coast east of x 2880 ends at z 3182.
//   - Mudskipper Point (m46_48/m46_49, x >= 2984, z >= 3133): Karamja's east coast north of z 3128 ends at x 2949 (Musa Point).
// Flood fill over the jm2 land: the Karamja component (seed 2860,3059; 34,800 tiles) is all inside, the
// Rimmington/Port Sarim component (seed 2960,3222) all outside; the shipyard (x <= 2987, z 2951-3075) stays inside.
// The old box (x 2740-3010 / 2740-2970, z 2870-3240) also covered Rimmington (sim kpon1 a bot parked there was
// shipped round to Ardougne) and missed the Brimhaven peninsula west of x 2740.
export const KARAMJA_SQUARES: readonly string[] = [
    ...[42, 43, 44, 45, 46].flatMap(mx => [45, 46, 47, 48, 49].map(mz => `${mx}_${mz}`)),
    '42_50', '43_50', '44_50',
];
const SQ = new Set(KARAMJA_SQUARES);

export function onKaramjaIsland(t: { x: number; z: number }): boolean {
    if (!SQ.has(`${t.x >> 6}_${t.z >> 6}`)) return false;
    if (t.x >= 2880 && t.z >= 3184) return false;   // Rimmington's south coast
    if (t.x >= 2960 && t.z >= 3128) return false;   // Mudskipper Point / the Port Sarim coast
    return true;
}
