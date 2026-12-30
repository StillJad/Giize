import { PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { sqlite } from "../../database/database.js";
import { redactConnectionDetails } from "../../services/community/ServerContext.js";
import type { Command } from "../../types/Command.js";

export const command: Command = {
  data: new SlashCommandBuilder().setName("myapplication").setDescription("Privately check your event application status."),
  async execute(interaction) {
    const rows = sqlite.prepare(`SELECT e.title, e.channel_id, a.status FROM event_applications a
      JOIN events e ON e.id=a.event_id
      WHERE a.guild_id=? AND a.discord_id=? AND e.status='scheduled'
      ORDER BY a.created_at DESC LIMIT 10`).all(interaction.guildId, interaction.user.id) as { title: string; channel_id: string; status: string }[];
    const lines = rows.filter(row => interaction.guild?.channels.cache.get(row.channel_id)?.permissionsFor(interaction.user.id)
      ?.has(PermissionFlagsBits.ViewChannel)).map(row => `• ${redactConnectionDetails(row.title).slice(0,100)} — ${row.status}`);
    await interaction.reply({
      content: lines.join("\n") || "You have no applications for events you can currently see.",
      flags: 64,
      allowedMentions: { parse: [] },
    });
  },
};
