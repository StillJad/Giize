import { Events } from 'discord.js';
import { client } from '../client.js';
import { decoderService } from '../services/decoder/DecoderService.js';
import { logger } from '../utils/logger.js';
client.on(Events.MessageCreate, message => { void decoderService.handle(message).catch(() => logger.warn('Private decoder handler failed.')); });
client.on(Events.MessageUpdate, (_old, message) => { if (!message.partial)
    void decoderService.handle(message).catch(() => logger.warn('Private decoder handler failed.')); });
