// the exit portal of an instanced interior (rune altars), from the loc scene
import * as locScene from './loc-scene.js';

/** Nearest usable portal (op Use/Enter/Exit) inside an instanced interior, from the loc scene; null if none/unready. */
export function nearestInteriorPortal(x: number, z: number): { x: number; z: number; loc: number; op: number } | null {
    try {
        if (!locScene.isReady()) return null;
        const ps = locScene.getNearbyLocs(x, z, 0, 60).filter(l => /portal/i.test(l.name))
            .map(l => ({ l, op: l.optionsWithIndex.find(o => /^(use|enter|exit)$/i.test(o.text.trim())) }))
            .filter(q => !!q.op).sort((a, b) => a.l.distance - b.l.distance);
        return ps.length ? { x: ps[0]!.l.x, z: ps[0]!.l.z, loc: ps[0]!.l.id, op: ps[0]!.op!.opIndex } : null;
    } catch { return null; }
}
