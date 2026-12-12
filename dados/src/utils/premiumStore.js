import fs from 'node:fs/promises';
import path from 'node:path';

const filePath = path.join(process.cwd(), 'dados', 'database', 'premium.json');
const defaultCommands = ['play', 'scs', 'sticker', 'toimg', 'rename'];
let cache;
let writeQueue = Promise.resolve();

const canonicalJid = (jid = '') => {
  const normalized = String(jid || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
  return /^\d{8,15}$/.test(normalized) ? `${normalized}@s.whatsapp.net` : normalized;
};
const normalizeCommand = (command = '') => String(command).trim().toLowerCase().replace(/^\//, '');
const validCommand = (command) => /^[a-z0-9][a-z0-9_-]*$/.test(command);

function normalize(value = {}) {
  const users = [];
  for (const entry of Array.isArray(value.users) ? value.users : []) {
    const jid = canonicalJid(typeof entry === 'string' ? entry : entry?.jid);
    if (!jid) continue;
    const name = String(typeof entry === 'string' ? '' : entry?.name || '').trim().slice(0, 80);
    const existing = users.find((item) => item.jid === jid);
    if (existing) {
      if (!existing.name && name) existing.name = name;
    } else {
      users.push({ jid, name });
    }
  }
  const commands = [...new Set([
    ...defaultCommands,
    ...(Array.isArray(value.commands) ? value.commands.map(normalizeCommand) : [])
  ].filter(validCommand))];
  return { users, commands };
}

async function load() {
  if (cache) return cache;
  try {
    cache = normalize(JSON.parse(await fs.readFile(filePath, 'utf8')));
  } catch {
    cache = normalize();
  }
  return cache;
}

async function save() {
  const snapshot = JSON.stringify(cache, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, `${snapshot}\n`, 'utf8');
  });
  return writeQueue;
}

export const normalizePremiumJid = canonicalJid;
export const normalizePremiumCommand = normalizeCommand;

export async function getPremiumUsers() {
  return [...(await load()).users];
}

export async function isPremiumUser(jids = []) {
  const candidates = (Array.isArray(jids) ? jids : [jids]).map(canonicalJid).filter(Boolean);
  const data = await load();
  return candidates.some((jid) => data.users.some((entry) => entry.jid === jid));
}

export async function addPremiumUser(jid, name = '') {
  const normalized = canonicalJid(jid);
  if (!normalized) return false;
  const data = await load();
  const cleanName = String(name || '').trim().slice(0, 80);
  const existing = data.users.find((entry) => entry.jid === normalized);
  if (existing) {
    if (!cleanName || existing.name === cleanName) return false;
    existing.name = cleanName;
    await save();
    return true;
  }
  data.users.push({ jid: normalized, name: cleanName });
  await save();
  return true;
}

export async function removePremiumUser(jid) {
  const normalized = canonicalJid(jid);
  const data = await load();
  const before = data.users.length;
  data.users = data.users.filter((entry) => entry.jid !== normalized);
  if (data.users.length === before) return false;
  await save();
  return true;
}

export async function getPremiumCommands() {
  return [...(await load()).commands];
}

export async function isPremiumCommand(command) {
  return (await load()).commands.includes(normalizeCommand(command));
}

export async function addPremiumCommand(command) {
  const normalized = normalizeCommand(command);
  if (!validCommand(normalized)) return false;
  const data = await load();
  if (data.commands.includes(normalized)) return false;
  data.commands.push(normalized);
  await save();
  return true;
}

export async function removePremiumCommand(command) {
  const normalized = normalizeCommand(command);
  const data = await load();
  const before = data.commands.length;
  data.commands = data.commands.filter((entry) => entry !== normalized);
  if (data.commands.length === before) return false;
  await save();
  return true;
}

export { defaultCommands };
