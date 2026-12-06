const box = (title, lines, footer = '') => [
  `╭━━━⊱ ${title} ⊰━━━╮`,
  '│',
  ...lines.map((line) => `│ ${line}`),
  '│',
  '╰━━━━━━━━━━━━━━━━━━━━╯',
  footer
].filter(Boolean).join('\n');

export default async function liteMenu(prefix = '/', botName = 'Shania Yan Lite') {
  return `${box(`🌸 ${botName.toUpperCase()}`, [
    '✨ *Central de comandos Lite*',
    '│',
    `👥 ${prefix}menugrupo  • gerenciamento`,
    `🛡️ ${prefix}moderacao  • moderação`,
    `🖼️ ${prefix}menufig  • figurinhas`,
    `🎵 ${prefix}play música  • YouTube`,
    `⚙️ ${prefix}configgrupo  • configurações`,
    '',
    `📌 Use ${prefix}menu + categoria para explorar`
  ])}\n\n_Design e banner inspirados no menu original_`;
}

export async function groupMenu(prefix = '/') {
  return box('👥 GERENCIAMENTO DE GRUPOS', [
    '*Informações*',
    `⚡ ${prefix}ping`,
    `🆔 ${prefix}idgrupo`,
    `ℹ️ ${prefix}infogrupo`,
    `👑 ${prefix}admins`,
    `🔗 ${prefix}linkgrupo`,
    `📜 ${prefix}regras`,
    '',
    '*Marcações*',
    `📢 ${prefix}tagall`,
    `🙈 ${prefix}hidetag`
  ], `_${prefix}menu_ para voltar`);
}

export async function moderationMenu(prefix = '/') {
  return box('🛡️ MODERAÇÃO', [
    '*Membros*',
    `🚫 ${prefix}ban @pessoa`,
    `➕ ${prefix}add número`,
    `⬆️ ${prefix}promover @pessoa`,
    `⬇️ ${prefix}demover @pessoa`,
    `🔇 ${prefix}mute @pessoa`,
    `🔊 ${prefix}desmute @pessoa`,
    '',
    '*Grupo*',
    `🔒 ${prefix}fechar`,
    `🔓 ${prefix}abrir`,
    '',
    '*Proteções*',
    `🔗 ${prefix}antilink on/off`,
    `🌊 ${prefix}antiflood on/off`,
    `🛑 ${prefix}antispam on/off`
  ], '_Responda ou mencione a pessoa para selecionar um membro_');
}

export async function stickerMenu(prefix = '/') {
  return box('🖼️ FIGURINHAS', [
    '*Conversão*',
    `🎨 ${prefix}sticker — imagem ou vídeo`,
    `✨ ${prefix}s / ${prefix}st — atalhos`,
    `🎵 ${prefix}scs — figurinha com som`,
    '',
    '*Ferramentas*',
    `🖼️ ${prefix}toimg — sticker para imagem`,
    `🏷️ ${prefix}rename Autor/Pacote`
  ], '_Responda à mídia ou figurinha para usar_');
}

export async function configMenu(prefix = '/') {
  return box('⚙️ CONFIGURAÇÃO DO GRUPO', [
    `📊 ${prefix}config — ver configurações atuais`,
    `📜 ${prefix}setregras texto`,
    `🔣 ${prefix}setprefix símbolo`,
    `🌐 ${prefix}prefixo símbolo — dono`,
    `♻️ ${prefix}resetgrupo`,
    '',
    '*Atualização — somente dono*',
    `🔄 ${prefix}atualizar`,
    `✅ ${prefix}atualizar sim`,
    '',
    '*Avisos neste grupo — administradores*',
    `🔔 ${prefix}avisoupdate on/off`,
    `🌐 ${prefix}avisoupdateglobal on/off — dono`,
    '',
    '*Banner do menu — somente dono*',
    `🖼️ ${prefix}fotomenu (respondendo à mídia)`
  ], '_As configurações de grupo exigem permissão de administrador_');
}
