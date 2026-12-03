-- Percentuais (taxa de juros, multa e juros de mora) passam a aceitar 4 casas
-- decimais (ex.: 4,1656%). DECIMAL(6,3) -> DECIMAL(8,4): o teto continua
-- 9999,9999 e os valores já gravados são mantidos sem perda.
ALTER TABLE `emprestimos` MODIFY `taxaJuros` DECIMAL(8, 4) NOT NULL,
    MODIFY `multaAtrasoPercentual` DECIMAL(8, 4) NOT NULL DEFAULT 2.0,
    MODIFY `jurosAtrasoDiaPercentual` DECIMAL(8, 4) NOT NULL DEFAULT 0.033;

ALTER TABLE `pacotes_emprestimo` MODIFY `taxaJuros` DECIMAL(8, 4) NOT NULL,
    MODIFY `multaAtrasoPercentual` DECIMAL(8, 4) NOT NULL DEFAULT 2.0,
    MODIFY `jurosAtrasoDiaPercentual` DECIMAL(8, 4) NOT NULL DEFAULT 0.033;
