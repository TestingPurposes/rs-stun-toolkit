// cd server/webclient && bun test headless/sim/inv-partial-grow.test.ts
// A partial inventory update past the end of the last full one (= a new kind of item banked) must be kept, not dropped.
import { describe, expect, test } from 'bun:test';
import { LeanBot } from '../leanbot.ts';
const BANK = 5382, CAPE = 1052;
/** a bank as the full update leaves it: exactly as long as its last used slot */
function bank(types: number) { const b = new LeanBot() as any, inv = b.ensureInv(BANK, types); for (let i = 0; i < types; i++) { inv.ids[i] = 2000 + i; inv.counts[i] = 5; } return b; }
const count = (b: any, id: number) => { const v = b.invs.get(BANK); let n = 0; for (let i = 0; i < v.ids.length; i++) if (v.ids[i] === id) n += v.counts[i]; return n; };
describe('partial inventory update', () => {
    test('a new item in the slot after the last one of an 80-type bank is seen at once; the rest stays', () => {
        const b = bank(80); expect(b.invs.get(BANK).ids.length).toBe(80); b.setInvSlot(BANK, 80, CAPE, 1);
        expect(count(b, CAPE)).toBe(1); expect(count(b, 2000)).toBe(5); expect(count(b, 2079)).toBe(5);
        b.setInvSlot(BANK, 81, 995, 684); expect(count(b, 995)).toBe(684); expect(count(b, CAPE)).toBe(1);
    });
    test('a known slot changes in place; a nonsense slot is ignored', () => { const b = bank(80), v = b.invs.get(BANK); b.setInvSlot(BANK, 3, 2003, 9); expect(count(b, 2003)).toBe(9); b.setInvSlot(BANK, -1, 1, 1); b.setInvSlot(BANK, 60000, 1, 1); expect(b.invs.get(BANK)).toBe(v); });
});
