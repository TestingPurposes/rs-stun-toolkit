// WILDERNESS LEVEL BY TILE, rev 289. The engine's own definition: content
// area_wilderness/scripts/wilderness_levels.rs2 [proc,wilderness_level] over configs/wilderness_zones.dbrow:
//   main wilderness  0_46_55_0_0 .. 3_52_99_63_63   = x 2944..3391, z 3520..6399, ANY plane (0-3)
//   edgeville dungeon 0_46_155_0_0 .. 0_52_199_63_63 = x 2944..3391, z 9920..12799, plane 0 only
//   level = (z - zone south edge) / 8 + 1, else 0.
// Everything else is level 0: Ardougne, every other dungeon / underground area (z >= 6400 outside the Edgeville range,
export function wildLevelAt(t: { x: number; z: number; level?: number } | null | undefined, plane?: number): number {
    if (!t || t.x < 2944 || t.x > 3391) return 0;
    const lv = plane ?? t.level ?? 0;
    if (t.z >= 3520 && t.z <= 6399) return Math.floor((t.z - 3520) / 8) + 1;
    if (lv === 0 && t.z >= 9920 && t.z <= 12799) return Math.floor((t.z - 9920) / 8) + 1;
    return 0;
}
