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
  antiButton: false,
  antiDoc: false,
  antiFig: false,
  antiLoc: false,
  antiStatus: false,
  messageLimit: 0,
  minMessage: 0,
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
  flood: {},
  blacklist: [],
  whitelist: [],
  moderators: [],
  partnerships: []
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
    antiButton: value.antiButton === true,
    antiDoc: value.antiDoc === true,
    antiFig: value.antiFig === true,
    antiLoc: value.antiLoc === true,
    antiStatus: value.antiStatus === true,
    messageLimit: Number.isInteger(value.messageLimit) && value.messageLimit > 0 ? value.messageLimit : 0,
    minMessage: Number.isInteger(value.minMessage) && value.minMessage > 0 ? value.minMessage : 0,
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
    flood: value.flood && typeof value.flood === 'object' ? value.flood : {},
    blacklist: Array.isArray(value.blacklist) ? [...new Set(value.blacklist.filter(item => typeof item === 'string' && item.trim()))] : [],
    whitelist: Array.isArray(value.whitelist) ? [...new Set(value.whitelist.filter(item => typeof item === 'string' && item.trim()))] : [],
    moderators: Array.isArray(value.moderators) ? [...new Set(value.moderators.filter(item => typeof item === 'string' && item.trim()))] : [],
    partnerships: Array.isArray(value.partnerships) ? value.partnerships.filter(item => item && typeof item === 'object' && typeof item.name === 'string' && typeof item.link === 'string') : []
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
