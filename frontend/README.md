# Fox Prime Pay · Frontend

Painel web do Fox Prime Pay, feito com **React 19**, **Vite**, **TypeScript** e
**Tailwind CSS v4**. Para a visão geral do sistema, veja o [README principal](../README.md).

## Como rodar

```bash
npm install
cp .env.example .env   # VITE_API_URL (padrão: http://localhost:3333/api)
npm run dev            # http://localhost:5173
```

| Comando           | Descrição                                          |
| ----------------- | -------------------------------------------------- |
| `npm run dev`     | Servidor de desenvolvimento com recarga automática |
| `npm run build`   | Checagem de tipos e build de produção em `dist/`   |
| `npm run preview` | Serve o build localmente                           |
| `npm run lint`    | Lint com oxlint                                    |

Em produção, use `VITE_API_URL=/api`: o Caddy serve o painel e a API no mesmo domínio. A
variável é lida no momento do build.

## Telas

| Rota                      | Tela                               | Perfis          |
| ------------------------- | ---------------------------------- | --------------- |
| `/`                       | Dashboard                          | ADMIN           |
| `/clientes`               | Clientes, com busca e filtros      | Todos           |
| `/clientes/classificacao` | Clientes bons, neutros e ruins     | Todos menos VENDEDOR |
| `/clientes/:id`           | Detalhe do cliente                 | Todos           |
| `/emprestimos`            | Empréstimos e renovações           | Todos           |
| `/emprestimos/novo`       | Novo empréstimo ou renovação       | ADMIN, OPERADOR, VENDEDOR |
| `/emprestimos/:id`        | Detalhe do empréstimo e pagamentos | Todos           |
| `/liberacao`              | Fila de liberação                  | Todos menos VENDEDOR |
| `/inadimplencia`          | Parcelas em atraso                 | Todos menos VENDEDOR |
| `/relatorio-carteira`     | Relatório da carteira              | ADMIN           |
| `/notificacoes`           | Central de notificações            | Todos menos VENDEDOR |
| `/pacotes`                | Pacotes de empréstimo              | Todos menos VENDEDOR (edição: ADMIN) |
| `/usuarios`               | Usuários                           | ADMIN           |
| `/carteiras`              | Carteiras                          | ADMIN           |
| `/relatorios`             | Relatórios em PDF e Excel          | ADMIN           |

## Estrutura

```
src/
├── pages/        # uma tela por arquivo
├── components/   # Layout (sidebar e header), PageHeader, Tabs, StatusBadge,
│                 # ClienteSearchSelect, ProtectedRoute e ícones SVG
├── context/      # AuthContext (sessão) e ThemeContext (tema claro e escuro)
├── lib/          # cliente da API, consulta de CEP e formatação
└── types/        # tipos compartilhados
```

## Sistema visual

- Sidebar escura, header com busca global (nome, CPF ou telefone) e título por página.
- Tema claro e escuro, com alternância manual.
- Paleta centralizada em `src/index.css` (tokens `--color-sidebar-*`). Trocar a identidade
  visual não exige mexer em componentes.
- Ícones em SVG próprios (`components/icons.tsx`), sem biblioteca externa.
- Cadastro de cliente em modal com abas (Dados, Endereço, Documentos, Informações adicionais)
  e preenchimento de endereço pelo CEP (ViaCEP).

## Docker

O `Dockerfile` gera o build com Node e serve os arquivos estáticos com Nginx
(`nginx.conf`, com fallback de SPA e headers de segurança). Ele é usado pelo
`docker-compose.yml` da raiz do projeto.
