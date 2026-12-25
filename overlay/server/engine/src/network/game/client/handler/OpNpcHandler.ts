import * as rsbuf from '#/network/rsbuf/index.js';

import NpcType from '#/cache/config/NpcType.js';
import { Interaction } from '#/engine/entity/Interaction.js';
import { NetworkPlayer } from '#/engine/entity/NetworkPlayer.js';
import ServerTriggerType from '#/engine/script/ServerTriggerType.js';
import World from '#/engine/World.js';
import ClientGameMessageHandler from '#/network/game/client/ClientGameMessageHandler.js';
import OpNpc from '#/network/game/client/model/OpNpc.js';
import UnsetMapFlag from '#/network/game/server/model/UnsetMapFlag.js';

// rs-sdk OFFLINE SIM: SIM_OP_LOG=1 says why an npc click was thrown away (default off)
const OP_LOG = process.env.SIM_OP_LOG === '1';
const rejected = (player: NetworkPlayer, slot: number, why: string): void => { if (OP_LOG) console.log(`[op-log] tick ${World.currentTick} ${player.username}: npc click on ${slot} rejected: ${why}`); };

export default class OpNpcHandler extends ClientGameMessageHandler<OpNpc> {
    handle(message: OpNpc, player: NetworkPlayer): boolean {
        const { npcSlot } = message;

        if (player.delayed) {
            // normal: cannot interact while delayed
            rejected(player, npcSlot, 'player delayed');
            player.write(new UnsetMapFlag());
            return false;
        }

        const npc = World.getNpc(npcSlot);
        if (!npc) {
            // bad client or lag: npc does not exist
            rejected(player, npcSlot, 'no such npc');
            player.write(new UnsetMapFlag());
            return false;
        } else if (npc.delayed) {
            // normal: cannot interact with delayed npcs
            rejected(player, npcSlot, 'npc delayed');
            player.write(new UnsetMapFlag());
            return false;
        }

        if (!rsbuf.hasNpc(player.slot, npc.nid)) {
            // bad client or lag: npc is not visible on client
            rejected(player, npcSlot, "not in the player's npc list");
            player.write(new UnsetMapFlag());
            return false;
        }

        let npcType = NpcType.get(npc.type);
        if (npcType.multinpc.length > 0) {
            // the player sees (and clicks on) a different npc depending on a varp or varbit
            const state = npcType.multivarbit !== -1 ? player.getVarBit(npcType.multivarbit) : npcType.multivarp !== -1 ? (player.getVar(npcType.multivarp) as number) : -1;
            const multi = npcType.multinpc[state] ?? -1;
            if (multi === -1) {
                // bad client or lag: npc is not visible on client
                player.write(new UnsetMapFlag());
                return false;
            }

            npcType = NpcType.get(multi);
        }

        if (!npcType.op || npcType.op[message.op - 1] === null || npcType.op[message.op - 1] === 'hidden') {
            // bad client: not a valid npc option
            rejected(player, npcSlot, 'no such option');
            player.write(new UnsetMapFlag());
            return false;
        }

        const trigger: ServerTriggerType = ServerTriggerType.APNPC1 + (message.op - 1);
        player.clearPendingAction();
        player.setInteraction(Interaction.ENGINE, npc, trigger);
        player.opcalled = true;
        if (OP_LOG) console.log(`[op-log] tick ${World.currentTick} ${player.username}: npc click on ${npcSlot} op ${message.op} accepted at ${player.x},${player.z} npc ${npc.x},${npc.z}`);
        return true;
    }
}
