const categoryMenu = (icon, title, lines, footer = '') => [
  `┌─ ${icon} *${title}*`,
  '│',
  ...lines.map((line) => line ? `│ ${line}` : '│'),
  `└─ ${footer || '_Use /menu para voltar._'}`
].join('\n');

export default async function liteMenu(prefix = '/', botName = 'Shania Yan Lite', greeting = '') {
  return [
    `🌸 *${botName.toUpperCase()}*`,
    '╭━━━〔 👋 *BOAS-VINDAS* 〕━━━╮',
    `│ ${greeting}`,
    '╰━━━━━━━━━━━━━━━━━━━━━━╯',
    '',
    '┌─ 📂 *MENU PRINCIPAL*',
    '│',
    `│ 👥 *GRUPOS*`,
    `│    ${prefix}menugrupo`,
    '│',
    `│ 🛡️ *MODERAÇÃO*`,
    `│    ${prefix}moderacao`,
    '│',
    `│ 🖼️ *FIGURINHAS*`,
    `│    ${prefix}menufig`,
    '│',
    `│ 💎 *PREMIUM*`,
    `│    ${prefix}menupremium`,
    '│',
    `│ ⚙️ *SISTEMA*`,
    `│    ${prefix}configgrupo`,
    '│',
    `│ 🧰 *UTILIDADES*`,
    `│    ${prefix}menuutilidade`,
    '│',
    `│ 👑 *DONO*`,
    `│    ${prefix}menudono`,
    '│',
    '└─ _Use o comando da categoria desejada._',
    '',
  ].join('\n');
}

export async function groupMenu(prefix = '/') {
  return categoryMenu('👥', 'GRUPOS', [
    '*INFORMAÇÕES DO GRUPO*',
    `⚡ *${prefix}ping* — status do bot`,
    `🆔 *${prefix}idgrupo* — ID do grupo`,
    `ℹ️ *${prefix}infogrupo* — dados do grupo`,
    `👑 *${prefix}admins* — lista de administradores`,
    `🔗 *${prefix}linkgrupo* — link de convite (aliases: linkgroup, linkgp)`,
    `📜 *${prefix}regras* — regras configuradas`,
    `📝 *${prefix}setregras texto* — definir regras`,
    `➕ *${prefix}addregra texto* — adicionar regra (alias: addrule)`,
    `➖ *${prefix}delregra número* — remover regra (alias: delrule)`,
    `🏷️ *${prefix}setname nome* — alterar nome`,
    `📄 *${prefix}setdesc texto* — alterar descrição`,
    `🤝 *${prefix}parcerias* — listar parcerias`,
    `📣 *${prefix}divulgar* — divulgar parcerias`,
    `➕ *${prefix}addparceria nome | link* — cadastrar parceria`,
    `➖ *${prefix}delparceria nome* — remover parceria`,
    '',
    '*MARCAÇÕES*',
    `📢 *${prefix}tagall* — menciona todos (aliases: marcar, mark)`,
    `🙈 *${prefix}hidetag* — menciona sem listar (alias: totag)`,
    '',
    '*CONTROLE DO GRUPO*',
    `🔒 *${prefix}fechar* — somente admins (aliases: fechargp, closegp)`,
    `🔓 *${prefix}abrir* — todos podem falar (aliases: abrirgp, opengp)`,
    `⚙️ *${prefix}group abrir/fechar* — alternar modo do grupo (alias: grupo)`,
    `👮 *${prefix}onlyadm* — somente administradores (alias: soadm)`,
    '',
    `📊 *${prefix}config* — configurações atuais`
  ], `_${prefix}menu_ para voltar`);
}

export async function moderationMenu(prefix = '/') {
  return categoryMenu('🛡️', 'MODERAÇÃO', [
    '*AÇÕES SOBRE MEMBROS*',
    `🚫 *${prefix}ban @pessoa* — remove (aliases: banir, kick, expulsar)`,
    `➕ *${prefix}add número* — adiciona`,
    `⬆️ *${prefix}promover @pessoa* — promove`,
    `⬇️ *${prefix}demover @pessoa* — remove admin (alias: rebaixar)`,
    `🔇 *${prefix}mute @pessoa* — silencia (alias: mutar)`,
    `🔊 *${prefix}desmute* — libera (alias: desmutar)`,
    `🔊 *${prefix}unmute* — libera o usuário`,
    `⚠️ *${prefix}adv @pessoa motivo* — advertir (alias: advertir)`,
    `📋 *${prefix}listadv* — listar advertências`,
    `➖ *${prefix}rmadv @pessoa* — remover advertência (alias: removeradv)`,
    `🚫 *${prefix}addblacklist @pessoa* — banimento persistente`,
    `📋 *${prefix}listblacklist* — listar bloqueados`,
    `✅ *${prefix}addwhitelist @pessoa* — permitir exceção`,
    `📋 *${prefix}wllist* — listar exceções`,
    `🧹 *${prefix}clean* — limpar o chat (alias: limpar)`,
    '',
    '*CONTROLE DO GRUPO*',
    `🔒 *${prefix}fechar* — somente admins`,
    `🔓 *${prefix}abrir* — todos podem falar`,
    '',
    '*PROTEÇÕES AUTOMÁTICAS*',
    `🔗 *${prefix}antilink on/off* — também aceita antilinkgp`,
    `🌊 *${prefix}antiflood on/off*`,
    `🛑 *${prefix}antispam on/off* — também aceita antispamcmd`,
    `🔘 *${prefix}antibtn on/off* (antibotao) · 📄 *${prefix}antidoc on/off*`,
    `🖼️ *${prefix}antifig on/off* · 📍 *${prefix}antiloc on/off* · 📡 *${prefix}antistatus on/off*`,
    `📏 *${prefix}limitmessage número* · *${prefix}minmessage número*`,
    '⚠️ Link, flood e spam contam como advertências; 3 removem o usuário.'
  ], '_Responda ou mencione a pessoa para selecionar um membro._');
}

export async function stickerMenu(prefix = '/') {
  return categoryMenu('🖼️', 'FIGURINHAS', [
    '*CRIAR FIGURINHAS*',
    `🎨 *${prefix}sticker* — imagem ou vídeo`,
    `✨ *${prefix}s* ou *${prefix}st* — atalhos`,
    `💬 *${prefix}qc texto* — figurinha de citação (ou responda uma mensagem)`,
    `🎵 *${prefix}scs* — figurinha com som (Premium)`,
    '',
    '*FERRAMENTAS*',
    `🖼️ *${prefix}toimg* — figurinha para imagem`,
    `🏷️ *${prefix}rename Autor/Pacote* — altera dados`
  ], '_Responda à mídia ou figurinha para usar._');
}

export async function donoMenu(prefix = '/') {
  return categoryMenu('👑', 'DONO', [
    '*MANUTENÇÃO E CONTROLE*',
    `🧹 *${prefix}limpardb* — limpar registros obsoletos`,
    `🔄 *${prefix}atualizar* — verificar atualização`,
    `♻️ *${prefix}resetinstalacao* — resetar instalação`,
    `🔔 *${prefix}avisoupdateglobal on/off* — avisos globais`,
    `🌐 *${prefix}prefixo símbolo* — prefixo global`,
    `🖼️ *${prefix}fotomenu* — alterar banner do menu`,
    `🔁 *${prefix}reiniciar* — reiniciar o bot`,
    '',
    `💎 *${prefix}menupremium* — gerenciar usuários e comandos Premium`
  ], '_Comandos de gerenciamento Premium continuam exclusivos do dono principal._');
}

export async function premiumMenu(prefix = '/', owner = false) {
  let commands = [];
  let users = [];
  try {
    const { getPremiumCommands, getPremiumUsers } = await import('../utils/premiumStore.js');
    commands = await getPremiumCommands();
    users = await getPremiumUsers();
  } catch {}
  const formatUserNumber = (entry) => {
    const identifiers = [entry?.jid, ...(Array.isArray(entry?.aliases) ? entry.aliases : [])].filter(Boolean);
    const phone = identifiers
      .map((jid) => String(jid).trim().toLowerCase().replace(/:\d+(?=@)/, ''))
      .find((jid) => /@(s\.whatsapp\.net|c\.us)$/.test(jid));
    if (phone) return phone.replace(/@(s\.whatsapp\.net|c\.us)$/, '');
    return String(entry?.jid || '').toLowerCase().endsWith('@lid')
      ? 'Número não disponível (LID)'
      : String(entry?.jid || 'Não disponível');
  };
  const lines = [
    '*COMANDOS PREMIUM*',
    ...(commands.length ? commands.map((command) => `💎 *${prefix}${command}*`) : ['Nenhum comando Premium cadastrado.']),
    '',
    `*USUÁRIOS PREMIUM* — ${users.length}`,
    ...(owner && users.length ? users.map((entry, index) => `${index + 1}. ${entry.name || 'Sem nome'}\n│    📱 ${formatUserNumber(entry)}`) : []),
    '',
    '_Usuários Premium podem executar os comandos acima._'
  ];
  if (owner) lines.push('', '*GERENCIAMENTO — DONO*', `➕ *${prefix}addpremium @pessoa*`, `➖ *${prefix}delpremium @pessoa ou número da lista*`, `🧹 *${prefix}delpremium all* — remover todos os usuários`, `📋 *${prefix}listpremium*`, `➕ *${prefix}addpremiumcmd comando*`, `➖ *${prefix}delpremiumcmd comando*`, `📋 *${prefix}listpremiumcmd*`);
  return categoryMenu('💎', 'PREMIUM', lines, `_${prefix}menu para voltar_`);
}

export async function configMenu(prefix = '/') {
  return categoryMenu('⚙️', 'SISTEMA', [
    '*CONSULTA E REGRAS*',
    `📊 *${prefix}config* — ver configurações atuais`,
    `📜 *${prefix}setregras texto*`,
    `👋 *${prefix}bemvindo on/off* — entrada no grupo (aliases: welcome, bv)`,
    `📝 *${prefix}welcomemsg texto* — texto de entrada (alias: textbv)`,
    `📝 *${prefix}legendabv texto* — alias do texto de entrada`,
    `🖼️ *${prefix}fotobv* — salvar mídia de entrada`,
    `🗑️ *${prefix}delfotobv* — remover mídia de entrada`,
    `🚪 *${prefix}saida on/off* — saída do grupo`,
    `📝 *${prefix}exitmsg texto* — texto de saída (alias: textsaiu)`,
    `📝 *${prefix}legendasaiu texto* — alias do texto de saída`,
    `⚙️ *${prefix}configsaida* — consultar saída`,
    `🖼️ *${prefix}fotosaida* — salvar mídia de saída (aliases: fotosaiu, imgsaiu)`,
    `🗑️ *${prefix}delfotosaiu* — remover mídia de saída`,
    `🔣 *${prefix}setprefix símbolo*`,
    `🗣️ *${prefix}prefixo com/sem* — modo de comando`,
    `♻️ *${prefix}resetgrupo*`,
    '',
    '*AVISOS DE ATUALIZAÇÃO*',
    `🔔 *${prefix}avisoupdate on/off* — grupo`,
    '',
    `👑 Comandos exclusivos: ${prefix}menudono`,
    `💎 Premium: ${prefix}menupremium`
  ], '_As configurações de grupo exigem permissão de administrador._');
}

export async function utilityMenu(prefix = '/') {
  return categoryMenu('🧰', 'UTILIDADES', [
    '*FERRAMENTAS RÁPIDAS*',
    `🏓 *${prefix}ping* — status rápido do bot`,
    `📊 *${prefix}status* — diagnóstico detalhado (dono)`,
    `📖 *${prefix}ajuda [comando]* — manual e exemplos`,
    `🎵 *${prefix}play música* — áudio do YouTube (Premium)`,
    '',
    '*Play e SCS são comandos Premium configuráveis pelo dono.*'
  ], `_${prefix}menu para voltar_`);
}
