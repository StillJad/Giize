import { Events } from "discord.js";
import { client } from "../client.js";
import { respondToMention } from "../services/community/MentionChat.js";
import { logger } from "../utils/logger.js";

client.on(Events.MessageCreate, message => {
  void respondToMention(message).catch(error => logger.warn("Mention chat reply failed.", error));
});
