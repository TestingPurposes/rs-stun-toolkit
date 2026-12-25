// realm-host.ts: which server the client talks to.
//
// The public demo runs at DEMO_HOST; its old name (LEGACY_DEMO_HOSTS) is the same world and still works. A process that
// carries a test or sim marker may only contact a local host (assertHostAllowed below).
export const DEMO_HOST = 'rs-sdk.maxbittker.com';
export const LEGACY_DEMO_HOSTS: readonly string[] = ['rs-sdk-demo.fly.dev'];
export const DEMO_HOSTS: readonly string[] = [DEMO_HOST, ...LEGACY_DEMO_HOSTS];
/** strip scheme / path / trailing dot, lowercase: 'https://Rs-Sdk-Demo.fly.dev/status' -> 'rs-sdk-demo.fly.dev' */
function bareHost(h: string): string {
    let s = String(h).trim().toLowerCase();
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');   // https:// wss:// ...
    s = s.replace(/[/?#].*$/, '');                     // path / query
    s = s.replace(/\.$/, '');
    return s;
}

/** the current host for a host name: any demo alias -> DEMO_HOST; anything else unchanged (trimmed). Empty -> DEMO_HOST. */
export function canonHost(h?: string | null): string {
    if (h === undefined || h === null || String(h).trim() === '') return DEMO_HOST;
    const b = bareHost(h);
    if (DEMO_HOSTS.includes(b)) return DEMO_HOST;
    return String(h).trim();
}

/** https origin of the demo for HTTP endpoints (/interface, /hiscores, /crc, /status ...) */
export const DEMO_ORIGIN = `https://${DEMO_HOST}`;

// ---------------------------------------------------------------------------------------------------------------------
// LC_HOST is read once, when leanclient loads, and falls back to the public demo. So that a test never logs in there by
// accident: a process that carries a TEST/SIM marker may only reach a local host.
// ---------------------------------------------------------------------------------------------------------------------

/** host part only: strip scheme/path (bareHost), then the port ('[::1]:8888' -> '::1', 'localhost:' -> 'localhost') */
function hostOnly(h: string): string {
    let s = bareHost(h);
    const v6 = s.match(/^\[([^\]]*)\](?::\d*)?$/);
    if (v6) return v6[1]!;
    if ((s.match(/:/g) ?? []).length === 1) s = s.replace(/:\d*$/, '');   // one colon = host:port; more = bare IPv6
    return s.replace(/\.$/, '');
}

/** loopback / private-LAN / WSL-NAT host: localhost(.x), 127/8, ::1, 0.0.0.0, 10/8, 192.168/16, 172.16/12. Empty is NOT local. */
export function isLocalHost(h?: string | null): boolean {
    if (h === undefined || h === null || String(h).trim() === '') return false;
    const s = hostOnly(h);
    if (s === 'localhost' || s.endsWith('.localhost')) return true;
    if (s === '::1' || s === '0:0:0:0:0:0:0:1' || s === '0.0.0.0') return true;
    const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m) return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

type Env = Record<string, string | undefined>;
const on = (v: string | undefined) => v !== undefined && v !== '' && v !== '0' && v.toLowerCase() !== 'false';

/** the first TEST/SIM marker present, or null. Read at CALL time (a preload may set globalThis.__RS_TEST__ late). */
export function testMarker(env: Env = process.env, main: string | undefined = (globalThis as any).Bun?.main,
                           g: any = globalThis): string | null {
    if (env.NODE_ENV === 'test') return 'NODE_ENV=test';          // bun test sets this; spawned children inherit it
    if (env.BUN_ENV === 'test') return 'BUN_ENV=test';
    if (on(env.SIM_DET)) return 'SIM_DET';
    if (on(env.SIM_FAST)) return 'SIM_FAST';
    if (on(env.SIM_LOCKSTEP)) return 'SIM_LOCKSTEP';
    if (env.LC_LOCAL_ONLY === '1') return 'LC_LOCAL_ONLY=1';
    if (g && g.__RS_TEST__) return 'globalThis.__RS_TEST__';
    const m = String(main ?? '').replace(/\\/g, '/');
    if (m.includes('/sim/')) return `Bun.main under /sim/ (${m})`;
    if (m.includes('.test.')) return `Bun.main is a .test. file (${m})`;
    return null;
}

/**
 * Why `host` must NOT be contacted, or null when it may. Only a process with a test/sim marker is ever refused:
 *   - marker + non-local host                         -> refused
 *   - marker + host came from the DEMO_HOST fallback  -> refused (LC_HOST was unset when the client pinned its host)
 *   - LC_ALLOW_LIVE_IN_TEST=1 lifts both.  No marker -> always null (live runs unchanged).
 */
export function liveHostRefusal(host: string, fromFallback: boolean, env: Env = process.env,
                                main: string | undefined = (globalThis as any).Bun?.main, g: any = globalThis): string | null {
    const marker = testMarker(env, main, g);
    if (!marker) return null;
    if (env.LC_ALLOW_LIVE_IN_TEST === '1') return null;
    const why = fromFallback ? `its host came from the DEMO_HOST fallback (LC_HOST was unset when leanclient loaded)`
        : !isLocalHost(host) ? `the host is not local` : null;
    if (!why) return null;
    return `LIVE-HOST GUARD: refusing to contact ${host} from a test/sim process (${marker}): ${why}. `
        + `LC_HOST now=${env.LC_HOST === undefined ? '(unset)' : JSON.stringify(env.LC_HOST)}. `
        + `Set LC_HOST to a local engine BEFORE importing leanclient, or LC_ALLOW_LIVE_IN_TEST=1 if you really mean live.`;
}

/** throw liveHostRefusal's message. */
export function assertHostAllowed(host: string, fromFallback: boolean, env: Env = process.env,
                                  main: string | undefined = (globalThis as any).Bun?.main, g: any = globalThis): void {
    const r = liveHostRefusal(host, fromFallback, env, main, g);
    if (r) throw new Error(r);
}
