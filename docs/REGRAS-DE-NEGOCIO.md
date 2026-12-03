# Regras de negócio

Referência das regras implementadas no Fox Prime Pay. Todas são validadas no servidor; o
frontend apenas reflete o que a API permite.

**Sumário**

1. [Pacotes de empréstimo](#1-pacotes-de-empréstimo)
2. [Empréstimos e cronograma](#2-empréstimos-e-cronograma)
3. [Fluxo de liberação](#3-fluxo-de-liberação)
4. [Pagamentos](#4-pagamentos)
5. [Atraso, multas e juros de mora](#5-atraso-multas-e-juros-de-mora)
6. [Renovação](#6-renovação)
7. [Classificação de clientes](#7-classificação-de-clientes)
8. [Carteiras](#8-carteiras)
9. [Perfis de usuário](#9-perfis-de-usuário)
10. [Dashboard, notificações e relatórios](#10-dashboard-notificações-e-relatórios)

---

## 1. Pacotes de empréstimo

O pacote (`PacoteEmprestimo`, rotas `/api/pacotes`) é a **fonte única das condições
financeiras** de um contrato. Guarda valor, taxa, tipo de juros, quantidade de parcelas,
tipo de contrato (mensal ou diário), horário-limite de pagamento e percentuais de multa e mora.

- **Tipos de juros:** `SIMPLES` e `COMPOSTO` usam a taxa como % **por parcela**
  (total = valor × (1 + taxa × parcelas) ou valor × (1 + taxa)^parcelas). `TOTAL` usa a
  taxa como % **sobre o valor no contrato inteiro**, sem depender do número de parcelas
  (total = valor × (1 + taxa)). Ex.: R$ 650 com juros total de 100% (2x) em 24 parcelas dá
  R$ 1.300, ou 23 parcelas de R$ 54,17 e a última de R$ 54,09. No formulário, o juros total
  pode ser digitado em % ou como multiplicador (2 = paga o dobro).
- Taxa, multa e mora aceitam até 4 casas decimais (ex.: 4,1656%).

- Cadastro e edição são exclusivos de ADMIN.
- A API devolve junto `valorTotalEstimado`, `valorJurosEstimado` e `valorParcelaEstimado`. A
  tela `/pacotes` recalcula essa prévia a cada alteração do formulário.
- Há um teto de R$ 99.999.999,99 para o valor total. Juros compostos com taxa alta e muitas
  parcelas crescem de forma exponencial; o pacote é recusado com uma explicação clara em vez
  de falhar depois, na criação do empréstimo.
- Pacote inativo não pode ser usado em empréstimo novo.
- Pacote já usado em algum empréstimo não pode ser apagado, apenas desativado, para preservar
  o histórico.

## 2. Empréstimos e cronograma

- `POST /api/emprestimos` exige um cliente e um pacote. Todos os valores financeiros são
  derivados do pacote no servidor; nada do corpo da requisição é usado para isso.
- O valor total e as parcelas são calculados automaticamente (juros simples, compostos ou total). A
  última parcela absorve a diferença de arredondamento.
- **Tipo de contrato:** `MENSAL` gera parcelas mês a mês; `DIARIO` gera parcelas em dias
  corridos, voltado para o modelo de pagamento por diária.
- **Primeiro vencimento:** sempre depois da data de contratação. O formulário sugere o dia
  seguinte automaticamente, e a API recusa (400) uma data igual ou anterior.
- **Domingo não é dia de pagamento:** se a sugestão de primeiro vencimento cair em um
  domingo, passa para segunda. No contrato diário, qualquer parcela que cairia em domingo é
  empurrada um dia. Contratos mensais não são afetados.
- **Um empréstimo em andamento por cliente:** a API recusa criar um contrato (novo ou
  renovação) enquanto o cliente tiver outro em `EM_ANALISE`, `ATIVO` ou `ATRASADO`.
- O formulário de novo empréstimo usa busca de cliente por nome com autocomplete
  (`ClienteSearchSelect`).
- Cancelamento (`status: "CANCELADO"`) é exclusivo de ADMIN.

## 3. Fluxo de liberação

Todo empréstimo nasce como **Pendente de liberação** (`EM_ANALISE`). As parcelas já existem,
mas o dinheiro ainda não foi considerado enviado.

- O contrato só passa para **Ativo** quando o comprovante (print ou PDF do Pix ou da
  transferência) é anexado em `POST /api/emprestimos/:id/comprovante`. Esse upload preenche
  `dataLiberacao` e é o único caminho para `ATIVO`.
- Quem anexa: ADMIN, OPERADOR (própria carteira) e LIBERAÇÃO. O VENDEDOR não libera dinheiro.
- **Data em que o dinheiro saiu** (`dataLiberacao`, opcional no upload, padrão = hoje): não
  pode ser no futuro nem antes da contratação. Se o 1º vencimento já passou nessa data, o
  cronograma inteiro é adiado pelos dias entre a contratação e a liberação (pulando domingo no
  diário). Para cadastrar um contrato antigo que já estava rodando, informe o dia real da
  liberação: assim os vencimentos digitados são mantidos e as parcelas vencidas já entram com
  encargos. No formulário de novo empréstimo com "já enviei o dinheiro", a data usada é a da
  contratação.
- A troca manual de status (ADMIN) só serve para cancelar; não existe atalho para Ativo.
- A tela `/liberacao` lista os contratos pendentes, com contador na barra lateral e há
  quantos dias cada um está na fila.
- Enquanto pendente, o contrato fica fora da rotina de cobrança, não aceita pagamento e não
  entra nos totais de "valor emprestado" e "valor em aberto" do dashboard.

## 4. Pagamentos

- Pagamento total ou parcial em `POST /api/pagamentos` (multipart), com incremento atômico no
  banco para evitar perda de atualização em registros simultâneos.
- O status da parcela é atualizado automaticamente, e o empréstimo é quitado quando todas as
  parcelas são pagas.
- Recusa pagamento em contrato pendente de liberação ou cancelado, e recusa valor maior que o
  saldo devedor da parcela (a mensagem informa o saldo correto).
- Comprovante opcional, salvo como documento `COMPROVANTE_PAGAMENTO` vinculado ao pagamento.
- O campo **Observação** registra quem de fato pagou quando não foi o próprio cliente, e o
  histórico mostra qual colaborador registrou cada pagamento.
- Uma parcela só é marcada como paga por esse endpoint. A edição manual de parcela
  (`PUT /api/parcelas/:id`, ADMIN) altera apenas observações e os status
  pendente/atrasado/cancelado, e não permite voltar para pendente uma parcela que já recebeu
  pagamento.

## 5. Atraso, multas e juros de mora

Uma rotina agendada (`node-cron`, padrão a cada 15 minutos, configurável em
`VENCIMENTO_CRON`, com proteção contra execuções sobrepostas) verifica os vencimentos.

**Camada 1: multa por hora, no dia do vencimento (opcional, por pacote).** A partir do
horário-limite, soma um valor a cada hora completa, fixo em R$ ou percentual do saldo
(`multaHoraAtrasoTipo` e `multaHoraAtrasoValor`), até um número máximo de vezes ou até
meia-noite (`multaHoraAtrasoLimiteVezes`; 0 desativa a camada). Nesse período a parcela
continua **Pendente**. `Parcela.horasAtraso` guarda quantas horas foram cobradas.

**Camada 2: multa e juros de mora por dia, a partir do dia seguinte.** A parcela passa a
**Atrasado**, com multa (padrão 2%) e juros de mora ao dia (padrão 0,033%) calculados sobre o
saldo devedor, não sobre o valor original. O valor da camada 1 fica congelado e é somado.

A rotina também:

- cria a notificação "pagamento não registrado", apenas para conferência, sem presumir
  inadimplência;
- confere o status da parcela no momento de gravar, para não sobrescrever um pagamento
  registrado no meio da execução;
- ignora contratos pendentes de liberação ou cancelados.

## 6. Renovação

- Disponível quando um contrato está **QUITADO**, pelo botão **Renovar** no detalhe do
  empréstimo ou na lista de empréstimos do cliente.
- Abre `/emprestimos/novo` com o cliente já selecionado e travado, exibindo o contrato de
  origem.
- O servidor confere que o contrato de origem é do mesmo cliente e está quitado. O vínculo
  fica em `Emprestimo.renovadoDeId`, e os dois contratos mostram link um para o outro.
- `GET /api/emprestimos?renovacao=true` (botão **Renovações** em `/emprestimos`) lista só as
  renovações.

## 7. Classificação de clientes

| Classificação | Regra                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| **RUIM**      | Alguma parcela não cancelada já chegou a 3 ou mais dias de atraso, mesmo que tenha sido paga depois. |
| **BOM**       | Nunca caiu na regra acima e já quitou 2 ou mais empréstimos.                                         |
| **NEUTRO**    | Demais casos (cliente novo ou com apenas um empréstimo quitado).                                     |

- A classificação automática é recalculada ao registrar pagamento, quando a rotina marca um
  atraso, quando o status de um empréstimo ou parcela muda e ao abrir o perfil do cliente.
- O ADMIN pode sobrepor o valor manualmente (`PATCH /api/clientes/:id/classificacao`). A
  classificação exibida é a manual quando existir.
- As listagens leem o valor gravado. `POST /api/clientes/recalcular-classificacoes` (ADMIN,
  botão "Recalcular agora" em `/clientes/classificacao`) recalcula todos de uma vez.
- `/clientes` aceita os filtros `?classificacao=BOM|RUIM|NEUTRO` e `?carteiraId=`.

## 8. Carteiras

A carteira agrupa clientes e, por consequência, os empréstimos, parcelas, pagamentos e
documentos deles. É o mecanismo pelo qual cada operador vê apenas os próprios clientes.

- **OPERADOR** e **VENDEDOR** ficam ligados a exatamente uma carteira (`Usuario.carteiraId`),
  atribuída por um ADMIN (obrigatória para os dois). Toda listagem é filtrada no servidor e
  todo cliente novo entra na carteira dele; sem carteira, o cadastro de cliente é recusado.
  Assim um vendedor não enxerga nem pega cliente de outra carteira.
- Acessar pelo ID um registro de outra carteira responde **404**, não 403, para não confirmar
  que o registro existe.
- **ADMIN e LIBERAÇÃO** não têm carteira própria e podem filtrar por `?carteiraId=`. Ao
  cadastrar um cliente, escolhem a carteira dele.
- Um cliente pertence a uma única carteira, e o CPF é único no banco inteiro: não é possível
  cadastrar a mesma pessoa em outra carteira.
- Só o ADMIN muda a carteira de um cliente existente (`PUT /api/clientes/:id`, hoje apenas
  pela API).
- Em `/carteiras` (ADMIN), uma carteira sem vínculos é apagada; com clientes ou usuários, é
  apenas desativada.

## 9. Perfis de usuário

| Perfil        | Escopo                      | Permissões                                                                                                                                  |
| ------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **ADMIN**     | Todas as carteiras          | Acesso total: usuários, carteiras e pacotes, exclusão de cliente, cancelamento de empréstimo, edição manual de parcela e relatórios gerais. |
| **OPERADOR**  | Própria carteira            | Cadastra e edita clientes, cria empréstimos, registra pagamentos e anexa documentos. Não cancela empréstimo nem exclui cliente.             |
| **LIBERAÇÃO** | Todas as carteiras          | Consulta clientes, empréstimos, carteiras e notificações. Cadastra clientes novos (e anexa os documentos deles) e anexa o comprovante de liberação. Não edita cadastro nem cria empréstimo. |
| **VENDEDOR**  | Própria carteira            | Só cadastra clientes (entram na carteira dele) e cria empréstimos novos ou renovações. Vê os clientes e empréstimos da própria carteira. Não vê Dashboard, Relatórios, Inadimplência, Liberação, Notificações nem Pacotes; não registra pagamento, não anexa comprovante de liberação e não edita cadastro. |

Dashboard e Relatórios (gerais e da carteira) são exclusivos do ADMIN. O frontend esconde do
menu e das telas o que cada perfil não pode fazer, e redireciona quem abre uma rota proibida
para a tela inicial do perfil; o servidor aplica as mesmas restrições nas rotas.

**Quem cadastrou:** cliente (`Cliente.criadoPorId`) e empréstimo (`Emprestimo.criadoPorId`)
guardam o usuário que os criou, mostrado como "Cadastrado por <nome completo>" nas listas de
clientes, empréstimos e liberação e nos detalhes. O detalhe do empréstimo mostra também
"Liberado por" (quem anexou o comprovante de liberação). Clientes antigos foram preenchidos
pelo log de auditoria `CREATE_CLIENTE`; sem log, aparece "—".

Usuários são gerenciados em `/usuarios` (ADMIN). O sistema recusa rebaixar ou desativar o
último ADMIN ativo.

## 10. Dashboard, notificações e relatórios

- **Dashboard:** indicadores do dia, card de "Vencendo nos próximos 7 dias", alerta de
  "Pagamentos para verificar" (só quando há parcela vencida sem registro) e histórico mensal
  de valor emprestado e recebido (`GET /api/dashboard/historico?meses=6|12`). "Valor
  emprestado" considera apenas contratos com `dataLiberacao` preenchida. Só ADMIN.
- **Notificações:** ADMIN e LIBERAÇÃO veem todas as carteiras; OPERADOR vê e marca como lidas
  apenas as da própria carteira. VENDEDOR não tem notificações.
- **Relatório da carteira** (`/relatorio-carteira`, ADMIN): quem não pagou, quem
  vence hoje e quem está em dia, com exportação em PDF ou Excel.
- **Relatórios gerais** (`/relatorios`, ADMIN): empréstimos, inadimplência, financeiro por
  período, extrato de cliente e clientes por classificação, em `?formato=pdf|xlsx`. No Excel,
  valores e datas são gravados como número e data, prontos para somar e filtrar.
- **Auditoria:** criação e alteração de clientes, empréstimos, pagamentos, parcelas e
  exportações ficam registradas.
- **Exclusão de cliente** (ADMIN): pede confirmação e avisa quando há empréstimos, que são
  apagados junto.
