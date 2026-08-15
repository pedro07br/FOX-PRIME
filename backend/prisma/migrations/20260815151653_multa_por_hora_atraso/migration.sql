-- AlterTable
ALTER TABLE `emprestimos` ADD COLUMN `multaHoraAtrasoLimiteVezes` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `multaHoraAtrasoTipo` ENUM('FIXO', 'PERCENTUAL') NOT NULL DEFAULT 'FIXO',
    ADD COLUMN `multaHoraAtrasoValor` DECIMAL(8, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `pacotes_emprestimo` ADD COLUMN `multaHoraAtrasoLimiteVezes` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `multaHoraAtrasoTipo` ENUM('FIXO', 'PERCENTUAL') NOT NULL DEFAULT 'FIXO',
    ADD COLUMN `multaHoraAtrasoValor` DECIMAL(8, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `parcelas` ADD COLUMN `horasAtraso` INTEGER NOT NULL DEFAULT 0;
