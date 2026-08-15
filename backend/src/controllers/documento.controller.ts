import { Request, Response } from 'express';
import path from 'path';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { dentroDaCarteira } from '../utils/escopoCarteira';

const tipoDocumentoSchema = z.enum([
  'IDENTIFICACAO',
  'CPF',
  'COMPROVANTE_RESIDENCIA',
  'COMPROVANTE_RENDA',
  'CONTRATO',
  'COMPLEMENTAR',
  'OUTRO',
]);

export async function uploadDocumento(req: Request, res: Response) {
  const clienteId = req.params.clienteId;
  const tipo = tipoDocumentoSchema.parse(req.body.tipo);
  const observacoes = req.body.observacoes as string | undefined;

  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!cliente) throw new NotFoundError('Cliente');
  if (!dentroDaCarteira(req, cliente.carteiraId)) throw new NotFoundError('Cliente');

  if (!req.file) throw new AppError('Nenhum arquivo enviado.', 400);

  const documento = await prisma.documento.create({
    data: {
      clienteId,
      tipo,
      nomeOriginal: req.file.originalname,
      nomeArquivo: req.file.filename,
      caminhoArquivo: req.file.path,
      mimeType: req.file.mimetype,
      tamanhoBytes: req.file.size,
      enviadoPorId: req.usuario?.sub,
      observacoes,
    },
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPLOAD_DOCUMENTO',
    entidade: 'Documento',
    entidadeId: documento.id,
    detalhes: { clienteId, tipo },
  });

  res.status(201).json(documento);
}

export async function listarDocumentosPorCliente(req: Request, res: Response) {
  const cliente = await prisma.cliente.findUnique({ where: { id: req.params.clienteId } });
  if (!cliente) throw new NotFoundError('Cliente');
  if (!dentroDaCarteira(req, cliente.carteiraId)) throw new NotFoundError('Cliente');

  const documentos = await prisma.documento.findMany({
    where: { clienteId: req.params.clienteId },
    orderBy: { createdAt: 'desc' },
  });

  res.json(documentos);
}

export async function baixarDocumento(req: Request, res: Response) {
  const documento = await prisma.documento.findUnique({
    where: { id: req.params.id },
    include: { cliente: { select: { carteiraId: true } } },
  });
  if (!documento) throw new NotFoundError('Documento');
  if (!dentroDaCarteira(req, documento.cliente.carteiraId)) throw new NotFoundError('Documento');

  res.download(path.resolve(documento.caminhoArquivo), documento.nomeOriginal);
}

export async function removerDocumento(req: Request, res: Response) {
  const documento = await prisma.documento.findUnique({
    where: { id: req.params.id },
    include: { cliente: { select: { carteiraId: true } } },
  });
  if (!documento) throw new NotFoundError('Documento');
  // removerDocumento já é ADMIN-only na rota (permitir('ADMIN')), então isso
  // nunca bloqueia na prática — mantido por defesa em profundidade, igual ao
  // resto dos controllers, caso o gate da rota mude no futuro.
  if (!dentroDaCarteira(req, documento.cliente.carteiraId)) throw new NotFoundError('Documento');

  await prisma.documento.delete({ where: { id: req.params.id } });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'DELETE_DOCUMENTO',
    entidade: 'Documento',
    entidadeId: req.params.id,
  });

  res.status(204).send();
}
