import { memberStartedDm } from "../community/StaffInbox.js";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { EmbedBuilder, type Message } from 'discord.js';
import { sqlite } from '../../database/database.js';
import { config } from '../../config/config.js';
import { logger } from '../../utils/logger.js';
export const decoderOwnerId = '1373667209099870258';
const words = new Set<string>(createRequire(import.meta.url)('an-array-of-english-words'));
const common = new Set('a i the and is are was were be been to of in on at for from with this that it you your we they he she my me our not no yes can will have has do did what where when why how please hello hi there here attack dawn meet tonight tomorrow secret message'.split(' '));
sqlite.exec('CREATE TABLE IF NOT EXISTS private_decoder_settings (guild_id TEXT PRIMARY KEY, key_cipher TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1)');
export function normalizeKey(key: string) { if (!/^[a-z]+$/i.test(key) || key.length > 128)
    throw new Error('Use a key containing 1–128 English letters only.'); return key.toLowerCase(); }
export function decodeVigenere(text: string, key: string) { const normalized = normalizeKey(key); let n = 0; return text.replace(/[a-z]/gi, c => { const base = c === c.toUpperCase() ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - base - (normalized.charCodeAt(n++ % normalized.length) - 97) + 26) % 26 + base); }); }
export function englishScore(text: string) { const tokens = text.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? []; const letters = tokens.reduce((n, w) => n + w.length, 0); if (tokens.length === 1) return common.has(tokens[0]) && letters >= 4 ? 0.95 : 0; if (tokens.length < 2 || letters < 7)
    return 0; let known = 0, meaningful = 0, frequent = 0; for (const w of tokens) {
    if (words.has(w) || common.has(w)) {
        known += w.length;
        if (w.length >= 4)
            meaningful++;
        if (common.has(w))
            frequent++;
    }
} const ratio = known / letters; return meaningful >= 1 && (frequent > 0 || meaningful >= 4) ? ratio : 0; }
export function readableDecode(text: string, key: string) { const decoded = decodeVigenere(text, key); if (decoded === text)
    return null; const score = englishScore(decoded); return score >= 0.65 && score >= englishScore(text) + 0.15 ? decoded : null; }
type Setting = {
    key_cipher: string;
    enabled: number;
};
export class DecoderService {
    private seen = new Map<string, string>();
    private pending: Promise<void> = Promise.resolve();
    private queued = 0;
    private secret() { if (!config.token)
        throw new Error('Bot token unavailable.'); return createHash('sha256').update('event-private-decoder\0' + config.token).digest(); }
    setKey(guildId: string, key: string) { const normalized = normalizeKey(key); const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', this.secret(), iv); const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]); const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64'); sqlite.prepare('INSERT INTO private_decoder_settings VALUES (?,?,1) ON CONFLICT(guild_id) DO UPDATE SET key_cipher=excluded.key_cipher,enabled=1').run(guildId, payload); }
    private settings(guildId: string) { return sqlite.prepare('SELECT key_cipher,enabled FROM private_decoder_settings WHERE guild_id=?').get(guildId) as Setting | undefined; }
    status(guildId: string) { const row = this.settings(guildId); return Boolean(row?.enabled); }
    setEnabled(guildId: string, enabled: boolean) { if (!this.settings(guildId))
        throw new Error('Set a key first.'); sqlite.prepare('UPDATE private_decoder_settings SET enabled=? WHERE guild_id=?').run(Number(enabled), guildId); }
    private key(guildId: string) { const row = this.settings(guildId); if (!row?.enabled)
        return null; const payload = Buffer.from(row.key_cipher, 'base64'); const decipher = createDecipheriv('aes-256-gcm', this.secret(), payload.subarray(0, 12)); decipher.setAuthTag(payload.subarray(12, 28)); return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8'); }
    async handle(message: Message) {
        if (message.guildId !== config.guildId || message.author.id === message.client.user?.id || !message.content || message.system)
            return;
        let key: string | null;
        try {
            key = this.key(message.guildId);
        }
        catch {
            this.setEnabled(message.guildId,false);
            logger.warn('Private decoder paused because its stored key could not be opened.');
            return;
        }
        if (!key)
            return;
        const hash = createHash('sha256').update(message.content).digest('hex');
        if (this.seen.get(message.id) === hash)
            return;
        this.seen.set(message.id, hash);
        if (this.seen.size > 2000)
            this.seen.delete(this.seen.keys().next().value!);
        const decoded = readableDecode(message.content, key);
        if (!decoded || this.queued >= 100)
            return;
        this.queued++;
        this.pending = this.pending.then(async () => {
            try {
                const owner = await message.client.users.fetch(decoderOwnerId);
                const safe = decoded.replace(/```/g, '``\u200b`');
                const embed = new EmbedBuilder().setColor(0x5865f2).setTitle('Possible Vigenère Decode').setDescription('```\n' + safe.slice(0, 3600) + '\n```').addFields({ name: 'Source', value: `[Open message](${message.url})` }, { name: 'Author', value: message.author.tag.slice(0, 256) }).setFooter({ text: 'English-language match • may be a false positive' }).setTimestamp();
                if (memberStartedDm(decoderOwnerId)) await owner.send({ embeds: [embed], allowedMentions: { parse: [] } });
            }
            catch {
                logger.warn('Private decoder DM could not be delivered.');
            }
            finally {
                this.queued--;
            }
        });
        await this.pending;
    }
}
export const decoderService = new DecoderService();
