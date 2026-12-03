-- Novo tipo de juros TOTAL: a taxa vale sobre o valor emprestado no contrato
-- inteiro (100% = o cliente paga 2x o valor), em vez de % por parcela.
ALTER TABLE `emprestimos` MODIFY `tipoJuros` ENUM('SIMPLES', 'COMPOSTO', 'TOTAL') NOT NULL DEFAULT 'SIMPLES';

ALTER TABLE `pacotes_emprestimo` MODIFY `tipoJuros` ENUM('SIMPLES', 'COMPOSTO', 'TOTAL') NOT NULL DEFAULT 'SIMPLES';
