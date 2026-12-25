// is the bot in danger right now (attacked, underground, wilderness, low hp)?
import type { SpeedBot } from '../../../core.js';
import { lockAttackers } from '../spine/sp-lib.js';

/** wilderness: surface x2944-3391 z3520-3967, its dungeons (Edgeville / wildy dungeons) z 9920-10367 */
export function inWild(t: { x: number; z: number }): boolean {
    return t.x >= 2944 && t.x <= 3391 && ((t.z >= 3520 && t.z <= 3967) || (t.z >= 9920 && t.z <= 10367));
}
/** '' = safe; else why the bot is in danger right now */
export function dangerOf(bot: SpeedBot): string {
    const t = bot.tile(), hp = bot.stat('hitpoints');
    const why: string[] = [];
    const att = lockAttackers(bot);
    if (att.length) why.push(`attacked by ${att.map(a => `${a.type}@${a.x},${a.z}`).join(' ')}`);
    if (t.z >= 6400) why.push('underground');
    if (inWild(t)) why.push('wilderness');
    if (hp.level > 0 && hp.cur > 0 && hp.cur < hp.level * 0.5) why.push(`hp ${hp.cur}/${hp.level}`);
    return why.join(', ');
}
