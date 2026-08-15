-- AlterTable
ALTER TABLE `documentos` ADD COLUMN `emprestimoId` VARCHAR(191) NULL,
    MODIFY `tipo` ENUM('IDENTIFICACAO', 'CPF', 'COMPROVANTE_RESIDENCIA', 'COMPROVANTE_RENDA', 'CONTRATO', 'COMPLEMENTAR', 'COMPROVANTE_LIBERACAO', 'OUTRO') NOT NULL;

-- AlterTable
ALTER TABLE `emprestimos` MODIFY `status` ENUM('EM_ANALISE', 'ATIVO', 'QUITADO', 'ATRASADO', 'CANCELADO') NOT NULL DEFAULT 'EM_ANALISE';

-- AlterTable
ALTER TABLE `pacotes_emprestimo` ADD COLUMN `horaLimitePagamento` VARCHAR(191) NOT NULL DEFAULT '18:00';

-- CreateIndex
CREATE INDEX `documentos_emprestimoId_idx` ON `documentos`(`emprestimoId`);

-- AddForeignKey
ALTER TABLE `documentos` ADD CONSTRAINT `documentos_emprestimoId_fkey` FOREIGN KEY (`emprestimoId`) REFERENCES `emprestimos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
