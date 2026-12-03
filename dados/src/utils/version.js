import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
export const REPO_URL = 'https://github.com/Pauloh2206/Shania-Yan-Lite.git';
export const STATE_PATH = path.join(process.cwd(), 'dados', 'database', 'updateSave.json');
const PACKAGE_PATH = path.join(process.cwd(), 'package.json');

function normalizeFriendlyVersion(value, fallback = '1.0.0') {
  return /^\d+\.\d+\.\d+$/.test(String(value || '')) ? String(value) : fallback;
}

export function incrementFriendlyVersion(value = '1.0.0') {
  const [major, minor, patch] = normalizeFriendlyVersion(value).split('.').map(Number);
  return `${major}.${minor}.${patch + 1}`;
}

async function getInitialFriendlyVersion() {
  try {
    const packageJson = JSON.parse(await fs.readFile(PACKAGE_PATH, 'utf8'));
    return normalizeFriendlyVersion(packageJson.version);
  } catch {
    return '1.0.0';
  }
}

export async function getGitSha(cwd = process.cwd()) {
  try {
    const { stdout } = await execFileAsync('git', ['-C', cwd, 'rev-parse', 'HEAD'], { timeout: 15000 });
    const sha = stdout.trim();
    return /^[0-9a-f]{7,40}$/i.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

export async function getRemoteSha() {
  try {
    const { stdout } = await execFileAsync('git', ['ls-remote', REPO_URL, 'refs/heads/main'], { timeout: 30000 });
    const sha = stdout.trim().split(/\s+/)[0];
    return /^[0-9a-f]{40}$/i.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

export async function readUpdateState() {
  try {
    const state = JSON.parse(await fs.readFile(STATE_PATH, 'utf8'));
    return state && typeof state === 'object' ? state : {};
  } catch {
    return {};
  }
}

export async function writeUpdateState(patch = {}) {
  const current = await readUpdateState();
  const next = {
    ...current,
    ...patch,
    repository: REPO_URL,
    updatedAt: new Date().toISOString()
  };
  await fs.mkdir(path.dirname(STATE_PATH), { recursive: true });
  await fs.writeFile(STATE_PATH, JSON.stringify(next, null, 2));
  return next;
}

export async function getVersionStatus() {
  const state = await readUpdateState();
  // O Git local é a fonte de verdade. O estado salvo só funciona como
  // fallback caso a pasta não seja um checkout Git válido.
  const localSha = await getGitSha() || state.currentSha;
  const remoteSha = await getRemoteSha();
  const currentVersion = normalizeFriendlyVersion(
    state.displayVersion,
    await getInitialFriendlyVersion()
  );
  return {
    localSha: localSha || null,
    remoteSha: remoteSha || null,
    upToDate: Boolean(localSha && remoteSha && localSha === remoteSha),
    currentVersion,
    nextVersion: incrementFriendlyVersion(currentVersion),
    state
  };
}

export function stateFileExists() {
  return fsSync.existsSync(STATE_PATH);
}
