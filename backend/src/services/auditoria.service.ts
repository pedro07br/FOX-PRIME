import { prisma } from '../config/prisma';

export async function registrarLog(params: {
  usuarioId?: string;
  acao: string;
  entidade: string;
  entidadeId: string;
  detalhes?: unknown;
}) {
  try {
    await prisma.logAuditoria.create({
      data: {
        usuarioId: params.usuarioId,
        acao: params.acao,
        entidade: params.entidade,
        entidadeId: params.entidadeId,
        detalhes: params.detalhes ? JSON.parse(JSON.stringify(params.detalhes)) : undefined,
      },
    });
  } catch (err) {
    // Falha ao gravar log de auditoria nao deve derrubar a operacao principal
    console.error('[AUDITORIA] Falha ao registrar log:', err);
  }
}
