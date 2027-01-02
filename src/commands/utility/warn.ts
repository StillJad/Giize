import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Warn a member.")
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("Member to warn.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("reason")
        .setDescription("Reason for the warning.")
        .setRequired(true)
        .setMaxLength(1000),
    ),
  async execute(interaction) {
    await moderationService.warn(
      interaction,
      interaction.options.getUser("user", true),
      interaction.options.getString("reason", true),
    );
  },
};
