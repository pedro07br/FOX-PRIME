-- Novo cargo VENDEDOR (só acrescenta um valor ao enum; usuários existentes não mudam)
ALTER TABLE `usuarios` MODIFY `role` ENUM('ADMIN', 'OPERADOR', 'LIBERACAO', 'VENDEDOR') NOT NULL DEFAULT 'OPERADOR';

-- "Cadastrado por" no cliente (coluna nova, opcional — não mexe em dados existentes)
ALTER TABLE `clientes` ADD COLUMN `criadoPorId` VARCHAR(191) NULL;

CREATE INDEX `clientes_criadoPorId_idx` ON `clientes`(`criadoPorId`);

ALTER TABLE `clientes` ADD CONSTRAINT `clientes_criadoPorId_fkey` FOREIGN KEY (`criadoPorId`) REFERENCES `usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Preenche quem cadastrou os clientes que já existem, a partir do log de
-- auditoria (CREATE_CLIENTE). Sem log, continua nulo e a tela mostra "—".
UPDATE `clientes` c
JOIN (
    SELECT l.`entidadeId`, l.`usuarioId`
    FROM `logs_auditoria` l
    JOIN (
        SELECT `entidadeId`, MIN(`createdAt`) AS `primeiro`
        FROM `logs_auditoria`
        WHERE `acao` = 'CREATE_CLIENTE' AND `entidade` = 'Cliente' AND `usuarioId` IS NOT NULL
        GROUP BY `entidadeId`
    ) p ON p.`entidadeId` = l.`entidadeId` AND p.`primeiro` = l.`createdAt`
    WHERE l.`acao` = 'CREATE_CLIENTE' AND l.`entidade` = 'Cliente' AND l.`usuarioId` IS NOT NULL
) origem ON origem.`entidadeId` = c.`id`
JOIN `usuarios` u ON u.`id` = origem.`usuarioId`
SET c.`criadoPorId` = origem.`usuarioId`
WHERE c.`criadoPorId` IS NULL;
