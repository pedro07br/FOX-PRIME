import { Router } from 'express';
import authRoutes from './auth.routes';
import carteiraRoutes from './carteira.routes';
import clienteRoutes from './cliente.routes';
import dashboardRoutes from './dashboard.routes';
import documentoRoutes from './documento.routes';
import emprestimoRoutes from './emprestimo.routes';
import notificacaoRoutes from './notificacao.routes';
import pacoteRoutes from './pacote.routes';
import pagamentoRoutes from './pagamento.routes';
import parcelaRoutes from './parcela.routes';
import relatorioRoutes from './relatorio.routes';
import usuarioRoutes from './usuario.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/carteiras', carteiraRoutes);
router.use('/clientes', clienteRoutes);
router.use('/documentos', documentoRoutes);
router.use('/emprestimos', emprestimoRoutes);
router.use('/pacotes', pacoteRoutes);
router.use('/parcelas', parcelaRoutes);
router.use('/pagamentos', pagamentoRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/notificacoes', notificacaoRoutes);
router.use('/usuarios', usuarioRoutes);
router.use('/relatorios', relatorioRoutes);

export default router;
