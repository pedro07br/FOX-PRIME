-- AlterTable
ALTER TABLE `documentos` ADD COLUMN `pagamentoId` VARCHAR(191) NULL,
    MODIFY `tipo` ENUM('IDENTIFICACAO', 'CPF', 'COMPROVANTE_RESIDENCIA', 'COMPROVANTE_RENDA', 'CONTRATO', 'COMPLEMENTAR', 'COMPROVANTE_LIBERACAO', 'COMPROVANTE_PAGAMENTO', 'OUTRO') NOT NULL;

-- CreateIndex
CREATE INDEX `documentos_pagamentoId_idx` ON `documentos`(`pagamentoId`);

-- AddForeignKey
ALTER TABLE `documentos` ADD CONSTRAINT `documentos_pagamentoId_fkey` FOREIGN KEY (`pagamentoId`) REFERENCES `pagamentos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
