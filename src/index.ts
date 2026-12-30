import { quoteReply } from "./services/community/QuoteService.js";
import { restoreHell } from "./services/music/HellService.js";
import { cleanVoice, voiceSelect } from "./services/community/PrivateVoice.js";
import "dotenv/config";
import "./handlers/MentionChatHandler.js";
import { Events } from "discord.js";
import { client } from "./client.js";
import { config } from "./config/config.js";
import { sqlite } from "./database/database.js";
import "./handlers/AuditLogHandler.js";
import "./handlers/AutoModHandler.js";
import "./handlers/DecoderHandler.js";
import { loadCommands } from "./handlers/CommandHandler.js";
import "./handlers/ButtonHandler.js";
import "./handlers/ModalHandler.js";
import "./handlers/SelectMenuHandler.js";

import {openTicketBridge} from "./services/tickets/OpenTicketBridge.js";
import {levelRewardService} from "./services/community/LevelRewardService.js";
import { levelService } from "./services/community/LevelService.js";
import { autoModService } from "./services/automod/AutoModService.js";
import { reminderService } from "./services/events/ReminderService.js";
import { logger } from "./utils/logger.js";

const required = ["DISCORD_TOKEN", "CLIENT_ID", "GUILD_ID"] as const;
const missing = required.filter(key => !process.env[key]?.trim());
if (missing.length) throw new Error(`Missing configuration: ${missing.join(", ")}. Fill in .env before starting.`);

const commands = await loadCommands();
let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("Stopping Event Bot.");
  const timeout = setTimeout(() => process.exit(1), 10_000);
  timeout.unref();
  reminderService.stop();
  levelService.stop();
  try {
    client.destroy();
    sqlite.close();
  } finally {
    clearTimeout(timeout);
  }
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());

logger.info("✓ Connected to database");
logger.info("✓ Loaded configuration");
logger.info(`✓ Loaded commands (${commands.size})`);
logger.info("✓ Loaded events");
logger.info("✓ Loaded buttons");
logger.info("✓ Loaded modals");
logger.info("✓ Loaded AutoMod");

const onReady = (ready: typeof client) => {
  logger.info(`✓ Logged in as ${ready.user?.tag ?? "Event Bot"}`);
  for(const guild of ready.guilds.cache.values()) {
    void restoreHell(guild).catch(e=>logger.warn("Could not restore a voice room after restart.",e));
    for(const row of sqlite.prepare("SELECT channel FROM private_voice_rooms WHERE guild=?").all(guild.id) as {channel:string}[])
      void cleanVoice(guild,row.channel).catch(e=>logger.warn("Private room cleanup failed.",e));
  }
  autoModService.initializeForGuild(config.guildId);
  void ready.guilds.fetch(config.guildId).then(async guild => {await levelService.prepareReward(guild);await levelRewardService.prepare(guild);await openTicketBridge.prepareAccess(guild);const members=sqlite.prepare('SELECT user_id,xp FROM member_xp WHERE guild_id=? AND xp>=12750').all(guild.id) as {user_id:string;xp:number}[];for(const member of members){try{await levelService.syncReward(guild,member.user_id);}catch(error){logger.warn('Existing level reward sync failed.',error);}}}).catch(error => logger.warn("Level reward setup needs attention.", error));
  reminderService.start(client);
  levelService.start(client);
};
if (client.isReady()) onReady(client);
else client.once(Events.ClientReady, onReady);

client.on("error", error => {
  logger.error("Discord client error.", error, { type: "client", name: "error" });
});

client.on("shardError", error => {
  logger.error("Discord shard error.", error, { type: "client", name: "shardError" });
});

client.on("warn", warning => {
  logger.warn(`Discord client warning: ${warning}`);
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const command = commands.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (error) {
    logger.error("Slash command failed.", error, {
      type: "command",
      name: interaction.commandName,
    });
    if (interaction.replied || interaction.deferred) {
      await interaction.editReply("Something went wrong. Please try again.").catch(() => {});
    } else {
      await interaction.reply({ content: "Something went wrong. Please try again.", flags: 64 }).catch(() => {});
    }
  }
});

try {
  if (!client.isReady()) await client.login(config.token);
} catch (error) {
  await shutdown();
  throw error;
}

client.on(Events.InteractionCreate, i => {
  if(i.isUserSelectMenu() && i.customId.startsWith("private-vc:"))
    void voiceSelect(i).catch(error=>{logger.warn("Private voice menu failed.",error);void i.editReply("Unable to update the room. Check my channel permissions.").catch(()=>{});});
});
client.on(Events.VoiceStateUpdate,(oldState,newState)=>{
  if(oldState.channelId && oldState.channelId!==newState.channelId)
    void cleanVoice(oldState.guild,oldState.channelId).catch(error=>logger.warn("Private room cleanup failed.",error));
});

client.on(Events.MessageCreate, message => {
  void quoteReply(message).catch(error => logger.warn("Quote reply failed.", error));
});
