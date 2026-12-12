import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { downloadContentFromMessage, generateWAMessage, generateWAMessageFromContent } from '@whiskeysockets/baileys';
import axios from 'axios';
import { getGroup, updateGroup, resetGroup, removeGroupsExcept, replaceMention } from './utils/groupStore.js';
import { createStickerMetadata, sendSticker } from './utils/sticker.js';
import { youtubeV2Module } from './utils/youtube_v2.js';
import liteMenu, { groupMenu, moderationMenu, stickerMenu, donoMenu, subownerMenu, configMenu, utilityMenu } from './menus/lite.js';
import { getVersionStatus, readUpdateState, writeUpdateState } from './utils/version.js';
import {
  addSubowner,
  consumeOneTimeSubownerKey,
  getSubownerConfig,
  getSubowners,
  generateOneTimeSubownerKey,
  isSubowner,
  isValidMasterCode,
  markOwnerNoticeSent,
  matchesMasterCode,
  removeSubowner,
  setMasterCode
} from './utils/subownerStore.js';
import { getCommandPermission, setCommandPermission } from './utils/commandPermissionStore.js';

const configPath = path.join(process.cwd(), 'dados', 'src', 'config.json');
const scsPatchPath = path.join(process.cwd(), 'scs-wa-proto-patch.mjs');
let config = { nomedono: '', numerodono: '', nomebot: 'Shania Yan Lite', prefixo: '/' };
try {
  config = { ...config, ...JSON.parse(await fs.readFile(configPath, 'utf8')) };
} catch {}

const recentMessages = new Map();
const pendingConfirmations = new Map();
const commandActivity = new Map();
const pendingSubownerRequests = new Map();
const SUBOWNER_REQUEST_TTL = 2 * 60 * 1000;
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
  'autorizarsub', 'autorizar-sub', 'removersub', 'remover-sub', 'addsubdono', 'remsubdono', 'listsubdonos', 'listarsubdonos',
  'alterarsenha', 'alterarcodigosub', 'gerarchavesub', 'ajudachavesub', 'tutorialsub',
  'menudono', 'menusubdono', 'menusub',
  'prefixo', 'prefix', 'avisoupdate', 'atualizacaogrupo', 'notificacaoatualizacao',
  'updateavisos', 'avisoupdateglobal', 'atualizacaoglobal', 'notificacaoatualizacaoglobal',
  'updateavisosglobal', 'atualizar', 'update', 'atualizarbot', 'menu', 'menugrupo',
  'grupomenu', 'moderacao', 'menumod', 'menufig', 'menusticker', 'menuutilidade', 'configgrupo', 'config',
  'configuracao', 'sticker', 'st', 'stk', 's', 'scs', 'toimg', 'rename', 'ping', 'idgrupo',
  'infogrupo', 'admins', 'linkgrupo', 'linkgroup', 'linkgp', 'group', 'grupo', 'regras', 'addregra', 'addrule', 'delregra', 'delrule',
  'tagall', 'marcar', 'mark', 'hidetag', 'totag',
  'ban', 'banir', 'kick', 'expulsar', 'promover', 'promote', 'demover', 'demote', 'rebaixar', 'add',
  'mute', 'mutar', 'desmute', 'desmutar', 'unmute', 'onlyadm', 'soadm', 'clean', 'limpar', 'limpardb',
  'adv', 'advertir', 'listadv', 'rmadv', 'removeradv', 'blacklist', 'addblacklist', 'delblacklist', 'unblacklist', 'listblacklist',
  'addwhitelist', 'wladd', 'wl.add', 'wllist', 'wl.lista', 'wlremove', 'wl.remove', 'listawhitelist', 'removewhitelist',
  'addmod', 'delmod', 'listmods', 'modlist', 'antilink', 'antilinkgp', 'antiflood', 'antispam', 'antispamcmd',
  'antibtn', 'antibotao', 'antidoc', 'antifig', 'antiloc', 'antistatus', 'limitmessage', 'dellimitmessage', 'minmessage',
  'bemvindo', 'welcome', 'boasvindas', 'bv', 'welcomemsg', 'textbv', 'legendabv', 'fotobv', 'delfotobv', 'rmwelcomeimg',
  'saida', 'exitmsg', 'textsaiu', 'legendasaiu', 'fotosaida', 'fotosaiu', 'imgsaiu', 'delfotosaiu', 'rmfotosaiu', 'exitimg', 'rmexitimg', 'configsaida',
  'setregras', 'setprefix', 'setname', 'setdesc', 'addparceria', 'addpartnership', 'delparceria', 'delpartnership', 'parcerias', 'partnerships', 'div', 'divulgar', 'setdiv',
  'fechar', 'fechargrupo', 'closegp', 'fechargp',
  'abrir', 'abrirgrupo', 'opengp', 'abrirgp', 'resetgrupo',
  'resetinstalacao', 'permissao', 'permissoes'
]);

const OWNER_ONLY_COMMANDS = new Set([
  'reiniciar', 'restart', 'reboot', 'fotomenu', 'bannermenu', 'setbannermenu',
  'addsubdono', 'remsubdono', 'listsubdonos', 'listarsubdonos', 'gerarchavesub',
  'alterarsenha', 'alterarcodigosub', 'resetinstalacao', 'permissao', 'permissoes',
  'limpardb', 'avisoupdateglobal', 'atualizacaoglobal', 'notificacaoatualizacaoglobal',
  'updateavisosglobal', 'atualizar', 'update', 'atualizarbot'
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

function pendingRequestFor(jids, action) {
  const candidates = new Set(jids.map(canonicalJid));
  for (const [key, request] of pendingSubownerRequests) {
    if (request.expiresAt <= Date.now()) {
      clearTimeout(request.timer);
      pendingSubownerRequests.delete(key);
      continue;
    }
    if (request.action === action
      && (request.jids.some((jid) => candidates.has(jid))
        || (['setup', 'change-current', 'change-new'].includes(action) && jids.some((jid) => isOwner(jid))))) {
      return { key, request };
    }
  }
  return null;
}

function createPendingSubownerRequest(jids, action, extra = {}) {
  const normalized = [...new Set(jids.map(canonicalJid).filter(Boolean))];
  const key = `${action}:${normalized.sort().join('|')}`;
  const previous = pendingSubownerRequests.get(key);
  if (previous?.timer) clearTimeout(previous.timer);
  const request = {
    ...extra,
    action,
    jids: normalized,
    expiresAt: Date.now() + SUBOWNER_REQUEST_TTL,
    attempts: 0
  };
  request.timer = setTimeout(() => pendingSubownerRequests.delete(key), SUBOWNER_REQUEST_TTL);
  request.timer.unref?.();
  pendingSubownerRequests.set(key, request);
  return request;
}

function clearPendingSubownerRequest(key) {
  const request = pendingSubownerRequests.get(key);
  if (request?.timer) clearTimeout(request.timer);
  pendingSubownerRequests.delete(key);
}

async function notifyOwnerCodeSetupNeeded(sock) {
  const ownerJid = ownerPrivateJid();
  if (!ownerJid) return false;
  const subownerConfig = await getSubownerConfig();
  if (Number(subownerConfig.ownerNoticeAt || 0) + OWNER_NOTICE_COOLDOWN > Date.now()) return true;
  await send(sock, ownerJid, [
    '🔐 *CÓDIGO DE AUTORIZAÇÃO NÃO CONFIGURADO*',
    '',
    'Alguém solicitou autorização de subdono, mas ainda não existe um código mestre.',
    '',
    'Configure-o enviando */autorizarsub* no seu privado.',
    '',
    'O código deve conter exatamente quatro palavras, como:',
    '*PALAVRA AZUL JANELA COBRE*',
    '',
    'A configuração expira em 2 minutos e o código não deve ser compartilhado.'
  ].join('\n'));
  await markOwnerNoticeSent();
  return true;
}

async function startSubownerRequest(sock, message, from, sender, action) {
  const senderJids = messageJids(message, sender || from);
  const subownerConfig = await getSubownerConfig();
  const isGroup = from.endsWith('@g.us');
  const owner = isOwner(sender || from);

  if (!subownerConfig.masterCodeHash) {
    if (owner) {
      const ownerJids = [...new Set([...senderJids, ownerPrivateJid()].filter(Boolean))];
      createPendingSubownerRequest(ownerJids, 'setup');
      const text = [
        '🔐 *CONFIGURAÇÃO DO CÓDIGO MESTRE*',
        '',
        'Ainda não existe um código de autorização.',
        'Envie agora, no privado deste bot, uma frase com quatro palavras.',
        '',
        'Exemplo: *PALAVRA AZUL JANELA COBRE*',
        '',
        '⏳ Você tem 2 minutos para concluir.',
        'Esse código será usado para autorizar e revogar subdonos.'
      ].join('\n');
      return send(sock, isGroup ? ownerPrivateJid() || from : from, text);
    }
    await notifyOwnerCodeSetupNeeded(sock);
    return send(sock, from, isGroup
      ? '🔐 O código mestre ainda não foi configurado. O dono principal foi avisado para concluir a configuração no privado.'
      : '🔐 O código mestre ainda não foi configurado. Somente o dono principal pode criar essa configuração.');
  }

  const pending = createPendingSubownerRequest(senderJids, action);
  const actionLabel = action === 'revoke' ? 'revogar seu próprio acesso de subdono' : 'ativar seu acesso de subdono';
  const groupText = [
    `🔐 *SOLICITAÇÃO DE ${action === 'revoke' ? 'REVOGAÇÃO' : 'AUTORIZAÇÃO'} INICIADA*`,
    '',
    `Para ${actionLabel}, continue no privado deste bot.`,
    `⏳ Você tem ${Math.round((pending.expiresAt - Date.now()) / 60000)} minutos para concluir.`
  ].join('\n');
  if (!isGroup) return send(sock, from, groupText);

  const privateJid = canonicalJid(sender || message?.key?.participantAlt || message?.key?.participant || '');
  const privateText = [
    `🔐 *SOLICITAÇÃO DE ${action === 'revoke' ? 'REVOGAÇÃO' : 'AUTORIZAÇÃO'}*`,
    '',
    'Envie agora o código mestre nesta conversa.',
    `⏳ Prazo: ${Math.round((pending.expiresAt - Date.now()) / 60000)} minutos.`
  ].join('\n');

  const results = await Promise.allSettled([
    send(sock, from, groupText),
    privateJid && !privateJid.endsWith('@g.us')
      ? send(sock, privateJid, privateText)
      : Promise.resolve()
  ]);
  const groupResult = results[0];
  if (groupResult.status === 'rejected') throw groupResult.reason;
  return groupResult.value;
}

async function startMasterCodeChange(sock, message, from) {
  if (!isOwner(from)) return send(sock, from, '🚫 Apenas o dono principal pode alterar o código mestre.');
  const subownerConfig = await getSubownerConfig();
  if (!subownerConfig.masterCodeHash) return startSubownerRequest(sock, message, from, from, 'setup');
  createPendingSubownerRequest(messageJids(message, from), 'change-current');
  return send(sock, from, [
    '🔐 *ALTERAÇÃO DO CÓDIGO MESTRE*',
    '',
    'Envie o código mestre atual nesta conversa privada.',
    'Depois da validação, será solicitado o novo código.',
    '',
    '⏳ A solicitação expira em 2 minutos.'
  ].join('\n'));
}

function formatSubownerJid(jid = '') {
  const normalized = canonicalJid(jid);
  return normalized.endsWith('@s.whatsapp.net')
    ? normalized.replace('@s.whatsapp.net', '')
    : normalized;
}

async function listSubowners(sock, from, requester = from) {
  if (!isOwner(requester)) return send(sock, from, '🚫 Apenas o dono principal pode listar os subdonos.');
  const { subowners } = await getSubowners();
  if (!subowners.length) return send(sock, from, 'ℹ️ Não há subdonos autorizados.');
  const lines = subowners.map((entry, index) => `${index + 1}. ${formatSubownerJid(entry.jid)}`);
  return send(sock, from, [
    '👥 *SUBDONOS AUTORIZADOS*',
    '',
    ...lines,
    '',
    'Para remover: /remsubdono número'
  ].join('\n'));
}

async function addSubownerDirectly(sock, message, from, args, prefix, requester = from) {
  if (!isOwner(requester)) return send(sock, from, '🚫 Apenas o dono principal pode adicionar subdonos.');
  const target = targetFromMessage(message, args);
  if (!target) return send(sock, from, `Use ${prefix}addsubdono @pessoa, respondendo à mensagem dela ou informando o número.`);
  if (isOwner(target)) return send(sock, from, 'ℹ️ O dono principal já possui acesso total.');
  if (await isSubowner(target)) return send(sock, from, 'ℹ️ Este usuário já é subdono.');
  const added = await addSubowner(target);
  return send(sock, from, added
    ? `✅ ${mention(target)} foi adicionado como subdono.`
    : '⚠️ Não foi possível adicionar este usuário como subdono.', { mentions: [target] });
}

async function removeSubownerByIndex(sock, from, args, prefix, requester = from) {
  if (!isOwner(requester)) return send(sock, from, '🚫 Apenas o dono principal pode remover subdonos.');
  const index = Number(args[0]);
  if (!Number.isInteger(index) || index < 1) return send(sock, from, `Use ${prefix}remsubdono número. Exemplo: ${prefix}remsubdono 1`);
  const { subowners } = await getSubowners();
  const selected = subowners[index - 1];
  if (!selected) return send(sock, from, '⚠️ Não existe subdono nessa numeração.');
  const removed = await removeSubowner(selected.jid);
  return send(sock, from, removed
    ? `✅ Subdono número ${index} removido: ${formatSubownerJid(selected.jid)}.`
    : '⚠️ Não foi possível remover o subdono.');
}

async function generateSubownerKey(sock, from) {
  if (!isOwner(from)) return send(sock, from, '🚫 Apenas o dono principal pode gerar chaves de subdono.');
  const renderKeyProgress = (dots) => `🔑 *GERANDO CHAVE DE USO ÚNICO*\n\n⏳ Aguarde${'.'.repeat(dots)}`;
  const progressMessage = await send(sock, from, renderKeyProgress(1));
  let frame = 0;
  let editing = false;
  const progressTimer = setInterval(async () => {
    if (editing || !progressMessage?.key) return;
    editing = true;
    frame = (frame + 1) % 4;
    try {
      await sock.sendMessage(from, {
        text: renderKeyProgress(frame + 1),
        edit: progressMessage.key
      });
    } catch {}
    editing = false;
  }, 350);
  progressTimer.unref?.();
  const { code } = await generateOneTimeSubownerKey();
  await new Promise((resolve) => setTimeout(resolve, 5000));
  clearInterval(progressTimer);
  try {
    return await sock.sendMessage(from, { text: code, edit: progressMessage?.key });
  } catch {
    return send(sock, from, `🔑 Chave de uso único: ${code}`);
  }
}

function subownerKeyHelp(prefix = '/') {
  return [
    '🔐 *TUTORIAL RÁPIDO — CHAVE DE SUBDONO*',
    '',
    `1. A pessoa envia *${prefix}autorizarsub* no grupo ou no privado.`,
    '2. O bot orienta a continuação no privado.',
    `3. O dono usa *${prefix}gerarchavesub* no próprio privado.`,
    '4. A mensagem carrega e depois mostra somente a chave.',
    '5. O dono copia a chave e envia para a pessoa autorizada.',
    '6. A pessoa cola a chave no privado do bot.',
    '',
    '⏳ A chave vale por 10 minutos.',
    '🎟️ Depois do primeiro uso, ela não pode ser reutilizada.',
    '⚠️ Durante alguns minutos, uma nova tentativa informa que a chave já foi utilizada.',
    '🧹 Depois da limpeza automática, a mesma chave retorna apenas como inválida.',
    '',
    'O código mestre de quatro palavras continua disponível como alternativa.',
    '',
    `Use *${prefix}menudono* para ver os comandos relacionados.`
  ].join('\n');
}

async function handleSubownerCodeMessage(sock, message, from, body) {
  if (from.endsWith('@g.us')) return false;
  const jids = messageJids(message, from);
  const actions = ['setup', 'auth', 'revoke', 'change-current', 'change-new'];
  const found = actions.map((action) => pendingRequestFor(jids, action)).find(Boolean);
  if (!found) return false;
  const { key, request } = found;
  if (isForwardedMessage(message)) {
    clearPendingSubownerRequest(key);
    await send(sock, from, '🚫 O código não pode ser enviado em mensagem encaminhada. Inicie uma nova solicitação.');
    return true;
  }
  if (request.expiresAt <= Date.now()) {
    clearPendingSubownerRequest(key);
    await send(sock, from, '⏰ A solicitação expirou. Inicie novamente o processo.');
    return true;
  }

  if (request.action === 'setup') {
    if (!isOwner(from)) {
      clearPendingSubownerRequest(key);
      await send(sock, from, '🚫 Somente o dono principal pode configurar o código mestre.');
      return true;
    }
    if (!isValidMasterCode(body)) {
      await send(sock, from, '⚠️ Código inválido. Envie exatamente quatro palavras usando somente letras.');
      return true;
    }
    await setMasterCode(body);
    clearPendingSubownerRequest(key);
    await send(sock, from, '✅ *CÓDIGO MESTRE CONFIGURADO*\n\nO sistema de autorização e revogação de subdonos está pronto.');
    return true;
  }

  const subownerConfig = await getSubownerConfig();
  if (request.action === 'change-new') {
    if (!isValidMasterCode(body)) {
      await send(sock, from, '⚠️ O novo código deve ter exatamente quatro palavras usando somente letras.');
      return true;
    }
    await setMasterCode(body);
    clearPendingSubownerRequest(key);
    await send(sock, from, '✅ *CÓDIGO MESTRE ALTERADO*\n\nO código anterior deixou de funcionar.');
    return true;
  }

  let oneTimeKeyStatus = 'invalid';
  if (request.action === 'auth') oneTimeKeyStatus = await consumeOneTimeSubownerKey(body);
  if (oneTimeKeyStatus === 'used') {
    await send(sock, from, '⚠️ Esta chave de uso único já foi utilizada.');
    return true;
  }
  const validAuthorization = oneTimeKeyStatus === 'valid'
    || matchesMasterCode(body, subownerConfig.masterCodeHash);
  if (!validAuthorization) {
    request.attempts += 1;
    if (request.attempts >= 3) {
      clearPendingSubownerRequest(key);
      await send(sock, from, '🚫 Código incorreto. A solicitação foi cancelada após três tentativas.');
    } else {
      await send(sock, from, `⚠️ Código incorreto. Tentativas restantes: ${3 - request.attempts}.`);
    }
    return true;
  }

  if (request.action === 'change-current') {
    request.action = 'change-new';
    request.attempts = 0;
    await send(sock, from, '✅ Código atual confirmado.\n\nEnvie agora o novo código com quatro palavras.');
    return true;
  }
  if (request.action === 'auth') {
    if (isOwner(from)) {
      clearPendingSubownerRequest(key);
      await send(sock, from, 'ℹ️ Você é o dono principal e já possui acesso total. Não é necessário ser cadastrado como subdono.');
      return true;
    }
    const added = await addSubowner(canonicalJid(from));
    clearPendingSubownerRequest(key);
    await send(sock, from, added
      ? '✅ *ACESSO DE SUBDONO ATIVADO*\n\nEste número foi autorizado como subdono.'
      : '✅ Este número já está autorizado como subdono.');
    return true;
  }
  const removed = await removeSubowner(canonicalJid(from));
  clearPendingSubownerRequest(key);
  await send(sock, from, removed
    ? '✅ O acesso de subdono deste número foi removido.'
    : 'ℹ️ Este número não possui acesso de subdono.');
  return true;
}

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
  const number = args.find((arg) => /^\d{10,15}$/.test(arg.replace(/\D/g, '')));
  return mentioned || replied || (number ? `${number.replace(/\D/g, '')}@s.whatsapp.net` : null);
}

async function send(sock, jid, text, options = {}) {
  return sock.sendMessage(jid, { text, ...options });
}

async function registerWarning(sock, from, group, target, reason, issuer, botIsAdmin, automatic = false) {
  const targetKey = baseJid(target);
  const botJids = [sock.user?.id, sock.user?.lid, sock.user?.jid]
    .filter(Boolean)
    .map(baseJid);
  if (!targetKey || botJids.includes(targetKey) || isOwner(target) || await isSubowner(target)) {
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
    '│ 🤖 *Shania Yan Lite*',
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

async function setCommandPermissionMode(sock, message, from, args, prefix) {
  if (from.endsWith('@g.us')) {
    return send(sock, from, `🔐 Por segurança, use ${prefix}permissao no privado do dono principal.`);
  }
  if (!isOwner(message.key?.participant || from)) {
    return send(sock, from, '🚫 Apenas o dono principal pode alterar a permissão dos comandos.');
  }

  const command = normalizeCommand(args[0] || '');
  const requestedMode = normalizeCommand(args[1] || '');
  const supported = [...KNOWN_COMMANDS].filter(item => !['permissao', 'permissoes'].includes(item));
  if (OWNER_ONLY_COMMANDS.has(command)) {
    return send(sock, from, `🚫 O comando ${prefix}${command} é exclusivo do dono principal e não pode ser delegado a subdonos.`);
  }
  if (!KNOWN_COMMANDS.has(command) || ['permissao', 'permissoes'].includes(command)
    || !['on', 'off', 'todos', 'publico', 'restrito', 'dono'].includes(requestedMode)) {
    return send(sock, from, [
      '⚙️ *PERMISSÃO DE COMANDO*',
      '',
      `Comandos configuráveis: ${supported.map(item => `*${item}*`).join(', ')}.`,
      '',
      `Liberar para todos: *${prefix}permissao comando on*`,
      `Restringir ao dono/subdonos: *${prefix}permissao comando off*`
    ].join('\n'));
  }

  const mode = ['on', 'todos', 'publico'].includes(requestedMode) ? 'public' : 'restricted';
  await setCommandPermission(command, mode);
  return send(sock, from, mode === 'public'
    ? `✅ O comando *${prefix}${command}* agora pode ser usado por todos.`
    : `🔒 O comando *${prefix}${command}* voltou a ser exclusivo do dono e dos subdonos.`);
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
      await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-t', String(profile.duration), '-vf', `fps=${profile.fps},scale=512:512:force_original_aspect_ratio=increase,crop=512:512`, '-an', '-c:v', webpEncoder, '-loop', '0', '-q:v', String(profile.quality), '-compression_level', '4', '-threads', '1', sticker]);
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

    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-t', String(selected.duration), '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-application', 'audio', '-threads', '1', '-f', 'ogg', audio]);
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
  const changelogText = versionStatus.changelog.length
    ? `\n\n📝 *Alterações:*\n${versionStatus.changelog.map((item) => `• ${item}`).join('\n')}`
    : '';
  let progressMessage;
  let progressTimer;
  let progressFrame = 0;
  let progressEditing = false;
  const renderUpdateProgress = (dots) => [
    '╭━━━⊱ 🚀 *ATUALIZAÇÃO DO BOT* ⊰━━━╮',
    '│',
    '│ 🤖 *Shania Yan Lite*',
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
      await editProgress(`✅ *ATUALIZAÇÃO CONCLUÍDA COM SUCESSO!*\n\n🎉 Versão instalada: *${targetVersion}*${changelogText}\n\n🔊 Patch SCS preparado.\n\n🔄 Reiniciando automaticamente em 3 segundos...`);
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
    'As configurações privadas, configurações dos grupos, subdonos, código mestre e avisos serão restaurados. O QR Code, a autenticação, a identidade do dono, as mídias e o histórico de versão serão preservados.',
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
    for (const file of ['subowner-config.json', 'subowners.json', 'command-permissions.json', 'relatorio.txt', 'relatorio.md']) {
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

async function commandHandler(sock, message, metadata, group, from, sender, command, args, prefix) {
  const admins = adminList(metadata);
  const senderIsSubowner = await isSubowner(messageJids(message, sender));
  const senderIsModerator = group.moderators.includes(baseJid(sender));
  const senderIsAdmin = isOwner(sender) || senderIsSubowner || senderIsModerator
    || admins.some((id) => baseJid(id) === baseJid(sender));
  const botId = sock.user?.id || '';
  const botIsAdmin = isBotAdmin(sock, metadata);
  if (OWNER_ONLY_COMMANDS.has(command) && !isOwner(sender)) {
    return send(sock, from, '🚫 Este comando é exclusivo do dono principal.');
  }
  if (await getCommandPermission(command) === 'restricted'
    && !isOwner(sender) && !senderIsSubowner) {
    return send(sock, from, '🔒 Este comando é exclusivo do dono e dos subdonos autorizados.');
  }
  if (['permissao', 'permissoes'].includes(command)) {
    return setCommandPermissionMode(sock, message, from, args, prefix);
  }
  if (command === 'addsubdono') {
    return addSubownerDirectly(sock, message, from, args, prefix, sender);
  }
  if (command === 'remsubdono') {
    return removeSubownerByIndex(sock, from, args, prefix, sender);
  }
  if (['listsubdonos', 'listarsubdonos'].includes(command)) {
    return listSubowners(sock, from, sender);
  }
  if (command === 'gerarchavesub') {
    return send(sock, from, '🔐 Por segurança, gere a chave no privado do dono principal.');
  }
  if (['ajudachavesub', 'tutorialsub'].includes(command)) {
    return send(sock, from, subownerKeyHelp(prefix));
  }
  if (['autorizarsub', 'autorizar-sub'].includes(command)) {
    return startSubownerRequest(sock, message, from, sender, 'auth');
  }
  if (['removersub', 'remover-sub'].includes(command)) {
    return startSubownerRequest(sock, message, from, sender, 'revoke');
  }
  if (['alterarsenha', 'alterarcodigosub'].includes(command)) {
    return send(sock, from, '🔐 A alteração do código mestre deve ser concluída no privado do dono principal.');
  }
  if (command === 'resetinstalacao') {
    return send(sock, from, '⚠️ O reset da instalação só pode ser iniciado no privado do dono principal.');
  }
  if (command === 'menudono' && !isOwner(sender)) {
    return send(sock, from, '🚫 Este menu é exclusivo do dono principal.');
  }
  const adminOnly = new Set([
    'ban', 'banir', 'kick', 'expulsar', 'promover', 'promote', 'demover', 'demote', 'rebaixar', 'add',
    'mute', 'mutar', 'desmute', 'desmutar', 'unmute', 'tagall', 'marcar', 'mark', 'hidetag', 'totag',
    'adv', 'advertir', 'listadv', 'rmadv', 'removeradv', 'blacklist', 'addblacklist', 'delblacklist', 'unblacklist', 'listblacklist',
    'addwhitelist', 'wladd', 'wl.add', 'wllist', 'wl.lista', 'wlremove', 'wl.remove', 'listawhitelist', 'removewhitelist',
    'addmod', 'delmod', 'listmods', 'modlist', 'addparceria', 'addpartnership', 'delparceria', 'delpartnership', 'setdiv',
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
    if (baseJid(target) === baseJid(botId) || isOwner(target) || await isSubowner(target)) return send(sock, from, 'Não posso executar essa ação contra esse usuário.');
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
    case 'menu': return sendMenuWithMedia(sock, message, from, await liteMenu(prefix, config.nomebot || 'Shania Yan Lite'));
    case 'menugrupo':
    case 'grupomenu': return sendMenuWithMedia(sock, message, from, await groupMenu(prefix));
    case 'moderacao':
    case 'menumod': return sendMenuWithMedia(sock, message, from, await moderationMenu(prefix));
    case 'menufig':
    case 'menusticker': return sendMenuWithMedia(sock, message, from, await stickerMenu(prefix));
    case 'menudono': return sendMenuWithMedia(sock, message, from, await donoMenu(prefix));
    case 'menusubdono':
    case 'menusub':
      if (!isOwner(sender) && !senderIsSubowner) return send(sock, from, '🚫 Este menu é exclusivo do dono e dos subdonos.');
      return sendMenuWithMedia(sock, message, from, await subownerMenu(prefix));
    case 'menuutilidade': return sendMenuWithMedia(sock, message, from, await utilityMenu(prefix));
    case 'configgrupo': return sendMenuWithMedia(sock, message, from, await configMenu(prefix));
    case 'config':
    case 'configuracao': return sendGroupConfig(sock, from, group, metadata, prefix, botIsAdmin);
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
      if (baseJid(target) === baseJid(botId) || isOwner(target) || await isSubowner(target)) {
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
    case 'addmod':
    case 'delmod':
    case 'listmods':
    case 'modlist': {
      if (['listmods', 'modlist'].includes(command)) {
        if (!group.moderators.length) return send(sock, from, 'Não há moderadores Lite cadastrados neste grupo.');
        return send(sock, from, `*Moderadores Lite*\n\n${group.moderators.map((jid, index) => `${index + 1}. ${mention(jid)}`).join('\n')}`, { mentions: group.moderators });
      }
      if (!senderIsAdmin) {
        return send(sock, from, 'Apenas o dono ou um administrador do grupo pode gerenciar moderadores Lite.');
      }
      const target = targetFromMessage(message, args);
      if (!target) return send(sock, from, `Responda ou mencione alguém. Exemplo: ${prefix}${command} @pessoa`);
      const moderators = new Set(group.moderators);
      if (command === 'delmod') moderators.delete(baseJid(target)); else moderators.add(baseJid(target));
      await updateGroup(from, { moderators: [...moderators] });
      return send(sock, from, command === 'delmod'
        ? `Moderador Lite removido: ${mention(target)}`
        : `Moderador Lite adicionado: ${mention(target)}`, { mentions: [target] });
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
  if (await getCommandPermission(command) === 'restricted'
    && !isOwner(from)
    && !(await isSubowner(messageJids(message, from)))) {
    return send(sock, from, '🔒 Este comando é exclusivo do dono e dos subdonos autorizados.');
  }
  switch (command) {
    case 'permissao':
    case 'permissoes':
      return setCommandPermissionMode(sock, message, from, args, prefix);
    case 'ajudachavesub':
    case 'tutorialsub':
      return send(sock, from, subownerKeyHelp(prefix));
    case 'gerarchavesub':
      return generateSubownerKey(sock, from);
    case 'addsubdono':
      return addSubownerDirectly(sock, message, from, args, prefix);
    case 'remsubdono':
      return removeSubownerByIndex(sock, from, args, prefix);
    case 'listsubdonos':
    case 'listarsubdonos':
      return listSubowners(sock, from);
    case 'autorizarsub':
    case 'autorizar-sub':
      return startSubownerRequest(sock, message, from, from, 'auth');
    case 'removersub':
    case 'remover-sub':
      return startSubownerRequest(sock, message, from, from, 'revoke');
    case 'alterarsenha':
    case 'alterarcodigosub':
      return startMasterCodeChange(sock, message, from);
    case 'resetinstalacao':
      return resetInstallation(sock, message, from, args, prefix);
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
      return sendMenuWithMedia(sock, message, from, await liteMenu(prefix, config.nomebot || 'Shania Yan Lite'), findPrivateMenuMedia());
    case 'moderacao':
    case 'menumod':
      return sendMenuWithMedia(sock, message, from, await moderationMenu(prefix), findPrivateMenuMedia());
    case 'menufig':
    case 'menusticker':
      return sendMenuWithMedia(sock, message, from, await stickerMenu(prefix), findPrivateMenuMedia());
    case 'menudono':
      if (!isOwner(from)) return send(sock, from, '🚫 Este menu é exclusivo do dono principal.');
      return sendMenuWithMedia(sock, message, from, await donoMenu(prefix), findPrivateMenuMedia());
    case 'menusubdono':
    case 'menusub':
      if (!isOwner(from) && !(await isSubowner(messageJids(message, from)))) {
        return send(sock, from, '🚫 Este menu é exclusivo do dono e dos subdonos.');
      }
      return sendMenuWithMedia(sock, message, from, await subownerMenu(prefix), findPrivateMenuMedia());
    case 'menuutilidade':
      return sendMenuWithMedia(sock, message, from, await utilityMenu(prefix), findPrivateMenuMedia());
    case 'configgrupo':
      return sendMenuWithMedia(sock, message, from, await configMenu(prefix), findPrivateMenuMedia());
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
    case 'addmod':
    case 'delmod':
    case 'listmods':
    case 'modlist':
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
  const from = message.key?.remoteJid;
  const body = extractBody(message).trim();
  if (!body) {
    return;
  }
  if (await handleSubownerCodeMessage(sock, message, from, body)) return;
  const defaultPrefix = config.prefixo || '/';
  if (!from?.endsWith('@g.us')) {
    const privateWithoutPrefix = config.prefixMode === 'sem' && !body.startsWith(defaultPrefix);
    if (!body.startsWith(defaultPrefix) && !privateWithoutPrefix) return;
    const privateParts = (privateWithoutPrefix ? body : body.slice(defaultPrefix.length)).trim().split(/\s+/);
    const privateCommand = normalizeCommand(privateParts.shift() || '');
    if (privateWithoutPrefix && !KNOWN_COMMANDS.has(privateCommand)) return;
    const privateSender = message.key?.participant || from;
    if (isForwardedMessage(message) && isOwner(privateSender)) {
      return send(sock, from, '🚫 Comandos do dono não podem ser executados quando a mensagem é encaminhada. Envie o comando em uma mensagem normal.');
    }
    if (!(await allowCommand(sock, from, privateSender))) return;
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
  const senderIsSubowner = await isSubowner(messageJids(message, sender));
  const senderIsAdmin = isOwner(sender) || senderIsSubowner || group.moderators.includes(baseJid(sender))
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
  try {
    await commandHandler(sock, message, metadata, group, from, sender, command, parts, prefix);
  } catch (error) {
    console.error(`Erro no comando ${command}:`, error.stack || error.message);
    await send(sock, from, 'Não foi possível executar o comando. Verifique se o bot é administrador.');
  }
}
