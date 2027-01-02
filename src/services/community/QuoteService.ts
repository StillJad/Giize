import { Resvg } from "@resvg/resvg-js";
import { MessageType, type Message } from "discord.js";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\x00-\x1f]/g, " ");

export function renderQuote(text: string, name: string, username: string, avatar?: Buffer) {
  const characters = Array.from(text);
  const words = (characters.slice(0, 420).join("") + (characters.length > 420 ? "…" : "")).match(/\S{1,32}/gu) ?? [];
  const lines: string[] = [];
  for (const word of words) {
    const last = lines.length - 1;
    if (last >= 0 && Array.from(lines[last] + " " + word).length <= 32) lines[last] += " " + word;
    else lines.push(word);
  }
  const height = Math.max(580, lines.length * 38 + 210);
  const top = (height - lines.length * 38 - 80) / 2;
  const portrait = avatar ? `<image href="data:image/png;base64,${avatar.toString("base64")}" width="570" height="${height}" preserveAspectRatio="xMidYMid slice"/>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}">
    <defs><linearGradient id="fade"><stop stop-color="#09090b" stop-opacity="0"/><stop offset="1" stop-color="#09090b"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="#09090b"/>
    ${portrait}<rect x="260" width="320" height="100%" fill="url(#fade)"/>
    <g font-family="DejaVu Sans, sans-serif">
      <text x="620" y="${top - 14}" font-size="90" fill="#54545c">“</text>
      ${lines.map((line, index) => `<text x="620" y="${top + index * 38}" font-size="29" fill="white">${escape(line)}</text>`).join("")}
      <text x="620" y="${top + lines.length * 38 + 26}" font-size="25" fill="#dedee5">— ${escape(name.slice(0, 50))}</text>
      <text x="620" y="${top + lines.length * 38 + 59}" font-size="19" fill="#a0a0aa">@${escape(username)}</text>
    </g></svg>`;
  return new Resvg(svg).render().asPng();
}

export async function quoteReply(message: Message) {
  if (!message.inGuild() || message.author.bot || message.content.trim().toLowerCase() !== ",quote") return;
  const options = { allowedMentions: { parse: [] as never[], repliedUser: false } };
  if (message.type !== MessageType.Reply || message.reference?.channelId !== message.channelId) {
    await message.reply({ ...options, content: "Reply to a message with `,quote` to make a quote image." });
    return;
  }
  const source = await message.fetchReference().catch(() => null);
  if (!source?.cleanContent.trim()) {
    await message.reply({ ...options, content: "I couldn’t find text in that message to quote." });
    return;
  }
  const url = source.member?.displayAvatarURL({ extension: "png", size: 512 }) ?? source.author.displayAvatarURL({ extension: "png", size: 512 });
  const avatar = await fetch(url, { signal: AbortSignal.timeout(3000) }).then(async response =>
    response.ok ? Buffer.from(await response.arrayBuffer()) : undefined
  ).catch(() => undefined);
  const image = renderQuote(source.cleanContent, source.member?.displayName ?? source.author.displayName, source.author.username, avatar);
  await message.reply({ ...options, files: [{ attachment: image, name: "quote.png" }] });
}
