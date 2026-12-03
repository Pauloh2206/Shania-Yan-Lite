# Shania Yan Lite

Versão Lite da Shania Yan focada em gerenciamento e moderação de grupos. O sistema original de inicialização, QR Code, código de pareamento, autenticação, reconexão e eventos do Baileys foi preservado.

## Requisitos

- Node.js 20 ou superior
- npm 9 ou superior
- WhatsApp para vincular o bot

## Instalação

```bash
git clone https://github.com/Pauloh2206/Shania-Yan-Lite.git
cd Shania-Yan-Lite
npm install
npm start
```

Na primeira execução, o inicializador original cria/configura `dados/src/config.json` e pergunta o método de conexão. Se a sessão em `dados/database/qr-code/` existir, o sistema original reutiliza a autenticação sem perguntar novamente.

## Comandos Lite

Prefixo padrão: `/`.

Os nomes dos comandos não diferenciam maiúsculas de minúsculas e aceitam acentos ou a forma sem acento; por exemplo, `/moderação` e `/moderacao` funcionam da mesma maneira.

- Informações: `menu`, `ping`, `idgrupo`, `infogrupo`, `admins`, `linkgrupo`, `regras`
- Moderação: `ban`, `kick`, `promover`, `demover`, `add`, `mute`, `desmute`, `tagall`, `hidetag`, `fechar`, `abrir`
- Proteções: `antilink`, `antiflood`, `antispam`
- Configuração por grupo: `setregras`, `setprefix`, `resetgrupo`
- Prefixo global — somente dono: `prefixo !` ou `prefix !`
- Áudio do YouTube: `play nome da música` ou `play link`
- Atualização/reinício pelo dono: `atualizar sim`, `update sim`, `reiniciar` ou `restart`
- Avisos de atualização por grupo: `avisoupdate on` ou `avisoupdate off` (administradores)
- Banner do menu: o dono responde a uma imagem, GIF ou vídeo com `fotomenu`

Ações de moderação e configuração exigem administrador do grupo. Para selecionar alguém, mencione a pessoa, responda à mensagem dela ou informe o número com DDI.

## Atualização pelo GitHub

O atualizador original foi preservado e aponta para o repositório Lite. Execute `npm run update`; ele cria backup antes de substituir arquivos.

O dono também pode enviar `atualizar` pelo WhatsApp e confirmar com `atualizar sim`. O processo segue o fluxo original: pausa a fila de mensagens, mostra o progresso no terminal e envia etapas resumidas pelo chat, incluindo backup, download, aplicação e possíveis erros. Ao terminar com sucesso, o launcher reinicia automaticamente o bot usando os arquivos novos. `reiniciar`, `restart` e `reboot` também reiniciam o bot e confirmam quando ele voltar. Comandos inexistentes retornam uma mensagem orientando o uso de `menu`.

O updater compara o SHA do commit local com o SHA da branch `main` no GitHub. Quando já está atualizado, ele encerra sem fazer backup, clone, limpeza ou reinstalação. Enquanto o bot estiver conectado, ele verifica novas versões a cada 1 minuto, sem depender de reinicialização ou reconexão. A verificação faz apenas uma consulta leve ao GitHub; a listagem e o aviso aos grupos só acontecem quando existe uma versão nova. Ao detectar uma atualização, envia um único aviso ao dono e um aviso controlado aos grupos em que participa; cada grupo recebe no máximo uma mensagem por SHA. O estado fica salvo em `dados/database/updateSave.json` para evitar repetições e flood.

Cada grupo controla sua própria preferência no arquivo `dados/database/lite-groups.json`. Administradores podem usar `avisoupdate off` para desativar os avisos somente naquele grupo e `avisoupdate on` para reativá-los. A configuração não é compartilhada com outros grupos da mesma conta.

`setprefix` altera o prefixo somente do grupo atual e exige administrador. `prefixo`/`prefix` altera e salva o prefixo global do bot e exige o dono principal; o comando pode ser usado no grupo ou no privado.

No privado, funcionam `menu`, `ping`, menus, stickers normais, stickers com som, conversão/renomeação de stickers e `atualizar sim`. Comandos de administração e configurações continuam exclusivos de grupos.

Os menus são enviados com o banner salvo em `dados/midias/`. O bot prioriza `menu.mp4`/GIF, enviando a prévia de vídeo em loop como no original, e depois usa uma imagem (`menu.jpg`, `menu.jpeg` ou `menu.png`). Ao abrir o vídeo, o áudio original deve permanecer disponível. Para trocar, responda à mídia desejada com `fotomenu`; também são aceitos os aliases `bannermenu` e `setbannermenu`. A alteração exige o dono principal e vale para os menus principal, grupo, moderação, figurinhas e configuração.

O comando `play` usa o mesmo sistema do bot original: pesquisa com `yt-search` e baixa o áudio com `yt-dlp` e `ffmpeg`. No Termux, instale com `pkg install python ffmpeg && pip install -U yt-dlp`. O comando funciona em grupos e no privado.

O arquivo de aluguel é criado automaticamente quando necessário. A ausência inicial de `dados/database/dono/alugueis.json` não deve mais gerar erros durante a atualização ou a inicialização.

A mensagem automática enviada ao dono ao conectar está desativada nesta versão.

## Desenvolvimento

```bash
npm run dev
```

O núcleo Lite fica em `dados/src/index.js`. O arquivo `dados/src/connect.js` e o inicializador `dados/src/.scripts/start.js` permanecem baseados na versão original para não alterar o fluxo de conexão.

## Sessão e dados locais

- Sessão WhatsApp: `dados/database/qr-code/`
- Configuração: `dados/src/config.json`
- Configurações Lite dos grupos: `dados/database/lite-groups.json`

Não publique a sessão ou o arquivo de configuração. Para trocar a conta conectada, remova somente `dados/database/qr-code/` e execute `npm start`.

## Aviso

Use o bot somente em grupos autorizados. O projeto depende das regras e da disponibilidade do WhatsApp.
