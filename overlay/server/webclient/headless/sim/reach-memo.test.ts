import { test, expect, describe } from 'bun:test';
import { ReachMemo } from '../plan-guard.js';

describe('ReachMemo', () => {
    const T = { level: 0, x: 2697, z: 3207 };
    const caps = { coins: 900, items: [995, 385], stats: { agility: 1 } };
    test('a repeat of the same (target, caps) is not searched again', () => {
        let now = 0, calls = 0; const m = new ReachMemo(600_000, 100, () => now);
        expect(m.get(T, caps, () => { calls++; return true; })).toBe(true);
        expect(m.get({ ...T }, { stats: { agility: 1 }, items: [385, 995], coins: 900 }, () => { calls++; return false; })).toBe(true);
        expect(calls).toBe(1); expect(m.hits).toBe(1); expect(m.misses).toBe(1);
    });
    test('a different target or different caps is a new question; unreachable answers are remembered too', () => {
        let calls = 0; const m = new ReachMemo(600_000, 100, () => 0);
        m.get(T, caps, () => { calls++; return false; });
        expect(m.get(T, caps, () => { calls++; return true; })).toBe(false);
        m.get({ ...T, x: 2698 }, caps, () => { calls++; return true; });
        m.get(T, { ...caps, coins: 30 }, () => { calls++; return true; });
        expect(calls).toBe(3);
    });
    test('TTL expiry searches again; TTL 0 = off', () => {
        let now = 0, calls = 0; const m = new ReachMemo(1_000, 100, () => now);
        m.get(T, caps, () => { calls++; return true; }); now = 1_000; m.get(T, caps, () => { calls++; return true; });
        expect(calls).toBe(2);
        const off = new ReachMemo(0); let c2 = 0; off.get(T, caps, () => { c2++; return true; }); off.get(T, caps, () => { c2++; return true; });
        expect(c2).toBe(2); expect(off.size).toBe(0);
    });
    test('a throwing search is not remembered (the caller falls back to the table)', () => {
        let calls = 0; const m = new ReachMemo(600_000, 100, () => 0);
        expect(() => m.get(T, caps, () => { calls++; throw new Error('nav'); })).toThrow();
        m.get(T, caps, () => { calls++; return true; });
        expect(calls).toBe(2); expect(m.size).toBe(1);
    });
    test('the memo is bounded', () => {
        const m = new ReachMemo(600_000, 3, () => 0);
        for (let i = 0; i < 5; i++) m.get({ ...T, x: i }, caps, () => true);
        expect(m.size).toBeLessThanOrEqual(3);
    });
    test('take() reports hits/misses/size for the loop line and resets the counters', () => {
        const m = new ReachMemo(600_000, 100, () => 0);
        m.get(T, caps, () => true); m.get(T, caps, () => true);
        expect(m.take()).toBe('reachMemo=1/1/1'); expect(m.take()).toBe('reachMemo=0/0/1');
    });
});
