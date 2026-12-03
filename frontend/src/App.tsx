import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import type { Role } from './types';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Clientes from './pages/Clientes';
import ClienteDetalhe from './pages/ClienteDetalhe';
import Emprestimos from './pages/Emprestimos';
import EmprestimoForm from './pages/EmprestimoForm';
import EmprestimoDetalhe from './pages/EmprestimoDetalhe';
import Pacotes from './pages/Pacotes';
import Inadimplencia from './pages/Inadimplencia';
import ClientesClassificacao from './pages/ClientesClassificacao';
import Notificacoes from './pages/Notificacoes';
import Usuarios from './pages/Usuarios';
import Relatorios from './pages/Relatorios';
import Liberacao from './pages/Liberacao';
import Carteiras from './pages/Carteiras';
import RelatorioCarteira from './pages/RelatorioCarteira';
import { pode } from './lib/permissoes';

const somenteAdmin = (r: Role | undefined) => r === 'ADMIN';

function Protegido({
  children,
  permitido,
}: {
  children: React.ReactNode;
  // Sem permissão pra essa tela → volta pra tela inicial do cargo (ex: o
  // Dashboard é só do ADMIN; os outros caem em Clientes/Liberação).
  permitido?: (role: Role | undefined) => boolean;
}) {
  return (
    <ProtectedRoute permitido={permitido}>
      <Layout>{children}</Layout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />

            <Route path="/" element={<Protegido permitido={pode.verDashboard}><Dashboard /></Protegido>} />
            <Route path="/clientes" element={<Protegido><Clientes /></Protegido>} />
            <Route path="/clientes/classificacao" element={<Protegido permitido={pode.verCobranca}><ClientesClassificacao /></Protegido>} />
            <Route path="/clientes/:id" element={<Protegido><ClienteDetalhe /></Protegido>} />
            <Route path="/emprestimos" element={<Protegido><Emprestimos /></Protegido>} />
            <Route path="/emprestimos/novo" element={<Protegido permitido={pode.criarEmprestimo}><EmprestimoForm /></Protegido>} />
            <Route path="/liberacao" element={<Protegido permitido={pode.verCobranca}><Liberacao /></Protegido>} />
            <Route path="/emprestimos/:id" element={<Protegido><EmprestimoDetalhe /></Protegido>} />
            <Route path="/pacotes" element={<Protegido permitido={pode.verCobranca}><Pacotes /></Protegido>} />
            <Route path="/inadimplencia" element={<Protegido permitido={pode.verCobranca}><Inadimplencia /></Protegido>} />
            <Route path="/notificacoes" element={<Protegido permitido={pode.verCobranca}><Notificacoes /></Protegido>} />
            <Route path="/usuarios" element={<Protegido permitido={somenteAdmin}><Usuarios /></Protegido>} />
            <Route path="/carteiras" element={<Protegido permitido={somenteAdmin}><Carteiras /></Protegido>} />
            <Route path="/relatorio-carteira" element={<Protegido permitido={pode.verRelatorios}><RelatorioCarteira /></Protegido>} />
            <Route path="/relatorios" element={<Protegido permitido={pode.verRelatorios}><Relatorios /></Protegido>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
