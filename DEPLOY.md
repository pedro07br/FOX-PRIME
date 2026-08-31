# Colocando o Fox Prime Pay no ar

Este guia cobre três coisas: qual hospedagem faz mais sentido pro tamanho do negócio, o passo a passo pra colocar no ar com HTTPS de verdade, e um checklist final antes de anunciar o sistema pros colaboradores. Presume que você já tem o domínio do site (ex: `app.foxprime.com.br`) ou está disposto a registrar um.

## Hospedagem recomendada

**Recomendação: um VPS (servidor virtual) com Docker, num datacenter em São Paulo.** O projeto já vem pronto pra isso — `docker-compose.yml` sobe banco, backend e frontend com um único comando, e agora inclui HTTPS automático (ver seção seguinte). Não existe adaptação nenhuma a fazer, é literalmente clonar o repositório no servidor e rodar os comandos abaixo.

Por que VPS + Docker em vez de uma plataforma gerenciada (Railway, Render e afins): o sistema roda uma tarefa em segundo plano dentro do próprio processo (o job que verifica atraso de parcela a cada 15 minutos, `node-cron`) — isso exige um servidor sempre ligado, o que descarta opções "serverless" que hibernam quando não há requisição. Sobra escolher entre um VPS tradicional (você tem o servidor, o Compose já resolve o resto) ou uma plataforma tipo Railway (mais simples de operar no dia a dia, cobra em dólar, sem datacenter no Brasil, então latência um pouco maior pros colaboradores). Pra uma equipe pequena operando de dentro do Brasil, com dado financeiro e CPF de cliente, um servidor com datacenter em São Paulo tende a valer mais a pena: menor latência, cobrança mais previsível (evita o preço em dólar variar com a cotação) e, se algo der errado, mais fácil de examinar/justificar onde o dado ficou fisicamente guardado (relevante pra LGPD, embora a lei não exija fisicamente estar no Brasil, só proteção adequada e responsabilização).

**Provedor sugerido: DigitalOcean, região São Paulo** (aparece como opção de região — "São Paulo" — na hora de criar o Droplet). Reputação consolidada, documentação boa, preço transparente e previsível:

- **Droplet de 2 GB RAM / 1 vCPU — US$ 12/mês:** suficiente pra rodar banco + backend + frontend + Caddy juntos numa equipe pequena (poucos colaboradores usando ao mesmo tempo). Ponto de partida razoável.
- **Droplet de 4 GB RAM / 2 vCPU — US$ 24/mês:** mais folga (backup rodando, alguém exportando um relatório grande, período de pico não trava o resto). Recomendo esse se o orçamento permitir — dá margem sem precisar migrar servidor tão cedo.

Dá pra redimensionar o Droplet depois (upgrade sem trocar de servidor), então começar no plano menor e subir se precisar não é uma decisão arriscada.

**Alternativa caso prefira zero manutenção de servidor:** Railway. Suporta Docker e MySQL nativamente, e pra esse tamanho de aplicação (3 serviços, baixo tráfego) fica em torno de US$ 10-15/mês, cobrado por uso. Vantagem: não existe servidor pra você (ou alguém da equipe) atualizar/reiniciar/proteger — a plataforma cuida disso, e o HTTPS também é automático. Desvantagem: sem datacenter no Brasil (mais perto dos EUA), cobrança em dólar, e o `docker-compose.yml` deste projeto precisaria ser adaptado (Railway sobe cada serviço separadamente, não lê o Compose direto). Se optar por essa rota, é melhor pedir ajuda pontual pra fazer essa adaptação — os Dockerfiles de backend/frontend já existem prontos, é "só" configurar 3 serviços na plataforma em vez de 1 comando `docker compose up`.

Provedores brasileiros menores (KingHost, Turbo Cloud, Audaks, LetsCloud) apareceram na pesquisa com preços competitivos em reais e suporte em português — podem valer a pena olhar, mas eu não tenho como avaliar a confiabilidade/qualidade de suporte deles com a mesma segurança que tenho sobre um provedor consolidado como a DigitalOcean; se escolher um desses, vale conferir avaliações recentes antes de comprometer dados de produção.

### Proteção contra bots

Nada disso está configurado ainda. Pra um sistema interno (não é um site público de cadastro em massa), o mais proporcional é colocar o domínio atrás do **Cloudflare no plano gratuito**: troca o DNS do domínio pra apontar pros servidores da Cloudflare, que passa a ficar na frente do seu servidor — bloqueia boa parte do tráfego automatizado/bot antes mesmo de chegar no Caddy, esconde o IP real do servidor, e de brinde ainda dá proteção básica contra DDoS. Não exige nenhuma mudança de código, só configuração de DNS (10-15 minutos). Se quiser fricção extra especificamente na tela de login (ex: reCAPTCHA depois de X tentativas erradas), dá pra adicionar depois — isso aí sim exige mudança de código dos dois lados (frontend + backend) e uma conta Google reCAPTCHA seguindo você mesmo (é uma chave de API que só o dono da conta consegue gerar); avise se quiser que eu prepare esse código quando tiver a chave em mãos.

## Passo a passo do deploy

Num servidor limpo (Ubuntu 22.04 ou mais novo é a escolha mais comum e bem documentada):

1. **Aponte o domínio pro servidor.** No painel do seu registrador de domínio, crie um registro DNS tipo `A` apontando (ex.) `app.foxprime.com.br` pro IP público do servidor. Sem isso, o Caddy (passo 4) não consegue emitir o certificado HTTPS.
2. **Instale o Docker** ([guia oficial](https://docs.docker.com/engine/install/)) — no Ubuntu, o próprio site tem um script de instalação de um comando só.
3. **Clone o projeto e configure o `.env`:**

   ```bash
   git clone <url-do-seu-repositório> "fox-prime"
   cd "fox-prime"
   cp .env.example .env
   ```

   Edite o `.env` da raiz e preencha: `MYSQL_PASSWORD`/`MYSQL_ROOT_PASSWORD` (senhas fortes), `JWT_SECRET`/`ENCRYPTION_KEY`/`HASH_KEY` (gere cada um com `openssl rand -hex 32` — três valores diferentes, nunca reaproveite), `DOMAIN=app.foxprime.com.br` (o domínio real do passo 1), `CORS_ORIGIN=https://app.foxprime.com.br` e `VITE_API_URL=/api`.

4. **Suba o banco, aplique as migrations e faça o build:**

   ```bash
   docker compose up -d db
   docker compose run --rm -v "$(pwd)/backend/prisma:/app/prisma" backend npx prisma migrate deploy
   docker compose up -d --build
   ```

   Na primeira subida o Caddy leva até um minuto pra emitir o certificado HTTPS — acompanhe com `docker compose logs -f caddy` se quiser ver o processo.

5. **Crie o usuário administrador:**

   ```bash
   docker compose run --rm backend npm run seed
   ```

   A senha aparece **uma única vez** no terminal — anote/guarde num cofre de senhas antes de fechar.

6. Acesse `https://app.foxprime.com.br` — frontend e API (em `/api`) ficam os dois atrás do mesmo domínio e certificado.

### HTTPS — o que mudou

Até esta revisão, o `docker-compose.yml` não incluía nenhuma camada de HTTPS: o frontend (nginx) e o backend ficavam expostos diretamente em HTTP puro. Pra um sistema que recebe senha de login, CPF e dado financeiro, isso não é aceitável em produção (qualquer um na mesma rede consegue ler o tráfego, inclusive a senha digitada no login). Corrigido adicionando um serviço `caddy` ao Compose: é o único ponto exposto publicamente (portas 80/443), obtém e renova o certificado HTTPS sozinho (Let's Encrypt, zero configuração manual), e encaminha `/api/*` pro backend e o resto pro frontend — os dois passaram a ficar acessíveis só em `127.0.0.1` (não mais expostos direto pra internet). Como efeito colateral bom: frontend e API passam a viver no mesmo domínio, então o navegador nunca faz requisição entre origens diferentes — elimina de vez qualquer dor de cabeça futura de CORS em produção.

### Backup

Ainda não existe backup automatizado. Antes de operar com clientes de verdade, configure pelo menos isto no servidor (fora do container, no crontab do próprio sistema operacional):

```bash
# crontab -e — roda todo dia às 3h da manhã, mantém 14 dias
0 3 * * * docker compose -f /caminho/completo/para/fox-prime/docker-compose.yml exec -T db mysqldump -u root -p"SUA_MYSQL_ROOT_PASSWORD" foxprime | gzip > /caminho/para/backups/foxprime-$(date +\%Y\%m\%d).sql.gz && find /caminho/para/backups -name "*.sql.gz" -mtime +14 -delete
```

Isso cobre o banco (clientes, empréstimos, pagamentos — tudo cifrado igual está no banco original, então o backup também fica protegido). Os documentos enviados (fotos de identidade, comprovantes) vivem no volume `uploads_data` do Docker — inclua a pasta correspondente (`docker volume inspect fox-prime_uploads_data` mostra o caminho real no host) na mesma rotina, ou copie pra um storage externo (S3, Backblaze B2) periodicamente. O ideal é o backup final não ficar só no mesmo servidor — se o servidor for perdido, o backup local vai junto. Copiar o `.sql.gz` gerado pra algum storage externo (mesmo que manual, semanal, no começo) já resolve o cenário mais grave.

## Checklist antes de anunciar pros colaboradores

- [ ] DNS do domínio apontando pro servidor e `https://` carregando com o cadeado (sem aviso de certificado) no navegador.
- [ ] Login com o usuário admin gerado no seed funcionando, e a senha guardada num cofre (não num arquivo de texto solto).
- [ ] `.env` da produção com segredos **diferentes** dos usados em desenvolvimento/teste local (nunca reaproveitar `JWT_SECRET`/`ENCRYPTION_KEY`/`HASH_KEY` de um ambiente de teste em produção).
- [ ] Backup do banco configurado e testado — rode o comando de restauração uma vez num banco de teste pra confirmar que o arquivo gerado realmente volta.
- [ ] Usuários (`/usuarios`) criados um por colaborador, com o papel certo (ADMIN/OPERADOR/LIBERACAO) e OPERADOR já com a carteira certa atribuída — evite todo mundo logando com a conta admin genérica.
- [ ] Pacotes de empréstimo (`/pacotes`) cadastrados com as condições reais da empresa antes do primeiro cliente.
- [ ] Carteiras (`/carteiras`) criadas com o nome real de cada equipe/território, se a operação já for dividida assim.

## O que foi revisado nesta rodada de segurança

Resumo do que foi conferido e corrigido especificamente pra essa entrada em produção — ver também a seção "Segurança implementada" do `README.md` para o que já estava em vigor antes desta revisão.

**Corrigido:**
- Ausência total de HTTPS na configuração de deploy (ver seção acima) — o achado mais importante desta revisão.
- Dependência `uuid` (usada internamente pelo `exceljs`, biblioteca de exportação Excel) com vulnerabilidade moderada conhecida — travada numa versão corrigida via `overrides` no `package.json`, sem precisar quebrar o `exceljs` numa versão maior. Reexportação de Excel testada de novo depois da troca, sem regressão.

**Conferido e já estava correto** (sem necessidade de mudança): toda rota de escrita tem checagem de permissão por papel no servidor (não só escondida na tela); toda leitura de cliente/empréstimo/parcela/pagamento/documento confere se o registro pertence à carteira de quem pediu, inclusive nos casos de "defesa em profundidade" onde a rota já é restrita por outro motivo; login usa comparação de tempo constante mesmo pra e-mail inexistente (evita descobrir por temporização quais e-mails existem); segredos (`JWT_SECRET`, `ENCRYPTION_KEY`, `HASH_KEY`) são obrigatórios — o servidor recusa iniciar sem eles, nunca com um valor padrão previsível; senha de admin gerada pelo `seed` é aleatória (CSPRNG), nunca um valor fixo tipo "admin123"; nenhuma query SQL crua em lugar nenhum do código (tudo via Prisma, parametrizado); nenhum uso de `dangerouslySetInnerHTML`/`innerHTML`/`eval` no frontend; `.env` nunca foi commitado no histórico do git; Dockerfiles já rodam como usuário sem privilégio (não root) e com `--ignore-scripts` no install (proteção contra supply-chain attack).

**Ainda recomendado, não implementado nesta rodada** (ver "Próximos passos sugeridos" no `README.md` para a lista completa com mais contexto): testes de integração contra um MySQL real (hoje só unitários, com Prisma mockado); autenticação de dois fatores para ADMIN; revogação de sessão antes do token expirar; bloqueio de conta por usuário além do limite por IP já existente; política de retenção/exclusão de dado pessoal (LGPD).

## Checklist item a item (20 pontos)

Pedro pediu uma conferência contra uma lista específica de 20 práticas de segurança. Como o Fox Prime Pay não usa Supabase/Postgres (alguns itens da lista são conceitos específicos dessa combinação), reescrevi cada item pro que ele realmente protege e expliquei como isso é coberto (ou não) nesta arquitetura — em vez de marcar "concluído" numa prática que não existe aqui.

1. **Esconder API keys** — ✅ Já era assim. Não há chave de API de terceiro embutida no app hoje (o único serviço externo chamado é o ViaCEP, que é público e não usa chave). Os segredos que o sistema tem — `JWT_SECRET`, `ENCRYPTION_KEY`, `HASH_KEY`, senha do banco — ficam só no `.env` do servidor, nunca chegam ao navegador. O frontend só recebe `VITE_API_URL`, que não é segredo, é só o endereço da API.
2. **Limpar secrets do git** — ✅ conferido no estado atual (nenhum `.env` real chegou a ser rastreado pelo git, só os `.env.example`) e ✅ nenhuma chave hardcoded em código em nenhum arquivo revisado (tudo passa por `process.env`/`env.ts`). Uma varredura completa do **conteúdo** de todos os commits (não só quais arquivos existem) ficou pendente porque o sandbox onde eu rodo comandos caiu no meio desta sessão — o repositório tem só 2 commits, então o risco é baixo, mas pra ter certeza total rode isto uma vez (não precisa de nada instalado além do git):
   ```bash
   git log -p --all | grep -iE "JWT_SECRET *= *[a-zA-Z0-9]|ENCRYPTION_KEY *= *[0-9a-f]{16}|HASH_KEY *= *[0-9a-f]{16}|MYSQL_ROOT_PASSWORD *= *[a-zA-Z0-9]"
   ```
   Sem saída nenhuma = limpo.
3. **"Chaves públicas" de banco + gerenciar acesso direto** — este item, do jeito que está escrito, é um conceito de Supabase (lá o navegador fala direto com o banco usando uma "anon key" pública). Aqui a arquitetura é diferente por design: o navegador **nunca** fala com o MySQL, só com a API (Express); o banco não tem — nem precisa ter — nenhuma "chave pública". O equivalente ao "gerenciar acesso direto" é garantir que a porta do banco não fique aberta pra internet: já corrigido na rodada anterior (`127.0.0.1:3306:3306` no `docker-compose.yml` — só acessível de dentro do próprio servidor).
4. **RLS (Row Level Security)** — RLS é um recurso nativo do **PostgreSQL** (usado em Supabase); MySQL, o banco deste projeto, não tem esse mecanismo. A garantia equivalente ("cada usuário só acessa os dados que pode") existe aqui na camada de aplicação: toda consulta de cliente/empréstimo/parcela/pagamento passa por um filtro de carteira (`escopoCarteira.ts`) aplicado no servidor, reforçado de novo em toda leitura individual — auditado item por item na rodada anterior, sem furo encontrado. Diferença real a que vale ficar atento: RLS protegeria mesmo num cenário de acesso direto ao banco com a credencial da aplicação comprometida; aqui essa proteção depende do código da aplicação estar correto (é por isso que a checagem dupla — na listagem E na leitura individual — importa tanto).
5. **Criptografia em trânsito e repouso** — ✅ **Repouso:** CPF, RG, telefone, e-mail, endereço, renda etc. cifrados com AES-256-GCM (ver "Criptografia de dados sensíveis" no README) — já existia. ✅ **Trânsito:** era o gap de HTTPS corrigido nesta rodada (ver acima). Nota à parte: a conexão backend↔MySQL roda hoje só dentro da rede interna do Docker (não sai do servidor), então não tem o mesmo risco de tráfego externo — mas se um dia migrar pra um banco gerenciado remoto (ex: DigitalOcean Managed MySQL), aí sim vale adicionar `?ssl=true`/certificado na `DATABASE_URL`, porque nesse cenário a conexão passaria a cruzar a rede de verdade.
6. **Auth server-side** — ✅ Já era assim. Todo pedido autenticado revalida no banco (não confia cegamente no token) — `ativo` e `role` são conferidos a cada requisição, não só no login (ver `auth.middleware.ts`). O frontend esconder botão/menu é só conveniência de UX; a decisão de permitir ou não sempre é checada de novo no servidor.
7. **Restringir acessos (RBAC/ABAC)** — ✅ Já era assim, e já é literalmente os dois: RBAC pelo papel (ADMIN/OPERADOR/LIBERACAO, `permitir()` em cada rota) e ABAC por cima disso (o acesso também depende de um atributo do recurso — a carteira dele — em relação a um atributo de quem pede, não só do papel).
8. **Bloquear mass assignment** — ✅ Já era assim, conferido de novo nesta rodada: todo endpoint de escrita valida com um schema Zod que **whitelist** os campos aceitos (o Zod descarta silenciosamente qualquer campo não declarado no schema — nenhum lugar do código usa `.passthrough()`, que desligaria essa proteção). Casos sensíveis têm reforço extra: `atualizarCliente` apaga manualmente `carteiraId` do payload se quem pediu não for ADMIN, mesmo que o campo venha preenchido no corpo da requisição.
9. **Proteger cookies (HttpOnly/Secure/SameSite)** — não se aplica: o sistema não usa cookie de sessão, o login usa token JWT guardado no `localStorage` e enviado via header `Authorization` (ver README, seção Frontend). Isso troca uma categoria de risco por outra, de propósito: fica **imune a CSRF** (o navegador não anexa esse header sozinho em requisição entre sites, diferente de cookie), mas **dependeria de um XSS** pra alguém roubar o token via JavaScript — e por isso o item 15 (escapar conteúdo) importa tanto aqui: sem XSS em lugar nenhum do frontend (conferido, sem `dangerouslySetInnerHTML`/`innerHTML`/`eval`), essa porta continua fechada.
10. **Hash nas senhas** — ✅ já era bcrypt; custo elevado de 10 pra 12 nesta rodada (mais caro de quebrar por força bruta se o hash vazar, sem invalidar senha de ninguém).
11. **Rate limit** — ✅ Já era assim: 10 tentativas/15min por IP no login, 300/min por IP no resto da API. Limitação já documentada: é por IP, não por conta — um ataque distribuído por vários IPs contra um e-mail especifico não seria pego por essa camada (ver "Próximos passos" no README).
12. **Bot protection** — ⚠️ em aberto, não dá pra fazer sozinho (depende de uma conta externa sua). Recomendação registrada acima ("Proteção contra bots").
13. **Queries parametrizadas** — ✅ Já era assim, reconferido: zero ocorrência de `$queryRaw`/`$executeRaw` no projeto inteiro — 100% via Prisma (parametrizado por padrão).
14. **Validação de inputs** — ✅ Já era assim: Zod em todo endpoint de escrita, incluindo validação de formato (e-mail, data, CEP) e regra de negócio (dígito verificador de CPF, não só o tamanho).
15. **Escapar conteúdo (XSS)** — ✅ React escapa tudo que renderiza por padrão, e zero uso de `dangerouslySetInnerHTML` no projeto. Ao revisar este item com mais cuidado achei uma variante que ainda não tinha sido conferida — **corrigida nesta rodada**: os relatórios exportados em Excel não escapavam célula de texto vinda de dado do cliente (nome, observações), o que abre uma categoria diferente de ataque ("formula injection" — uma célula começando com `=` roda como fórmula ao abrir no Excel, não como texto). Corrigido prefixando essas células com apóstrofo quando começam com `=`, `+`, `-`, `@` ou tab.
16. **Restringir uploads** — ✅ já existia (allowlist de extensão + mimetype + limite de tamanho); **reforçado nesta rodada** com a checagem de assinatura binária que faltava (magic bytes) — extensão e mimetype são informados por quem envia o arquivo (dá pra forjar); agora o servidor também lê os primeiros bytes do arquivo salvo e confere contra o formato real, rejeitando (e apagando) o que não bate.
17. **Trim de respostas de API** — ✅ Já era assim nos pontos sensíveis: hash de senha (`senhaHash`) nunca é selecionado em nenhuma consulta que vira resposta (conferido com busca no código inteiro); os hashes internos de busca (`cpfHash`, `telefoneHash`) são removidos explicitamente antes de qualquer resposta de cliente.
18. **Security headers** — ✅ já existia parte (`helmet` no backend, headers básicos no nginx do frontend); **completado nesta rodada** com CSP e HSTS explícitos no Caddy (a borda pública única agora) — script restrito à própria origem, sem inline nem eval.
19. **Forçar HTTPS** — ✅ resolvido nesta rodada junto com o item 5: o Caddy redireciona HTTP→HTTPS automaticamente (comportamento padrão dele pra qualquer domínio configurado, sem precisar de diretiva extra) e HSTS garante que o navegador nem tente HTTP de novo depois da primeira visita.
20. **Scan de dependências** — ✅ `npm audit` limpo nos dois pacotes (backend zero vulnerabilidades depois do fix do `uuid`; frontend já estava zero). Ainda vale configurar isso pra rodar sozinho a cada mudança (ver "Integração contínua" nos próximos passos do README) em vez de só numa conferência manual como esta.

**Sobre a verificação automática desta rodada:** o ambiente onde eu rodo `npm test`/`typecheck`/`build` caiu no meio desta sessão (falha de infraestrutura do lado de cá, sem relação com o código) e não voltou a tempo de reverificar as mudanças de hoje (checagem de assinatura de arquivo, sanitização do Excel, custo do bcrypt, Caddyfile). São mudanças pequenas e isoladas, revisadas com cuidado, mas — diferente das rodadas anteriores — não confirmei rodando de verdade. Antes de subir pra produção, rode `cd backend && npm run typecheck && npm test` uma vez; se tiver Docker à mão, `docker compose up -d --build` já testa a integração completa (inclusive o Caddy emitindo certificado).
