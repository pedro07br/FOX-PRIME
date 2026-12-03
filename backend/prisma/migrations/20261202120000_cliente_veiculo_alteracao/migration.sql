-- Edição de cadastro de cliente: veículo (cifrado) e data da última
-- alteração cadastral, usada pra sinalizar a mudança pra quem cobra.
ALTER TABLE `clientes` ADD COLUMN `veiculo` TEXT NULL,
    ADD COLUMN `dadosAlteradosEm` DATETIME(3) NULL;
