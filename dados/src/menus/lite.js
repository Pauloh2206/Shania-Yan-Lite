const box = (title, lines, footer = '') => [
  `╭━━━⊱ ${title} ⊰━━━╮`,
  '│',
  ...lines.map((line) => line === '│' ? '│' : `│ ${line}`),
  '│',
  '╰━━━━━━━━━━━━━━━━━━━━╯',
  footer
].filter(Boolean).join('\n');

const panel = (title, lines) => [
  `┏━━━〔 ${title} 〕`,
  ...lines.map((line) => `┃ ${line}`),
  '┗━━━━━━━━━━━━━━━━━━━━'
].join('\n');

export default async function liteMenu(prefix = '/', botName = 'Shania Yan Lite') {
  const header = [
    '╭────────────────────────╮',
    `│  🌸 *${botName.toUpperCase()}*  │`,
    '│  ─────────────────────  │',
    '│  ✨ Central de funções  │',
    '╰────────────────────────╯'
  ].join('\n');
  return [
    header,
    '',
    panel('👥 GRUPOS', [
      `*${prefix}menugrupo*`,
      '_Informações e ferramentas do grupo_'
    ]),
    '',
    panel('🛡️ MODERAÇÃO', [
      `*${prefix}moderacao*`,
      '_Membros e proteções_'
    ]),
    '',
    panel('🖼️ FIGURINHAS', [
      `*${prefix}menufig*`,
      '_Stickers normais e com som_'
    ]),
    '',
    panel('⚙️ SISTEMA', [
      `*${prefix}configgrupo*`,
      `*${prefix}ping*`,
      `*${prefix}play música*`
    ]),
    '',
    '_Selecione uma categoria para continuar._'
  ].join('\n');
}

export async function groupMenu(prefix = '/') {
  return box('👥 GERENCIAMENTO DE GRUPOS', [
    '*INFORMAÇÕES DO GRUPO*',
    `⚡ *${prefix}ping* — status do bot`,
    `🆔 *${prefix}idgrupo* — ID do grupo`,
    `ℹ️ *${prefix}infogrupo* — dados do grupo`,
    `👑 *${prefix}admins* — lista de administradores`,
    `🔗 *${prefix}linkgrupo* — link de convite`,
    `📜 *${prefix}regras* — regras configuradas`,
    '',
    '*MARCAÇÕES*',
    `📢 *${prefix}tagall* — menciona todos`,
    `🙈 *${prefix}hidetag* — menciona sem listar`,
    '',
    `📊 *${prefix}config* — configurações atuais`
  ], `_${prefix}menu_ para voltar`);
}

export async function moderationMenu(prefix = '/') {
  return box('🛡️ MODERAÇÃO', [
    '*AÇÕES SOBRE MEMBROS*',
    `🚫 *${prefix}ban @pessoa* — remove`,
    `➕ *${prefix}add número* — adiciona`,
    `⬆️ *${prefix}promover @pessoa* — promove`,
    `⬇️ *${prefix}demover @pessoa* — remove admin`,
    `🔇 *${prefix}mute @pessoa* — silencia`,
    `🔊 *${prefix}desmute @pessoa* — libera`,
    '',
    '*CONTROLE DO GRUPO*',
    `🔒 *${prefix}fechar* — somente admins`,
    `🔓 *${prefix}abrir* — todos podem falar`,
    '',
    '*PROTEÇÕES AUTOMÁTICAS*',
    `🔗 *${prefix}antilink on/off*`,
    `🌊 *${prefix}antiflood on/off*`,
    `🛑 *${prefix}antispam on/off*`
  ], '_Responda ou mencione a pessoa para selecionar um membro._');
}

export async function stickerMenu(prefix = '/') {
  return box('🖼️ FIGURINHAS', [
    '*CRIAR FIGURINHAS*',
    `🎨 *${prefix}sticker* — imagem ou vídeo`,
    `✨ *${prefix}s* ou *${prefix}st* — atalhos`,
    `🎵 *${prefix}scs* — figurinha com som`,
    '',
    '*FERRAMENTAS*',
    `🖼️ *${prefix}toimg* — figurinha para imagem`,
    `🏷️ *${prefix}rename Autor/Pacote* — altera dados`
  ], '_Responda à mídia ou figurinha para usar._');
}

export async function configMenu(prefix = '/') {
  return box('⚙️ CONFIGURAÇÃO DO GRUPO', [
    '*CONSULTA E REGRAS*',
    `📊 *${prefix}config* — ver configurações atuais`,
    `📜 *${prefix}setregras texto*`,
    `🔣 *${prefix}setprefix símbolo*`,
    `♻️ *${prefix}resetgrupo*`,
    '',
    '*ATUALIZAÇÃO — SOMENTE DONO*',
    `🔄 *${prefix}atualizar* — verificar`,
    `✅ *${prefix}atualizar sim* — instalar`,
    '',
    '*AVISOS DE ATUALIZAÇÃO*',
    `🔔 *${prefix}avisoupdate on/off* — grupo`,
    `🌐 *${prefix}avisoupdateglobal on/off* — global`,
    '',
    '*APARÊNCIA — SOMENTE DONO*',
    `🖼️ *${prefix}fotomenu* — respondendo à mídia`,
    `🌐 *${prefix}prefixo símbolo* — prefixo global`
  ], '_As configurações de grupo exigem permissão de administrador._');
}
