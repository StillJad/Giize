import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { lobbyMusicService } from "../../services/music/LobbyMusicService.js";
export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play lobby music in your voice or Stage channel.")
    .addStringOption((o) =>
      o
        .setName("link")
        .setDescription("Public YouTube video or playlist URL")
        .setMaxLength(500),
    )
    .addStringOption((o) =>
      o
        .setName("action")
        .setDescription("Playback control")
        .addChoices(
          ...[
            "pause",
            "resume",
            "skip",
            "stop",
            "status",
            "volume",
            "loop",
          ].map((value) => ({ name: value, value })),
        ),
    )
    .addIntegerOption((o) =>
      o
        .setName("percent")
        .setDescription("Volume from 0 to 100")
        .setMinValue(0)
        .setMaxValue(100),
    )
    .addStringOption((o) =>
      o
        .setName("mode")
        .setDescription("Repeat mode")
        .addChoices(
          ...["off", "song", "playlist"].map((value) => ({
            name: value,
            value,
          })),
        ),
    ),
  execute: (interaction) => lobbyMusicService.execute(interaction),
};
