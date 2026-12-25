// cd server/webclient && bun test headless/sim/now-order.test.ts
// writeNow: overlapping calls for one path (callers that do not await) never mix bodies, and the last call wins.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { writeNow } from '../async-fs.js';

const dir = mkdtempSync(join(tmpdir(), 'now-order-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const body = (i: number) => JSON.stringify({ i, pad: 'x'.repeat(i % 2 ? 60_000 : 200 + i) });

test('unawaited pairs, long then short: every version on disk parses, the last one stays', async () => {
    const f = join(dir, 'state.json'); let bad = 0, reads = 0, on = true; writeFileSync(f, body(0));
    const watch = (async () => { while (on) { try { const t = readFileSync(f, 'utf8'); reads++; try { JSON.parse(t); } catch { bad++; } } catch { /* renamed right now */ } await new Promise(r => setTimeout(r, 0)); } })();
    for (let i = 1; i <= 200; i += 2) { const a = writeNow(f, body(i)), b = writeNow(f, body(i + 1)); await Promise.all([a, b]); expect(JSON.parse(readFileSync(f, 'utf8')).i).toBe(i + 1); }
    on = false; await watch; expect(reads).toBeGreaterThan(0); expect(bad).toBe(0); expect(readdirSync(dir)).toEqual(['state.json']);
}, 30_000);
test('a failed write does not hold up the next one', async () => {
    const f = join(dir, 'b.json'), a = writeNow(join(dir, 'state.json', 'no-dir', 'x'), '1').then(() => 'ok', () => 'failed'); expect(await a).toBe('failed');
    const g = join(dir, 'g'); const bad = writeNow(g, '1', { tmp: join(dir, 'missing', 't'), mkdir: false }).then(() => 'ok', () => 'failed'), good = writeNow(g, '2');
    await writeNow(f, '3'); expect(await bad).toBe('failed'); await good; expect(readFileSync(g, 'utf8')).toBe('2'); expect(readFileSync(f, 'utf8')).toBe('3');
}, 30_000);
