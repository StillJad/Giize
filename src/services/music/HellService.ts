import { spawn } from "node:child_process";
import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
  StreamType,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import {
  ChannelType,
  type Guild,
  type ChatInputCommandInteraction,
} from "discord.js";
import { sqlite } from "../../database/database.js";
import { logger } from "../../utils/logger.js";

sqlite.exec(
  "CREATE TABLE IF NOT EXISTS hell_rooms (guild TEXT PRIMARY KEY, channel TEXT NOT NULL, original_name TEXT NOT NULL)",
);
const active = new Map<string, () => void>();
const busy = new Set<string>();
export async function restoreHell(guild: Guild) {
  const stop = active.get(guild.id);
  active.delete(guild.id);
  stop?.();
  const row = sqlite
    .prepare("SELECT channel, original_name FROM hell_rooms WHERE guild=?")
    .get(guild.id) as { channel: string; original_name: string } | undefined;
  if (!row) return false;
  const room = await guild.channels.fetch(row.channel).catch((e: unknown) => {
    if ((e as { code?: number }).code === 10003) return null;
    throw e;
  });
  if (room?.name === "Hell" && room.name !== row.original_name)
    await room.setName(row.original_name);
  sqlite.prepare("DELETE FROM hell_rooms WHERE guild=?").run(guild.id);
  return true;
}
export async function hell(i: ChatInputCommandInteraction) {
  const guild = i.guild!;
  await i.deferReply({ flags: 64 });
  if (busy.has(guild.id)) {
    await i.editReply("A voice change is already running.");
    return;
  }
  busy.add(guild.id);
  try {
    if (i.options.getString("action") === "stop") {
      await i.editReply(
        (await restoreHell(guild))
          ? "Ambience stopped and room restored."
          : "Hell is already stopped.",
      );
      return;
    }
    const room = (await guild.members.fetch(i.user.id)).voice.channel;
    if (room?.type !== ChannelType.GuildVoice) {
      await i.editReply("Join a voice channel first.");
      return;
    }
    if (getVoiceConnection(guild.id)) {
      await i.editReply("Stop the current voice session first.");
      return;
    }
    await restoreHell(guild);
    sqlite
      .prepare("INSERT INTO hell_rooms VALUES(?,?,?)")
      .run(guild.id, room.id, room.name);
    try {
      await room.setName("Hell");
      const connection = joinVoiceChannel({
        guildId: guild.id,
        channelId: room.id,
        adapterCreator: guild.voiceAdapterCreator,
        selfDeaf: true,
      });
      const player = createAudioPlayer();
      const audio = spawn(
        "ffmpeg",
        [
          "-nostdin",
          "-loglevel",
          "error",
          "-f",
          "lavfi",
          "-i",
          "anoisesrc=color=brown:amplitude=0.16,lowpass=f=420,tremolo=f=0.3:d=0.65",
          "-ar",
          "48000",
          "-ac",
          "2",
          "-f",
          "s16le",
          "pipe:1",
        ],
        { stdio: ["ignore", "pipe", "ignore"] },
      );
      const cleanup = () => {
        audio.kill();
        player.stop(true);
        connection.destroy();
      };
      active.set(guild.id, cleanup);
      const ended = () => {
        if (active.get(guild.id) === cleanup)
          void restoreHell(guild).catch((e) =>
            logger.warn("Unable to restore voice room.", e),
          );
      };
      audio.on("error", ended);
      player.on("error", ended);
      connection.on(VoiceConnectionStatus.Disconnected, ended);
      connection.subscribe(player);
      await entersState(connection, VoiceConnectionStatus.Ready, 15000);
      player.play(
        createAudioResource(audio.stdout, { inputType: StreamType.Raw }),
      );
      await entersState(player, AudioPlayerStatus.Playing, 10000);
      player.once(AudioPlayerStatus.Idle, ended);
    } catch (e) {
      await restoreHell(guild);
      throw e;
    }
    await i.editReply(
      "Hell is playing. Use `/hell action:stop` to restore the room.",
    );
  } finally {
    busy.delete(guild.id);
  }
}
