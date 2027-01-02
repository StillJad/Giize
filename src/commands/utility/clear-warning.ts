import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("clear-warning")
    .setDescription("Clear one warning by ID.")
    .addIntegerOption((option) =>
      option
        .setName("warning_id")
        .setDescription("Warning ID to clear.")
        .setRequired(true)
        .setMinValue(1),
    ),
  async execute(interaction) {
    await moderationService.clearWarning(
      interaction,
      interaction.options.getInteger("warning_id", true),
    );
  },
};
