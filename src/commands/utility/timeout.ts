import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Timeout a member.")
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("Member to timeout.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("duration")
        .setDescription("Duration like 10m, 1h, 2h 30m, 1d, or 7d.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("reason")
        .setDescription("Reason for the timeout.")
        .setRequired(false)
        .setMaxLength(1000),
    ),
  async execute(interaction) {
    await moderationService.timeout(
      interaction,
      interaction.options.getUser("user", true),
      interaction.options.getString("duration", true),
      interaction.options.getString("reason") ?? "No reason provided.",
    );
  },
};
