export default async function liteMenu(prefix = '/', botName = 'Shania Yan Lite') {
  return `🌸 *${botName.toUpperCase()}*

╭─ *MENU PRINCIPAL*
│
│ 👥 *Gerenciamento de grupos*
│    ${prefix}menugrupo
│
│ 🛡️ *Moderação*
│    ${prefix}moderacao
│
│ 🖼️ *Figurinhas*
│    ${prefix}menufig
│
│ ⚙️ *Configuração*
│    ${prefix}configgrupo
╰──────────────

_Use ${prefix}menu + categoria_`;
}
export async function groupMenu(prefix = '/') { return `╭━━━⊱ 👥 *GRUPOS* ⊰━━━╮\n│\n│ ${prefix}ping  ${prefix}idgrupo\n│ ${prefix}infogrupo  ${prefix}admins\n│ ${prefix}linkgrupo  ${prefix}regras\n│ ${prefix}tagall  ${prefix}hidetag\n│\n╰━━━━━━━━━━━━━━━━━━━━╯`; }
export async function moderationMenu(prefix = '/') { return `╭━━━⊱ 🛡️ *MODERAÇÃO* ⊰━━━╮\n│\n│ ${prefix}ban  ${prefix}promover  ${prefix}demover\n│ ${prefix}add  ${prefix}mute  ${prefix}desmute\n│ ${prefix}fechar  ${prefix}abrir\n│ ${prefix}antilink on/off\n│ ${prefix}antiflood on/off\n│ ${prefix}antispam on/off\n│\n╰━━━━━━━━━━━━━━━━━━━━╯`; }
export async function stickerMenu(prefix = '/') { return `╭━━━⊱ 🖼️ *FIGURINHAS* ⊰━━━╮\n│\n│ ${prefix}sticker — imagem ou vídeo\n│ ${prefix}s / ${prefix}st — atalhos\n│ ${prefix}scs — figurinha com som\n│ ${prefix}toimg — sticker para imagem\n│ ${prefix}rename — renomear sticker\n│\n╰━━━━━━━━━━━━━━━━━━━━╯`; }
export async function configMenu(prefix = '/') { return `╭━━━⊱ ⚙️ *CONFIGURAÇÃO* ⊰━━━╮\n│\n│ ${prefix}setregras texto\n│ ${prefix}setprefix símbolo\n│ ${prefix}resetgrupo\n│\n╰━━━━━━━━━━━━━━━━━━━━╯`; }
