# Conferente Pro — versão web (PWA)

A aplicação web roda no navegador e pode ser instalada na tela inicial. Ela é independente do projeto Android, que permanece na raiz do repositório.

## Desenvolvimento e deploy
- Node.js 20 ou superior, sem dependências externas.
- `npm test` para validações; `npm run build` gera `dist/`.
- Cloudflare Pages: branch de produção `main`, diretório raiz `web`, build `npm test && npm run build`, saída `dist`, sem variáveis secretas.
- O service worker gerado recebe uma versão baseada nos arquivos, atualiza o cache a cada nova publicação e permite uso offline depois do primeiro carregamento. Em caso de formulário aberto, não recarrega até o fechamento.
- Não é necessário reinstalar o app para atualizações: abra-o conectado à internet.

## Dados e limites
- Os registros ficam no armazenamento local do navegador. Não são encaminhados a um servidor, não sincronizam entre aparelhos e não migraram automaticamente do SQLite do Android. Não exclua a instalação Android caso tenha informações nela.
- Exportação e importação por JSON estão disponíveis em Ajustes. Importação mescla registros pelo identificador e pela atualização mais recente.
- Alertas de atraso são exibidos no painel e podem gerar notificações ao abrir/retomar a aplicação, com permissão do navegador. Não há agendamento confiável de notificações quando a aplicação está fechada.
- Para uso individual em um dispositivo de confiança; não há login remoto ou banco em nuvem. O endereço público hospeda apenas a interface e código, não os registros de outros dispositivos.
