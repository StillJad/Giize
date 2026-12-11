import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";
import { voiceMenu } from "../../services/community/PrivateVoice.js";
export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("vc")
    .setDescription("Create your private voice room or open its controls.")
    .addIntegerOption((o) =>
      o
        .setName("limit")
        .setDescription("Member limit (0 for unlimited)")
        .setMinValue(0)
        .setMaxValue(99),
    )
    .addBooleanOption((o) =>
      o
        .setName("locked")
        .setDescription("Lock to invited members, or open to everyone"),
    ),
  execute: voiceMenu,
};
