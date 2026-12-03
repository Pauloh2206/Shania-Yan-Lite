import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { downloadContentFromMessage, generateWAMessage, generateWAMessageFromContent } from '@whiskeysockets/baileys';
import { getGroup, updateGroup, resetGroup, replaceMention } from './utils/groupStore.js';
import { sendSticker } from './utils/sticker.js';
import liteMenu, { groupMenu, moderationMenu, stickerMenu, configMenu } from './menus/lite.js';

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

function unwrapQuoted(message) {
  const content = unwrapMessage(message?.message || {});
  return content.extendedTextMessage?.contextInfo?.quotedMessage || content;
}

async function getMediaBuffer(media, type) {
  const stream = await downloadContentFromMessage(media, type);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function makeSticker(sock, message, from, prefix) {
  const quoted = unwrapQuoted(message);
  const image = quoted.imageMessage;
  const video = quoted.videoMessage;
  if (!image && !video) {
    await send(sock, from, `Marque uma imagem ou vídeo de até 9.9 segundos e envie ${prefix}sticker.`, { quoted: message });
    return;
  }
  if (video && Number(video.seconds || 0) > 9.9) {
    await send(sock, from, 'O vídeo precisa ter no máximo 9.9 segundos.', { quoted: message });
    return;
  }
  const isVideo = Boolean(video);
  const buffer = await getMediaBuffer(isVideo ? video : image, isVideo ? 'video' : 'image');
  await sendSticker(sock, from, {
    sticker: buffer,
    type: isVideo ? 'video' : 'image',
    forceSquare: true,
    packname: 'Shania Yan Lite',
    author: config.nomebot || 'Shania Yan Lite'
  }, { quoted: message });
}

async function makeAudioSticker(sock, message, from) {
  const quoted = unwrapQuoted(message);
  const video = quoted.videoMessage;
  if (!video) throw new Error('Marque um vídeo com áudio para criar uma figurinha com som.');
  if (Number(video.seconds || 0) > 10) throw new Error('O vídeo precisa ter no máximo 10 segundos.');
  if (typeof sock.waUploadToServer !== 'function' || typeof sock.relayMessage !== 'function') {
    throw new Error('A conexão não expõe o suporte necessário para figurinhas com som.');
  }
  const tempDir = path.join(os.tmpdir(), `shania-scs-${crypto.randomUUID()}`);
  await fs.mkdir(tempDir, { recursive: true });
  const input = path.join(tempDir, 'input.mp4');
  const sticker = path.join(tempDir, 'sticker.webp');
  const audio = path.join(tempDir, 'audio.ogg');
  const run = (bin, args) => new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let error = '';
    child.stderr.on('data', chunk => { error += chunk.toString(); });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`${bin} encerrou com código ${code}: ${error.slice(-600)}`)));
  });
  try {
    await fs.writeFile(input, await getMediaBuffer(video, 'video'));
    await run('ffmpeg', ['-y', '-i', input, '-t', '10', '-vf', 'fps=12,scale=512:512:force_original_aspect_ratio=increase,crop=512:512', '-an', '-c:v', 'libwebp', '-loop', '0', '-q:v', '55', '-compression_level', '4', sticker]);
    await run('ffmpeg', ['-y', '-i', input, '-t', '10', '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-application', 'audio', '-f', 'ogg', audio]);
    const webpModule = await import('node-webpmux');
    const image = new (webpModule.default || webpModule).Image();
    await image.load(await fs.readFile(sticker));
    const exifJson = Buffer.from(JSON.stringify({ 'sticker-pack-id': 'https://github.com/Pauloh2206/Shania-Yan-Lite', 'sticker-pack-name': 'Shania Yan Lite', 'sticker-pack-publisher': config.nomebot || 'Shania Yan Lite', emojis: ['🎵'] }));
    const exifHeader = Buffer.from([0x49,0x49,0x2A,0x00,0x08,0x00,0x00,0x00,0x01,0x00,0x41,0x57,0x07,0x00,0x00,0x00,0x00,0x00,0x16,0x00,0x00,0x00]);
    const exif = Buffer.concat([exifHeader, exifJson]);
    exif.writeUIntLE(exifJson.length, 14, 4);
    image.exif = exif;
    const stickerBuffer = await image.save(null);
    const userJid = sock.user?.id || '';
    const upload = { upload: sock.waUploadToServer, userJid, mediaUploadTimeoutMs: 120000 };
    const stickerMessage = (await generateWAMessage(from, { sticker: stickerBuffer, mimetype: 'image/webp', isAnimated: true }, upload)).message.stickerMessage;
    const audioMessage = (await generateWAMessage(from, { audio: await fs.readFile(audio), mimetype: 'audio/ogg; codecs=opus', ptt: true }, upload)).message.audioMessage;
    const outgoing = generateWAMessageFromContent(from, { audioStickerMessage: { message: { stickerMessage: { ...stickerMessage, audioMessage: { ...audioMessage, ptt: false } } } } }, { userJid });
    await sock.relayMessage(from, outgoing.message, { messageId: outgoing.key.id });
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function commandHandler(sock, message, metadata, group, from, sender, command, args, prefix) {
  const admins = adminList(metadata);
  const senderIsAdmin = isOwner(sender) || admins.some((id) => baseJid(id) === baseJid(sender));
  const botId = sock.user?.id || '';
  const botIsAdmin = admins.some((id) => baseJid(id) === baseJid(botId));
  const adminOnly = new Set([
    'ban', 'kick', 'promover', 'promote', 'demover', 'demote', 'add', 'mute', 'desmute',
    'tagall', 'hidetag', 'antilink', 'antiflood', 'antispam',
    'setregras', 'setprefix', 'fechar', 'abrir', 'resetgrupo'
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
    case 'menu': return send(sock, from, await liteMenu(prefix, config.nomebot || 'Shania Yan Lite'));
    case 'menugrupo':
    case 'grupomenu': return send(sock, from, await groupMenu(prefix));
    case 'moderacao':
    case 'menumod': return send(sock, from, await moderationMenu(prefix));
    case 'menufig':
    case 'menusticker': return send(sock, from, await stickerMenu(prefix));
    case 'configgrupo': return send(sock, from, await configMenu(prefix));
    case 'sticker':
    case 'st':
    case 'stk':
    case 's': return makeSticker(sock, message, from, prefix);
    case 'scs':
      await makeAudioSticker(sock, message, from);
      return send(sock, from, '✅ Figurinha com som enviada.', { quoted: message });
    case 'toimg': {
      const quoted = unwrapQuoted(message);
      if (!quoted.stickerMessage) return send(sock, from, `Marque uma figurinha e use ${prefix}toimg.`, { quoted: message });
      const buffer = await getMediaBuffer(quoted.stickerMessage, 'sticker');
      return sock.sendMessage(from, { image: buffer }, { quoted: message });
    }
    case 'rename': {
      const quoted = unwrapQuoted(message);
      const text = args.join(' ');
      if (!quoted.stickerMessage || !text) return send(sock, from, `Use ${prefix}rename Autor/Pacote respondendo a uma figurinha.`, { quoted: message });
      const [author = '', packname = ''] = text.split('/');
      const buffer = await getMediaBuffer(quoted.stickerMessage, 'sticker');
      return sendSticker(sock, from, { sticker: buffer, type: 'image', author, packname }, { quoted: message });
    }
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
  if (!from?.endsWith('@g.us')) {
    return;
  }
  const body = extractBody(message).trim();
  if (!body) {
    return;
  }
  const group = await getGroup(from);
  const metadata = await sock.groupMetadata(from).catch((error) => {
    console.error(`Erro ao obter metadados de ${from}:`, error.message);
    return null;
  });
  if (!metadata) return;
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
  if (!body.startsWith(prefix)) {
    return;
  }
  const parts = body.slice(prefix.length).trim().split(/\s+/);
  const command = (parts.shift() || '').toLowerCase();
  if (!command) return;
  try {
    await commandHandler(sock, message, metadata, group, from, sender, command, parts, prefix);
  } catch (error) {
    console.error(`Erro no comando ${command}:`, error.stack || error.message);
    await send(sock, from, 'Não foi possível executar o comando. Verifique se o bot é administrador.');
  }
}
