import fs from 'node:fs/promises';
import path from 'node:path';

const filePath = path.join(process.cwd(), 'dados', 'database', 'premium.json');
const defaultCommands = ['play', 'scs', 'sticker', 'toimg', 'rename'];
let cache;
let writeQueue = Promise.resolve();

const canonicalJid = (jid = '') => String(jid || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
const normalizeCommand = (command = '') => String(command).trim().toLowerCase().replace(/^\//, '');
const validCommand = (command) => /^[a-z0-9][a-z0-9_-]*$/.test(command);

function normalize(value = {}) {
  const users = Array.isArray(value.users)
    ? [...new Set(value.users.map(canonicalJid).filter(Boolean))]
    : [];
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
  return candidates.some((jid) => data.users.includes(jid));
}

export async function addPremiumUser(jid) {
  const normalized = canonicalJid(jid);
  if (!normalized) return false;
  const data = await load();
  if (data.users.includes(normalized)) return false;
  data.users.push(normalized);
  await save();
  return true;
}

export async function removePremiumUser(jid) {
  const normalized = canonicalJid(jid);
  const data = await load();
  const before = data.users.length;
  data.users = data.users.filter((entry) => entry !== normalized);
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
