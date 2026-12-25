// NPC OP WIRE: LeanBot.opNpc(index, op) must put the REAL OPNPC<op> on the wire for ops 1..5.
// Before this, sendOpNpc mapped every op >= 3 to OPNPC3 (a slayer master's Trade is op4, Aubury's Teleport op4). The test reads the bytes with the engine's
// ClientActionParser (the same ISAAC-ciphered stream the engine reads), so a wrong opcode shows up as the wrong op.
import { describe, test, expect } from 'bun:test';
import { SimHarness } from './harness.js';
import { SimWorld, openField } from './world.js';
import { LeanBot } from '../leanbot.js';
import { ClientProt } from '#/io/ClientProt.js';

const START = { x: 3222, z: 3222 };

async function boot() {
    const world = new SimWorld(START.x, START.z, openField());
    const bot = new LeanBot();
    bot.quiet = true;
    const h = new SimHarness(bot as never, world);
    await h.start({ inv: [], stats: [] });
    await h.tick();
    return { world, bot, h };
}

describe('LeanBot npc op -> OPNPC<op> on the wire', () => {
    test('opcodes match the engine ClientGameProt table (OPNPC4 = 30, OPNPC5 = 247)', () => {
        expect([ClientProt.OPNPC1, ClientProt.OPNPC2, ClientProt.OPNPC3, ClientProt.OPNPC4, ClientProt.OPNPC5]).toEqual([252, 21, 178, 30, 247]);
    });

    test('ops 1..5 each arrive as themselves (op 4/5 no longer collapse to 3)', async () => {
        const { bot, h } = await boot();
        const seen: Array<{ op: number; index: number }> = [];
        for (const op of [1, 2, 3, 4, 5]) {
            const index = 100 + op;
            bot.opNpc(index, op);
            const r = await h.tick();
            for (const a of r.actions) if (a.type === 'opnpc' && a.index === index) seen.push({ op: a.op, index: a.index });
        }
        expect(seen).toEqual([1, 2, 3, 4, 5].map(op => ({ op, index: 100 + op })));
        await h.stop();
    });

    test('out-of-range ops keep the old OPNPC3 fallback (0 from a findIndex miss, 6)', async () => {
        const { bot, h } = await boot();
        const seen: number[] = [];
        for (const [op, index] of [[0, 200], [6, 201]] as const) {
            bot.opNpc(index, op);
            const r = await h.tick();
            for (const a of r.actions) if (a.type === 'opnpc' && a.index === index) seen.push(a.op);
        }
        expect(seen).toEqual([3, 3]);
        await h.stop();
    });
});
