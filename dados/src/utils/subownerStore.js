import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const databaseDir = path.join(process.cwd(), 'dados', 'database');
const configPath = path.join(databaseDir, 'subowner-config.json');
const ownersPath = path.join(databaseDir, 'subowners.json');
let configCache;
let ownersCache;
let writeQueue = Promise.resolve();

const emptyConfig = () => ({
  masterCodeHash: '',
  ownerNoticeAt: 0
});

const emptyOwners = () => ({ subowners: [] });

export function normalizeMasterCode(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function isValidMasterCode(value = '') {
  const words = normalizeMasterCode(value).split(' ').filter(Boolean);
  return words.length === 4 && words.every((word) => /^[A-Z]+$/.test(word) && word.length >= 2);
}

export function hashMasterCode(value = '') {
  return crypto.createHash('sha256').update(normalizeMasterCode(value), 'utf8').digest('hex');
}

export function matchesMasterCode(value, hash) {
  if (!hash || !isValidMasterCode(value)) return false;
  const received = Buffer.from(hashMasterCode(value), 'hex');
  const expected = Buffer.from(String(hash), 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function canonicalJid(jid = '') {
  return String(jid || '').trim().toLowerCase().replace(/:\d+(?=@)/, '');
}

function normalizeOwners(value) {
  const source = Array.isArray(value?.subowners) ? value.subowners : [];
  return {
    subowners: source
      .filter((entry) => entry && typeof entry === 'object' && canonicalJid(entry.jid))
      .map((entry) => ({
        jid: canonicalJid(entry.jid),
        addedAt: entry.addedAt || new Date().toISOString()
      }))
  };
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return fallback();
  }
}

async function saveJson(filePath, value) {
  const snapshot = JSON.stringify(value, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(databaseDir, { recursive: true });
    await fs.writeFile(filePath, snapshot, 'utf8');
  });
  return writeQueue;
}

export async function getSubownerConfig() {
  if (!configCache) configCache = { ...emptyConfig(), ...(await readJson(configPath, emptyConfig)) };
  return configCache;
}

export async function setMasterCode(value) {
  if (!isValidMasterCode(value)) throw new Error('O código mestre deve ter quatro palavras contendo apenas letras.');
  const config = await getSubownerConfig();
  config.masterCodeHash = hashMasterCode(value);
  config.changedAt = new Date().toISOString();
  await saveJson(configPath, config);
  return config;
}

export async function markOwnerNoticeSent() {
  const config = await getSubownerConfig();
  config.ownerNoticeAt = Date.now();
  await saveJson(configPath, config);
}

export async function getSubowners() {
  if (!ownersCache) ownersCache = normalizeOwners(await readJson(ownersPath, emptyOwners));
  return ownersCache;
}

export async function isSubowner(jids = []) {
  const candidates = (Array.isArray(jids) ? jids : [jids]).map(canonicalJid).filter(Boolean);
  if (!candidates.length) return false;
  const { subowners } = await getSubowners();
  return subowners.some((entry) => candidates.includes(entry.jid));
}

export async function addSubowner(jid) {
  const normalized = canonicalJid(jid);
  if (!normalized) return false;
  const owners = await getSubowners();
  if (owners.subowners.some((entry) => entry.jid === normalized)) return false;
  owners.subowners.push({ jid: normalized, addedAt: new Date().toISOString() });
  await saveJson(ownersPath, owners);
  return true;
}

export async function removeSubowner(jid) {
  const normalized = canonicalJid(jid);
  const owners = await getSubowners();
  const before = owners.subowners.length;
  owners.subowners = owners.subowners.filter((entry) => entry.jid !== normalized);
  if (owners.subowners.length === before) return false;
  await saveJson(ownersPath, owners);
  return true;
}
