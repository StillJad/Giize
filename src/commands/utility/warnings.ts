import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("warnings")
    .setDescription("View a member's active warnings.")
    .addUserOption((option) =>
      option
        .setName("user")
        .setDescription("Member to inspect.")
        .setRequired(true),
    )
    .addIntegerOption((o) =>
      o.setName("page").setDescription("Warnings page").setMinValue(1),
    ),
  async execute(interaction) {
    await moderationService.warnings(
      interaction,
      interaction.options.getUser("user", true),
      interaction.options.getInteger("page") ?? 1,
    );
  },
};
