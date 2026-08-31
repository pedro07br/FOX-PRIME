# Fox Prime — Sistema de Gestão de Empréstimos

Plataforma para controle de clientes, empréstimos, parcelas, pagamentos e inadimplência.

## Stack

- **Backend:** Node.js + Express + TypeScript + Prisma (MySQL)
- **Frontend:** React + Vite + TypeScript + Tailwind CSS v4 + React Router + Recharts
- **Autenticação:** JWT + bcrypt, permissões por papel (ADMIN / OPERADOR / LIBERACAO), sessão revalidada a cada requisição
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
  prisma/schema.prisma      # modelo de dados (Carteira, Cliente, Emprestimo, Parcela, Pagamento, Notificacao...)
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
                             # Inadimplência, Clientes bons/ruins (classificação), Relatório da
                             # carteira (todos os perfis), Notificações, Usuários, Carteiras e
                             # Relatórios (essas três últimas: só ADMIN)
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
>
> Se você já tinha o banco criado antes da multa por hora e do preview de valor total do pacote (novo enum `TipoMultaHora`, `PacoteEmprestimo`/`Emprestimo` ganharam `multaHoraAtrasoTipo`/`multaHoraAtrasoValor`/`multaHoraAtrasoLimiteVezes`, `Parcela` ganhou `horasAtraso`), rode `npx prisma migrate dev --name multa_por_hora_atraso`. Pacotes e empréstimos existentes recebem `multaHoraAtrasoLimiteVezes = 0`, que **desativa essa camada** — nada muda no cálculo deles até você configurar um valor em `/pacotes`.
>
> Se você já tinha o banco criado antes do comprovante opcional de pagamento (novo tipo de documento `COMPROVANTE_PAGAMENTO`, `Documento` ganhou vínculo opcional com `Pagamento`), rode `npx prisma migrate dev --name comprovante_pagamento`. Não afeta pagamentos já registrados — eles só não têm comprovante anexado retroativamente.
>
> Se você já tinha o banco criado antes das carteiras (nova tabela `Carteira`, `Usuario`/`Cliente` ganharam `carteiraId` opcional), rode `npx prisma migrate dev --name carteiras`. Usuários e clientes existentes ficam **sem carteira** (`carteiraId = null`) — a partir da migration, um OPERADOR sem carteira atribuída não enxerga nenhum cliente, então é preciso um ADMIN criar as carteiras (`/carteiras`) e atribuir uma a cada usuário operador (`/usuarios`) logo em seguida. Clientes já cadastrados antes da migration também nascem sem carteira; a tela de clientes não tem edição desse campo depois de criado (só no cadastro) — pra mover um cliente existente para uma carteira, use `PUT /api/clientes/:id` com `{ "carteiraId": "..." }` diretamente (ADMIN).
>
> Se você já tinha o banco criado antes da renovação de empréstimo (`Emprestimo` ganhou `renovadoDeId`, autorrelação opcional apontando para o contrato anterior já quitado), rode `npx prisma migrate dev --name renovacao_emprestimo`. Empréstimos existentes ficam com `renovadoDeId = null` (nenhum é renovação de nada até alguém usar o botão **Renovar** a partir de agora) — não afeta nenhum contrato já cadastrado.
>
> Se você já tinha o banco criado antes do papel Liberação (enum `Role` ganhou o valor `LIBERACAO`), rode `npx prisma migrate dev --name role_liberacao`. Não afeta usuários existentes — só passa a aceitar `LIBERACAO` como valor válido de `role` a partir daí, pra quando você for criar esse tipo de usuário em `/usuarios`.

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

> **Na primeira subida em produção**, acompanhe o log (`docker compose logs -f`) até os quatro serviços ficarem saudáveis — em especial o `caddy`, que precisa emitir o certificado HTTPS na hora (só funciona se o DNS do domínio já estiver apontando pro servidor).

### 5. Colocando no ar (produção)

Guia completo — hospedagem recomendada, HTTPS e checklist antes de anunciar o site pros colaboradores — em [`DEPLOY.md`](./DEPLOY.md).

Resumo rápido pra quem só quer o comando: o `docker-compose.yml` já inclui um serviço `caddy` que expõe HTTPS automático (Let's Encrypt, sem configuração manual) e encaminha `/api` pro backend e o resto pro frontend — os dois deixam de ficar acessíveis diretamente de fora (só `127.0.0.1`, ver comentários no arquivo). Num servidor limpo, com Docker instalado e o domínio já apontando (DNS tipo A) pro IP dele:

```bash
git clone <repo> && cd "Fox prime"
cp .env.example .env
# edite o .env: senhas do banco, os 3 segredos (openssl rand -hex 32 pra cada),
# DOMAIN=seudominio.com.br, CORS_ORIGIN=https://seudominio.com.br,
# VITE_API_URL=/api

docker compose up -d db
docker compose run --rm -v "$(pwd)/backend/prisma:/app/prisma" backend npx prisma migrate deploy
docker compose up -d --build
docker compose run --rm backend npm run seed
```

Frontend e API ficam os dois em `https://seudominio.com.br` (a API debaixo de `/api`) — o Caddy cuida do certificado sozinho na primeira subida (pode levar um minuto). Detalhes, hospedagem recomendada e checklist completo em [`DEPLOY.md`](./DEPLOY.md).

### 6. Testes automatizados (backend)

```bash
cd backend
npm test          # roda a suíte inteira uma vez
npm run test:watch # modo watch, útil durante desenvolvimento
```

Cobre o cálculo financeiro (juros simples/composto, cronograma mensal/diário incluindo o pulo de domingo, multa/juros de atraso em duas camadas — por hora no mesmo dia e por dia a partir da meia-noite), as regras de classificação de cliente (bom/ruim/neutro) e a geração dos arquivos de relatório (PDF/Excel, incluindo paginação do PDF e conferência de tipo/formato das células no Excel). Tudo unitário — os pontos que tocam o Prisma são mockados, não precisa de um banco rodando pra rodar os testes. Não há ainda testes de integração contra um MySQL real (ver "Próximos passos").

## Segurança implementada

- **Autenticação:** JWT sem valor padrão embutido no código — o servidor recusa iniciar se `JWT_SECRET` não estiver configurado. Rate limiting no login (10 tentativas / 15 min por IP). **Sessão revalidada a cada requisição:** o middleware de autenticação confere `ativo` e `role` do usuário direto no banco em toda chamada, não só no login — um usuário desativado ou rebaixado perde o acesso imediatamente, mesmo que o token JWT antigo ainda não tenha expirado.
- **Transporte/headers:** `helmet` ativo, CORS restrito à(s) origem(ns) configurada(s) em `CORS_ORIGIN`, limite de tamanho de payload JSON (1 MB). **HTTPS automático:** o `docker-compose.yml` inclui um serviço `caddy` que é o único ponto exposto publicamente (80/443) e obtém/renova o certificado (Let's Encrypt) sozinho — frontend e backend deixaram de ficar acessíveis diretamente de fora (só `127.0.0.1`). Ver [`DEPLOY.md`](./DEPLOY.md).
- **Dependências:** `npm audit` limpo nos dois pacotes (backend/frontend) — a vulnerabilidade moderada que existia na cadeia `exceljs → uuid` foi corrigida via `overrides` no `package.json` do backend (trava `uuid` numa versão sem a falha, sem precisar quebrar o `exceljs` numa versão maior); reexportação de Excel testada de novo depois da troca.
- **Upload de documentos:** allowlist de extensão + mimetype (PDF, JPG/PNG/WEBP, DOC/DOCX) **e checagem da assinatura binária real do arquivo** (`utils/fileSignature.ts`) — extensão/mimetype vêm do que quem envia informa (dá pra forjar renomeando um arquivo); a assinatura lê os primeiros bytes do arquivo já salvo em disco e confere contra o formato de verdade, então um executável renomeado pra `.pdf` é rejeitado (e apagado do disco) mesmo passando pelas duas checagens anteriores.
- **Banco de dados:** nenhuma query SQL crua em nenhum lugar do código — todo acesso passa pelo query builder do Prisma (parametrizado), o que praticamente elimina risco de injeção de SQL.
- **Integridade do fluxo de pagamento:** uma parcela só pode ser marcada como paga/parcial através do endpoint dedicado de pagamento (`/api/pagamentos`), que registra o valor recebido, recalcula a classificação do cliente e grava auditoria. A edição manual de parcela (`PUT /api/parcelas/:id`, restrita a ADMIN) só altera observações e status pendente/atrasado/cancelado — não dá pra "quitar" uma parcela por essa via, nem editar valor previsto/pago/juros diretamente (esses campos só mudam pelo motor automático de cálculo/atraso ou pelo registro de pagamento), e reverter para pendente uma parcela que já recebeu pagamento é bloqueado. Também recusa registrar pagamento em parcela de empréstimo ainda **pendente de liberação** (o dinheiro nunca chegou ao cliente) ou já **cancelado**, e recusa um valor pago maior que o saldo devedor da parcela (trava de digitação — ex: registrar R$ 1.000 por engano numa parcela de R$ 50), com o saldo certo na mensagem de erro pra conferência rápida.
- **Acesso por carteira (multi-tenant por operador):** OPERADOR só enxerga e cadastra clientes (e, por consequência, empréstimos/parcelas/pagamentos/documentos deles) dentro da própria carteira — o filtro é aplicado no servidor em toda listagem e checado de novo em toda leitura individual, não só escondido na tela. Tentar acessar um registro de outra carteira pelo ID direto responde "não encontrado", não "proibido" — evita confirmar pra quem não tem acesso que aquele registro existe em outra carteira. ADMIN e LIBERACAO não têm essa restrição de carteira (ver seção "Papéis de usuário" abaixo).
- **Papel Liberação, restrito a leitura:** o único endpoint de escrita que o perfil LIBERACAO pode chamar é o de anexar comprovante de liberação (`POST /api/emprestimos/:id/comprovante`) — todas as outras rotas de escrita de cliente, empréstimo, pagamento e documento exigem ADMIN ou OPERADOR (`permitir('ADMIN', 'OPERADOR')` nas rotas correspondentes), reforçado no servidor, não só escondido na tela. Ver seção "Papéis de usuário" abaixo.
- **Cancelamento de empréstimo restrito a ADMIN:** `PATCH /api/emprestimos/:id/status` com `status: "CANCELADO"` responde 403 para quem não é ADMIN — nem OPERADOR nem LIBERACAO podem encerrar um contrato por esse caminho, só o fluxo normal (liberação → ativo/atrasado → quitado).
- **Proteção do último administrador:** o sistema recusa rebaixar ou desativar o último usuário ADMIN ativo (inclusive por ele mesmo), evitando ficar sem ninguém com permissão de recuperar o acesso ao painel.
- **Validação de CPF:** além do tamanho, o dígito verificador é conferido pelo algoritmo oficial — uma string do tamanho certo mas com dígitos inválidos não é mais aceita no cadastro.
- **Relatórios restritos a ADMIN:** exportar dados de vários clientes de uma vez (CPF, telefone, histórico financeiro) é um risco de exposição maior que navegar tela a tela, então fica disponível só para administradores — mesmo que o mesmo dado, individualmente, já seja visível para operador.
- **Download de arquivo autenticado:** documentos de cliente e relatórios exportados são baixados via requisição autenticada (Bearer token) + blob, não por link direto — um `<a href>` comum não consegue anexar o header de autenticação, então esses downloads passam pelo cliente da API.
- **Erros:** respostas de erro nunca vazam stack trace nem detalhes internos do banco ao cliente; erros do Prisma (CPF duplicado, exclusão com vínculos) viram mensagens amigáveis.
- **Auditoria:** log de criação/alteração de clientes, empréstimos, pagamentos, parcelas e exportação de relatórios — os logs de alteração de cliente registram *quais campos* mudaram, não os valores (para não vazar dado sensível em texto plano dentro do próprio log).
- **Frontend:** sessão expirada/token inválido desloga e redireciona pro login automaticamente, em vez de deixar a tela num estado inconsistente. Nenhum uso de `dangerouslySetInnerHTML`/`eval`. Autenticação via Bearer token (não cookie) — naturalmente resistente a CSRF, já que o navegador não anexa esse header sozinho em requisições cross-site. Todas as telas que carregam dados da API agora mostram erro explícito em vez de ficar "carregando" para sempre ou parecer vazias quando a requisição falha silenciosamente.
- **Exportação de relatório protegida contra "formula injection":** campos de texto vindos de dado digitado por cliente (nome, observações...) que comecem com `=`, `+`, `-`, `@` ou tab são prefixados com apóstrofo antes de virar célula no Excel exportado (`sanitizarCelulaTexto`, em `relatorioExport.service.ts`) — sem isso, um "nome" desses abriria como fórmula (não como texto) pra quem abrisse o relatório no Excel/LibreOffice/Sheets, um vetor conhecido como CSV/Excel formula injection.
- **`Content-Security-Policy` e `Strict-Transport-Security` (HSTS):** configurados no `Caddyfile` (a borda pública única, ver seção HTTPS acima) — script-src restrito a `'self'` (sem inline, sem eval), `connect-src` liberando só o domínio do próprio site mais a API pública do ViaCEP (autopreenchimento de endereço), e HSTS de 1 ano forçando HTTPS no navegador em visitas futuras mesmo que alguém digite `http://` por engano.
- **Senha com custo de hash mais alto:** bcrypt passou de custo 10 para 12 (usuário novo e troca de senha) — mais lento de calcular por tentativa, o que encarece ataque de força bruta offline caso o hash vaze; compatível com hashes antigos, ninguém precisa trocar senha por causa disso.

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
- **Preview do valor total do pacote:** a API de pacotes (`GET/POST/PUT /api/pacotes`) retorna, junto com os campos cadastrados, `valorTotalEstimado`/`valorJurosEstimado`/`valorParcelaEstimado` — o quanto o cliente pagaria ao final, nas condições daquele pacote. A tela `/pacotes` mostra isso ao vivo no formulário (recalcula a cada mudança de valor/taxa/tipo de juros/parcelas, antes mesmo de salvar) e como coluna na listagem. Existe também um teto de segurança (R$ 99.999.999,99): juros **composto** com taxa alta e muitas parcelas cresce exponencialmente, e sem esse teto uma combinação assim só falhava lá na frente, ao criar um empréstimo com o pacote, com um erro cru de banco (`Out of range value for column`) em vez de uma mensagem clara — agora o pacote nem salva, com uma explicação do que ajustar.
- **Multa por hora de atraso (mesmo dia do vencimento):** opcional, por pacote — a partir do horário-limite, soma um valor a cada hora completa (fixo em R$ ou percentual do saldo devedor, `multaHoraAtrasoTipo`/`multaHoraAtrasoValor`) até um número máximo de vezes ou até meia-noite, o que vier primeiro (`multaHoraAtrasoLimiteVezes`, 0 desativa essa camada). Depois de meia-noite, esse valor fica congelado e **somado** ao regime normal de multa/juros de mora por dia (`multaAtrasoPercentual`/`jurosAtrasoDiaPercentual`), que só passa a valer a partir do 1º dia de atraso "de verdade" — a parcela continua **Pendente** (não Atrasada) enquanto só a multa por hora estiver rendendo. `Parcela.horasAtraso` guarda quantas horas já foram cobradas nessa camada, exibido junto com o valor na página do empréstimo.
- **Busca de cliente por nome:** o formulário de novo empréstimo e o extrato de relatório por cliente usam um campo de busca com autocomplete (digita o nome, aparece uma lista filtrada de até 6 clientes) em vez de um `<select>` com todos os clientes cadastrados — mesmo componente reaproveitado nos dois lugares (`ClienteSearchSelect`).
- **Fluxo de liberação (comprovante obrigatório para ativar):** todo empréstimo novo nasce com status **Pendente de liberação** (`EM_ANALISE`) — as parcelas já são geradas no cadastro, mas o dinheiro ainda não foi considerado enviado. Ele só vira **Ativo** quando alguém anexa o comprovante (print ou PDF do Pix/transferência) em `POST /api/emprestimos/:id/comprovante`; esse upload é o único caminho para `ATIVO` — a troca de status manual (`PUT /api/emprestimos/:id/status`, ADMIN) recusa marcar como Ativo se não existir nenhum documento do tipo `COMPROVANTE_LIBERACAO` anexado ao empréstimo. A tela `/liberacao` lista os empréstimos pendentes, com contador na barra lateral e indicação visual de há quantos dias cada um está parado na fila. Enquanto pendente, o empréstimo fica de fora do job de atraso/cobrança, não aceita registro de pagamento, e não entra nos totais de "valor emprestado"/"valor em aberto" do dashboard — tudo isso usa o campo `dataLiberacao` (preenchido só no momento do anexo) como sinal de que o dinheiro de fato saiu.
- **Primeiro vencimento sugerido automaticamente + domingo não é dia de pagamento:** ao escolher o pacote no cadastro de empréstimo, o campo "Primeiro vencimento" é preenchido sozinho (1 dia após a data de contratação — quando o cliente recebe o valor), continuando editável manualmente. Domingo nunca é dia de pagamento: se a sugestão cair num domingo, empurra pra segunda; e no cronograma de parcelas **diário**, qualquer parcela que cairia num domingo também é empurrada um dia pra frente (o cronograma inteiro ocupa mais dias corridos do que parcelas, se cruzar algum domingo pelo caminho). Contratos **mensais** não são afetados por essa regra.
- **Classificação de cliente (bom/ruim):** todo cliente tem uma classificação automática (`classificacaoAutomatica`), recalculada sempre que um pagamento é registrado, o job de vencimentos marca uma parcela atrasada, o status de um empréstimo muda (inclusive cancelamento/reabertura manual de parcela, `PUT /api/parcelas/:id`), ou o perfil do cliente é aberto. Regra: **RUIM** se alguma parcela (não cancelada) já chegou a 3+ dias de atraso — mesmo que tenha sido paga depois, já que esse histórico não é apagado, é proposital para sinalizar quem não deveria voltar a operar com a empresa; **BOM** se nunca caiu nessa regra e já quitou 2+ empréstimos (renovou mais de uma vez); **NEUTRO** caso contrário (cliente novo, sem histórico suficiente — inclusive quem já quitou só 1 empréstimo). Um admin pode sobrepor esse valor manualmente (`classificacaoManual`, via `PATCH /api/clientes/:id/classificacao`) — a classificação "efetiva" mostrada na API é a manual quando existir, senão a automática. A listagem de clientes aceita `?classificacao=BOM|RUIM|NEUTRO` e (ver "Carteiras" abaixo) `?carteiraId=` para filtrar — a tela `/clientes` oferece os dois seletores (o de carteira só aparece pra ADMIN), além da busca por nome/CPF/telefone, tudo refletido na URL. **Importante:** a listagem (inclusive a tela "Clientes bons/ruins" e o filtro acima) lê o valor já calculado e gravado no banco, ela não recalcula na hora — só a tela de detalhe do cliente recalcula a cada abertura. Por isso existe `POST /api/clientes/recalcular-classificacoes` (ADMIN): recalcula todo mundo de uma vez, útil como rede de segurança se algum cliente ficar com a classificação desatualizada na lista por qualquer motivo. Tem um botão "Recalcular agora" pra isso na tela `/clientes/classificacao` (só ADMIN vê).
- **Relatórios exportáveis:** `/api/relatorios` (ADMIN) — empréstimos (filtro de status/período), inadimplência, financeiro por período, extrato completo de um cliente, e clientes por classificação. Cada um sai em PDF ou Excel (`?formato=pdf|xlsx`); no Excel, valor monetário e data são gravados como número/data de verdade (não texto), então dá pra somar/filtrar direto na planilha sem reformatar nada. Tela correspondente em `/relatorios` no frontend.
- **Gráficos históricos no dashboard:** `GET /api/dashboard/historico?meses=6|12` — evolução mês a mês de valor emprestado x recebido, com seletor de período (6/12 meses) na tela. "Valor emprestado" (aqui e no resumo do dashboard) só conta empréstimo com `dataLiberacao` preenchida — ou seja, que já teve o comprovante anexado; enquanto pendente de liberação, o valor do pacote não entra nessa soma. Assim como o resumo, esse histórico agora respeita a carteira de quem está pedindo (ver "Carteiras" abaixo).
- **Gerenciamento de usuários (frontend):** tela em `/usuarios` (ADMIN) pra criar, editar, promover/rebaixar e ativar/desativar usuários — a API já existia (`/api/usuarios`), faltava a interface. Usuário `OPERADOR` agora também tem um seletor de carteira (obrigatório) nesse formulário — ver "Carteiras".
- **Quem registrou o pagamento e comprovante opcional:** o histórico de pagamentos (na página do empréstimo) mostra o campo **Observação** de cada pagamento — pensado para anotar quem de fato pagou quando não é o próprio cliente pelo Pix dele (ex: "pago pela mãe do cliente") — e mostra também quem da equipe registrou aquele pagamento (`registradoPor`, um bug antigo que sempre aparecia em branco foi corrigido junto). Ao registrar um pagamento (`POST /api/pagamentos`, multipart), dá pra anexar um comprovante (print/PDF do Pix) — **opcional**, mesmo padrão de upload dos outros documentos, salvo como `Documento` do tipo `COMPROVANTE_PAGAMENTO` vinculado àquele pagamento específico, com botão de download na mesma tabela.
- **Cliente pode ser excluído (ADMIN):** `DELETE /api/clientes/:id` já existia restrito a ADMIN; agora tem botão na página de detalhe do cliente (com confirmação, e aviso extra se o cliente já tiver empréstimo registrado — excluir apaga o histórico dele também, pela cascata do banco).
- **Renovação de empréstimo:** quando um contrato é quitado, dá pra abrir um novo empréstimo pro mesmo cliente "renovando" o anterior. Botão **Renovar** aparece no empréstimo quitado (`EmprestimoDetalhe`) e na linha correspondente da tabela de empréstimos do cliente (`ClienteDetalhe`), levando para `/emprestimos/novo?clienteId=...&renovarDeId=...` com o cliente já pré-selecionado e travado (não dá pra trocar nessa tela) e o número do contrato de origem exibido no topo. O backend confere que o empréstimo indicado pertence ao mesmo cliente e está **QUITADO** antes de aceitar; a ligação fica salva em `Emprestimo.renovadoDeId` (autorrelação), e tanto o contrato antigo quanto o novo passam a mostrar um link pro outro ("Renovação do empréstimo #X" / "Renovado em: #Y"). Pra acompanhar separadamente quem já renovou, `GET /api/emprestimos?renovacao=true` filtra só os contratos que são renovação de outro, e a tela `/emprestimos` tem um botão **Renovações** pra esse filtro.
- **Relatório da carteira: exportação em PDF/Excel:** além da visualização em tela, `GET /api/dashboard/relatorio-carteira/exportar?formato=pdf|xlsx` gera o mesmo relatório (quem não pagou, quem vence hoje, quem está em dia) como arquivo pra baixar e repassar — por exemplo, num grupo de WhatsApp/Telegram avisando quem ainda não pagou daquela carteira. Respeita o mesmo escopo de carteira do relatório em tela (ADMIN pode escolher a carteira antes de exportar); botões "PDF" e "Excel" na tela `/relatorio-carteira`.
- **Aviso "Pagamentos para verificar" no dashboard, corrigido:** o card de alerta no topo do dashboard agora só aparece quando existe pagamento **de fato pendente de verificação** (parcela que passou do horário-limite de pagamento e ainda não foi registrada). Antes, ele continuava visível mesmo depois de marcar todas as notificações como lidas, porque a contagem exibida vinha de uma fonte diferente da central de notificações — os dois números agora estão alinhados. O valor que antes ficava misturado nesse mesmo aviso (parcelas perto do vencimento, sem estarem atrasadas) passou a ter seu próprio card no resumo, "Vencendo nos próx. 7 dias".
- **Um empréstimo ativo por cliente:** corrigido um bug em que era possível cadastrar um empréstimo novo (inclusive como renovação) pra um cliente que já tinha outro em andamento. Agora `POST /api/emprestimos` recusa (400) criar qualquer contrato — novo ou renovação — enquanto o cliente já tiver um empréstimo **EM_ANALISE**, **ATIVO** ou **ATRASADO**; só depois de QUITADO ou CANCELADO é que dá pra abrir outro. A validação é sempre no servidor, não dá pra contornar pela API direto.
- **Primeiro vencimento no dia seguinte, sempre:** quem recebe o empréstimo começa a pagar no dia seguinte, nunca no mesmo dia da contratação — antes o sistema aceitava (por engano) um primeiro vencimento igual à data de contratação, o que podia disparar cobrança/lembrete no próprio dia do cadastro. Agora `POST /api/emprestimos` exige `primeiroVencimento` estritamente depois de `dataContratacao` (rejeita com 400 se vier igual ou antes); a sugestão automática no formulário (`/emprestimos/novo`) já respeitava isso, então normalmente não muda nada na prática — só fecha a brecha de digitar uma data igual manualmente.
- **Notificações por carteira:** a central de notificações (`/api/notificacoes`) passou a respeitar o mesmo escopo de carteira do resto do sistema. ADMIN e LIBERACAO recebem/monitoram os alertas de todas as carteiras ao mesmo tempo; OPERADOR só vê (e só consegue marcar como lida, individualmente ou "marcar todas") as notificações de clientes da própria carteira — antes disso não existia nenhum filtro: qualquer usuário autenticado enxergava e podia marcar como lida a notificação de qualquer carteira.

### Carteiras

Uma carteira agrupa um conjunto de clientes (e, por consequência, os empréstimos/parcelas/pagamentos deles — não existe carteira por empréstimo, só por cliente). É o mecanismo de "cada operador só vê a própria carteira":

- **OPERADOR** fica ligado a exatamente uma carteira (`Usuario.carteiraId`, atribuída por um ADMIN em `/usuarios`). Em toda listagem (clientes, empréstimos, parcelas, pagamentos, documentos, dashboard, notificações) só aparece o que pertence à carteira dele; ao cadastrar um cliente novo, a carteira é sempre a dele mesmo — o campo nem aparece no formulário. Tentar abrir pelo ID direto um registro de outra carteira responde como se não existisse (404), não como "proibido" — não confirma pra quem não tem acesso que aquele cliente existe em outro lugar.
- **ADMIN e LIBERACAO** não têm carteira própria — veem e (no caso do ADMIN) administram tudo. Podem filtrar qualquer listagem/relatório por uma carteira específica passando `?carteiraId=` na respectiva rota (o frontend expõe isso como um seletor nas telas que fazem sentido: Clientes, Relatório da carteira — visível pros dois perfis).
- **Um cliente pertence a exatamente uma carteira, sempre:** `Cliente.carteiraId` é um campo único (não uma lista), então estruturalmente um cliente nunca está em duas carteiras ao mesmo tempo. Além disso, o CPF é único no banco **globalmente** (`cpfHash`, índice único, independente de carteira) — não dá pra cadastrar a mesma pessoa de novo em outra carteira; a tentativa é rejeitada com "Já existe um registro com o mesmo valor em: CPF", nunca aceita silenciosamente. Só um ADMIN pode mudar a carteira de um cliente já cadastrado (`PUT /api/clientes/:id`, hoje só pela API — ver "Próximos passos"); um OPERADOR não consegue "transferir" um cliente pra outra carteira nem editando.
- **Gestão de carteiras:** tela `/carteiras` — criar, editar, e "excluir" (se a carteira não tem cliente nem usuário vinculado, apaga de verdade; se tem, só desativa — pra não perder a referência de onde esses registros ficam) são exclusivos de ADMIN. Listar/ver carteiras (`GET /api/carteiras`) também é liberado pra LIBERACAO — precisa saber quais carteiras existem e quem está em cada uma pra conferir antes de liberar; a tela `/clientes` mostra a coluna e o filtro de carteira pra ADMIN e LIBERACAO (OPERADOR não precisa, já vê só a própria).
- **Relatório simples da carteira:** `GET /api/dashboard/relatorio-carteira` (qualquer usuário autenticado, não só ADMIN — escopado pela própria carteira; ADMIN/LIBERACAO filtram com `?carteiraId=`) devolve três listas do dia a dia: quem **não pagou** (parcela já vencida, em aberto), quem **vence hoje** (precisa pagar até o fim do dia) e quem está **em dia** (resto da carteira, sem atraso). Tela `/relatorio-carteira`, no menu para todos os perfis. `GET /api/dashboard/relatorio-carteira/exportar?formato=pdf|xlsx` gera o mesmo relatório como arquivo (ver "Regras de negócio" acima).

### Papéis de usuário (ADMIN / OPERADOR / LIBERACAO)

- **ADMIN:** acesso total — todas as carteiras, gerencia usuários/pacotes/carteiras, exclui cliente, cancela empréstimo, edita parcela manualmente, exporta relatórios gerais.
- **OPERADOR:** restrito à própria carteira (`Usuario.carteiraId`, atribuída por um ADMIN). Cadastra/edita cliente, cria empréstimo, registra pagamento, anexa documento — mas não cancela empréstimo nem exclui cliente.
- **LIBERACAO:** papel novo, pensado pra quem confere se um cliente pode ser liberado para um empréstimo novo ou uma renovação, antes de anexar o comprovante que ativa o contrato. Enxerga clientes, empréstimos, carteiras (quais existem e quem está em cada uma) e notificações de **todas** as carteiras (igual ADMIN — sem o filtro de OPERADOR, já que precisa poder conferir qualquer cliente), mas em modo **somente leitura**: não cria, edita nem exclui cliente; não cria empréstimo; não muda status; não registra pagamento; não cancela nem renova; não cria/edita/apaga carteira. A única ação de escrita permitida é anexar o comprovante de liberação (`POST /api/emprestimos/:id/comprovante`, a partir da tela `/liberacao` → página do empréstimo) — é o que ativa o empréstimo depois que o dinheiro foi enviado ao cliente. No frontend, os botões "Novo cliente", "Novo empréstimo", "Anexar documento", "Registrar pagamento", "Renovar" e "Cancelar empréstimo" ficam escondidos pra esse perfil, e tentar abrir `/emprestimos/novo` direto pela URL mostra uma tela de acesso restrito em vez do formulário — tudo reforçado de novo no servidor (ver "Segurança implementada"), não só escondido na tela. Criado e gerenciado em `/usuarios` (ADMIN), sem carteira própria (o campo fica sempre nulo, igual ADMIN).

## Próximos passos sugeridos

- Testes de integração contra um banco real. Os testes de hoje são unitários (cálculo financeiro, classificação de cliente, geração de PDF/Excel) com os pontos que tocam o Prisma mockados — ainda não há uma suíte batendo nas rotas HTTP com um MySQL de verdade.
- Integração contínua — rodar `npm test` e o typecheck automaticamente a cada push/PR (ex: GitHub Actions).
- Paginação/streaming nos relatórios com volume muito grande de linhas — hoje a geração carrega o resultado inteiro do filtro em memória antes de montar o arquivo; tranquilo no volume atual, vale revisar se a base crescer bastante.
- Autenticação de dois fatores para administradores, já que agora existe uma tela completa de gerenciamento de usuários.
- Rotação de chave de criptografia (hoje é uma chave fixa via `.env`; para girar a chave no futuro seria preciso decifrar tudo com a chave antiga e regravar com a nova).
- Edição de cliente pelo frontend (hoje só existe cadastro): não dá pra corrigir endereço, telefone etc. de um cliente já salvo pela tela, nem mover ele pra outra carteira — só direto pela API. Se isso virar rotina, vale um formulário de edição completo (reaproveitando o modal de cadastro).
- **Backup automatizado do banco e dos documentos enviados.** [`DEPLOY.md`](./DEPLOY.md) já traz um comando de `mysqldump` agendado via cron como ponto de partida — falta ainda automatizar a cópia dos documentos enviados (`multer` grava direto em disco local, no volume `uploads_data`) e, principalmente, mandar o backup gerado pra um storage externo (S3-compatível) em vez de deixá-lo só no mesmo servidor — se o servidor for perdido, um backup que só existe nele também vai junto.
- **Revogação de sessão (logout remoto).** O middleware de autenticação já revalida `ativo`/`role` no banco a cada requisição (ver "Segurança implementada"), mas um token roubado continua valendo até expirar (8h) — não tem como derrubar uma sessão específica na hora. Dá pra resolver reaproveitando essa mesma checagem: um campo `tokenVersion` no usuário, incrementado ao trocar a senha ou ao forçar logout, comparado com o valor gravado no token.
- **Bloqueio de conta por usuário, além do limite por IP.** O rate limit de login (10 tentativas/15min) é por IP — um ataque de força bruta distribuído por vários IPs contra um e-mail específico não é pego por essa camada. Vale complementar com um contador de tentativas falhas por conta, com bloqueio temporário.
- **LGPD — política de retenção/exclusão de dados pessoais.** O sistema guarda CPF, endereço, renda e outros dados sensíveis de pessoas reais (hoje cifrados em repouso — ver "Criptografia de dados sensíveis"). Falta definir e documentar por quanto tempo esses dados ficam guardados após o encerramento do relacionamento com o cliente, e um fluxo de exclusão/anonimização mediante solicitação.
