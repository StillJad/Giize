import {
  ActionRowBuilder,
  ChannelType,
  PermissionFlagsBits as P,
  UserSelectMenuBuilder,
  type ChatInputCommandInteraction,
  type Guild,
  type UserSelectMenuInteraction,
} from "discord.js";
import { sqlite } from "../../database/database.js";

sqlite.exec(
  "CREATE TABLE IF NOT EXISTS private_voice_rooms (guild TEXT NOT NULL, owner TEXT NOT NULL, channel TEXT PRIMARY KEY, UNIQUE(guild, owner))",
);
const creating = new Set<string>();
export async function voiceMenu(i: ChatInputCommandInteraction) {
  const guild = i.guild!;
  const key = guild.id + ":" + i.user.id;
  if (creating.has(key)) {
    await i.reply({ content: "Your room is opening.", flags: 64 });
    return;
  }
  creating.add(key);
  try {
    await i.deferReply({ flags: 64 });
    const member = await guild.members.fetch(i.user.id);
    const existing = sqlite
      .prepare(
        "SELECT channel FROM private_voice_rooms WHERE guild=? AND owner=?",
      )
      .get(guild.id, i.user.id) as { channel: string } | undefined;
    let room = existing
      ? await guild.channels.fetch(existing.channel).catch((error) => {
          if (error.code === 10003) return null;
          throw error;
        })
      : null;
    if (!room) {
      if (existing)
        sqlite
          .prepare("DELETE FROM private_voice_rooms WHERE channel=?")
          .run(existing.channel);
      if (!member.voice.channel) {
        await i.editReply(
          "Join a voice channel first so I can move you into your private room.",
        );
        return;
      }
      room = await guild.channels.create({
        name: member.displayName.slice(0, 80) + "’s VC",
        type: ChannelType.GuildVoice,
        permissionOverwrites: [
          { id: guild.id, deny: [P.ViewChannel, P.Connect] },
          { id: i.user.id, allow: [P.ViewChannel, P.Connect, P.Speak] },
          {
            id: i.client.user.id,
            allow: [
              P.ViewChannel,
              P.Connect,
              P.ManageChannels,
              P.MoveMembers,
              P.ManageRoles,
            ],
          },
        ],
      });
      try {
        sqlite
          .prepare("INSERT INTO private_voice_rooms VALUES(?,?,?)")
          .run(guild.id, i.user.id, room.id);
        await member.voice.setChannel(room);
      } catch (error) {
        await room.delete();
        sqlite
          .prepare("DELETE FROM private_voice_rooms WHERE channel=?")
          .run(room.id);
        throw error;
      }
    }
    if (room.type !== ChannelType.GuildVoice)
      throw new Error("Private room is unavailable.");
    const limit = i.options.getInteger("limit");
    if (limit !== null) await room.setUserLimit(limit);
    const locked = i.options.getBoolean("locked");
    if (locked !== null)
      await room.permissionOverwrites.edit(guild.id, {
        Connect: !locked,
        ViewChannel: !locked,
      });
    const components = ["invite", "kick", "transfer"].map((action) =>
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder()
          .setCustomId("private-vc:" + action + ":" + room.id)
          .setPlaceholder(
            action === "invite"
              ? "Give someone access"
              : action === "kick"
                ? "Remove someone’s access"
                : "Transfer room ownership",
          ),
      ),
    );
    await i.editReply({
      content: "Your private room: <#" + room.id + ">",
      components,
    });
  } finally {
    creating.delete(key);
  }
}
export async function voiceSelect(i: UserSelectMenuInteraction) {
  await i.deferReply({ flags: 64 });
  const [, action, id] = i.customId.split(":");
  if (
    !i.guild ||
    !sqlite
      .prepare(
        "SELECT 1 FROM private_voice_rooms WHERE guild=? AND owner=? AND channel=?",
      )
      .get(i.guild.id, i.user.id, id)
  ) {
    await i.editReply("Only the current room owner can use this menu.");
    return;
  }
  const room = await i.guild.channels.fetch(id);
  const target = await i.guild.members.fetch(i.values[0]);
  if (
    room?.type !== ChannelType.GuildVoice ||
    target.user.bot ||
    target.id === i.user.id
  ) {
    await i.editReply("Choose another member.");
    return;
  }
  if (action === "invite")
    await room.permissionOverwrites.edit(target, {
      ViewChannel: true,
      Connect: true,
      Speak: true,
    });
  else if (action === "transfer") {
    if (target.voice.channelId !== id) {
      await i.editReply("Choose someone currently in your room.");
      return;
    }
    if (
      sqlite
        .prepare("SELECT 1 FROM private_voice_rooms WHERE guild=? AND owner=?")
        .get(i.guild.id, target.id)
    ) {
      await i.editReply("That member already owns a room.");
      return;
    }
    await room.permissionOverwrites.edit(target, {
      ViewChannel: true,
      Connect: true,
      Speak: true,
    });
    const changed = sqlite
      .prepare(
        "UPDATE private_voice_rooms SET owner=? WHERE channel=? AND owner=?",
      )
      .run(target.id, id, i.user.id);
    await i.editReply(
      changed.changes
        ? "Ownership transferred. The new owner can open /vc."
        : "The room owner has changed.",
    );
    return;
  } else if (action === "kick") {
    await room.permissionOverwrites.edit(target, {
      Connect: false,
      ViewChannel: false,
    });
    if (target.voice.channelId === id)
      await target.voice.disconnect("Removed by private room owner");
  }
  await i.editReply(
    action === "invite"
      ? "Member added. Share the room link with them."
      : "Member removed.",
  );
}
export async function cleanVoice(guild: Guild, id: string) {
  if (
    !sqlite.prepare("SELECT 1 FROM private_voice_rooms WHERE channel=?").get(id)
  )
    return;
  const room = await guild.channels.fetch(id).catch((e: unknown) => {
    if ((e as { code?: number }).code === 10003) return null;
    throw e;
  });
  if (room?.isVoiceBased() && room.members.size) return;
  if (room) await room.delete("Private room is empty");
  sqlite.prepare("DELETE FROM private_voice_rooms WHERE channel=?").run(id);
}
