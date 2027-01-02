import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("untimeout")
    .setDescription("Remove a member's active timeout.")
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("Member to update.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("reason")
        .setDescription("Reason for removing the timeout.")
        .setRequired(false)
        .setMaxLength(1000),
    ),
  async execute(interaction) {
    await moderationService.removeTimeout(
      interaction,
      interaction.options.getUser("user", true),
      interaction.options.getString("reason") ?? "No reason provided.",
    );
  },
};
