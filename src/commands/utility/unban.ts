import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Unban a user by Discord ID.")
    .addStringOption((option) =>
      option
        .setName("user_id")
        .setDescription("Discord user ID to unban.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("reason")
        .setDescription("Reason for the unban.")
        .setRequired(false)
        .setMaxLength(1000),
    ),
  async execute(interaction) {
    await moderationService.unban(
      interaction,
      interaction.options.getString("user_id", true),
      interaction.options.getString("reason") ?? "No reason provided.",
    );
  },
};
