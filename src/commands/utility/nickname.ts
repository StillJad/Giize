import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("nickname")
    .setDescription("Update or reset a member's nickname.")
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("Member to update.")
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("nickname")
        .setDescription("New nickname. Omit to reset.")
        .setRequired(false)
        .setMaxLength(32),
    ),
  async execute(interaction) {
    await moderationService.nickname(
      interaction,
      interaction.options.getUser("user", true),
      interaction.options.getString("nickname"),
    );
  },
};
