# Segurança

O Fox Prime Pay lida com CPF, endereço, renda e dados financeiros de pessoas reais. Este
documento descreve os controles implementados e os pontos que ainda precisam de atenção.

Para a configuração do servidor em produção (HTTPS, firewall, backup), veja
[`DEPLOY.md`](../DEPLOY.md).

## Autenticação e sessão

- JWT sem valor padrão no código: o servidor não inicia sem `JWT_SECRET`.
- Senhas com bcrypt, custo 12. Senha nunca é criptografada de forma reversível, apenas
  comparada por hash.
- Rate limiting no login: 10 tentativas a cada 15 minutos por IP.
- **Sessão revalidada a cada requisição:** o middleware confere `ativo` e `role` do usuário
  no banco em toda chamada. Um usuário desativado ou rebaixado perde o acesso imediatamente.
- No frontend, token inválido ou expirado desloga e volta para o login. A autenticação usa
  header Bearer (não cookie), o que evita CSRF.
- O sistema recusa rebaixar ou desativar o último ADMIN ativo.

## Autorização

- Permissões por perfil (ADMIN, OPERADOR, LIBERAÇÃO, VENDEDOR) aplicadas nas rotas do servidor, não
  apenas escondidas na tela.
- **Escopo por carteira:** o filtro do OPERADOR e do VENDEDOR é aplicado em toda listagem e conferido de
  novo em toda leitura individual. Registro de outra carteira responde 404.
- O perfil LIBERAÇÃO só escreve em duas coisas: cadastrar cliente (com documentos) e anexar o
  comprovante de liberação. O VENDEDOR só cadastra cliente (com documentos) e cria empréstimo.
- Cancelamento de empréstimo, edição manual de parcela e relatórios gerais são exclusivos de
  ADMIN.
- Uma parcela só é quitada pelo endpoint de pagamento, que registra o valor, recalcula a
  classificação e grava auditoria.

## Criptografia de dados pessoais

Os seguintes campos ficam **cifrados em repouso** com AES-256-GCM:

- do cliente: CPF, RG, data de nascimento, telefone, WhatsApp, e-mail, endereço completo,
  renda e observações;
- do usuário do sistema: e-mail.

Nome, cidade, estado e profissão ficam em texto plano, pois são usados em buscas e relatórios
agregados.

A criptografia é feita nos controllers, antes de gravar e depois de ler. Para o restante do
sistema os campos parecem texto normal.

CPF, telefone e e-mail de usuário têm também uma coluna de hash (HMAC-SHA256, determinístico
e irreversível), que garante unicidade e permite login e busca sem guardar o valor original.
Por isso, **a busca por CPF ou telefone exige o valor completo**; busca por nome continua
aceitando trechos.

> [!WARNING]
> `ENCRYPTION_KEY` e `HASH_KEY` precisam ser diferentes e guardadas em cofre de senhas. Se
> forem perdidas ou trocadas depois que houver dados, os campos cifrados não poderão mais ser
> lidos.

## Transporte e headers

- O Caddy é o único serviço exposto (portas 80 e 443) e emite e renova o certificado HTTPS
  sozinho. Backend e frontend escutam apenas em `127.0.0.1` e na rede interna do Docker.
- **HSTS** de 1 ano e **Content-Security-Policy** configurados no `Caddyfile`: `script-src`
  restrito a `'self'` e `connect-src` liberando apenas o próprio domínio e a API pública do
  ViaCEP (preenchimento de endereço).
- `helmet` no backend, CORS restrito a `CORS_ORIGIN` e limite de 1 MB no corpo JSON.

## Upload de documentos

- Allowlist de extensão e mimetype: PDF, JPG, PNG, WEBP, DOC e DOCX.
- **Verificação da assinatura binária real** (`utils/fileSignature.ts`): os primeiros bytes
  do arquivo salvo são conferidos contra o formato declarado. Um executável renomeado para
  `.pdf` é rejeitado e apagado.
- Documentos e relatórios são baixados por requisição autenticada, nunca por link direto.

## Banco de dados e erros

- Nenhuma query SQL crua: todo acesso passa pelo Prisma, com parâmetros.
- Respostas de erro não expõem stack trace nem detalhes do banco. Erros do Prisma (CPF
  duplicado, exclusão com vínculos) viram mensagens amigáveis.

## Auditoria

Criação e alteração de clientes, empréstimos, pagamentos e parcelas, e exportação de
relatórios, ficam registradas. Os logs de alteração de cliente guardam **quais campos**
mudaram, não os valores, para não expor dado sensível em texto plano.

## Relatórios

- Exportação de dados de vários clientes de uma vez é restrita a ADMIN.
- **Proteção contra formula injection:** textos que começam com `=`, `+`, `-`, `@` ou tab
  recebem um apóstrofo antes de virar célula no Excel (`sanitizarCelulaTexto`).

## Dependências

`npm audit` limpo no backend e no frontend. A vulnerabilidade na cadeia `exceljs → uuid` foi
resolvida com `overrides` no `package.json` do backend.

## Pontos de atenção

- **Backup externo:** o banco e os documentos enviados (volume `uploads_data`) precisam de
  cópia automática para fora do servidor. `DEPLOY.md` traz um ponto de partida com
  `mysqldump`.
- **Encerramento de sessão:** um token roubado vale até expirar (8 h). Um campo
  `tokenVersion` no usuário, conferido no middleware, permitiria derrubar sessões.
- **Bloqueio por conta:** o limite de login é por IP; falta um contador de tentativas por
  conta.
- **Dois fatores** para administradores.
- **Rotação de chaves:** hoje a chave de criptografia é fixa; girar exige decifrar e
  regravar todos os dados.
- **LGPD:** falta definir por quanto tempo os dados pessoais são guardados após o fim do
  relacionamento e um fluxo de exclusão ou anonimização a pedido do titular.
