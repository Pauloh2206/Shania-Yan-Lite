import fs from 'node:fs/promises';
import path from 'node:path';

const filePath = path.join(process.cwd(), 'dados', 'database', 'lite-groups.json');
let cache;
let writeQueue = Promise.resolve();

const defaults = () => ({
  prefix: '/',
  prefixMode: 'com',
  rules: '',
  antiLink: false,
  antiFlood: false,
  antiSpam: false,
  updateNotifications: true,
  muted: [],
  flood: {}
});

async function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    cache = {};
  }
  return cache;
}

async function save() {
  const snapshot = JSON.stringify(cache, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, snapshot);
  });
  return writeQueue;
}

function merge(value = {}) {
  const base = defaults();
  return {
    ...base,
    ...value,
    prefixMode: value.prefixMode === 'sem' ? 'sem' : 'com',
    updateNotifications: value.updateNotifications !== false,
    muted: Array.isArray(value.muted) ? value.muted : [],
    flood: value.flood && typeof value.flood === 'object' ? value.flood : {}
  };
}

export async function getGroup(jid) {
  const groups = await load();
  const current = merge(groups[jid]);
  if (!groups[jid]) {
    groups[jid] = current;
    await save();
  } else {
    groups[jid] = current;
  }
  return current;
}

export async function updateGroup(jid, patch) {
  const groups = await load();
  const current = merge(groups[jid]);
  groups[jid] = merge({ ...current, ...patch });
  await save();
  return groups[jid];
}

export async function resetGroup(jid) {
  const groups = await load();
  groups[jid] = defaults();
  await save();
  return groups[jid];
}

export function replaceMention(text, jid) {
  return String(text || '').replaceAll('@user', `@${jid.split('@')[0]}`);
}
