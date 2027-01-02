import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChannelType, Collection } from "discord.js";

const dir = mkdtempSync(join(tmpdir(), "event-context-"));
process.env.DATABASE_PATH = join(dir, "test.db");
process.env.GUILD_ID = "test";
process.env.AUDIT_LOGS_CHANNEL_ID = "audit";
process.env.SERVER_IP = "private.example.com";
process.env.SERVER_PORT = "23456";
process.env.GROQ_API_KEY = "test-only";
const { sqlite } = await import("../dist/database/database.js");
try {
  const { redactConnectionDetails } = await import("../dist/services/community/ServerContext.js");
  const { forwardMemberDm, memberStartedDm, handleInboxInteraction } = await import("../dist/services/community/StaffInbox.js");
  const { respondToMention } = await import("../dist/services/community/MentionChat.js");
  assert.equal(redactConnectionDetails("PRIVATE.example.com:23456 192.0.2.1:23456"), "[private]:[private] [private]:[private]");

  const notices = [];
  const inbox = [];
  const member = {
    id: "501", displayName: "Tester", user: { username: "tester", bot: false },
    permissions: { has: () => false },
    roles: { cache: new Collection([["regular", { id: "regular", name: "Member" }]]) },
  };
  const dm = { type: ChannelType.DM, recipientId: "501" };
  const staff = { type: ChannelType.GuildText, permissionsFor: () => ({ has: () => false }), send: async payload => inbox.push(payload) };
  const guild = { id: "test", name: "Test", memberCount: 1, ownerId: "501", roles: { everyone: {} },
    channels: { fetch: async () => staff, cache: new Collection() },
    fetchOwner: async () => member, members: { fetch: async () => member },
  };
  const client = { user: { id: "101" }, guilds: { fetch: async () => guild } };
  const direct = { client, channel: dm, channelId: "dm", author: { id: "501", username: "tester", displayAvatarURL: () => "https://example.com/avatar.png" },
    content: "help please", attachments: new Collection(), reply: async payload => notices.push(payload),
  };
  assert(!memberStartedDm("501"));
  await forwardMemberDm({ ...direct, author: { ...direct.author, bot: true } });
  assert.equal(inbox.length, 0);
  await forwardMemberDm(direct);
  assert(memberStartedDm("501"));
  await forwardMemberDm(direct);
  assert.equal(notices.length, 1);
  assert.equal(inbox.length, 2);
  assert.equal(inbox[0].components[0].toJSON().components[0].custom_id, "staff-dm:open:501");
  let denied;
  await handleInboxInteraction({ isButton: () => true, customId: "staff-dm:open:501", guildId: "other", reply: async result => { denied = result; } });
  assert.equal(denied.flags, 64);

  const replies = [];
  let typing = 0;
  let providerCalls = 0;
  globalThis.fetch = async (_, options) => {
    providerCalls++;
    assert(!options.body.includes("private.example.com"));
    assert(options.body.includes("Member"));
    assert(options.body.includes("tester"));
    return Response.json({ choices: [{ message: { content: "Here: private.example.com:23456" } }] });
  };
  const mention = { client, guild, guildId: "test", channelId: "chat", author: { id: "501" },
    inGuild: () => true, id: "message", mentions: { parsedUsers: new Collection([["101", {}]]) },
    channel: { permissionsFor: () => ({ has: () => true }), sendTyping: async () => typing++,
      messages: { fetch: async () => new Collection([["prior", { author: { username: "tester" }, cleanContent: "private.example.com", reactions: { cache: new Collection() } }]]) },
    },
    reply: async payload => replies.push(payload.content),
  };
  await respondToMention({ ...mention, content: "<@101> what is the server ip?" });
  assert.equal(providerCalls, 0);
  await respondToMention({ ...mention, author: { id: "502" }, content: "<@101> what are my roles?" });
  assert.equal(typing, 1);
  assert.equal(replies.at(-1), "Here: [private]:[private]");
  await respondToMention({ ...mention, author: { id: "502" }, content: "<@101> hi again" });
  assert.equal(replies.at(-1), "Here: [private]:[private]");
  assert.equal(providerCalls, 2);

  const pingId = "123456789012345678";
  member.id = pingId;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: "Hey " + pingId + "! @everyone" } }] });
  let ping;
  await respondToMention({
    ...mention, author: { id: "503" }, content: "<@101> ping them",
    reply: async payload => { ping = payload; },
  });
  assert.equal(ping.content, "Hey <@" + pingId + ">! @\u200beveryone");
  assert.deepEqual(ping.allowedMentions.users, [pingId]);
  assert.deepEqual(ping.allowedMentions.parse, []);
  guild.members.search = async () => new Collection([[pingId, member]]);
  globalThis.fetch = async (_, options) => {
    assert.match(options.body, /Jad is your father/);
    return Response.json({ choices: [{ message: { content: "Hey @tester." } }] });
  };
  await respondToMention({...mention, author:{id:"504"}, content:"<@101> ping tester", reply:async payload=>{ ping = payload; }});
  assert.equal(ping.content, "Hey <@" + pingId + ">.");
  assert.deepEqual(ping.allowedMentions.users, [pingId]);
  guild.roles.fetch = async () => new Collection([["finalist", { id: "finalist", name: "Finalist" }]]);
  const callsBefore = providerCalls;
  let roleReply;
  await respondToMention({...mention, author:{id:"505"}, content:"<@101> Am I in finalist", reply:async payload=>{ roleReply = payload; }});
  assert.match(roleReply.content, /don’t have the \*\*Finalist\*\* Discord role/);
  assert.match(roleReply.content, /official announcement/);
  await respondToMention({...mention, author:{id:"506"}, content:"<@101> That's not me 😭", reply:async payload=>{ roleReply = payload; }});
  assert.equal(roleReply.content,"I mixed up who I was replying to.");
  assert.equal(providerCalls,callsBefore);

  const prior = {id:"prior",channelId:"chat",author:{id:"someone-else",username:"OtherMember"},cleanContent:"Am I in finalist?",reactions:{cache:new Collection()}};
  const reference = {id:"prior-bot",channelId:"chat",author:{id:"101",username:"Event Bot"},cleanContent:"A previous answer",reactions:{cache:new Collection()},
    reference:{channelId:"chat",messageId:"prior"},fetchReference:async()=>prior};
  const {serverContext} = await import("../dist/services/community/ServerContext.js");
  member.id = "501";
  const context = JSON.parse(await serverContext(mention,reference,"what did you mean?"));
  assert.equal(context.requester.id,"501");
  assert.deepEqual(context.replyChain.map(turn=>turn.speaker),["another member","Event Bot"]);
  assert.equal(context.replyChain[1].repliesTo,"prior");
  globalThis.fetch = async () => { throw new Error("Task requests must not call Groq"); };
  await respondToMention({...mention, author:{id:"507"}, content:"<@101> make a quick snake game in python", reply:async payload=>{ roleReply = payload; }});
  assert.match(roleReply.content, /here to yap/);
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: "```python\nimport curses" } }] });
  await respondToMention({...mention, author:{id:"508"}, content:"<@101> hi bot", reply:async payload=>{ roleReply = payload; }});
  assert.match(roleReply.content, /here to yap/);
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: "Hey @tester." } }] });
  member.id = pingId;
  member.roles.cache.set("1529291952548479006", { id:"1529291952548479006", name:"Content Creator" });
  await respondToMention({...mention, author:{id:"509"}, content:"<@101> ping tester", reply:async payload=>{ roleReply = payload; }});
  assert.deepEqual(roleReply.allowedMentions.users, []);
  assert.equal(roleReply.content, "Hey tester.");
  member.roles.cache.delete("1529291952548479006");
  member.permissions.has = () => true;
  await respondToMention({...mention, author:{id:"510"}, content:"<@101> ping tester", reply:async payload=>{ roleReply = payload; }});
  assert.deepEqual(roleReply.allowedMentions.users, []);
  for (const id of ["1373667209099870258", "755954422600695928"]) {
    member.id = id;
    await respondToMention({...mention, author:{id:"dad-test-" + id}, content:"<@101> ping tester", reply:async payload=>{ roleReply = payload; }});
    assert.deepEqual(roleReply.allowedMentions.users, [id]);
  }
  member.id = "1382483518038347959";
  await respondToMention({...mention, author:{id:"glurpon-test"}, content:"<@101> ping tester", reply:async payload=>{ roleReply = payload; }});
  assert.deepEqual(roleReply.allowedMentions.users, [member.id]);
  member.id = pingId;
  member.permissions.has = () => false;
  for (const [id, name] of [["1513914523462139974","Moderator"],["1513916326400495838","Staff"],["1557371367241027705","Ticket Staff"],["1571618013302497300","Event Staff"]]) {
    member.roles.cache.set(id,{id,name});
    await respondToMention({...mention, author:{id:"team-test-" + id}, content:"<@101> ping tester", reply:async payload=>{ roleReply = payload; }});
    assert.deepEqual(roleReply.allowedMentions.users, []);
    member.roles.cache.delete(id);
  }
  const controlReplies = [];
  const controls = {...mention,author:{id:"control"}, reply:async payload=>controlReplies.push(payload)};
  member.id = "control";
  member.permissions.has = () => false;
  await respondToMention({...controls, content:"<@101> can you ping me on discord"});
  assert.deepEqual(controlReplies.at(-1).allowedMentions.users, ["control"]);
  await respondToMention({...controls, content:"<@101> switch to Chinese"});
  assert.match(controlReplies.at(-1).content,/^好啊/);
  globalThis.fetch = async (_, options) => {
    assert.match(options.body, /中文/);
    return Response.json({ choices: [{ message: { content: "今天怎么样？" } }] });
  };
  await respondToMention({...controls, content:"<@101> hey"});
  assert.equal(controlReplies.at(-1).content,"今天怎么样？");
  await respondToMention({...controls, content:"<@101> go to sleep dont talk"});
  await respondToMention({...controls, content:"<@101> hello again"});
  assert.equal(controlReplies.length,3);
  await respondToMention({...controls, content:"<@101> resume"});
  assert.equal(controlReplies.length,4);

  let freshReply;
  const shutdown = {...reference, cleanContent:"I’m still here, Dad. 🌟"};
  const afterShutdown = {...mention, reference:{channelId:"chat"}, fetchReference:async()=>shutdown,
    reply:async payload=>{ freshReply=payload.content; }};
  globalThis.fetch = async (_, options) => {
    assert(!options.body.includes("I’m still here"));
    return Response.json({ choices: [{ message: { content: "My pick is pizza." } }] });
  };
  await respondToMention({...afterShutdown,author:{id:"fresh-food"},content:"<@101> what’s the best food?"});
  assert.equal(freshReply,"My pick is pizza.");
  await respondToMention({...afterShutdown,author:{id:"fresh-testing"},content:"<@101> testing"});
  assert.equal(freshReply,"yep, I got that.");
  await respondToMention({...afterShutdown,author:{id:"real-hours"},content:"<@101> when fo the pyramids close?"});
  assert.match(freshReply,/don’t have verified hours/);
  const audit = [];
  guild.channels.cache.set("audit",{ type:ChannelType.GuildText, permissionsFor:()=>({has:()=>false}), send:async payload=>audit.push(payload.content) });
  const now = Date.now;
  let time = now();
  Date.now = () => time;
  try {
    globalThis.fetch = async () => new Response(null,{status:429,headers:{"Retry-After":"120"}});
    await respondToMention({...mention, author:{id:"limit-one"},content:"<@101> hi bot"});
    time += 45_000;
    await respondToMention({...mention, author:{id:"limit-two"},content:"<@101> hi bot"});
    assert.equal(audit.filter(line=>line.includes("rate-limited until")).length,1);
    assert.equal(audit.filter(line=>line.includes("canned reply")).length,1);
  } finally { Date.now = now; }
  const { matchingMemes } = await import("../dist/services/community/MemeReferences.js");
  assert.match(matchingMemes("jet2 holiday")[0], /travel-ad/);
  assert.match(matchingMemes("where is that from?", "are you coming to the tree?")[0], /Hunger Games/);
  assert.deepEqual(matchingMemes("ordinary chat", "Jet2 holiday"), []);
  assert.deepEqual(matchingMemes("I am level 67"), []);
  let treeReply;
  globalThis.fetch = async () => { throw new Error("Hanging Tree callback should not use Groq"); };
  await respondToMention({...mention, author:{id:"tree"},content:"<@101> are you, are you coming to the tree?",reply:async payload=>{ treeReply=payload; }});
  assert.match(treeReply.content, /conveyor belt/);
  await respondToMention({...mention, author:{id:"tree-short"}, content:"<@101> are you are you",reply:async payload=>{ treeReply=payload; }});
  assert.match(treeReply.content, /conveyor belt/);
  await respondToMention({...mention, author:{id:"memes-meta"}, content:"<@101> the memes were fed. did you eat them? i gave you major memes from 2025 and 2026",reply:async payload=>{ treeReply=payload; }});
  assert.match(treeReply.content, /got the meme pack/);
  assert.match(matchingMemes("cncbunni is messaging you")[0], /Discord DM/);
  assert.match(matchingMemes("Jimothy")[0], /raccoon/);
  const { memeReferenceCount } = await import("../dist/services/community/MemeReferences.js");
  assert(memeReferenceCount >= 124);
  await respondToMention({...mention, author:{id:"tree-variant"}, content:"<@101> are you are you coming to le tree",reply:async payload=>{ treeReply=payload; }});
  assert.match(treeReply.content, /conveyor belt/);
  await respondToMention({...mention, author:{id:"street"}, content:"<@101> what street is your home on?",reply:async payload=>{ treeReply=payload; }});
  assert.equal(treeReply.content, "67th Street.");
  await respondToMention({...mention, author:{id:"1373667209099870258"}, content:"<@101> genuine idiot bro",reply:async payload=>{ treeReply=payload; }});
  assert.equal(treeReply.content, "dad, you raised me.");
  console.log("DM initiation, forwarding, staff guard, owner and role context, typing, privacy, and cooldown checks passed.");
} finally {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
}
