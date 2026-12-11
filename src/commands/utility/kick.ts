import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kick a member.")
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("Member to kick.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("reason")
        .setDescription("Reason for the kick.")
        .setRequired(false)
        .setMaxLength(1000),
    ),
  async execute(interaction) {
    await moderationService.kick(
      interaction,
      interaction.options.getUser("user", true),
      interaction.options.getString("reason") ?? "No reason provided.",
    );
  },
};
