import { api, opendiscord } from '#opendiscord';
import { PermissionFlagsBits, ApplicationCommandType, ApplicationIntegrationType, InteractionContextType } from 'discord.js';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { installAdministratorDispatcher, calculateAdministratorAccess } from './policy.js';
const glurpsRoot=process.env.GLURPS_ROOT!;
let glurpsCommands:any;
opendiscord.events.get('onPluginBeforeClientLoad').listen(()=>{opendiscord.client.intents.push('GuildVoiceStates');});
(globalThis as any).__eventEngine=opendiscord;
opendiscord.permissions.setCalculation(calculateAdministratorAccess as api.ODPermissionCalculationCallback);
opendiscord.events.get('onClientReady').listen(async manager=>{
  (globalThis as any).__glurpsClient=manager.client;
  const commandsModule=await import(pathToFileURL(resolve(glurpsRoot,'dist/handlers/CommandHandler.js')).href);
  glurpsCommands=await commandsModule.loadCommands();
  await import(pathToFileURL(resolve(glurpsRoot,'dist/index.js')).href);
});
opendiscord.events.get('afterSlashCommandsLoaded').listen(manager=>{
  for(const command of manager.getAll()) {
    command.builder.defaultMemberPermissions=PermissionFlagsBits.Administrator;
    command.builder.dmPermission=false;
    command.builder.contexts=[InteractionContextType.Guild];
  }
  for(const command of glurpsCommands.values()) {
    const json=command.data.toJSON();
    manager.add(new api.ODSlashCommand(`glurps:${json.name}`,{
      type:ApplicationCommandType.ChatInput,name:json.name,description:json.description,options:json.options,
      defaultMemberPermissions:json.default_member_permissions===null?null:PermissionFlagsBits.Administrator,dmPermission:false,
      contexts:[InteractionContextType.Guild],integrationTypes:[ApplicationIntegrationType.GuildInstall],
    } as api.ODSlashCommandBuilder));
  }
  installAdministratorDispatcher(manager,opendiscord.client.client);
});
opendiscord.events.get('afterSlashCommandsRegistered').listen(async manager=>{
  const allowed=new Set(manager.getAll().map(command=>command.name));
  const registered=await opendiscord.client.client.application!.commands.fetch();
  for(const command of registered.values()) if(command.type===ApplicationCommandType.ChatInput && !allowed.has(command.name)) await command.delete();
  if (process.env.GUILD_ID) {
    const guildCommands = await opendiscord.client.client.application!.commands.fetch({guildId: process.env.GUILD_ID});
    for (const command of guildCommands.values()) {
      if (['debug', 'colorpicker'].includes(command.name)) await command.delete();
    }
  }
  if(process.env.GUILD_ID) for(const name of ['verify','forceverify','unverify','verification']) {
    const command=registered.find(command=>command.name===name);
    if(command) await opendiscord.client.client.application!.commands.create({name:command.name,description:command.description,options:command.options as any,defaultMemberPermissions:name==='verify'?null:PermissionFlagsBits.Administrator,contexts:[InteractionContextType.Guild]},process.env.GUILD_ID);
  }
});

import {ticketRecord,recordClosure} from './ticket-summary.js';
opendiscord.events.get('afterTicketCreated').listen(async (_ticket,_creator,channel)=>{await ticketRecord(channel.id);});
opendiscord.events.get('afterTicketClosed').listen(async (_ticket,closer,channel,reason)=>{await recordClosure(channel.id,closer.id,reason);});
