import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("say")
    .setDescription("Post a message as the bot in this channel.")
    .addStringOption(option => option.setName("message")
      .setDescription("Message to post").setRequired(true).setMaxLength(2000))
    .addStringOption(option => option.setName("reply_to")
      .setDescription("Message link or ID in this channel").setMaxLength(200)),
  async execute(interaction) {
    const content = interaction.options.getString("message", true);
    if (!content.trim() || !interaction.channel?.isSendable()) {
      await interaction.reply({
        content: "Enter a message in a channel where I can post.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const target = interaction.options.getString("reply_to")?.trim();
    const payload = { content, allowedMentions: { parse: [] as never[], repliedUser: false } };
    if (!target) {
      const message = await interaction.channel.send(payload);
      await interaction.editReply("Posted: " + message.url);
      return;
    }

    const link = target.match(/^https:\/\/(?:discord\.com|discordapp\.com)\/channels\/(\d+)\/(\d+)\/(\d+)$/);
    const id = /^\d{17,20}$/.test(target) ? target
      : link && link[1] === interaction.guildId && link[2] === interaction.channelId ? link[3] : null;
    if (!id) {
      await interaction.editReply("Use a message link or ID from this channel.");
      return;
    }

    const original = await interaction.channel.messages.fetch(id).catch(() => null);
    if (!original) {
      await interaction.editReply("I couldn’t find that message in this channel.");
      return;
    }
    const message = await original.reply({ ...payload, failIfNotExists: true });
    await interaction.editReply("Posted: " + message.url);
  },
};
