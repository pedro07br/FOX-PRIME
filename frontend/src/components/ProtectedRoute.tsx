import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { paginaInicial } from '../lib/permissoes';
import type { Role } from '../types';

export function ProtectedRoute({
  children,
  permitido,
}: {
  children: ReactNode;
  permitido?: (role: Role | undefined) => boolean;
}) {
  const { usuario, carregando } = useAuth();

  if (carregando) {
    return (
      <div className="flex h-screen items-center justify-center text-gray-500 dark:text-gray-400">
        Carregando...
      </div>
    );
  }

  if (!usuario) {
    return <Navigate to="/login" replace />;
  }

  if (permitido && !permitido(usuario.role)) {
    return <Navigate to={paginaInicial(usuario.role)} replace />;
  }

  return <>{children}</>;
}
