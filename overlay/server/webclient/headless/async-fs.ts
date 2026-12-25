// ASYNC FS: no synchronous disk I/O on the brain / packet / tick path.
//
// WHY: a slow or hanging drive blocks every SYNCHRONOUS fs call, and with it the tick.
// Bun's fs.promises / callback fs run on a thread pool, so an async op that hangs delays only that file, never the tick.
//
// OPT-IN (see "the switch" below: env MC_ASYNC_FS, else logs/async-fs.tune.json by tag, else OFF). On: the helpers below
// go async. Off: every helper is the old sync call, byte for byte (the helpers then only add a function call).
//
//   writeLatest(path, body)    status / telemetry / heartbeat / live files: a per-path coalescing writer. Only the NEWEST
//                              body per path is pending (last write wins), one op in flight per path, tmp + rename done
//                              async (atomic: true) or a plain write (atomic: false, the old non-atomic writers).
//   deleteLatest(path)         an unlink in the SAME per-path order (a write then a delete never lands reversed).
//   appendLine(path, text)     the jsonl event logs: an ordered per-path append queue, bounded (oldest lines dropped, counted).
//   rmwJson(path, fn)          read-modify-write of a small shared JSON (no lock, exactly like the old sync code), serialized
//                              per path inside this process; fire-and-forget or awaited.
//   AsyncPoll                  a file polled by an async stat (+ read on an mtime change); the caller keeps the memory copy.
//   installAsyncConsole()      console.* into a FILE stdout/stderr goes through an ordered async fd writer.
//
// The tick never awaits any of this. Freshness stays the DATA's own ts (heartbeat ts, feed hb), so a hung disk shows up
// as "stale feed", exactly like a dead writer did before.
//
// TEST SEAMS: setAfsGate (hold every async op, e.g. a 30 s "disk hang"), afsSettle (the lockstep sim waits for the ops of
// the last tick, except gated ones), afsStats; syncGuard + allowSync (a test mocks 'fs' to throw on a sync call while
// syncGuard.depth > 0; allowSync marks the few deliberate one-off reads, e.g. a table loaded once per process).
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { format } from 'node:util';

// ---- the switch: OPT-IN, decided once per process -------------------------------------------------------
//   (a) env MC_ASYNC_FS=0|1 if set (read live: tests flip it);
//   (b) logs/async-fs.tune.json, by process tag (MC_TAG): {"default": 0, "tags": {"my-tag": 1}, "console": {"default": 0, "tags": {...}}};
//   (c) else OFF (built-in).
// MC_ASYNC_CONSOLE resolves the same way (env, then the tune file's "console" block, then off). The tune file is read once,
// at the first decision (process start); a change applies at the next restart.
export type AfsSource = 'env' | 'tune tag' | 'tune default' | 'built-in';
let tagged: string | null = null;
const decisions = new Map<string, { on: boolean; src: AfsSource }>();
export const asyncFsTuneFile = (): string => process.env.ASYNC_FS_TUNE ?? `${import.meta.dir}/../../../logs/async-fs.tune.json`;
let tuneCache: { path: string; j: any } | null = null;
function tune(): any {
    const path = asyncFsTuneFile();
    if (tuneCache?.path !== path) {
        let j: any = null;
        try { j = JSON.parse(fs.readFileSync(path, 'utf8')); } catch { j = null; }   // once, at process start
        tuneCache = { path, j: j && typeof j === 'object' ? j : null };
    }
    return tuneCache.j;
}
function fromTune(block: any, tag: string): { on: boolean; src: AfsSource } | null {
    if (!block || typeof block !== 'object') return null;
    const t = block.tags && typeof block.tags === 'object' ? block.tags[tag] : undefined;
    if (tag && t !== undefined) return { on: Number(t) === 1 || t === true, src: 'tune tag' };
    if (block.default !== undefined) return { on: Number(block.default) === 1 || block.default === true, src: 'tune default' };
    return null;
}
function decide(kind: 'fs' | 'console', env: Record<string, string | undefined>): { on: boolean; src: AfsSource } {
    const v = env[kind === 'fs' ? 'MC_ASYNC_FS' : 'MC_ASYNC_CONSOLE'];
    if (v === '0' || v === '1') return { on: v === '1', src: 'env' };
    const tag = tagged ?? env.MC_TAG ?? '';
    const k = `${kind}|${tag}|${asyncFsTuneFile()}`;
    let d = decisions.get(k);
    if (!d) {
        const j = tune();
        const t = fromTune(kind === 'fs' ? j : j?.console, tag);
        d = t ?? { on: false, src: 'built-in' };
        decisions.set(k, d);
    }
    return d;
}
export const asyncFsOn = (env: Record<string, string | undefined> = process.env): boolean => decide('fs', env).on;
export const asyncConsoleOn = (env: Record<string, string | undefined> = process.env): boolean => decide('console', env).on;
export function asyncFsDecide(tag: string, env: Record<string, string | undefined> = process.env): string {
    tagged = tag;
    const f = decide('fs', env), c = decide('console', env);
    return `async-fs: ${f.on ? 'on' : 'off'} (source: ${f.src}${tag ? `, tag ${tag}` : ''}); console: ${c.on ? 'on' : 'off'} (source: ${c.src})`;
}
let processMode = false;
export function enableAsyncFsShard(on = true): void { processMode = on; }
export const asyncFsShard = (): boolean => processMode && asyncFsOn();

// ---- sync guard (tests) -------------------------------------------------------------------------------------------------
/** depth > 0 = inside a guarded section (a test wraps brain()); allow > 0 = a deliberate one-off sync read (allowSync) */
export const syncGuard: { depth: number; allow: number; violations: string[] } =
    ((globalThis as any).__mcSyncGuard ??= { depth: 0, allow: 0, violations: [] });
/** run a deliberate one-off sync fs op (a table / login read loaded once) without tripping the test guard */
export function allowSync<T>(f: () => T): T {
    syncGuard.allow++;
    try { return f(); } finally { syncGuard.allow--; }
}

// ---- sync watch: the guard AFTER INIT (every timer / interval / socket handler), prod counter + test throw ---------------------
// The brain-only guard (depth) never sees a sync read in a
// timer. ARMED = init is over: from then on EVERY unmarked sync fs call counts, whichever callback it runs in.
//                              the slow ones (>= 100 ms) go to a small ring, the one running now is `inFlight`, unmarked calls
//                              after arm are counted by op. The loop-health line names the sync op that spanned the worst lag.
//   installSyncWatch('throw')  (tests): an unmarked call while armed or inside brain() (depth) throws and is recorded.
// The wrapper replaces the sync functions of 'fs' / 'node:fs' for every module (bun mock.module, which also rebinds named
// imports already made). Off (not installed): nothing changes.
export const SYNC_FS_OPS = ['readFileSync', 'writeFileSync', 'renameSync', 'existsSync', 'statSync', 'lstatSync', 'appendFileSync', 'mkdirSync', 'openSync',
    'unlinkSync', 'readdirSync', 'closeSync', 'writeSync', 'readSync', 'fstatSync', 'fsyncSync', 'fdatasyncSync', 'copyFileSync', 'rmSync', 'rmdirSync',
    'accessSync', 'realpathSync', 'utimesSync', 'ftruncateSync', 'truncateSync', 'readlinkSync', 'opendirSync'];
export interface SyncOp { op: string; path: string; t0: number; ms: number; marked: boolean }
export const syncWatch = {
    mode: '' as '' | 'count' | 'throw', armed: false,
    calls: 0, unmarked: 0, byOp: new Map<string, number>(),
    inFlight: null as SyncOp | null, slow: [] as SyncOp[],
    /** CALL SITES of the unmarked calls (a per-minute total such as `sync=6077(readFileSync=4473,statSync=1342)`
     *  cannot say WHERE): op@file:line of the first frame outside this module, counted per
     *  window; the loop line prints the top 3 (`syncAt=`). MC_SYNC_SITES=0 = off (one stack capture per unmarked call). */
    sites: process.env.MC_SYNC_SITES !== '0', bySite: new Map<string, number>(),
};
const SITE_CAP = 256;
/** "readFileSync@hitters.ts:148" from the current stack (the first frame outside async-fs / fs) */
export function syncSiteOf(op: string, stack = new Error().stack ?? ''): string {
    for (const l of stack.split('\n').slice(1)) {
        const m = /([^\\/()\s]+\.[cm]?[tj]s):(\d+):\d+\)?\s*$/.exec(l.trim());
        if (!m || /^async-fs\.[tj]s$/.test(m[1]!) || /^node:/.test(l.trim().replace(/^at\s+/, ''))) continue;
        return `${op}@${m[1]}:${m[2]}`;
    }
    return `${op}@?`;
}
function noteSyncSite(op: string): void {
    const s = syncSiteOf(op), m = syncWatch.bySite;
    if (m.has(s) || m.size < SITE_CAP) m.set(s, (m.get(s) ?? 0) + 1);
}
const SLOW_SYNC_MS = 100, SLOW_RING = 16;
export function armSyncGuard(on = true): void { syncWatch.armed = on; }
const trips = (): boolean => (syncGuard.depth > 0 || syncWatch.armed) && syncGuard.allow === 0;
export async function installSyncWatch(mode: 'count' | 'throw'): Promise<boolean> {
    if (syncWatch.mode) { syncWatch.mode = mode; return true; }
    let mock: { module: (id: string, f: () => unknown) => unknown };
    try { ({ mock } = await import('bun:test') as any); } catch { return false; }
    const orig: Record<string, any> = { ...(fs as any) };
    const repl: Record<string, any> = { ...orig };
    for (const n of SYNC_FS_OPS) if (typeof orig[n] === 'function') repl[n] = function (this: unknown, ...a: any[]) {
        syncWatch.calls++;
        const marked = !trips();
        if (!marked) {
            syncWatch.unmarked++; syncWatch.byOp.set(n, (syncWatch.byOp.get(n) ?? 0) + 1);
            if (syncWatch.sites) noteSyncSite(n);
            if (syncWatch.mode === 'throw') { const m = `${n}(${String(a[0]).slice(-70)})`; syncGuard.violations.push(m); throw new Error(`SYNC FS AFTER INIT: ${m}`); }
        }
        const op: SyncOp = { op: n, path: typeof a[0] === 'string' ? a[0] : typeof a[0] === 'number' ? `fd${a[0]}` : String(a[0]), t0: performance.now(), ms: -1, marked };
        const was = syncWatch.inFlight; syncWatch.inFlight = op;
        try { return orig[n].apply(this, a); } finally {
            op.ms = performance.now() - op.t0; syncWatch.inFlight = was;
            if (op.ms >= SLOW_SYNC_MS) { syncWatch.slow.push(op); if (syncWatch.slow.length > SLOW_RING) syncWatch.slow.shift(); }
        }
    };
    syncWatch.mode = mode;
    mock.module('fs', () => ({ ...repl, default: repl }));
    mock.module('node:fs', () => ({ ...repl, default: repl }));
    return true;
}
/** the longest sync fs op that overlapped [from, to] (performance.now ms), or the one still running; null = none (or no watch) */
export function syncOpDuring(from: number, to: number): SyncOp | null {
    let best: SyncOp | null = null;
    const f = syncWatch.inFlight;
    if (f && f.t0 <= to) best = { ...f, ms: to - f.t0 };
    for (const o of syncWatch.slow) if (o.t0 <= to && o.t0 + o.ms >= from && (!best || o.ms > best.ms)) best = o;
    return best;
}
export const fmtSyncOp = (o: SyncOp | null): string => o ? `${o.op}:${o.path.split(/[\\/]/).slice(-2).join('/')}:${Math.round(o.ms)}ms${o.marked ? ':marked' : ''}` : 'none';
/** the unmarked sync calls since the last take (after arm): "n op1=a op2=b" (top 3), then reset */
export function syncWatchTake(): string {
    const top = [...syncWatch.byOp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k}=${v}`).join(',');
    const at = [...syncWatch.bySite.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k}=${v}`).join(',');
    const s = `${syncWatch.unmarked}${top ? `(${top})` : ''}${at ? ` syncAt=${at}` : ''}`;
    syncWatch.unmarked = 0; syncWatch.byOp.clear(); syncWatch.bySite.clear();
    return s;
}

// ---- jobs, gate, settle --------------------------------------------------------------------------------------------------
interface Job { gated: boolean }
const jobs = new Set<Job>();
type Gate = (op: string, path: string) => Promise<void> | null | undefined;
let gate: Gate | null = null;
/** test seam: every async op first awaits gate(op, path) (null = go). A hang = a promise released later. */
export function setAfsGate(g: Gate | null): void { gate = g; }
/** true = the gate held the op (a test hang); false = no gate, the await only waited for the event loop */
async function gateWait(job: Job, op: string, path: string): Promise<boolean> {
    const g = gate?.(op, path);
    if (!g) return false;
    job.gated = true;
    try { await g; } finally { job.gated = false; }
    return true;
}
function jobStart(): Job { const j = { gated: false }; jobs.add(j); return j; }
function jobEnd(j: Job): void { jobs.delete(j); }
/** run f as one async-fs job (the gate holds it, afsSettle waits for it) */
export async function runJob<T>(op: string, path: string, f: () => Promise<T>): Promise<T> {
    const job = jobStart();
    try { await gateWait(job, op, path); return await f(); } finally { jobEnd(job); }
}
async function idle(t0: number, maxMs: number): Promise<void> {
    await new Promise<void>(r => setImmediate(r));   // a gate released just now: its jobs resume first (not still 'gated')
    while ([...jobs].some(j => !j.gated)) {
        if (performance.now() - t0 > maxMs) return;
        await new Promise<void>(r => setImmediate(r));
    }
}
/** the polls a reader used within the last POLL_KEEP settles (weak: a dead bot's reader drops out); the lockstep sim
 *  re-polls exactly those after each tick's writes landed. Tracked only in the sim (afsTrackPolls / a refresh settle),
  */
const usedPolls = new Set<WeakRef<AsyncPoll>>();
let trackPolls = false; let settleN = 0;
const POLL_KEEP = 100;
/** the lockstep sim harnesses call this at load: track the readers' polls from the first tick on */
export function afsTrackPolls(on = true): void { trackPolls = on; }
function notePoll(p: AsyncPoll): void { if (p.lastUsed < 0) usedPolls.add(new WeakRef(p)); p.lastUsed = settleN; }
/**
 * wait until every async op is done or held at the gate (the lockstep sim calls it once per tick). Bounded by wall ms.
 * refresh: then re-poll every AsyncPoll a reader used recently and wait again, so every reader starts the next tick with
 */
export async function afsSettle(o: { maxMs?: number; refresh?: boolean } = {}): Promise<void> {
    const t0 = performance.now(), maxMs = o.maxMs ?? 5_000;
    if (o.refresh) trackPolls = true;
    await idle(t0, maxMs);
    if (!o.refresh) return;
    settleN++;
    let n = 0;
    for (const w of usedPolls) {
        const p = w.deref();
        if (!p || settleN - p.lastUsed > POLL_KEEP) { if (p) p.lastUsed = -1; usedPolls.delete(w); continue; }
        p.refresh(); n++;
    }
    if (n) await idle(t0, maxMs);
}
export const afsStats = { writes: 0, coalesced: 0, deletes: 0, appends: 0, appendDropped: 0, polls: 0, reads: 0, rmw: 0, errors: 0, consoleDropped: 0, queueDropped: 0 };
/** worst queued -> landed write latency since the last afsHealth(true) */
let writeMaxMs = 0;
/** where the time of one write went (queued -> landed). queued = enqueue (oldest coalesced body) -> the writer runs it,
 *  including an ungated await that only waited for a blocked event loop (blockedMs = that stall: a long sync init);
 *  gate = held by the test gate; write = mkdir + writeFile; rename = tmp -> path; retry = the EPERM/EBUSY/EACCES/ENOENT
 *  backoff sleeps (retries = how many). phase = the largest part. */
export type WritePhase = 'queued' | 'gate' | 'write' | 'rename' | 'retry';
interface WriteTimes { queuedMs: number; blockedMs: number; gateMs: number; writeMs: number; renameMs: number; retryMs: number; retries: number }
/** the slowest write since the last afsHealth(true) (the one writeMaxMs is) */
let worst: { path: string; phase: WritePhase; t: WriteTimes } | null = null;
function noteLanded(path: string, at: number, t: WriteTimes): void {
    const ms = performance.now() - at;
    if (worst && ms <= writeMaxMs) return;
    writeMaxMs = Math.max(writeMaxMs, ms);
    const parts: [WritePhase, number][] = [['queued', t.queuedMs], ['gate', t.gateMs], ['write', t.writeMs], ['rename', t.renameMs], ['retry', t.retryMs]];
    let top = parts[0]; for (const x of parts) if (x[1] > top[1]) top = x;
    worst = { path, phase: top[0], t: { ...t } };
}
export interface AfsHealth {
    q: number; dropped: number; writeMaxMs: number; errors: number;
    /** the slowest write ('' = none landed since the reset); worstWriteMs = write + rename (the fs time), worstBlockedMs = the
     *  event-loop stall inside its queued time */
    worstPath: string; worstPhase: WritePhase | ''; worstQueuedMs: number; worstWriteMs: number; worstRetries: number; worstBlockedMs: number;
}
/** the loop-health numbers: q = writes pending + in flight + queued append lines + RMWs queued, dropped = every drop so far */
export function afsHealth(reset = false): AfsHealth {
    let lines = 0; for (const q of aq.values()) lines += q.length;
    const w = worst?.t;
    const r: AfsHealth = { q: pend.size + flying.size + lines + rmwTail.size, dropped: afsStats.appendDropped + afsStats.consoleDropped + afsStats.queueDropped, writeMaxMs: Math.round(writeMaxMs), errors: afsStats.errors,
        worstPath: worst?.path ?? '', worstPhase: worst?.phase ?? '', worstQueuedMs: Math.round(w?.queuedMs ?? 0), worstWriteMs: Math.round((w?.writeMs ?? 0) + (w?.renameMs ?? 0)),
        worstRetries: w?.retries ?? 0, worstBlockedMs: Math.round(w?.blockedMs ?? 0) };
    if (reset) { writeMaxMs = 0; worst = null; }
    return r;
}
export const afsPending = (): number => jobs.size;

const errSaid = new Map<string, number>();
function noteErr(what: string, path: string, e: unknown): void {
    afsStats.errors++;
    const k = `${what}|${path}`; const now = performance.now();
    if (now - (errSaid.get(k) ?? -1e12) < 60_000) return;
    errSaid.set(k, now);
    console.error(`[async-fs] ${what} ${path} failed: ${(e as Error)?.message ?? e}`);
}
const RETRY = new Set(['EPERM', 'EBUSY', 'EACCES']);   // Windows: a rename over a file a reader has open
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// ---- dirs ------------------------------------------------------------------------------------------------------------------
const madeDirs = new Set<string>();
async function ensureDir(d: string): Promise<void> {
    if (madeDirs.has(d)) return;
    await fsp.mkdir(d, { recursive: true });
    madeDirs.add(d);
}

// ---- coalescing writer -------------------------------------------------------------------------------------------------------
export interface WriteOpts {
    /** tmp + rename (default true); false = a plain write over the file (the old non-atomic status / ledger writers) */
    atomic?: boolean;
    /** the tmp name (default `${path}.${pid}.tmp`); some old writers used `${path}.tmp` */
    tmp?: string;
    /** mkdir -p the parent first (default true) */
    mkdir?: boolean;
}
const DEL = Symbol('delete');
type Body = string | typeof DEL;
const pend = new Map<string, { body: Body; o: WriteOpts; at: number }>();
const busy = new Set<string>();
const MAX_PATHS = 4096;

function syncWrite(path: string, body: string, o: WriteOpts): void {
    if (o.mkdir !== false) fs.mkdirSync(dirname(path), { recursive: true });
    if (o.atomic === false) { fs.writeFileSync(path, body); return; }
    const tmp = o.tmp ?? `${path}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, body); fs.renameSync(tmp, path);
}
/** write `body` to `path`: async + coalesced (MC_ASYNC_FS on), else the old sync write (throws like it did). */
export function writeLatest(path: string, body: string, o: WriteOpts = {}): void {
    if (!asyncFsOn()) { syncWrite(path, body, o); return; }
    enqueue(path, body, o);
}
/** unlink `path` in the writer's per-path order (async), else the old sync unlink (a missing file is fine) */
export function deleteLatest(path: string): void {
    if (!asyncFsOn()) { try { fs.unlinkSync(path); } catch { /* absent */ } return; }
    enqueue(path, DEL, {});
}
function enqueue(path: string, body: Body, o: WriteOpts): void {
    if (pend.has(path)) afsStats.coalesced++;
    else if (pend.size >= MAX_PATHS) { afsStats.queueDropped++; noteErr('queue full, dropped', path, new Error(`${pend.size} paths pending`)); return; }
    const was = pend.get(path);
    pend.set(path, { body, o, at: was?.at ?? performance.now() });   // latency counts from the oldest coalesced body
    if (!busy.has(path)) void pump(path);
}
async function pump(path: string): Promise<void> {
    busy.add(path); const job = jobStart();
    try {
        while (pend.has(path)) {
            const { body, o, at } = pend.get(path)!; pend.delete(path); flying.set(path, body); cancelled.delete(path);
            const tPick = performance.now();
            const gated = await gateWait(job, body === DEL ? 'unlink' : 'write', path);
            const tGo = performance.now();   // ungated: tGo - tPick = the event loop was blocked (the await is a microtask)
            const t: WriteTimes = { queuedMs: (gated ? tPick : tGo) - at, blockedMs: gated ? 0 : tGo - tPick, gateMs: gated ? tGo - tPick : 0, writeMs: 0, renameMs: 0, retryMs: 0, retries: 0 };
            if (body === DEL) {
                afsStats.deletes++;
                try { await fsp.unlink(path); } catch (e: any) { if (e?.code !== 'ENOENT') noteErr('unlink', path, e); }
                continue;
            }
            for (let attempt = 0; ; attempt++) {
                try { await writeOnce(path, body, o, t); afsStats.writes++; noteLanded(path, at, t); break; }
                catch (e: any) {
                    if (e?.code === 'ENOENT') madeDirs.delete(dirname(path));   // the dir went away: mkdir again
                    if (pend.has(path)) break;                                  // a newer body is waiting: it wins anyway
                    if (attempt < 5 && (RETRY.has(e?.code) || e?.code === 'ENOENT')) {
                        const s0 = performance.now(); await sleep(50 * (attempt + 1)); t.retryMs += performance.now() - s0; t.retries++; continue;
                    }
                    noteErr('write', path, e); break;
                }
            }
        }
    } finally { busy.delete(path); flying.delete(path); jobEnd(job); }
}
/** test seam: a non-null error from f(path) is thrown in place of the rename (a Windows EPERM: a reader has the file open) */
let renameFault: ((path: string) => Error | null) | null = null;
export function setAfsRenameFault(f: ((path: string) => Error | null) | null): void { renameFault = f; }
/** t (the writer's timing) gets mkdir + writeFile in writeMs, the rename in renameMs */
async function writeOnce(path: string, body: string, o: WriteOpts, t?: WriteTimes): Promise<void> {
    let k: 'writeMs' | 'renameMs' = 'writeMs'; let t0 = performance.now();
    try {
        if (o.mkdir !== false) await ensureDir(dirname(path));
        if (o.atomic === false) { await fsp.writeFile(path, body); return; }
        const tmp = o.tmp ?? `${path}.${process.pid}.tmp`;
        await fsp.writeFile(tmp, body);
        if (cancelled.has(path)) { cancelled.delete(path); try { await fsp.unlink(tmp); } catch { /* gone */ } return; }   // released meanwhile
        if (t) { const n = performance.now(); t.writeMs += n - t0; t0 = n; } k = 'renameMs';
        const f = renameFault?.(path); if (f) throw f;
        await fsp.rename(tmp, path);
    } finally { if (t) t[k] += performance.now() - t0; }
}
/** drop every queued write of `path` and skip the rename of one in flight (a claim released on exit must not come back) */
const cancelled = new Set<string>();
export function cancelLatest(path: string): void { pend.delete(path); if (flying.has(path)) cancelled.add(path); }
const flying = new Map<string, Body>();   // the body being written now, per path
/** the newest body this process queued for `path` and not yet landed (pending, else in flight; null = a delete);
 *  undefined = none. An in-process reader of a file another bot of the SAME process writes (a heartbeat)
 *  uses it, so it never sees an older copy than that writer's last write. */
export function pendingBody(path: string): string | null | undefined {
    const p = pend.get(path)?.body ?? flying.get(path); return p === undefined ? undefined : p === DEL ? null : p;
}

// ---- ordered append -------------------------------------------------------------------------------------------------------
const aq = new Map<string, string[]>();
const abusy = new Set<string>();
const APPEND_CAP = 5000;   // lines per path; beyond = the oldest are dropped (counted), the writer never grows without bound
/** append `text` (already newline-terminated) to `path`: async ordered queue, else the old mkdir + appendFileSync */
export function appendLine(path: string, text: string, o: { mkdir?: boolean } = {}): void {
    if (!asyncFsOn()) { if (o.mkdir !== false) fs.mkdirSync(dirname(path), { recursive: true }); fs.appendFileSync(path, text); return; }
    let q = aq.get(path); if (!q) aq.set(path, q = []);
    q.push(text);
    if (q.length > APPEND_CAP) { const n = q.length - APPEND_CAP; q.splice(0, n); afsStats.appendDropped += n; }
    if (!abusy.has(path)) void apump(path, o);
}
async function apump(path: string, o: { mkdir?: boolean }): Promise<void> {
    abusy.add(path); const job = jobStart();
    try {
        for (;;) {
            const q = aq.get(path);
            if (!q || !q.length) break;
            await gateWait(job, 'append', path);
            const chunk = q.splice(0).join('');
            try { if (o.mkdir !== false) await ensureDir(dirname(path)); await fsp.appendFile(path, chunk); afsStats.appends++; }
            catch (e) { madeDirs.delete(dirname(path)); noteErr('append', path, e); }
        }
        aq.delete(path);
    } finally { abusy.delete(path); jobEnd(job); }
}

// ---- serialized read-modify-write (per path, in this process) ----------------------------------------------------------------
const rmwTail = new Map<string, Promise<unknown>>();
/**
 * read `path` (null = missing), fn -> the new text (null = leave the file alone), written tmp + rename. Serialized per
 * Async mode: resolves after the write. Sync mode: runs now (the old sync calls) and resolves with the result.
 */
export function rmwText<T>(path: string, fn: (txt: string | null) => { text: string | null; result: T }, o: WriteOpts = {}): Promise<T> {
    if (!asyncFsOn()) {
        try {
            let txt: string | null = null; try { txt = fs.readFileSync(path, 'utf8'); } catch (e: any) { if (e?.code !== 'ENOENT') throw e; }
            const r = fn(txt);
            if (r.text !== null) syncWrite(path, r.text, o);
            return Promise.resolve(r.result);
        } catch (e) { return Promise.reject(e); }
    }
    const prev = rmwTail.get(path) ?? Promise.resolve();
    const p = prev.catch(() => { /* the previous op's error is its caller's */ }).then(async () => {
        const job = jobStart();
        try {
            await gateWait(job, 'rmw', path);
            afsStats.rmw++;
            let txt: string | null = null;
            try { txt = await fsp.readFile(path, 'utf8'); } catch (e: any) { if (e?.code !== 'ENOENT') throw e; }
            const r = fn(txt);
            if (r.text !== null) await writeOnce(path, r.text, o);
            return r.result;
        } finally { jobEnd(job); }
    });
    rmwTail.set(path, p);
    void p.finally(() => { if (rmwTail.get(path) === p) rmwTail.delete(path); }).catch(() => { /* reported by the caller */ });
    return p;
}

// ---- awaited one-shot ops (a caller that orders its own reads / writes, e.g. account-lock's add) -------
// Every op is one async-fs job (the test gate holds it, afsSettle waits for it). No switch inside: the caller decides (it keeps
// its old sync calls when asyncFsOn() is off). Errors mirror the sync calls the callers replaced.
/** await an atomic write NOW: tmp + rename (EPERM / EBUSY / EACCES / ENOENT retried 5x like the coalescing writer); rejects on
 *  failure. Unlike writeLatest it is not coalesced and never cancelled (cancelLatest only drops the coalescing writer's bodies).
 *  Two calls for one path run one after the other in call order: they share the tmp name, and callers that do not await
 *  would write both bodies into one tmp file (NUL bytes at the end, JSON.parse fails). */
const nowTail = new Map<string, Promise<void>>();
export function writeNow(path: string, body: string, o: WriteOpts = {}): Promise<void> {
    const prev = nowTail.get(path);
    const p = runJob('write', path, async () => {
        if (prev) await prev.catch(() => { /* its own caller hears of it */ });
        for (let attempt = 0; ; attempt++) {
            try {
                if (o.mkdir !== false) await ensureDir(dirname(path));
                if (o.atomic === false) await fsp.writeFile(path, body);
                else { const tmp = o.tmp ?? `${path}.${process.pid}.now.tmp`; await fsp.writeFile(tmp, body); const f = renameFault?.(path); if (f) throw f; await fsp.rename(tmp, path); }
                afsStats.writes++; return;
            } catch (e: any) {
                if (e?.code === 'ENOENT') madeDirs.delete(dirname(path));
                if (attempt < 5 && (RETRY.has(e?.code) || e?.code === 'ENOENT')) { await sleep(50 * (attempt + 1)); continue; }
                throw e;
            }
        }
    });
    nowTail.set(path, p);
    void p.catch(() => { /* reported by the caller */ }).then(() => { if (nowTail.get(path) === p) nowTail.delete(path); });
    return p;
}
/** await an unlink NOW; a missing file is fine, any other error rejects */
export const unlinkNow = (path: string): Promise<void> => runJob('unlink', path, async () => { afsStats.deletes++; try { await fsp.unlink(path); } catch (e: any) { if (e?.code !== 'ENOENT') throw e; } });
/** EXCLUSIVE CREATE, awaited (the async twin of `openSync(path, 'wx') + writeSync(body)`): true = we created
 *  it, false = it exists (EEXIST) or any other error (fail closed, like the sync create's catch). The body is written to a private tmp
 *  first and hard-LINKED to `path`: link fails with EEXIST exactly like O_EXCL (same protocol for sync 'wx' takers in other processes),
 *  and the lock never exists EMPTY on disk (an open 'wx' + a write that hangs would show other readers an empty = 'bad' = stale lock).
 *  A filesystem without hard links: falls back to open 'wx' + write. mkdir -p the parent first. */
let exclSeq = 0;
export const createExclNow = (path: string, body: string): Promise<boolean> => runJob('create', path, async () => {
    const tmp = `${path}.${process.pid}.${++exclSeq}.excl.tmp`;
    try {
        await ensureDir(dirname(path));
        await fsp.writeFile(tmp, body);
        try { await fsp.link(tmp, path); afsStats.writes++; return true; }
        catch (e: any) {
            if (e?.code === 'EEXIST') return false;
            if (!['ENOSYS', 'ENOTSUP', 'EXDEV', 'EPERM', 'EINVAL'].includes(e?.code)) { noteErr('create', path, e); return false; }
            const fh = await fsp.open(path, 'wx');   // no hard links here: the plain O_EXCL create (EEXIST throws -> false below)
            try { await fh.writeFile(body); } finally { await fh.close(); }
            afsStats.writes++; return true;
        }
    } catch (e: any) { if (e?.code === 'ENOENT') madeDirs.delete(dirname(path)); if (e?.code !== 'EEXIST') noteErr('create', path, e); return false; }
    finally { try { await fsp.unlink(tmp); } catch { /* never made / gone */ } }
});
/** the file's text, or null for ANY error (missing / unreadable: the `try { readFileSync } catch { null }` readers) */
export const readNow = (path: string): Promise<string | null> => runJob('read', path, async () => { try { const t = await fsp.readFile(path, 'utf8'); afsStats.reads++; return t; } catch { return null; } });
/** mtimeMs, or null for ANY error (existsSync / statSync-in-a-try semantics) */
export const statNow = (path: string): Promise<number | null> => runJob('stat', path, async () => { try { return (await fsp.stat(path)).mtimeMs; } catch { return null; } });
/** the dir's names, or [] for ANY error (the `try { readdirSync } catch { [] }` readers) */
export const readdirNow = (dir: string): Promise<string[]> => runJob('readdir', dir, async () => { try { return await fsp.readdir(dir); } catch { return [] as string[]; } });

// ---- async poll -----------------------------------------------------------------------------------------------------------
export type PollResult = { kind: 'data'; txt: string; mtime: number; size: number } | { kind: 'missing' } | { kind: 'error'; err: unknown } | { kind: 'same' };
/**
 * One async stat (+ a read when mtime/size changed) per kick(); at most one in flight. onResult gets the outcome; a
 * result of a poll that started before the last bump() is dropped (an in-process write primed a newer copy meanwhile).
 */
export class AsyncPoll {
    private seq = 0;          // the poll in flight (0 = none)
    private n = 0;            // poll counter
    private gen = 0; private key = '';
    lastOkAt = -Infinity;     // performance.now() of the last applied poll (age stamp)
    constructor(readonly path: () => string, readonly onResult: (r: PollResult) => void, readonly opts: { always?: boolean } = {}) {}
    get busy(): boolean { return this.seq !== 0; }
    /** forget the mtime (the next poll re-reads) and drop the result of any poll already in flight */
    bump(): void { this.gen++; this.key = ''; }
    /** start a poll unless one is in flight */
    lastUsed = -1;            // (sim) the settle that last saw this poll used; -1 = not tracked
    // longer than STUCK_MS (a promise that never settles) no longer blocks every later poll of this file: kick() starts a new one
    // (the old result is dropped by the gen bump). A gated poll (the test "disk hang" seam) is never restarted.
    static STUCK_MS = 5_000;
    private startedAt = 0; private job: Job | null = null;
    stuckN = 0;
    kick(): void {
        if (trackPolls) notePoll(this);
        if (!this.seq) { this.start(); return; }
        if (performance.now() - this.startedAt > AsyncPoll.STUCK_MS && !this.job?.gated) { this.stuckN++; this.gen++; this.start(); }
    }
    /** (afsSettle refresh) a poll now; the result of one already in flight is dropped */
    refresh(): void { if (this.seq) this.gen++; this.start(); }
    private start(): void {
        const my = this.seq = ++this.n; this.startedAt = performance.now();
        const g = this.gen; const path = this.path(); const job = this.job = jobStart();
        void (async (): Promise<PollResult> => {
            await gateWait(job, 'poll', path);
            afsStats.polls++;
            let st: fs.Stats;
            try { st = await fsp.stat(path); } catch (e: any) { return e?.code === 'ENOENT' ? { kind: 'missing' } : { kind: 'error', err: e }; }
            const key = `${st.mtimeMs}/${st.size}`;
            if (!this.opts.always && key === this.key) return { kind: 'same' };
            try { const txt = await fsp.readFile(path, 'utf8'); afsStats.reads++; return { kind: 'data', txt, mtime: st.mtimeMs, size: st.size }; }
            catch (e: any) { return e?.code === 'ENOENT' ? { kind: 'missing' } : { kind: 'error', err: e }; }
        })().then(r => {
            if (g !== this.gen) return;   // bumped meanwhile: a newer copy was primed, this read may be older
            if (r.kind === 'data') this.key = `${r.mtime}/${r.size}`; else if (r.kind !== 'same') this.key = '';
            this.lastOkAt = performance.now();
            try { this.onResult(r); } catch (e) { noteErr('poll handler', path, e); }
        }, e => noteErr('poll', path, e)).finally(() => { if (this.seq === my) this.seq = 0; jobEnd(job); });
    }
}

// ---- async console --------------------------------------------------------------------------------------------------------
// The normal console is a synchronous write(2) into the disk. Only a FILE fd is rerouted (a pipe / tty keeps Bun's own console).
const CONSOLE_CAP = 8 << 20;   // bytes pending per fd; beyond = the oldest lines are dropped (counted, one marker line)
let consoleInstalled = false;
export function installAsyncConsole(): boolean {
    if (consoleInstalled || !asyncConsoleOn()) return false;
    const isFile = (fd: number) => { try { return fs.fstatSync(fd).isFile(); } catch { return false; } };   // startup, once
    const outFile = isFile(1), errFile = isFile(2);
    if (!outFile && !errFile) return false;
    consoleInstalled = true;
    const mk = (fd: number) => {
        const q: string[] = []; let bytes = 0; let busyW = false; let dropped = 0;
        let flyBuf: Buffer | null = null, flyOff = 0;   // the chunk being written now (exit: its unwritten rest goes first)
        const flushSync = () => {
            try { if (flyBuf && flyOff < flyBuf.length) fs.writeSync(fd, flyBuf.subarray(flyOff)); } catch { /* exit path */ }
            flyBuf = null;
            if (q.length) { try { fs.writeSync(fd, q.splice(0).join('')); } catch { /* exit path */ } bytes = 0; }
        };
        const pumpW = () => {
            if (busyW || !q.length) return;
            busyW = true;
            let chunk = q.splice(0).join(''); bytes = 0;
            if (dropped) { chunk = `[async-console] ${dropped} line(s) dropped while the disk was stuck\n` + chunk; afsStats.consoleDropped += dropped; dropped = 0; }
            const buf = Buffer.from(chunk); flyBuf = buf; flyOff = 0;
            const job = jobStart();
            void gateWait(job, 'console', `fd${fd}`).then(() => new Promise<void>(res => {
                const step = () => fs.write(fd, buf, flyOff, buf.length - flyOff, null, (e, n) => {
                    if (e || n <= 0) { res(); return; }
                    flyOff += n; if (flyOff < buf.length) step(); else res();
                });
                step();
            })).finally(() => { jobEnd(job); if (flyBuf === buf) flyBuf = null; busyW = false; pumpW(); });
        };
        const write = (s: string) => {
            q.push(s); bytes += s.length;
            while (bytes > CONSOLE_CAP && q.length > 1) { bytes -= q.shift()!.length; dropped++; }
            pumpW();
        };
        return { write, flushSync };
    };
    let same = false;   // 2>&1 into one file: ONE ordered queue (the old sync writes kept out/err in call order)
    if (outFile && errFile) { try { const a = fs.fstatSync(1), b = fs.fstatSync(2); same = a.ino === b.ino && a.dev === b.dev && a.ino !== 0; } catch { /* two queues */ } }
    const out = outFile ? mk(1) : null, err = same ? out : errFile ? mk(2) : null;
    const line = (a: unknown[]) => format(...(a as [unknown, ...unknown[]])) + '\n';
    if (out) { console.log = (...a: unknown[]) => out.write(line(a)); console.info = console.log; console.debug = console.log; }
    if (err) { console.error = (...a: unknown[]) => err.write(line(a)); console.warn = console.error; }
    process.on('exit', () => { out?.flushSync(); err?.flushSync(); });   // the exit path may block: the process is going anyway
    return true;
}

// ---- polled JSON (a small shared file read every tick or so) ------------------------------------------------------------
/**
 * A file the tick wants to look at often (a settings file): get() returns the memory copy; the first get reads
 * once (sync: login / first use), every later get at most every minMs kicks an async poll. parse(text) -> value; a missing
 * or unreadable file -> missing. MC_ASYNC_FS=0: the caller keeps its old sync read (this class is not used then).
 */
export class PolledJson<T> {
    private cur: T; private first = true; private at = -Infinity; private poll: AsyncPoll;
    constructor(readonly path: () => string, readonly parse: (txt: string) => T, readonly missing: T, readonly minMs = 0, readonly syncRead?: () => T) {
        this.cur = missing;
        this.poll = new AsyncPoll(path, r => {
            if (r.kind === 'same') return;
            if (r.kind !== 'data') { this.cur = this.missing; return; }
            try { this.cur = this.parse(r.txt); } catch { this.cur = this.missing; }
        });
    }
    get(now = performance.now()): T {
        if (this.first) {
            this.first = false; this.at = now;
            if (syncWatch.armed) { this.poll.kick(); return this.cur; }
            this.cur = allowSync(() => { if (this.syncRead) return this.syncRead(); try { return this.parse(fs.readFileSync(this.path(), 'utf8')); } catch { return this.missing; } });
            this.poll.kick(); return this.cur;
        }
        if (now - this.at >= this.minMs) { this.at = now; this.poll.kick(); }
        return this.cur;
    }
    /** an in-process write: the copy is this now (a poll in flight is dropped) */
    prime(v: T): void { this.cur = v; this.first = false; this.poll.bump(); }
}

// ---- SHARED READ CACHE -------------------------------------------------------------------------------------
// Per-bot, per-tick looks at small shared files.
// cachedText(path): ONE process-wide memory copy per path, refreshed by an AsyncPoll (async stat + read on an mtime / size change).
// First look: not armed (init, tests, tools) = one marked sync read; armed = the missing value (null) until the poll lands (the next tick). A hung disk =
// the last copy stays (mtime ages: the callers' own staleness rules apply). cachedPrime(path, txt): an in-process write.
// cachedDir(dir): the same for a directory listing (names), async readdir. Off (MC_ASYNC_FS=0): the old sync calls, every call.
interface CacheEnt { txt: string | null; mtimeMs: number | null; at: number; poll: AsyncPoll; known: boolean; diskAt: number }
const textCache = new Map<string, CacheEnt>();
const TEXT_CACHE_MAX = 4096;
function textEnt(path: string): CacheEnt {
    let e = textCache.get(path);
    if (e) return e;
    if (textCache.size >= TEXT_CACHE_MAX) textCache.delete(textCache.keys().next().value!);
    const ne: CacheEnt = { txt: null, mtimeMs: null, at: -Infinity, poll: null as unknown as AsyncPoll, known: false, diskAt: -Infinity };
    ne.poll = new AsyncPoll(() => path, r => {
        if (r.kind === 'data') { ne.txt = r.txt; ne.mtimeMs = r.mtime; ne.known = true; } else if (r.kind === 'missing') { ne.txt = null; ne.mtimeMs = null; ne.known = true; }
        else if (r.kind === 'same') ne.known = true;
        if (r.kind !== 'error') ne.diskAt = performance.now();
    });
    if (!syncWatch.armed) allowSync(() => { try { const st = fs.statSync(path); ne.txt = fs.readFileSync(path, 'utf8'); ne.mtimeMs = st.mtimeMs; } catch { ne.txt = null; ne.mtimeMs = null; } ne.known = true; ne.diskAt = performance.now(); });
    textCache.set(path, e = ne);
    return e;
}
/** the text of `path` (null = missing / unreadable / not landed yet). Async on: the process-wide memory copy, an async refresh at
 *  most every maxAgeMs (default 1 s). Off: readFileSync now. */
export function cachedText(path: string, maxAgeMs = 1000): string | null {
    if (!asyncFsOn()) { try { return fs.readFileSync(path, 'utf8'); } catch { return null; } }
    const e = textEnt(path), now = performance.now();
    if (now - e.at >= maxAgeMs) { e.at = now; e.poll.kick(); }
    return e.txt;
}
/** cachedText + the copy's mtime (ms epoch; null = missing). Off: statSync + readFileSync now. */
export function cachedFile(path: string, maxAgeMs = 1000): { txt: string; mtimeMs: number } | null {
    if (!asyncFsOn()) { try { const m = fs.statSync(path).mtimeMs; return { txt: fs.readFileSync(path, 'utf8'), mtimeMs: m }; } catch { return null; } }
    const txt = cachedText(path, maxAgeMs), e = textCache.get(path);
    return txt === null || !e || e.mtimeMs === null ? null : { txt, mtimeMs: e.mtimeMs };
}
/** true = the copy of `path` came from the disk (or a prime) at least once; false = armed first look, nothing landed yet.
 *  Off: always true (every look reads the disk). */
export function cachedKnown(path: string): boolean { return !asyncFsOn() || !!textCache.get(path)?.known; }
/** ms since the copy of `path` was last checked against the DISK (a poll landed: data / missing / unchanged); a prime does not
 *  count (it says what we wrote, not what another process did since). Infinity = never. Off: 0 (every look reads the disk). */
export function cachedDiskAge(path: string, now = performance.now()): number {
    if (!asyncFsOn()) return 0;
    const e = textCache.get(path); return e ? now - e.diskAt : Infinity;
}
/** an in-process write of `path` (txt) or delete (null): the copy is this now; a poll in flight is dropped */
export function cachedPrime(path: string, txt: string | null): void {
    const de = dirCache.get(dirname(path));   // a cached listing of its dir gets / loses the name at once too
    if (de) { const n = basename(path), has = de.names.includes(n); if (txt === null && has) de.names = de.names.filter(x => x !== n); else if (txt !== null && !has) de.names = [...de.names, n];
              de.gen++; de.busy = false; }   // a readdir in flight may predate this write: its result is dropped
    const e = textCache.get(path); if (!e) return;
    e.txt = txt; e.mtimeMs = txt === null ? null : Date.now(); e.known = true; e.poll.bump();
}
interface DirEnt { names: string[]; at: number; busy: boolean; gen: number; startedAt: number; known: boolean }
const dirCache = new Map<string, DirEnt>();
/** the names in `dir` ([] = missing / not landed yet). Async on: memory copy, async readdir at most every maxAgeMs. Off: readdirSync. */
export function cachedDir(dir: string, maxAgeMs = 1000): string[] {
    if (!asyncFsOn()) { try { return fs.readdirSync(dir); } catch { return []; } }
    let e = dirCache.get(dir);
    if (!e) {
        e = { names: [], at: -Infinity, busy: false, gen: 0, startedAt: 0, known: false };
        if (!syncWatch.armed) { const ee = e; allowSync(() => { try { ee.names = fs.readdirSync(dir); } catch { ee.names = []; } }); ee.known = true; }
        if (dirCache.size >= TEXT_CACHE_MAX) dirCache.delete(dirCache.keys().next().value!);
        dirCache.set(dir, e);
    }
    const now = performance.now();
    if (now - e.at >= maxAgeMs && (!e.busy || now - e.startedAt > AsyncPoll.STUCK_MS)) {
        e.at = now; e.busy = true; e.startedAt = now; const g = ++e.gen, ee = e;
        void readdirNow(dir).then(n => { if (ee.gen === g) { ee.names = n; ee.known = true; } }, () => {}).finally(() => { if (ee.gen === g) ee.busy = false; });
    }
    return e.names;
}
/** true = the listing of `dir` came from the disk at least once ([] then = missing / empty); false = armed first look, not landed
 *  yet. Off: always true. */
export function cachedDirKnown(dir: string): boolean { return !asyncFsOn() || !!dirCache.get(dir)?.known; }
/** (tests) forget every cached copy */
export function cachedReset(): void { textCache.clear(); dirCache.clear(); }
