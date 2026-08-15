-- CreateTable
CREATE TABLE `usuarios` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `email` TEXT NOT NULL,
    `emailHash` VARCHAR(191) NOT NULL,
    `senhaHash` VARCHAR(191) NOT NULL,
    `role` ENUM('ADMIN', 'OPERADOR') NOT NULL DEFAULT 'OPERADOR',
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `usuarios_emailHash_key`(`emailHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clientes` (
    `id` VARCHAR(191) NOT NULL,
    `codigo` INTEGER NOT NULL AUTO_INCREMENT,
    `nomeCompleto` VARCHAR(191) NOT NULL,
    `cpf` TEXT NOT NULL,
    `cpfHash` VARCHAR(191) NOT NULL,
    `rg` TEXT NULL,
    `dataNascimento` TEXT NULL,
    `telefone` TEXT NULL,
    `telefoneHash` VARCHAR(191) NULL,
    `whatsapp` TEXT NULL,
    `email` TEXT NULL,
    `cep` TEXT NULL,
    `endereco` TEXT NULL,
    `numero` TEXT NULL,
    `complemento` TEXT NULL,
    `renda` TEXT NULL,
    `observacoes` TEXT NULL,
    `bairro` VARCHAR(191) NULL,
    `cidade` VARCHAR(191) NULL,
    `estado` VARCHAR(191) NULL,
    `profissao` VARCHAR(191) NULL,
    `classificacaoAutomatica` ENUM('NEUTRO', 'BOM', 'RUIM') NOT NULL DEFAULT 'NEUTRO',
    `classificacaoManual` ENUM('NEUTRO', 'BOM', 'RUIM') NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `clientes_codigo_key`(`codigo`),
    UNIQUE INDEX `clientes_cpfHash_key`(`cpfHash`),
    INDEX `clientes_nomeCompleto_idx`(`nomeCompleto`),
    INDEX `clientes_telefoneHash_idx`(`telefoneHash`),
    INDEX `clientes_classificacaoAutomatica_idx`(`classificacaoAutomatica`),
    INDEX `clientes_classificacaoManual_idx`(`classificacaoManual`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `documentos` (
    `id` VARCHAR(191) NOT NULL,
    `clienteId` VARCHAR(191) NOT NULL,
    `tipo` ENUM('IDENTIFICACAO', 'CPF', 'COMPROVANTE_RESIDENCIA', 'COMPROVANTE_RENDA', 'CONTRATO', 'COMPLEMENTAR', 'OUTRO') NOT NULL,
    `nomeOriginal` VARCHAR(191) NOT NULL,
    `nomeArquivo` VARCHAR(191) NOT NULL,
    `caminhoArquivo` VARCHAR(191) NOT NULL,
    `mimeType` VARCHAR(191) NULL,
    `tamanhoBytes` INTEGER NULL,
    `enviadoPorId` VARCHAR(191) NULL,
    `observacoes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `documentos_clienteId_idx`(`clienteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `emprestimos` (
    `id` VARCHAR(191) NOT NULL,
    `numero` INTEGER NOT NULL AUTO_INCREMENT,
    `clienteId` VARCHAR(191) NOT NULL,
    `valorSolicitado` DECIMAL(12, 2) NOT NULL,
    `valorLiberado` DECIMAL(12, 2) NOT NULL,
    `taxaJuros` DECIMAL(6, 3) NOT NULL,
    `tipoJuros` ENUM('SIMPLES', 'COMPOSTO') NOT NULL DEFAULT 'SIMPLES',
    `tipoContrato` ENUM('MENSAL', 'DIARIO') NOT NULL DEFAULT 'MENSAL',
    `pacoteId` VARCHAR(191) NULL,
    `quantidadeParcelas` INTEGER NOT NULL,
    `valorParcela` DECIMAL(12, 2) NOT NULL,
    `valorTotal` DECIMAL(12, 2) NOT NULL,
    `dataContratacao` DATETIME(3) NOT NULL,
    `dataLiberacao` DATETIME(3) NULL,
    `primeiroVencimento` DATETIME(3) NOT NULL,
    `horaLimitePagamento` VARCHAR(191) NOT NULL DEFAULT '18:00',
    `multaAtrasoPercentual` DECIMAL(6, 3) NOT NULL DEFAULT 2.0,
    `jurosAtrasoDiaPercentual` DECIMAL(6, 3) NOT NULL DEFAULT 0.033,
    `formaPagamento` ENUM('DINHEIRO', 'PIX', 'TRANSFERENCIA', 'BOLETO', 'CARTAO', 'OUTRO') NOT NULL DEFAULT 'PIX',
    `status` ENUM('EM_ANALISE', 'ATIVO', 'QUITADO', 'ATRASADO', 'CANCELADO') NOT NULL DEFAULT 'ATIVO',
    `observacoes` TEXT NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `emprestimos_numero_key`(`numero`),
    INDEX `emprestimos_clienteId_idx`(`clienteId`),
    INDEX `emprestimos_status_idx`(`status`),
    INDEX `emprestimos_pacoteId_idx`(`pacoteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pacotes_emprestimo` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `descricao` TEXT NULL,
    `valorPrincipal` DECIMAL(12, 2) NOT NULL,
    `taxaJuros` DECIMAL(6, 3) NOT NULL,
    `tipoJuros` ENUM('SIMPLES', 'COMPOSTO') NOT NULL DEFAULT 'SIMPLES',
    `quantidadeParcelas` INTEGER NOT NULL,
    `tipoContrato` ENUM('MENSAL', 'DIARIO') NOT NULL DEFAULT 'MENSAL',
    `multaAtrasoPercentual` DECIMAL(6, 3) NOT NULL DEFAULT 2.0,
    `jurosAtrasoDiaPercentual` DECIMAL(6, 3) NOT NULL DEFAULT 0.033,
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `parcelas` (
    `id` VARCHAR(191) NOT NULL,
    `emprestimoId` VARCHAR(191) NOT NULL,
    `numero` INTEGER NOT NULL,
    `dataVencimento` DATETIME(3) NOT NULL,
    `horaLimite` VARCHAR(191) NOT NULL DEFAULT '18:00',
    `valorPrevisto` DECIMAL(12, 2) NOT NULL,
    `valorPago` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `jurosAtraso` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `valorAtualizado` DECIMAL(12, 2) NOT NULL,
    `dataPagamento` DATETIME(3) NULL,
    `status` ENUM('PENDENTE', 'PAGO', 'ATRASADO', 'PARCIAL', 'CANCELADO') NOT NULL DEFAULT 'PENDENTE',
    `diasAtraso` INTEGER NOT NULL DEFAULT 0,
    `notificacaoAtrasoEnviada` BOOLEAN NOT NULL DEFAULT false,
    `observacoes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `parcelas_emprestimoId_idx`(`emprestimoId`),
    INDEX `parcelas_status_idx`(`status`),
    INDEX `parcelas_dataVencimento_idx`(`dataVencimento`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pagamentos` (
    `id` VARCHAR(191) NOT NULL,
    `parcelaId` VARCHAR(191) NOT NULL,
    `emprestimoId` VARCHAR(191) NOT NULL,
    `clienteId` VARCHAR(191) NOT NULL,
    `valorPago` DECIMAL(12, 2) NOT NULL,
    `dataPagamento` DATETIME(3) NOT NULL,
    `formaPagamento` ENUM('DINHEIRO', 'PIX', 'TRANSFERENCIA', 'BOLETO', 'CARTAO', 'OUTRO') NOT NULL,
    `observacao` TEXT NULL,
    `registradoPorId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pagamentos_parcelaId_idx`(`parcelaId`),
    INDEX `pagamentos_emprestimoId_idx`(`emprestimoId`),
    INDEX `pagamentos_clienteId_idx`(`clienteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notificacoes` (
    `id` VARCHAR(191) NOT NULL,
    `tipo` ENUM('VENCIMENTO_PROXIMO', 'PAGAMENTO_NAO_REGISTRADO', 'PAGAMENTO_REGISTRADO') NOT NULL,
    `clienteId` VARCHAR(191) NOT NULL,
    `emprestimoId` VARCHAR(191) NOT NULL,
    `parcelaId` VARCHAR(191) NOT NULL,
    `mensagem` VARCHAR(191) NOT NULL,
    `lida` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notificacoes_lida_idx`(`lida`),
    INDEX `notificacoes_parcelaId_idx`(`parcelaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `logs_auditoria` (
    `id` VARCHAR(191) NOT NULL,
    `usuarioId` VARCHAR(191) NULL,
    `acao` VARCHAR(191) NOT NULL,
    `entidade` VARCHAR(191) NOT NULL,
    `entidadeId` VARCHAR(191) NOT NULL,
    `detalhes` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `logs_auditoria_entidade_entidadeId_idx`(`entidade`, `entidadeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `documentos` ADD CONSTRAINT `documentos_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `clientes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `documentos` ADD CONSTRAINT `documentos_enviadoPorId_fkey` FOREIGN KEY (`enviadoPorId`) REFERENCES `usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `emprestimos` ADD CONSTRAINT `emprestimos_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `clientes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `emprestimos` ADD CONSTRAINT `emprestimos_pacoteId_fkey` FOREIGN KEY (`pacoteId`) REFERENCES `pacotes_emprestimo`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `emprestimos` ADD CONSTRAINT `emprestimos_criadoPorId_fkey` FOREIGN KEY (`criadoPorId`) REFERENCES `usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `parcelas` ADD CONSTRAINT `parcelas_emprestimoId_fkey` FOREIGN KEY (`emprestimoId`) REFERENCES `emprestimos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pagamentos` ADD CONSTRAINT `pagamentos_parcelaId_fkey` FOREIGN KEY (`parcelaId`) REFERENCES `parcelas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pagamentos` ADD CONSTRAINT `pagamentos_emprestimoId_fkey` FOREIGN KEY (`emprestimoId`) REFERENCES `emprestimos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pagamentos` ADD CONSTRAINT `pagamentos_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `clientes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pagamentos` ADD CONSTRAINT `pagamentos_registradoPorId_fkey` FOREIGN KEY (`registradoPorId`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notificacoes` ADD CONSTRAINT `notificacoes_clienteId_fkey` FOREIGN KEY (`clienteId`) REFERENCES `clientes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notificacoes` ADD CONSTRAINT `notificacoes_emprestimoId_fkey` FOREIGN KEY (`emprestimoId`) REFERENCES `emprestimos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notificacoes` ADD CONSTRAINT `notificacoes_parcelaId_fkey` FOREIGN KEY (`parcelaId`) REFERENCES `parcelas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `logs_auditoria` ADD CONSTRAINT `logs_auditoria_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
