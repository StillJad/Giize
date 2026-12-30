import { SlashCommandBuilder } from "discord.js";
import { sqlite } from "../../database/database.js";
import { redactConnectionDetails } from "../../services/community/ServerContext.js";
import type { Command } from "../../types/Command.js";

export const command: Command = {
  data: new SlashCommandBuilder().setName("serverguide").setDescription("Save or remove an approved answer for Event Bot.")
    .addStringOption(option => option.setName("topic").setDescription("Keywords members use for this topic").setRequired(true).setMaxLength(80))
    .addStringOption(option => option.setName("answer").setDescription("Approved answer. Leave blank to remove the topic.").setMaxLength(600)),
  async execute(interaction) {
    const topic = interaction.options.getString("topic", true).trim().toLowerCase();
    const answer = interaction.options.getString("answer")?.trim();
    if (!topic || (answer && redactConnectionDetails(answer) !== answer)) {
      await interaction.reply({ content: "Use a topic and an answer without private connection details.", flags: 64 });
      return;
    }
    if (answer) sqlite.prepare("INSERT OR REPLACE INTO server_guide VALUES (?, ?, ?)").run(interaction.guildId, topic, answer);
    else sqlite.prepare("DELETE FROM server_guide WHERE guild_id=? AND topic=?").run(interaction.guildId, topic);
    await interaction.reply({ content: answer ? "Server guide answer saved." : "Server guide topic removed.", flags: 64 });
  },
};
