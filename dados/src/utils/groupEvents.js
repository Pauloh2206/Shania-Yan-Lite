import fs from 'node:fs/promises';
import path from 'node:path';
import { getGroup } from './groupStore.js';

const DEFAULT_WELCOME = [
  '🌟 *BEM-VINDO(A)!* 🌟',
  '',
  '👤 #numerodele#',
  '🏠 Grupo: *#nomedogp#*',
  '👥 Membros: *#membros#*',
  '',
  '✨ Seja bem-vindo(a)!'
].join('\n');

const DEFAULT_EXIT = [
  '👋 *ATÉ LOGO!* 👋',
  '',
  '👤 #numerodele#',
  '🚪 Saiu do grupo *#nomedogp#*',
  '',
  '💫 Até a próxima!'
].join('\n');

function canonicalJid(jid = '') {
  return String(jid || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
}

function participantJid(participant) {
  if (typeof participant === 'string') return participant;
  return participant?.id || participant?.jid || participant?.lid || '';
}

function applyTemplate(template, participants, metadata) {
  const names = participants.map(jid => `@${jid.split('@')[0]}`).join(', ');
  return String(template)
    .replaceAll('#numerodele#', names)
    .replaceAll('#nomedogp#', metadata.subject || 'Grupo')
    .replaceAll('#membros#', String(metadata.participants?.length || 0))
    .replaceAll('#desc#', metadata.desc || 'Nenhuma');
}

async function mediaPayload(mediaPath, text, mentions) {
  if (!mediaPath) return null;
  try {
    const buffer = await fs.readFile(mediaPath);
    const extension = path.extname(mediaPath).toLowerCase();
    if (['.mp4', '.gif'].includes(extension)) {
      return { video: buffer, caption: text, gifPlayback: true, mimetype: 'video/mp4', mentions };
    }
    if (['.jpg', '.jpeg', '.png'].includes(extension)) {
      return { image: buffer, caption: text, mimetype: extension === '.png' ? 'image/png' : 'image/jpeg', mentions };
    }
  } catch (error) {
    console.warn(`[GROUP-EVENT] Mídia indisponível: ${error.message}`);
  }
  return null;
}

export async function handleGroupParticipantsUpdate(sock, info = {}) {
  const groupId = info.id || info.jid;
  const action = info.action;
  if (!groupId || !['add', 'remove'].includes(action)) return;

  const participants = [...new Set((Array.isArray(info.participants) ? info.participants : [])
    .map(participantJid)
    .map(canonicalJid)
    .filter(Boolean))];
  if (!participants.length) return;

  const botIds = new Set([sock.user?.id, sock.user?.lid, sock.user?.jid].map(canonicalJid).filter(Boolean));
  const relevantParticipants = participants.filter(jid => !botIds.has(jid));
  if (!relevantParticipants.length) return;

  const group = await getGroup(groupId);
  const enabled = action === 'add' ? group.welcomeEnabled : group.exitEnabled;
  if (!enabled) return;

  const metadata = await sock.groupMetadata(groupId).catch(() => null);
  if (!metadata) return;

  const template = action === 'add'
    ? (group.welcomeText || DEFAULT_WELCOME)
    : (group.exitText || DEFAULT_EXIT);
  const text = applyTemplate(template, relevantParticipants, metadata);
  const mediaPath = action === 'add' ? group.welcomeMedia : group.exitMedia;
  const payload = await mediaPayload(mediaPath, text, relevantParticipants);
  await sock.sendMessage(groupId, payload || { text, mentions: relevantParticipants });
}
