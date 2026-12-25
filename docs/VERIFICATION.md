# Verification

What was checked for version 2, on 24 December 2026, with a fresh `git clone` of rs-sdk at `d2bdcffea` in an empty folder and
only the commands of the README. Machine: one desktop PC; Linux = Ubuntu 24.04 under WSL2, bun 1.4.3; Windows 11, bun 1.3.9.

| check | Linux | Windows |
|---|---|---|
| install | 500 files added, 22 upstream files patched, 0 failed | the same |
| load every launcher (`--supply`) | 72 of 72 | 72 of 72 |
| unit tests before the first engine start | 1035 pass, 0 fail | 1035 pass, 0 fail |
| first engine start, with building the game files | 11 s | 42 s |
| Rune Mysteries through `run-sim.ts` | complete, 221 ticks | complete, 219 ticks |
| unit tests after the first engine start | 1119 pass, 0 fail | 1119 pass, 0 fail |
| examples: one quest, seeded batch, walk and bank, brain simulator | all pass | not run |
| the seeded batch example (The Restless Ghost, 2 runs with chaos) | 2 of 2, 318 and 327 ticks | not run |
| `--remove` | `git status` clean, all upstream files as before | the same |

The unit tests on Linux ran in a network namespace without a way out, so they contact no server. One test is always skipped
(it needs a switch, `PF_TRAP_REAL=1`).

An engine start that is cut short during the first build was tried at 2, 4, 6 and 8 seconds: the next start builds the
files again and runs.

## The quests

Every quest launcher was run in the lockstep simulator on this version, with and without chaos switches. How often each one
passed, the ticks and the known limits are in [QUEST-RESULTS.md](QUEST-RESULTS.md). The notes file next to each launcher
(`run-<quest>.share.md`) also gives older measurements from development. A pass in the simulator is not a promise for a real
server: there, other players, lag and your own levels and items differ.

## Type check

`tsc` over `server/webclient/headless` reports no errors in the scripts. It reports 12 in the unit tests
(`sim/*.test.ts`, "Expected 1 arguments, but got 2"): the type package for bun that upstream installs is older than the
`beforeAll(fn, timeout)` form. The tests run fine.

## Not covered

- macOS was not tried.
- Newer upstream commits were not tried. The installer warns, and merges what it can.
