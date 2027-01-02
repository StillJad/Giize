import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, GuildMember, ModalBuilder, PermissionFlagsBits, TextInputBuilder, TextInputStyle, type Interaction, type Message } from "discord.js";
import { redactConnectionDetails } from "./ServerContext.js";
import { config } from "../../config/config.js";
import { sqlite } from "../../database/database.js";

sqlite.exec(`CREATE TABLE IF NOT EXISTS member_initiated_dms (
  user_id TEXT PRIMARY KEY, channel_id TEXT NOT NULL
);`);

export function memberStartedDm(userId: string) {
  return Boolean(sqlite.prepare("SELECT 1 FROM member_initiated_dms WHERE user_id=?").get(userId));
}

const staffChannelId = () => process.env.STAFF_CHAT_CHANNEL_ID ?? "1513905025678704671";
const noMentions = { parse: [] as never[], repliedUser: false };

export async function forwardMemberDm(message: Message) {
  if (message.channel.type !== ChannelType.DM || message.author.bot || message.system) return;
  const guild = await message.client.guilds.fetch(config.guildId);
  const channel = await guild.channels.fetch(staffChannelId());
  if (channel?.type !== ChannelType.GuildText || channel.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)) {
    await message.reply("Staff messaging is unavailable right now.");
    return;
  }

  const user = message.author;
  const known = memberStartedDm(user.id);
  if (!known) {
    await message.reply("Messages you send here are shared with server staff so they can help you.");
  }

  const button = new ButtonBuilder().setCustomId("staff-dm:open:" + user.id).setLabel("Reply").setStyle(ButtonStyle.Primary);
  await channel.send({
    embeds: [{
      title: "Message to Event Bot",
      author: { name: user.username + " (" + user.id + ")", icon_url: user.displayAvatarURL() },
      description: message.content.slice(0, 4000) || "(Attachment only)",
      fields: message.attachments.size ? [{ name: "Attachments", value: message.attachments.map(file => file.url).join("\n").slice(0, 1024) }] : [],
    }],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)],
    allowedMentions: noMentions,
  });
  sqlite.prepare("INSERT OR REPLACE INTO member_initiated_dms VALUES (?, ?)").run(user.id, message.channelId);
}

export async function handleInboxInteraction(interaction: Interaction) {
  if ((!interaction.isButton() && !interaction.isModalSubmit()) || !interaction.customId.startsWith("staff-dm:")) return;
  if (interaction.guildId !== config.guildId || interaction.channelId !== staffChannelId() ||
      !(interaction.member instanceof GuildMember) ||
      (!interaction.member.permissions.has(PermissionFlagsBits.Administrator) && !interaction.member.roles.cache.has(config.staffRoleId))) {
    await interaction.reply({ content: "This control is for staff in the staff chat.", flags: 64 });
    return;
  }

  const [, action, recipient] = interaction.customId.split(":");
  if (!memberStartedDm(recipient)) {
    await interaction.reply({ content: "The member needs to message the bot first.", flags: 64 });
    return;
  }
  if (action === "open" && interaction.isButton()) {
    const input = new TextInputBuilder().setCustomId("response").setLabel("Staff reply").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1900);
    await interaction.showModal(new ModalBuilder().setCustomId("staff-dm:send:" + recipient).setTitle("Reply to member")
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input)));
  }
  if (action === "send" && interaction.isModalSubmit()) {
    await interaction.deferReply({ flags: 64 });
    const text = redactConnectionDetails(interaction.fields.getTextInputValue("response").trim());
    if (!text) {
      await interaction.editReply("Enter a reply first.");
      return;
    }
    const row = sqlite.prepare("SELECT channel_id FROM member_initiated_dms WHERE user_id=?").get(recipient) as { channel_id: string };
    const dm = await interaction.client.channels.fetch(row.channel_id);
    if (dm?.type !== ChannelType.DM || dm.recipientId !== recipient) {
      await interaction.editReply("The original DM is unavailable.");
      return;
    }
    const sent = await dm.send({ content: "**Staff reply**\n" + text, allowedMentions: noMentions }).catch(() => null);
    if (!sent) {
      await interaction.editReply("The member couldn't receive the reply.");
      return;
    }
    await interaction.editReply("Reply sent.");
    if (interaction.channel?.isSendable()) {
      await interaction.channel.send({ content: `Staff reply from <@${interaction.user.id}> to <@${recipient}>\n${text}`, allowedMentions: noMentions });
    }
  }
}
