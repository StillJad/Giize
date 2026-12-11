import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { hell } from "../../services/music/HellService.js";
export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("hell")
    .setDescription("Play hell ambience in your voice channel.")
    .addStringOption((o) =>
      o
        .setName("action")
        .setDescription("Start or stop the ambience")
        .addChoices(
          { name: "Start", value: "start" },
          { name: "Stop", value: "stop" },
        ),
    ),
  execute: hell,
};
