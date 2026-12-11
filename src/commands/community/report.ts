import {
  ActionRowBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type { Command } from "../../types/Command.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("report")
    .setDescription("Open a private player report with Ticket Staff."),
  async execute(interaction) {
    const reason = new TextInputBuilder()
      .setCustomId("ticketIssue")
      .setLabel("Who are you reporting and what happened?")
      .setStyle(TextInputStyle.Paragraph)
      .setMaxLength(1000)
      .setRequired(true);
    await interaction.showModal(
      new ModalBuilder()
        .setCustomId("ticket_panel_open:report")
        .setTitle("Player report")
        .addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(reason),
        ),
    );
  },
};
