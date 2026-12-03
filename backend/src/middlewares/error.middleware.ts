import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';

/**
 * Traduz erros conhecidos do Prisma para mensagens amigáveis, em vez de
 * deixar vazar um erro 500 genérico quando, por exemplo, um CPF duplicado
 * é cadastrado ou um cliente com empréstimos vinculados é excluído.
 */
// Traduz nomes de coluna internos (inclusive as colunas *Hash usadas para
// indexar campos cifrados) para o nome que faz sentido pro usuário.
const NOME_AMIGAVEL_CAMPO: Record<string, string> = {
  cpfHash: 'CPF',
  emailHash: 'e-mail',
  telefoneHash: 'telefone',
  email: 'e-mail',
  cpf: 'CPF',
};

function tratarErroPrisma(err: Prisma.PrismaClientKnownRequestError) {
  switch (err.code) {
    case 'P2002': {
      // No MySQL o Prisma manda `target` como o NOME DO ÍNDICE (string, ex:
      // "clientes_cpfHash_key"), não como lista de colunas — antes isso
      // derrubava o próprio tratador de erro (colunas.map is not a function)
      // e quem cadastrava/editava um CPF repetido recebia "Erro interno".
      const alvo = err.meta?.target;
      const colunas = Array.isArray(alvo)
        ? (alvo as string[])
        : typeof alvo === 'string'
          ? Object.keys(NOME_AMIGAVEL_CAMPO).filter((c) => alvo.includes(`_${c}_`)).slice(0, 1)
          : [];
      const campos = colunas.map((c) => NOME_AMIGAVEL_CAMPO[c] || c).join(', ') || 'campo único';
      return { status: 409, mensagem: `Já existe um registro com o mesmo valor em: ${campos}.` };
    }
    case 'P2003':
      return {
        status: 409,
        mensagem: 'Não é possível concluir esta ação porque existem registros vinculados (empréstimos, parcelas ou pagamentos).',
      };
    case 'P2025':
      return { status: 404, mensagem: 'Registro não encontrado.' };
    default:
      return { status: 400, mensagem: 'Não foi possível concluir a operação no banco de dados.' };
  }
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      erro: err.message,
      detalhes: err.details,
    });
  }

  if (err instanceof ZodError) {
    // Mostra pro usuário as mensagens que escrevemos em português nos
    // schemas (ex: "CPF inválido. Confira os 11 números."), em vez de só
    // "Dados inválidos." — as mensagens padrão do zod (em inglês) ficam de
    // fora e continuam só em `detalhes`.
    const mensagens = [
      ...new Set(err.issues.map((i) => i.message).filter((m) => /[à-úÀ-Ú]|inválid|Informe/.test(m))),
    ];
    return res.status(400).json({
      erro: mensagens.length > 0 ? mensagens.join(' ') : 'Dados inválidos.',
      detalhes: err.issues,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const { status, mensagem } = tratarErroPrisma(err);
    return res.status(status).json({ erro: mensagem });
  }

  if (err instanceof MulterError) {
    const mensagem =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Arquivo maior que o limite permitido.'
        : 'Não foi possível processar o arquivo enviado.';
    return res.status(400).json({ erro: mensagem });
  }

  console.error('[ERRO NAO TRATADO]', err);
  return res.status(500).json({ erro: 'Erro interno do servidor.' });
}
