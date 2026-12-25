#!/usr/bin/env bun
// collision-bin.ts: GENERATE sdk/collision-data.bin (the runtime form, see collision-store.ts) from sdk/collision-data.json.
//   bun sdk/collision-bin.ts            # (re)write sdk/collision-data.bin
//   bun sdk/collision-bin.ts --check    # exit 1 unless the bin on disk is exactly what this JSON generates
// Deterministic: the same JSON always gives the same bytes. Run it after every collision-data.json refresh.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { COLLISION_BIN_PATH, COLLISION_JSON_PATH, encodeCollisionBin, decodeCollisionBin, binJsonSha } from './collision-store';

const json = readFileSync(COLLISION_JSON_PATH);
const bin = encodeCollisionBin(json);
const t = decodeCollisionBin(bin, json.length);
const desc = `${t.zones.length / 3} zones, ${t.doors.length / 6} doors, ${t.tiles.length / 4} tiles, ${(bin.length / 1048576).toFixed(1)} MB, json sha256 ${binJsonSha(bin).slice(0, 16)}`;

if (process.argv.includes('--check')) {
    const cur = existsSync(COLLISION_BIN_PATH) ? readFileSync(COLLISION_BIN_PATH) : null;
    if (!cur) { console.error(`collision-bin: ${COLLISION_BIN_PATH} missing`); process.exit(1); }
    if (!cur.equals(bin)) {
        const h = (b: Buffer) => createHash('sha256').update(b).digest('hex').slice(0, 16);
        console.error(`collision-bin: STALE ${COLLISION_BIN_PATH} (sha ${h(cur)}, json sha ${binJsonSha(cur).slice(0, 16)}) != generated (sha ${h(bin)}, ${desc})`);
        process.exit(1);
    }
    console.log(`collision-bin: OK, up to date (${desc})`);
} else {
    const tmp = COLLISION_BIN_PATH + '.tmp';
    writeFileSync(tmp, bin);
    renameSync(tmp, COLLISION_BIN_PATH);
    console.log(`collision-bin: wrote ${COLLISION_BIN_PATH} (${desc})`);
}
