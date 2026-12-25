// CHILD of leaf-seal-replan.test.ts (a synchronous spin cannot be timed out in-process: the test runs this with a kill
// timer). The live Sinclair-mansion freeze state, offline: the bot upstairs at (2744,3576,L1) after the stall opener opened
// doors 1533 @(2741,3578) and @(2739,3578); their open leaves 1534 wall (2741,3577) and (2739,3577) on the WEST side, the
// Prints one JSON line: { ms, legs, leafCut, stats }.
import { initPathfinding } from '../../../../sdk/pathfinding';
import * as navgrid from '../../../../sdk/navgrid/index';
import { addLiveLeaf } from '../../../../sdk/navgrid/live-leaves';
import * as levels from '../../../../sdk/navgrid/levels';
initPathfinding(); navgrid.init();
const goal = process.env.LSP_GOAL === 'edge' ? { level: 0, x: 3094, z: 3491 } : { level: 0, x: 2655, z: 3286 };   // Edgeville / Ardougne south bank
const from = { level: 1, x: 2744, z: 3576 };
const opts = { graph: 'v3' as const, reachGate: true, maxPortals: 20 };   // LB_PLAN_OPTS with LB_GRAPH=v3
// door was opened. Leaves added before the first plan would be IN the labels and the gate would refuse in ~0 ms (why the
// first offline repro of this freeze came back fast).
levels.planMultiLevel(from, goal, { ...opts, cache: false });
if (process.env.LSP_LEAVES !== '0') { addLiveLeaf(1, 2741, 3577, 0, 0, 1534); addLiveLeaf(1, 2739, 3577, 0, 0, 1534); }
const t = performance.now();
const r = levels.planMultiLevel(from, goal, opts);
const ms = Math.round(performance.now() - t);
const stats = typeof (levels as any).planCapStats === 'function' ? (levels as any).planCapStats() : null;
console.log('LSP ' + JSON.stringify({ ms, legs: r ? r.length : null, first: r?.[0]?.waypoints?.slice(-1)[0] ?? null, leafCut: (r?.[0] as any)?.leafCut ?? null, stats }));
