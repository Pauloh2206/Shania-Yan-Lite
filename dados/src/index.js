import fs from 'node:fs/promises';
import path from 'node:path';
import { getGroup, updateGroup, resetGroup, replaceMention } from './utils/groupStore.js';

const configPath = path.join(process.cwd(), 'dados', 'src', 'config.json');
let config = { nomedono: '', numerodono: '', nomebot: 'Shania Yan Lite', prefixo: '/' };
try {
  config = { ...config, ...JSON.parse(await fs.readFile(configPath, 'utf8')) };
} catch {}

const recentMessages = new Map();
const normalize = (jid = '') => jid.replace(/:\d+@/, '@').replace(/\D/g, '');
const baseJid = (jid = '') => jid.split(':')[0];
const isOwner = (jid = '') => normalize(jid) === normalize(config.numerodono);
const mention = (jid = '') => `@${jid.split('@')[0].split(':')[0]}`;

function unwrapMessage(message = {}) {
  const wrapped = message.ephemeralMessage?.message
    || message.viewOnceMessage?.message
    || message.viewOnceMessageV2?.message
    || message.documentWithCaptionMessage?.message;
  return wrapped ? unwrapMessage(wrapped) : message;
}

function extractBody(message) {
  const content = unwrapMessage(message?.message || {});
  return content.conversation
    || content.extendedTextMessage?.text
    || content.imageMessage?.caption
    || content.videoMessage?.caption
    || '';
}

function quotedParticipant(message) {
  const content = unwrapMessage(message?.message || {});
  return content.extendedTextMessage?.contextInfo?.participant || null;
}

function adminList(metadata) {
  return (metadata?.participants || []).filter((participant) => participant.admin).map((participant) => participant.id);
}

function targetFromMessage(message, args = []) {
  const content = unwrapMessage(message?.message || {});
  const mentioned = content.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  const replied = quotedParticipant(message);
  const number = args.find((arg) => /^\d{10,15}$/.test(arg.replace(/\D/g, '')));
  return mentioned || replied || (number ? `${number.replace(/\D/g, '')}@s.whatsapp.net` : null);
}

async function send(sock, jid, text, options = {}) {
  return sock.sendMessage(jid, { text, ...options });
}

function menu(prefix) {
  return [
    `*${config.nomebot || 'Shania Yan Lite'} — GERENCIAMENTO DE GRUPOS*`,
    '',
    '*Informações*',
    `${prefix}ping  ${prefix}idgrupo  ${prefix}infogrupo  ${prefix}admins  ${prefix}linkgrupo  ${prefix}regras`,
    '',
    '*Moderação*',
    `${prefix}ban  ${prefix}promover  ${prefix}demover  ${prefix}add  ${prefix}tagall  ${prefix}hidetag`,
    `${prefix}mute  ${prefix}desmute  ${prefix}fechar  ${prefix}abrir`,
    '',
    '*Proteções*',
    `${prefix}antilink on/off  ${prefix}antiflood on/off  ${prefix}antispam on/off`,
    '',
    '*Configuração*',
    `${prefix}setregras texto  ${prefix}setprefix símbolo  ${prefix}welcome on/off`,
    `${prefix}setwelcome texto  ${prefix}setgoodbye texto  ${prefix}resetgrupo`
  ].join('\n');
}

async function commandHandler(sock, message, metadata, group, from, sender, command, args, prefix) {
  const admins = adminList(metadata);
  const senderIsAdmin = isOwner(sender) || admins.some((id) => baseJid(id) === baseJid(sender));
  const botId = sock.user?.id || '';
  const botIsAdmin = admins.some((id) => baseJid(id) === baseJid(botId));
  const adminOnly = new Set([
    'ban', 'kick', 'promover', 'promote', 'demover', 'demote', 'add', 'mute', 'desmute',
    'tagall', 'hidetag', 'antilink', 'antiflood', 'antispam', 'welcome', 'goodbye',
    'setwelcome', 'setgoodbye', 'setregras', 'setprefix', 'fechar', 'abrir', 'resetgrupo'
  ]);

  if (adminOnly.has(command) && !senderIsAdmin) return send(sock, from, 'Somente administradores podem usar este comando.');

  if (['ban', 'kick', 'promover', 'promote', 'demover', 'demote', 'add', 'mute', 'desmute'].includes(command)) {
    const target = targetFromMessage(message, args);
    if (!target) return send(sock, from, `Responda ou mencione alguém. Exemplo: ${prefix}${command} @pessoa`);
    if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para executar esta ação.');
    if (baseJid(target) === baseJid(botId) || isOwner(target)) return send(sock, from, 'Não posso executar essa ação contra esse usuário.');
    if (command === 'add') {
      await sock.groupParticipantsUpdate(from, [target], 'add');
      return send(sock, from, `Usuário adicionado: ${mention(target)}`, { mentions: [target] });
    }
    if (['ban', 'kick'].includes(command)) {
      await sock.groupParticipantsUpdate(from, [target], 'remove');
      return send(sock, from, `Usuário removido: ${mention(target)}`, { mentions: [target] });
    }
    if (['promover', 'promote'].includes(command)) {
      await sock.groupParticipantsUpdate(from, [target], 'promote');
      return send(sock, from, `Usuário promovido: ${mention(target)}`, { mentions: [target] });
    }
    if (['demover', 'demote'].includes(command)) {
      await sock.groupParticipantsUpdate(from, [target], 'demote');
      return send(sock, from, `Administrador removido: ${mention(target)}`, { mentions: [target] });
    }
    const muted = new Set(group.muted);
    if (command === 'mute') muted.add(baseJid(target)); else muted.delete(baseJid(target));
    await updateGroup(from, { muted: [...muted] });
    return send(sock, from, command === 'mute' ? `Usuário silenciado: ${mention(target)}` : `Silenciamento removido: ${mention(target)}`, { mentions: [target] });
  }

  switch (command) {
    case 'menu': return send(sock, from, menu(prefix));
    case 'ping': return send(sock, from, 'Shania Yan Lite online.');
    case 'idgrupo': return send(sock, from, `ID do grupo:\n${from}`);
    case 'infogrupo': return send(sock, from, `*${metadata.subject}*\nMembros: ${metadata.participants.length}\nCriado em: ${metadata.creation ? new Date(metadata.creation * 1000).toLocaleString('pt-BR') : 'indisponível'}`);
    case 'admins': {
      const text = admins.map(mention).join('\n');
      return send(sock, from, `*Administradores*\n${text}`, { mentions: admins });
    }
    case 'linkgrupo': {
      if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para obter o link.');
      const code = await sock.groupInviteCode(from);
      return send(sock, from, `Link do grupo:\nhttps://chat.whatsapp.com/${code}`);
    }
    case 'regras': return send(sock, from, group.rules ? `*Regras do grupo*\n${group.rules}` : 'As regras ainda não foram configuradas.');
    case 'tagall':
    case 'hidetag': {
      const members = metadata.participants.map((participant) => participant.id);
      const text = command === 'hidetag' && args.length ? args.join(' ') : members.map(mention).join(' ');
      return send(sock, from, text, { mentions: members });
    }
    case 'antilink':
    case 'antiflood':
    case 'antispam': {
      const key = { antilink: 'antiLink', antiflood: 'antiFlood', antispam: 'antiSpam' }[command];
      const value = args[0]?.toLowerCase();
      if (!['on', 'off', '1', '0'].includes(value)) return send(sock, from, `Use ${prefix}${command} on ou ${prefix}${command} off.`);
      await updateGroup(from, { [key]: ['on', '1'].includes(value) });
      return send(sock, from, `${command} ${['on', '1'].includes(value) ? 'ativado' : 'desativado'}.`);
    }
    case 'welcome':
    case 'goodbye': {
      const key = command === 'welcome' ? 'welcome' : 'goodbye';
      const value = args[0]?.toLowerCase();
      if (!['on', 'off', '1', '0'].includes(value)) return send(sock, from, `Use ${prefix}${command} on ou ${prefix}${command} off.`);
      await updateGroup(from, { [key]: { ...group[key], enabled: ['on', '1'].includes(value) } });
      return send(sock, from, `${command} ${['on', '1'].includes(value) ? 'ativado' : 'desativado'}.`);
    }
    case 'setwelcome':
    case 'setgoodbye': {
      const key = command === 'setwelcome' ? 'welcome' : 'goodbye';
      const text = args.join(' ').trim();
      if (!text) return send(sock, from, `Use ${prefix}${command} sua mensagem.`);
      await updateGroup(from, { [key]: { ...group[key], message: text } });
      return send(sock, from, 'Mensagem salva.');
    }
    case 'setregras': {
      const text = args.join(' ').trim();
      if (!text) return send(sock, from, `Use ${prefix}setregras texto das regras.`);
      await updateGroup(from, { rules: text });
      return send(sock, from, 'Regras atualizadas.');
    }
    case 'setprefix': {
      const value = args[0]?.trim();
      if (!value || value.length !== 1) return send(sock, from, `Use ${prefix}setprefix com um único símbolo.`);
      await updateGroup(from, { prefix: value });
      return send(sock, from, `Prefixo do grupo alterado para ${value}.`);
    }
    case 'fechar':
    case 'abrir': {
      if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para alterar as configurações.');
      await sock.groupSettingUpdate(from, command === 'fechar' ? 'announcement' : 'not_announcement');
      return send(sock, from, command === 'fechar' ? 'Grupo fechado.' : 'Grupo aberto.');
    }
    case 'resetgrupo':
      await resetGroup(from);
      return send(sock, from, 'Configurações Lite do grupo restauradas.');
    default:
      return null;
  }
}

export default async function ShaniaYanLite(sock, message) {
  if (!message?.message || message.key?.fromMe) return;
  const from = message.key?.remoteJid;
  if (!from?.endsWith('@g.us')) return;
  const body = extractBody(message).trim();
  if (!body) return;
  const group = await getGroup(from);
  const metadata = await sock.groupMetadata(from);
  const sender = message.key.participant || from;
  const admins = adminList(metadata);
  const senderIsAdmin = isOwner(sender) || admins.some((id) => baseJid(id) === baseJid(sender));
  const botIsAdmin = admins.some((id) => baseJid(id) === baseJid(sock.user?.id || ''));
  const now = Date.now();
  const senderKey = baseJid(sender);

  if (!senderIsAdmin && group.antiLink && /(https?:\/\/|chat\.whatsapp\.com\/)/i.test(body)) {
    if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
    return;
  }
  if (!senderIsAdmin && group.antiFlood) {
    const timestamps = (group.flood[senderKey] || []).filter((time) => now - time < 10000);
    timestamps.push(now);
    const flood = { ...group.flood, [senderKey]: timestamps };
    await updateGroup(from, { flood });
    if (timestamps.length >= 6) {
      if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
      return;
    }
  }
  if (!senderIsAdmin && group.antiSpam && body) {
    const recent = recentMessages.get(from) || new Map();
    const previous = recent.get(senderKey);
    recent.set(senderKey, { body, time: now });
    recentMessages.set(from, recent);
    if (previous && previous.body === body && now - previous.time < 8000) {
      if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
      return;
    }
  }
  if (group.muted.includes(senderKey) && !senderIsAdmin) {
    if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
    return;
  }

  const prefix = group.prefix || config.prefixo || '/';
  if (!body.startsWith(prefix)) return;
  const parts = body.slice(prefix.length).trim().split(/\s+/);
  const command = (parts.shift() || '').toLowerCase();
  if (!command) return;
  try {
    await commandHandler(sock, message, metadata, group, from, sender, command, parts, prefix);
  } catch (error) {
    console.error(`[Lite] erro no comando ${command}:`, error.stack || error.message);
    await send(sock, from, 'Não foi possível executar o comando. Verifique se o bot é administrador.');
  }
}
