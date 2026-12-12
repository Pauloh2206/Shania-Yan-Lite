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
  await sock.sendMessage(groupId, { text, mentions: relevantParticipants });
}
