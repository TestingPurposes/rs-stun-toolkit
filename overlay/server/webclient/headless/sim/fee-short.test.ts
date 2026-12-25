// Saniboch's "I don't have the money" is chat text, so after 3 unanswered OPNPCs leanbot.ts mlStandStep hands over to the tree
// (karam_dungeon.rs2: unpaid = "You can't go in there without paying!") and the bot sat 150 t before a misleading park.
// Now a handover with pack coins < the row's req.coins is noted; the loc gets FEE_SHORT_TICKS (an earlier unspent payment
// still opens it), then mlDrive parks with "FEE UNPAID". The gate below is the pure part of that.
import { describe, test, expect } from 'bun:test';
import { LeanBot } from '../leanbot.ts';

describe('FEE SHORT park gate', () => {
    const N = LeanBot.FEE_SHORT_TICKS;
    test('no unpaid handover = never parks on this gate', () => {
        expect(LeanBot.feeShortPark(-1, 100, 100 + 10_000)).toBe(false);
    });
    test('parks only after FEE_SHORT_TICKS since the unpaid handover, well before the 150-tick CLIMB STALLED', () => {
        const climb = 100, short = climb + 36;   // 3 OPNPCs x 12 t
        expect(LeanBot.feeShortPark(short, climb, short + N)).toBe(false);
        expect(LeanBot.feeShortPark(short, climb, short + N + 1)).toBe(true);
        expect(short + N + 1 - climb).toBeLessThan(150);
    });
    test('a handover from an EARLIER climb does not park the next one', () => {
        expect(LeanBot.feeShortPark(136, 400, 1000)).toBe(false);
    });
});
