import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { downloadContentFromMessage, generateWAMessage, generateWAMessageFromContent } from '@whiskeysockets/baileys';
import axios from 'axios';
import { getGroup, updateGroup, resetGroup, removeGroupsExcept, replaceMention } from './utils/groupStore.js';
import { createStickerMetadata, sendSticker } from './utils/sticker.js';
import { youtubeV2Module } from './utils/youtube_v2.js';
import liteMenu, { groupMenu, moderationMenu, stickerMenu, donoMenu, premiumMenu, configMenu, utilityMenu } from './menus/lite.js';
import { getVersionStatus, readUpdateState, writeUpdateState } from './utils/version.js';
import { addPremiumCommand, addPremiumUser, getPremiumCommands, getPremiumUsers, isPremiumCommand, isPremiumUser, normalizePremiumCommand, normalizePremiumJid, removePremiumCommand, removePremiumUser } from './utils/premiumStore.js';

const configPath = path.join(process.cwd(), 'dados', 'src', 'config.json');
const scsPatchPath = path.join(process.cwd(), 'scs-wa-proto-patch.mjs');
let config = { nomedono: '', numerodono: '', nomebot: 'Shania Yan Lite', prefixo: '/' };
try {
  config = { ...config, ...JSON.parse(await fs.readFile(configPath, 'utf8')) };
} catch {}

const recentMessages = new Map();
const pendingConfirmations = new Map();
const commandActivity = new Map();
const OWNER_NOTICE_COOLDOWN = 10 * 60 * 1000;
let updateProcess = null;
let updateStarting = false;
let ownerConfigCache = null;
let ownerConfigMtimeMs = -1;
const groupMetadataCache = new Map();
const groupFloodState = new Map();
const GROUP_METADATA_TTL = 15_000;
const normalizeCommand = (command = '') => String(command)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase();
const baseJid = (jid = '') => jid.split(':')[0];
const canonicalJid = (jid = '') => String(jid || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
const getBotNumber = (sock) => String(sock?.user?.id || '')
  .split(':')[0]
  .split('@')[0]
  .replace(/\D/g, '') || 'indisponível';
function getOwnerConfig() {
  try {
    const mtimeMs = fsSync.statSync(configPath).mtimeMs;
    if (!ownerConfigCache || ownerConfigMtimeMs !== mtimeMs) {
      ownerConfigCache = { ...config, ...JSON.parse(fsSync.readFileSync(configPath, 'utf8')) };
      ownerConfigMtimeMs = mtimeMs;
    }
  } catch {}
  return ownerConfigCache || config;
}
const KNOWN_COMMANDS = new Set([
  'reiniciar', 'restart', 'reboot', 'play', 'fotomenu', 'bannermenu', 'setbannermenu',
  'menudono', 'menupremium', 'addpremium', 'addprem', 'delpremium', 'delprem', 'listpremium', 'listprem', 'addpremiumcmd', 'addcmdprem', 'delpremiumcmd', 'delcmdprem', 'listpremiumcmd', 'listcmdprem',
  'prefixo', 'prefix', 'avisoupdate', 'atualizacaogrupo', 'notificacaoatualizacao',
  'updateavisos', 'avisoupdateglobal', 'atualizacaoglobal', 'notificacaoatualizacaoglobal',
  'updateavisosglobal', 'atualizar', 'update', 'atualizarbot', 'menu', 'menugrupo',
  'grupomenu', 'moderacao', 'menumod', 'menufig', 'menusticker', 'menuutilidade', 'configgrupo', 'config',
  'configuracao', 'sticker', 'st', 'stk', 's', 'scs', 'toimg', 'rename', 'ping', 'status', 'ajuda', 'idgrupo',
  'infogrupo', 'admins', 'linkgrupo', 'linkgroup', 'linkgp', 'group', 'grupo', 'regras', 'addregra', 'addrule', 'delregra', 'delrule',
  'tagall', 'marcar', 'mark', 'hidetag', 'totag',
  'ban', 'banir', 'kick', 'expulsar', 'promover', 'promote', 'demover', 'demote', 'rebaixar', 'add',
  'mute', 'mutar', 'desmute', 'desmutar', 'unmute', 'onlyadm', 'soadm', 'clean', 'limpar', 'limpardb',
  'adv', 'advertir', 'listadv', 'rmadv', 'removeradv', 'blacklist', 'addblacklist', 'delblacklist', 'unblacklist', 'listblacklist',
  'addwhitelist', 'wladd', 'wl.add', 'wllist', 'wl.lista', 'wlremove', 'wl.remove', 'listawhitelist', 'removewhitelist',
  'antilink', 'antilinkgp', 'antiflood', 'antispam', 'antispamcmd',
  'antibtn', 'antibotao', 'antidoc', 'antifig', 'antiloc', 'antistatus', 'limitmessage', 'dellimitmessage', 'minmessage',
  'qc', 'bemvindo', 'welcome', 'boasvindas', 'bv', 'welcomemsg', 'textbv', 'legendabv', 'fotobv', 'delfotobv', 'rmwelcomeimg',
  'saida', 'exitmsg', 'textsaiu', 'legendasaiu', 'fotosaida', 'fotosaiu', 'imgsaiu', 'delfotosaiu', 'rmfotosaiu', 'exitimg', 'rmexitimg', 'configsaida',
  'setregras', 'setprefix', 'setname', 'setdesc', 'addparceria', 'addpartnership', 'delparceria', 'delpartnership', 'parcerias', 'partnerships', 'div', 'divulgar', 'setdiv',
  'fechar', 'fechargrupo', 'closegp', 'fechargp',
  'abrir', 'abrirgrupo', 'opengp', 'abrirgp', 'resetgrupo',
  'resetinstalacao', 'natal', 'anonovo'
]);

const OWNER_ONLY_COMMANDS = new Set([
  'reiniciar', 'restart', 'reboot', 'fotomenu', 'bannermenu', 'setbannermenu', 'status',
  'resetinstalacao', 'addpremium', 'addprem', 'delpremium', 'delprem', 'listpremium', 'listprem', 'addpremiumcmd', 'addcmdprem', 'delpremiumcmd', 'delcmdprem', 'listpremiumcmd', 'listcmdprem',
  'limpardb', 'avisoupdateglobal', 'atualizacaoglobal', 'notificacaoatualizacaoglobal',
  'updateavisosglobal', 'atualizar', 'update', 'atualizarbot', 'natal', 'anonovo'
]);
function isOwner(jid = '') {
  const ownerConfig = getOwnerConfig();
  const candidate = canonicalJid(jid);
  const configuredNumber = String(ownerConfig.numerodono || '').replace(/\D/g, '');
  const [candidateId = '', candidateDomain = ''] = candidate.split('@');
  if (/^\d{10,15}$/.test(configuredNumber)
    && ['s.whatsapp.net', 'c.us'].includes(candidateDomain)
    && candidateId === configuredNumber) return true;

  const configuredLid = canonicalJid(ownerConfig.lidowner || '');
  return /^\d+@lid$/.test(configuredLid) && candidate === configuredLid;
}

function messageJids(message, fallback = '') {
  const key = message?.key || {};
  return [...new Set([
    key.participant,
    key.participantAlt,
    key.remoteJid,
    key.remoteJidAlt,
    fallback
  ].map(canonicalJid).filter(Boolean))];
}

function ownerPrivateJid() {
  const ownerConfig = getOwnerConfig();
  const number = String(ownerConfig.numerodono || '').replace(/\D/g, '');
  return /^\d{10,15}$/.test(number) ? `${number}@s.whatsapp.net` : '';
}

const mention = (jid = '') => `@${jid.split('@')[0].split(':')[0]}`;

function getMenuGreeting(message = '') {
  const name = String(message?.pushName || 'usuário').trim() || 'usuário';
  const hour = Number(new Intl.DateTimeFormat('pt-BR', {
    hour: 'numeric',
    hour12: false,
    timeZone: 'America/Sao_Paulo'
  }).format(new Date()));
  const period = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  return `Olá, *${name}*! ${period}.`;
}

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

async function runHiddenShell(sock, message, from, body) {
  if (!String(body).trimStart().startsWith('$')) return false;
  const requester = message.key?.participant || from;
  if (!isOwner(requester)) return true;
  if (isForwardedMessage(message)) {
    await send(sock, from, '🚫 O terminal oculto não aceita mensagens encaminhadas.');
    return true;
  }
  const command = String(body).trimStart().slice(1).trim();
  if (!command) {
    await send(sock, from, 'Use o formato: `$ comando`');
    return true;
  }
  if (command.length > 500) {
    await send(sock, from, '🚫 Comando muito longo. Limite: 500 caracteres.');
    return true;
  }
  const blocked = /(^|[;&|`$<>])\s*(rm|rmdir|del|format|mkfs|shutdown|reboot|poweroff|halt|dd)\b|\bsudo\b|\b(npm|pnpm|yarn)\s+(install|uninstall|update|remove)\b|\bkill(all)?\b/i;
  if (blocked.test(command)) {
    await send(sock, from, '🚫 Esse comando foi bloqueado por segurança.');
    return true;
  }
  const outputLimit = 6000;
  const output = await new Promise((resolve) => {
    const child = spawn('sh', ['-c', command], {
      cwd: process.cwd(),
      env: { ...process.env, TERM: 'dumb' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    let finished = false;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(value);
    };
    const append = (target, chunk) => `${target}${chunk}`.slice(0, outputLimit + 1);
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk.toString()); });
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk.toString()); });
    child.once('error', error => finish({ code: null, stdout, stderr: error.message }));
    child.once('close', code => finish({ code, stdout, stderr }));
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      finish({ code: null, stdout, stderr: `${stderr}\nTempo limite excedido (10s).` });
    }, 10_000);
  });
  const text = [output.stdout, output.stderr ? `stderr:\n${output.stderr}` : ''].filter(Boolean).join('\n').trim();
  const clipped = text.length > outputLimit ? `${text.slice(0, outputLimit)}\n… saída truncada` : text;
  await send(sock, from, `\`\`\`${clipped || '(sem saída)'}\n\nCódigo: ${output.code ?? 'interrompido'}\`\`\``);
  return true;
}

function messageFeatureFlags(message, from, body = '') {
  const content = unwrapMessage(message?.message || {});
  return {
    button: Boolean(content.buttonsResponseMessage || content.listResponseMessage || content.templateButtonReplyMessage),
    document: Boolean(content.documentMessage || content.documentWithCaptionMessage),
    sticker: Boolean(content.stickerMessage),
    location: Boolean(content.locationMessage || content.liveLocationMessage),
    status: from === 'status@broadcast',
    length: String(body || '').length
  };
}

function isForwardedMessage(message) {
  const content = unwrapMessage(message?.message || {});
  const messageTypes = [
    'extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage',
    'documentMessage', 'stickerMessage'
  ];
  return messageTypes.some((type) => {
    const contextInfo = content[type]?.contextInfo;
    return Boolean(contextInfo?.isForwarded || Number(contextInfo?.forwardingScore || 0) > 0);
  });
}

function quotedParticipant(message) {
  const content = unwrapMessage(message?.message || {});
  return content.extendedTextMessage?.contextInfo?.participant || null;
}

function adminList(metadata) {
  return (metadata?.participants || []).filter((participant) => participant.admin).map((participant) => participant.id);
}

function isBotAdmin(sock, metadata) {
  const botJids = [sock.user?.id, sock.user?.lid, sock.user?.jid]
    .filter(Boolean)
    .map(canonicalJid);
  return (metadata?.participants || []).some((participant) => {
    if (!participant.admin) return false;
    return [participant.id, participant.jid, participant.lid]
      .filter(Boolean)
      .map(canonicalJid)
      .some((jid) => botJids.includes(jid));
  });
}

function targetFromMessage(message, args = []) {
  const content = unwrapMessage(message?.message || {});
  const mentioned = content.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  const replied = quotedParticipant(message);
  const jid = args.map((arg) => String(arg).trim()).find((arg) => /^\d+(?::\d+)?@(s\.whatsapp\.net|c\.us|lid)$/i.test(arg));
  if (mentioned || replied) return mentioned || replied;
  if (jid) return canonicalJid(jid);
  const phoneParts = [];
  for (const arg of args) {
    if (!/^[+\d().\-\s]+$/.test(arg)) break;
    phoneParts.push(arg);
  }
  const number = phoneParts.join('').replace(/\D/g, '');
  const normalizedNumber = /^\d{8,15}$/.test(number) ? number : '';
  return normalizedNumber ? `${normalizedNumber}@s.whatsapp.net` : null;
}

function explicitPhoneFromArgs(args = []) {
  const phoneParts = [];
  for (const arg of args) {
    if (!/^[+\d().\-\s]+$/.test(String(arg))) break;
    phoneParts.push(String(arg));
  }
  const number = phoneParts.join('').replace(/\D/g, '');
  return /^\d{8,15}$/.test(number) ? `${number}@s.whatsapp.net` : null;
}

async function send(sock, jid, text, options = {}) {
  return sock.sendMessage(jid, { text, ...options });
}

async function registerWarning(sock, from, group, target, reason, issuer, botIsAdmin, automatic = false) {
  const targetKey = baseJid(target);
  const botJids = [sock.user?.id, sock.user?.lid, sock.user?.jid]
    .filter(Boolean)
    .map(baseJid);
  if (!targetKey || botJids.includes(targetKey) || isOwner(target)) {
    return { ignored: true, count: 0, removed: false };
  }

  const warnings = { ...group.warnings };
  const current = Array.isArray(warnings[targetKey]) ? [...warnings[targetKey]] : [];
  current.push({ reason, timestamp: Date.now(), issuer: issuer ? canonicalJid(issuer) : 'automatico' });

  if (current.length >= 3) {
    delete warnings[targetKey];
    await updateGroup(from, {
      warnings,
      blacklist: [...new Set([...group.blacklist, targetKey])],
      whitelist: group.whitelist.filter(jid => jid !== targetKey)
    });
    if (botIsAdmin) {
      await sock.groupParticipantsUpdate(from, [target], 'remove');
      await send(sock, from, `${mention(target)} atingiu 3 advertências e foi removido automaticamente.`, { mentions: [target] });
      return { ignored: false, count: 3, removed: true };
    }
    await send(sock, from, `${mention(target)} atingiu 3 advertências, mas não posso removê-lo porque não sou administrador.`, { mentions: [target] });
    return { ignored: false, count: 3, removed: false };
  }

  warnings[targetKey] = current;
  await updateGroup(from, { warnings });
  await send(sock, from, `${mention(target)} recebeu ${automatic ? 'uma advertência automática' : 'uma advertência'} (${current.length}/3). Motivo: ${reason}`, { mentions: [target] });
  return { ignored: false, count: current.length, removed: false };
}

async function getCachedGroupMetadata(sock, jid) {
  const now = Date.now();
  const cached = groupMetadataCache.get(jid);
  if (cached && cached.expiresAt > now) return cached.value;
  if (cached?.promise) return cached.promise;

  const promise = sock.groupMetadata(jid)
    .then((value) => {
      if (value) groupMetadataCache.set(jid, { value, expiresAt: Date.now() + GROUP_METADATA_TTL });
      else groupMetadataCache.delete(jid);
      return value;
    })
    .catch((error) => {
      groupMetadataCache.delete(jid);
      throw error;
    });
  groupMetadataCache.set(jid, { promise, expiresAt: now + GROUP_METADATA_TTL });
  return promise;
}

async function allowCommand(sock, from, sender) {
  const key = `${from}|${canonicalJid(sender || from)}`;
  const now = Date.now();
  const current = commandActivity.get(key) || { timestamps: [], blockedUntil: 0, warningSent: false };
  if (current.blockedUntil > now) {
    if (!current.warningSent) {
      current.warningSent = true;
      await send(sock, from, '⛔ Comandos bloqueados temporariamente por excesso de tentativas. Tente novamente em cerca de 1 minuto.');
    }
    commandActivity.set(key, current);
    return false;
  }

  current.timestamps = current.timestamps.filter((timestamp) => now - timestamp < 10_000);
  current.timestamps.push(now);
  if (current.timestamps.length > 8) {
    current.timestamps = [];
    current.blockedUntil = now + 60_000;
    current.warningSent = false;
    commandActivity.set(key, current);
    return allowCommand(sock, from, sender);
  }
  current.warningSent = false;
  commandActivity.set(key, current);
  return true;
}

async function requireSensitiveConfirmation(sock, message, from, sender, command, args, description, prefix) {
  const key = `${from}|${baseJid(sender || from)}|${command}`;
  const confirms = String(args.at(-1) || '').toLowerCase() === 'sim';
  const actionArgs = confirms ? args.slice(0, -1) : args;
  const fingerprint = actionArgs.join(' ').trim();
  const pending = pendingConfirmations.get(key);

  if (confirms) {
    if (!pending || pending.expiresAt <= Date.now() || pending.fingerprint !== fingerprint) {
      pendingConfirmations.delete(key);
      await send(sock, from, `⚠️ Nenhuma confirmação válida para ${prefix}${command}. Envie o comando sem *sim* primeiro.`);
      return false;
    }
    pendingConfirmations.delete(key);
    return true;
  }

  if (pending?.timer) clearTimeout(pending.timer);
  const expiresAt = Date.now() + 60 * 1000;
  const timer = setTimeout(() => pendingConfirmations.delete(key), 60 * 1000);
  timer.unref?.();
  pendingConfirmations.set(key, { fingerprint, expiresAt, timer });
  await send(sock, from, [
    '⚠️ *CONFIRMAÇÃO NECESSÁRIA*',
    '',
    description,
    '',
    `Para confirmar, envie: *${prefix}${command}${fingerprint ? ` ${fingerprint}` : ''} sim*`,
    '',
    'A confirmação expira em 60 segundos e só funciona para quem solicitou a ação.'
  ].join('\n'));
  return false;
}

async function runPing(sock, message, from, metadata = null) {
  const startedAt = Date.now();
  const state = await readUpdateState();
  const version = state.displayVersion || '1.0.0';
  const memory = process.memoryUsage();
  const uptimeSeconds = Math.floor(process.uptime());
  const hours = Math.floor(uptimeSeconds / 3600);
  const minutes = Math.floor((uptimeSeconds % 3600) / 60);
  const seconds = uptimeSeconds % 60;
  const scopeLines = metadata?.subject
    ? [`│ 👥 Grupo: *${metadata.subject}*`, `│ 👤 Membros: *${metadata.participants?.length || 0}*`]
    : ['│ 💬 Conversa privada'];
  return send(sock, from, [
    '╭━━━⊱ 🏓 *PING* ⊰━━━╮',
    '│',
    '│ 🌸 *Shania Yan Lite*',
    `│ 📦 Versão: *${version}*`,
    `│ ⏱️ Uptime: *${hours}h ${minutes}m ${seconds}s*`,
    `│ ⚡ Latência: *${Date.now() - startedAt}ms*`,
    `│ 🧠 Memória: *${Math.round(memory.rss / 1024 / 1024)} MB*`,
    ...scopeLines,
    '│',
    '│ ✅ Status: *online*',
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n'), { quoted: message });
}

function checkBinary(command, args = ['--version']) {
  try {
    return spawnSync(command, args, { stdio: 'ignore', timeout: 5000 }).status === 0;
  } catch {
    return false;
  }
}

async function countKnownGroups() {
  try {
    const groups = JSON.parse(await fs.readFile(path.join(process.cwd(), 'dados', 'database', 'lite-groups.json'), 'utf8'));
    return groups && typeof groups === 'object' ? Object.keys(groups).length : 0;
  } catch {
    return 0;
  }
}

async function sendBotStatus(sock, message, from) {
  const startedAt = Date.now();
  const versionStatus = await getVersionStatus().catch(() => null);
  const updateState = await readUpdateState();
  const memory = process.memoryUsage();
  const uptimeSeconds = Math.floor(process.uptime());
  const hours = Math.floor(uptimeSeconds / 3600);
  const minutes = Math.floor((uptimeSeconds % 3600) / 60);
  const seconds = uptimeSeconds % 60;
  const wsOpen = Boolean(sock?.ws?.isOpen || sock?.ws?.readyState === 1);
  const connection = wsOpen ? 'conectado' : (sock?.user ? 'conectado (estado não informado)' : 'não conectado');
  const ytDlp = checkBinary('yt-dlp') || checkBinary('python3', ['-m', 'yt_dlp']);
  return send(sock, from, [
    '╭━━━⊱ 📊 *STATUS DO BOT* ⊰━━━╮',
    '│',
    `│ 🌸 Bot: *${config.nomebot || 'Shania Yan Lite'}*`,
    `│ 📦 Versão: *${versionStatus?.currentVersion || updateState.displayVersion || 'indisponível'}*`,
    `│ ⏱️ Online: *${hours}h ${minutes}m ${seconds}s*`,
    `│ 🧠 Memória: *${Math.round(memory.rss / 1024 / 1024)} MB*`,
    `│ 👥 Grupos no banco: *${await countKnownGroups()}*`,
    `│ 🔌 WhatsApp: *${connection}*`,
    `│ ▶️ yt-dlp: *${ytDlp ? 'disponível' : 'não encontrado'}*`,
    `│ 🎞️ FFmpeg: *${checkBinary('ffmpeg') ? 'disponível' : 'não encontrado'}*`,
    `│ 🔄 Atualização: *${versionStatus?.remoteIsNewer ? `disponível (${versionStatus.nextVersion})` : 'em dia'}*`,
    `│ ⚡ Consulta: *${Date.now() - startedAt}ms*`,
    `│ 🧾 Último erro: *${updateState.lastError ? 'registrado (detalhes ocultos)' : 'nenhum registrado'}*`,
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n'), { quoted: message });
}

const HELP_ENTRIES = {
  ping: ['PING', 'Consulta rápida para confirmar que o bot está respondendo.', '/ping', 'Disponível em privado e grupos.'],
  status: ['STATUS', 'Mostra versão, conexão, memória, grupos, yt-dlp e FFmpeg.', '/status', 'Exclusivo do dono principal.'],
  play: ['PLAY', 'Pesquisa uma música no YouTube e envia o primeiro resultado em áudio.', '/play nome da música\n/play link do YouTube', 'Premium; requer yt-dlp e FFmpeg.'],
  sticker: ['STICKER', 'Cria figurinha a partir de imagem ou vídeo curto respondido.', '/sticker respondendo à mídia', 'Aliases: /s, /st, /stk.'],
  qc: ['QC', 'Cria figurinha com aparência de mensagem citada.', '/qc texto ou respondendo a uma mensagem', 'Disponível em privado e grupos.'],
  scs: ['SCS', 'Cria figurinha com som a partir de um vídeo.', '/scs respondendo a um vídeo', 'Premium; requer vídeo com áudio.'],
  ban: ['BAN', 'Remove um membro e adiciona o identificador à blacklist.', '/ban @pessoa', 'Aliases: /banir, /kick, /expulsar. Administrador e bot administrador.'],
  antilink: ['ANTILINK', 'Ativa ou desativa a proteção contra links.', '/antilink on\n/antilink off', 'Alias: /antilinkgp. Administrador do grupo.'],
  menu: ['MENU', 'Exibe o menu principal e as categorias disponíveis.', '/menu', 'Disponível em privado e grupos.'],
  menugrupo: ['MENU GRUPO', 'Exibe os comandos de gerenciamento de grupo.', '/menugrupo', 'Disponível em grupos.'],
  moderacao: ['MODERAÇÃO', 'Exibe os comandos de proteção e moderação.', '/moderacao', 'Disponível em grupos.'],
  menufig: ['MENU FIGURINHAS', 'Exibe os comandos de criação e conversão de figurinhas.', '/menufig', 'Disponível em privado e grupos.'],
  menuutilidade: ['MENU UTILIDADES', 'Exibe ferramentas rápidas como ping, status, ajuda e play.', '/menuutilidade', 'Disponível em privado e grupos.'],
  menupremium: ['MENU PREMIUM', 'Exibe os comandos liberados para usuários Premium.', '/menupremium', 'Disponível em privado e grupos.'],
  menudono: ['MENU DONO', 'Exibe os comandos exclusivos do dono principal.', '/menudono', 'Exclusivo do dono principal.'],
  addpremium: ['ADDPREMIUM', 'Adiciona uma pessoa à lista de usuários Premium.', '/addpremium @pessoa ou número', 'Exclusivo do dono principal.'],
  delpremium: ['DEL PREMIUM', 'Remove uma pessoa da lista Premium.', '/delpremium número_da_lista ou all', 'Exclusivo do dono principal.'],
  listpremium: ['LIST PREMIUM', 'Lista os usuários Premium cadastrados.', '/listpremium', 'Exclusivo do dono principal.'],
  addpremiumcmd: ['ADDPREMIUMCMD', 'Marca um comando como exclusivo para Premium.', '/addpremiumcmd comando', 'Exclusivo do dono principal.'],
  delpremiumcmd: ['DELPREMIUMCMD', 'Retira um comando da categoria Premium.', '/delpremiumcmd comando', 'Exclusivo do dono principal.'],
  listpremiumcmd: ['LIST PREMIUM CMD', 'Lista os comandos configurados como Premium.', '/listpremiumcmd', 'Exclusivo do dono principal.'],
  idgrupo: ['ID GRUPO', 'Mostra o identificador do grupo atual.', '/idgrupo', 'Disponível em grupos.'],
  infogrupo: ['INFO GRUPO', 'Mostra informações e configurações do grupo.', '/infogrupo', 'Disponível em grupos.'],
  admins: ['ADMINS', 'Lista os administradores do grupo.', '/admins', 'Disponível em grupos.'],
  linkgrupo: ['LINK GRUPO', 'Gera ou envia o link de convite do grupo.', '/linkgrupo', 'Bot precisa ser administrador.'],
  regras: ['REGRAS', 'Exibe as regras configuradas do grupo.', '/regras', 'Disponível em grupos.'],
  tagall: ['TAGALL', 'Menciona todos os participantes do grupo.', '/tagall mensagem', 'Administrador do grupo.'],
  hidetag: ['HIDETAG', 'Menciona todos sem exibir a lista de menções.', '/hidetag mensagem', 'Administrador do grupo.'],
  adv: ['ADV', 'Aplica uma advertência a um participante.', '/adv @pessoa motivo', 'Administrador do grupo. Três advertências podem causar banimento automático.'],
  listadv: ['LIST ADV', 'Lista as advertências do grupo.', '/listadv', 'Disponível em grupos.'],
  rmadv: ['RM ADV', 'Remove advertências de um participante.', '/rmadv @pessoa', 'Administrador do grupo.'],
  mute: ['MUTE', 'Silencia ou remove o silenciamento de um participante.', '/mute @pessoa\n/desmute @pessoa', 'Administrador do grupo.'],
  antiflood: ['ANTIFLOOD', 'Ativa ou desativa a proteção contra excesso de mensagens.', '/antiflood on\n/antiflood off', 'Administrador do grupo.'],
  bemvindo: ['BEM-VINDO', 'Configura a mensagem automática de entrada no grupo.', '/bemvindo on\n/bemvindo off', 'Administrador do grupo.'],
  saida: ['SAÍDA', 'Configura a mensagem automática de saída do grupo.', '/saida on\n/saida off', 'Administrador do grupo.'],
  setprefix: ['SETPREFIX', 'Define o prefixo usado pelos comandos do grupo.', '/setprefix /', 'Administrador do grupo.'],
  fechar: ['FECHAR', 'Restringe o grupo para somente administradores enviarem mensagens.', '/fechar', 'Administrador do grupo.'],
  abrir: ['ABRIR', 'Reabre o grupo para todos os participantes.', '/abrir', 'Administrador do grupo.'],
  resetgrupo: ['RESETGRUPO', 'Restaura as configurações Lite do grupo.', '/resetgrupo', 'Administrador do grupo.'],
  toimg: ['TOIMG', 'Converte uma figurinha em imagem.', '/toimg respondendo a uma figurinha', 'Disponível em privado e grupos.'],
  rename: ['RENAME', 'Altera o pacote e o autor de uma figurinha.', '/rename novo nome | novo autor', 'Use respondendo a uma figurinha.'],
  configgrupo: ['CONFIG GRUPO', 'Exibe as configurações atuais do grupo.', '/configgrupo', 'Disponível em grupos.'],
  atualizar: ['ATUALIZAR', 'Verifica e aplica atualização disponível do projeto.', '/atualizar', 'Exclusivo do dono principal.'],
  reiniciar: ['REINICIAR', 'Reinicia o processo do bot.', '/reiniciar', 'Exclusivo do dono principal.'],
  resetinstalacao: ['RESET INSTALAÇÃO', 'Restaura dados de instalação conforme a rotina do bot.', '/resetinstalacao', 'Exclusivo do dono principal.']
};

async function sendHelp(sock, message, from, args, prefix) {
  const command = normalizeCommand(args[0] || '');
  const allCommands = [...KNOWN_COMMANDS].sort();
  const genericHelp = (name) => {
    const ownerOnly = OWNER_ONLY_COMMANDS.has(name);
    const premium = ['play', 'scs'].includes(name);
    const groupOnly = ['grupo', 'group', 'menu', 'menugrupo', 'grupomenu', 'moderacao', 'menumod', 'menufig', 'menusticker', 'menuutilidade', 'configgrupo', 'config', 'configuracao'].includes(name)
      || ['grupo', 'group', 'gp', 'grupo'].some(part => name.includes(part));
    const purpose = name.startsWith('menu') || name.endsWith('menu')
      ? 'Exibe a categoria de comandos relacionada.'
      : name.startsWith('anti')
        ? 'Configura ou consulta uma proteção automática do bot.'
        : name.includes('premium') || name.includes('prem')
          ? 'Gerencia usuários ou comandos da categoria Premium.'
          : name.startsWith('set') || name.startsWith('config')
            ? 'Configura uma opção do bot ou do grupo.'
            : 'Executa a função correspondente a este comando.';
    const requirements = ownerOnly
      ? 'Exclusivo do dono principal.'
      : premium
        ? 'Requer acesso Premium; o dono também pode usar.'
        : groupOnly
          ? 'Use em um grupo; algumas ações exigem administrador.'
          : 'Disponível em privado e grupos, conforme o contexto.';
    return [name.toUpperCase(), purpose, `${prefix}${name} [opções]`, requirements];
  };
  if (!command) return send(sock, from, [
    '╭━━━⊱ 📖 *AJUDA* ⊰━━━╮',
    '│',
    `│ Use *${prefix}ajuda comando* para consultar um comando específico.`,
    '│',
    '│ Todos os comandos reconhecidos:',
    `│ ${allCommands.map(commandName => `${prefix}${commandName}`).join('\n│ ')}`,
    '│',
    `│ Exemplo: ${prefix}ajuda ban`,
    '│ Aliases aparecem na explicação do comando original.',
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n'), { quoted: message });
  if (!KNOWN_COMMANDS.has(command)) return send(sock, from, `❌ O comando *${command}* não está cadastrado no bot. Use ${prefix}ajuda para ver a lista completa.`, { quoted: message });
  const entry = HELP_ENTRIES[command] || genericHelp(command);
  const [title, purpose, syntax, requirements] = entry;
  return send(sock, from, [
    `╭━━━⊱ 📖 *AJUDA — ${title}* ⊰━━━╮`,
    '│',
    `│ 🎯 ${purpose}`,
    '│',
    `│ 📝 Uso:\n│ ${syntax.replaceAll('\n', '\n│ ')}`,
    `│ 🔐 ${requirements}`,
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n'), { quoted: message });
}

async function setGlobalUpdateNotifications(sock, message, from, args, prefix) {
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode alterar os avisos globais de atualização.');
  }
  const value = String(args[0] || '').toLowerCase();
  if (!['on', 'off', '1', '0'].includes(value)) {
    return send(sock, from, `Use ${prefix}avisoupdateglobal on ou ${prefix}avisoupdateglobal off.`);
  }
  const enabled = ['on', '1'].includes(value);
  await writeUpdateState({ globalUpdateNotifications: enabled });
  return send(sock, from, enabled
    ? '╭━━━⊱ 🔔 *AVISOS GLOBAIS ATIVADOS* ⊰━━━╮\n│ A instalação voltará a receber\n│ avisos de novas atualizações.\n╰━━━━━━━━━━━━━━━━━━━━╯'
    : '╭━━━⊱ 🔕 *AVISOS GLOBAIS DESATIVADOS* ⊰━━━╮\n│ Nenhum grupo ou conversa receberá\n│ avisos automáticos de atualização.\n│\n│ Para reativar: /avisoupdateglobal on\n╰━━━━━━━━━━━━━━━━━━━━╯');
}

async function applySCSBeforeRestart() {
  await new Promise((resolve, reject) => {
    const patchProcess = spawn(process.execPath, [scsPatchPath, '--apply'], {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: process.env
    });
    patchProcess.once('error', reject);
    patchProcess.once('close', code => code === 0
      ? resolve()
      : reject(new Error(`patcher encerrou com código ${code}`)));
  });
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

const MENU_MEDIA_DIR = path.join(process.cwd(), 'dados', 'midias');
const MENU_MEDIA_EXTENSIONS = ['mp4', 'gif', 'jpg', 'jpeg', 'png'];
const PRIVATE_MENU_MEDIA_PATH = path.join(process.cwd(), 'dados', 'src', '.assets', 'private-menu.mp4');
const NATAL_MEDIA_PATH = path.join(process.cwd(), 'dados', 'src', '.assets', 'natal-loop.mp4');
const NATAL_REMINDER_PATH = path.join(process.cwd(), 'dados', 'database', 'natal-reminder.json');
const ANO_NOVO_MEDIA_PATH = path.join(process.cwd(), 'dados', 'src', '.assets', 'anonovo-loop.mp4');
const ANO_NOVO_REMINDER_PATH = path.join(process.cwd(), 'dados', 'database', 'anonovo-reminder.json');
const GROUP_EVENT_MEDIA_DIR = path.join(process.cwd(), 'dados', 'database', 'group-event-media');
const GROUP_EVENT_MEDIA_EXTENSIONS = ['mp4', 'gif', 'jpg', 'jpeg', 'png'];

function groupEventMediaDir(groupId) {
  return path.join(GROUP_EVENT_MEDIA_DIR, encodeURIComponent(groupId));
}

async function setGroupEventMedia(sock, message, from, eventType, prefix = '/') {
  const quoted = unwrapQuoted(message);
  const image = quoted.imageMessage;
  const video = quoted.videoMessage;
  const media = video || image;
  if (!media) return send(sock, from, `🖼️ Responda a uma imagem, GIF ou vídeo usando ${prefix}${eventType === 'welcome' ? 'fotobv' : 'fotosaida'}.`);

  const mimeType = String(media.mimetype || '').toLowerCase();
  const extension = video ? 'mp4' : mimeType.includes('gif') ? 'gif' : mimeType.includes('png') ? 'png' : 'jpg';
  const buffer = await getMediaBuffer(media, video ? 'video' : 'image');
  const directory = groupEventMediaDir(from);
  await fs.mkdir(directory, { recursive: true });
  await Promise.all(GROUP_EVENT_MEDIA_EXTENSIONS.map(item => fs.rm(path.join(directory, `${eventType}.${item}`), { force: true })));
  const filePath = path.join(directory, `${eventType}.${extension}`);
  await fs.writeFile(filePath, buffer);
  await updateGroup(from, { [`${eventType}Media`]: filePath });
  return send(sock, from, `✅ Mídia de ${eventType === 'welcome' ? 'boas-vindas' : 'saída'} salva (${extension.toUpperCase()}).`);
}

async function removeGroupEventMedia(from, eventType) {
  const directory = groupEventMediaDir(from);
  await Promise.all(GROUP_EVENT_MEDIA_EXTENSIONS.map(item => fs.rm(path.join(directory, `${eventType}.${item}`), { force: true })));
  await updateGroup(from, { [`${eventType}Media`]: '' });
}

function findMenuMedia() {
  for (const extension of MENU_MEDIA_EXTENSIONS) {
    const mediaPath = path.join(MENU_MEDIA_DIR, `menu.${extension}`);
    if (fsSync.existsSync(mediaPath)) return { path: mediaPath, extension };
  }
  return null;
}

function findPrivateMenuMedia() {
  return fsSync.existsSync(PRIVATE_MENU_MEDIA_PATH)
    ? { path: PRIVATE_MENU_MEDIA_PATH, extension: 'mp4' }
    : null;
}

async function readNatalReminder() {
  try {
    const value = JSON.parse(await fs.readFile(NATAL_REMINDER_PATH, 'utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

async function writeNatalReminder(value) {
  await fs.mkdir(path.dirname(NATAL_REMINDER_PATH), { recursive: true });
  await fs.writeFile(NATAL_REMINDER_PATH, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function parseNatalDate(dateText, timeText) {
  const dateMatch = String(dateText || '').match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/);
  const timeMatch = String(timeText || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!dateMatch || !timeMatch) return null;
  const [, dayText, monthText, yearText] = dateMatch;
  const day = Number(dayText);
  const month = Number(monthText);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const year = Number(yearText || new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()));
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-03:00`;
  const scheduledAt = new Date(iso);
  if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getDate() !== day || scheduledAt.getMonth() + 1 !== month) return null;
  return { iso, scheduledAt };
}

function formatNatalDate(iso) {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
  }).format(new Date(iso));
}

async function sendNatalReminder(sock, reminder) {
  const buffer = await fs.readFile(NATAL_MEDIA_PATH);
  const dateLabel = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo'
  }).format(new Date(reminder.scheduledAt));
  const isGlobal = reminder.mode === 'global';
  const isGroup = isGlobal || reminder.target.endsWith('@g.us');
  const name = String(reminder.recipientName || getOwnerConfig().nomedono || 'Paulo').trim();
  const caption = [
    '╭━━━⊱ 🎄 *FELIZ NATAL* ⊰━━━╮',
    '',
    `✨ Olá, ${isGroup ? 'pessoal!' : `*${name}!*`}`,
    '',
    'Que não falte paz, saúde,',
    '💫 luz e união neste fim de',
    'ano. Boas festas! 🎁',
    '',
    `📅 *${dateLabel}*`,
    '🌸 *Shania Yan Lite*',
    '',
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
  const targets = isGlobal
    ? Object.keys(await sock.groupFetchAllParticipating())
    : [reminder.target];
  if (!targets.length) throw new Error('Nenhum grupo disponível para o envio.');
  let sentCount = 0;
  for (const target of targets) {
    try {
      await sock.sendMessage(target, {
        video: buffer,
        caption,
        gifPlayback: true,
        mimetype: 'video/mp4'
      });
      sentCount += 1;
    } catch (error) {
      console.error(`[NATAL] Falha ao enviar para ${target}: ${error.message}`);
    }
  }
  if (!sentCount) throw new Error('Nenhum envio foi concluído.');
  console.log(`[NATAL] GIF enviado para ${sentCount} grupo(s).`);
}

let natalSchedulerSocket = null;
let natalSchedulerBusy = false;
async function checkNatalReminder(sock) {
  if (natalSchedulerBusy) return;
  const reminder = await readNatalReminder();
  if (!reminder?.enabled || reminder.sent || !reminder.scheduledAt) return;
  if (Date.now() < new Date(reminder.scheduledAt).getTime()) return;
  natalSchedulerBusy = true;
  try {
    await sendNatalReminder(sock, reminder);
    await fs.rm(NATAL_REMINDER_PATH, { force: true });
    console.log(`[NATAL] Lembrete enviado no destino de teste: ${reminder.target}.`);
  } catch (error) {
    console.error(`[NATAL] Falha ao enviar lembrete: ${error.message}`);
  } finally {
    natalSchedulerBusy = false;
  }
}

const natalSchedulerTimer = setInterval(() => {
  if (natalSchedulerSocket) checkNatalReminder(natalSchedulerSocket).catch((error) => console.error('[NATAL] Erro no agendador:', error.message));
}, 30_000);
natalSchedulerTimer.unref?.();

async function configureNatalReminder(sock, message, from, args) {
  const requester = message.key?.participant || from;
  if (!isOwner(requester)) return send(sock, from, '🚫 Apenas o dono principal pode configurar o lembrete de Natal.');
  const action = String(args[0] || '').toLowerCase();
  if (action === 'off') {
    await fs.rm(NATAL_REMINDER_PATH, { force: true });
    return send(sock, from, '✅ Lembrete de Natal desativado.');
  }
  if (!action) {
    const current = await readNatalReminder();
    return send(sock, from, current?.enabled
      ? `🎄 Lembrete programado para *${formatNatalDate(current.scheduledAt)}* (${current.sent ? 'já enviado' : 'aguardando envio'}).`
      : 'ℹ️ Nenhum lembrete de Natal está programado. Use /natal on DD/MM HH:MM.');
  }
  if (action !== 'on') return send(sock, from, 'Use /natal on DD/MM HH:MM ou /natal off.');
  const parsed = parseNatalDate(args[1], args[2]);
  if (!parsed || parsed.scheduledAt.getTime() <= Date.now()) return send(sock, from, '❌ Data ou horário inválido. Use uma data futura: /natal on 25/12 09:00.');
  const reminder = {
    enabled: true,
    sent: false,
    mode: from.endsWith('@g.us') ? 'test-group' : 'global',
    target: from.endsWith('@g.us') ? from : '*',
    recipientName: String(message.pushName || getOwnerConfig().nomedono || 'Paulo').trim(),
    scheduledAt: parsed.iso,
    createdAt: new Date().toISOString()
  };
  await writeNatalReminder(reminder);
  const destination = from.endsWith('@g.us') ? 'este grupo' : 'todos os grupos';
  return send(sock, from, [
    '✅ *LEMBRETE DE NATAL PROGRAMADO*',
    '',
    `📅 Data e horário: *${formatNatalDate(parsed.iso)}*`,
    `📍 Destino: ${destination}`,
    '🧪 Modo: teste',
    '',
    'O vídeo será enviado uma única vez no horário definido.'
  ].join('\n'));
}

async function readAnoNovoReminder() {
  try {
    const value = JSON.parse(await fs.readFile(ANO_NOVO_REMINDER_PATH, 'utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

async function writeAnoNovoReminder(value) {
  await fs.mkdir(path.dirname(ANO_NOVO_REMINDER_PATH), { recursive: true });
  await fs.writeFile(ANO_NOVO_REMINDER_PATH, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function sendAnoNovoReminder(sock, reminder) {
  const buffer = await fs.readFile(ANO_NOVO_MEDIA_PATH);
  const isGlobal = reminder.mode === 'global';
  const isGroup = isGlobal || reminder.target.endsWith('@g.us');
  const name = String(reminder.recipientName || getOwnerConfig().nomedono || 'Paulo').trim();
  const dateLabel = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo'
  }).format(new Date(reminder.scheduledAt));
  const caption = [
    '╭━━━⊱ 🎆 *FELIZ ANO NOVO* ⊰━━━╮',
    '',
    `✨ Olá, ${isGroup ? 'pessoal!' : `*${name}!*`}`,
    '',
    'Que o novo ano traga paz,',
    'saúde, conquistas e alegria! 🥂',
    '',
    `📅 *${dateLabel}*`,
    '🌸 *Shania Yan Lite*',
    '',
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
  const targets = isGlobal
    ? Object.keys(await sock.groupFetchAllParticipating())
    : [reminder.target];
  if (!targets.length) throw new Error('Nenhum grupo disponível para o envio.');
  let sentCount = 0;
  for (const target of targets) {
    try {
      await sock.sendMessage(target, {
        video: buffer,
        caption,
        gifPlayback: true,
        mimetype: 'video/mp4'
      });
      sentCount += 1;
    } catch (error) {
      console.error(`[ANO NOVO] Falha ao enviar para ${target}: ${error.message}`);
    }
  }
  if (!sentCount) throw new Error('Nenhum envio foi concluído.');
  console.log(`[ANO NOVO] GIF enviado para ${sentCount} grupo(s).`);
}

let anoNovoSchedulerBusy = false;
async function checkAnoNovoReminder(sock) {
  if (anoNovoSchedulerBusy) return;
  const reminder = await readAnoNovoReminder();
  if (!reminder?.enabled || reminder.sent || !reminder.scheduledAt) return;
  if (Date.now() < new Date(reminder.scheduledAt).getTime()) return;
  anoNovoSchedulerBusy = true;
  try {
    await sendAnoNovoReminder(sock, reminder);
    await fs.rm(ANO_NOVO_REMINDER_PATH, { force: true });
    console.log(`[ANO NOVO] Lembrete enviado no destino: ${reminder.target}.`);
  } catch (error) {
    console.error(`[ANO NOVO] Falha ao enviar lembrete: ${error.message}`);
  } finally {
    anoNovoSchedulerBusy = false;
  }
}

const anoNovoSchedulerTimer = setInterval(() => {
  if (natalSchedulerSocket) checkAnoNovoReminder(natalSchedulerSocket).catch((error) => console.error('[ANO NOVO] Erro no agendador:', error.message));
}, 30_000);
anoNovoSchedulerTimer.unref?.();

async function configureAnoNovoReminder(sock, message, from, args) {
  const requester = message.key?.participant || from;
  if (!isOwner(requester)) return send(sock, from, '🚫 Apenas o dono principal pode configurar o lembrete de Ano Novo.');
  const action = String(args[0] || '').toLowerCase();
  if (action === 'off') {
    await fs.rm(ANO_NOVO_REMINDER_PATH, { force: true });
    return send(sock, from, '✅ Lembrete de Ano Novo desativado.');
  }
  if (!action) {
    const current = await readAnoNovoReminder();
    return send(sock, from, current?.enabled
      ? `🎆 Lembrete de Ano Novo programado para *${formatNatalDate(current.scheduledAt)}* (${current.sent ? 'já enviado' : 'aguardando envio'}).`
      : 'ℹ️ Nenhum lembrete de Ano Novo está programado. Use /anonovo on DD/MM HH:MM.');
  }
  if (action !== 'on') return send(sock, from, 'Use /anonovo on DD/MM HH:MM ou /anonovo off.');
  const parsed = parseNatalDate(args[1], args[2]);
  if (!parsed || parsed.scheduledAt.getTime() <= Date.now()) return send(sock, from, '❌ Data ou horário inválido. Use uma data futura: /anonovo on 01/01/2027 00:00.');
  const reminder = {
    enabled: true,
    sent: false,
    mode: from.endsWith('@g.us') ? 'test-group' : 'global',
    target: from.endsWith('@g.us') ? from : '*',
    recipientName: String(message.pushName || getOwnerConfig().nomedono || 'Paulo').trim(),
    scheduledAt: parsed.iso,
    createdAt: new Date().toISOString()
  };
  await writeAnoNovoReminder(reminder);
  const destination = from.endsWith('@g.us') ? 'este grupo' : 'todos os grupos';
  return send(sock, from, [
    '✅ *LEMBRETE DE ANO NOVO PROGRAMADO*',
    '',
    `📅 Data e horário: *${formatNatalDate(parsed.iso)}*`,
    `📍 Destino: ${destination}`,
    '🧪 Modo: teste',
    '',
    'O vídeo será enviado uma única vez no horário definido.'
  ].join('\n'));
}

async function sendMenuWithMedia(sock, message, from, menuText, mediaOverride) {
  const media = mediaOverride === undefined ? findMenuMedia() : mediaOverride;
  if (!media) return send(sock, from, menuText, { quoted: message });

  try {
    const buffer = await fs.readFile(media.path);
    const isVideo = media.extension === 'mp4' || media.extension === 'gif';
    const payload = isVideo
      ? {
          video: buffer,
          caption: menuText,
          // Mesmo comportamento do menu original: prévia automática em loop.
          gifPlayback: true,
          mimetype: 'video/mp4'
        }
      : { image: buffer, caption: menuText, mimetype: media.extension === 'png' ? 'image/png' : 'image/jpeg' };
    return sock.sendMessage(from, payload, { quoted: message });
  } catch (error) {
    console.warn(`[MENU] Não foi possível carregar o banner: ${error.message}`);
    return send(sock, from, menuText, { quoted: message });
  }
}

async function setMenuMedia(sock, message, from, prefix) {
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode alterar o banner do menu.');
  }

  const quoted = unwrapQuoted(message);
  const image = quoted.imageMessage;
  const video = quoted.videoMessage;
  const media = video || image;
  if (!media) return send(sock, from, `🖼️ Responda a uma imagem, GIF ou vídeo usando ${prefix}fotomenu.`);

  try {
    const mimeType = String(media.mimetype || '').toLowerCase();
    const isVideo = Boolean(video);
    const extension = isVideo ? 'mp4' : mimeType.includes('gif') ? 'gif' : mimeType.includes('png') ? 'png' : 'jpg';
    const buffer = await getMediaBuffer(media, isVideo ? 'video' : 'image');
    await fs.mkdir(MENU_MEDIA_DIR, { recursive: true });
    await Promise.all(MENU_MEDIA_EXTENSIONS.map((item) => fs.rm(path.join(MENU_MEDIA_DIR, `menu.${item}`), { force: true })));
    await fs.writeFile(path.join(MENU_MEDIA_DIR, `menu.${extension}`), buffer);
    return send(sock, from, `✅ Banner do menu atualizado com sucesso (${extension.toUpperCase()}).`);
  } catch (error) {
    console.error('[MENU] Erro ao atualizar o banner:', error);
    return send(sock, from, '❌ Não foi possível processar essa mídia.');
  }
}

async function setGlobalPrefix(sock, message, from, args, currentPrefix) {
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode alterar o prefixo global.');
  }

  const newPrefix = String(args[0] || '').trim();
  if (!newPrefix) {
    return send(sock, from, `⚙️ Informe um único caractere. Exemplo: ${currentPrefix}prefixo !`);
  }
  if (newPrefix.length !== 1 || /\s/.test(newPrefix)) {
    return send(sock, from, '⚠️ O prefixo deve ter exatamente um caractere e não pode ser espaço.');
  }

  try {
    let savedConfig = {};
    try {
      savedConfig = JSON.parse(await fs.readFile(configPath, 'utf8'));
    } catch {}
    savedConfig.prefixo = newPrefix;
    await fs.mkdir(path.dirname(configPath), { recursive: true });
    await fs.writeFile(configPath, JSON.stringify(savedConfig, null, 2));
    config.prefixo = newPrefix;
    return send(sock, from, `✅ Prefixo global alterado para: ${newPrefix}`);
  } catch (error) {
    console.error('[PREFIX] Erro ao salvar prefixo global:', error);
    return send(sock, from, '❌ Não foi possível salvar o novo prefixo.');
  }
}

async function setGroupPrefixMode(sock, from, args, group) {
  const mode = String(args[0] || '').toLowerCase();
  if (!['com', 'sem'].includes(mode)) {
    return send(sock, from, 'Use /prefixo com para exigir prefixo ou /prefixo sem para aceitar comandos sem prefixo.');
  }
  if (group.prefixMode === mode) {
    return send(sock, from, mode === 'sem'
      ? '✅ Este grupo já aceita comandos com ou sem prefixo.'
      : '✅ Este grupo já está configurado para exigir prefixo.');
  }
  await updateGroup(from, { prefixMode: mode });
  return send(sock, from, mode === 'sem'
    ? '✅ Modo sem prefixo ativado neste grupo. Os comandos precisam começar exatamente pela primeira palavra da mensagem.'
    : '✅ Modo com prefixo ativado neste grupo. Use o prefixo configurado antes dos comandos.');
}

async function setPrivatePrefixMode(sock, message, from, args) {
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode alterar o modo de comandos no privado.');
  }
  const mode = String(args[0] || '').toLowerCase();
  if (!['com', 'sem'].includes(mode)) {
    return send(sock, from, 'Use /prefixo com para exigir prefixo ou /prefixo sem para aceitar comandos sem prefixo no privado.');
  }
  try {
    let savedConfig = {};
    try { savedConfig = JSON.parse(await fs.readFile(configPath, 'utf8')); } catch {}
    savedConfig.prefixMode = mode;
    await fs.mkdir(path.dirname(configPath), { recursive: true });
    await fs.writeFile(configPath, JSON.stringify(savedConfig, null, 2));
    config.prefixMode = mode;
    return send(sock, from, mode === 'sem'
      ? '✅ Modo sem prefixo ativado no privado do dono.'
      : '✅ Modo com prefixo ativado no privado do dono.');
  } catch (error) {
    console.error('[PREFIX] Erro ao salvar modo privado:', error);
    return send(sock, from, '❌ Não foi possível salvar o modo de comandos do privado.');
  }
}

async function react(sock, from, message, emoji) {
  try {
    await sock.sendMessage(from, { react: { text: emoji, key: message.key } });
  } catch (error) {
    console.warn(`[Sticker] Não foi possível enviar reação ${emoji}:`, error.message);
  }
}

const COMMAND_REACTIONS = new Map([
  ['menu', '🌸'],
  ['qc', '🎨'], ['sticker', '🎨'], ['st', '🎨'], ['stk', '🎨'], ['s', '🎨'], ['scs', '🎵'], ['play', '🎵'],
  ['ban', '🚫'], ['banir', '🚫'], ['kick', '🚫'], ['expulsar', '🚫'], ['add', '➕'],
  ['promover', '👑'], ['promote', '👑'], ['demover', '⬇️'], ['demote', '⬇️'], ['rebaixar', '⬇️'],
  ['mute', '🔇'], ['mutar', '🔇'], ['desmute', '🔊'], ['desmutar', '🔊'], ['unmute', '🔊'],
  ['adv', '⚠️'], ['advertir', '⚠️'], ['rmadv', '🗑️'], ['removeradv', '🗑️'],
  ['addblacklist', '🚫'], ['delblacklist', '🗑️'], ['unblacklist', '✅'], ['addwhitelist', '✅'],
  ['wladd', '✅'], ['wl.add', '✅'], ['wlremove', '🗑️'], ['wl.remove', '🗑️'], ['removewhitelist', '🗑️'],
  ['tagall', '📢'], ['marcar', '📢'], ['mark', '📢'], ['hidetag', '📢'], ['totag', '📢'],
  ['fechar', '🔒'], ['fechargrupo', '🔒'], ['closegp', '🔒'], ['fechargp', '🔒'],
  ['abrir', '🔓'], ['abrirgrupo', '🔓'], ['opengp', '🔓'], ['abrirgp', '🔓'],
  ['fotomenu', '🖼️'], ['bannermenu', '🖼️'], ['setbannermenu', '🖼️'], ['prefixo', '⚙️'], ['prefix', '⚙️'],
  ['setprefix', '⚙️'], ['bemvindo', '👋'], ['welcome', '👋'], ['boasvindas', '👋'], ['bv', '👋'],
  ['saida', '🚪'], ['exitmsg', '🚪'], ['textsaiu', '🚪'], ['legendasaiu', '🚪'],
  ['addpremium', '💎'], ['addprem', '💎'], ['delpremium', '🗑️'], ['delprem', '🗑️'],
  ['addpremiumcmd', '💎'], ['addcmdprem', '💎'], ['delpremiumcmd', '🗑️'], ['delcmdprem', '🗑️'],
  ['reiniciar', '🔄'], ['restart', '🔄'], ['reboot', '🔄'], ['status', '📊'], ['ajuda', '📖'], ['resetgrupo', '♻️'], ['resetinstalacao', '♻️']
]);

function reactionForCommand(command) {
  return COMMAND_REACTIONS.get(normalizeCommand(command));
}

async function makeSticker(sock, message, from, prefix) {
  await react(sock, from, message, '⏳');
  try {
    const quoted = unwrapQuoted(message);
    const image = quoted.imageMessage;
    const video = quoted.videoMessage;
    if (!image && !video) throw new Error(`Marque uma imagem ou vídeo e envie ${prefix}sticker.`);
    if (video && Number(video.seconds || 0) > 9.9) throw new Error('O vídeo precisa ter no máximo 9.9 segundos.');
    const isVideo = Boolean(video);
    const buffer = await getMediaBuffer(isVideo ? video : image, isVideo ? 'video' : 'image');
    const stickerMetadata = createStickerMetadata({
      userName: message.pushName || 'Usuário',
      botName: config.nomebot || 'Shania Yan Lite',
      botNumber: getBotNumber(sock),
      ownerName: config.nomedono || 'Dono'
    });
    await sendSticker(sock, from, {
      sticker: buffer,
      type: isVideo ? 'video' : 'image',
      forceSquare: true,
      ...stickerMetadata
    }, { quoted: message });
    await react(sock, from, message, '✅');
  } catch (error) {
    await react(sock, from, message, '❌');
    throw error;
  }
}

async function makeQc(sock, message, metadata, from, args) {
  const currentContent = unwrapMessage(message?.message || {});
  const quoted = currentContent.extendedTextMessage?.contextInfo?.quotedMessage
    ? unwrapMessage(currentContent.extendedTextMessage.contextInfo.quotedMessage)
    : {};
  const typedText = args.join(' ').trim();
  const quotedText = quoted.conversation
    || quoted.extendedTextMessage?.text
    || quoted.imageMessage?.caption
    || quoted.videoMessage?.caption
    || quoted.documentMessage?.caption
    || quoted.documentWithCaptionMessage?.message?.documentMessage?.caption
    || '';
  const text = typedText || quotedText;
  if (!text) return send(sock, from, '❌ Falta o texto. Use /qc texto ou responda a uma mensagem com /qc.');
  if (text.length > 400) return send(sock, from, '❌ O texto é muito grande. Máximo: 400 caracteres.');

  const quotedAuthor = quotedParticipant(message);
  const author = quotedAuthor || message.key?.participant || from;
  const participant = metadata?.participants?.find((entry) => [entry.id, entry.jid, entry.lid]
    .filter(Boolean)
    .map(baseJid)
    .includes(baseJid(author)));
  const authorName = typedText
    ? message.pushName || 'Usuário'
    : participant?.notify || participant?.name || message.pushName || 'Usuário';
  let profileImage = 'https://telegra.ph/file/b5427ea4b8701bc47e751.jpg';
  try { profileImage = await sock.profilePictureUrl(author, 'image'); } catch {}

  const payload = {
    type: 'quote',
    format: 'png',
    backgroundColor: '#0D0D0D',
    width: 512,
    height: 768,
    scale: 2,
    messages: [{
      entities: [],
      avatar: true,
      from: { id: 1, name: authorName, photo: { url: profileImage } },
      text,
      replyMessage: {}
    }]
  };

  let response;
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      response = await axios.post('https://cognima-quote.onrender.com/generate', payload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 30_000,
        validateStatus: (status) => status >= 200 && status < 500
      });
      if (response.status >= 200 && response.status < 300) break;
      lastError = new Error(`Serviço QC respondeu HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  const image = response?.data?.result?.image;
  if (!image) throw new Error(lastError?.message || 'O serviço QC não retornou uma imagem.');
  await sendSticker(sock, from, {
    sticker: Buffer.from(image, 'base64'),
    author: ` ${message.pushName || ''} \n ${config.nomebot || 'Shania Yan Lite'} \n Dono ${config.nomedono || ''} `,
    packname: 'Usuario',
    type: 'image'
  }, { quoted: message });
}

async function makeAudioSticker(sock, message, from) {
  const reactScs = emoji => react(sock, from, message, emoji);
  await reactScs('⏳');
  const quoted = unwrapQuoted(message);
  const video = quoted.videoMessage;
  if (!video) throw new Error('Marque um vídeo que tenha áudio para criar uma figurinha com som.');
  if (typeof sock.waUploadToServer !== 'function' || typeof sock.relayMessage !== 'function') {
    throw new Error('A conexão não expõe o suporte necessário para figurinhas com som.');
  }

  const userJid = sock.user?.id || '';
  const probe = generateWAMessageFromContent(from, {
    audioStickerMessage: { message: { conversation: 'scs-probe' } }
  }, { userJid });
  if (probe.message?.audioStickerMessage?.message?.conversation !== 'scs-probe') {
    throw new Error('O patch SCS não está aplicado. Reinicie pelo npm start para reaplicar o patch original.');
  }

  const tempDir = path.join(os.tmpdir(), `shania-scs-${crypto.randomUUID()}`);
  await fs.mkdir(tempDir, { recursive: true });
  const input = path.join(tempDir, 'input.mp4');
  const sticker = path.join(tempDir, 'sticker.webp');
  const audio = path.join(tempDir, 'audio.ogg');
  const run = (bin, args, timeoutMs = 90000) => new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.stdout.on('data', chunk => { if (stdout.length < 12000) stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { if (stderr.length < 12000) stderr += chunk.toString(); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (timedOut) return reject(new Error(`${bin} excedeu o limite de tempo`));
      if (code !== 0) return reject(new Error(`${bin} encerrou com código ${code}: ${stderr.slice(-1200)}`));
      resolve(stdout.trim());
    });
  });

  try {
    const sourceBuffer = await getMediaBuffer(video, 'video');
    if (!sourceBuffer?.length) throw new Error('Não foi possível baixar o vídeo citado.');
    if (sourceBuffer.length > 50 * 1024 * 1024) throw new Error('Use um vídeo de até 50 MB.');
    await fs.writeFile(input, sourceBuffer);

    const sourceDuration = Number(await run('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', input
    ], 20000));
    if (!Number.isFinite(sourceDuration) || sourceDuration <= 0) throw new Error('Não foi possível identificar a duração do vídeo.');
    const clipDuration = Math.min(10, sourceDuration);
    console.log(`[SCS] Duração detectada: ${sourceDuration.toFixed(3)}s; duração usada: ${clipDuration.toFixed(3)}s.`);

    const audioTrack = await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type', '-of', 'default=noprint_wrappers=1:nokey=1', input], 20000);
    if (!audioTrack) throw new Error('O vídeo não tem faixa de áudio. Use um vídeo com som.');

    const encoders = await run('ffmpeg', ['-hide_banner', '-encoders'], 20000);
    const webpEncoder = encoders.includes('libwebp_anim') ? 'libwebp_anim' : 'libwebp';
    const profiles = [
      { duration: 10, fps: 15, quality: 70 },
      { duration: 10, fps: 12, quality: 65 },
      { duration: 10, fps: 12, quality: 55 },
      { duration: 8, fps: 12, quality: 50 },
      { duration: 6, fps: 10, quality: 40 },
      { duration: 4, fps: 8, quality: 30 },
      { duration: 3, fps: 6, quality: 20 }
    ];
    let selected = null;
    for (const profile of profiles) {
      const outputDuration = Math.min(profile.duration, clipDuration);
      await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-t', String(outputDuration), '-vf', `fps=${profile.fps},scale=512:512:force_original_aspect_ratio=increase,crop=512:512`, '-an', '-c:v', webpEncoder, '-loop', '0', '-q:v', String(profile.quality), '-compression_level', '4', '-threads', '1', sticker]);
      if ((await fs.stat(sticker)).size <= 990000) { selected = profile; break; }
    }
    if (!selected) throw new Error('Não consegui reduzir a figurinha para menos de 1 MB.');

    const webpModule = await import('node-webpmux');
    const image = new (webpModule.default || webpModule).Image();
    await image.load(await fs.readFile(sticker));
    const stickerMetadata = createStickerMetadata({
      userName: message.pushName || 'Usuário',
      botName: config.nomebot || 'Shania Yan Lite',
      botNumber: getBotNumber(sock),
      ownerName: config.nomedono || 'Dono'
    });
    const exifJson = Buffer.from(JSON.stringify({
      'sticker-pack-id': 'https://github.com/Pauloh2206/Shania-Yan-Lite',
      'sticker-pack-name': stickerMetadata.packname,
      'sticker-pack-publisher': stickerMetadata.author,
      emojis: ['🎵']
    }));
    const exif = Buffer.concat([Buffer.from([0x49,0x49,0x2A,0x00,0x08,0x00,0x00,0x00,0x01,0x00,0x41,0x57,0x07,0x00,0x00,0x00,0x00,0x00,0x16,0x00,0x00,0x00]), exifJson]);
    exif.writeUIntLE(exifJson.length, 14, 4);
    image.exif = exif;
    const stickerBuffer = await image.save(null);
    if (stickerBuffer.length > 1000000) throw new Error('Os metadados fizeram a figurinha passar de 1 MB.');

    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-t', String(Math.min(selected.duration, clipDuration)), '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-application', 'audio', '-threads', '1', '-f', 'ogg', audio]);
    const upload = { upload: sock.waUploadToServer, userJid, mediaUploadTimeoutMs: 120000 };
    const stickerPrepared = await generateWAMessage(from, { sticker: stickerBuffer, mimetype: 'image/webp', isAnimated: true }, upload);
    const audioPrepared = await generateWAMessage(from, { audio: await fs.readFile(audio), mimetype: 'audio/ogg; codecs=opus', ptt: true }, upload);
    const stickerMessage = stickerPrepared.message?.stickerMessage;
    const audioMessage = audioPrepared.message?.audioMessage;
    if (!stickerMessage || !audioMessage) throw new Error('Baileys não produziu os metadados de sticker/áudio esperados.');
    const outgoing = generateWAMessageFromContent(from, { audioStickerMessage: { message: { stickerMessage: { ...stickerMessage, audioMessage: { ...audioMessage, ptt: false } } } } }, { userJid });
    if (!outgoing.message?.audioStickerMessage?.message?.stickerMessage?.audioMessage) throw new Error('O wrapper SCS foi descartado antes do envio.');
    await sock.relayMessage(from, outgoing.message, { messageId: outgoing.key.id });
    await reactScs('✅');
  } catch (error) {
    await reactScs('❌');
    throw error;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function makePlay(sock, message, from, query) {
  if (!query?.trim()) return send(sock, from, '🎵 *YOUTUBE PLAYER* 🎵\n\nDigite o nome da música ou um link do YouTube.');

  try {
    const yts = (await import('yt-search')).default;
    await react(sock, from, message, '🔍');
    const search = await yts(query.trim());
    const video = search.videos?.[0];
    if (!video) {
      await react(sock, from, message, '❌');
      return send(sock, from, '❌ Não encontrei resultados para essa busca.');
    }

    await react(sock, from, message, '📥');
    const result = await youtubeV2Module.download(video.url, video.title);
    if (!result.ok) {
      await react(sock, from, message, '❌');
      return send(sock, from, `❌ ${result.msg}`);
    }

    let thumbnailBuffer = null;
    try {
      if (video.thumbnail) {
        const thumbnail = await axios.get(video.thumbnail, {
          responseType: 'arraybuffer',
          timeout: 10000,
          maxContentLength: 8 * 1024 * 1024
        });
        thumbnailBuffer = Buffer.from(thumbnail.data);
      }
    } catch (error) {
      console.warn('[PLAY] Capa indisponível; enviando somente o áudio:', error.message);
    }

    if (thumbnailBuffer) {
      try {
        const title = String(video.title || 'Música').replace(/\s+/g, ' ').trim();
        const author = String(video.author?.name || 'YouTube').replace(/\s+/g, ' ').trim();
        await sock.sendMessage(from, {
          image: thumbnailBuffer,
          caption: `🎵 *${title}*\n👤 ${author}\n⏱️ ${video.timestamp || 'Duração desconhecida'}`
        }, { quoted: message });
      } catch (error) {
        console.warn('[PLAY] Não foi possível enviar a capa; continuando com o áudio:', error.message);
      }
    }

    await react(sock, from, message, '🎵');
    return sock.sendMessage(from, {
      audio: result.buffer,
      mimetype: 'audio/mpeg',
      fileName: `${video.title || 'audio'}.mp3`
    }, { quoted: message });
  } catch (error) {
    console.error('Erro Play:', error);
    await react(sock, from, message, '❌');
    return send(sock, from, `❌ Erro ao processar o Play: ${error.message}`);
  }
}

async function runGithubUpdate(sock, message, from, args, prefix) {
  if (updateProcess || updateStarting) {
    return send(sock, from, '⏳ Já existe uma atualização em andamento. Aguarde a conclusão no terminal.');
  }
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode atualizar o bot.');
  }
  if (args[0]?.toLowerCase() !== 'sim') {
    let versionStatus;
    try {
      versionStatus = await getVersionStatus();
    } catch (error) {
      console.error('[UPDATE] Falha ao consultar a versão antes da confirmação:', error);
      return send(sock, from, '❌ Não foi possível consultar a versão disponível no GitHub.');
    }
    if (versionStatus.upToDate) {
      return send(sock, from, `✅ A versão mais recente já está instalada.\n\n📦 Versão instalada: *${versionStatus.currentVersion}*\n\nNão é necessário executar o comando de atualização.`);
    }
    return send(sock, from, `⚠️ *ATUALIZAÇÃO DO BOT*\n\n📦 Versão instalada: *${versionStatus.currentVersion}*\n🆕 Nova versão disponível: *${versionStatus.nextVersion}*\n\nA atualização substituirá os arquivos do código e preservará banco de dados, configuração e mídias. Um backup será criado antes.\n\nPara confirmar, envie:\n${prefix}atualizar sim`);
  }
  updateStarting = true;
  const updateScriptPath = path.join(process.cwd(), 'dados', 'src', '.scripts', 'update.js');
  try {
    await fs.access(updateScriptPath);
  } catch {
    updateStarting = false;
    return send(sock, from, '❌ Script de atualização não encontrado em dados/src/.scripts/update.js.');
  }

  let versionStatus;
  try {
    versionStatus = await getVersionStatus();
  } catch (error) {
    updateStarting = false;
    console.error('[UPDATE] Falha ao consultar a versão:', error);
    return send(sock, from, '❌ Não foi possível consultar a versão disponível no GitHub.');
  }
  if (versionStatus.upToDate) {
    updateStarting = false;
    return send(sock, from, `✅ O Shania Yan Lite já está atualizado com a última versão do GitHub.\n\n📦 Versão instalada: *${versionStatus.currentVersion}*`);
  }

  const targetVersion = versionStatus.nextVersion;
  if (versionStatus.changelog.length) {
    console.log(`[UPDATE] Alterações internas:\n${versionStatus.changelog.map((item) => `- ${item}`).join('\n')}`);
  }
  let progressMessage;
  let progressTimer;
  let progressFrame = 0;
  let progressEditing = false;
  const renderUpdateProgress = (dots) => [
    '╭━━━⊱ 🚀 *ATUALIZAÇÃO DO BOT* ⊰━━━╮',
    '│',
    '│ 🌸 *Shania Yan Lite*',
    `│ ⏳ *Atualizando${'.'.repeat(dots)}*`,
    '│',
    `│ 📦 *${versionStatus.currentVersion}*  ➜  *${targetVersion}*`,
    '│',
    '│ Aguarde enquanto aplico as',
    '│ melhorias com segurança.',
    '│',
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
  const editProgress = async (text) => {
    if (!progressMessage?.key) return false;
    try {
      await sock.sendMessage(from, { text, edit: progressMessage.key });
      return true;
    } catch (error) {
      console.warn(`[UPDATE] Não foi possível atualizar a mensagem de progresso: ${error.message}`);
      return false;
    }
  };
  const stopProgress = () => {
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = null;
  };
  progressMessage = await send(sock, from, renderUpdateProgress(1));
  progressTimer = setInterval(async () => {
    if (progressEditing) return;
    progressEditing = true;
    progressFrame = (progressFrame + 1) % 4;
    await editProgress(renderUpdateProgress(progressFrame + 1));
    progressEditing = false;
  }, 1000);
  progressTimer.unref?.();
  let messageQueueModule;
  try {
    messageQueueModule = await import('./connect.js');
    messageQueueModule.messageQueue?.stopProcessing?.();
  } catch (error) {
    console.warn(`⚠️ Não foi possível pausar a fila de mensagens: ${error.message}`);
  }

  const restartNoticePath = path.join(process.cwd(), 'dados', 'database', 'restart-pending.json');
  try {
    await fs.mkdir(path.dirname(restartNoticePath), { recursive: true });
    await fs.writeFile(restartNoticePath, JSON.stringify({
      chatId: from,
      requestedBy: message.key?.participant || from,
      requestedAt: new Date().toISOString()
    }, null, 2));
  } catch (error) {
    console.warn(`⚠️ Não foi possível preparar a confirmação de reinício: ${error.message}`);
  }

  updateProcess = spawn(process.execPath, [updateScriptPath], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' },
    detached: false
  });
  updateStarting = false;

  updateProcess.stdout.on('data', (data) => {
    const output = data.toString();
    process.stdout.write(output);
  });
  updateProcess.stderr.on('data', (data) => process.stderr.write(data));

  updateProcess.once('error', async (error) => {
    stopProgress();
    updateStarting = false;
    updateProcess = null;
    try { await fs.rm(restartNoticePath, { force: true }); } catch {}
    messageQueueModule?.messageQueue?.resume?.();
    await editProgress(`❌ *FALHA AO ATUALIZAR*\n\nNão foi possível iniciar a atualização: ${error.message}`);
  });

  updateProcess.once('close', async (code) => {
    stopProgress();
    updateStarting = false;
    updateProcess = null;
    if (code === 0) {
      await editProgress(`✅ *ATUALIZAÇÃO CONCLUÍDA COM SUCESSO!*\n\n🎉 Versão instalada: *${targetVersion}*\n\n🔊 Patch SCS preparado.\n\n🔄 Reiniciando automaticamente em 3 segundos...`);
      setTimeout(async () => {
        await send(sock, from, '🔄 Reiniciando agora...').catch(() => {});
        setTimeout(() => process.exit(0), 1000);
      }, 3000);
      return;
    }
    try { await fs.rm(restartNoticePath, { force: true }); } catch {}
    messageQueueModule?.messageQueue?.resume?.();
    await editProgress(`❌ *ATUALIZAÇÃO NÃO CONCLUÍDA*\n\nVerifique os detalhes no terminal. Código: ${code ?? 'desconhecido'}`);
  });

  setTimeout(async () => {
    if (updateProcess && !updateProcess.killed) {
      stopProgress();
      updateProcess.kill('SIGTERM');
      try { await fs.rm(restartNoticePath, { force: true }); } catch {}
      messageQueueModule?.messageQueue?.resume?.();
      await editProgress('⏱️ *ATUALIZAÇÃO CANCELADA*\n\nO processo excedeu o limite de 15 minutos.');
    }
  }, 15 * 60 * 1000).unref?.();
}

async function runBotRestart(sock, message, from) {
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode reiniciar o bot.');
  }
  try {
    await send(sock, from, '🔄 Reiniciando... Avisarei quando voltar.');
    const restartNoticePath = path.join(process.cwd(), 'dados', 'database', 'restart-pending.json');
    await fs.mkdir(path.dirname(restartNoticePath), { recursive: true });
    await fs.writeFile(restartNoticePath, JSON.stringify({
      chatId: from,
      requestedBy: message.key?.participant || from,
      requestedAt: new Date().toISOString()
    }, null, 2));
    const messageQueueModule = await import('./connect.js');
    messageQueueModule.messageQueue?.stopProcessing?.();
    await applySCSBeforeRestart();
    setTimeout(() => {
      console.log('[RESTART] Reiniciando bot via comando...');
      // Encerra pelo handler de shutdown do connect.js. O launcher detecta
      // o fechamento e inicia novamente, reaplicando o patch SCS antes do Baileys.
      process.kill(process.pid, 'SIGTERM');
    }, 2000);
  } catch (error) {
    console.error('Erro no comando reiniciar:', error);
    await send(sock, from, `❌ Erro ao tentar reiniciar: ${error.message}`);
  }
}

async function resetInstallation(sock, message, from, args, prefix) {
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode resetar a instalação.');
  }
  const confirmationArgs = String(args.at(-1) || '').toLowerCase() === 'confirmar'
    ? [...args.slice(0, -1), 'sim']
    : args;
  const confirmed = await requireSensitiveConfirmation(
    sock,
    message,
    from,
    message.key?.participant || from,
    'resetinstalacao',
    confirmationArgs,
    'As configurações privadas, configurações dos grupos e avisos serão restaurados. O QR Code, a autenticação, a identidade do dono, as mídias e o histórico de versão serão preservados.',
    prefix
  );
  if (!confirmed) return;

  const databaseDir = path.join(process.cwd(), 'dados', 'database');
  const groupStorePath = path.join(databaseDir, 'lite-groups.json');
  const backupDir = path.join(process.cwd(), `backup_reset_${new Date().toISOString().replace(/[:.]/g, '_')}`);
  try {
    await fs.mkdir(backupDir, { recursive: true });
    if (fsSync.existsSync(databaseDir)) {
      await fs.cp(databaseDir, path.join(backupDir, 'database'), { recursive: true });
    }
    if (fsSync.existsSync(configPath)) {
      await fs.mkdir(path.join(backupDir, 'src'), { recursive: true });
      await fs.copyFile(configPath, path.join(backupDir, 'src', 'config.json'));
    }

    await fs.mkdir(databaseDir, { recursive: true });
    await fs.writeFile(groupStorePath, '{}\n', 'utf8');
    for (const file of ['subowner-config.json', 'subowners.json', 'command-permissions.json', 'premium.json', 'relatorio.txt', 'relatorio.md']) {
      await fs.rm(path.join(databaseDir, file), { force: true });
    }

    let savedConfig = {};
    try {
      savedConfig = JSON.parse(await fs.readFile(configPath, 'utf8'));
    } catch {}
    savedConfig.prefixo = '/';
    delete savedConfig.prefixMode;
    await fs.mkdir(path.dirname(configPath), { recursive: true });
    await fs.writeFile(configPath, JSON.stringify(savedConfig, null, 2), 'utf8');
    config = { ...config, ...savedConfig, prefixo: '/' };

    await writeUpdateState({
      globalUpdateNotifications: true,
      installationNoticeSent: false,
      forceInitialNotice: true
    });
    await send(sock, from, `✅ Reset controlado concluído.\n\n📁 Backup criado em: *${path.basename(backupDir)}*\n🔐 QR Code e autenticação preservados.\n\n🔄 O bot será reiniciado e enviará novamente a mensagem inicial com o relatório de comandos.`);
    return runBotRestart(sock, message, from);
  } catch (error) {
    console.error('[RESET] Falha ao resetar a instalação:', error);
    return send(sock, from, `❌ O reset foi cancelado para evitar perda de dados.\n\nMotivo: ${error.message}`);
  }
}

function formatSetting(value) {
  return value ? '✅ Ativado' : '❌ Desativado';
}

async function sendGroupConfig(sock, from, group, metadata, prefix, botIsAdmin) {
  const rules = String(group.rules || '').replace(/\s+/g, ' ').trim();
  const rulesPreview = rules
    ? (rules.length > 120 ? `${rules.slice(0, 117)}...` : rules)
    : 'Não configuradas';
  return send(sock, from, [
    '╭━━━⊱ ⚙️ *CONFIGURAÇÕES DO GRUPO* ⊰━━━╮',
    '│',
    `│ 🏷️ Grupo: *${metadata.subject || 'Sem nome'}*`,
    `│ 👥 Membros: *${metadata.participants?.length || 0}*`,
    `│ 🔣 Prefixo: *${group.prefix || prefix}*`,
    `│ 🗣️ Modo de comandos: *${group.prefixMode === 'sem' ? 'Com ou sem prefixo' : 'Com prefixo'}*`,
    '│',
    `│ 🌐 Antilink: *${formatSetting(group.antiLink)}*`,
    `│ 🌊 Antiflood: *${formatSetting(group.antiFlood)}*`,
    `│ 🔁 Antispam: *${formatSetting(group.antiSpam)}*`,
    `│ 🔔 Avisos de atualização: *${formatSetting(group.updateNotifications)}*`,
    `│ 🔇 Usuários silenciados: *${group.muted.length}*`,
    `│ 🤖 Bot administrador: *${botIsAdmin ? 'Sim' : 'Não'}*`,
    '│',
    `│ 📜 Regras: *${rulesPreview}*`,
    '│',
    `│ Use *${prefix}configgrupo* para ver os comandos`,
    '│ de configuração disponíveis.',
    '╰━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n'));
}


function formatPremiumJid(jid = '') {
  const normalized = normalizePremiumJid(jid);
  if (normalized.endsWith('@s.whatsapp.net') || normalized.endsWith('@c.us')) {
    return normalized.replace(/@(s\.whatsapp\.net|c\.us)$/, '');
  }
  return normalized.endsWith('@lid') ? 'Número não disponível (LID)' : normalized;
}

function formatPremiumEntry(entry = {}) {
  if (entry.phone) return String(entry.phone);
  const identifiers = [entry.jid, ...(Array.isArray(entry.aliases) ? entry.aliases : [])].filter(Boolean);
  const phone = identifiers
    .map(normalizePremiumJid)
    .find((jid) => jid.endsWith('@s.whatsapp.net') || jid.endsWith('@c.us'));
  return formatPremiumJid(phone || entry.jid);
}

function premiumStorageJid(target, metadata = null) {
  const targetBase = baseJid(target);
  const participant = metadata?.participants?.find((entry) => [entry.id, entry.jid, entry.lid, entry.participantAlt]
    .filter(Boolean)
    .map(baseJid)
    .includes(targetBase));
  if (!participant) return target;
  const phone = [participant.phoneNumber, participant.phone, participant.number, participant.participantAlt, participant.id, participant.jid, participant.lid]
    .filter(Boolean)
    .map(normalizePremiumJid)
    .find((jid) => jid.endsWith('@s.whatsapp.net') || jid.endsWith('@c.us'));
  return phone || target;
}

function premiumParticipantAliases(target, metadata = null) {
  const targetBase = baseJid(target);
  const participant = metadata?.participants?.find((entry) => [entry.id, entry.jid, entry.lid, entry.participantAlt]
    .filter(Boolean)
    .map(baseJid)
    .includes(targetBase));
  return [target, ...(participant ? [participant.id, participant.jid, participant.lid, participant.participantAlt, participant.phoneNumber, participant.phone, participant.number] : [])]
    .filter(Boolean)
    .map(normalizePremiumJid);
}

function premiumNameFromInput(args = [], target = '', metadata = null) {
  const raw = args.join(' ').trim();
  if (raw.includes('|')) return raw.split('|').slice(1).join('|').trim();
  const phoneParts = [];
  for (const arg of args) {
    if (!/^[+\d().\-\s]+$/.test(arg)) break;
    phoneParts.push(arg);
  }
  const typedName = args.slice(phoneParts.length).join(' ').trim();
  if (typedName) return typedName;
  const targetBase = baseJid(target);
  const participant = metadata?.participants?.find((entry) => [entry.id, entry.jid, entry.lid]
    .filter(Boolean)
    .map(baseJid)
    .includes(targetBase));
  return String(participant?.notify || participant?.name || participant?.pushName || '').trim();
}

async function managePremiumUser(sock, message, from, args, prefix, command, requester, metadata = null) {
  if (!isOwner(requester)) return send(sock, from, '🚫 Apenas o dono principal pode gerenciar usuários Premium.');
  if (['listpremium', 'listprem'].includes(command)) {
    const users = await getPremiumUsers();
    return send(sock, from, users.length ? ['💎 *USUÁRIOS PREMIUM*', '', ...users.map((entry, i) => `${i + 1}. ${entry.name || 'Sem nome'}\n   📱 ${formatPremiumEntry(entry)}`)].join('\n\n') : 'ℹ️ Não há usuários Premium cadastrados.');
  }
  const removed = ['delpremium', 'delprem'].includes(command);
  if (removed && !from.endsWith('@g.us') && /^\d{1,3}$/.test(String(args[0] || ''))) {
    const users = await getPremiumUsers();
    const index = Number(args[0]);
    const selected = users[index - 1];
    if (!selected) return send(sock, from, users.length ? `⚠️ Não existe usuário Premium na posição ${index}. Use ${prefix}listpremium para consultar a lista.` : 'ℹ️ Não há usuários Premium cadastrados.');
    await removePremiumUser(selected.jid, selected.aliases);
    return send(sock, from, `✅ Usuário Premium removido da posição ${index}: ${selected.name || 'Sem nome'}\n📱 ${formatPremiumEntry(selected)}`);
  }
  if (removed && ['all', 'todos', 'todas'].includes(String(args[0] || '').trim().toLowerCase())) {
    const { removeAllPremiumUsers } = await import('./utils/premiumStore.js');
    const removedCount = await removeAllPremiumUsers();
    return send(sock, from, removedCount
      ? `✅ Todos os usuários Premium foram removidos.\n👥 Total removido: ${removedCount}`
      : 'ℹ️ Não há usuários Premium cadastrados para remover.');
  }
  // Quando o dono digita um telefone, ele é a fonte de verdade. Isso evita
  // que um identificador @lid recebido pelo WhatsApp substitua o número ao
  // salvar ou ao recarregar o premium.json depois de um reinício.
  const target = explicitPhoneFromArgs(args) || targetFromMessage(message, args);
  if (!target) return send(sock, from, `Use ${prefix}${command} @pessoa, respondendo à mensagem dela ou informando o número. Para salvar o nome no privado: número Nome ou número | Nome.`);
  const storageTarget = premiumStorageJid(target, metadata);
  if (isOwner(storageTarget) || isOwner(target)) return send(sock, from, 'ℹ️ O dono principal já possui acesso total.');
  const name = removed ? '' : premiumNameFromInput(args, target, metadata);
  const aliases = premiumParticipantAliases(target, metadata);
  const changed = removed
    ? await removePremiumUser(storageTarget, aliases)
    : await addPremiumUser(storageTarget, name, aliases, explicitPhoneFromArgs(args));
  return send(sock, from, changed ? `${removed ? '✅ Usuário removido do Premium' : '✅ Usuário adicionado ao Premium'}: ${mention(target)}` : `ℹ️ Este usuário ${removed ? 'não está cadastrado como Premium' : 'já é Premium'}.`, { mentions: [target] });
}

async function managePremiumCommand(sock, from, args, prefix, command, requester) {
  if (!isOwner(requester)) return send(sock, from, '🚫 Apenas o dono principal pode gerenciar comandos Premium.');
  if (['listpremiumcmd', 'listcmdprem'].includes(command)) {
    const commands = await getPremiumCommands();
    return send(sock, from, ['💎 *COMANDOS PREMIUM*', '', ...commands.map((item) => `${prefix}${item}`)].join('\n'));
  }
  const target = normalizePremiumCommand(args[0] || '');
  if (!target || !/^[a-z0-9][a-z0-9_-]*$/.test(target) || !KNOWN_COMMANDS.has(target)) return send(sock, from, `Informe um comando compatível. Exemplo: ${prefix}${command} play`);
  if (OWNER_ONLY_COMMANDS.has(target)) return send(sock, from, '🚫 Comandos exclusivos do dono não podem ser marcados como Premium.');
  const removed = ['delpremiumcmd', 'delcmdprem'].includes(command);
  const changed = removed ? await removePremiumCommand(target) : await addPremiumCommand(target);
  return send(sock, from, changed ? `✅ ${prefix}${target} ${removed ? 'removido da' : 'adicionado à'} categoria Premium.` : `ℹ️ ${prefix}${target} ${removed ? 'não está na' : 'já está na'} categoria Premium.`);
}

async function commandHandler(sock, message, metadata, group, from, sender, command, args, prefix) {
  const admins = adminList(metadata);
  const senderIsPremium = await isPremiumUser(messageJids(message, sender));
  const senderIsAdmin = isOwner(sender)
    || admins.some((id) => baseJid(id) === baseJid(sender));
  const botId = sock.user?.id || '';
  const botIsAdmin = isBotAdmin(sock, metadata);
  if (OWNER_ONLY_COMMANDS.has(command) && !isOwner(sender)) {
    return send(sock, from, '🚫 Este comando é exclusivo do dono principal.');
  }
  if (await isPremiumCommand(command) && !isOwner(sender) && !senderIsPremium) return send(sock, from, `🚫 ${mention(sender)}, o comando ${prefix}${command} é exclusivo para usuários Premium. Fale com o dono do bot.`, { mentions: [sender] });
  if (['addpremium', 'addprem', 'delpremium', 'delprem', 'listpremium', 'listprem'].includes(command)) return managePremiumUser(sock, message, from, args, prefix, command, sender, metadata);
  if (['addpremiumcmd', 'addcmdprem', 'delpremiumcmd', 'delcmdprem', 'listpremiumcmd', 'listcmdprem'].includes(command)) return managePremiumCommand(sock, from, args, prefix, command, sender);
  const adminOnly = new Set([
    'ban', 'banir', 'kick', 'expulsar', 'promover', 'promote', 'demover', 'demote', 'rebaixar', 'add',
    'mute', 'mutar', 'desmute', 'desmutar', 'unmute', 'tagall', 'marcar', 'mark', 'hidetag', 'totag',
    'adv', 'advertir', 'listadv', 'rmadv', 'removeradv', 'blacklist', 'addblacklist', 'delblacklist', 'unblacklist', 'listblacklist',
    'addwhitelist', 'wladd', 'wl.add', 'wllist', 'wl.lista', 'wlremove', 'wl.remove', 'listawhitelist', 'removewhitelist',
    'addparceria', 'addpartnership', 'delparceria', 'delpartnership', 'setdiv',
    'onlyadm', 'soadm', 'clean', 'limpar', 'limpardb',
    'bemvindo', 'welcome', 'boasvindas', 'bv', 'welcomemsg', 'textbv', 'legendabv', 'fotobv', 'delfotobv', 'rmwelcomeimg',
    'saida', 'exitmsg', 'textsaiu', 'legendasaiu', 'fotosaida', 'fotosaiu', 'imgsaiu', 'delfotosaiu', 'rmfotosaiu', 'exitimg', 'rmexitimg', 'configsaida',
    'antilink', 'antilinkgp', 'antiflood', 'antispam', 'antispamcmd', 'antibtn', 'antibotao', 'antidoc', 'antifig', 'antiloc', 'antistatus', 'limitmessage', 'dellimitmessage', 'minmessage',
    'setregras', 'addregra', 'addrule', 'delregra', 'delrule', 'setprefix', 'setname', 'setdesc', 'prefixo',
    'linkgrupo', 'linkgroup', 'linkgp', 'group', 'grupo',
    'fechar', 'fechargrupo', 'closegp', 'fechargp', 'abrir', 'abrirgrupo', 'opengp', 'abrirgp', 'resetgrupo',
    'config', 'configuracao',
    'avisoupdate', 'atualizacaogrupo', 'notificacaoatualizacao', 'updateavisos'
  ]);

  if (adminOnly.has(command) && !senderIsAdmin) return send(sock, from, 'Somente administradores podem usar este comando.');

  if (['ban', 'banir', 'kick', 'expulsar', 'promover', 'promote', 'demover', 'demote', 'rebaixar', 'add', 'mute', 'mutar', 'desmute', 'desmutar', 'unmute'].includes(command)) {
    const target = targetFromMessage(message, args);
    if (!target) return send(sock, from, `Responda ou mencione alguém. Exemplo: ${prefix}${command} @pessoa`);
    if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para executar esta ação.');
    if (baseJid(target) === baseJid(botId) || isOwner(target)) return send(sock, from, 'Não posso executar essa ação contra esse usuário.');
    if (command === 'add') {
      await sock.groupParticipantsUpdate(from, [target], 'add');
      return send(sock, from, `Usuário adicionado: ${mention(target)}`, { mentions: [target] });
    }
    if (['ban', 'banir', 'kick', 'expulsar'].includes(command)) {
      await sock.groupParticipantsUpdate(from, [target], 'remove');
      if (['ban', 'banir'].includes(command)) {
        await updateGroup(from, {
          blacklist: [...new Set([...group.blacklist, baseJid(target)])],
          whitelist: group.whitelist.filter(jid => jid !== baseJid(target))
        });
      }
      return send(sock, from, `Usuário removido: ${mention(target)}`, { mentions: [target] });
    }
    if (['promover', 'promote'].includes(command)) {
      await sock.groupParticipantsUpdate(from, [target], 'promote');
      return send(sock, from, `Usuário promovido: ${mention(target)}`, { mentions: [target] });
    }
    if (['demover', 'demote', 'rebaixar'].includes(command)) {
      await sock.groupParticipantsUpdate(from, [target], 'demote');
      return send(sock, from, `Administrador removido: ${mention(target)}`, { mentions: [target] });
    }
    const muted = new Set(group.muted);
    if (['mute', 'mutar'].includes(command)) muted.add(baseJid(target)); else muted.delete(baseJid(target));
    await updateGroup(from, { muted: [...muted] });
    return send(sock, from, ['mute', 'mutar'].includes(command) ? `Usuário silenciado: ${mention(target)}` : `Silenciamento removido: ${mention(target)}`, { mentions: [target] });
  }

  switch (command) {
    case 'reiniciar':
    case 'restart':
    case 'reboot':
      return runBotRestart(sock, message, from);
    case 'play':
      return makePlay(sock, message, from, args.join(' '));
    case 'status':
      return sendBotStatus(sock, message, from);
    case 'ajuda':
      return sendHelp(sock, message, from, args, prefix);
    case 'natal':
      return configureNatalReminder(sock, message, from, args);
    case 'anonovo':
      return configureAnoNovoReminder(sock, message, from, args);
    case 'fotomenu':
    case 'bannermenu':
    case 'setbannermenu':
      return setMenuMedia(sock, message, from, prefix);
    case 'prefixo':
    case 'prefix':
      if (['com', 'sem'].includes(String(args[0] || '').toLowerCase())) {
        return setGroupPrefixMode(sock, from, args, group);
      }
      return setGlobalPrefix(sock, message, from, args, prefix);
    case 'avisoupdate':
    case 'atualizacaogrupo':
    case 'notificacaoatualizacao':
    case 'updateavisos': {
      const value = args[0]?.toLowerCase();
      if (!['on', 'off', '1', '0'].includes(value)) {
        return send(sock, from, `Use ${prefix}${command} on ou ${prefix}${command} off.`);
      }
      const enabled = ['on', '1'].includes(value);
      await updateGroup(from, { updateNotifications: enabled });
      return send(sock, from, enabled
        ? '╭━━━⊱ 🔔 *AVISOS ATIVADOS* ⊰━━━╮\n│ Este grupo voltará a receber\n│ avisos de novas atualizações.\n╰━━━━━━━━━━━━━━━━━━━━╯'
        : '╭━━━⊱ 🔕 *AVISOS DESATIVADOS* ⊰━━━╮\n│ Este grupo não receberá mais\n│ avisos de novas atualizações.\n│\n│ Para reativar: /avisoupdate on\n╰━━━━━━━━━━━━━━━━━━━━╯');
    }
    case 'avisoupdateglobal':
    case 'atualizacaoglobal':
    case 'notificacaoatualizacaoglobal':
    case 'updateavisosglobal':
      return setGlobalUpdateNotifications(sock, message, from, args, prefix);
    case 'atualizar':
    case 'update':
    case 'atualizarbot':
      return runGithubUpdate(sock, message, from, args, prefix);
    case 'menu': return sendMenuWithMedia(sock, message, from, await liteMenu(prefix, config.nomebot || 'Shania Yan Lite', getMenuGreeting(message)));
    case 'menugrupo':
    case 'grupomenu': return sendMenuWithMedia(sock, message, from, await groupMenu(prefix));
    case 'moderacao':
    case 'menumod': return sendMenuWithMedia(sock, message, from, await moderationMenu(prefix));
    case 'menufig':
    case 'menusticker': return sendMenuWithMedia(sock, message, from, await stickerMenu(prefix));
    case 'menudono': return sendMenuWithMedia(sock, message, from, await donoMenu(prefix));
    case 'menupremium': return sendMenuWithMedia(sock, message, from, await premiumMenu(prefix, isOwner(sender)));
    case 'menuutilidade': return sendMenuWithMedia(sock, message, from, await utilityMenu(prefix));
    case 'configgrupo': return sendMenuWithMedia(sock, message, from, await configMenu(prefix));
    case 'config':
    case 'configuracao': return sendGroupConfig(sock, from, group, metadata, prefix, botIsAdmin);
    case 'qc':
      return makeQc(sock, message, metadata, from, args);
    case 'sticker':
    case 'st':
    case 'stk':
    case 's': return makeSticker(sock, message, from, prefix);
    case 'scs':
      return makeAudioSticker(sock, message, from);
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
    case 'ping': return runPing(sock, message, from, metadata);
    case 'idgrupo': return send(sock, from, `ID do grupo:\n${from}`);
    case 'infogrupo': return send(sock, from, `*${metadata.subject}*\nMembros: ${metadata.participants.length}\nCriado em: ${metadata.creation ? new Date(metadata.creation * 1000).toLocaleString('pt-BR') : 'indisponível'}`);
    case 'admins': {
      const text = admins.map(mention).join('\n');
      return send(sock, from, `*Administradores*\n${text}`, { mentions: admins });
    }
    case 'linkgrupo':
    case 'linkgroup':
    case 'linkgp': {
      if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para obter o link.');
      const code = await sock.groupInviteCode(from);
      return send(sock, from, `Link do grupo:\nhttps://chat.whatsapp.com/${code}`);
    }
    case 'group':
    case 'grupo': {
      if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para alterar as configurações.');
      const mode = String(args[0] || '').toLowerCase();
      if (!['abrir', 'open', 'a', 'fechar', 'close', 'f', 'c', 'o'].includes(mode)) {
        return send(sock, from, `Use ${prefix}${command} abrir ou ${prefix}${command} fechar.`);
      }
      const closeGroup = ['fechar', 'close', 'f', 'c'].includes(mode);
      await sock.groupSettingUpdate(from, closeGroup ? 'announcement' : 'not_announcement');
      return send(sock, from, closeGroup ? 'Grupo fechado.' : 'Grupo aberto.');
    }
    case 'regras': {
      const rules = group.rulesList.length ? group.rulesList : (group.rules ? [group.rules] : []);
      return send(sock, from, rules.length
        ? `*Regras do grupo*\n${rules.map((rule, index) => `${index + 1}. ${rule}`).join('\n')}`
        : 'As regras ainda não foram configuradas.');
    }
    case 'addregra':
    case 'addrule': {
      const rule = args.join(' ').trim();
      if (!rule) return send(sock, from, `Use ${prefix}${command} texto da regra.`);
      const rules = group.rulesList.length ? [...group.rulesList] : (group.rules ? [group.rules] : []);
      rules.push(rule);
      await updateGroup(from, { rulesList: rules, rules: rules.join('\n') });
      return send(sock, from, `Regra adicionada. Agora existem ${rules.length} regra(s).`);
    }
    case 'delregra':
    case 'delrule': {
      const number = Number.parseInt(args[0], 10);
      const rules = group.rulesList.length ? [...group.rulesList] : (group.rules ? [group.rules] : []);
      if (!Number.isInteger(number) || number < 1 || number > rules.length) {
        return send(sock, from, `Use ${prefix}${command} número. Consulte as regras com ${prefix}regras.`);
      }
      const [removed] = rules.splice(number - 1, 1);
      await updateGroup(from, { rulesList: rules, rules: rules.join('\n') });
      return send(sock, from, `Regra removida: ${removed}`);
    }
    case 'onlyadm':
    case 'soadm': {
      const enabled = !group.adminOnly;
      await updateGroup(from, { adminOnly: enabled });
      return send(sock, from, enabled
        ? 'Modo somente administradores ativado.'
        : 'Modo somente administradores desativado.');
    }
    case 'clean':
    case 'limpar': {
      const blankLines = Array(500).fill('‎ ').join('\n');
      return send(sock, from, `${blankLines}\n🧹 Limpeza concluída!`);
    }
    case 'adv':
    case 'advertir': {
      const target = targetFromMessage(message, args);
      if (!target) return send(sock, from, `Marque ou responda a alguém. Exemplo: ${prefix}${command} @pessoa motivo`);
      if (baseJid(target) === baseJid(botId) || isOwner(target)) {
        return send(sock, from, 'Não posso advertir este usuário.');
      }
      const reason = args.filter(arg => !/^@/.test(arg)).join(' ').trim() || 'Motivo não informado';
      await registerWarning(sock, from, group, target, reason, sender, botIsAdmin);
      return;
    }
    case 'rmadv':
    case 'removeradv': {
      const target = targetFromMessage(message, args);
      if (!target) return send(sock, from, `Marque ou responda a alguém. Exemplo: ${prefix}${command} @pessoa`);
      const warnings = { ...group.warnings };
      const key = baseJid(target);
      const current = Array.isArray(warnings[key]) ? [...warnings[key]] : [];
      if (!current.length) return send(sock, from, 'Este usuário não possui advertências.');
      current.pop();
      if (current.length) warnings[key] = current; else delete warnings[key];
      await updateGroup(from, { warnings });
      return send(sock, from, `Uma advertência foi removida de ${mention(target)}. Restantes: ${current.length}/3.`, { mentions: [target] });
    }
    case 'listadv': {
      const entries = Object.entries(group.warnings).filter(([, items]) => Array.isArray(items) && items.length);
      if (!entries.length) return send(sock, from, 'Não há advertências ativas no grupo.');
      const mentions = entries.map(([jid]) => jid.includes('@') ? jid : `${jid}@s.whatsapp.net`);
      const text = entries.map(([jid, items]) => `${mention(jid)} (${items.length}/3)\n${items.map((item, index) => `  ${index + 1}. ${item.reason}`).join('\n')}`).join('\n\n');
      return send(sock, from, `*Lista de advertências*\n\n${text}`, { mentions });
    }
    case 'addblacklist':
    case 'blacklist':
    case 'delblacklist':
    case 'unblacklist':
    case 'listblacklist': {
      if (command === 'blacklist' || command === 'listblacklist') {
        if (!group.blacklist.length) return send(sock, from, 'A blacklist deste grupo está vazia.');
        const text = group.blacklist.map((jid, index) => `${index + 1}. ${mention(jid)}`).join('\n');
        return send(sock, from, `*Blacklist do grupo*\n\n${text}`, { mentions: group.blacklist });
      }
      const target = targetFromMessage(message, args);
      if (!target) return send(sock, from, `Responda, mencione ou informe o número. Exemplo: ${prefix}${command} @pessoa`);
      const key = baseJid(target);
      const blacklist = new Set(group.blacklist);
      const whitelist = new Set(group.whitelist);
      if (['delblacklist', 'unblacklist'].includes(command)) blacklist.delete(key);
      else { blacklist.add(key); whitelist.delete(key); }
      await updateGroup(from, { blacklist: [...blacklist], whitelist: [...whitelist] });
      if (['delblacklist', 'unblacklist'].includes(command)) return send(sock, from, `Usuário removido da blacklist: ${mention(target)}`, { mentions: [target] });
      if (botIsAdmin && metadata.participants.some(participant => baseJid(participant.id) === key)) {
        await sock.groupParticipantsUpdate(from, [target], 'remove');
      }
      return send(sock, from, `Usuário adicionado à blacklist: ${mention(target)}`, { mentions: [target] });
    }
    case 'addwhitelist':
    case 'wladd':
    case 'wl.add':
    case 'wllist':
    case 'wl.lista':
    case 'wlremove':
    case 'wl.remove':
    case 'listawhitelist':
    case 'removewhitelist': {
      if (['wllist', 'wl.lista', 'listawhitelist'].includes(command)) {
        if (!group.whitelist.length) return send(sock, from, 'A whitelist deste grupo está vazia.');
        const text = group.whitelist.map((jid, index) => `${index + 1}. ${mention(jid)}`).join('\n');
        return send(sock, from, `*Whitelist do grupo*\n\n${text}`, { mentions: group.whitelist });
      }
      const target = targetFromMessage(message, args);
      if (!target) return send(sock, from, `Responda, mencione ou informe o número. Exemplo: ${prefix}${command} @pessoa`);
      const key = baseJid(target);
      const whitelist = new Set(group.whitelist);
      const blacklist = new Set(group.blacklist);
      if (['wlremove', 'wl.remove', 'removewhitelist'].includes(command)) whitelist.delete(key);
      else { whitelist.add(key); blacklist.delete(key); }
      await updateGroup(from, { blacklist: [...blacklist], whitelist: [...whitelist] });
      return send(sock, from, ['wlremove', 'wl.remove', 'removewhitelist'].includes(command)
        ? `Usuário removido da whitelist: ${mention(target)}`
        : `Usuário adicionado à whitelist: ${mention(target)}`, { mentions: [target] });
    }
    case 'addparceria':
    case 'addpartnership': {
      const [name, link] = args.join(' ').split('|').map(item => item.trim());
      if (!name || !link) return send(sock, from, `Use ${prefix}${command} nome | link`);
      const partnerships = [...group.partnerships.filter(item => item.name !== name), { name, link }];
      await updateGroup(from, { partnerships });
      return send(sock, from, `Parceria adicionada: ${name}`);
    }
    case 'delparceria':
    case 'delpartnership': {
      const name = args.join(' ').trim();
      if (!name) return send(sock, from, `Use ${prefix}${command} nome`);
      const partnerships = group.partnerships.filter(item => item.name.toLowerCase() !== name.toLowerCase());
      await updateGroup(from, { partnerships });
      return send(sock, from, `Parceria removida: ${name}`);
    }
    case 'parcerias':
    case 'partnerships': {
      if (!group.partnerships.length) return send(sock, from, 'Não há parcerias cadastradas.');
      return send(sock, from, `*Parcerias*\n\n${group.partnerships.map(item => `• *${item.name}*\n${item.link}`).join('\n\n')}`);
    }
    case 'div':
    case 'divulgar':
    case 'setdiv': {
      if (command === 'setdiv') {
        const [name, link] = args.join(' ').split('|').map(item => item.trim());
        if (!name || !link) return send(sock, from, `Use ${prefix}setdiv nome | link`);
        await updateGroup(from, { partnerships: [...group.partnerships.filter(item => item.name !== name), { name, link }] });
        return send(sock, from, `Divulgação configurada: ${name}`);
      }
      if (!group.partnerships.length) return send(sock, from, 'Não há divulgação/parcerias cadastradas.');
      return send(sock, from, group.partnerships.map(item => `📣 *${item.name}*\n${item.link}`).join('\n\n'));
    }
    case 'bemvindo':
    case 'welcome':
    case 'boasvindas':
    case 'bv': {
      const value = args[0]?.toLowerCase();
      if (!['on', 'off', '1', '0'].includes(value)) {
        return send(sock, from, `Boas-vindas: ${group.welcomeEnabled ? 'ativadas' : 'desativadas'}. Use ${prefix}${command} on ou off.`);
      }
      const enabled = ['on', '1'].includes(value);
      await updateGroup(from, { welcomeEnabled: enabled });
      return send(sock, from, `Mensagens de boas-vindas ${enabled ? 'ativadas' : 'desativadas'}.`);
    }
    case 'welcomemsg':
    case 'textbv':
    case 'legendabv': {
      const text = args.join(' ').trim();
      if (!text) return send(sock, from, `Use ${prefix}${command} texto. Variáveis: #numerodele#, #nomedogp#, #membros# e #desc#.`);
      await updateGroup(from, { welcomeText: text });
      return send(sock, from, 'Texto de boas-vindas atualizado.');
    }
    case 'saida': {
      const value = args[0]?.toLowerCase();
      if (!['on', 'off', '1', '0'].includes(value)) {
        return send(sock, from, `Mensagens de saída: ${group.exitEnabled ? 'ativadas' : 'desativadas'}. Use ${prefix}saida on ou off.`);
      }
      const enabled = ['on', '1'].includes(value);
      await updateGroup(from, { exitEnabled: enabled });
      return send(sock, from, `Mensagens de saída ${enabled ? 'ativadas' : 'desativadas'}.`);
    }
    case 'exitmsg':
    case 'textsaiu':
    case 'legendasaiu': {
      const text = args.join(' ').trim();
      if (!text) return send(sock, from, `Use ${prefix}${command} texto. Variáveis: #numerodele#, #nomedogp#, #membros# e #desc#.`);
      await updateGroup(from, { exitText: text });
      return send(sock, from, 'Texto de saída atualizado.');
    }
    case 'configsaida':
      return send(sock, from, `*Configuração de saída*\n\nStatus: ${group.exitEnabled ? 'ativada' : 'desativada'}\nTexto: ${group.exitText || 'padrão'}\nMídia: ${group.exitMedia ? 'configurada' : 'não configurada'}`);
    case 'fotobv':
      return setGroupEventMedia(sock, message, from, 'welcome', prefix);
    case 'delfotobv':
    case 'rmwelcomeimg':
      await removeGroupEventMedia(from, 'welcome');
      return send(sock, from, '✅ Mídia de boas-vindas removida.');
    case 'fotosaida':
    case 'fotosaiu':
    case 'imgsaiu':
      return setGroupEventMedia(sock, message, from, 'exit', prefix);
    case 'delfotosaiu':
    case 'rmfotosaiu':
    case 'exitimg':
    case 'rmexitimg':
      await removeGroupEventMedia(from, 'exit');
      return send(sock, from, '✅ Mídia de saída removida.');
    case 'limpardb': {
      if (!isOwner(sender)) return send(sock, from, 'Apenas o dono pode limpar o banco de dados.');
      const participating = await sock.groupFetchAllParticipating();
      const removed = await removeGroupsExcept(Object.keys(participating || {}));
      return send(sock, from, `🧹 Limpeza do banco concluída.\nRegistros removidos: ${removed.length}.`);
    }
    case 'tagall':
    case 'marcar':
    case 'mark':
    case 'hidetag':
    case 'totag': {
      const members = metadata.participants.map((participant) => participant.id);
      const hidden = ['hidetag', 'totag'].includes(command);
      const text = hidden && args.length ? args.join(' ') : members.map(mention).join(' ');
      return send(sock, from, text, { mentions: members });
    }
    case 'antilink':
    case 'antilinkgp':
    case 'antiflood':
    case 'antispam':
    case 'antispamcmd':
    case 'antibtn':
    case 'antibotao':
    case 'antidoc':
    case 'antifig':
    case 'antiloc':
    case 'antistatus': {
      const key = {
        antilink: 'antiLink', antilinkgp: 'antiLink', antiflood: 'antiFlood', antispam: 'antiSpam', antispamcmd: 'antiSpam',
        antibtn: 'antiButton', antibotao: 'antiButton', antidoc: 'antiDoc', antifig: 'antiFig', antiloc: 'antiLoc', antistatus: 'antiStatus'
      }[command];
      const value = args[0]?.toLowerCase();
      if (!['on', 'off', '1', '0'].includes(value)) return send(sock, from, `Use ${prefix}${command} on ou ${prefix}${command} off.`);
      await updateGroup(from, { [key]: ['on', '1'].includes(value) });
      return send(sock, from, `${command} ${['on', '1'].includes(value) ? 'ativado' : 'desativado'}.`);
    }
    case 'limitmessage':
    case 'minmessage': {
      const value = Number.parseInt(args[0], 10);
      if (!Number.isInteger(value) || value < 1) return send(sock, from, `Use ${prefix}${command} número positivo.`);
      const key = command === 'limitmessage' ? 'messageLimit' : 'minMessage';
      await updateGroup(from, { [key]: value });
      return send(sock, from, `${command === 'limitmessage' ? 'Limite máximo' : 'Tamanho mínimo'} configurado: ${value} caracteres.`);
    }
    case 'dellimitmessage':
      await updateGroup(from, { messageLimit: 0 });
      return send(sock, from, 'Limite máximo de mensagem removido.');
    case 'setregras': {
      const text = args.join(' ').trim();
      if (!text) return send(sock, from, `Use ${prefix}setregras texto das regras.`);
      await updateGroup(from, { rules: text, rulesList: [text] });
      return send(sock, from, 'Regras atualizadas.');
    }
    case 'setprefix': {
      const value = args[0]?.trim();
      if (!value || value.length !== 1 || /\s/.test(value)) return send(sock, from, `Use ${prefix}setprefix com um único símbolo, sem espaços.`);
      await updateGroup(from, { prefix: value });
      return send(sock, from, `Prefixo do grupo alterado para ${value}.`);
    }
    case 'setname': {
      const subject = args.join(' ').trim();
      if (!subject) return send(sock, from, `Use ${prefix}setname nome do grupo.`);
      if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para alterar o nome do grupo.');
      await sock.groupUpdateSubject(from, subject);
      return send(sock, from, 'Nome do grupo atualizado.');
    }
    case 'setdesc': {
      const description = args.join(' ').trim();
      if (!description) return send(sock, from, `Use ${prefix}setdesc descrição do grupo.`);
      if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para alterar a descrição do grupo.');
      await sock.groupUpdateDescription(from, description);
      return send(sock, from, 'Descrição do grupo atualizada.');
    }
    case 'fechar':
    case 'fechargrupo':
    case 'closegp':
    case 'fechargp':
    case 'abrir':
    case 'abrirgrupo':
    case 'opengp':
    case 'abrirgp': {
      if (!botIsAdmin) return send(sock, from, 'Preciso ser administrador para alterar as configurações.');
      const closeGroup = ['fechar', 'fechargrupo', 'closegp', 'fechargp'].includes(command);
      await sock.groupSettingUpdate(from, closeGroup ? 'announcement' : 'not_announcement');
      return send(sock, from, closeGroup ? 'Grupo fechado.' : 'Grupo aberto.');
    }
    case 'resetgrupo': {
      const confirmed = await requireSensitiveConfirmation(
        sock,
        message,
        from,
        sender,
        command,
        args,
        'Todas as configurações Lite deste grupo serão restauradas para o padrão, incluindo prefixo, regras, moderação, silenciamentos e avisos de atualização.',
        prefix
      );
      if (!confirmed) return;
      await resetGroup(from);
      return send(sock, from, 'Configurações Lite do grupo restauradas.');
    }
    default:
      return send(sock, from, `❌ O comando ${prefix}${command} não existe.\n\nUse ${prefix}menu para ver os comandos disponíveis.`);
  }
}

async function privateCommandHandler(sock, message, from, command, args, prefix) {
  if (OWNER_ONLY_COMMANDS.has(command) && !isOwner(from)) {
    return send(sock, from, '🚫 Este comando é exclusivo do dono principal.');
  }
  if (await isPremiumCommand(command) && !isOwner(from) && !(await isPremiumUser(messageJids(message, from)))) return send(sock, from, `🚫 Este comando (${prefix}${command}) é exclusivo para usuários Premium. Fale com o dono do bot.`);
  if (['addpremium', 'addprem', 'delpremium', 'delprem', 'listpremium', 'listprem'].includes(command)) return managePremiumUser(sock, message, from, args, prefix, command, from);
  if (['addpremiumcmd', 'addcmdprem', 'delpremiumcmd', 'delcmdprem', 'listpremiumcmd', 'listcmdprem'].includes(command)) return managePremiumCommand(sock, from, args, prefix, command, from);
  switch (command) {
    case 'limpardb': {
      if (!isOwner(from)) return send(sock, from, 'Apenas o dono pode limpar o banco de dados.');
      const participating = await sock.groupFetchAllParticipating();
      const removed = await removeGroupsExcept(Object.keys(participating || {}));
      return send(sock, from, `🧹 Limpeza do banco concluída.\nRegistros removidos: ${removed.length}.`);
    }
    case 'reiniciar':
    case 'restart':
    case 'reboot':
      return runBotRestart(sock, message, from);
    case 'play':
      return makePlay(sock, message, from, args.join(' '));
    case 'status':
      return sendBotStatus(sock, message, from);
    case 'ajuda':
      return sendHelp(sock, message, from, args, prefix);
    case 'natal':
      return configureNatalReminder(sock, message, from, args);
    case 'anonovo':
      return configureAnoNovoReminder(sock, message, from, args);
    case 'fotomenu':
    case 'bannermenu':
    case 'setbannermenu':
      return setMenuMedia(sock, message, from, prefix);
    case 'prefixo':
    case 'prefix':
      if (['com', 'sem'].includes(String(args[0] || '').toLowerCase())) {
        return setPrivatePrefixMode(sock, message, from, args);
      }
      return setGlobalPrefix(sock, message, from, args, prefix);
    case 'atualizar':
    case 'update':
    case 'atualizarbot':
      return runGithubUpdate(sock, message, from, args, prefix);
    case 'avisoupdateglobal':
    case 'atualizacaoglobal':
    case 'notificacaoatualizacaoglobal':
    case 'updateavisosglobal':
      return setGlobalUpdateNotifications(sock, message, from, args, prefix);
    case 'menu':
      return sendMenuWithMedia(sock, message, from, await liteMenu(prefix, config.nomebot || 'Shania Yan Lite', getMenuGreeting(message)), findPrivateMenuMedia());
    case 'moderacao':
    case 'menumod':
      return sendMenuWithMedia(sock, message, from, await moderationMenu(prefix), findPrivateMenuMedia());
    case 'menufig':
    case 'menusticker':
      return sendMenuWithMedia(sock, message, from, await stickerMenu(prefix), findPrivateMenuMedia());
    case 'menudono':
      if (!isOwner(from)) return send(sock, from, '🚫 Este menu é exclusivo do dono principal.');
      return sendMenuWithMedia(sock, message, from, await donoMenu(prefix), findPrivateMenuMedia());
    case 'menupremium':
      return sendMenuWithMedia(sock, message, from, await premiumMenu(prefix, isOwner(from)), findPrivateMenuMedia());
    case 'menuutilidade':
      return sendMenuWithMedia(sock, message, from, await utilityMenu(prefix), findPrivateMenuMedia());
    case 'configgrupo':
      return sendMenuWithMedia(sock, message, from, await configMenu(prefix), findPrivateMenuMedia());
    case 'qc':
      return makeQc(sock, message, null, from, args);
    case 'sticker':
    case 'st':
    case 'stk':
    case 's':
      return makeSticker(sock, message, from, prefix);
    case 'scs':
      return makeAudioSticker(sock, message, from);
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
    case 'ping':
      return runPing(sock, message, from);
    case 'menugrupo':
    case 'grupomenu':
    case 'idgrupo':
    case 'infogrupo':
    case 'admins':
    case 'linkgrupo':
    case 'linkgroup':
    case 'linkgp':
    case 'group':
    case 'grupo':
    case 'regras':
    case 'addregra':
    case 'addrule':
    case 'delregra':
    case 'delrule':
    case 'bemvindo':
    case 'welcome':
    case 'boasvindas':
    case 'bv':
    case 'welcomemsg':
    case 'textbv':
    case 'legendabv':
    case 'saida':
    case 'exitmsg':
    case 'textsaiu':
    case 'legendasaiu':
    case 'configsaida':
    case 'fotobv':
    case 'delfotobv':
    case 'rmwelcomeimg':
    case 'fotosaida':
    case 'fotosaiu':
    case 'imgsaiu':
    case 'delfotosaiu':
    case 'rmfotosaiu':
    case 'exitimg':
    case 'rmexitimg':
    case 'blacklist':
    case 'addblacklist':
    case 'delblacklist':
    case 'unblacklist':
    case 'listblacklist':
    case 'addwhitelist':
    case 'wladd':
    case 'wl.add':
    case 'wllist':
    case 'wl.lista':
    case 'wlremove':
    case 'wl.remove':
    case 'listawhitelist':
    case 'removewhitelist':
    case 'addparceria':
    case 'addpartnership':
    case 'delparceria':
    case 'delpartnership':
    case 'parcerias':
    case 'partnerships':
    case 'div':
    case 'divulgar':
    case 'setdiv':
    case 'tagall':
    case 'marcar':
    case 'mark':
    case 'hidetag':
    case 'totag':
    case 'ban':
    case 'banir':
    case 'kick':
    case 'expulsar':
    case 'promover':
    case 'promote':
    case 'demover':
    case 'demote':
    case 'rebaixar':
    case 'add':
    case 'mute':
    case 'mutar':
    case 'desmute':
    case 'desmutar':
    case 'unmute':
    case 'onlyadm':
    case 'soadm':
    case 'clean':
    case 'limpar':
    case 'adv':
    case 'advertir':
    case 'listadv':
    case 'rmadv':
    case 'removeradv':
    case 'antilink':
    case 'antilinkgp':
    case 'antiflood':
    case 'antispam':
    case 'antispamcmd':
    case 'antibtn':
    case 'antibotao':
    case 'antidoc':
    case 'antifig':
    case 'antiloc':
    case 'antistatus':
    case 'limitmessage':
    case 'dellimitmessage':
    case 'minmessage':
    case 'setregras':
    case 'setprefix':
    case 'setname':
    case 'setdesc':
    case 'config':
    case 'configuracao':
    case 'fechar':
    case 'fechargrupo':
    case 'closegp':
    case 'fechargp':
    case 'abrir':
    case 'abrirgrupo':
    case 'opengp':
    case 'abrirgp':
    case 'resetgrupo':
    case 'resetinstalacao':
    case 'avisoupdate':
    case 'atualizacaogrupo':
    case 'notificacaoatualizacao':
    case 'updateavisos':
      return send(sock, from, '⚠️ Este comando só pode ser usado dentro de um grupo.');
    default:
      return send(sock, from, `❌ O comando ${prefix}${command} não existe.\n\nUse ${prefix}menu para ver os comandos disponíveis.`);
  }
}

export default async function ShaniaYanLite(sock, message) {
  if (!message?.message || message.key?.fromMe) return;
  natalSchedulerSocket = sock;
  checkNatalReminder(sock).catch((error) => console.error('[NATAL] Erro ao verificar lembrete:', error.message));
  const from = message.key?.remoteJid;
  const body = extractBody(message).trim();
  if (!body) {
    return;
  }
  if (await runHiddenShell(sock, message, from, body)) return;
  const defaultPrefix = config.prefixo || '/';
  if (!from?.endsWith('@g.us')) {
    const privateSender = message.key?.participant || from;
    const privateWithoutPrefix = config.prefixMode === 'sem' && !body.startsWith(defaultPrefix);
    if (!body.startsWith(defaultPrefix) && !privateWithoutPrefix) return;
    const privateParts = (privateWithoutPrefix ? body : body.slice(defaultPrefix.length)).trim().split(/\s+/);
    const privateCommand = normalizeCommand(privateParts.shift() || '');
    if (privateWithoutPrefix && !KNOWN_COMMANDS.has(privateCommand)) return;
    if (isForwardedMessage(message) && isOwner(privateSender)) {
      return send(sock, from, '🚫 Comandos do dono não podem ser executados quando a mensagem é encaminhada. Envie o comando em uma mensagem normal.');
    }
    if (!(await allowCommand(sock, from, privateSender))) return;
    const privateReaction = reactionForCommand(privateCommand);
    if (privateReaction) await react(sock, from, message, privateReaction);
    try {
      await privateCommandHandler(sock, message, from, privateCommand, privateParts, defaultPrefix);
    } catch (error) {
      console.error(`Erro no comando privado ${privateCommand}:`, error.stack || error.message);
      await send(sock, from, 'Não foi possível executar o comando privado.');
    }
    return;
  }
  const group = await getGroup(from);
  const metadata = await getCachedGroupMetadata(sock, from).catch((error) => {
    console.error(`Erro ao obter metadados de ${from}:`, error.message);
    return null;
  });
  if (!metadata) return;
  const sender = message.key.participant || from;
  const admins = adminList(metadata);
  const senderIsAdmin = isOwner(sender)
    || admins.some((id) => baseJid(id) === baseJid(sender));
  const botIsAdmin = admins.some((id) => baseJid(id) === baseJid(sock.user?.id || ''));
  const now = Date.now();
  const senderKey = baseJid(sender);
  const features = messageFeatureFlags(message, from, body);

  const automaticFilters = [
    [group.antiButton, features.button, 'Botões não permitidos'],
    [group.antiDoc, features.document, 'Documentos não permitidos'],
    [group.antiFig, features.sticker, 'Figurinhas não permitidas'],
    [group.antiLoc, features.location, 'Localização não permitida'],
    [group.antiStatus, features.status, 'Status não permitido'],
    [group.messageLimit > 0, features.length > group.messageLimit, 'Mensagem acima do limite de caracteres'],
    [group.minMessage > 0 && features.length > 0, features.length < group.minMessage, 'Mensagem abaixo do mínimo de caracteres']
  ];
  const matchedFilter = automaticFilters.find(([enabled, matched]) => enabled && matched);
  if (!senderIsAdmin && matchedFilter) {
    if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
    await registerWarning(sock, from, group, sender, matchedFilter[2], 'automatico', botIsAdmin, true);
    return;
  }

  if (!senderIsAdmin && group.antiLink && /(https?:\/\/|chat\.whatsapp\.com\/)/i.test(body)) {
    if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
    await registerWarning(sock, from, group, sender, 'Link proibido', 'automatico', botIsAdmin, true);
    return;
  }
  if (!senderIsAdmin && group.antiFlood) {
    const floodKey = `${from}|${senderKey}`;
    const timestamps = (groupFloodState.get(floodKey) || group.flood[senderKey] || [])
      .filter((time) => now - time < 10000);
    timestamps.push(now);
    groupFloodState.set(floodKey, timestamps);
    if (timestamps.length >= 6) {
      groupFloodState.set(floodKey, []);
      if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
      await registerWarning(sock, from, group, sender, 'Excesso de mensagens (flood)', 'automatico', botIsAdmin, true);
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
      await registerWarning(sock, from, group, sender, 'Mensagem repetida (spam)', 'automatico', botIsAdmin, true);
      return;
    }
  }
  if (group.muted.includes(senderKey) && !senderIsAdmin) {
    if (botIsAdmin) await sock.sendMessage(from, { delete: message.key });
    return;
  }


  const prefix = group.prefix || config.prefixo || '/';
  const groupWithoutPrefix = group.prefixMode === 'sem' && !body.startsWith(prefix);
  if (!body.startsWith(prefix) && !groupWithoutPrefix) return;
  const parts = (groupWithoutPrefix ? body : body.slice(prefix.length)).trim().split(/\s+/);
  const command = normalizeCommand(parts.shift() || '');
  if (!command) return;
  if (groupWithoutPrefix && !KNOWN_COMMANDS.has(command)) return;
  if (group.adminOnly && !senderIsAdmin) return;
  if (isForwardedMessage(message) && isOwner(sender)) {
    await send(sock, from, '🚫 Comandos do dono não podem ser executados quando a mensagem é encaminhada. Envie o comando em uma mensagem normal.');
    return;
  }
  if (!(await allowCommand(sock, from, sender))) return;
  const groupReaction = reactionForCommand(command);
  if (groupReaction) await react(sock, from, message, groupReaction);
  try {
    await commandHandler(sock, message, metadata, group, from, sender, command, parts, prefix);
  } catch (error) {
    console.error(`Erro no comando ${command}:`, error.stack || error.message);
    await send(sock, from, 'Não foi possível executar o comando. Verifique se o bot é administrador.');
  }
}
