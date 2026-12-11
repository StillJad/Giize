import { SlashCommandBuilder } from "discord.js";
import { Resvg } from "@resvg/resvg-js";
import type { Command } from "../../types/Command.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("quote")
    .setDescription("Turn a message in this channel into a quote card.")
    .addStringOption((o) =>
      o
        .setName("message")
        .setDescription("Message ID or link from this channel")
        .setRequired(true),
    ),
  async execute(i) {
    const input = i.options.getString("message", true);
    const link = input.match(
      /^https:\/\/discord\.com\/channels\/(\d+)\/(\d+)\/(\d+)$/,
    );
    const id = /^\d{17,20}$/.test(input)
      ? input
      : link && link[1] === i.guildId && link[2] === i.channelId
        ? link[3]
        : null;
    if (
      !id ||
      !i.channel?.isTextBased() ||
      !i.memberPermissions?.has("ReadMessageHistory")
    ) {
      await i.reply({
        content: "Use a message ID or link from this channel.",
        flags: 64,
      });
      return;
    }
    await i.deferReply();
    const message = await i.channel.messages.fetch(id).catch(() => null);
    if (!message?.cleanContent.trim()) {
      await i.editReply("Choose a message with text.");
      return;
    }
    const words = message.cleanContent.slice(0, 400).match(/\S{1,40}/gu) ?? [];
    const lines: string[] = [];
    for (const word of words) {
      const last = lines.length - 1;
      if (last >= 0 && lines[last].length + word.length < 45)
        lines[last] += " " + word;
      else lines.push(word);
    }
    const escape = (s: string) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/[\x00-\x1f]/g, " ");
    const height = 150 + lines.length * 40;
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="' +
      height +
      '"><rect width="100%" height="100%" fill="#222538"/><g fill="white" font-family="DejaVu Sans" font-size="32">' +
      lines
        .map(
          (s, k) =>
            '<text x="44" y="' + (65 + k * 40) + '">' + escape(s) + "</text>",
        )
        .join("") +
      '<text x="44" y="' +
      (height - 40) +
      '" fill="#b9bbff" font-size="24">— ' +
      escape(message.author.username) +
      "</text></g></svg>";
    const stdout = new Resvg(svg).render().asPng();
    await i.editReply({
      content: message.url,
      files: [{ attachment: stdout, name: "quote.png" }],
      allowedMentions: { parse: [] },
    });
  },
};
