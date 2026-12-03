-- A mensagem "Pagamento não registrado" tem ~270 caracteres e a coluna era
-- VARCHAR(191): o MySQL recusava a gravação e a rotina de vencimentos parava
-- na primeira parcela vencida (sem juros, sem notificação, sem status
-- ATRASADO nas demais). Só aumenta o tamanho da coluna; não mexe nos dados.
ALTER TABLE `notificacoes` MODIFY `mensagem` TEXT NOT NULL;
