# Fox Prime — Sistema de Gestão de Empréstimos

Plataforma para controle de clientes, empréstimos, parcelas, pagamentos e inadimplência.

## Stack

- **Backend:** Node.js + Express + TypeScript + Prisma (MySQL)
- **Frontend:** React + Vite + TypeScript + Tailwind CSS v4 + React Router + Recharts
- **Autenticação:** JWT + bcrypt, permissões por papel (ADMIN / OPERADOR), sessão revalidada a cada requisição
- **Alertas automáticos:** job agendado (`node-cron`) que verifica vencimentos e dispara notificações
- **Relatórios:** exportação em PDF (pdfkit) e Excel (exceljs) — empréstimos, inadimplência, financeiro por período, extrato de cliente e clientes por classificação
- **Testes:** Vitest (unitários — cálculo financeiro, classificação de cliente, geração de PDF/Excel)
- **Segurança:** rate limiting no login, headers via helmet, upload com allowlist de tipo de arquivo, CORS restrito por domínio, e criptografia em repouso dos dados sensíveis do cliente (ver seção própria abaixo)
- **Docker:** `docker-compose.yml` na raiz sobe banco (MySQL), API e frontend (Nginx), cada um no seu container (ver "Como rodar" → item 4)

## Estrutura

```
docker-compose.yml         # orquestra banco + backend + frontend
.env.example                # variáveis do docker-compose (raiz)
backend/
  Dockerfile                # build multi-stage + usuário sem privilégio
  docker-entrypoint.sh      # aplica migrations e sobe o servidor
  prisma/schema.prisma      # modelo de dados (Cliente, Emprestimo, Parcela, Pagamento, Notificacao...)
  src/
    config/                 # variáveis de ambiente validadas (env.ts), cliente Prisma
    controllers/            # regras de cada recurso (cliente, emprestimo, parcela, pagamento, relatorio...)
    routes/                 # definição das rotas REST
    services/                # cálculo financeiro, notificações, auditoria, criptografia de cliente,
                             # classificação bom/ruim, exportação de relatórios (PDF/Excel)
    jobs/                   # verificação automática de vencimentos
    middlewares/            # autenticação, permissões, upload, rate limit, erros
    utils/                  # jwt, criptografia (AES-256-GCM + HMAC), validação de CPF
    **/*.test.ts             # testes unitários (Vitest), ao lado do arquivo que testam
frontend/
  Dockerfile                # build Vite + runtime Nginx
  nginx.conf                 # fallback de SPA + headers de segurança
  src/
    pages/                  # Dashboard, Clientes, Empréstimos, Pacotes, Liberação,
                             # Inadimplência, Clientes bons/ruins (classificação), Notificações,
                             # Usuários e Relatórios (essas duas: só ADMIN)
    components/             # Layout (sidebar + header), PageHeader, Tabs, StatusBadge,
                             # ClassificacaoBadge, ClienteSearchSelect (busca de cliente por
                             # nome, com autocomplete), ProtectedRoute, icons (SVG internos)
    context/                # AuthContext (sessão do usuário)
    lib/                    # cliente da API (inclui download autenticado de arquivo), formatação
```

### Sistema visual

Sidebar escura + header com busca global (por nome/CPF/telefone, atalho pra tela de Clientes) e barra de título por página. A paleta fica centralizada em `frontend/src/index.css` (tokens `--color-sidebar-*`) — quando a logo definitiva da empresa chegar, é só trocar esses valores, sem mexer em componente nenhum. Ícones são SVGs desenhados internamente (`components/icons.tsx`), sem dependência externa.

O cadastro de cliente é um modal com abas (Dados / Endereço / Documentos / Informações adicionais) — dá pra anexar os documentos do cliente já na hora do cadastro, ou depois pela página do cliente.

## Como rodar

### 1. Banco de dados

Crie um banco MySQL vazio (local ou em nuvem) e anote a connection string.

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env
```

Preencha o `.env`:

- `DATABASE_URL` — sua connection string MySQL.
- `JWT_SECRET` — gere com `openssl rand -hex 32`.
- `ENCRYPTION_KEY` e `HASH_KEY` — gere **dois valores diferentes** com `openssl rand -hex 32` cada. Guarde-os como guardaria uma senha de banco (cofre de segredos, nunca no git) — **se forem perdidos ou trocados depois de já existirem dados, os campos cifrados (CPF, e-mail, telefone, endereço...) não poderão mais ser lidos.**
- `CORS_ORIGIN` — domínio do frontend em produção (em dev, o padrão `http://localhost:5173` já funciona).

```bash
npx prisma migrate dev --name init   # cria as tabelas
npm run seed                         # cria o usuário admin inicial
npm run dev                          # sobe a API em http://localhost:3333
```

> Se você já tinha o banco criado antes dos campos de tipo de contrato, pacotes de empréstimo e classificação de cliente (ver "Regras de negócio" abaixo), rode `npx prisma migrate dev --name tipos_pacotes_classificacao` para aplicar essas colunas/tabela novas.
>
> Se você já tinha o banco criado antes do fluxo de liberação com comprovante obrigatório (pacote passou a ser obrigatório no empréstimo, novo tipo de documento `COMPROVANTE_LIBERACAO`, `Documento` ganhou vínculo opcional com `Emprestimo`, e `PacoteEmprestimo` ganhou `horaLimitePagamento`), rode `npx prisma migrate dev --name pacote_obrigatorio_liberacao_comprovante`. Empréstimos e pacotes já cadastrados **não são afetados retroativamente**: o novo padrão "nasce pendente de liberação" só vale para empréstimos criados depois da migration, e pacotes existentes recebem `horaLimitePagamento = "18:00"` automaticamente (dá pra ajustar depois em `/pacotes`).

O `npm run seed` cria `admin@foxprime.com` (ou o e-mail definido em `ADMIN_SEED_EMAIL`) com uma **senha aleatória gerada na hora e mostrada uma única vez no terminal** — anote-a ali. Se preferir definir a senha você mesmo, exporte `ADMIN_SEED_SENHA` antes de rodar o seed.

> Se o `npm install` falhar com erro `ENOTEMPTY` envolvendo a pasta `node_modules`, apague manualmente `backend/node_modules` pelo Explorer do Windows e rode `npm install` novamente — uma tentativa anterior de instalação ficou parcialmente corrompida.

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env   # VITE_API_URL apontando para a API (padrão: http://localhost:3333/api)
npm run dev             # abre em http://localhost:5173
```

### 4. Alternativa: tudo via Docker

Não precisa instalar Node nem MySQL na máquina — só Docker e Docker Compose. Sobe banco, API e frontend, cada um no seu próprio container.

```bash
cp .env.example .env
```

Preencha o `.env` da raiz (`MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `JWT_SECRET`, `ENCRYPTION_KEY`, `HASH_KEY` — gere os três últimos com `openssl rand -hex 32`, cada um diferente). Esse `.env` é separado dos `.env` de `backend/` e `frontend/`, que só valem pra quando você roda cada parte manualmente.

**Primeira vez** (cria as tabelas do banco — só precisa fazer isso uma vez, os arquivos de migration gerados ficam salvos em `backend/prisma/migrations/` pra próxima vez):

```bash
docker compose up -d db
docker compose run --rm -v "$(pwd)/backend/prisma:/app/prisma" backend npx prisma migrate dev --name init
docker compose up -d --build
docker compose run --rm backend npm run seed
```

O `npm run seed` mostra a senha do admin uma única vez no terminal — anote.

**Nas próximas vezes**, é só:

```bash
docker compose up -d
```

- Frontend: http://localhost:8080
- API: http://localhost:3333/api

Pra parar tudo: `docker compose down` (os dados do banco e os documentos enviados continuam salvos nos volumes; só somem se rodar `docker compose down -v`).

> **Observação:** o ambiente onde eu implementei isso não tem Docker instalado e bloqueia o download do binário do Prisma, então não consegui rodar `docker compose build` de ponta a ponta. Simulei manualmente cada passo que os Dockerfiles executam (instalar dependências com `npm ci`, gerar o Prisma Client, compilar o backend, buildar o frontend com `VITE_API_URL` embutido) fora do Docker pra conferir — e isso pegou dois problemas reais que corrigi: o `package-lock.json` do backend estava desatualizado (faltava uma dependência) e o do frontend nem existia no projeto ainda (só tinha sido gerado numa pasta temporária durante os testes anteriores). Os dois foram regravados e conferidos de novo. Nas revisões seguintes (pdfkit, exceljs, vitest) segui a mesma checagem — `npm ci` limpo a partir do `package.json`/`package-lock.json` do jeito que ficaram commitados — e continuou passando. O que eu não tenho como testar sem Docker de verdade é a orquestração em si — rede entre os containers, volumes, healthcheck — então vale rodar `docker compose up` e acompanhar o log na primeira vez.
>
> Pra produção de verdade, dá pra remover o mapeamento de porta `3306:3306` do serviço `db` no `docker-compose.yml` (só existe pra facilitar essa primeira migration — o backend acessa o banco pela rede interna do Docker independente disso) e, na hospedagem, colocar HTTPS na frente do frontend (porta 8080) — nenhum dos dois é feito automaticamente pelo Compose.

### 5. Testes automatizados (backend)

```bash
cd backend
npm test          # roda a suíte inteira uma vez
npm run test:watch # modo watch, útil durante desenvolvimento
```

Cobre o cálculo financeiro (juros simples/composto, cronograma mensal/diário, cálculo de dias de atraso), as regras de classificação de cliente (bom/ruim/neutro) e a geração dos arquivos de relatório (PDF/Excel, incluindo paginação do PDF e conferência de tipo/formato das células no Excel). Tudo unitário — os pontos que tocam o Prisma são mockados, não precisa de um banco rodando pra rodar os testes. Não há ainda testes de integração contra um MySQL real (ver "Próximos passos").

## Segurança implementada

- **Autenticação:** JWT sem valor padrão embutido no código — o servidor recusa iniciar se `JWT_SECRET` não estiver configurado. Rate limiting no login (10 tentativas / 15 min por IP). **Sessão revalidada a cada requisição:** o middleware de autenticação confere `ativo` e `role` do usuário direto no banco em toda chamada, não só no login — um usuário desativado ou rebaixado perde o acesso imediatamente, mesmo que o token JWT antigo ainda não tenha expirado.
- **Transporte/headers:** `helmet` ativo, CORS restrito à(s) origem(ns) configurada(s) em `CORS_ORIGIN`, limite de tamanho de payload JSON (1 MB).
- **Upload de documentos:** allowlist de extensão + mimetype (PDF, JPG/PNG/WEBP, DOC/DOCX); outros tipos são rejeitados. *(Validação por extensão/mimetype, não por assinatura binária do arquivo — para elevar ainda mais, considerar checagem de magic bytes no futuro.)*
- **Banco de dados:** nenhuma query SQL crua em nenhum lugar do código — todo acesso passa pelo query builder do Prisma (parametrizado), o que praticamente elimina risco de injeção de SQL.
- **Integridade do fluxo de pagamento:** uma parcela só pode ser marcada como paga/parcial através do endpoint dedicado de pagamento (`/api/pagamentos`), que registra o valor recebido, recalcula a classificação do cliente e grava auditoria. A edição manual de parcela (`PUT /api/parcelas/:id`, restrita a ADMIN) só altera observações e status pendente/atrasado/cancelado — não dá pra "quitar" uma parcela por essa via, e reverter para pendente uma parcela que já recebeu pagamento é bloqueado. Também recusa registrar pagamento em parcela de empréstimo ainda **pendente de liberação** (o dinheiro nunca chegou ao cliente) ou já **cancelado**.
- **Proteção do último administrador:** o sistema recusa rebaixar ou desativar o último usuário ADMIN ativo (inclusive por ele mesmo), evitando ficar sem ninguém com permissão de recuperar o acesso ao painel.
- **Validação de CPF:** além do tamanho, o dígito verificador é conferido pelo algoritmo oficial — uma string do tamanho certo mas com dígitos inválidos não é mais aceita no cadastro.
- **Relatórios restritos a ADMIN:** exportar dados de vários clientes de uma vez (CPF, telefone, histórico financeiro) é um risco de exposição maior que navegar tela a tela, então fica disponível só para administradores — mesmo que o mesmo dado, individualmente, já seja visível para operador.
- **Download de arquivo autenticado:** documentos de cliente e relatórios exportados são baixados via requisição autenticada (Bearer token) + blob, não por link direto — um `<a href>` comum não consegue anexar o header de autenticação, então esses downloads passam pelo cliente da API.
- **Erros:** respostas de erro nunca vazam stack trace nem detalhes internos do banco ao cliente; erros do Prisma (CPF duplicado, exclusão com vínculos) viram mensagens amigáveis.
- **Auditoria:** log de criação/alteração de clientes, empréstimos, pagamentos, parcelas e exportação de relatórios — os logs de alteração de cliente registram *quais campos* mudaram, não os valores (para não vazar dado sensível em texto plano dentro do próprio log).
- **Frontend:** sessão expirada/token inválido desloga e redireciona pro login automaticamente, em vez de deixar a tela num estado inconsistente. Nenhum uso de `dangerouslySetInnerHTML`/`eval`. Autenticação via Bearer token (não cookie) — naturalmente resistente a CSRF, já que o navegador não anexa esse header sozinho em requisições cross-site. Todas as telas que carregam dados da API agora mostram erro explícito em vez de ficar "carregando" para sempre ou parecer vazias quando a requisição falha silenciosamente.
- **Recomendação de deploy:** configure um header `Content-Security-Policy` na camada de hospedagem/CDN do frontend (Vercel, Netlify, Cloudflare Pages e a maioria dos hosts permitem isso via configuração, sem mexer no código) e sirva tudo sob HTTPS.

## Criptografia de dados sensíveis

CPF, RG, data de nascimento, telefone, WhatsApp, e-mail, endereço completo, renda e observações do cliente — e o e-mail dos usuários do sistema — ficam cifrados em repouso no banco (AES-256-GCM). Nome completo, cidade, estado e profissão ficam em texto plano (necessários para busca/relatórios agregados e considerados de sensibilidade isolada mais baixa — ajustável se quiser um padrão mais restritivo).

**Como funciona na prática:** os controllers cifram os dados antes de gravar e decifram depois de ler — para o frontend e o resto do sistema, os campos continuam parecendo texto normal; a criptografia é invisível fora da fronteira banco↔controller.

**CPF, telefone e e-mail de usuário continuam buscáveis/únicos** através de uma coluna extra de hash (HMAC-SHA256, determinístico, não reversível) — é ela que garante unicidade de CPF e permite o login por e-mail, sem guardar o valor original em texto plano.

**Importante — mudança de comportamento na busca:** como CPF e telefone agora são cifrados, a busca por eles deixou de aceitar trecho parcial (`contains`) e passou a exigir o valor **completo** (busca exata via hash). Buscar só os últimos dígitos de um telefone, por exemplo, não encontra mais o cliente — é preciso digitar o número inteiro. Busca por nome continua parcial normalmente.

**Senha de usuário continua com hash bcrypt (não criptografia reversível)** — isso é proposital: senha nunca deveria poder ser "decifrada" de volta, só verificada por comparação. É o padrão correto e não foi alterado.

## Regras de negócio já implementadas

- Cálculo automático de valor total e parcelas (juros simples ou compostos), com a última parcela absorvendo o arredondamento.
- Job periódico (padrão a cada 15 min, configurável via `VENCIMENTO_CRON`, com proteção contra sobreposição de execuções) que marca parcelas vencidas como **Atrasado**, calcula multa + juros de mora sobre o saldo devedor (não sobre o valor original, se já houve pagamento parcial) e cria uma notificação "pagamento não registrado" — sem presumir inadimplência, apenas para conferência. Reconfere o status da parcela no momento de gravar, para não sobrescrever um pagamento registrado entre a leitura e a escrita. Ignora parcelas de empréstimo ainda **pendente de liberação** ou **cancelado** — a parcela já existe no banco desde a criação do empréstimo, mesmo antes do dinheiro ter sido enviado ao cliente, então sem esse filtro o job cobraria "atraso" de um valor que nunca chegou a sair.
- Registro de pagamento total ou parcial, com incremento atômico no banco (evita perda de atualização se dois pagamentos da mesma parcela forem registrados quase ao mesmo tempo), atualização automática do status da parcela e quitação automática do empréstimo quando todas as parcelas são pagas.
- Central de notificações e resumo de "pagamentos para verificar" no dashboard.
- Log de auditoria para criação/alteração de clientes, empréstimos e pagamentos.

Os percentuais de multa (padrão 2%) e juros de mora ao dia (padrão 0,033%) ficam por empréstimo — ajustáveis na criação de cada operação.

- **Tipo de contrato (mensal/diário):** todo empréstimo tem `tipoContrato` (`MENSAL` ou `DIARIO`). Quando `DIARIO`, o cronograma de parcelas é gerado em dias corridos em vez de meses — pensado para o caso de foco do negócio (pagamento por diária), mantendo o mesmo campo de horário-limite por parcela (a partir do qual passa a contar atraso e render juros).
- **Pacotes de empréstimo (obrigatório, fonte única dos termos):** `PacoteEmprestimo` (rotas `/api/pacotes`, cadastro/edição restritos a ADMIN) guarda valor, taxa, tipo de juros, quantidade de parcelas, tipo de contrato, horário-limite de pagamento e percentuais de multa/mora — as políticas padrão da empresa. Cadastrar um empréstimo (`POST /api/emprestimos`) exige escolher um cliente e um pacote; o servidor busca o pacote no banco e deriva **todos** os valores financeiros a partir dele — nada vindo do corpo da requisição é usado para isso, então não existe mais empréstimo com condições fora do padrão. Pacote inativo não pode ser usado em empréstimo novo. Pacote já usado em algum empréstimo não pode ser apagado (só desativado), pra não perder o histórico.
- **Busca de cliente por nome:** o formulário de novo empréstimo e o extrato de relatório por cliente usam um campo de busca com autocomplete (digita o nome, aparece uma lista filtrada de até 6 clientes) em vez de um `<select>` com todos os clientes cadastrados — mesmo componente reaproveitado nos dois lugares (`ClienteSearchSelect`).
- **Fluxo de liberação (comprovante obrigatório para ativar):** todo empréstimo novo nasce com status **Pendente de liberação** (`EM_ANALISE`) — as parcelas já são geradas no cadastro, mas o dinheiro ainda não foi considerado enviado. Ele só vira **Ativo** quando alguém anexa o comprovante (print ou PDF do Pix/transferência) em `POST /api/emprestimos/:id/comprovante`; esse upload é o único caminho para `ATIVO` — a troca de status manual (`PUT /api/emprestimos/:id/status`, ADMIN) recusa marcar como Ativo se não existir nenhum documento do tipo `COMPROVANTE_LIBERACAO` anexado ao empréstimo. A tela `/liberacao` lista os empréstimos pendentes, com contador na barra lateral e indicação visual de há quantos dias cada um está parado na fila. Enquanto pendente, o empréstimo fica de fora do job de atraso/cobrança, não aceita registro de pagamento, e não entra nos totais de "valor emprestado"/"valor em aberto" do dashboard — tudo isso usa o campo `dataLiberacao` (preenchido só no momento do anexo) como sinal de que o dinheiro de fato saiu.
- **Classificação de cliente (bom/ruim):** todo cliente tem uma classificação automática (`classificacaoAutomatica`), recalculada sempre que um pagamento é registrado, o job de vencimentos marca uma parcela atrasada, o status de um empréstimo muda, ou o perfil do cliente é aberto. Regra: **RUIM** se alguma parcela (não cancelada) já chegou a 3+ dias de atraso — mesmo que tenha sido paga depois, já que esse histórico não é apagado, é proposital para sinalizar quem não deveria voltar a operar com a empresa; **BOM** se nunca caiu nessa regra e já quitou 2+ empréstimos (renovou mais de uma vez); **NEUTRO** caso contrário (cliente novo, sem histórico suficiente). Um admin pode sobrepor esse valor manualmente (`classificacaoManual`, via `PATCH /api/clientes/:id/classificacao`) — a classificação "efetiva" mostrada na API é a manual quando existir, senão a automática. A listagem de clientes aceita `?classificacao=BOM|RUIM|NEUTRO` para filtrar.
- **Relatórios exportáveis:** `/api/relatorios` (ADMIN) — empréstimos (filtro de status/período), inadimplência, financeiro por período, extrato completo de um cliente, e clientes por classificação. Cada um sai em PDF ou Excel (`?formato=pdf|xlsx`); no Excel, valor monetário e data são gravados como número/data de verdade (não texto), então dá pra somar/filtrar direto na planilha sem reformatar nada. Tela correspondente em `/relatorios` no frontend.
- **Gráficos históricos no dashboard:** `GET /api/dashboard/historico?meses=6|12` — evolução mês a mês de valor emprestado x recebido, com seletor de período (6/12 meses) na tela. "Valor emprestado" (aqui e no resumo do dashboard) só conta empréstimo com `dataLiberacao` preenchida — ou seja, que já teve o comprovante anexado; enquanto pendente de liberação, o valor do pacote não entra nessa soma.
- **Gerenciamento de usuários (frontend):** tela em `/usuarios` (ADMIN) pra criar, editar, promover/rebaixar e ativar/desativar usuários — a API já existia (`/api/usuarios`), faltava a interface.

## Próximos passos sugeridos

- Testes de integração contra um banco real. Os testes de hoje são unitários (cálculo financeiro, classificação de cliente, geração de PDF/Excel) com os pontos que tocam o Prisma mockados — ainda não há uma suíte batendo nas rotas HTTP com um MySQL de verdade.
- Integração contínua — rodar `npm test` e o typecheck automaticamente a cada push/PR (ex: GitHub Actions).
- Paginação/streaming nos relatórios com volume muito grande de linhas — hoje a geração carrega o resultado inteiro do filtro em memória antes de montar o arquivo; tranquilo no volume atual, vale revisar se a base crescer bastante.
- Autenticação de dois fatores para administradores, já que agora existe uma tela completa de gerenciamento de usuários.
- Rotação de chave de criptografia (hoje é uma chave fixa via `.env`; para girar a chave no futuro seria preciso decifrar tudo com a chave antiga e regravar com a nova).
