import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {PermissionsBitField,PermissionFlagsBits} from 'discord.js';
const dir=mkdtempSync(join(tmpdir(),'event-rewards-'));process.env.DATABASE_PATH=join(dir,'test.db');
const {sqlite}=await import('../dist/database/database.js');const {LevelRewardService}=await import('../dist/services/community/LevelRewardService.js');try {
 sqlite.prepare("INSERT INTO member_initiated_dms VALUES (?, ?)").run('user', "test-dm");
 const roles=new Map();let creations=0,dm=0,fail75=true;const assigned=new Set();
 const member={displayName:'Tester',roles:{cache:assigned,add:async id=>assigned.add(id),remove:async id=>assigned.delete(id)},send:async data=>{if(data.embeds[0].data.title.includes('75') && fail75)throw new Error('DM closed');dm++;}};
 roles.set('1525940096048566302',{id:'1525940096048566302',position:43});
 const guild={id:'guild',members:{fetch:async()=>member,fetchMe:async()=>({roles:{highest:{position:56}}})},roles:{cache:{find:fn=>[...roles.values()].find(fn)},fetch:async id=>id?roles.get(id):roles,create:async opts=>{creations++;const role={...opts,id:'role'+creations,position:1,managed:false,editable:true,color:opts.color??0,permissions:new PermissionsBitField(opts.permissions),setPosition:async position=>{role.position=position},setPermissions:async bits=>{role.permissions=new PermissionsBitField(bits)}};roles.set(role.id,role);return role;}}};
 const rewards=new LevelRewardService();await rewards.prepare(guild);await rewards.sync(guild,'user',50);assert.equal(creations,2);assert.equal(dm,1);const personal=roles.get('role2');assert.equal(personal.position,44);assert.equal(personal.permissions.bitfield,0n);assert(assigned.has('role2'));assert(assigned.has('role1'));
 await rewards.sync(guild,'user',50);assert.equal(creations,2);assert.equal(dm,1);await rewards.sync(guild,'user',100);assert.equal(dm,2);assert(!sqlite.prepare('SELECT 1 FROM level_reward_notifications WHERE milestone=75').get());fail75=false;await rewards.sync(guild,'user',100);assert.equal(dm,3);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM level_reward_notifications').get().n,3);
 await rewards.sync(guild,'user',0);assert(!assigned.has('role2'));assert(!assigned.has('role1'));await rewards.sync(guild,'user',50);assert.equal(creations,2);assert.equal(dm,3);
 console.log("Level reward roles, hierarchy, and notification checks passed.");
}finally{sqlite.close();rmSync(dir,{recursive:true,force:true});}
