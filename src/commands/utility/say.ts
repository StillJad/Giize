import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("say")
    .setDescription("Post a message as the bot in this channel.")
    .addStringOption(option => option.setName("message")
      .setDescription("Message to post").setRequired(true).setMaxLength(2000)),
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
    const message = await interaction.channel.send({ content, allowedMentions: { parse: [] } });
    await interaction.editReply("Posted: " + message.url);
  },
};
