// SIDE-WINDOW GUARD — upstream (live after the redeploy): while a SIDE modal is open (bank, shop, trade,
// duel, GE) the engine's isComponentVisible() hides every TAB component, so OPHELD*/OP*U/OP*T on inventory 3214, spell
// coms, prayer/combat/run buttons and LOGOUT 2458 are dropped SILENTLY. CLOSE_MODAL is applied after that tick's packets,
// so the op must go out one tick AFTER the close. These tests drive the REAL LeanBot.run() decode loop (SimHarness) and
// assert the wire: close first, op only after IF_CLOSE; window components (bank/shop/trade) untouched.
import { describe, test, expect, afterEach } from 'bun:test';
import { ClientProt } from '#/io/ClientProt.js';
import { SimWorld, openField } from './world.ts';
import { SimHarness } from './harness.ts';
import { LeanBot } from '../leanbot.ts';
import { SideModalGuard, isTabComponent } from '../side-modal-guard.ts';
import type { ClientAction } from './protocol.ts';

const BANK_MAIN = 5292, BANK_SIDE = 2005, BANK_SIDE_INV = 2006, BANK_MAIN_INV = 5382;
const SHOP = 3824, SHOP_SIDE = 3822, SHOP_SIDE_INV = 3823;
const TRADEMAIN = 3323, TRADESIDE = 3321, TRADESIDE_INV = 3322;
const SHARK = 385;

describe('tab component table (interface.pack)', () => {
    test('tab coms: inventory 3214, logout 2458, worn items 1688, high alch 1178, prayer, run toggle', () => {
        for (const c of [3214, 3213, 2458, 1688, 1178, 5609, 1151]) expect(isTabComponent(c)).toBe(true);
    });
    test('window coms are NOT tab coms (bank, shop, trade inventories and roots)', () => {
        for (const c of [BANK_SIDE_INV, BANK_SIDE, BANK_MAIN, BANK_MAIN_INV, 5293, SHOP, SHOP_SIDE, SHOP_SIDE_INV, TRADEMAIN, TRADESIDE, TRADESIDE_INV, 3443, 4882])
            expect(isTabComponent(c)).toBe(false);
    });
});

describe('SideModalGuard (unit)', () => {
    function mk() {
        let t = 100; const closes: number[] = []; const logs: string[] = [];
        const g = new SideModalGuard({ sendClose: () => closes.push(t), tick: () => t, log: l => logs.push(l) });
        return { g, closes, logs, step: (n = 1) => { t += n; g.onTick(); }, now: () => t };
    }
    test('no side window: sent at once, no close, nothing queued', () => {
        const { g, closes } = mk(); const sent: boolean[] = [];
        expect(g.gate(3214, late => sent.push(late), 'eat')).toBe('now');
        expect(sent).toEqual([false]); expect(closes).toEqual([]); expect(g.pending()).toBe(0);
    });
    test('bank open: one CLOSE for several tab ops, released in order on IF_CLOSE with late=true', () => {
        const { g, closes, step } = mk(); const sent: string[] = [];
        g.onOpenSide(BANK_MAIN);
        expect(g.gate(3214, l => sent.push(`eat:${l}`), 'eat')).toBe('deferred');
        expect(g.gate(2458, l => sent.push(`logout:${l}`), 'logout', { key: 'logout' })).toBe('deferred');
        expect(g.gate(2458, l => sent.push(`logout2:${l}`), 'logout', { key: 'logout' })).toBe('deferred');   // re-press replaces
        expect(closes.length).toBe(1);
        expect(g.gate(BANK_SIDE_INV, l => sent.push(`deposit:${l}`), 'deposit')).toBe('now');   // window op: straight out
        step(); expect(sent).toEqual(['deposit:false']);   // still open: held
        g.onClose(); step();
        expect(sent).toEqual(['deposit:false', 'eat:true', 'logout2:true']);
        expect(g.pending()).toBe(0);
    });
    test('stale open flag (no IF_CLOSE after STALE_TICKS): released anyway', () => {
        const { g, step } = mk(); const sent: boolean[] = [];
        g.onOpenSide(SHOP);
        g.gate(3214, l => sent.push(l), 'eat');
        step(SideModalGuard.STALE_TICKS - 1); expect(sent).toEqual([]);
        step(1); expect(sent).toEqual([true]); expect(g.staleReleases).toBe(1); expect(g.open).toBe(false);
    });
    test('trade window: NOT closed for an eat (closing declines the trade); held op expires after HOLD_TTL', () => {
        const { g, closes, step } = mk(); const sent: boolean[] = [];
        g.onOpenSide(TRADEMAIN);
        g.gate(3214, l => sent.push(l), 'eat');
        expect(closes).toEqual([]);
        step(SideModalGuard.HOLD_TTL + 1);
        expect(sent).toEqual([]); expect(g.pending()).toBe(0); expect(g.expired).toBe(1);
    });
    test('trade window + logout (force): closed', () => {
        const { g, closes } = mk();
        g.onOpenSide(TRADEMAIN);
        g.gate(2458, () => {}, 'logout', { key: 'logout', force: true });
        expect(closes.length).toBe(1);
    });
});

// ---- the real decode loop ----------------------------------------------------------------------------------
let h: SimHarness | null = null;
afterEach(async () => { await h?.stop(); h = null; });

async function boot(): Promise<{ b: LeanBot; h: SimHarness }> {
    const world = new SimWorld(3185, 3436, openField());
    const b = new LeanBot();
    b.quiet = true;
    (b as unknown as { brain: () => void }).brain = () => {};   // only the guard writes: the test owns every op
    h = new SimHarness(b as never, world);
    await h.start({ inv: [{ id: SHARK, count: 1 }, { id: 995, count: 100 }] });
    await h.run(2);
    return { b, h };
}
const kinds = (a: ClientAction[]) => a.filter(x => x.type !== 'notimeout').map(x => x.type);

describe('LeanBot wire (SimHarness): close one tick before the tab op', () => {
    test('no window: eat goes out the same tick, no CLOSE_MODAL (zero-cost path)', async () => {
        const { b, h } = await boot();
        b.opHeld1(SHARK, 0);
        const r = await h.tick();
        expect(kinds(r.actions)).toEqual(['opheld']);
    });

    test('eat from an open shop: CLOSE_MODAL first, OPHELD1 only after IF_CLOSE (never in the same tick)', async () => {
        const { b, h } = await boot();
        h.queueOpenMainSide(SHOP, SHOP_SIDE); await h.tick();
        expect(b.sideGuard.open).toBe(true);
        b.opHeld1(SHARK, 0);
        const t1 = await h.tick();
        expect(kinds(t1.actions)).toEqual(['closemodal']);
        h.queueIfClose();   // the engine's closeModal() answer
        const t2 = await h.tick();
        const eat = t2.actions.find(a => a.type === 'opheld') as Extract<ClientAction, { type: 'opheld' }> | undefined;
        expect(eat).toBeDefined();
        expect(eat!.op).toBe(ClientProt.OPHELD1); expect(eat!.obj).toBe(SHARK); expect(eat!.slot).toBe(0); expect(eat!.com).toBe(3214);
        expect(kinds(t2.actions)).not.toContain('closemodal');
    });

    test('logout from an open bank: CLOSE_MODAL, then IF_BUTTON 2458 after IF_CLOSE; re-presses do not stack', async () => {
        const { b, h } = await boot();
        h.queueOpenMainSide(BANK_MAIN, BANK_SIDE); await h.tick();
        b.pressLogout(); b.pressLogout();
        const t1 = await h.tick();
        expect(kinds(t1.actions)).toEqual(['closemodal']);
        h.queueIfClose();
        const t2 = await h.tick();
        expect(t2.actions.filter(a => a.type === 'ifbutton' && a.com === 2458).length).toBe(1);
    });

    test('bank deposit / withdraw / shop buy / trade offer+accept: window coms go out at once, nothing closed', async () => {
        const { b, h } = await boot();
        h.queueOpenMainSide(BANK_MAIN, BANK_SIDE); await h.tick();
        b.invButton(1, SHARK, 0, BANK_SIDE_INV);          // deposit-1
        b.invButton(1, 995, 0, BANK_MAIN_INV);            // withdraw-1
        let r = await h.tick();
        expect(kinds(r.actions)).toEqual(['invbutton', 'invbutton']);
        h.queueOpenMainSide(SHOP, SHOP_SIDE); await h.tick();
        b.invButton(2, 1925, 0, 3900);                    // shop buy (shop_template:inv)
        r = await h.tick();
        expect(kinds(r.actions)).toEqual(['invbutton']);
        h.queueOpenMainSide(TRADEMAIN, TRADESIDE); await h.tick();
        b.invButton(4, 995, 1, TRADESIDE_INV);            // offer
        b.ifButton(3420);                                 // trademain accept
        r = await h.tick();
        expect(kinds(r.actions)).toEqual(['invbutton', 'ifbutton']);
        expect(b.sideGuard.fired).toBe(0);
    });

    test('IF_BUTTON 2458 from any caller (hs-* scripts) is a forced logout press: closes even a trade window', async () => {
        const { b, h } = await boot();
        h.queueOpenMainSide(TRADEMAIN, TRADESIDE); await h.tick();
        b.ifButton(2458);
        const t1 = await h.tick();
        expect(kinds(t1.actions)).toEqual(['closemodal']);
        h.queueIfClose();
        const t2 = await h.tick();
        expect(t2.actions.filter(a => a.type === 'ifbutton' && a.com === 2458).length).toBe(1);
    });

    test('wield while a trade is open: held, the trade window is NOT closed', async () => {
        const { b, h } = await boot();
        h.queueOpenMainSide(TRADEMAIN, TRADESIDE); await h.tick();
        b.opHeld2(SHARK, 0);
        const r = await h.tick();
        expect(kinds(r.actions)).toEqual([]);
        expect(b.sideGuard.pending()).toBe(1);
    });
});
