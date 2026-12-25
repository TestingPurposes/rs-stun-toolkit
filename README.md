# rs-sdk-stun-toolkit, version 2

An add-on for [rs-sdk](https://github.com/MaxBittker/rs-sdk), the bot SDK for a private 2004-2005 RuneScape server. It adds:

- a client without a browser (`LeanBot`): a bot is one small process, no rendering;
- a route planner for the whole map, with doors, ladders, ships and teleports;
- a **local simulator**: the real game engine on your own machine, running as fast as the bots can answer, with
  switches that add lag, lost connections and closed doors;
- a second, engine-free simulator for unit tests of bot logic;
- **70 quests played from start to end** by scripts, 72 launchers in all.

It fits one upstream version: commit `d2bdcffea` (23 December 2026; client protocol 289, game content 291). On another
commit the installer tells you what differs and merges what it can.

## Install

You need [git](https://git-scm.com) and [bun](https://bun.sh) 1.3.9 or newer (`npm install -g bun` also works), about 2 GB
of disk, and for the simulator 1.5 GB of free memory. Put this folder and the rs-sdk checkout next to each other. Run the
lines one by one; they are the same on Linux, macOS and Windows (PowerShell):

```sh
git clone -c core.autocrlf=input https://github.com/MaxBittker/rs-sdk
git -C rs-sdk checkout d2bdcffea
bun rs-sdk-stun-toolkit/install.ts rs-sdk
```

Keep `core.autocrlf=input` on Windows: with Windows line endings the engine cannot build its game files. If this folder
has another name on your disk, use that name in the third line.

## Run your first quest

Terminal 1, the local game server (the first start builds the game files, about a minute; wait for `World ready`):

```sh
cd rs-sdk
bun tools/lockstep/sim-engine.ts
```

Terminal 2:

```sh
cd rs-sdk/server/webclient
bun ../../tools/lockstep/run-sim.ts headless/speedrun/legs/qp/rebuild/run-rune-mysteries.ts
```

It makes a fresh account on your local server, plays Rune Mysteries and ends with `QUEST COMPLETE in ... ticks`. Nothing
leaves your machine. Stop the server with Ctrl+C. The unit tests need no server and take 2 to 5 minutes:

```sh
bun headless/sim/run-tests.ts
```

## Remove

```sh
bun rs-sdk-stun-toolkit/install.ts rs-sdk --remove
```

This deletes the added files and puts the upstream files back; `git status` is clean again. A file you changed after the
install is kept and named. `node_modules`, the built game files and `logs/` stay (git ignores them).

## Where to read on

| you want to | read |
|---|---|
| pick a quest, see what it needs | [docs/QUESTS.md](docs/QUESTS.md), then the `.share.md` file next to its launcher |
| see how often each quest passed, with ticks and known limits | [docs/QUEST-RESULTS.md](docs/QUEST-RESULTS.md) |
| use the simulator: seeds, batches, chaos switches | [docs/SIM.md](docs/SIM.md) |
| write your own bot | [examples/walk-and-bank.ts](examples/walk-and-bank.ts) (30 lines), then [GUIDE.md](GUIDE.md) |
| test bot logic without the engine | [docs/BRAIN-SIM.md](docs/BRAIN-SIM.md) |
| see what was tested, and how | [docs/VERIFICATION.md](docs/VERIFICATION.md) |

## New since version 1

- Moved to upstream `d2bdcffea`, a newer commit than version 1. The server now lets npc hits close dialogs; the quest scripts
  and the talk helpers handle that.
- One more quest: Creature of Fenkenstrain. Most other quest scripts got fixes, above all Legends' Quest, Regicide,
  Monkey Madness, Nature Spirit and Troll Stronghold: they recover from a full pack, a lost connection or a half-done quest
  in more places.
- Route planner: skill-locked doors, more stairs, no walking through the air on upper floors, no surprise walks
  through the Wilderness, and it gives up fast when there is no route.
- Test and simulator processes refuse to contact a server that is not local.
- After a lost connection or a server restart the quest launchers log in again and go on.
- Every launcher was run again, with and without chaos switches: [docs/QUEST-RESULTS.md](docs/QUEST-RESULTS.md).
- `--remove`.

From version 1, start with a fresh rs-sdk clone at the new commit.

## Known limits

- **Not every quest passes every time.** [docs/QUEST-RESULTS.md](docs/QUEST-RESULTS.md) has the numbers for all 72 launchers.
- **Monkey Madness** is the hardest one: 12 of 12 runs without chaos and 12 of 12 with chaos passed after the last fixes, and before
  them about 1 run in 9 failed. Take as much food as fits. If it stops, start it again with `MM_START=<stage>`; the
  stage names are the `ORDER` list in `run-monkey-madness.ts`.
- **Death Plateau, the short launcher** (`quests-share/`): bring the Blurberry Special from its list. Harold drinks it and loses
  every dice roll. Without it the dice are luck, and some runs lose all their coins.
- **Lost City** stops before the tree spirit when too much food is gone (1 of 16 runs). Bring food for the unarmed fight.
- **Regicide** logs out and in once. The game starts the King's messenger only at a login after Underground Pass.
- **Two accounts** are needed for Shield of Arrav and Hero's Quest. In the simulator the launcher makes both.
- **Legends' Quest** needs its items in several hand-offs; in the simulator they are given, on a server you must plan them.
- **Chaos switches** (`--chaos`) are harsher than a normal day: a script that passes without them can still fail with them.
- This is a snapshot, not a maintained product. Treat the quest scripts as a starting point.

## On a real server

`bun <launcher> --live <account>` reads `bots/<account>/bot.env` (`BOT_USERNAME`, `PASSWORD`, `SERVER`), the same file
rs-sdk uses, and blocks every staff command. `LC_HOST=<host:port>` picks the server; **without it the public demo is used**.
Check that server's rules on bots first. Print what to carry with `--supply`.

## Install options

`bun install.ts <rs-sdk checkout> [--dry-run] [--no-bun-install] [--force] [--remove]`

New files are copied in. The few upstream files the toolkit changes (`"kind": "patched"` in `MANIFEST.json`) are replaced only while
they are untouched; otherwise the change is merged from `patches/`, and if that fails the file is left alone and named.
`--force` overwrites it, with a backup in `<checkout>/.stun-toolkit/`. Installing twice does no harm. The engine changes do
nothing until a `SIM_*` variable or `LOCAL_STAFF_LEVEL` turns them on.

## Licence

The code is MIT ([LICENSE](LICENSE)), as is rs-sdk. **The game data is not**: maps, item tables and the like come from the
original game and belong to Jagex Ltd. See [NOTICE](NOTICE) before you pass this on.
