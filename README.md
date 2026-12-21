# Teyvat Cassino (Mora fictícia)

Site com **cadastro, login, perfil, 9 jogos e banco de dados**. Só existe Mora imaginária:
não há depósito, saque, Pix, cartão nem qualquer pagamento. **Não adicione isso**: transformaria o
projeto em jogo de azar real, que é regulamentado e exige licença.

## Rodar no seu computador
Requer Node.js **22.13 ou mais novo** (baixe a versão LTS em nodejs.org).

**Windows, jeito fácil:** dê dois cliques em `iniciar.bat`. Ele instala tudo na primeira vez e abre o site.
(Se o PowerShell reclamar de "execução de scripts desabilitada", use o `iniciar.bat` ou o Prompt de Comando.)

**Pelo terminal:**

    npm install
    npm start          # abre em http://localhost:3000
    npm test           # teste automático de login e de todos os jogos

## Como funciona
- `server.js`: rotas da API, login (senha com bcrypt, sessão em cookie httpOnly), carteira e rodadas.
- `games.js`: regras e sorteios de **todos** os jogos. O resultado é decidido no servidor com RNG
  criptográfico; o navegador só mostra. Assim ninguém consegue alterar o próprio saldo.
- `db.js`: banco SQLite (módulo `node:sqlite` que já vem com o Node, sem instalar nada extra) (`data/teyvat.db`) com as tabelas `users`, `tx` (extrato de cada jogada),
  `rounds` (rodadas em andamento, como minas, blackjack e crash) e `meta` (cofre global e segredo).
- `public/`: o site (HTML, CSS, JS e imagens).

Rodadas em andamento ficam salvas no banco: se a pessoa fechar a aba no meio de uma partida de
Minas, Blackjack, Crash ou Raspadinha, ela continua de onde parou ao entrar de novo.

## Publicar na internet
Precisa de um serviço que rode Node.js **e tenha disco persistente** (o SQLite é um arquivo).
Em planos gratuitos com disco temporário, o banco é apagado a cada deploy.

**Railway** (simples): crie um projeto a partir do repositório no GitHub, adicione um *Volume*
montado em `/data` e defina as variáveis `NODE_ENV=production` e `DB_PATH=/data/teyvat.db`.
Comando de start: `npm start`.

**Render**: *Web Service*, build `npm install`, start `npm start`, e um *Disk* (plano pago)
montado em `/data` com `DB_PATH=/data/teyvat.db`.

Sempre use HTTPS (as duas plataformas já dão). Mantenha **uma única instância**: SQLite não é
feito para vários servidores ao mesmo tempo. Se o site crescer, o próximo passo é trocar por PostgreSQL.

## Antes de divulgar
- **Imagens**: os personagens e moedas são da HoYoverse. Em site público isso pode gerar pedido de
  remoção; para algo duradouro, use ilustrações próprias ou liberadas.
- **Menores de idade**: o cadastro já exige confirmar 18+ e entender que a Mora é fictícia.
  Não coloque links nem anúncios de casas de apostas reais.
- **LGPD**: você guarda usuário e senha (em hash). Escreva uma política de privacidade simples
  e ofereça um jeito de a pessoa pedir a exclusão da conta.
- **Cofre global**: o cofre de 1 trilhão é um contador do banco; cada recarga o reduz.

## Ideias para evoluir
Missões diárias, ranking semanal, conquistas salvas na conta, mais jogos, painel de administração,
recuperação de senha por e-mail, trocar SQLite por PostgreSQL.

## Futebol
Aba **⚽ Futebol**, com Mora fictícia:
- **Simulados:** times inventados de 8 "ligas" (Brasil, Argentina, Espanha, Itália, Inglaterra, Alemanha,
  Japão, México). A cada ~7 minutos entra uma rodada nova de 6 jogos. As apostas abrem na hora e fecham no
  apito inicial; o jogo "acontece" em ~2,5 minutos, com gols aparecendo ao vivo, e as apostas são pagas
  sozinhas no fim. O resultado é sorteado no servidor.
- **Jogos reais:** agenda e placares vêm da API **football-data.org** (precisa de uma chave gratuita em
  `FOOTBALL_DATA_TOKEN`). A API não fornece odds, então elas são **estimadas por um modelo próprio** com a
  tabela de classificação. Quando o jogo termina na API, as apostas são pagas. Jogo adiado ou cancelado
  devolve o valor.
- **Mercados:** resultado (1X2), mais/menos de 2,5 gols e ambos marcam. Bilhete com até 5 jogos (múltipla).
- A integração com a API real foi testada com dados falsos, não com a API de verdade. Confira no painel da
  football-data.org quais competições seu plano permite e os termos de uso para sites públicos.

## Publicar para outras pessoas jogarem ao mesmo tempo
Com o site no ar, qualquer número de pessoas joga junto: todas usam o mesmo servidor e o mesmo banco.
1. Suba esta pasta para um repositório no GitHub.
2. Em um serviço como Railway, Render ou Fly.io, crie um app a partir do repositório (o `Dockerfile` já está pronto).
3. Crie um **volume/disco persistente** montado em `/data` (é onde fica o banco). Sem isso, os dados somem a cada atualização.
4. Rode **uma única instância** do servidor (SQLite não funciona com várias ao mesmo tempo).
5. Configure as variáveis do `.env.example` no painel do serviço (nunca coloque o `.env` no GitHub).

Para só mostrar para amigos por algumas horas, sem hospedar: deixe o site rodando no seu PC e use um túnel
(por exemplo, o *Cloudflare Tunnel* rápido ou o *ngrok*) para gerar um link público temporário.
Seu PC precisa ficar ligado, e quem tiver o link consegue entrar.
