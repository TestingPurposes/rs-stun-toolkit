// speedrun/late-objs.ts - obj names younger than this tree's content/pack/obj.pack (upstream, Creature of Fenkenstrain). The route
// runner protects quest items by NAME: without these a restart mid-quest banked the body parts and the brush (sim flh3). A tree that knows
// the id or the name keeps its own entry.
const NAMES = ['fenk_star_amulet', 'fenk_mausoleum_key', 'fenk_tower_key', 'fenk_shed_key', 'fenk_marble_amulet', 'fenk_obsidian_amulet', 'fenk_cane', 'fenk_brush0', 'fenk_brush1', 'fenk_brush2',
    'fenk_brush3', 'fenk_torso', 'fenk_arms', 'fenk_legs', 'fenk_head_empty', 'fenk_head_full', 'fenk_brain', 'fenk_lightning_mould', 'fenk_conductor', 'ring_of_charos'];
export function lateObjs<P extends { byName: Map<string, number>; byId: Map<number, string> }>(p: P): P {
    NAMES.forEach((name, i) => { const id = 4183 + i; if (!p.byName.has(name) && !p.byId.has(id)) { p.byName.set(name, id); p.byId.set(id, name); } });
    return p;
}
