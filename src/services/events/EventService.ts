import {
  AttachmentBuilder,
  ChannelType,
  PermissionFlagsBits,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type Guild,
  type Role,
  type TextChannel,
} from "discord.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "../../config/config.js";
import { sqlite } from "../../database/database.js";
import { logger } from "../../utils/logger.js";
import { hasStaffRole, isAdministrator } from "../../utils/permissions.js";
import { safeEdit, safeReply } from "../tickets/interactionResponses.js";
import {
  eventRenderer,
  type EventCounts,
  type EventParticipantGroup,
  type EventRecord,
  type EventStatus,
  type RsvpStatus,
} from "./EventRenderer.js";
import { normalizeGoogleFormUrl } from "./EventApplicationSettings.js";

type EventRow = {
  id: number;
  event_number: number;
  guild_id: string;
  message_id: string;
  channel_id: string;
  host_id: string;
  title: string;
  description: string;
  location: string | null;
  start_timestamp: number;
  end_timestamp: number;
  max_players: number | null;
  ping_role: string | null;
  going_role: string | null;
  verify_required: number;
  google_forms_enabled: number;
  google_form_url: string | null;
  status: EventStatus;
  created_at: number;
};

type ApplicationCleanupRow = {
  id: number;
  application_channel_id: string | null;
};

type EventRoleAssignmentRow = {
  event_id: number;
  user_id: string;
  role_id: string;
};

type ParticipantRow = {
  userId: string;
  status: RsvpStatus;
};

type ParticipantNameRow = {
  user_id: string;
  minecraft_username: string | null;
  java_username: string | null;
  bedrock_username: string | null;
};

type EventCreateInput = {
  title: string;
  description: string;
  date: string | null;
  time: string | null;
  duration: string | null;
  location: string | null;
  maxPlayers: number | null;
  pingRole: Role | null;
  goingRole: Role | null;
  verifyRequired: boolean;
  googleFormsEnabled: boolean;
  googleFormUrl: string | null;
  channel: TextChannel;
};

type EventEditInput = {
  eventNumber: number;
  title: string | null;
  description: string | null;
  date: string | null;
  time: string | null;
  duration: string | null;
  location: string | null;
  maxPlayers: number | null;
  pingRole: Role | null;
  goingRole: Role | null;
  verifyRequired: boolean | null;
  googleFormsEnabled: boolean | null;
  googleFormUrl: string | null;
};

export class EventService {
  async create(interaction: ChatInputCommandInteraction, input: EventCreateInput) {
    await interaction.deferReply({ flags: 64 });

    if (!interaction.inGuild() || !interaction.guild) {
      await safeEdit(interaction, { content: "❌ Events can only be created in a server." });
      return;
    }

    if (!await this.requireEventAdministrator(interaction, "create")) return;

    if (!this.canSendEvent(interaction.guild, input.channel)) {
      await safeEdit(interaction, { content: "❌ I can't send embeds and buttons in that channel." });
      return;
    }

    const googleFormUrl = normalizeGoogleFormUrl(input.googleFormUrl);
    if (input.googleFormsEnabled && !googleFormUrl) {
      await safeEdit(interaction, { content: "Please provide a valid Google Forms link." });
      return;
    }

    const parsedTime = this.parseEventTime(input.date, input.time, input.duration);

    if (!parsedTime) {
      await safeEdit(interaction, {
        content: input.date || input.time
          ? "Paste a Discord timestamp like <t:1735689600:F>."
          : "Use a valid duration like 90m, 2h, or 1h 30m.",
      });
      return;
    }

    const eventNumber = this.nextEventNumber(interaction.guild.id);
    const now = Date.now();
    const insert = sqlite.prepare(`
      INSERT INTO events (
        event_number, guild_id, message_id, channel_id, host_id, title, description, location,
        start_timestamp, end_timestamp, max_players, ping_role, going_role, verify_required,
        google_forms_enabled, google_form_url, status, created_at
      )
      VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)
    `).run(
      eventNumber,
      interaction.guild.id,
      input.channel.id,
      interaction.user.id,
      input.title,
      input.description,
      input.location,
      parsedTime.startTimestamp,
      parsedTime.endTimestamp,
      input.maxPlayers,
      input.pingRole?.id ?? null,
      input.goingRole?.id ?? null,
      input.verifyRequired ? 1 : 0,
      input.googleFormsEnabled ? 1 : 0,
      input.googleFormsEnabled ? googleFormUrl : null,
      now
    );

    const event = this.getById(Number(insert.lastInsertRowid));

    if (!event) {
      await safeEdit(interaction, { content: "❌ Event could not be created." });
      return;
    }

    const message = await input.channel.send({
      content: input.pingRole ? `${input.pingRole}` : undefined,
      embeds: [eventRenderer.renderEventEmbed(event, this.getCounts(event.id))],
      components: eventRenderer.renderEventComponents(event),
    });

    sqlite.prepare("UPDATE events SET message_id = ? WHERE id = ?").run(message.id, event.id);
    await safeEdit(interaction, { content: `✅ Event created in ${input.channel}.` });
  }

  async edit(interaction: ChatInputCommandInteraction, input: EventEditInput) {
    await interaction.deferReply({ flags: 64 });

    if (!interaction.inGuild() || !interaction.guild) {
      await safeEdit(interaction, { content: "❌ Events can only be edited in a server." });
      return;
    }

    if (!await this.requireEventAdministrator(interaction, "edit")) return;

    const event = this.getByNumber(interaction.guild.id, input.eventNumber);

    if (!event) {
      await safeEdit(interaction, { content: "❌ Event not found." });
      return;
    }

    if (event.status === "ended") {
      await safeEdit(interaction, { content: "❌ Ended events can't be edited." });
      return;
    }

    const nextDate = input.date ?? (event.startTimestamp > 0 ? `<t:${Math.floor(event.startTimestamp / 1000)}:F>` : null);
    const nextTime = input.time;
    const nextDuration = input.duration ?? (event.endTimestamp > 0
      ? `${Math.max(1, Math.round((event.endTimestamp - event.startTimestamp) / 60000))}m`
      : null);
    const nextGoogleFormsEnabled = input.googleFormsEnabled ?? event.googleFormsEnabled;
    const nextGoogleFormUrl = nextGoogleFormsEnabled
      ? normalizeGoogleFormUrl(input.googleFormUrl ?? event.googleFormUrl)
      : null;

    if (nextGoogleFormsEnabled && !nextGoogleFormUrl) {
      await safeEdit(interaction, { content: "Please provide a valid Google Forms link." });
      return;
    }

    const parsedTime = this.parseEventTime(nextDate, nextTime, nextDuration);

    if (!parsedTime) {
      await safeEdit(interaction, {
        content: "Paste a Discord timestamp like <t:1735689600:F>.",
      });
      return;
    }

    sqlite.prepare(`
      UPDATE events
      SET title = ?, description = ?, location = ?, start_timestamp = ?, end_timestamp = ?,
          max_players = ?, ping_role = ?, going_role = ?, verify_required = ?,
          google_forms_enabled = ?, google_form_url = ?
      WHERE id = ?
    `).run(
      input.title ?? event.title,
      input.description ?? event.description,
      input.location ?? event.location,
      parsedTime.startTimestamp,
      parsedTime.endTimestamp,
      input.maxPlayers ?? event.maxPlayers,
      input.pingRole?.id ?? event.pingRole,
      input.goingRole?.id ?? event.goingRole,
      (input.verifyRequired ?? event.verifyRequired) ? 1 : 0,
      nextGoogleFormsEnabled ? 1 : 0,
      nextGoogleFormUrl,
      event.id
    );

    const updated = this.getById(event.id);
    if (updated) await this.updateEventMessage(interaction.client, updated);
    await safeEdit(interaction, { content: "✅ Event updated." });
  }

  async delete(interaction: ChatInputCommandInteraction, eventNumber: number) {
    await interaction.deferReply({ flags: 64 });

    if (!interaction.inGuild() || !interaction.guild) {
      await safeEdit(interaction, { content: "❌ Events can only be deleted in a server." });
      return;
    }

    if (!await this.requireEventAdministrator(interaction, "delete")) return;

    const event = this.getByNumber(interaction.guild.id, eventNumber);

    if (!event) {
      await safeEdit(interaction, { content: "❌ Event not found." });
      return;
    }

    await this.deleteEvent(interaction.guild, interaction.client, event);
    await safeEdit(interaction, { content: "✅ Event deleted." });
  }

  async end(interaction: ChatInputCommandInteraction, eventNumber: number) {
    await interaction.deferReply({ flags: 64 });

    if (!interaction.inGuild() || !interaction.guild) {
      await safeEdit(interaction, { content: "❌ Events can only be ended in a server." });
      return;
    }

    if (!await this.requireEventAdministrator(interaction, "end")) return;

    const event = this.getByNumber(interaction.guild.id, eventNumber);

    if (!event) {
      await safeEdit(interaction, { content: "❌ Event not found." });
      return;
    }

    await this.removeTrackedGoingRoles(interaction.guild, event.id);
    sqlite.prepare("UPDATE events SET status = 'ended' WHERE id = ?").run(event.id);
    await this.cleanupEndedApplications(interaction.guild, event.id);
    const updated = this.getById(event.id);
    if (updated) {
      await this.updateEventMessage(interaction.client, updated);
      await this.sendEndedLog(interaction.client, updated, interaction.user.id, new Date());
    }
    await safeEdit(interaction, { content: "✅ Event ended and locked." });
  }

  async list(interaction: ChatInputCommandInteraction) {
    await interaction.deferReply({ flags: 64 });

    if (!interaction.inGuild() || !interaction.guild) {
      await safeEdit(interaction, { content: "❌ Events can only be listed in a server." });
      return;
    }

    const events = sqlite
      .prepare("SELECT * FROM events WHERE guild_id = ? ORDER BY start_timestamp ASC LIMIT 25")
      .all(interaction.guild.id)
      .map(row => this.toEvent(row as EventRow));

    await safeEdit(interaction, { embeds: [eventRenderer.renderListEmbed(events)] });
  }

  async setRsvp(interaction: ButtonInteraction, eventId: number, status: RsvpStatus) {
    if (!interaction.inGuild()) {
      await safeReply(interaction, { content: "❌ Events can only be used in a server.", flags: 64 });
      return;
    }

    const event = this.getById(eventId);

    if (!event || event.guildId !== interaction.guildId) {
      await safeReply(interaction, { content: "❌ Event not found.", flags: 64 });
      return;
    }

    if (event.status === "ended") {
      await safeReply(interaction, { content: "❌ This event has ended.", flags: 64 });
      return;
    }

    const previous = this.getParticipantStatus(event.id, interaction.user.id);

    if (status === "going" && previous !== "going" && event.maxPlayers) {
      const counts = this.getCounts(event.id);
      if (counts.going >= event.maxPlayers) {
        await safeReply(interaction, { content: "❌ This event is full.", flags: 64 });
        return;
      }
    }

    sqlite.prepare(`
      INSERT INTO event_participants (event_id, user_id, status)
      VALUES (?, ?, ?)
      ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status
    `).run(event.id, interaction.user.id, status);

    await interaction.update({
      embeds: [eventRenderer.renderEventEmbed(event, this.getCounts(event.id))],
      components: eventRenderer.renderEventComponents(event),
    });
  }

  async showParticipants(interaction: ButtonInteraction, eventId: number) {
    const event = this.getById(eventId);

    if (!event || event.guildId !== interaction.guildId) {
      await safeReply(interaction, { content: "❌ Event not found.", flags: 64 });
      return;
    }

    await safeReply(interaction, {
      embeds: [eventRenderer.renderParticipantsEmbed(event, this.getParticipants(event.id))],
      flags: 64,
    });
  }

  async participants(interaction: ChatInputCommandInteraction, eventQuery: string | null, shouldExport = false) {
    await interaction.deferReply({ flags: 64 });

    if (!interaction.inGuild() || !interaction.guildId) {
      await safeEdit(interaction, { content: "❌ Events can only be viewed in a server." });
      return;
    }

    const event = eventQuery
      ? this.findEvent(interaction.guildId, eventQuery)
      : this.getNewestActiveEvent(interaction.guildId);

    if (!event) {
      await safeEdit(interaction, { content: "There are no active events." });
      return;
    }

    const participants = this.getParticipants(event.id);

    if (shouldExport && !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {await safeEdit(interaction,{content:"Administrator permission is required to export rosters."});return;}
    if (shouldExport) {
      const exportFile = await this.createParticipantExportFile(event, participants);

      try {
        await safeEdit(interaction, {
          content: "Participants exported successfully.",
          embeds: [],
          files: [new AttachmentBuilder(exportFile.filePath, { name: exportFile.filename })],
        });
      } finally {
        await rm(exportFile.directory, { recursive: true, force: true }).catch(error =>
          logger.warn("Failed to remove participant export temp directory.", error)
        );
      }
      return;
    }

    await safeEdit(interaction, {
      embeds: [eventRenderer.renderParticipantsEmbed(event, participants)],
    });
  }

  getEventById(eventId: number) {
    return this.getById(eventId);
  }

  hasSpace(event: EventRecord, userId:string) {
    return !event.maxPlayers || Boolean(sqlite.prepare("SELECT 1 FROM event_participants WHERE event_id=? AND user_id=? AND status='going'").get(event.id,userId)) || this.getCounts(event.id).going < event.maxPlayers;
  }

  async acceptApplicant(guild: Guild, client: Client, event: EventRecord, userId: string) {
    if (!this.hasSpace(event,userId)) throw new Error("This event is full.");
    sqlite.prepare(`
      INSERT INTO event_participants (event_id, user_id, status)
      VALUES (?, ?, 'going')
      ON CONFLICT(event_id, user_id) DO UPDATE SET status = 'going'
    `).run(event.id, userId);

    await this.assignGoingRole(guild, event, userId);
    await this.updateEventMessage(client, event);
  }

  async removeApplicant(guild: Guild, client: Client, event: EventRecord, userId: string) {
    sqlite.prepare("DELETE FROM event_participants WHERE event_id = ? AND user_id = ?").run(event.id, userId);
    const assignments = sqlite.prepare("SELECT role_id FROM event_role_assignments WHERE event_id = ? AND user_id = ?").all(event.id, userId) as { role_id: string }[];
    const member = await guild.members.fetch(userId).catch(() => null);
    for (const assignment of assignments) {
      const other = sqlite.prepare("SELECT 1 FROM event_role_assignments WHERE user_id = ? AND role_id = ? AND event_id != ?").get(userId, assignment.role_id, event.id);
      if (!other) await member?.roles.remove(assignment.role_id, "Event application decision changed.").catch(error => logger.warn("Failed to remove Going role.", error));
    }
    sqlite.prepare("DELETE FROM event_role_assignments WHERE event_id = ? AND user_id = ?").run(event.id, userId);
    await this.updateEventMessage(client, event);
  }

  private async cleanupEndedApplications(guild: Guild, eventId: number) {
    const applications = sqlite.prepare("SELECT id, application_channel_id FROM event_applications WHERE event_id = ?").all(eventId) as ApplicationCleanupRow[];
    await this.deleteApplicationChannels(guild, applications);
  }

  async deleteByNumber(guild: Guild, client: Client, eventNumber: number) {
    const event = this.getByNumber(guild.id, eventNumber);
    if (!event) return false;
    await this.deleteEvent(guild, client, event);
    return true;
  }

  async endByNumber(guild: Guild, client: Client, eventNumber: number, endedById: string) {
    const event = this.getByNumber(guild.id, eventNumber);
    if (!event) return false;
    if (event.status === "ended") {
      await this.removeTrackedGoingRoles(guild,event.id);
      await this.cleanupEndedApplications(guild,event.id);
      return true;
    }

    await this.removeTrackedGoingRoles(guild, event.id);
    sqlite.prepare("UPDATE events SET status = 'ended' WHERE id = ?").run(event.id);
    await this.cleanupEndedApplications(guild, event.id);
    const updated = this.getById(event.id);

    if (updated) {
      await this.updateEventMessage(client, updated);
      await this.sendEndedLog(client, updated, endedById, new Date());
    }

    return true;
  }

  getDueReminders(now: number) {
    const reminderWindow = 5 * 60_000;
    const windows = [
      { key: "24h", label: "24 hours", offset: 86_400_000 },
      { key: "1h", label: "1 hour", offset: 3_600_000 },
      { key: "15m", label: "15 minutes", offset: 900_000 },
    ];
    const events = sqlite
      .prepare("SELECT * FROM events WHERE status = 'scheduled' AND start_timestamp > ?")
      .all(now)
      .map(row => this.toEvent(row as EventRow));

    return events.flatMap(event =>
      windows
        .filter(window => {
          const remaining = event.startTimestamp - now;
          return remaining <= window.offset && remaining > window.offset - reminderWindow;
        })
        .filter(window => !this.wasReminderSent(event.id, window.key))
        .map(window => ({ event, key: window.key, label: window.label }))
    );
  }

  async sendReminder(client: Client, event: EventRecord, key: string, label: string) {
    try {
      const channel = await client.channels.fetch(event.channelId);
      if (!channel?.isTextBased() || !("send" in channel)) return;

      await channel.send({
        content: event.pingRole ? `<@&${event.pingRole}>` : undefined,
        embeds: [eventRenderer.renderReminderEmbed(event, label)],
      });

      sqlite.prepare(`
        INSERT OR IGNORE INTO event_reminders (event_id, reminder_key, sent_at)
        VALUES (?, ?, ?)
      `).run(event.id, key, Date.now());
    } catch (error) {
      logger.warn(`Failed to send ${key} reminder for event ${event.id}.`, error);
    }
  }

  private async sendEndedLog(client: Client, event: EventRecord, endedById: string, endedAt: Date) {
    try {
      const channel = await client.channels.fetch(config.eventLogsChannelId).catch(() => null);

      if (!channel?.isTextBased() || !("send" in channel)) {
        logger.warn(`Event logs channel ${config.eventLogsChannelId} was not found or is not text based.`);
        return;
      }

      const participants = this.getParticipants(event.id);
      const exportFile = await this.createParticipantExportFile(event, participants);

      try {
        await channel.send({
        embeds: [
          eventRenderer.renderEndedLogEmbed(
            event,
            participants,
            this.getCounts(event.id),
            endedById,
            endedAt,
            this.formatEventDuration(event, endedAt)
          ),
        ],
          files: [new AttachmentBuilder(exportFile.filePath, { name: exportFile.filename })],
        });
      } finally {
        await rm(exportFile.directory, { recursive: true, force: true }).catch(error =>
          logger.warn("Failed to remove participant export temp directory.", error)
        );
      }
    } catch (error) {
      logger.warn("Failed to send event end log.", error);
    }
  }

  private async updateEventMessage(client: Client, event: EventRecord) {
    const message = await this.fetchEventMessage(client, event);
    if (!message) return;

    await message.edit({
      embeds: [eventRenderer.renderEventEmbed(event, this.getCounts(event.id))],
      components: eventRenderer.renderEventComponents(event),
    });
  }

  private async deleteEventMessage(client: Client, event: EventRecord) {
    const message = await this.fetchEventMessage(client, event);
    await message?.delete().catch(() => {});
  }

  private async deleteEvent(guild: Guild, client: Client, event: EventRecord) {
    const applications = sqlite.prepare(`
      SELECT id, application_channel_id
      FROM event_applications
      WHERE event_id = ?
    `).all(event.id) as ApplicationCleanupRow[];

    await this.removeTrackedGoingRoles(guild, event.id);
    await this.deleteEventMessage(client, event);
    await this.deleteApplicationChannels(guild, applications);

    const cleanup = sqlite.transaction(() => {
      sqlite.prepare("DELETE FROM event_applications WHERE event_id = ?").run(event.id);
      sqlite.prepare("DELETE FROM event_participants WHERE event_id = ?").run(event.id);
      sqlite.prepare("DELETE FROM event_role_assignments WHERE event_id = ?").run(event.id);
      sqlite.prepare("DELETE FROM event_reminders WHERE event_id = ?").run(event.id);
      sqlite.prepare("DELETE FROM events WHERE id = ?").run(event.id);
    });

    cleanup();
  }

  private async deleteApplicationChannels(guild: Guild, applications: ApplicationCleanupRow[]) {
    for (const application of applications) {
      if (!application.application_channel_id) continue;

      try {
        const channel = await guild.channels.fetch(application.application_channel_id).catch(error => {
          if (this.isUnknownChannelError(error)) return null;
          throw error;
        });

        if (channel?.type === ChannelType.GuildText) await channel.delete(`Parent event deleted; application ${application.id} cleaned up.`);
        sqlite.prepare("UPDATE event_applications SET application_channel_id=NULL WHERE id=?").run(application.id);
      } catch (error) {
        logger.warn(`Failed to delete application channel for application ${application.id}. Retry event cleanup.`, error);
        throw error;
      }
    }
  }

  private async assignGoingRole(guild: Guild, event: EventRecord, userId: string) {
    const configuredRoleIdPresent = Boolean(event.goingRole);
    const diagnostics = {
      eventId: event.id,
      applicantId: userId,
      configuredRoleIdPresent,
      roleFound: false,
      manageRoles: false,
      hierarchyAllowed: false,
      roleAdded: false,
      assignmentRowCreated: false,
    };

    if (!event.goingRole) {
      logger.info(`Event Going role assignment skipped. ${JSON.stringify(diagnostics)}`);
      return;
    }

    try {
      const botMember = guild.members.me ?? (await guild.members.fetchMe());
      const role = await guild.roles.fetch(event.goingRole).catch(() => null);
      diagnostics.roleFound = Boolean(role);
      diagnostics.manageRoles = botMember.permissions.has(PermissionFlagsBits.ManageRoles);
      diagnostics.hierarchyAllowed = Boolean(role && botMember.roles.highest.comparePositionTo(role) > 0);

      if (!role || !diagnostics.manageRoles || !diagnostics.hierarchyAllowed) {
        logger.warn(`Event Going role assignment failed validation. ${JSON.stringify(diagnostics)}`);
        return;
      }

      const member = await guild.members.fetch({ user: userId, force: true });
      if (member.roles.cache.has(role.id)) {
        if (sqlite.prepare("SELECT 1 FROM event_role_assignments WHERE user_id=? AND role_id=?").get(userId, role.id))
          sqlite.prepare("INSERT OR IGNORE INTO event_role_assignments(event_id,user_id,role_id) VALUES(?,?,?)").run(event.id,userId,role.id);
        logger.info(`Event Going role already existed on member; assignment row not created. ${JSON.stringify(diagnostics)}`);
        return;
      }

      await member.roles.add(role, `Accepted event application for event ${event.eventNumber}`);
      diagnostics.roleAdded = true;

      const assignmentResult = sqlite.prepare(`
        INSERT OR IGNORE INTO event_role_assignments (event_id, user_id, role_id)
        VALUES (?, ?, ?)
      `).run(event.id, userId, role.id);
      diagnostics.assignmentRowCreated = assignmentResult.changes > 0;
      logger.info(`Event Going role assignment completed. ${JSON.stringify(diagnostics)}`);
    } catch (error) {
      logger.warn(`Event Going role assignment failed. Application acceptance will continue. ${JSON.stringify(diagnostics)}`, error);
    }
  }

  private async removeTrackedGoingRoles(guild: Guild, eventId: number) {
    const assignments = sqlite.prepare(`
      SELECT event_id, user_id, role_id
      FROM event_role_assignments
      WHERE event_id = ?
    `).all(eventId) as EventRoleAssignmentRow[];

    for (const assignment of assignments) {
      const shared = sqlite.prepare("SELECT 1 FROM event_role_assignments WHERE event_id!=? AND user_id=? AND role_id=?").get(eventId,assignment.user_id,assignment.role_id);
      if (!shared) {
        const member = await guild.members.fetch(assignment.user_id).catch(error=>{if(error.code===10007)return null;throw error;});
        if(member?.roles.cache.has(assignment.role_id)) await member.roles.remove(assignment.role_id,"Event ended");
      }
      sqlite.prepare("DELETE FROM event_role_assignments WHERE event_id=? AND user_id=? AND role_id=?").run(eventId,assignment.user_id,assignment.role_id);
    }

  }

  private isUnknownChannelError(error: unknown) {
    return typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === 10003;
  }

  private async fetchEventMessage(client: Client, event: EventRecord) {
    const channel = await client.channels.fetch(event.channelId).catch(() => null);
    if (!channel?.isTextBased() || !("messages" in channel)) return null;
    return channel.messages.fetch(event.messageId).catch(() => null);
  }

  private getById(id: number) {
    const row = sqlite.prepare("SELECT * FROM events WHERE id = ?").get(id) as EventRow | undefined;
    return row ? this.toEvent(row) : null;
  }

  private getByNumber(guildId: string, eventNumber: number) {
    const row = sqlite
      .prepare("SELECT * FROM events WHERE guild_id = ? AND event_number = ?")
      .get(guildId, eventNumber) as EventRow | undefined;
    return row ? this.toEvent(row) : null;
  }

  private getNewestActiveEvent(guildId: string) {
    const row = sqlite
      .prepare("SELECT * FROM events WHERE guild_id = ? AND status = 'scheduled' ORDER BY created_at DESC LIMIT 1")
      .get(guildId) as EventRow | undefined;
    return row ? this.toEvent(row) : null;
  }

  private findEvent(guildId: string, query: string) {
    const eventNumber = Number(query);

    if (Number.isInteger(eventNumber) && eventNumber > 0) {
      const event = this.getByNumber(guildId, eventNumber);
      if (event) return event;
    }

    const row = sqlite
      .prepare("SELECT * FROM events WHERE guild_id = ? AND title = ? ORDER BY created_at DESC LIMIT 1")
      .get(guildId, query) as EventRow | undefined;
    return row ? this.toEvent(row) : null;
  }

  private nextEventNumber(guildId: string) {
    const row = sqlite
      .prepare("SELECT MAX(event_number) AS maxEventNumber FROM events WHERE guild_id = ?")
      .get(guildId) as { maxEventNumber: number | null } | undefined;
    return (row?.maxEventNumber ?? 0) + 1;
  }

  private getCounts(eventId: number): EventCounts {
    const rows = sqlite
      .prepare("SELECT status, COUNT(*) AS total FROM event_participants WHERE event_id = ? GROUP BY status")
      .all(eventId) as { status: RsvpStatus; total: number }[];
    const counts: EventCounts = { going: 0, cant: 0 };

    for (const row of rows) counts[row.status] = row.total;
    return counts;
  }

  private getParticipants(eventId: number): EventParticipantGroup {
    const rows = sqlite
      .prepare("SELECT user_id AS userId, status FROM event_participants WHERE event_id = ? ORDER BY rowid")
      .all(eventId) as ParticipantRow[];
    const participants: EventParticipantGroup = { going: [], cant: [] };

    for (const row of rows) participants[row.status].push(row.userId);
    participants.goingNames = this.getParticipantMinecraftNames(eventId, participants.going);
    return participants;
  }

  private getParticipantMinecraftNames(eventId: number, userIds: string[]) {
    if (userIds.length === 0) return [];

    const rows = sqlite.prepare(`
      SELECT
        p.user_id,
        a.minecraft_username,
        v.java_username,
        v.bedrock_username
      FROM event_participants p
      LEFT JOIN event_applications a
        ON a.event_id = p.event_id
        AND a.discord_id = p.user_id
        AND a.status = 'accepted'
      LEFT JOIN verified_players v
        ON v.guild_id = (SELECT guild_id FROM events WHERE id = p.event_id)
        AND v.discord_id = p.user_id
      WHERE p.event_id = ?
        AND p.status = 'going'
      ORDER BY p.rowid
    `).all(eventId) as ParticipantNameRow[];

    const seen = new Set<string>();
    const names: string[] = [];

    for (const row of rows) {
      const name = this.participantMinecraftName(row);
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }

    return names;
  }

  private participantMinecraftName(row: ParticipantNameRow) {
    if (row.minecraft_username) return row.minecraft_username;
    if (row.java_username) return row.java_username;
    if (row.bedrock_username) return this.normalizeBedrockDisplay(row.bedrock_username);
    if (row.minecraft_username?.startsWith(".")) return this.normalizeBedrockDisplay(row.minecraft_username);
    return row.minecraft_username ?? row.user_id;
  }

  private normalizeBedrockDisplay(username: string) {
    return `.${username.trim().replace(/^\.+/, "").trim()}`;
  }

  private async createParticipantExportFile(event: EventRecord, participants: EventParticipantGroup) {
    const directory = await mkdtemp(join(tmpdir(), "giize-event-participants-"));
    const filename = `event-${event.eventNumber}-participants.txt`;
    const filePath = join(directory, filename);
    const going = this.formatParticipantList(participants.goingNames ?? []);
    const cant = this.formatParticipantList(participants.cant);
    const exportedAt = new Date().toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

    await writeFile(filePath, [
      "GLURPS EVENTS PARTICIPANT EXPORT",
      "",
      `Event ID: ${event.eventNumber}`,
      `Event: ${event.title}`,
      `Exported At: ${exportedAt}`,
      "",
      `GOING (${participants.goingNames?.length ?? 0})`,
      going,
      "",
      `CAN'T GO (${participants.cant.length})`,
      cant,
      "",
      "GOING USERNAMES ONLY",
      going,
      "",
    ].join("\n"), "utf8");

    return { directory, filePath, filename };
  }

  private formatParticipantList(users: string[]) {
    return users.length > 0 ? users.join(", ") : "No accepted participants yet.";
  }

  private getParticipantStatus(eventId: number, userId: string) {
    const row = sqlite
      .prepare("SELECT status FROM event_participants WHERE event_id = ? AND user_id = ?")
      .get(eventId, userId) as { status: RsvpStatus } | undefined;
    return row?.status;
  }

  private wasReminderSent(eventId: number, key: string) {
    return Boolean(
      sqlite
        .prepare("SELECT 1 FROM event_reminders WHERE event_id = ? AND reminder_key = ?")
        .get(eventId, key)
    );
  }

  private parseEventTime(date: string | null, time: string | null, duration: string | null) {
    const hasDateInput = Boolean(date || time);
    const unixTimestamp = hasDateInput
      ? this.extractDiscordTimestamp([date, time].filter(Boolean).join(" "))
      : null;
    const durationMinutes = duration ? this.parseDurationMinutes(duration) : null;

    if (hasDateInput && !unixTimestamp) return null;
    if (duration && !durationMinutes) return null;

    const startTimestamp = unixTimestamp ? unixTimestamp * 1000 : 0;
    const endTimestamp = durationMinutes
      ? startTimestamp + durationMinutes * 60_000
      : 0;

    return { startTimestamp, endTimestamp };
  }

  private extractDiscordTimestamp(input: string) {
    const match = input.match(/<t:(\d{1,15})(?::[tTdDfFR])?>/);
    if (!match) return null;

    const timestamp = Number(match[1]);
    return Number.isSafeInteger(timestamp) && timestamp > 0 ? timestamp : null;
  }

  private parseDurationMinutes(duration: string) {
    const matches = [...duration.toLowerCase().matchAll(/(\d+)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)/g)];
    const total = matches.reduce((sum, match) => {
      const amount = Number(match[1]);
      const unit = match[2];
      return sum + (unit.startsWith("h") ? amount * 60 : amount);
    }, 0);

    if (total > 0) return total;

    const numeric = Number(duration);
    return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
  }

  private formatDuration(milliseconds: number) {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
    const days = Math.floor(totalSeconds / 86_400);
    const hours = Math.floor((totalSeconds % 86_400) / 3_600);
    const minutes = Math.floor((totalSeconds % 3_600) / 60);
    const seconds = totalSeconds % 60;

    return [
      days ? `${days}d` : "",
      hours ? `${hours}h` : "",
      minutes ? `${minutes}m` : "",
      seconds || (!days && !hours && !minutes) ? `${seconds}s` : "",
    ].filter(Boolean).join(" ");
  }

  private formatEventDuration(event: EventRecord, endedAt: Date) {
    if (event.endTimestamp > 0 && event.endTimestamp > event.startTimestamp) {
      return this.formatDuration(event.endTimestamp - event.startTimestamp);
    }

    if (event.startTimestamp > 0) {
      return this.formatDuration(endedAt.getTime() - event.startTimestamp);
    }

    return "Unknown";
  }

  private canSendEvent(guild: Guild, channel: TextChannel) {
    const botMember = guild.members.me;
    if (!botMember) return false;

    const permissions = channel.permissionsFor(botMember);
    return Boolean(
      permissions?.has(PermissionFlagsBits.ViewChannel) &&
      permissions.has(PermissionFlagsBits.SendMessages) &&
      permissions.has(PermissionFlagsBits.EmbedLinks)
    );
  }

  private async requireEventAdministrator(interaction: ChatInputCommandInteraction, subcommand: string) {
    const hasAdministrator = isAdministrator(interaction.memberPermissions);
    const staffRole = hasStaffRole(interaction.member);

    if (hasAdministrator) return true;

    logger.warn(`Denied event management command. command=event subcommand=${subcommand} userId=${interaction.user.id} hasAdministrator=${hasAdministrator} hasStaffRole=${staffRole}`);
    await safeEdit(interaction, { content: "You must be an administrator to manage events." });
    return false;
  }

  private toEvent(row: EventRow): EventRecord {
    return {
      id: row.id,
      eventNumber: row.event_number,
      guildId: row.guild_id,
      messageId: row.message_id,
      channelId: row.channel_id,
      hostId: row.host_id,
      title: row.title,
      description: row.description,
      location: row.location,
      startTimestamp: row.start_timestamp,
      endTimestamp: row.end_timestamp,
      maxPlayers: row.max_players,
      pingRole: row.ping_role,
      goingRole: row.going_role,
      verifyRequired: false,
      googleFormsEnabled: Boolean(row.google_forms_enabled),
      googleFormUrl: row.google_form_url,
      status: row.status,
      createdAt: row.created_at,
    };
  }
}

export const eventService = new EventService();
