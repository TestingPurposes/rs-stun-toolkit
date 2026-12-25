// Child process for live-host-guard.test.ts (leanclient pins its host at import, so each case needs a fresh process).
// SAFETY FIRST: fetch and ClientStream.openSocket are replaced by recorders that THROW before leanclient is imported, so
// even a broken guard cannot reach any realm from this probe.
// Env in: CASE=login|cheat, RESULT=<json out path>. LC_HOST / markers are set by the parent.
import ClientStream from '#/io/ClientStream.js';
import { writeFileSync } from 'fs';

const calls = { fetch: [] as string[], socket: [] as string[] };
(globalThis as any).fetch = async (u: any) => { calls.fetch.push(String(u)); throw new Error('STUB fetch (probe never touches the network)'); };
(ClientStream as any).openSocket = async (host: string) => { calls.socket.push(String(host)); throw new Error('STUB openSocket (probe never touches the network)'); };

const out: Record<string, unknown> = { calls };
if (process.env.CASE === 'cheat') {
    const { LeanBot } = await import('../leanbot.ts') as any;
    const bot = new LeanBot();
    const bytes: unknown[] = [];
    bot.out = { p1Enc: (x: number) => bytes.push(['p1Enc', x]), p1: (x: number) => bytes.push(['p1', x]), pjstr: (s: string) => bytes.push(['pjstr', s]) };
    const errs: string[] = [];
    const origErr = console.error;
    console.error = (...a: unknown[]) => { errs.push(a.join(' ')); };
    bot.sendCheat('give coins 1000'); bot.sendCheat('::give coins 2000');
    console.error = origErr;
    out.bytes = bytes; out.errs = errs;
} else {
    const { LeanClient } = await import('../leanclient.js') as any;
    if (process.env.PRESET_CRC === '1') LeanClient.crcCache = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    try { await new LeanClient().login('guardprobe', 'x'); out.threw = null; }
    catch (e) { out.threw = (e as Error).message; }
}
writeFileSync(process.env.RESULT!, JSON.stringify(out));
process.exit(0);
