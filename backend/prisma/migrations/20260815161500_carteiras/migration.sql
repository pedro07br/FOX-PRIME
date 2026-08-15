-- CreateTable
CREATE TABLE `carteiras` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `descricao` TEXT NULL,
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `usuarios` ADD COLUMN `carteiraId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `clientes` ADD COLUMN `carteiraId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `usuarios_carteiraId_idx` ON `usuarios`(`carteiraId`);

-- CreateIndex
CREATE INDEX `clientes_carteiraId_idx` ON `clientes`(`carteiraId`);

-- AddForeignKey
ALTER TABLE `usuarios` ADD CONSTRAINT `usuarios_carteiraId_fkey` FOREIGN KEY (`carteiraId`) REFERENCES `carteiras`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clientes` ADD CONSTRAINT `clientes_carteiraId_fkey` FOREIGN KEY (`carteiraId`) REFERENCES `carteiras`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
