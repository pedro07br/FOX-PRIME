<div align="center">

<img src="frontend/public/logo-full.png" alt="Fox Prime Pay" width="200" />

# Fox Prime Pay

**Sistema interno de gestão de empréstimos**

Controle de clientes, contratos, parcelas, pagamentos e inadimplência em um único painel,
com acesso por perfil, dados sensíveis criptografados e relatórios prontos para exportar.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?logo=prisma&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8-4479A1?logo=mysql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

[Funcionalidades](#funcionalidades) ·
[Perfis de acesso](#perfis-de-acesso) ·
[Tecnologias](#tecnologias) ·
[Como rodar](#como-rodar) ·
[Deploy](#deploy) ·
[Documentação](#documentação)

</div>

---

## Sobre

O **Fox Prime Pay** é o painel administrativo usado pela equipe da Fox Prime Pay
([foxprimepay.com.br](https://foxprimepay.com.br)) para operar a carteira de empréstimos do
dia a dia: cadastrar clientes, liberar contratos, acompanhar vencimentos, registrar
pagamentos e identificar inadimplência.

É um sistema de uso **interno**, acessado apenas por colaboradores autenticados. Cada
operador enxerga somente a própria carteira de clientes, e toda regra de permissão é
validada no servidor.

## Funcionalidades

| Área                         | O que faz                                                                                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Clientes**                 | Cadastro completo com documentos anexos, busca por nome, CPF ou telefone, e classificação automática (bom, neutro, ruim) pelo histórico de pagamento. |
| **Pacotes de empréstimo**    | Condições padrão da empresa (valor, taxa, juros simples, compostos ou total sobre o valor, parcelas, contrato mensal ou diário, multas), com prévia do valor total.        |
| **Empréstimos**              | Contrato sempre criado a partir de um pacote, cronograma de parcelas gerado automaticamente e renovação vinculada ao contrato anterior.               |
| **Liberação**                | Fila de contratos pendentes. O empréstimo só fica ativo depois que o comprovante do Pix ou da transferência é anexado.                                |
| **Pagamentos**               | Pagamento total ou parcial, comprovante opcional e quitação automática do contrato quando todas as parcelas são pagas.                                |
| **Cobrança automática**      | Rotina a cada 15 minutos que marca atrasos, aplica multa por hora no dia do vencimento e multa e juros de mora a partir do dia seguinte.              |
| **Carteiras**                | Agrupamento de clientes por operador, com filtro aplicado no servidor em todas as telas e relatórios.                                                 |
| **Dashboard**                | Indicadores do dia, vencimentos dos próximos 7 dias e gráfico de valor emprestado e recebido em 6 ou 12 meses.                                        |
| **Relatórios**               | Empréstimos, inadimplência, financeiro por período, extrato de cliente, classificação e relatório da carteira, em PDF ou Excel.                       |
| **Notificações e auditoria** | Alertas de pagamento não registrado e histórico de quem criou ou alterou cada registro.                                                               |

As regras completas (cálculo de juros, atraso, classificação, liberação e renovação) estão em
[`docs/REGRAS-DE-NEGOCIO.md`](docs/REGRAS-DE-NEGOCIO.md).

## Perfis de acesso

| Perfil        | Escopo                              | Pode                                                                                                                                 |
| ------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **ADMIN**     | Todas as carteiras                  | Tudo: Dashboard e Relatórios (exclusivos dele), usuários, carteiras e pacotes, cancelar empréstimos, excluir clientes e editar parcelas. |
| **OPERADOR**  | Somente a própria carteira          | Cadastrar e editar clientes, criar empréstimos, registrar pagamentos e anexar documentos. Não cancela contratos nem exclui clientes.     |
| **LIBERAÇÃO** | Todas as carteiras                  | Consultar clientes e contratos, cadastrar clientes novos (escolhendo a carteira) e anexar o comprovante de liberação.                   |
| **VENDEDOR**  | Somente a própria carteira (obrigatória) | Só cadastrar clientes (entram na carteira dele) e abrir empréstimos novos. Não vê Dashboard, Relatórios, cobrança nem liberação.  |

Clientes e empréstimos mostram "Cadastrado por <nome completo>", e o empréstimo mostra também quem o liberou.

## Tecnologias

| Camada             | Tecnologias                                                                  |
| ------------------ | ---------------------------------------------------------------------------- |
| **Backend**        | Node.js, Express, TypeScript, Prisma ORM, MySQL, Zod, node-cron              |
| **Frontend**       | React 19, Vite, TypeScript, Tailwind CSS v4, React Router, Recharts          |
| **Autenticação**   | JWT, bcrypt, permissões por perfil revalidadas a cada requisição             |
| **Relatórios**     | pdfkit (PDF) e exceljs (Excel)                                               |
| **Segurança**      | helmet, rate limiting, AES-256-GCM para dados pessoais, CSP e HSTS           |
| **Infraestrutura** | Docker Compose, Nginx (frontend), Caddy (HTTPS automático com Let's Encrypt) |
| **Testes**         | Vitest                                                                       |

### Arquitetura

```
                ┌──────────────────────────────┐
  Navegador ──▶ │  Caddy  (HTTPS, portas 80/443) │
                └──────────────┬───────────────┘
                   /api        │        demais rotas
              ┌────────────────┴────────────────┐
              ▼                                 ▼
     ┌─────────────────┐              ┌──────────────────┐
     │ Backend  :3333  │              │ Frontend (Nginx) │
     │ Express + Prisma│              │  React + Vite    │
     └────────┬────────┘              └──────────────────┘
              ▼
     ┌─────────────────┐
     │     MySQL       │
     └─────────────────┘
```

Somente o Caddy fica exposto à internet. Backend e frontend respondem apenas na rede interna
do Docker.

## Como rodar

### Pré-requisitos

- **Com Docker (recomendado):** Docker e Docker Compose.
- **Sem Docker:** Node.js 22 (ou 20+) e um banco MySQL 8.

### Opção 1: Docker Compose

```bash
git clone https://github.com/pedro07br/FOX-PRIME.git
cd FOX-PRIME
cp .env.example .env
```

Preencha o `.env` da raiz. Gere `JWT_SECRET`, `ENCRYPTION_KEY` e `HASH_KEY` com
`openssl rand -hex 32`, **um valor diferente para cada**.

```bash
docker compose up -d --build                  # sobe banco, API e frontend (as migrations rodam sozinhas)
docker compose run --rm backend npm run seed  # cria o usuário administrador (só na primeira vez)
```

| Serviço  | Endereço                  |
| -------- | ------------------------- |
| Frontend | http://localhost:8080     |
| API      | http://localhost:3333/api |

Para parar: `docker compose down`. Os dados ficam salvos nos volumes e só são apagados
com `docker compose down -v`.

> [!NOTE]
> O Compose exige `DOMAIN` preenchido. Para testar na sua máquina, use `DOMAIN=localhost` e
> suba só os serviços da aplicação: `docker compose up -d --build db backend frontend`.

### Opção 2: rodando cada parte manualmente

**Backend**

```bash
cd backend
npm install
cp .env.example .env          # preencha DATABASE_URL, JWT_SECRET, ENCRYPTION_KEY e HASH_KEY
npx prisma migrate deploy     # cria as tabelas
npm run seed                  # cria o usuário administrador
npm run dev                   # API em http://localhost:3333
```

**Frontend**

```bash
cd frontend
npm install
cp .env.example .env          # VITE_API_URL (padrão: http://localhost:3333/api)
npm run dev                   # painel em http://localhost:5173
```

### Primeiro acesso

O `npm run seed` cria o administrador `admin@foxprime.com` (ou o e-mail de `ADMIN_SEED_EMAIL`)
com uma **senha aleatória exibida uma única vez no terminal**. Para definir a senha você
mesmo, preencha `ADMIN_SEED_SENHA` antes de rodar o seed.

> [!WARNING]
> Guarde `ENCRYPTION_KEY` e `HASH_KEY` em um cofre de senhas. Se forem perdidas ou trocadas
> depois que houver dados, os campos criptografados (CPF, e-mail, telefone, endereço) não
> poderão mais ser lidos.

### Variáveis de ambiente

| Variável                      | Descrição                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `DATABASE_URL`                | Conexão MySQL (somente na execução manual).                                    |
| `MYSQL_*`                     | Banco, usuário e senhas do MySQL (somente no Docker).                          |
| `JWT_SECRET`                  | Chave de assinatura dos tokens. Obrigatória.                                   |
| `ENCRYPTION_KEY` / `HASH_KEY` | Chaves da criptografia dos dados pessoais. Obrigatórias e diferentes entre si. |
| `CORS_ORIGIN`                 | Domínios autorizados a chamar a API.                                           |
| `VITE_API_URL`                | Endereço da API usado pelo navegador (`/api` em produção).                     |
| `DOMAIN`                      | Domínio público usado pelo Caddy para emitir o certificado HTTPS.              |
| `VENCIMENTO_CRON`             | Frequência da rotina de vencimentos (padrão: a cada 15 minutos).               |
| `MAX_UPLOAD_SIZE_MB`          | Tamanho máximo de documentos enviados (padrão: 10 MB).                         |

Os arquivos `.env.example` da raiz, de `backend/` e de `frontend/` trazem todas as opções comentadas.

## Testes

```bash
cd backend
npm test             # executa a suíte uma vez
npm run test:watch   # modo contínuo durante o desenvolvimento
npm run typecheck    # checagem de tipos
```

Os testes unitários cobrem o cálculo financeiro (juros, cronogramas mensal e diário, multas
por hora e por dia), a classificação de clientes e a geração dos relatórios em PDF e Excel.
Não é preciso ter um banco rodando.

## Deploy

O guia completo de produção está em [**`DEPLOY.md`**](DEPLOY.md): hospedagem recomendada
(VPS em São Paulo), passo a passo com HTTPS automático, backup do banco e checklist antes de
liberar o acesso para a equipe.

Resumo: em um servidor com Docker e o DNS do domínio apontando para ele, preencha o `.env`
com `DOMAIN`, `CORS_ORIGIN=https://<domínio>` e `VITE_API_URL=/api`, e rode
`docker compose up -d --build`. O Caddy emite o certificado na primeira subida.

## Estrutura do projeto

```
FOX-PRIME/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma       # modelo de dados
│   │   ├── migrations/         # histórico de migrations
│   │   └── seed.ts             # cria o administrador inicial
│   ├── src/
│   │   ├── config/             # variáveis de ambiente validadas e cliente Prisma
│   │   ├── controllers/        # regras de cada recurso
│   │   ├── routes/             # rotas REST
│   │   ├── services/           # cálculo financeiro, classificação, relatórios, criptografia
│   │   ├── jobs/               # rotina de vencimentos
│   │   ├── middlewares/        # autenticação, permissões, upload, rate limit, erros
│   │   └── utils/              # JWT, criptografia, validação de CPF, assinatura de arquivos
│   ├── Dockerfile
│   └── docker-entrypoint.sh    # aplica as migrations e inicia o servidor
├── frontend/
│   ├── src/
│   │   ├── pages/              # telas do painel
│   │   ├── components/         # layout, tabelas, badges, ícones
│   │   ├── context/            # sessão do usuário
│   │   └── lib/                # cliente da API e formatação
│   ├── Dockerfile
│   └── nginx.conf
├── docs/
│   ├── REGRAS-DE-NEGOCIO.md
│   └── SEGURANCA.md
├── Caddyfile                   # HTTPS e headers de segurança
├── docker-compose.yml
└── DEPLOY.md
```

## Documentação

| Documento                                                | Conteúdo                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`DEPLOY.md`](DEPLOY.md)                                 | Hospedagem, publicação com HTTPS, backup e checklist de produção          |
| [`docs/REGRAS-DE-NEGOCIO.md`](docs/REGRAS-DE-NEGOCIO.md) | Cálculos, fluxo de liberação, cobrança, classificação, carteiras e perfis |
| [`docs/SEGURANCA.md`](docs/SEGURANCA.md)                 | Controles de segurança, criptografia de dados e pontos de atenção         |
| [`frontend/README.md`](frontend/README.md)               | Detalhes do frontend e do sistema visual                                  |

## Roadmap

- [ ] Edição de cliente pelo painel (hoje só pela API)
- [ ] Backup automático do banco e dos documentos para um armazenamento externo
- [ ] Autenticação em dois fatores para administradores
- [ ] Encerramento remoto de sessão e bloqueio de conta após tentativas inválidas
- [ ] Testes de integração contra um MySQL real
- [ ] Integração contínua (testes e typecheck a cada push)
- [ ] Política de retenção e exclusão de dados pessoais (LGPD)
- [ ] Rotação das chaves de criptografia

---

<div align="center">
<sub>© Fox Prime Pay. Software proprietário de uso interno. Todos os direitos reservados.</sub>
</div>
