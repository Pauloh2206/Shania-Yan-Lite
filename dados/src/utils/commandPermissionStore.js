import fs from 'node:fs/promises';
import path from 'node:path';

const filePath = path.join(process.cwd(), 'dados', 'database', 'command-permissions.json');
const supportedCommands = new Set(['play', 'scs']);
const defaults = () => ({ play: 'restricted', scs: 'restricted' });
let cache;
let writeQueue = Promise.resolve();

function normalizeCommand(command = '') {
  return String(command).trim().toLowerCase();
}

function normalize(value = {}) {
  const base = defaults();
  for (const command of supportedCommands) {
    if (value?.[command] === 'public' || value?.[command] === 'restricted') {
      base[command] = value[command];
    }
  }
  return base;
}

async function load() {
  if (cache) return cache;
  try {
    cache = normalize(JSON.parse(await fs.readFile(filePath, 'utf8')));
  } catch {
    cache = defaults();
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

export async function getCommandPermission(command) {
  const normalized = normalizeCommand(command);
  const permissions = await load();
  return permissions[normalized] || 'restricted';
}

export async function setCommandPermission(command, mode) {
  const normalized = normalizeCommand(command);
  if (!supportedCommands.has(normalized)) return false;
  if (!['public', 'restricted'].includes(mode)) return false;
  const permissions = await load();
  permissions[normalized] = mode;
  await save();
  return true;
}

export function supportedPermissionCommands() {
  return [...supportedCommands];
}
