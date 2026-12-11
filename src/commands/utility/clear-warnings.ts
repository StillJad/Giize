import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("clear-warnings")
    .setDescription("Clear all warnings for a member.")
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("Member whose warnings should be cleared.")
        .setRequired(true),
    ),
  async execute(interaction) {
    await moderationService.requestClearWarnings(
      interaction,
      interaction.options.getUser("user", true),
    );
  },
};
