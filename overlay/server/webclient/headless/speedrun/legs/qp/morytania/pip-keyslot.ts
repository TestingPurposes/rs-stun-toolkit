// pip-keyslot.ts - pure helper for q-priest-in-peril.ts (no engine imports: unit-tested without an engine).
/** pip-key-slot ('golden key pickup at 3417,3486'): the kit is 27 slots + the key slot,
 *  and one more held item fills it. At the temple, with a full pack and no key yet, the module drops ONE rune stack it can spare there:
 *  Varrock Teleport 1 is already cast, so first a stack PiP never casts with (the SR_NO_GLORY reserve's water/earth/...: the next
 *  route prep withdraws the reserve again), then fire, air, law (only Varrock Teleport 2 needs them; without it the module walks
 *  out). Never essence (Drezel's 50 must fit the restock), the bucket (murky water), a key or a weapon.
 *  null = nothing spare (the pickup fails as before). PIP_KEY_SLOT=0 reverts. */
export function keySlotDrop(held: Array<{ name: string; count: number }>): string | null {
    const runes = held.filter(h => /^[a-z]+rune$/.test(h.name) && h.name !== 'blankrune' && h.count > 0);
    const tele = ['firerune', 'airrune', 'lawrune'];
    const other = runes.filter(r => !tele.includes(r.name)).sort((a, b) => a.count - b.count);
    if (other.length) return other[0]!.name;
    for (const t of tele) if (runes.some(r => r.name === t)) return t;
    return null;
}
