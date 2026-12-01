import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppNavbar } from './shared/components/AppNavbar';
import { GlobalFetchingBar } from './shared/components/LoadingUI';
import { ProtectedRoute } from './shared/components/ProtectedRoute';
import { ToastContainer } from './shared/components/ToastContainer';
import { ActiveTournamentsPage } from './modules/tournaments/pages/ActiveTournamentsPage';
import { TournamentDetailPage } from './modules/tournaments/pages/TournamentDetailPage';
import { AdminDashboardPage } from './modules/tournaments/pages/AdminDashboardPage';
import { AdminHelpPage } from './modules/tournaments/pages/AdminHelpPage';
import { AdminRefereesPage } from './modules/tournaments/pages/AdminRefereesPage';
import { AdminTeamsPage } from './modules/tournaments/pages/AdminTeamsPage';
import { AdminTournamentsPage } from './modules/tournaments/pages/AdminTournamentsPage';
import { RefereeMatchesPage } from './modules/referee/pages/RefereeMatchesPage';
import { RefereeScoringPage } from './modules/referee/pages/RefereeScoringPage';
import { LiveMatchPublicPage } from './modules/teams/pages/LiveMatchPublicPage';
import { LoginPage } from './modules/teams/pages/LoginPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <GlobalFetchingBar />
        <ToastContainer />
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
          <AppNavbar />
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<Navigate to="/tournaments" replace />} />
              {/* URL Pública de Torneos Activos */}
              <Route path="/tournaments" element={<ActiveTournamentsPage />} />
              {/* URL de Detalle de Torneo -> Equipos -> Partidos por Equipo */}
              <Route
                path="/tournaments/:tournamentId"
                element={<TournamentDetailPage />}
              />
              {/* Vista Pública de Marcador y Rotaciones en Tiempo Real */}
              <Route
                path="/matches/:matchId/live"
                element={<LiveMatchPublicPage />}
              />
              {/* Login para Jueces y Administrador */}
              <Route path="/login" element={<LoginPage />} />
              {/* Consola Táctil del Juez (REFEREE o ADMIN autenticados) */}
              <Route
                element={<ProtectedRoute allowedRoles={['REFEREE', 'ADMIN']} />}
              >
                <Route
                  path="/referee/matches"
                  element={<RefereeMatchesPage />}
                />
                <Route
                  path="/referee/matches/:matchId/score"
                  element={<RefereeScoringPage />}
                />
              </Route>
              {/* Panel de Administración (Solo ADMIN autenticado) */}
              <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route
                  path="/admin/tournaments"
                  element={<AdminTournamentsPage />}
                />
                <Route path="/admin/teams" element={<AdminTeamsPage />} />
                <Route path="/admin/referees" element={<AdminRefereesPage />} />
                <Route path="/admin/help" element={<AdminHelpPage />} />
              </Route>
              {/* Ruta desconocida -> cartelera pública */}
              <Route path="*" element={<Navigate to="/tournaments" replace />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;

