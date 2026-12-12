import fs from 'node:fs/promises';
import path from 'node:path';

const filePath = path.join(process.cwd(), 'dados', 'database', 'lite-groups.json');
let cache;
let writeQueue = Promise.resolve();

const defaults = () => ({
  prefix: '/',
  prefixMode: 'com',
  rules: '',
  rulesList: [],
  antiLink: false,
  antiFlood: false,
  antiSpam: false,
  updateNotifications: true,
  welcomeEnabled: false,
  welcomeText: '',
  welcomeMedia: '',
  exitEnabled: false,
  exitText: '',
  exitMedia: '',
  adminOnly: false,
  muted: [],
  warnings: {},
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
    welcomeEnabled: value.welcomeEnabled === true,
    welcomeText: typeof value.welcomeText === 'string' ? value.welcomeText : '',
    welcomeMedia: typeof value.welcomeMedia === 'string' ? value.welcomeMedia : '',
    exitEnabled: value.exitEnabled === true,
    exitText: typeof value.exitText === 'string' ? value.exitText : '',
    exitMedia: typeof value.exitMedia === 'string' ? value.exitMedia : '',
    rulesList: Array.isArray(value.rulesList) ? value.rulesList.filter(item => typeof item === 'string' && item.trim()) : [],
    adminOnly: value.adminOnly === true,
    muted: Array.isArray(value.muted) ? value.muted : [],
    warnings: value.warnings && typeof value.warnings === 'object' && !Array.isArray(value.warnings) ? value.warnings : {},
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

export async function removeGroupsExcept(groupIds = []) {
  const groups = await load();
  const keep = new Set(groupIds);
  const removed = Object.keys(groups).filter(jid => !keep.has(jid));
  for (const jid of removed) delete groups[jid];
  if (removed.length) await save();
  return removed;
}

export function replaceMention(text, jid) {
  return String(text || '').replaceAll('@user', `@${jid.split('@')[0]}`);
}
