// connect.js (Código Completo Revisado - Apenas Bem-vindo e Importação)

import a, { Browsers, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, fetchLatestWaWebVersion, makeCacheableSignalKeyStore } from '@whiskeysockets/baileys';
const makeWASocket = a;
import { Boom } from '@hapi/boom';
import NodeCache from 'node-cache';
import readline from 'readline';
import pino from 'pino';
import fs from 'fs'; 
import * as fsPromises from 'fs/promises'; 
import path, { dirname, join } from 'path'; 
import qrcode from 'qrcode-terminal';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import axios from 'axios';

import PerformanceOptimizer from './utils/performanceOptimizer.js';
import RentalExpirationManager from './utils/rentalExpirationManager.js';
import { getGroup } from './utils/groupStore.js';
import { getVersionStatus, readUpdateState, writeUpdateState } from './utils/version.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WELCOME_MEDIA_BASE_PATH = path.join(__dirname, '..', 'midias', 'welcome_bot'); 

async function getWelcomeMediaPath() {
    const supportedExtensions = ['.gif', '.mp4', '.jpg', '.jpeg', '.png'];
    
    // Usando fsPromises que foi corrigido na importação
    for (const ext of supportedExtensions) {
        const fullPath = WELCOME_MEDIA_BASE_PATH + ext;
        try {
            await fsPromises.access(fullPath); 
            return fullPath;
        } catch (e) {
            continue; 
        }
    }
    return null; // Nenhum arquivo encontrado
}
// ↑↑↑↑↑ FIM DA MODIFICAÇÃO DE BUSCA DINÂMICA (BEM-VINDO) ↑↑↑↑↑


// Cache para versão do Baileys
let baileysVersionCache = null;
let baileysVersionCacheTime = 0;
const BAILEYS_VERSION_CACHE_TTL = 60 * 60 * 1000; // 1 hora

/**
 * Busca a versão do Baileys diretamente do JSON do GitHub
 * Com cache para evitar requisições excessivas
 * @returns {Promise<{version: number[]}>}
 */
async function fetchBaileysVersionFromGitHub() {
    const now = Date.now();
    
    // Retorna cache se ainda válido
    if (baileysVersionCache && (now - baileysVersionCacheTime) < BAILEYS_VERSION_CACHE_TTL) {
        return baileysVersionCache;
    }
    
    try {
        const response = await axios.get('https://raw.githubusercontent.com/WhiskeySockets/Baileys/refs/heads/master/src/Defaults/baileys-version.json', {
            timeout: 10000,
            validateStatus: (status) => status === 200
        });
        
        if (!response.data || !Array.isArray(response.data.version)) {
            throw new Error('Resposta inválida do GitHub');
        }
        
        baileysVersionCache = {
            version: response.data.version
        };
        baileysVersionCacheTime = now;
        
        return baileysVersionCache;
    } catch (error) {
        console.error('❌ Erro ao buscar versão do Baileys do GitHub, usando função fetchLatestBaileysVersion como fallback:', error.message);
        
        // Se tem cache, usa ele mesmo expirado
        if (baileysVersionCache) {
            console.warn('⚠️ Usando versão em cache (pode estar desatualizada)');
            return baileysVersionCache;
        }
        
        // Fallback para função original caso falhe
        try {
            const fallbackVersion = await fetchLatestBaileysVersion();
            baileysVersionCache = fallbackVersion;
            baileysVersionCacheTime = now;
            return fallbackVersion;
        } catch (fallbackError) {
            console.error('❌ Erro no fallback também:', fallbackError.message);
            throw new Error('Não foi possível obter a versão do Baileys');
        }
    }
}

class MessageQueue {
    constructor(maxWorkers = 4, batchSize = 10, messagesPerBatch = 2) {
        this.queue = [];
        this.maxWorkers = maxWorkers;
        this.batchSize = batchSize; // Número de lotes
        this.messagesPerBatch = messagesPerBatch; // Mensagens por lote
        this.activeWorkers = 0;
        this.isProcessing = false;
        this.processingInterval = null;
        this.errorHandler = null;
        this.stats = {
            totalProcessed: 0,
            totalErrors: 0,
            currentQueueLength: 0,
            startTime: Date.now(),
            batchesProcessed: 0,
            avgBatchTime: 0
        };
    }

    setErrorHandler(handler) {
        this.errorHandler = handler;
    }

    async add(message, processor) {
        return new Promise((resolve, reject) => {
            this.queue.push({
                message,
                processor,
                resolve,
                reject,
                timestamp: Date.now(),
                id: (() => {
                  try {
                    return crypto.randomUUID();
                  } catch (error) {
                    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
                  }
                })()
            });
            
            this.stats.currentQueueLength = this.queue.length;
            
            if (!this.isProcessing) {
                this.startProcessing();
            }
        });
    }

    startProcessing() {
        if (this.isProcessing) return;
        
        this.isProcessing = true;
        // Usa processo recursivo em vez de setInterval para melhor performance
        this.processQueue();
    }

    stopProcessing() {
        this.isProcessing = false;
    }

    resume() {
        if (!this.isProcessing) {
            console.log('[MessageQueue] Retomando processamento');
            this.startProcessing();
        }
    }

    async processQueue() {
        // Processa mensagens em lotes paralelos
        while (this.isProcessing && this.queue.length > 0) {
            // Calcula quantos lotes podemos processar
            const availableBatches = Math.min(
                this.batchSize,
                Math.ceil(Math.min(this.queue.length, this.maxWorkers) / this.messagesPerBatch)
            );

            if (availableBatches === 0) break;

            // Cria array de lotes
            const batches = [];
            for (let i = 0; i < availableBatches && this.queue.length > 0; i++) {
                const batchItems = [];
                for (let j = 0; j < this.messagesPerBatch && this.queue.length > 0; j++) {
                    const item = this.queue.shift();
                    if (item) batchItems.push(item);
                }
                if (batchItems.length > 0) {
                    batches.push(batchItems);
                }
            }

            this.stats.currentQueueLength = this.queue.length;

            // Processa todos os lotes em paralelo
            const batchStartTime = Date.now();
            await Promise.allSettled(
                batches.map(batch => this.processBatch(batch))
            );
            
            const batchDuration = Date.now() - batchStartTime;
            this.stats.batchesProcessed++;
            this.stats.avgBatchTime = 
                (this.stats.avgBatchTime * (this.stats.batchesProcessed - 1) + batchDuration) / 
                this.stats.batchesProcessed;
        }

        if (this.queue.length === 0) {
            this.stopProcessing();
        }
    }

    async processBatch(batchItems) {
        // Processa todas as mensagens do lote em paralelo
        const batchPromises = batchItems.map(item => this.processItem(item));
        
        const results = await Promise.allSettled(batchPromises);
        
        // Contabiliza resultados
        results.forEach((result, index) => {
            if (result.status === 'fulfilled') {
                this.stats.totalProcessed++;
            } else {
                this.stats.totalErrors++;
            }
        });
    }

    async processItem(item) {
        const { message, processor, resolve, reject } = item;
        this.activeWorkers++;
        try {
            const result = await processor(message);
            resolve(result);
            return result;
        } catch (error) {
            await this.handleProcessingError(item, error);
            reject(error);
            throw error;
        } finally {
            this.activeWorkers--;
        }
    }

    async handleProcessingError(item, error) {
        this.stats.totalErrors++;
        
        console.error(`❌ Queue processing error for message ${item.id}:`, error.message);
        
        if (this.errorHandler) {
            try {
                await this.errorHandler(item, error);
            } catch (handlerError) {
                console.error('❌ Error handler failed:', handlerError.message);
            }
        }
        
        item.reject(error);
    }

    getStatus() {
        const uptime = Date.now() - this.stats.startTime;
        return {
            queueLength: this.queue.length,
            activeWorkers: this.activeWorkers,
            maxWorkers: this.maxWorkers,
            batchSize: this.batchSize,
            messagesPerBatch: this.messagesPerBatch,
            isProcessing: this.isProcessing,
            totalProcessed: this.stats.totalProcessed,
            totalErrors: this.stats.totalErrors,
            currentQueueLength: this.stats.currentQueueLength,
            batchesProcessed: this.stats.batchesProcessed,
            avgBatchTime: Math.round(this.stats.avgBatchTime),
            uptime: uptime,
            uptimeFormatted: this.formatUptime(uptime),
            throughput: this.stats.totalProcessed > 0 ?
                (this.stats.totalProcessed / (uptime / 1000)).toFixed(2) : 0,
            errorRate: this.stats.totalProcessed > 0 ?
                ((this.stats.totalErrors / this.stats.totalProcessed) * 100).toFixed(2) : 0
        };
    }

    formatUptime(ms) {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        
        if (hours > 0) {
            return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
        } else if (minutes > 0) {
            return `${minutes}m ${seconds % 60}s`;
        } else {
            return `${seconds}s`;
        }
    }

    clear() {
        // Rejeita todas as mensagens pendentes antes de limpar
        this.queue.forEach(item => {
            if (item.reject) {
                item.reject(new Error('Queue cleared'));
            }
        });
        this.queue = [];
        this.stats.currentQueueLength = 0;
        this.stopProcessing();
    }

    async shutdown() {
        console.log('🛑 Finalizando MessageQueue...');
        this.stopProcessing();
        
        // Aguarda workers ativos terminarem (timeout de 10s)
        const shutdownTimeout = 10000;
        const startTime = Date.now();
        
        while (this.activeWorkers > 0 && (Date.now() - startTime) < shutdownTimeout) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        if (this.activeWorkers > 0) {
            console.warn(`⚠️ ${this.activeWorkers} workers ainda ativos após timeout de shutdown`);
        }
        
        this.clear();
        console.log('✅ MessageQueue finalizado');
    }
}

const messageQueue = new MessageQueue(8, 10, 2); // 8 workers, 10 lotes, 2 mensagens por lote

const configPath = path.join(__dirname, "config.json");
let config;

// Validação de configuração
try {
    const configContent = fs.readFileSync(configPath, "utf8");
    config = JSON.parse(configContent);
    
    // Valida campos obrigatórios
    if (!config.prefixo || !config.nomebot || !config.numerodono) {
        throw new Error('Configuração inválida: campos obrigatórios ausentes (prefixo, nomebot, numerodono)');
    }
} catch (err) {
    console.error(`❌ Erro ao carregar configuração: ${err.message}`);
    process.exit(1);
}

const indexModule = (await import('./index.js')).default ?? (await import('./index.js'));

const performanceOptimizer = new PerformanceOptimizer();

const rentalExpirationManager = new RentalExpirationManager(null, {
    checkInterval: '0 */6 * * *',
    warningDays: 3,
    finalWarningDays: 1,
    cleanupDelayHours: 24,
    enableNotifications: true,
    enableAutoCleanup: true,
    logFile: path.join(__dirname, '../logs/rental_expiration.log')
});

const logger = pino({
    level: 'silent'
});

const AUTH_DIR = path.join(__dirname, '..', 'database', 'qr-code');
const DATABASE_DIR = path.join(__dirname, '..', 'database');
const GLOBAL_BLACKLIST_PATH = path.join(__dirname, '..', 'database', 'dono', 'globalBlacklist.json');
const groupMetadataCache = new NodeCache({ stdTTL: 300, useClones: false });
let msgRetryCounterCache;
let messagesCache;

// Os listeners de mensagens podem receber eventos assim que o socket abre.
// Inicialize os caches antes de criar o socket para não perder mensagens
// enquanto as rotinas de migração/otimização ainda estão executando.
messagesCache = new Map();
msgRetryCounterCache = new NodeCache({
    stdTTL: 5 * 60,
    useClones: false
});

async function initializeOptimizedCaches() {
    try {
        await performanceOptimizer.initialize();
        
        msgRetryCounterCache = {
            get: (key) => performanceOptimizer.cacheGet('msgRetry', key),
            set: (key, value, ttl) => performanceOptimizer.cacheSet('msgRetry', key, value, ttl),
            del: (key) => performanceOptimizer.modules.cacheManager?.del('msgRetry', key)
        };
        
        messagesCache = new Map();
        
    } catch (error) {
        console.error('❌ Erro ao inicializar sistema de otimização:', error.message);
        
        msgRetryCounterCache = new NodeCache({
            stdTTL: 5 * 60,
            useClones: false
        });
        messagesCache = new Map();
        
    }
}

const {
    prefixo,
    nomebot,
    nomedono,
    numerodono
} = config;
const codeMode = process.argv.includes('--code') || process.env.NAZUNA_CODE_MODE === '1';

// Cleanup otimizado do cache de mensagens
let cacheCleanupInterval = null;
const setupMessagesCacheCleanup = () => {
    if (cacheCleanupInterval) clearInterval(cacheCleanupInterval);
    
    cacheCleanupInterval = setInterval(() => {
        if (!messagesCache || messagesCache.size <= 3000) return;
        
        const keysToDelete = Math.floor(messagesCache.size * 0.4); // Remove 40% dos mais antigos
        const keys = Array.from(messagesCache.keys()).slice(0, keysToDelete);
        keys.forEach(key => messagesCache.delete(key));
        
        console.log(`🧹 Cache limpo: ${keysToDelete} mensagens removidas (total: ${messagesCache.size})`);
    }, 300000); // A cada 5 minutos
};

// Inicia cleanup quando o bot conectar
const startCacheCleanup = () => {
    setupMessagesCacheCleanup();
};

const ask = (question) => {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });
    return new Promise((resolve) => rl.question(question, (answer) => {
        rl.close();
        resolve(answer.trim());
    }));
};

async function clearAuthDir() {
    try {
        await fsPromises.rm(AUTH_DIR, {
            recursive: true,
            force: true
        });
        console.log(`🗑️ Pasta de autenticação (${AUTH_DIR}) excluída com sucesso.`);
    } catch (err) {
        console.error(`❌ Erro ao excluir pasta de autenticação: ${err.message}`);
    }
}

async function loadGroupSettings(groupId) {
    const groupFilePath = path.join(DATABASE_DIR, 'grupos', `${groupId}.json`);
    try {
        const data = await fsPromises.readFile(groupFilePath, 'utf-8');
        return JSON.parse(data);
    } catch (e) {
        console.error(`❌ Erro ao ler configurações do grupo ${groupId}: ${e.message}`);
        return {};
    }
}

async function loadGlobalBlacklist() {
    try {
        const data = await fsPromises.readFile(GLOBAL_BLACKLIST_PATH, 'utf-8');
        return JSON.parse(data).users || {};
    } catch (e) {
        console.error(`❌ Erro ao ler blacklist global: ${e.message}`);
        return {};
    }
}

function formatMessageText(template, replacements) {
    let text = template;
    for (const [key, value] of Object.entries(replacements)) {
        text = text.replaceAll(key, value);
    }
    return text;
}

// === FUNÇÃO createGroupMessage MODIFICADA COM LÓGICA DE BUSCA DINÂMICA E FORÇANDO gifPlayback ===
async function createGroupMessage(NazunaSock, groupMetadata, participants, settings, isWelcome = true) {
    const jsonGp = await loadGroupSettings(groupMetadata.id);
    const mentions = participants.map(p => p);
    const bannerName = participants.length === 1 ? participants[0].split('@')[0] : `${participants.length} Membros`;
    const replacements = {
        '#numerodele#': participants.map(p => `@${p.split('@')[0]}`).join(', '),
        '#nomedogp#': groupMetadata.subject,
        '#desc#': groupMetadata.desc || 'Nenhuma',
        '#membros#': groupMetadata.participants.length,
    };
    const defaultText = isWelcome ?
        (jsonGp.textbv ? jsonGp.textbv : "╭━━━⊱ 🌟 *BEM-VINDO(A/S)!* 🌟 ⊱━━━╮\n│\n│ 👤 #numerodele#\n│\n│ 🏠 Grupo: *#nomedogp#*\n│ 👥 Membros: *#membros#*\n│\n╰━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n✨ *Seja bem-vindo(a/s) ao grupo!* ✨") :
        (jsonGp.exit.text ? jsonGp.exit.text : "╭━━━⊱ 👋 *ATÉ LOGO!* 👋 ⊱━━━╮\n│\n│ 👤 #numerodele#\n│\n│ 🚪 Saiu do grupo\n│ *#nomedogp#*\n│\n╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n💫 *Até a próxima!* 💫");
    const text = formatMessageText(settings.text || defaultText, replacements);

    // --- INÍCIO DA LÓGICA DE ENVIO DE MP4/GIF/PNG/JPG PARA GRUPO COM BUSCA DINÂMICA ---
    if (isWelcome) {
        try {
            const mediaPath = await getWelcomeMediaPath(); // <-- Busca o caminho dinamicamente
            
            if (!mediaPath) {
                // Se não encontrar, continua e reverte para texto no final
                throw new Error("Media not found, reverting to text.");
            }
            
            const mediaBuffer = await fsPromises.readFile(mediaPath);
            const ext = path.extname(mediaPath).toLowerCase();
            const isGif = ext === '.gif';
            const isMp4 = ext === '.mp4';
            const isJpg = ext === '.jpg' || ext === '.jpeg';
            const isPng = ext === '.png';
            
            if (isMp4 || isGif || isJpg || isPng) {
                
                // Payload para Vídeo/GIF
                if (isMp4 || isGif) {
                    return {
                        video: mediaBuffer,
                        caption: text,
                        mimetype: 'video/mp4', 
                        gifPlayback: true, // <-- MUDANÇA: FORÇA SEMPRE TRUE PARA GARANTIR O LOOP (GIF/MP4)
                        mentions
                    };
                }
                
                // Payload para Imagem (JPG/PNG)
                if (isJpg || isPng) {
                     return {
                        image: mediaBuffer,
                        caption: text,
                        mimetype: isJpg ? 'image/jpeg' : 'image/png',
                        mentions
                    };
                }

            } else {
                console.warn(`[DEBUG] O arquivo existe, mas não é MP4, GIF, JPG ou PNG (${ext}). Enviando apenas texto.`);
            }

        } catch (mediaError) {
            // Se o arquivo não existe (ENOENT) ou a busca falhou, o código continua no bloco de mensagem padrão.
        }
    }
    // --- FIM DA LÓGICA DE ENVIO DE MP4/GIF/PNG/JPG PARA GRUPO COM BUSCA DINÂMICA ---

    // Mensagem padrão (texto ou imagem se houver URL)
    const message = {
        text,
        mentions
    };
    if (settings.image) {
        let profilePicUrl = 'https://raw.githubusercontent.com/nazuninha/uploads/main/outros/1747053564257_bzswae.bin';
        if (participants.length === 1 && isWelcome) {
            profilePicUrl = await NazunaSock.profilePictureUrl(participants[0], 'image').catch(() => profilePicUrl);
        }
       
        const image = settings.image !== 'banner' ? {
            url: settings.image
        } : null;
        
        if (image) {
            message.image = image;
            message.caption = text;
            delete message.text;
        }
    }
    return message;
}
// === FIM DA FUNÇÃO createGroupMessage MODIFICADA ===

async function handleGroupParticipantsUpdate(NazunaSock, inf) {
    // A versão Lite não envia mensagens automáticas de entrada ou saída.
    return;
    /*
    try {
        const from = inf.id || inf.jid || (inf.participants && inf.participants.length > 0 ? inf.participants[0].split('@')[0] + '@s.whatsapp.net' : null);
        
        if (!from) {
            console.error('❌ Erro: ID do grupo não encontrado nos dados do evento.');
            return;
        }

        // Valida se são participantes válidos
        if (!inf.participants || !Array.isArray(inf.participants) || inf.participants.length === 0) {
            console.warn('⚠️ Evento de participantes sem lista válida');
            return;
        }
        
        // Ignora eventos do próprio bot
        const botId = NazunaSock.user.id.split(':')[0];

        inf.participants = inf.participants.map(isValidParticipant).filter(Boolean);

        if (inf.participants.some(p => p && typeof p === 'string' && p.startsWith(botId))) {
            return;
        }
            
        let groupMetadata = await NazunaSock.groupMetadata(from).catch(err => {
            console.error(`❌ Erro ao buscar metadados do grupo ${from}: ${err.message}`);
            return null;
        });
        
        if (!groupMetadata) {
            console.error(`❌ Metadados do grupo ${from} não encontrados.`);
            return;
        }
        
        const groupSettings = await loadGroupSettings(from);
        const globalBlacklist = await loadGlobalBlacklist();
        switch (inf.action) {
            case 'add': {
                const membersToWelcome = [];
                const membersToRemove = [];
                const removalReasons = [];
                for (const participant of inf.participants) {
                    if (globalBlacklist[participant]) {
                        membersToRemove.push(participant);
                        removalReasons.push(`@${participant.split('@')[0]} (blacklist global: ${globalBlacklist[participant].reason})`);
                        continue;
                    }
                    if (groupSettings.blacklist?.[participant]) {
                        membersToRemove.push(participant);
                        removalReasons.push(`@${participant.split('@')[0]} (lista negra do grupo: ${groupSettings.blacklist[participant].reason})`);
                        continue;
                    }
                    if (groupSettings.bemvindo) {
                        membersToWelcome.push(participant);
                    }
                }
                if (membersToRemove.length > 0) {
                    await NazunaSock.groupParticipantsUpdate(from, membersToRemove, 'remove').catch(err => {
                        console.error(`❌ Erro ao remover membros do grupo ${from}: ${err.message}`);
                    });
                    
                    await NazunaSock.sendMessage(from, {
                        text: `🚫 Foram removidos ${membersToRemove.length} membros por regras de moderação:\n- ${removalReasons.join('\n- ')}`,
                        mentions: membersToRemove,
                    }).catch(err => {
                        console.error(`❌ Erro ao enviar notificação de remoção: ${err.message}`);
                    });
                }
                
                if (membersToWelcome.length > 0) {
                    const message = await createGroupMessage(NazunaSock, groupMetadata, membersToWelcome, groupSettings.welcome || {
                        text: groupSettings.textbv
                    });
                    
                    await NazunaSock.sendMessage(from, message).catch(err => {
                        console.error(`❌ Erro ao enviar mensagem de boas-vindas: ${err.message}`);
                    });
                }
                break;
            }
            case 'remove': {
                if (groupSettings.exit?.enabled) {
                    const message = await createGroupMessage(NazunaSock, groupMetadata, inf.participants, groupSettings.exit, false);
                    await NazunaSock.sendMessage(from, message).catch(err => {
                        console.error(`❌ Erro ao enviar mensagem de saída: ${err.message}`);
                    });
                }
                break;
            }
            case 'promote':
            case 'demote': {
                // Notificação X9 (sem bloqueio de ação)
                if (groupSettings.x9 && inf.author) {
                    for (const participant of inf.participants) {
                        const action = inf.action === 'promote' ? 'promovido a ADM' : 'rebaixado de ADM';
                        await NazunaSock.sendMessage(from, {
                            text: `🚨 @${participant.split('@')[0]} foi ${action} por @${inf.author.split('@')[0]}.`,
                            mentions: [participant, inf.author],
                        }).catch(err => {
                            console.error(`❌ Erro ao enviar notificação X9: ${err.message}`);
                        });
                    }
                }
                break;
            }
        }
    } catch (error) {
        console.error(`❌ Erro em handleGroupParticipantsUpdate: ${error.message}\n${error.stack}`);
    }
    */
}

const isValidJid = (str) => /^\d+@s\.whatsapp\.net$/.test(str);
const isValidLid = (str) => /^[a-zA-Z0-9_]+@lid$/.test(str);
const isValidUserId = (str) => isValidJid(str) || isValidLid(str);

/**
 * Validates if a participant object has a valid ID and extracts the ID
 * @param {object|string} participant - The participant object or string to validate
 * @returns {string|boolean} - The participant ID if valid, false otherwise
 */
function isValidParticipant(participant) {
    // If participant is already a string, validate it directly
    if (typeof participant === 'string') {
        if (participant.trim().length === 0) return false;
        return participant;
    }
    
    // If participant is an object with id property
    if (participant && typeof participant === 'object' && participant.hasOwnProperty('id')) {
        const id = participant.id;
        if (id === null || id === undefined || id === '') return false;
        if (typeof id === 'string' && id.trim().length === 0) return false;
        if (id === 0) return false;
        
        return id;
    }
    
    return false;
}

function collectJidsFromJson(obj, jidsSet = new Set()) {
    if (Array.isArray(obj)) {
        obj.forEach(item => collectJidsFromJson(item, jidsSet));
    } else if (obj && typeof obj === 'object') {
        Object.values(obj).forEach(value => collectJidsFromJson(value, jidsSet));
    } else if (typeof obj === 'string' && isValidJid(obj)) {
        jidsSet.add(obj);
    }
    return jidsSet;
}

function replaceJidsInJson(obj, jidToLidMap, orphanJidsSet, replacementsCount = { count: 0 }, removalsCount = { count: 0 }) {
    if (Array.isArray(obj)) {
        obj.forEach((item, index) => {
            const newItem = replaceJidsInJson(item, jidToLidMap, orphanJidsSet, replacementsCount, removalsCount);
            if (newItem !== item) obj[index] = newItem;
        });
    } else if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        Object.keys(obj).forEach(key => {
            const value = obj[key];
            if (typeof value === 'string' && isValidJid(value)) {
                if (jidToLidMap.has(value)) {
                    obj[key] = jidToLidMap.get(value);
                    replacementsCount.count++;
                } else if (orphanJidsSet.has(value)) {
                    delete obj[key];
                    removalsCount.count++;
                }
            } else {
                const newValue = replaceJidsInJson(value, jidToLidMap, orphanJidsSet, replacementsCount, removalsCount);
                if (newValue !== value) obj[key] = newValue;
            }
        });
    } else if (typeof obj === 'string' && isValidJid(obj)) {
        if (jidToLidMap.has(obj)) {
            replacementsCount.count++;
            return jidToLidMap.get(obj);
        } else if (orphanJidsSet.has(obj)) {
            removalsCount.count++;
            return null;
        }
    }
    return obj;
}

async function scanForJids(directory) {
    const uniqueJids = new Set();
    const affectedFiles = new Map();
    const jidFiles = new Map();

    const scanFileContent = async (filePath) => {
        try {
            const content = await fsPromises.readFile(filePath, 'utf-8');
            const jsonObj = JSON.parse(content);
            const fileJids = collectJidsFromJson(jsonObj);
            if (fileJids.size > 0) {
                affectedFiles.set(filePath, Array.from(fileJids));
                fileJids.forEach(jid => uniqueJids.add(jid));
            }
        } catch (parseErr) {
            console.warn(`⚠️ Arquivo ${filePath} não é JSON válido. Usando fallback regex.`);
            const jidPattern = /(\d+@s\.whatsapp\.net)/g;
            const content = await fsPromises.readFile(filePath, 'utf-8');
            let match;
            const fileJids = new Set();
            while ((match = jidPattern.exec(content)) !== null) {
                const jid = match[1];
                uniqueJids.add(jid);
                fileJids.add(jid);
            }
            if (fileJids.size > 0) {
                affectedFiles.set(filePath, Array.from(fileJids));
            }
        }
    };

    const checkAndScanFilename = async (fullPath) => {
        try {
            const basename = path.basename(fullPath, '.json');
            const filenameMatch = basename.match(/(\d+@s\.whatsapp\.net)/);
            if (filenameMatch) {
                const jidFromName = filenameMatch[1];
                if (isValidJid(jidFromName)) {
                    uniqueJids.add(jidFromName);
                    jidFiles.set(jidFromName, fullPath);
                }
            }
            await scanFileContent(fullPath);
        } catch (err) {
            console.error(`Erro ao processar ${fullPath}: ${err.message}`);
        }
    };

    const scanDir = async (dirPath) => {
        try {
            const entries = await fsPromises.readdir(dirPath, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = join(dirPath, entry.name);
                if (entry.isDirectory()) {
                    await scanDir(fullPath);
                } else if (entry.name.endsWith('.json')) {
                    await checkAndScanFilename(fullPath);
                }
            }
        } catch (err) {
            console.error(`Erro ao escanear diretório ${dirPath}: ${err.message}`);
        }
    };

    await scanDir(directory);

    try {
        await scanFileContent(configPath);
        const configBasename = path.basename(configPath, '.json');
        const filenameMatch = configBasename.match(/(\d+@s\.whatsapp\.net)/);
        if (filenameMatch) {
            const jidFromName = filenameMatch[1];
            if (isValidJid(jidFromName)) {
                uniqueJids.add(jidFromName);
                jidFiles.set(jidFromName, configPath);
            }
        }
    } catch (err) {
        console.error(`Erro ao escanear config.json: ${err.message}`);
    }

    return {
        uniqueJids: Array.from(uniqueJids),
        affectedFiles: Array.from(affectedFiles.entries()),
        jidFiles: Array.from(jidFiles.entries())
    };
}

async function replaceJidsInContent(affectedFiles, jidToLidMap, orphanJidsSet) {
    let totalReplacements = 0;
    let totalRemovals = 0;
    const updatedFiles = [];

    for (const [filePath, jids] of affectedFiles) {
        try {
            const content = await fsPromises.readFile(filePath, 'utf-8');
            let jsonObj = JSON.parse(content);
            const replacementsCount = { count: 0 };
            const removalsCount = { count: 0 };
            replaceJidsInJson(jsonObj, jidToLidMap, orphanJidsSet, replacementsCount, removalsCount);
            if (replacementsCount.count > 0 || removalsCount.count > 0) {
                const updatedContent = JSON.stringify(jsonObj, null, 2);
                await fsPromises.writeFile(filePath, updatedContent, 'utf-8');
                totalReplacements += replacementsCount.count;
                totalRemovals += removalsCount.count;
                updatedFiles.push(path.basename(filePath));
            }
        } catch (err) {
            console.error(`Erro ao substituir em ${filePath}: ${err.message}`);
        }
    }

    return { totalReplacements, totalRemovals, updatedFiles };
}

async function handleJidFiles(jidFiles, jidToLidMap, orphanJidsSet) {
    let totalReplacements = 0;
    let totalRemovals = 0;
    const updatedFiles = [];
    const renamedFiles = [];
    const deletedFiles = [];

    for (const [jid, oldPath] of jidFiles) {
        if (orphanJidsSet.has(jid)) {
            try {
                await fsPromises.unlink(oldPath);
                deletedFiles.push(path.basename(oldPath));
                totalRemovals++;
                continue;
            } catch (err) {
                console.error(`Erro ao excluir arquivo órfão ${oldPath}: ${err.message}`);
            }
        }

        const lid = jidToLidMap.get(jid);
        if (!lid) {
            continue;
        }

        try {
            const content = await fsPromises.readFile(oldPath, 'utf-8');
            let jsonObj = JSON.parse(content);
            const replacementsCount = { count: 0 };
            const removalsCount = { count: 0 };
            replaceJidsInJson(jsonObj, jidToLidMap, orphanJidsSet, replacementsCount, removalsCount);
            totalReplacements += replacementsCount.count;
            totalRemovals += removalsCount.count;

            const dir = path.dirname(oldPath);
            const newPath = join(dir, `${lid}.json`);

            try {
                await fsPromises.access(newPath);
                continue;
            } catch {}

            const updatedContent = JSON.stringify(jsonObj, null, 2);
            await fsPromises.writeFile(newPath, updatedContent, 'utf-8');
            await fsPromises.unlink(oldPath);

            updatedFiles.push(path.basename(newPath));
            renamedFiles.push({ old: path.basename(oldPath), new: path.basename(newPath) });

        } catch (err) {
            console.error(`Erro ao processar renomeação de ${oldPath}: ${err.message}`);
        }
    }

    return { totalReplacements, totalRemovals, updatedFiles, renamedFiles, deletedFiles };
}

async function fetchLidWithRetry(NazunaSock, jid, maxRetries = 3) {
    if (!jid || !isValidJid(jid)) {
        console.warn(`⚠️ JID inválido fornecido: ${jid}`);
        return null;
    }
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const result = await NazunaSock.onWhatsApp(jid);
            if (result && result[0] && result[0].lid) {
                return { jid, lid: result[0].lid };
            }
            return null;
        } catch (err) {
            if (attempt === maxRetries) {
                console.warn(`⚠️ Falha ao buscar LID para ${jid} após ${maxRetries} tentativas`);
            }
        }
        if (attempt < maxRetries) {
            await new Promise(resolve => setTimeout(resolve, 100 * attempt));
        }
    }
    return null;
}

async function fetchLidsInBatches(NazunaSock, uniqueJids, batchSize = 5) {
    const lidResults = [];
    const jidToLidMap = new Map();
    let successfulFetches = 0;

    for (let i = 0; i < uniqueJids.length; i += batchSize) {
        const batch = uniqueJids.slice(i, i + batchSize);
        
        const batchPromises = batch.map(jid => fetchLidWithRetry(NazunaSock, jid));
        const batchResults = await Promise.allSettled(batchPromises);
        
        batchResults.forEach((result, index) => {
            if (result.status === 'fulfilled' && result.value) {
                const { jid, lid } = result.value;
                lidResults.push({ jid, lid });
                jidToLidMap.set(jid, lid);
                successfulFetches++;
            }
        });

        if (i + batchSize < uniqueJids.length) {
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }

    return { lidResults, jidToLidMap, successfulFetches };
}

async function updateOwnerLid(NazunaSock) {
    const ownerJid = `${numerodono}@s.whatsapp.net`;
    try {
        const result = await fetchLidWithRetry(NazunaSock, ownerJid);
        if (result) {
            config.lidowner = result.lid;
            await fsPromises.writeFile(configPath, JSON.stringify(config, null, 2), 'utf-8');
        }
    } catch (err) {
        console.error(`❌ Erro ao atualizar LID do dono: ${err.message}`);
    }
}

function buildCommandsReport() {
    return `RELATÓRIO DE COMANDOS — SHANIA YAN LITE
============================================

Prefixo atual: ${prefixo || '/'}
Modo sem prefixo: quando configurado, o comando deve começar diretamente na primeira palavra.
Os comandos abaixo podem ser usados com o prefixo atual. Comandos de grupo precisam ser enviados dentro de grupos.

1. MENUS E STATUS
-----------------
${prefixo}menu — menu principal.
${prefixo}menugrupo ou ${prefixo}grupomenu — menu de gerenciamento de grupos.
${prefixo}moderacao ou ${prefixo}menumod — menu de moderação.
${prefixo}menufig ou ${prefixo}menusticker — menu de figurinhas.
${prefixo}menuseguranca, ${prefixo}menuautorizacao ou ${prefixo}menusubowner — menu de autorização e segurança.
${prefixo}configgrupo — menu de configurações do grupo.
${prefixo}ping — status, versão, tempo ligado, latência e memória.

2. INFORMAÇÕES DO GRUPO — GRUPO
--------------------------------
${prefixo}idgrupo — mostra o ID do grupo.
${prefixo}infogrupo — mostra informações do grupo.
${prefixo}admins — lista os administradores.
${prefixo}linkgrupo — mostra o link de convite; exige que o bot seja administrador.
${prefixo}regras — mostra as regras configuradas.
${prefixo}config ou ${prefixo}configuracao — mostra as configurações atuais do grupo.
${prefixo}tagall — menciona todos os membros; administrador.
${prefixo}hidetag [texto] — menciona todos sem listar; administrador.

3. MODERAÇÃO — ADMINISTRADORES
------------------------------
${prefixo}ban ou ${prefixo}kick @pessoa — remove uma pessoa.
${prefixo}add número — adiciona uma pessoa.
${prefixo}promover ou ${prefixo}promote @pessoa — promove a administrador.
${prefixo}demover ou ${prefixo}demote @pessoa — remove o cargo de administrador.
${prefixo}mute @pessoa — silencia uma pessoa.
${prefixo}desmute @pessoa — remove o silenciamento.
${prefixo}fechar — permite mensagens somente de administradores; o bot precisa ser administrador.
${prefixo}abrir — reabre o grupo; o bot precisa ser administrador.
${prefixo}antilink on/off — ativa ou desativa o bloqueio de links.
${prefixo}antiflood on/off — ativa ou desativa a proteção contra excesso de mensagens.
${prefixo}antispam on/off — ativa ou desativa a proteção contra mensagens repetidas.
${prefixo}setregras texto — salva as regras do grupo.
${prefixo}setprefix símbolo — define um prefixo exclusivo para o grupo.
${prefixo}prefixo com/sem — exige ou dispensa o prefixo neste grupo.
${prefixo}resetgrupo — restaura as configurações do grupo; exige confirmação com “sim”.

4. FIGURINHAS E MÍDIA
---------------------
${prefixo}sticker, ${prefixo}s, ${prefixo}st ou ${prefixo}stk — cria figurinha a partir de imagem ou vídeo.
${prefixo}scs — cria figurinha com som a partir de mídia compatível.
${prefixo}toimg — converte uma figurinha em imagem; responda à figurinha.
${prefixo}rename Autor/Pacote — altera os dados de uma figurinha; responda à figurinha.
${prefixo}play música — busca e envia áudio do YouTube.
${prefixo}fotomenu, ${prefixo}bannermenu ou ${prefixo}setbannermenu — altera a mídia do menu, respondendo à mídia; dono principal.

5. SISTEMA E ATUALIZAÇÕES
-------------------------
${prefixo}reiniciar, ${prefixo}restart ou ${prefixo}reboot — reinicia o bot; dono principal.
${prefixo}atualizar ou ${prefixo}update — consulta a versão disponível; dono principal.
${prefixo}atualizar sim — confirma e instala a atualização; dono principal.
${prefixo}resetinstalacao — restaura as configurações com confirmação, preservando QR Code e autenticação; somente no privado do dono.
${prefixo}avisoupdate, ${prefixo}atualizacaogrupo, ${prefixo}notificacaoatualizacao ou ${prefixo}updateavisos on/off — ativa ou desativa avisos neste grupo; administrador.
${prefixo}avisoupdateglobal, ${prefixo}atualizacaoglobal, ${prefixo}notificacaoatualizacaoglobal ou ${prefixo}updateavisosglobal on/off — ativa ou desativa avisos globalmente; dono principal.
${prefixo}prefixo símbolo ou ${prefixo}prefix símbolo — altera o prefixo global; dono principal.
${prefixo}prefixo com/sem no privado — configura o modo de prefixo no privado; dono principal.

6. AUTORIZAÇÃO E SEGURANÇA
--------------------------
${prefixo}autorizarsub ou ${prefixo}autorizar-sub — inicia autorização de subdono no grupo ou no privado.
Depois, o código mestre deve ser enviado somente no privado do bot.
${prefixo}removersub ou ${prefixo}remover-sub — inicia a remoção do próprio acesso de subdono.
${prefixo}alterarsenha ou ${prefixo}alterarcodigosub — altera o código mestre; somente o dono principal, no privado.

A primeira configuração do código mestre só pode ser feita pelo dono principal.
Cada solicitação de autorização, revogação ou alteração expira em 2 minutos.
O código é aceito somente no privado, não deve ser encaminhado e tem limite de tentativas.
O acesso de subdono permanece até ser removido pelo próprio usuário ou pelo sistema de manutenção.

7. PERMISSÕES E PROTEÇÕES
-------------------------
• Dono principal: controle total, incluindo atualização, reinício, prefixo global e código mestre.
• Subdono: permissões administrativas de grupo conforme as proteções do bot, sem assumir a propriedade principal.
• Administrador: comandos de gerenciamento e moderação do grupo.
• Usuário comum: comandos públicos, menus, ping, mídia e solicitação de autorização.
• Confirmações, limite contra spam, bloqueio de mensagens encaminhadas e verificações de permissão continuam ativos.

Gerado automaticamente na primeira configuração do Shania Yan Lite.
`;
}

async function createCommandsReport() {
    const reportPath = path.join(DATABASE_DIR, 'relatorio.txt');
    await fsPromises.mkdir(DATABASE_DIR, { recursive: true });
    await fsPromises.writeFile(reportPath, buildCommandsReport(), 'utf8');
    return reportPath;
}

async function notifyOwnerAboutFreshInstallation(NazunaSock) {
    const state = await readUpdateState();
    const forceInitialNotice = state.forceInitialNotice === true;
    if (state.installationNoticeSent === true && !forceInitialNotice) return;

    // Instalações antigas já possuem histórico local. Marcar sem enviar evita
    // que uma atualização do código dispare o aviso como se fosse instalação nova.
    if (!forceInitialNotice && (state.currentSha || state.displayVersion || state.repository)) {
        await writeUpdateState({ installationNoticeSent: true }).catch(() => {});
        return;
    }

    const ownerJids = [
        config.lidowner,
        `${numerodono}@s.whatsapp.net`
    ].filter((jid, index, list) => jid && list.indexOf(jid) === index);
    const text = [
        '╭━━━⊱ ℹ️ *CONFIGURAÇÃO INICIAL* ⊰━━━╮',
        '│',
        `│ Olá, *${nomedono || 'dono'}*!`,
        '│',
        '│ Esta instalação está configurada para',
        '│ receber avisos de novas atualizações.',
        '│',
        '│ 🔔 Os avisos começam ativados:',
        '│ • Nos grupos em que o bot participa;',
        '│ • No privado do dono.',
        '│',
        '│ Manter o bot atualizado ajuda a receber',
        '│ correções, melhorias e atualizações de',
        '│ segurança. A decisão de atualizar é sua.',
        '│',
        '│ Grupo: `/avisoupdate off` ou `/avisoupdate on`',
        '│ Global: `/avisoupdateglobal off` ou `/avisoupdateglobal on`',
        '│',
        '│ 📄 Também estou enviando um relatório',
        '│ com o funcionamento de todos os comandos.',
        '│ Recomendo a leitura para conhecer',
        '│ corretamente os recursos e permissões.',
        '│',
        '╰━━━━━━━━━━━━━━━━━━━━╯'
    ].join('\n');
    const reportPath = await createCommandsReport();
    const report = await fsPromises.readFile(reportPath);

    for (const ownerJid of ownerJids) {
        try {
            await NazunaSock.sendMessage(ownerJid, { text });
            await NazunaSock.sendMessage(ownerJid, {
                document: report,
                mimetype: 'text/plain',
                fileName: 'relatorio.txt',
                caption: '📄 Relatório completo de comandos do Shania Yan Lite.'
            });
            await writeUpdateState({ installationNoticeSent: true, forceInitialNotice: false });
            return;
        } catch (error) {
            console.warn(`⚠️ Não foi possível enviar o aviso inicial ao dono (${ownerJid}): ${error.message}`);
        }
    }
}

async function checkForLiteUpdate(NazunaSock) {
    const status = await getVersionStatus();
    if (!status.remoteSha) return;

    const state = await readUpdateState();
    if (state.globalUpdateNotifications === false) return;
    const now = new Date().toISOString();
    if (status.upToDate) {
        await writeUpdateState({
            currentSha: status.localSha || status.remoteSha,
            remoteSha: status.remoteSha,
            lastCheckedAt: now
        }).catch(() => {});
        return;
    }

    const ownerUpdateText = [
        '╭━━━⊱ 🔔 *ATUALIZAÇÃO DISPONÍVEL* ⊰━━━╮',
        '│',
        '│ Uma nova versão da',
        '│ *Shania Yan Lite* foi encontrada.',
        '│',
        `│ Versão atual: *${status.currentVersion}*`,
        `│ Nova versão: *${status.nextVersion}*`,
        '│',
        ...(status.changelog.length ? ['│ 📝 Alterações:', ...status.changelog.map((item) => `│ • ${item}`), '│'] : []),
        '│ Para atualizar:',
        '│ `/atualizar sim`',
        '│',
        '╰━━━━━━━━━━━━━━━━━━━━╯'
    ].join('\n');
    const groupUpdateText = [
        '╭━━━⊱ 🔔 *NOVA ATUALIZAÇÃO* ⊰━━━╮',
        '│',
        '│ Uma nova versão da',
        '│ *Shania Yan Lite* está disponível.',
        '│',
        `│ Versão atual: *${status.currentVersion}*`,
        `│ Nova versão: *${status.nextVersion}*`,
        '│',
        ...(status.changelog.length ? ['│ 📝 Alterações:', ...status.changelog.map((item) => `│ • ${item}`), '│'] : []),
        '│ 👑 O dono pode atualizar com:',
        '│ `/atualizar sim`',
        '│',
        '│ 🔕 Não quer receber este aviso',
        '│ neste grupo?',
        '│ Use: `/avisoupdate off`',
        '│',
        '│ 🔔 Para ativar novamente:',
        '│ `/avisoupdate on`',
        '│',
        '╰━━━━━━━━━━━━━━━━━━━━╯'
    ].join('\n');
    const patch = {
        currentSha: status.localSha,
        remoteSha: status.remoteSha,
        lastCheckedAt: now
    };

    // A mesma versão só pode gerar um aviso ao dono. Um novo SHA gera um novo aviso.
    if (state.lastNotifiedSha !== status.remoteSha) {
        const ownerJids = [
            config.lidowner,
            `${numerodono}@s.whatsapp.net`
        ].filter((jid, index, list) => jid && list.indexOf(jid) === index);
        let ownerNotified = false;
        let lastOwnerError;
        for (const ownerJid of ownerJids) {
            try {
                await NazunaSock.sendMessage(ownerJid, { text: ownerUpdateText });
                ownerNotified = true;
                break;
            } catch (error) {
                lastOwnerError = error;
            }
        }
        if (!ownerNotified) {
            throw lastOwnerError || new Error('Nenhum JID do dono está disponível');
        }
        patch.lastNotifiedSha = status.remoteSha;
    }
    await writeUpdateState(patch);

    // O aviso para grupos é controlado por SHA e por JID. Assim, uma nova
    // checagem pode continuar de onde parou sem repetir mensagens já enviadas.
    const notifiedGroups = state.groupNotificationSha === status.remoteSha
        ? new Set(Array.isArray(state.groupNotificationJids) ? state.groupNotificationJids : [])
        : new Set();
    const participatingGroups = await NazunaSock.groupFetchAllParticipating();
    const groupJids = Object.keys(participatingGroups || {})
        .filter((jid) => jid.endsWith('@g.us'));

    // Evita uma rajada grande de mensagens quando o bot participa de muitos grupos.
    const pendingGroups = groupJids.filter((jid) => !notifiedGroups.has(jid)).slice(0, 10);
    for (const groupJid of pendingGroups) {
        try {
            const groupSettings = await getGroup(groupJid);
            if (!groupSettings.updateNotifications) continue;
            await NazunaSock.sendMessage(groupJid, { text: groupUpdateText });
            notifiedGroups.add(groupJid);
            await new Promise((resolve) => setTimeout(resolve, 1500));
        } catch (error) {
            console.warn(`⚠️ Não foi possível avisar o grupo ${groupJid}: ${error.message}`);
        }
    }

    patch.groupNotificationSha = status.remoteSha;
    patch.groupNotificationJids = [...notifiedGroups];
    await writeUpdateState(patch);
}

const LITE_UPDATE_CHECK_INTERVAL = 60 * 1000;
let liteUpdateCheckInterval = null;
let liteUpdateCheckRunning = false;
let liteUpdateLastErrorAt = 0;

function startLiteUpdateMonitor(NazunaSock) {
    if (liteUpdateCheckInterval) clearInterval(liteUpdateCheckInterval);
    liteUpdateCheckInterval = setInterval(async () => {
        if (liteUpdateCheckRunning) return;
        liteUpdateCheckRunning = true;
        try {
            await checkForLiteUpdate(NazunaSock);
        } catch (error) {
            // Falhas transitórias de rede não devem poluir o terminal a cada minuto.
            const now = Date.now();
            if (now - liteUpdateLastErrorAt >= 10 * 60 * 1000) {
                liteUpdateLastErrorAt = now;
                console.warn(`⚠️ Verificação periódica de atualização indisponível: ${error.message}`);
            }
        } finally {
            liteUpdateCheckRunning = false;
        }
    }, LITE_UPDATE_CHECK_INTERVAL);
}

function stopLiteUpdateMonitor() {
    if (liteUpdateCheckInterval) {
        clearInterval(liteUpdateCheckInterval);
        liteUpdateCheckInterval = null;
    }
    liteUpdateCheckRunning = false;
}

async function performMigration(NazunaSock) {
    let scanResult;
    try {
        scanResult = await scanForJids(DATABASE_DIR);
    } catch (err) {
        console.error(`Erro crítico no scan: ${err.message}`);
        return;
    }

    const { uniqueJids, affectedFiles, jidFiles } = scanResult;

    if (uniqueJids.length === 0) {
        return;
    }
    
    const { jidToLidMap, successfulFetches } = await fetchLidsInBatches(NazunaSock, uniqueJids);
    const orphanJidsSet = new Set(uniqueJids.filter(jid => !jidToLidMap.has(jid)));

    if (jidToLidMap.size === 0) {
        return;
    }

    let totalReplacements = 0;
    let totalRemovals = 0;
    const allUpdatedFiles = [];

    try {
        const renameResult = await handleJidFiles(jidFiles, jidToLidMap, orphanJidsSet);
        totalReplacements += renameResult.totalReplacements;
        totalRemovals += renameResult.totalRemovals;
        allUpdatedFiles.push(...renameResult.updatedFiles);

        const filteredAffected = affectedFiles.filter(([filePath]) => !jidFiles.some(([, jidPath]) => jidPath === filePath));
        const contentResult = await replaceJidsInContent(filteredAffected, jidToLidMap, orphanJidsSet);
        totalReplacements += contentResult.totalReplacements;
        totalRemovals += contentResult.totalRemovals;
        allUpdatedFiles.push(...contentResult.updatedFiles);
    } catch (processErr) {
        console.error(`Erro no processamento de substituições: ${processErr.message}`);
        return;
    }

}

async function createBotSocket(authDir) {
    try {
        await fsPromises.mkdir(path.join(DATABASE_DIR, 'grupos'), { recursive: true });
        await fsPromises.mkdir(authDir, { recursive: true });
        const { state, saveCreds } = await useMultiFileAuthState(authDir);
        const auth = {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, logger)
        };
        // Não use a versão da branch master do GitHub: ela pode ser de outra
        // geração do protocolo e provocar fechamento 428 com este pacote.
        const webVersion = await fetchLatestWaWebVersion({ timeout: 10000 });

        if (!webVersion.isLatest) {
            throw new Error(
                `Não foi possível consultar a versão atual do WhatsApp Web: ${webVersion.error?.message || 'versão indisponível'}`
            );
        }

        const { version } = webVersion;
        console.log(`[WA Web] Usando revisão ${version.join('.')}`);
        groupMetadataCache.flushAll();
        let NazunaSock;
        const cachedGroupMetadata = async (jid) => {
            const cached = groupMetadataCache.get(jid);
            if (cached) return cached;
            try {
                const metadata = await NazunaSock.groupMetadata(jid);
                if (metadata) groupMetadataCache.set(jid, metadata);
                return metadata;
            } catch {
                return undefined;
            }
        };
        NazunaSock = makeWASocket({
            version,
            browser: Browsers.ubuntu('Chrome'),
            markOnlineOnConnect: false,
            syncFullHistory: false,
            connectTimeoutMs: 120000,
            qrTimeout: 180000,
            keepAliveIntervalMs: 30_000,
            msgRetryCounterCache,
            auth,
            cachedGroupMetadata,
            logger
        });

        NazunaSock.ev.on('creds.update', saveCreds);

        NazunaSock.ev.on('groups.update', async (updates) => {
            if (!Array.isArray(updates) || updates.length === 0) return;
            
            // Invalida e recarrega o cache quando os metadados do grupo mudam.
            const updatePromises = updates.map(async (update) => {
                const groupId = update?.id;
                if (!groupId) return;
                groupMetadataCache.del(groupId);
                
                try {
                    const meta = await NazunaSock.groupMetadata(groupId).catch(() => null);
                    if (meta) {
                        groupMetadataCache.set(groupId, meta);
                    }
                } catch (e) {
                    console.error(`❌ Erro ao atualizar metadados do grupo ${groupId}: ${e.message}`);
                }
            });
            
            await Promise.allSettled(updatePromises);
        });

        NazunaSock.ev.on('group-participants.update', async (inf) => {
            if (inf?.id) groupMetadataCache.del(inf.id);
            await handleGroupParticipantsUpdate(NazunaSock, inf);
        });

        let messagesListenerAttached = false;

        const queueErrorHandler = async (item, error) => {
            console.error(`❌ Critical error processing message ${item.id}:`, error);
            
            if (error.message.includes('ENOSPC') || error.message.includes('ENOMEM')) {
                console.error('🚨 Critical system error detected, triggering emergency cleanup...');
                try {
                    await performanceOptimizer.emergencyCleanup();
                } catch (cleanupErr) {
                    console.error('❌ Emergency cleanup failed:', cleanupErr.message);
                }
            }
            
            console.error({
                messageId: item.id,
                errorType: error.constructor.name,
                errorMessage: error.message,
                stack: error.stack,
                messageTimestamp: item.timestamp,
                queueStatus: messageQueue.getStatus()
            });
        };

        messageQueue.setErrorHandler(queueErrorHandler);

        const processMessage = async (info) => {
            if (!info || !info.message || !info.key?.remoteJid) {
                return;
            }
                
            if (info?.WebMessageInfo) {
                return;
            }
            
            // Cache da mensagem para uso posterior no processamento (anti-delete, resumirchat, etc)
            if (messagesCache && info.key?.id && info.key?.remoteJid) {
                // Chave composta: remoteJid_messageId para permitir filtrar por grupo
                const cacheKey = `${info.key.remoteJid}_${info.key.id}`;
                messagesCache.set(cacheKey, info);
            }
            
            // Processa mensagem
            if (typeof indexModule === 'function') {
                await indexModule(NazunaSock, info, null, messagesCache, rentalExpirationManager);
            } else {
                throw new Error('Módulo index.js não é uma função válida. Verifique o arquivo index.js.');
            }
        };

        const attachMessagesListener = () => {
            if (messagesListenerAttached) return;
            messagesListenerAttached = true;

            NazunaSock.ev.on('messages.upsert', async (m) => {
                if (!m.messages || !Array.isArray(m.messages))
                    return;

                // O WhatsApp pode emitir outros tipos de atualização durante a
                // sincronização. O bot só deve responder a mensagens novas,
                // mas não pode ficar sem listener enquanto a conexão inicializa.
                if (m.type !== 'notify') return;

                console.log(`📨 ${m.messages.length} mensagem(ns) recebida(s)`);
                    
                try {
                    const messageProcessingPromises = m.messages.map(info =>
                        messageQueue.add(info, processMessage).catch(err => {
                            console.error(`❌ Falha ao processar mensagem ${info.key?.id}:`, err);
                        })
                    );
                    
                    await Promise.allSettled(messageProcessingPromises);
                    
                } catch (err) {
                    console.error(`❌ Error in message upsert handler: ${err.message}`);
                    
                    if (err.message.includes('ENOSPC') || err.message.includes('ENOMEM')) {
                        console.error('🚨 Critical system error detected, triggering emergency cleanup...');
                        try {
                            await performanceOptimizer.emergencyCleanup();
                        } catch (cleanupErr) {
                            console.error('❌ Emergency cleanup failed:', cleanupErr.message);
                        }
                    }
                }
            });
        };

        // Registre o listener imediatamente. Antes ele só era anexado dentro
        // de connection === 'open', depois de migrações potencialmente longas.
        // Isso fazia o bot conectar, mas ignorar mensagens recebidas nesse
        // intervalo e aparentar estar sem resposta.
        attachMessagesListener();

        let pairingCodeRequested = false;

        NazunaSock.ev.on('connection.update', async (update) => {
            const {
                connection,
                lastDisconnect,
                qr
            } = update;
            if (qr && !NazunaSock.authState.creds.registered) {
                if (codeMode) {
                    if (pairingCodeRequested) return;
                    pairingCodeRequested = true;
                    try {
                        console.log('📱 Insira o número de telefone com código do país, somente dígitos:');
                        let phoneNumber = await ask('--> ');
                        phoneNumber = phoneNumber.replace(/\D/g, '');
                        if (!/^\d{10,15}$/.test(phoneNumber)) {
                            throw new Error('número inválido; use código do país + número, somente dígitos');
                        }
                        const code = await NazunaSock.requestPairingCode(phoneNumber);
                        console.log(`🔑 Código de pareamento: ${code}`);
                        console.log('📲 No WhatsApp: Configurações > Dispositivos conectados > Conectar dispositivo > Conectar com número de telefone.');
                    } catch (pairingError) {
                        pairingCodeRequested = false;
                        console.error(`❌ Erro ao solicitar código de pareamento: ${pairingError.message}`);
                    }
                } else {
                    console.log('🔗 QR Code gerado para autenticação:');
                    qrcode.generate(qr, {
                        small: true
                    }, (qrcodeText) => {
                        console.log(qrcodeText);
                    });
                    console.log('📱 Escaneie o QR code acima com o WhatsApp para autenticar o bot.');
                }
            }
            if (connection === 'open') {
                console.log(`🔄 Conexão aberta. Inicializando sistema de otimização...`);
                
                await initializeOptimizedCaches();

                await updateOwnerLid(NazunaSock);
                await notifyOwnerAboutFreshInstallation(NazunaSock);
                await checkForLiteUpdate(NazunaSock).catch((error) => {
                    console.warn(`⚠️ Verificação de atualização indisponível: ${error.message}`);
                });
                startLiteUpdateMonitor(NazunaSock);
                await performMigration(NazunaSock);
                
                rentalExpirationManager.nazu = NazunaSock;
                await rentalExpirationManager.initialize();
                
                attachMessagesListener();
                startCacheCleanup(); // Inicia o sistema de limpeza de cache

                // Confirma no WhatsApp quando um reinício solicitado por comando terminou.
                const restartNoticePath = path.join(DATABASE_DIR, 'restart-pending.json');
                try {
                    const notice = JSON.parse(await fsPromises.readFile(restartNoticePath, 'utf8'));
                    if (notice?.chatId) {
                        await new Promise(resolve => setTimeout(resolve, 1500));
                        await NazunaSock.sendMessage(notice.chatId, {
                            text: '✅ Bot reiniciado e online!'
                        });
                        await fsPromises.unlink(restartNoticePath);
                        console.log(`✅ Confirmação de reinício enviada para ${notice.chatId}`);
                    }
                } catch (restartNoticeError) {
                    if (restartNoticeError.code !== 'ENOENT') {
                        console.error('⚠️ Não foi possível processar a confirmação de reinício:', restartNoticeError.message);
                    }
                }
                
                // Mensagem automática de inicialização desativada na versão Lite.

                // Inicializa sub-bots automaticamente
                try {
                    const subBotManagerModule = await import('./utils/subBotManager.js');
                    const subBotManager = subBotManagerModule.default ?? subBotManagerModule;
                    console.log('🤖 Verificando sub-bots cadastrados...');
                    setTimeout(async () => {
                        await subBotManager.initializeAllSubBots();
                    }, 5000);
                } catch (error) {
                    console.error('❌ Erro ao inicializar sub-bots:', error.message);
                }
                
                console.log(`✅ Bot ${nomebot} iniciado com sucesso! Prefixo: ${prefixo} | Dono: ${nomedono}`);
                console.log(`📊 Configuração: ${messageQueue.batchSize} lotes de ${messageQueue.messagesPerBatch} mensagens (${messageQueue.batchSize * messageQueue.messagesPerBatch} msgs paralelas)`);
            }
            if (connection === 'close') {
                const reason = new Boom(lastDisconnect?.error)?.output?.statusCode;
                const reasonMessage = {
                    [DisconnectReason.loggedOut]: 'Deslogado do WhatsApp',
                    401: 'Sessão expirada',
                    [DisconnectReason.connectionClosed]: 'Conexão fechada',
                    [DisconnectReason.connectionLost]: 'Conexão perdida',
                    [DisconnectReason.connectionReplaced]: 'Conexão substituída',
                    [DisconnectReason.timedOut]: 'Tempo de conexão esgotado',
                    [DisconnectReason.badSession]: 'Sessão inválida',
                    [DisconnectReason.restartRequired]: 'Reinício necessário',
                } [reason] || 'Motivo desconhecido';
                
                console.log(`❌ Conexão fechada. Código: ${reason} | Motivo: ${reasonMessage}`);

                // Limpa recursos antes de reconectar
                stopLiteUpdateMonitor();
                if (cacheCleanupInterval) {
                    clearInterval(cacheCleanupInterval);
                    cacheCleanupInterval = null;
                }
                
                if (reason === DisconnectReason.badSession || reason === DisconnectReason.loggedOut) {
                    await clearAuthDir();
                    console.log('🔄 Nova autenticação será necessária na próxima inicialização.');
                }
                
                // Delay antes de reconectar baseado no motivo
                let reconnectDelay = 5000;
                if (reason === DisconnectReason.timedOut) {
                    reconnectDelay = 3000; // Reconexão mais rápida para timeout
                } else if (reason === DisconnectReason.connectionLost) {
                    reconnectDelay = 2000; // Reconexão ainda mais rápida para perda de conexão
                } else if (reason === DisconnectReason.loggedOut || reason === DisconnectReason.badSession) {
                    reconnectDelay = 10000; // Delay maior para problemas de autenticação
                }
                
                console.log(`🔄 Aguardando ${reconnectDelay / 1000} segundos antes de reconectar...`);
                setTimeout(() => {
                    reconnectAttempts = 0; // Reset ao reconectar por desconexão normal
                    startNazu();
                }, reconnectDelay); // <--- CORREÇÃO APLICADA AQUI
            }
        });
        return NazunaSock;
    } catch (err) {
        console.error(`❌ Erro ao criar socket do bot: ${err.message}`);
        throw err;
    }
}

let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;
const RECONNECT_DELAY_BASE = 5000; // 5 segundos base

async function startNazu() {
    try {
        reconnectAttempts = 0; // Reset contador ao conectar com sucesso
        console.log('🚀 Iniciando Nazuna...');
        await createBotSocket(AUTH_DIR);
    } catch (err) {
        reconnectAttempts++;
        console.error(`❌ Erro ao iniciar o bot (tentativa ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}): ${err.message}`);
        
        // Se excedeu tentativas, para de tentar
        if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
            console.error(`❌ Máximo de tentativas de reconexão alcançado (${MAX_RECONNECT_ATTEMPTS}). Parando...`);
            process.exit(1);
        }
        
        if (err.message.includes('ENOSPC') || err.message.includes('ENOMEM')) {
            console.log('🧹 Tentando limpeza de emergência...');
            try {
                await performanceOptimizer.emergencyCleanup();
                console.log('✅ Limpeza de emergência concluída');
            } catch (cleanupErr) {
                console.error('❌ Falha na limpeza de emergência:', cleanupErr.message);
            }
        }
        
        // Delay exponencial (backoff) para evitar spam de conexões
        const delay = Math.min(RECONNECT_DELAY_BASE * Math.pow(1.5, reconnectAttempts - 1), 60000);
        console.log(`🔄 Aguardando ${Math.round(delay / 1000)} segundos antes de tentar novamente...`);
        
        setTimeout(() => {
            startNazu();
        }, delay);
    }
}

/**
 * Função unificada para desligamento gracioso
 */
async function gracefulShutdown(signal) {
    const signalName = signal === 'SIGTERM' ? 'SIGTERM' : 'SIGINT';
    console.log(`📡 ${signalName} recebido, parando bot graciosamente...`);
    
    let shutdownTimeout;
    
    // Timeout de segurança para forçar saída após 15 segundos
    shutdownTimeout = setTimeout(() => {
        console.error('⚠️ Timeout de shutdown, forçando saída...');
        process.exit(1);
    }, 15000);
    
    try {
        // Desconecta sub-bots
        try {
            const subBotManagerModule = await import('./utils/subBotManager.js');
            const subBotManager = subBotManagerModule.default ?? subBotManagerModule;
            await subBotManager.disconnectAllSubBots();
            console.log('✅ Sub-bots desconectados');
        } catch (error) {
            console.error('❌ Erro ao desconectar sub-bots:', error.message);
        }
        
        // Limpa recursos
        stopLiteUpdateMonitor();
        if (cacheCleanupInterval) {
            clearInterval(cacheCleanupInterval);
            cacheCleanupInterval = null;
        }
        
        // Finaliza fila de mensagens
        await messageQueue.shutdown();
        console.log('✅ MessageQueue finalizado');
        
        // Finaliza otimizador
        await performanceOptimizer.shutdown();
        console.log('✅ Performance optimizer finalizado');
        
        clearTimeout(shutdownTimeout);
        console.log('✅ Desligamento concluído');
        process.exit(0);
    } catch (error) {
        console.error('❌ Erro durante desligamento:', error.message);
        clearTimeout(shutdownTimeout);
        process.exit(1);
    }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', async (error) => {
    console.error('🚨 Erro não capturado:', error.message);
    
    if (error.message.includes('ENOSPC') || error.message.includes('ENOMEM')) {
        try {
            await performanceOptimizer.emergencyCleanup();
        } catch (cleanupErr) {
            console.error('❌ Falha na limpeza de emergência:', cleanupErr.message);
        }
    }
});

export { rentalExpirationManager, messageQueue };

startNazu();
