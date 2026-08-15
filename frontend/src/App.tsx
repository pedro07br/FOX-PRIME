import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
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

function Protegido({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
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

            <Route path="/" element={<Protegido><Dashboard /></Protegido>} />
            <Route path="/clientes" element={<Protegido><Clientes /></Protegido>} />
            <Route path="/clientes/classificacao" element={<Protegido><ClientesClassificacao /></Protegido>} />
            <Route path="/clientes/:id" element={<Protegido><ClienteDetalhe /></Protegido>} />
            <Route path="/emprestimos" element={<Protegido><Emprestimos /></Protegido>} />
            <Route path="/emprestimos/novo" element={<Protegido><EmprestimoForm /></Protegido>} />
            <Route path="/liberacao" element={<Protegido><Liberacao /></Protegido>} />
            <Route path="/emprestimos/:id" element={<Protegido><EmprestimoDetalhe /></Protegido>} />
            <Route path="/pacotes" element={<Protegido><Pacotes /></Protegido>} />
            <Route path="/inadimplencia" element={<Protegido><Inadimplencia /></Protegido>} />
            <Route path="/notificacoes" element={<Protegido><Notificacoes /></Protegido>} />
            <Route path="/usuarios" element={<Protegido><Usuarios /></Protegido>} />
            <Route path="/carteiras" element={<Protegido><Carteiras /></Protegido>} />
            <Route path="/relatorio-carteira" element={<Protegido><RelatorioCarteira /></Protegido>} />
            <Route path="/relatorios" element={<Protegido><Relatorios /></Protegido>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
