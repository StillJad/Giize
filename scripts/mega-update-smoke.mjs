import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ChannelType,
  PermissionFlagsBits,
  PermissionsBitField,
} from "discord.js";

const dir = mkdtempSync(join(tmpdir(), "event-mega-"));
process.env.DATABASE_PATH = join(dir, "test.db");
const { sqlite } = await import("../dist/database/database.js");
try {
  const commands = await (
    await import("../dist/handlers/CommandHandler.js")
  ).loadCommands();
  for (const name of ["vc", "caption", "quote", "report", "verify", "status"])
    assert.equal(
      commands.get(name).data.toJSON().default_member_permissions,
      null,
    );
  for (const name of [
    "hell",
    "play",
    "timeout",
    "untimeout",
    "kick",
    "ban",
    "unban",
    "warn",
    "clear-warnings",
  ])
    assert.equal(
      commands.get(name).data.toJSON().default_member_permissions,
      "8",
    );
  const permissions = new PermissionsBitField(
    PermissionFlagsBits.Administrator,
  );
  let result;
  const base = {
    inGuild: () => true,
    guildId: "123",
    channelId: "456",
    user: { id: "owner" },
    memberPermissions: permissions,
    reply: async (p) => {
      result = p;
    },
    editReply: async (p) => {
      result = p;
    },
    deferReply: async () => {},
  };
  await commands
    .get("quote")
    .execute({
      ...base,
      options: { getString: () => "11111111111111111" },
      channel: {
        isTextBased: () => true,
        messages: {
          fetch: async () => ({
            cleanContent: "Testing <text> & a quote",
            author: { username: "member" },
            url: "https://discord.com/channels/123/456/11111111111111111",
          }),
        },
      },
    });
  assert.equal(result.files[0].attachment.subarray(1, 4).toString(), "PNG");
  await commands.get("report").execute({
    ...base,
    showModal: async (m) => {
      result = m.toJSON();
    },
  });
  assert.equal(result.custom_id, "ticket_panel_open:report");

  const { voiceSelect, cleanVoice } =
    await import("../dist/services/community/PrivateVoice.js");
  sqlite
    .prepare("INSERT INTO private_voice_rooms VALUES(?,?,?)")
    .run("123", "owner", "room");
  let edits = 0,
    disconnects = 0,
    deletes = 0;
  const room = {
    id: "room",
    type: ChannelType.GuildVoice,
    isVoiceBased: () => true,
    members: new Map(),
    delete: async () => {
      deletes++;
    },
    permissionOverwrites: {
      edit: async () => {
        edits++;
      },
    },
  };
  const guild = {
    id: "123",
    channels: { fetch: async () => room },
    members: {
      fetch: async () => ({
        id: "guest",
        user: { bot: false },
        voice: {
          channelId: "room",
          disconnect: async () => {
            disconnects++;
          },
        },
      }),
    },
  };
  const menu = {
    ...base,
    guild,
    values: ["guest"],
    customId: "private-vc:kick:room",
  };
  await voiceSelect({ ...menu, user: { id: "stranger" } });
  assert.equal(edits, 0);
  await voiceSelect(menu);
  assert.equal(edits, 1);
  assert.equal(disconnects, 1);
  room.members.set("owner", {});
  await cleanVoice(guild, "room");
  assert.equal(deletes, 0);
  room.members.clear();
  await cleanVoice(guild, "room");
  assert.equal(deletes, 1);

  const { restoreHell } = await import("../dist/services/music/HellService.js");
  sqlite
    .prepare("INSERT INTO hell_rooms VALUES(?,?,?)")
    .run("123", "room", "Lobby");
  room.name = "Hell";
  room.setName = async (name) => (room.name = name);
  assert(await restoreHell(guild));
  assert.equal(room.name, "Lobby");
  assert.equal(await restoreHell(guild), false);
  console.log(
    "New command visibility, PNG quote rendering, report routing, private room permissions, cleanup, and original voice name restoration passed.",
  );
} finally {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
}
