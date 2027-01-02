import { Events } from "discord.js";
import { client } from "../client.js";
import { respondToMention } from "../services/community/MentionChat.js";
import { forwardMemberDm, handleInboxInteraction } from "../services/community/StaffInbox.js";
import { logger } from "../utils/logger.js";

client.on(Events.MessageCreate, message => {
  void respondToMention(message).catch(error => logger.warn("Mention chat reply failed.", error));
});

client.on(Events.MessageCreate, message => {
  if (!message.inGuild()) void forwardMemberDm(message).catch(error => logger.warn("Staff inbox forwarding failed.", error));
});
client.on(Events.InteractionCreate, interaction => {
  void handleInboxInteraction(interaction).catch(error => logger.warn("Staff inbox reply failed.", error));
});
