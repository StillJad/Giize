import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { moderationService } from "../../services/moderation/ModerationService.js";

const deleteMessageChoices = [
  { name: "0 hours", value: 0 },
  { name: "1 hour", value: 3600 },
  { name: "6 hours", value: 21600 },
  { name: "12 hours", value: 43200 },
  { name: "24 hours", value: 86400 },
  { name: "3 days", value: 259200 },
  { name: "7 days", value: 604800 },
];

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member.")
    .addUserOption((option) =>
      option.setName("user").setDescription("Member to ban.").setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName("reason")
        .setDescription("Reason for the ban.")
        .setRequired(false)
        .setMaxLength(1000),
    )
    .addIntegerOption((option) =>
      option
        .setName("delete_messages")
        .setDescription("How much recent message history to delete.")
        .setRequired(false)
        .addChoices(...deleteMessageChoices),
    ),
  async execute(interaction) {
    await moderationService.ban(
      interaction,
      interaction.options.getUser("user", true),
      interaction.options.getString("reason") ?? "No reason provided.",
      interaction.options.getInteger("delete_messages") ?? 0,
    );
  },
};
