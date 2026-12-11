import { SlashCommandBuilder } from "discord.js";
import type { Command } from "../../types/Command.js";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("caption")
    .setDescription("Start a caption contest for an image.")
    .addAttachmentOption((o) =>
      o.setName("image").setDescription("Image to caption").setRequired(true),
    ),
  async execute(i) {
    const image = i.options.getAttachment("image", true);
    if (
      !i.appPermissions?.has([
        "CreatePublicThreads",
        "SendMessagesInThreads",
      ]) ||
      !i.memberPermissions?.has(["AttachFiles", "CreatePublicThreads"]) ||
      i.channel?.isThread() ||
      !image.contentType?.startsWith("image/")
    ) {
      await i.reply({
        content:
          "Choose an image and a channel where you can attach files and create public threads.",
        flags: 64,
      });
      return;
    }
    const message = await i.reply({
      content:
        "**Caption this!** Submit one caption in the thread. Vote by reacting to your favorites.",
      embeds: [{ image: { url: image.url } }],
      fetchReply: true,
    });
    await message.startThread({
      name: "Caption submissions",
      autoArchiveDuration: 60,
    });
  },
};
