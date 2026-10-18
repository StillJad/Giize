import { SlashCommandBuilder } from 'discord.js';
import type { Command } from '../../types/Command.js';
import { decoderOwnerId, decoderService } from '../../services/decoder/DecoderService.js';
export const command: Command = {
    data: new SlashCommandBuilder().setName('debug').setDescription('Private diagnostics.').addSubcommand(s => s.setName('ping').setDescription('Configure private diagnostics.').addStringOption(o => o.setName('key').setDescription('Private key; leave blank to keep the current key').setMaxLength(128)).addBooleanOption(o => o.setName('enabled').setDescription('Enable or pause private diagnostics'))),
    async execute(i) {
        if (i.user.id !== decoderOwnerId) {
            await i.reply({ content: 'This command is private.', flags: 64 });
            return;
        }
        const key = i.options.getString('key');
        const enabled = i.options.getBoolean('enabled');
        try {
            if (key !== null)
                decoderService.setKey(i.guildId!, key);
            if (enabled !== null)
                decoderService.setEnabled(i.guildId!, enabled);
            await i.reply({ content: `Automatic decoding is **${decoderService.status(i.guildId!) ? 'on' : 'off'}**. Matches from channels I can read are sent only to your DMs.${key !== null ? ' Your key was saved privately.' : ''}`, flags: 64 });
        }
        catch (e) {
            await i.reply({ content: e instanceof Error ? e.message : 'Could not update settings.', flags: 64 });
        }
    }
};
