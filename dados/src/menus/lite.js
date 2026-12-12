const categoryMenu = (icon, title, lines, footer = '') => [
  `🌸 *${icon} ${title}*`,
  '_Central de comandos_',
  '',
  ...lines,
  ...(footer ? ['', footer] : [])
].join('\n');

export default async function liteMenu(prefix = '/', botName = 'Shania Yan Lite') {
  return [
    `🌸 *${botName.toUpperCase()}*`,
    '_Central de comandos_',
    '',
    `👥 *GRUPOS*  ·  *${prefix}menugrupo*`,
    'Informações e ferramentas',
    '',
    `🛡️ *MODERAÇÃO*  ·  *${prefix}moderacao*`,
    'Membros e proteções',
    '',
    `🖼️ *FIGURINHAS*  ·  *${prefix}menufig*`,
    'Stickers normais e com som',
    '',
    `👑 *DONO*  ·  *${prefix}menudono*`,
    'Comandos exclusivos do dono',
    '',
    `🛡️ *SUBDONO*  ·  *${prefix}menusubdono*`,
    'Administração de grupos autorizada',
    '',
    `⚙️ *SISTEMA*  ·  *${prefix}configgrupo*`,
    'Configurações, atualização e manutenção',
    '',
    `🧰 *UTILIDADES*  ·  *${prefix}menuutilidade*`,
    'Ferramentas rápidas e futuras utilidades',
    '',
    '_Use o comando da categoria desejada._'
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
    `🛡️ *${prefix}addmod @pessoa* — moderador Lite`,
    `👥 *${prefix}listmods* — listar moderadores Lite`,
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
    `🎵 *${prefix}scs* — figurinha com som (dono/subdono)`,
    '',
    '*FERRAMENTAS*',
    `🖼️ *${prefix}toimg* — figurinha para imagem`,
    `🏷️ *${prefix}rename Autor/Pacote* — altera dados`
  ], '_Responda à mídia ou figurinha para usar._');
}

export async function donoMenu(prefix = '/') {
  return categoryMenu('👑', 'DONO', [
    '*DONO E SUBDONOS*',
    `🔐 *${prefix}autorizarsub* — solicitar autorização de subdono`,
    `🚪 *${prefix}removersub* — solicitar remoção do próprio acesso`,
    `🎵 *${prefix}play música* — disponível ao dono/subdono`,
    `🎵 *${prefix}scs* — figurinha com som`,
    '',
    '*SOMENTE DONO PRINCIPAL*',
    `➕ *${prefix}addsubdono @pessoa* — adicionar subdono`,
    `📋 *${prefix}listsubdonos* — listar com numeração`,
    `➖ *${prefix}remsubdono número* — remover pela lista`,
    `🔑 *${prefix}gerarchavesub* — gerar chave de uso único`,
    `📘 *${prefix}ajudachavesub* — tutorial rápido`,
    `⚙️ *${prefix}permissao comando on/off* — delegar comandos compatíveis`,
    `🛠️ *${prefix}alterarsenha* — alterar o código mestre`,
    `🧹 *${prefix}limpardb* — remover registros obsoletos`,
    `🔄 *${prefix}atualizar* — verificar atualização`,
    `♻️ *${prefix}resetinstalacao* — resetar sem apagar o QR Code`,
    `🔔 *${prefix}avisoupdateglobal on/off* — avisos globais`,
    `🌐 *${prefix}prefixo símbolo* — prefixo global`,
    `🖼️ *${prefix}fotomenu* — alterar banner do menu`,
    `🔁 *${prefix}reiniciar* — reiniciar o bot`
  ], '_Subdonos podem administrar grupos. Manutenção do bot, subdonos e permissões continuam exclusivas do dono._');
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
    `👑 Comandos exclusivos: ${prefix}menudono`
  ], '_As configurações de grupo exigem permissão de administrador._');
}

export async function utilityMenu(prefix = '/') {
  return categoryMenu('🧰', 'UTILIDADES', [
    '*FERRAMENTAS RÁPIDAS*',
    `🏓 *${prefix}ping* — status do bot`,
    `🎵 *${prefix}play música* — áudio do YouTube (dono/subdono)`,
    '',
    '*Play e SCS são exclusivos do dono e dos subdonos autorizados.*'
  ], `_${prefix}menu para voltar_`);
}

export async function subownerMenu(prefix = '/') {
  return categoryMenu('🛡️', 'SUBDONO', [
    '*ADMINISTRAÇÃO DE MEMBROS*',
    `🚫 *${prefix}ban @pessoa* — remover e bloquear`,
    `➕ *${prefix}add número* — adicionar membro`,
    `⬆️ *${prefix}promover @pessoa* · ⬇️ *${prefix}demover @pessoa*`,
    `🔇 *${prefix}mute @pessoa* · 🔊 *${prefix}unmute @pessoa*`,
    `⚠️ *${prefix}adv @pessoa motivo* · 📋 *${prefix}listadv*`,
    `🚫 *${prefix}addblacklist @pessoa* · ✅ *${prefix}addwhitelist @pessoa*`,
    `🛡️ *${prefix}addmod @pessoa* · 👥 *${prefix}listmods*`,
    '',
    '*CONFIGURAÇÃO DO GRUPO*',
    `🔒 *${prefix}fechar* · 🔓 *${prefix}abrir* · 👮 *${prefix}onlyadm*`,
    `📜 *${prefix}setregras texto* · ➕ *${prefix}addregra texto*`,
    `🏷️ *${prefix}setname nome* · 📄 *${prefix}setdesc texto*`,
    `🔣 *${prefix}setprefix símbolo* · 🔗 *${prefix}linkgrupo*`,
    `👋 *${prefix}bemvindo on/off* · 🚪 *${prefix}saida on/off*`,
    '',
    '*PROTEÇÕES E DIVULGAÇÃO*',
    `🔗 *${prefix}antilink on/off* · 🌊 *${prefix}antiflood on/off*`,
    `🛑 *${prefix}antispam on/off* · 📄 *${prefix}antidoc on/off*`,
    `🔘 *${prefix}antibtn on/off* · 🖼️ *${prefix}antifig on/off*`,
    `📏 *${prefix}limitmessage número* · *${prefix}minmessage número*`,
    `🤝 *${prefix}addparceria nome | link* · 📣 *${prefix}divulgar*`,
    '',
    '*Use /menudono apenas para funções exclusivas do dono principal.*'
  ], '_O subdono pode administrar grupos, mas não gerenciar o bot, subdonos ou permissões globais._');
}
