-- AlterTable
ALTER TABLE `emprestimos` ADD COLUMN `renovadoDeId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `emprestimos_renovadoDeId_idx` ON `emprestimos`(`renovadoDeId`);

-- AddForeignKey
ALTER TABLE `emprestimos` ADD CONSTRAINT `emprestimos_renovadoDeId_fkey` FOREIGN KEY (`renovadoDeId`) REFERENCES `emprestimos`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
