import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
export const REPO_URL = 'https://github.com/Pauloh2206/Shania-Yan-Lite.git';
export const STATE_PATH = path.join(process.cwd(), 'dados', 'database', 'updateSave.json');
const PACKAGE_PATH = path.join(process.cwd(), 'package.json');
const PUBLIC_VERSION_PATH = path.join(process.cwd(), 'version.json');
const CHANGELOG_CACHE = new Map();
const CHANGE_COUNT_CACHE = new Map();

function formatCommitLine(line) {
  const normalized = line.trim()
    .replace(/^[-*•]\s*/, '')
    .replace(/\s*\[skip version\]\s*/gi, ' ')
    .trim();
  if (/^(co-authored-by|signed-off-by|reviewed-by|tested-by|reported-by|acked-by):/i.test(normalized)) return [];
  if (!normalized || /^atualizad[oa]\s+vers[aã]o\s+p[uú]blica\s+para\s+\d+\.\d+\.\d+$/i.test(normalized)) return [];
  const knownTranslations = {
    'handle pending updates and improve ping': [
      'Corrigido o cálculo de atualizações pendentes',
      'Melhorado o comando ping'
    ],
    'show simple commit changelog on updates': ['Adicionado changelog simples nas atualizações'],
    'support multiple changelog items per commit': ['Adicionado suporte a várias alterações em um único commit'],
    'add friendly automatic update versions': ['Adicionada versão amigável automática nas atualizações']
  };
  const withoutPrefix = normalized.replace(/^(feat|fix|refactor|perf|docs|chore|remove|delete)\s*:\s*/i, '');
  const translated = knownTranslations[withoutPrefix.toLowerCase()];
  if (translated) return translated;
  return [withoutPrefix.charAt(0).toUpperCase() + withoutPrefix.slice(1)];
}

function normalizeFriendlyVersion(value, fallback = '1.0.0') {
  return /^\d+\.\d+\.\d+$/.test(String(value || '')) ? String(value) : fallback;
}

export function incrementFriendlyVersion(value = '1.0.0') {
  let [major, minor, patch] = normalizeFriendlyVersion(value).split('.').map(Number);
  patch += 1;
  if (patch >= 10) {
    patch = 0;
    minor += 1;
  }
  if (minor >= 10) {
    minor = 0;
    major += 1;
  }
  return `${major}.${minor}.${patch}`;
}

export function compareFriendlyVersions(left, right) {
  const leftParts = normalizeFriendlyVersion(left).split('.').map(Number);
  const rightParts = normalizeFriendlyVersion(right).split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] > rightParts[index] ? 1 : -1;
  }
  return 0;
}

async function getInitialFriendlyVersion() {
  try {
    const publicVersion = JSON.parse(await fs.readFile(PUBLIC_VERSION_PATH, 'utf8'));
    return normalizeFriendlyVersion(publicVersion.version);
  } catch {}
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

export async function getRemoteFriendlyVersion() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('https://api.github.com/repos/Pauloh2206/Shania-Yan-Lite/contents/version.json?ref=main', {
      headers: {
        Accept: 'application/vnd.github+json',
        'Cache-Control': 'no-cache',
        'User-Agent': 'Shania-Yan-Lite'
      },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`version.json remoto retornou HTTP ${response.status}`);
    const data = await response.json();
    const content = Buffer.from(String(data?.content || '').replace(/\s/g, ''), 'base64').toString('utf8');
    return normalizeFriendlyVersion(JSON.parse(content)?.version, null);
  } catch {
    try {
      const fallback = await fetch(`https://raw.githubusercontent.com/Pauloh2206/Shania-Yan-Lite/main/version.json?ts=${Date.now()}`, {
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache', 'User-Agent': 'Shania-Yan-Lite' },
        signal: controller.signal
      });
      if (!fallback.ok) return null;
      return normalizeFriendlyVersion((await fallback.json())?.version, null);
    } catch {
      return null;
    }
  } finally {
    clearTimeout(timeout);
  }
}

export async function getCommitChangelog(baseSha, headSha) {
  if (!baseSha || !headSha || baseSha === headSha) return [];
  const cacheKey = `${baseSha}..${headSha}`;
  if (CHANGELOG_CACHE.has(cacheKey)) return CHANGELOG_CACHE.get(cacheKey);

  const repository = new URL(REPO_URL).pathname.replace(/^\//, '').replace(/\.git$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/compare/${baseSha}...${headSha}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Shania-Yan-Lite' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`GitHub compare retornou HTTP ${response.status}`);
    const data = await response.json();
    CHANGE_COUNT_CACHE.set(cacheKey, Array.isArray(data.commits) ? data.commits.length : 0);
    const changelog = [];
    for (const commit of data.commits || []) {
      const rawLines = String(commit.commit?.message || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const lines = rawLines
        .slice(rawLines.length > 1 ? 1 : 0)
        .flatMap(formatCommitLine)
        .filter(Boolean);
      changelog.push(...lines);
      if (changelog.length >= 10) break;
    }
    const limitedChangelog = changelog.slice(0, 10);
    CHANGELOG_CACHE.set(cacheKey, limitedChangelog);
    return limitedChangelog;
  } catch {
    CHANGELOG_CACHE.set(cacheKey, []);
    return [];
  } finally {
    clearTimeout(timeout);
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
  const remoteVersion = await getRemoteFriendlyVersion();
  const localPublicVersion = await getInitialFriendlyVersion();
  const savedVersion = normalizeFriendlyVersion(state.displayVersion, localPublicVersion);
  const currentVersion = compareFriendlyVersions(savedVersion, localPublicVersion) >= 0
    ? savedVersion
    : localPublicVersion;
  const changelog = !remoteSha || !localSha || localSha === remoteSha
    ? []
    : await getCommitChangelog(localSha, remoteSha);
  const pendingUpdates = !remoteSha || !localSha || localSha === remoteSha
    ? 0
    : Math.max(1, CHANGE_COUNT_CACHE.get(`${localSha}..${remoteSha}`) || 1);
  const remoteIsNewer = remoteVersion && compareFriendlyVersions(remoteVersion, currentVersion) > 0;
  // Um SHA diferente pode existir por alguns instantes enquanto o workflow de
  // versionamento ainda publica o novo version.json. Sem esta trava, o bot
  // iniciava uma atualização de código exibindo, por exemplo, 1.1.1 → 1.1.1.
  // A versão pública é o marcador de release; só há atualização disponível
  // quando ela é maior que a versão instalada.
  const releaseVersionIsCurrent = remoteVersion
    && compareFriendlyVersions(remoteVersion, currentVersion) <= 0;
  const nextVersion = remoteIsNewer
    ? remoteVersion
    : (remoteVersion ? currentVersion : (pendingUpdates > 0 ? incrementFriendlyVersion(currentVersion) : currentVersion));
  return {
    localSha: localSha || null,
    remoteSha: remoteSha || null,
    upToDate: Boolean(
      (localSha && remoteSha && localSha === remoteSha)
      || releaseVersionIsCurrent
    ),
    currentVersion,
    nextVersion,
    remoteVersion,
    remoteIsNewer: Boolean(remoteIsNewer),
    pendingUpdates,
    changelog,
    state
  };
}

export function stateFileExists() {
  return fsSync.existsSync(STATE_PATH);
}
