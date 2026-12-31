import { PermissionFlagsBits, type Message } from "discord.js";
import { config } from "../../config/config.js";
import { sqlite } from "../../database/database.js";

sqlite.exec(`CREATE TABLE IF NOT EXISTS server_guide (
  guild_id TEXT NOT NULL, topic TEXT NOT NULL, answer TEXT NOT NULL,
  PRIMARY KEY (guild_id, topic)
);`);

const jadAccounts = new Set(
  (process.env.BOT_JAD_USER_IDS ?? "1373667209099870258,755954422600695928").split(",").map(id => id.trim())
);

const connectionDetails = /\b(?:ip(?:\s*address)?(?:\s+and\s+port)?|(?:server|join|connection)\s+(?:ip|address|port|hostname)|port\s+number)\b/i;

export function asksForConnectionDetails(text: string) {
  return connectionDetails.test(text) || /\b(?:what|which|give|send|tell|show|need|know)(?:\s+\w+){0,6}\s+port\b/i.test(text);
}

export function redactConnectionDetails(text: string) {
  const values = [config.mcHost, process.env.SERVER_IP, process.env.MC_HOST, String(config.mcPort), process.env.SERVER_PORT, process.env.MC_PORT].filter((value): value is string => Boolean(value));
  let clean = text;
  for (const value of new Set(values)) {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = /^\d+$/.test(value) ? `(?<![0-9])${escaped}(?![0-9])` : escaped;
    clean = clean.replace(new RegExp(pattern, "gi"), "[private]");
  }
  return clean.replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g, "[private]");
}

export async function serverContext(message: Message<true>, reference: Message | null, prompt: string) {
  const { guild, channel } = message;
  const owner = await guild.fetchOwner().catch(() => null);
  const mentioned = [...message.mentions.parsedUsers.keys()].filter(id => id !== message.client.user.id);
  const members = await Promise.all([...new Set([message.author.id, ...mentioned])].slice(0, 5)
    .map(id => guild.members.fetch({ user: id, force: true }).catch(() => null)));
  const memberDetails = members.flatMap(member => member ? [{
    id: member.id, name: member.displayName, username: member.user.username,
    roles: member.roles.cache.filter(role => role.id !== guild.id).map(role => role.name).slice(0, 20),
    owner: member.id === guild.ownerId,
    knownAsJad: jadAccounts.has(member.id),
  }] : []);

  const canReadHistory = channel.permissionsFor(message.author)?.has(PermissionFlagsBits.ReadMessageHistory);
  const selected: Message[] = [];
  if (canReadHistory) {
    const searchOlder = /\b(?:earlier|previously|yesterday|last week|what did i miss|search this chat)\b/i.test(prompt);
    let before = message.id;
    for (let page = 0; page < (searchOlder ? 4 : 1); page++) {
      const batch = await channel.messages.fetch({ limit: 25, before }).catch(() => null);
      if (!batch?.size) break;
      selected.push(...batch.values());
      before = batch.last()!.id;
    }
    selected.reverse();
    if (reference?.channelId === message.channelId && !selected.some(item => item.id === reference.id)) selected.push(reference);
  }

  const reactions = canReadHistory && reference && /\breact(?:ed|ions?)?\b/i.test(prompt)
    ? await Promise.all([...reference.reactions.cache.values()].slice(0, 5).map(async reaction => ({
        emoji: reaction.emoji.name,
        users: (await reaction.users.fetch({ limit: 25 }).catch(() => null))?.map(user => user.username) ?? [],
        total: reaction.count,
      })))
    : [];
  const events = sqlite.prepare(`SELECT event_number, title, start_timestamp, end_timestamp, channel_id, message_id, host_id
    FROM events WHERE guild_id=? AND status='scheduled' AND end_timestamp>=? ORDER BY start_timestamp LIMIT 15`).all(guild.id, Date.now()) as
    { event_number: number; title: string; start_timestamp: number; end_timestamp: number; channel_id: string; message_id: string; host_id: string }[];
  const readableEvents = events.filter(event => {
    const room = guild.channels.cache.get(event.channel_id);
    return room?.permissionsFor(message.author)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]);
  }).slice(0, 5).map(event => ({
    event: event.event_number, title: event.title, host: guild.members.cache.get(event.host_id)?.displayName ?? event.host_id,
    start: `<t:${Math.floor(event.start_timestamp / 1000)}:F>`,
    end: `<t:${Math.floor(event.end_timestamp / 1000)}:F>`,
    status: Date.now() >= event.start_timestamp ? "within scheduled event window" : "upcoming",
    announcement: `https://discord.com/channels/${guild.id}/${event.channel_id}/${event.message_id}`,
  }));

  const rows = sqlite.prepare("SELECT topic, answer FROM server_guide WHERE guild_id=? ORDER BY topic LIMIT 40").all(guild.id) as { topic: string; answer: string }[];
  const keywords = new Set(prompt.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  const guide = rows.filter(row => row.topic.toLowerCase().split(/\W+/).some(word => keywords.has(word))).slice(0, 5);
  return redactConnectionDetails(JSON.stringify({
    server: guild.name,
    owner: owner ? { id: owner.id, displayName: owner.displayName, username: owner.user.username } : null,
    requesterIsJad: jadAccounts.has(message.author.id),
    serverOwnerId: guild.ownerId,
    jadAccountIds: [...jadAccounts],
    memberCount: guild.memberCount,
    members: memberDetails,
    guide,
    referenceReactions: reactions,
    events: readableEvents,
    history: selected.map(item => ({
      author: item.member?.displayName ?? item.author.username,
      message: item.cleanContent.slice(0, 240),
      reactions: item.reactions.cache.map(reaction => ({ emoji: reaction.emoji.name, count: reaction.count })).slice(0, 5),
    })),
  }));
}
