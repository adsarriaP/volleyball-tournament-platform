import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot as Volleyball,
  Edit3,
  ExternalLink,
  Loader2,
  MapPin,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../../shared/api/httpClient';
import { ConfirmDeleteModal } from '../../../shared/components/ConfirmDeleteModal';
import { BlockingActionOverlay } from '../../../shared/components/LoadingUI';
import { useToastStore } from '../../../shared/store/useToastStore';
import {
  formatMatchDateTimeLabel,
  toIsoStringFromLocalInput,
  toLocalDateTimeInputValue,
} from '../../../shared/utils/dateUtils';
import { AdminSidebarLayout } from '../components/AdminSidebarLayout';
import {
  AuthUser,
  MatchSummary,
  Team,
  TournamentRules,
} from '../../../shared/types/volleyball.types';

interface TournamentWithMatches extends TournamentRules {
  teams: Team[];
  matches: MatchSummary[];
  phases?: { id: number; name: string; phaseOrder: number; phaseType: string }[];
}

export const AdminDashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const toast = useToastStore();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 1. Edición de Cruces (Equipos, Horario, Cancha, Mapa y Juez)
  const [scheduleEdits, setScheduleEdits] = useState<
    Record<
      number,
      {
        homeTeamId: string;
        awayTeamId: string;
        scheduledAt: string;
        courtNumber: string;
        courtMapUrl: string;
        refereeId: string;
      }
    >
  >({});

  // 2. Modal de Resultado de Partido y Collapse de Partidos por Torneo
  const [expandedTournamentIds, setExpandedTournamentIds] = useState<
    Record<number, boolean>
  >({});

  const toggleTournamentMatches = (tournamentId: number) => {
    setExpandedTournamentIds((prev) => ({
      ...prev,
      [tournamentId]: !prev[tournamentId],
    }));
  };

  const [editingMatchResult, setEditingMatchResult] = useState<{
    match: MatchSummary;
    homeSetsWon: string;
    awaySetsWon: string;
    status: MatchSummary['status'];
    winnerTeamId: string;
    sets: { setNumber: number; homeScore: string; awayScore: string }[];
  } | null>(null);
  const [finishingTournament, setFinishingTournament] =
    useState<TournamentWithMatches | null>(null);
  const [matchToDelete, setMatchToDelete] = useState<MatchSummary | null>(null);
  const [isFriendlyModalOpen, setIsFriendlyModalOpen] = useState(false);
  const [friendlyForm, setFriendlyForm] = useState({
    tournamentId: '',
    phaseId: '',
    homeTeamId: '',
    awayTeamId: '',
    scheduledAt: '',
    courtNumber: '',
    courtMapUrl: '',
    refereeId: '',
  });

  const { data: tournaments } = useQuery<TournamentWithMatches[]>({
    queryKey: ['tournaments-list'],
    queryFn: () => apiFetch<TournamentWithMatches[]>('/tournaments'),
  });

  const { data: allTeams } = useQuery<Team[]>({
    queryKey: ['all-teams'],
    queryFn: () => apiFetch<Team[]>('/teams'),
  });

  const { data: referees } = useQuery<AuthUser[]>({
    queryKey: ['admin-referees'],
    queryFn: () => apiFetch<AuthUser[]>('/auth/referees'),
  });

  const { data: friendlyMatches } = useQuery<MatchSummary[]>({
    queryKey: ['admin-friendly-matches'],
    queryFn: () => apiFetch<MatchSummary[]>('/matches/friendlies'),
  });

  const createFriendlyMatchMutation = useMutation({
    mutationFn: () => {
      setErrorMsg(null);
      return apiFetch<MatchSummary & { tournamentId: number }>('/matches', {
        method: 'POST',
        body: JSON.stringify({
          tournamentId: friendlyForm.tournamentId
            ? Number(friendlyForm.tournamentId)
            : undefined,
          phaseId: friendlyForm.phaseId
            ? Number(friendlyForm.phaseId)
            : undefined,
          homeTeamId: Number(friendlyForm.homeTeamId),
          awayTeamId: Number(friendlyForm.awayTeamId),
          scheduledAt: toIsoStringFromLocalInput(friendlyForm.scheduledAt),
          courtNumber: friendlyForm.courtNumber.trim() || null,
          courtMapUrl: friendlyForm.courtMapUrl.trim() || null,
          refereeId: friendlyForm.refereeId
            ? Number(friendlyForm.refereeId)
            : null,
        }),
      });
    },
    onSuccess: (created) => {
      const msg = friendlyForm.tournamentId
        ? 'Partido agregado al torneo correctamente.'
        : 'Partido amistoso / de fogueo registrado correctamente.';
      setFeedback(msg);
      toast.success(msg);
      setIsFriendlyModalOpen(false);
      setFriendlyForm({
        tournamentId: '',
        phaseId: '',
        homeTeamId: '',
        awayTeamId: '',
        scheduledAt: '',
        courtNumber: '',
        courtMapUrl: '',
        refereeId: '',
      });
      if (created?.tournamentId) {
        setExpandedTournamentIds((prev) => ({
          ...prev,
          [created.tournamentId]: true,
        }));
      }
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
      void queryClient.invalidateQueries({ queryKey: ['tournament-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-friendly-matches'] });
      void queryClient.invalidateQueries({ queryKey: ['referee-assigned-matches'] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      toast.error(err.message);
    },
  });

  const deleteMatchMutation = useMutation({
    mutationFn: (matchId: number) => {
      setErrorMsg(null);
      return apiFetch<{ deletedMatchId: number }>(`/matches/${matchId}`, {
        method: 'DELETE',
      });
    },
    onSuccess: () => {
      setMatchToDelete(null);
      const msg = 'Partido eliminado correctamente.';
      setFeedback(msg);
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
      void queryClient.invalidateQueries({ queryKey: ['tournament-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-friendly-matches'] });
      void queryClient.invalidateQueries({ queryKey: ['friendly-matches'] });
      void queryClient.invalidateQueries({
        queryKey: ['referee-assigned-matches'],
      });
    },
    onError: (err: Error) => {
      setMatchToDelete(null);
      setErrorMsg(err.message);
      toast.error(err.message);
    },
  });

  const publishTournamentMutation = useMutation({
    mutationFn: (tournamentId: number) => {
      setErrorMsg(null);
      return apiFetch(`/tournaments/${tournamentId}/publish`, {
        method: 'PATCH',
      });
    },
    onSuccess: () => {
      const msg =
        '¡Torneo publicado oficialmente! Ya es visible en la cartelera pública y para los jueces asignados.';
      setFeedback(msg);
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
      void queryClient.invalidateQueries({
        queryKey: ['public-tournaments-list'],
      });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      toast.error(err.message);
    },
  });

  const finishTournamentMutation = useMutation({
    mutationFn: (tournamentId: number) => {
      setErrorMsg(null);
      return apiFetch(`/tournaments/${tournamentId}/finish`, {
        method: 'PATCH',
      });
    },
    onSuccess: () => {
      const msg = 'Torneo finalizado correctamente. Seguirá visible en Torneos Activos.';
      setFeedback(msg);
      toast.success(msg);
      setFinishingTournament(null);
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
      void queryClient.invalidateQueries({
        queryKey: ['public-tournaments-list'],
      });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      toast.error(err.message);
      setFinishingTournament(null);
    },
  });

  const startTournamentMutation = useMutation({
    mutationFn: (tournamentId: number) => {
      setErrorMsg(null);
      return apiFetch<{ totalMatchesGenerated: number }>(
        `/tournaments/${tournamentId}/start`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        },
      );
    },
    onSuccess: (res, tournamentId) => {
      setExpandedTournamentIds((prev) => ({ ...prev, [tournamentId]: true }));
      const msg = `¡Torneo iniciado! Se generaron ${res.totalMatchesGenerated} ${res.totalMatchesGenerated === 1 ? 'partido' : 'cruces'}.`;
      setFeedback(msg);
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      toast.error(err.message);
    },
  });

  const advanceKnockoutMutation = useMutation({
    mutationFn: (tournamentId: number) => {
      setErrorMsg(null);
      return apiFetch<{ phaseName: string; totalKnockoutMatches: number }>(
        `/tournaments/${tournamentId}/advance-knockout`,
        {
          method: 'POST',
        },
      );
    },
    onSuccess: (res) => {
      const msg = `Fase eliminatoria generada con ${res.totalKnockoutMatches} partidos con los mejores de cada grupo.`;
      setFeedback(msg);
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      toast.error(err.message);
    },
  });

  const getMatchEditState = (match: MatchSummary) => {
    const existing = scheduleEdits[match.id];
    return {
      homeTeamId: existing?.homeTeamId ?? String(match.homeTeamId),
      awayTeamId: existing?.awayTeamId ?? String(match.awayTeamId),
      scheduledAt:
        existing?.scheduledAt !== undefined
          ? existing.scheduledAt
          : toLocalDateTimeInputValue(match.scheduledAt),
      courtNumber:
        existing?.courtNumber !== undefined
          ? existing.courtNumber
          : (match.courtNumber ?? ''),
      courtMapUrl:
        existing?.courtMapUrl !== undefined
          ? existing.courtMapUrl
          : (match.courtMapUrl ?? ''),
      refereeId:
        existing?.refereeId !== undefined
          ? existing.refereeId
          : match.refereeId
            ? String(match.refereeId)
            : '',
    };
  };

  const scheduleMatchMutation = useMutation({
    mutationFn: async ({
      match,
      refereeIdOverride,
    }: {
      match: MatchSummary;
      refereeIdOverride?: string;
    }) => {
      setErrorMsg(null);
      const edit = getMatchEditState(match);
      const homeTeamId = Number(edit.homeTeamId);
      const awayTeamId = Number(edit.awayTeamId);
      const effectiveRefId =
        refereeIdOverride !== undefined ? refereeIdOverride : edit.refereeId;

      if (!homeTeamId || !awayTeamId) {
        throw new Error('Debes seleccionar ambos equipos para el partido.');
      }
      if (homeTeamId === awayTeamId) {
        throw new Error(
          'El equipo local y el equipo visitante no pueden ser el mismo equipo.',
        );
      }

      return apiFetch(`/matches/${match.id}/schedule`, {
        method: 'PATCH',
        body: JSON.stringify({
          homeTeamId,
          awayTeamId,
          scheduledAt: toIsoStringFromLocalInput(edit.scheduledAt),
          courtNumber: edit.courtNumber || null,
          courtMapUrl: edit.courtMapUrl || null,
          refereeId: effectiveRefId ? Number(effectiveRefId) : null,
        }),
      });
    },
    onSuccess: (_data, { match, refereeIdOverride }) => {
      setScheduleEdits((prev) => {
        const next = { ...prev };
        delete next[match.id];
        return next;
      });
      const msg =
        refereeIdOverride !== undefined
          ? 'Juez asignado y guardado en base de datos correctamente.'
          : 'Partido actualizado (Equipos, Horario, Cancha, Mapa y Juez guardados).';
      setFeedback(msg);
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
      void queryClient.invalidateQueries({ queryKey: ['tournament-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-friendly-matches'] });
      void queryClient.invalidateQueries({ queryKey: ['friendly-matches'] });
      void queryClient.invalidateQueries({
        queryKey: ['referee-assigned-matches'],
      });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      toast.error(err.message);
    },
  });

  const updateMatchResultMutation = useMutation({
    mutationFn: () => {
      if (!editingMatchResult) {
        throw new Error('No hay partido seleccionado.');
      }
      setErrorMsg(null);
      return apiFetch(`/matches/${editingMatchResult.match.id}/result`, {
        method: 'PATCH',
        body: JSON.stringify({
          homeSetsWon: Math.max(0, Number(editingMatchResult.homeSetsWon || 0)),
          awaySetsWon: Math.max(0, Number(editingMatchResult.awaySetsWon || 0)),
          status: editingMatchResult.status,
          winnerTeamId: editingMatchResult.winnerTeamId
            ? Number(editingMatchResult.winnerTeamId)
            : null,
          sets: editingMatchResult.sets.map((s) => ({
            setNumber: s.setNumber,
            homeScore: Math.max(0, Number(s.homeScore || 0)),
            awayScore: Math.max(0, Number(s.awayScore || 0)),
          })),
        }),
      });
    },
    onSuccess: () => {
      setEditingMatchResult(null);
      const msg = 'Resultado / Marcador del partido corregido exitosamente.';
      setFeedback(msg);
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tournaments-list'] });
      void queryClient.invalidateQueries({ queryKey: ['tournament-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-friendly-matches'] });
      void queryClient.invalidateQueries({ queryKey: ['friendly-matches'] });
      void queryClient.invalidateQueries({
        queryKey: ['referee-assigned-matches'],
      });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      toast.error(err.message);
    },
  });

  const updateEditField = (
    match: MatchSummary,
    field:
      | 'homeTeamId'
      | 'awayTeamId'
      | 'scheduledAt'
      | 'courtNumber'
      | 'courtMapUrl'
      | 'refereeId',
    value: string,
  ) => {
    setScheduleEdits((prev) => {
      const current = prev[match.id];
      return {
        ...prev,
        [match.id]: {
          homeTeamId: current?.homeTeamId ?? String(match.homeTeamId),
          awayTeamId: current?.awayTeamId ?? String(match.awayTeamId),
          scheduledAt:
            current?.scheduledAt !== undefined
              ? current.scheduledAt
              : toLocalDateTimeInputValue(match.scheduledAt),
          courtNumber:
            current?.courtNumber !== undefined
              ? current.courtNumber
              : (match.courtNumber ?? ''),
          courtMapUrl:
            current?.courtMapUrl !== undefined
              ? current.courtMapUrl
              : (match.courtMapUrl ?? ''),
          refereeId:
            current?.refereeId !== undefined
              ? current.refereeId
              : match.refereeId
                ? String(match.refereeId)
                : '',
          [field]: value,
        },
      };
    });
  };

  const handleAssignRefereeChange = (
    match: MatchSummary,
    newRefereeId: string,
  ) => {
    updateEditField(match, 'refereeId', newRefereeId);
    const edit = getMatchEditState(match);
    if (edit.homeTeamId && edit.awayTeamId && edit.homeTeamId !== edit.awayTeamId) {
      scheduleMatchMutation.mutate({
        match,
        refereeIdOverride: newRefereeId,
      });
    }
  };

  const isAnyAdminMutationPending =
    scheduleMatchMutation.isPending ||
    updateMatchResultMutation.isPending ||
    publishTournamentMutation.isPending ||
    startTournamentMutation.isPending ||
    advanceKnockoutMutation.isPending ||
    createFriendlyMatchMutation.isPending ||
    deleteMatchMutation.isPending ||
    finishTournamentMutation.isPending;

  const adminBlockingOverlay = scheduleMatchMutation.isPending
    ? scheduleMatchMutation.variables?.refereeIdOverride !== undefined
      ? {
          title: 'Guardando asignación de juez en base de datos...',
          subtitle:
            'Por favor espera hasta que quede confirmado. Los botones permanecerán bloqueados durante el guardado.',
        }
      : {
          title: 'Guardando programación del partido...',
          subtitle:
            'Confirmando equipos, horario, cancha y juez en base de datos...',
        }
    : updateMatchResultMutation.isPending
      ? {
          title: 'Actualizando marcador en base de datos...',
          subtitle:
            'Guardando corrección oficial de sets y puntos, por favor espera...',
        }
      : publishTournamentMutation.isPending
        ? {
            title: 'Publicando torneo oficialmente...',
            subtitle:
              'Habilitando cartelera pública y partidos asignados en base de datos...',
          }
        : startTournamentMutation.isPending
          ? {
              title: 'Generando cruces del torneo...',
              subtitle: 'Creando calendario de partidos en base de datos...',
            }
          : advanceKnockoutMutation.isPending
            ? {
                title: 'Generando llaves de fase final...',
                subtitle: 'Calculando clasificados y creando cruces...',
              }
            : createFriendlyMatchMutation.isPending
              ? {
                  title: 'Creando partido en base de datos...',
                  subtitle: 'Por favor espera un momento...',
                }
              : deleteMatchMutation.isPending
                ? {
                    title: 'Eliminando partido de base de datos...',
                    subtitle: 'Por favor espera un momento...',
                  }
                : finishTournamentMutation.isPending
                  ? {
                      title: 'Finalizando torneo en base de datos...',
                      subtitle: 'Confirmando cierre oficial del torneo...',
                    }
                  : null;

  const swapMatchTeams = (match: MatchSummary) => {
    setScheduleEdits((prev) => {
      const current = prev[match.id];
      const currentHome = current?.homeTeamId ?? String(match.homeTeamId);
      const currentAway = current?.awayTeamId ?? String(match.awayTeamId);
      return {
        ...prev,
        [match.id]: {
          homeTeamId: currentAway,
          awayTeamId: currentHome,
          scheduledAt:
            current?.scheduledAt !== undefined
              ? current.scheduledAt
              : toLocalDateTimeInputValue(match.scheduledAt),
          courtNumber:
            current?.courtNumber !== undefined
              ? current.courtNumber
              : (match.courtNumber ?? ''),
          courtMapUrl:
            current?.courtMapUrl !== undefined
              ? current.courtMapUrl
              : (match.courtMapUrl ?? ''),
          refereeId:
            current?.refereeId !== undefined
              ? current.refereeId
              : match.refereeId
                ? String(match.refereeId)
                : '',
        },
      };
    });
  };

  const renderTournamentTeamOptions = (tournament: TournamentWithMatches) => {
    const inscribedMap = new Map<number, Team>();
    for (const t of tournament.teams ?? []) {
      inscribedMap.set(t.id, t);
    }
    for (const t of allTeams ?? []) {
      if (t.tournamentId === tournament.id) {
        inscribedMap.set(t.id, t);
      }
    }
    const inscribedTeams = Array.from(inscribedMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    const otherTeams = (allTeams ?? [])
      .filter((t) => !inscribedMap.has(t.id))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (inscribedTeams.length > 0 && otherTeams.length > 0) {
      return (
        <>
          <optgroup label="Equipos de este Torneo">
            {inscribedTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Otros Equipos Registrados">
            {otherTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        </>
      );
    }

    const combined = inscribedTeams.length > 0 ? inscribedTeams : otherTeams;
    return combined.map((t) => (
      <option key={t.id} value={t.id}>
        {t.name}
      </option>
    ));
  };

  const openMatchResultEditor = (m: MatchSummary) => {
    setEditingMatchResult({
      match: m,
      homeSetsWon: String(m.homeSetsWon),
      awaySetsWon: String(m.awaySetsWon),
      status: m.status,
      winnerTeamId: m.winnerTeamId ? String(m.winnerTeamId) : '',
      sets:
        m.sets && m.sets.length > 0
          ? m.sets.map((s) => ({
              setNumber: s.setNumber,
              homeScore: String(s.homeScore),
              awayScore: String(s.awayScore),
            }))
          : [{ setNumber: 1, homeScore: '0', awayScore: '0' }],
    });
  };

  const officialTournaments = (tournaments ?? []).filter(
    (t) =>
      !t.name.toLowerCase().includes('amistoso') &&
      !t.name.toLowerCase().includes('fogueo'),
  );

  const totalTournaments = officialTournaments.length;
  const totalTeams = allTeams?.length ?? 0;
  const totalReferees = referees?.length ?? 0;
  const totalFriendlyMatches = friendlyMatches?.length ?? 0;
  const totalMatches =
    officialTournaments.reduce((acc, t) => acc + t.matches.length, 0) +
    totalFriendlyMatches;

  return (
    <AdminSidebarLayout>
      <div className="relative min-h-screen px-4 py-5 md:px-8 md:py-8 space-y-6 overflow-x-hidden">
        {/* Fondo atmosférico estilo Spotify */}
        <div className="absolute top-12 left-1/3 w-[500px] h-[500px] bg-yellow-400/5 rounded-full blur-[140px] pointer-events-none" />
        <div className="absolute bottom-20 right-10 w-[400px] h-[400px] bg-amber-600/5 rounded-full blur-[140px] pointer-events-none" />

        <div className="max-w-7xl mx-auto space-y-6 relative z-10">
          {/* Cabecera limpia */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl md:text-3xl font-black text-white flex items-center gap-2.5">
                <ShieldAlert className="w-7 h-7 text-yellow-400 shrink-0" />
                <span>Panel de Administración • VoleiScore</span>
              </h1>
              <p className="text-xs md:text-sm text-zinc-400 mt-1">
                Centro de control para administrar torneos, equipos, jueces y
                programar canchas en tiempo real.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsFriendlyModalOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black bg-yellow-400 hover:bg-yellow-300 text-zinc-950 shadow-lg shadow-yellow-400/20 transition"
              >
                <Plus className="w-4 h-4" />
                Nuevo Amistoso / Fogueo
              </button>
              <Link
                to="/admin/help"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black bg-zinc-900 hover:bg-zinc-800 text-yellow-400 border border-zinc-800 hover:border-yellow-400/50 transition"
              >
                <BookOpen className="w-4 h-4" />
                Guía de Uso
              </Link>
            </div>
          </div>

          {/* KPIs de Resumen Rápido */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Torneos
              </div>
              <div className="text-2xl font-black text-white mt-1">
                {totalTournaments}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Equipos Inscritos
              </div>
              <div className="text-2xl font-black text-yellow-400 mt-1">
                {totalTeams}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Jueces Activos
              </div>
              <div className="text-2xl font-black text-white mt-1">
                {totalReferees}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Partidos Totales
              </div>
              <div className="text-2xl font-black text-emerald-400 mt-1">
                {totalMatches}
              </div>
            </div>
          </div>

          {/* Accesos Directos a Módulos (Diseño uniforme estilo Sidebar) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Link
              to="/admin/tournaments"
              className="group flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-yellow-400 hover:bg-yellow-300 text-zinc-950 shadow-lg shadow-yellow-400/20 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Trophy className="w-5 h-5 shrink-0 text-zinc-950" />
                <div className="min-w-0">
                  <div className="text-xs font-black truncate">
                    Torneos y Configuración
                  </div>
                  <div className="text-[10px] text-zinc-800 font-semibold truncate">
                    Crear, editar y eliminar ({totalTournaments})
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition" />
            </Link>

            <Link
              to="/admin/teams"
              className="group flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-yellow-400 hover:bg-yellow-300 text-zinc-950 shadow-lg shadow-yellow-400/20 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Users className="w-5 h-5 shrink-0 text-zinc-950" />
                <div className="min-w-0">
                  <div className="text-xs font-black truncate">Equipos</div>
                  <div className="text-[10px] text-zinc-800 font-semibold truncate">
                    Inscribir, editar y eliminar ({totalTeams})
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition" />
            </Link>

            <Link
              to="/admin/referees"
              className="group flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-yellow-400 hover:bg-yellow-300 text-zinc-950 shadow-lg shadow-yellow-400/20 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserPlus className="w-5 h-5 shrink-0 text-zinc-950" />
                <div className="min-w-0">
                  <div className="text-xs font-black truncate">Jueces</div>
                  <div className="text-[10px] text-zinc-800 font-semibold truncate">
                    Crear, editar y eliminar ({totalReferees})
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition" />
            </Link>
          </div>

          {feedback && (
            <div className="p-4 rounded-2xl border border-yellow-400/50 bg-zinc-900/90 backdrop-blur text-yellow-400 text-xs font-bold flex items-center justify-between shadow-xl">
              <span>{feedback}</span>
              <button onClick={() => setFeedback(null)} className="text-white">
                ✕
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-4 rounded-2xl border border-rose-500/50 bg-rose-950/50 backdrop-blur text-rose-300 text-xs font-bold flex items-center justify-between shadow-xl">
              <span>{errorMsg}</span>
              <button onClick={() => setErrorMsg(null)}>✕</button>
            </div>
          )}

        {/* TABLA DEDICADA: PartIDOS AMISTOSOS Y DE FOGUEO */}
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900/90 backdrop-blur-xl p-6 space-y-4 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <Volleyball className="w-5 h-5 text-yellow-400" />
                <span>
                  Partidos Amistosos y de Fogueo ({friendlyMatches?.length ?? 0})
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Encuentros independientes sin acumulación de fase de grupos ni
                tabla general.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFriendlyModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-yellow-400 hover:bg-yellow-300 text-zinc-950 transition shadow-md shadow-yellow-400/20"
            >
              <Plus className="w-4 h-4" />
              Nuevo Amistoso / Fogueo
            </button>
          </div>

          {!friendlyMatches || friendlyMatches.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              No hay partidos amistosos registrados aún. Presiona "Nuevo
              Amistoso / Fogueo" para programar el primero.
            </div>
          ) : (
            <div className="space-y-3">
              {friendlyMatches.map((m) => {
                const edit = getMatchEditState(m);
                const homeVal = edit.homeTeamId;
                const awayVal = edit.awayTeamId;
                const scheduledVal = edit.scheduledAt;
                const courtVal = edit.courtNumber;
                const mapVal = edit.courtMapUrl;
                const refVal = edit.refereeId;
                const hasSameTeams = homeVal === awayVal;
                const hasUnsavedChanges = Boolean(scheduleEdits[m.id]);
                const isSavingThis =
                  scheduleMatchMutation.isPending &&
                  scheduleMatchMutation.variables?.match.id === m.id;

                return (
                  <div
                    key={m.id}
                    className={`p-4 rounded-2xl bg-zinc-950/80 border space-y-3 transition ${
                      hasSameTeams
                        ? 'border-rose-500/60'
                        : hasUnsavedChanges
                          ? 'border-yellow-400/50'
                          : 'border-zinc-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-white">
                          Partido #{m.id}
                        </span>
                        {m.status === 'IN_PROGRESS' ? (
                          <span className="px-2 py-0.5 rounded bg-yellow-400 text-zinc-950 font-black text-[10px] animate-pulse">
                            EN VIVO
                          </span>
                        ) : m.status === 'FINISHED' ? (
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-emerald-400 font-black text-[10px]">
                            FINALIZADO
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 font-bold text-[10px]">
                            PROGRAMADO
                          </span>
                        )}
                        <span className="text-xs font-mono font-bold text-yellow-400">
                          ({m.homeSetsWon} - {m.awaySetsWon} Sets)
                        </span>
                        {hasUnsavedChanges && (
                          <span className="px-2 py-0.5 rounded bg-yellow-400/15 text-yellow-300 border border-yellow-400/30 font-bold text-[10px]">
                            Cambios sin guardar
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openMatchResultEditor(m)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-yellow-400 border border-zinc-800 transition"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Corregir Marcador</span>
                        </button>
                        <Link
                          to={`/referee/matches/${m.id}/score`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition"
                        >
                          Planilla
                        </Link>
                        <Link
                          to={`/matches/${m.id}/live`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          En Vivo
                        </Link>
                        <button
                          type="button"
                          disabled={isAnyAdminMutationPending}
                          onClick={() => setMatchToDelete(m)}
                          title="Eliminar partido"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 disabled:opacity-50 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-amber-400 mb-1">
                          Equipo Local
                        </label>
                        <select
                          value={homeVal}
                          onChange={(e) =>
                            updateEditField(m, 'homeTeamId', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-white focus:border-yellow-400 outline-none"
                        >
                          {(allTeams ?? []).map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => swapMatchTeams(m)}
                        title="Invertir Local y Visitante"
                        className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-yellow-400 text-xs font-bold inline-flex items-center justify-center gap-1 transition"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span className="sm:hidden">Invertir</span>
                      </button>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-sky-400 mb-1">
                          Equipo Visitante
                        </label>
                        <select
                          value={awayVal}
                          onChange={(e) =>
                            updateEditField(m, 'awayTeamId', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-white focus:border-yellow-400 outline-none"
                        >
                          {(allTeams ?? []).map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {hasSameTeams && (
                      <p className="text-[11px] font-bold text-rose-400">
                        ⚠ El equipo local y el visitante deben ser diferentes.
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                          Fecha y Hora
                        </label>
                        <input
                          type="datetime-local"
                          value={scheduledVal}
                          onChange={(e) =>
                            updateEditField(m, 'scheduledAt', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                        />
                        <span className="block mt-1 text-[10px] text-zinc-400">
                          Actual: {formatMatchDateTimeLabel(m.scheduledAt)}
                        </span>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                          Cancha / Sede
                        </label>
                        <input
                          type="text"
                          placeholder="Ej. Cancha 1"
                          value={courtVal}
                          onChange={(e) =>
                            updateEditField(m, 'courtNumber', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                          Link Google Maps
                        </label>
                        <input
                          type="url"
                          placeholder="https://maps.google.com/..."
                          value={mapVal}
                          onChange={(e) =>
                            updateEditField(m, 'courtMapUrl', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                          Juez Asignado
                        </label>
                        <select
                          disabled={isAnyAdminMutationPending}
                          value={refVal}
                          onChange={(e) =>
                            handleAssignRefereeChange(m, e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none disabled:opacity-50"
                        >
                          <option value="">Sin juez asignado</option>
                          {referees?.map((ref) => (
                            <option key={ref.id} value={ref.id}>
                              {ref.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          disabled={
                            isAnyAdminMutationPending ||
                            isSavingThis ||
                            hasSameTeams
                          }
                          onClick={() =>
                            scheduleMatchMutation.mutate({ match: m })
                          }
                          className="w-full py-2 rounded-xl text-xs font-black bg-yellow-400 hover:bg-yellow-300 disabled:opacity-50 text-zinc-950 inline-flex items-center justify-center gap-1.5 transition"
                        >
                          {isSavingThis ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Guardando...
                            </>
                          ) : (
                            'Guardar Datos'
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Torneos Oficiales Creados: Iniciar y Programar Canchas */}
        <div className="space-y-6">
          <div className="flex items-center gap-2 px-1">
            <Trophy className="w-5 h-5 text-yellow-400" />
            <h2 className="text-xl font-black text-white">
              Torneos Oficiales Registrados ({officialTournaments.length})
            </h2>
          </div>

          {officialTournaments.map((tournament) => {
            const activeTournamentMatches = tournament.matches.filter(
              (m) => m.status !== 'CANCELLED',
            );
            const confirmedMatchesCount = activeTournamentMatches.filter(
              (m) =>
                Boolean(m.refereeId) &&
                Boolean(m.scheduledAt) &&
                m.homeTeamId !== m.awayTeamId,
            ).length;
            const isReadyToPublish =
              activeTournamentMatches.length > 0 &&
              confirmedMatchesCount === activeTournamentMatches.length;
            const isPublished = tournament.isPublished !== false;

            return (
            <div
              key={tournament.id}
              className="rounded-3xl border border-zinc-800 bg-zinc-900/90 backdrop-blur-xl p-6 space-y-5 shadow-2xl"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
                <div>
                  <h2 className="text-xl font-black text-white flex flex-wrap items-center gap-2.5">
                    {tournament.name}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        isPublished
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {isPublished
                        ? '🌐 Publicado'
                        : '📝 Borrador (Sin Publicar)'}
                    </span>
                    {tournament.status === 'FINISHED' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" />
                        Finalizado
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        tournament.category === 'BENJAMIN'
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : tournament.category === 'MINI'
                            ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                            : 'bg-yellow-400/15 border-yellow-400/30 text-yellow-300'
                      }`}
                    >
                      {tournament.category === 'BENJAMIN'
                        ? '🧒 Benjamín (3v3)'
                        : tournament.category === 'MINI'
                          ? '🏐 Mini (4v4)'
                          : '🏆 Estándar (6v6)'}
                    </span>
                    <Link
                      to={`/tournaments/${tournament.id}`}
                      className="text-xs font-black text-yellow-400 hover:underline"
                    >
                      (Abrir Vista SofaScore ↗)
                    </Link>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Cupo: {tournament.teams.length} / {tournament.maxTeams ?? 20} equipos •{' '}
                    {tournament.groupsCount ?? 2} Grupos • Clasifican {tournament.qualifiersPerGroup} por grupo •{' '}
                    Confirmados (Juez + Hora):{' '}
                    <strong
                      className={
                        isReadyToPublish ? 'text-emerald-400' : 'text-amber-300'
                      }
                    >
                      {confirmedMatchesCount} / {activeTournamentMatches.length}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {tournament.matches.length === 0 ? (
                    <button
                      type="button"
                      disabled={
                        startTournamentMutation.isPending ||
                        tournament.teams.length < 2
                      }
                      onClick={() =>
                        startTournamentMutation.mutate(tournament.id)
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs md:text-sm font-black bg-yellow-400 hover:bg-yellow-300 disabled:opacity-40 text-zinc-950 shadow-lg shadow-yellow-400/25 transition"
                    >
                      {startTournamentMutation.isPending &&
                      startTournamentMutation.variables === tournament.id ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Iniciando Torneo...
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          {tournament.teams.length === 2
                            ? 'Iniciar Torneo (Generar 1 Partido Directo)'
                            : 'Iniciar Torneo (Generar Cruces de 8AM a 6PM)'}
                        </>
                      )}
                    </button>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 text-yellow-400 border border-zinc-800">
                        <CheckCircle2 className="w-4 h-4" />
                        {confirmedMatchesCount}/{activeTournamentMatches.length}{' '}
                        Confirmados
                      </span>
                      {!isPublished && (
                        <button
                          type="button"
                          disabled={
                            !isReadyToPublish ||
                            publishTournamentMutation.isPending
                          }
                          title={
                            isReadyToPublish
                              ? 'Publicar torneo en la cartelera pública'
                              : 'Todos los partidos deben tener Juez asignado y Fecha/Hora guardada antes de publicar'
                          }
                          onClick={() =>
                            publishTournamentMutation.mutate(tournament.id)
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-black bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 shadow-lg shadow-emerald-400/20 transition"
                        >
                          {publishTournamentMutation.isPending &&
                          publishTournamentMutation.variables ===
                            tournament.id ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Publicando...
                            </>
                          ) : (
                            '📢 Publicar Torneo'
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={advanceKnockoutMutation.isPending}
                        onClick={() =>
                          advanceKnockoutMutation.mutate(tournament.id)
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-black bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-zinc-950 transition"
                      >
                        {advanceKnockoutMutation.isPending &&
                        advanceKnockoutMutation.variables === tournament.id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Generando Llaves...
                          </>
                        ) : (
                          <>
                            <Trophy className="w-3.5 h-3.5" />
                            {tournament.phases &&
                            tournament.phases.length > 0 &&
                            tournament.phases[tournament.phases.length - 1]
                              ?.phaseType === 'SINGLE_ELIMINATION'
                              ? '🏆 Avanzar Siguiente Ronda / Gran Final'
                              : `Generar Llaves Fase Final (Top ${tournament.qualifiersPerGroup}/Grupo)`}
                          </>
                        )}
                      </button>
                    </>
                  )}
                  {tournament.status !== 'FINISHED' && (
                    <button
                      type="button"
                      disabled={isAnyAdminMutationPending}
                      onClick={() => {
                        const defaultPhaseId =
                          tournament.phases && tournament.phases.length > 0
                            ? String(
                                tournament.phases[tournament.phases.length - 1]
                                  .id,
                              )
                            : '';
                        setFriendlyForm({
                          tournamentId: String(tournament.id),
                          phaseId: defaultPhaseId,
                          homeTeamId: '',
                          awayTeamId: '',
                          scheduledAt: '',
                          courtNumber: '',
                          courtMapUrl: '',
                          refereeId: '',
                        });
                        setIsFriendlyModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-50 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agregar Partido
                    </button>
                  )}
                  {tournament.status !== 'FINISHED' && (
                    <button
                      type="button"
                      disabled={finishTournamentMutation.isPending}
                      onClick={() => setFinishingTournament(tournament)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Finalizar Torneo
                    </button>
                  )}
                </div>
              </div>

              {!isPublished && (
                <div
                  className={`rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                    isReadyToPublish
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  }`}
                >
                  <span>
                    {activeTournamentMatches.length === 0
                      ? '📝 Este torneo está oculto al público. Inscribe los equipos y genera los partidos para asignarles juez y horario antes de publicarlo.'
                      : isReadyToPublish
                        ? `✓ Todos los ${activeTournamentMatches.length} partidos tienen Juez y Fecha/Hora confirmada. Presiona "📢 Publicar Torneo" para hacerlo público.`
                        : `⚠ Requisito para publicar: todos los partidos deben tener al menos un Juez asignado y su Fecha/Hora guardada (${confirmedMatchesCount} de ${activeTournamentMatches.length} confirmados).`}
                  </span>
                </div>
              )}

              {tournament.matches.length > 0 && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => toggleTournamentMatches(tournament.id)}
                    aria-expanded={Boolean(expandedTournamentIds[tournament.id])}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-zinc-950/90 hover:bg-zinc-800/80 border border-zinc-800 transition text-left"
                  >
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-yellow-400">
                      <Calendar className="w-4 h-4 shrink-0" />
                      <span>
                        Edición de Equipos, Horarios, Cancha, Link Google Maps y Juez (
                        {tournament.matches.length} partidos)
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-300 shrink-0">
                      <span>
                        {expandedTournamentIds[tournament.id]
                          ? 'Ocultar partidos'
                          : 'Programar partidos'}
                      </span>
                      {expandedTournamentIds[tournament.id] ? (
                        <ChevronUp className="w-4 h-4 text-yellow-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-yellow-400" />
                      )}
                    </div>
                  </button>

                  {expandedTournamentIds[tournament.id] &&
                    (() => {
                      const teamNameById = new Map<number, string>();
                      for (const t of tournament.teams ?? []) {
                        teamNameById.set(t.id, t.name);
                      }
                      for (const t of allTeams ?? []) {
                        teamNameById.set(t.id, t.name);
                      }

                      const countByTeam = new Map<number, number>();
                      for (const t of tournament.teams ?? []) {
                        countByTeam.set(t.id, 0);
                      }
                      for (const m of tournament.matches) {
                        const ed = getMatchEditState(m);
                        const hId = Number(ed.homeTeamId);
                        const aId = Number(ed.awayTeamId);
                        if (hId) {
                          countByTeam.set(hId, (countByTeam.get(hId) ?? 0) + 1);
                        }
                        if (aId && aId !== hId) {
                          countByTeam.set(aId, (countByTeam.get(aId) ?? 0) + 1);
                        }
                      }

                      const countEntries = Array.from(
                        countByTeam.entries(),
                      ).sort((a, b) =>
                        (teamNameById.get(a[0]) ?? '').localeCompare(
                          teamNameById.get(b[0]) ?? '',
                        ),
                      );
                      const countsOnly = countEntries.map(([, c]) => c);
                      const minCount =
                        countsOnly.length > 0 ? Math.min(...countsOnly) : 0;
                      const maxCount =
                        countsOnly.length > 0 ? Math.max(...countsOnly) : 0;
                      const isBalanced = minCount === maxCount;
                      const teamOptions =
                        renderTournamentTeamOptions(tournament);

                      return (
                        <div className="space-y-4">
                          {/* Barra resumen en vivo de partidos programados por equipo */}
                          {countEntries.length > 0 && (
                            <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-black uppercase tracking-wider text-zinc-400">
                                  Partidos asignados por equipo:
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                    isBalanced
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  {isBalanced
                                    ? `✓ Equilibrado (${minCount} PJ c/u)`
                                    : `Rango: ${minCount} a ${maxCount} PJ`}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {countEntries.map(([tId, cnt]) => (
                                  <span
                                    key={tId}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] border ${
                                      !isBalanced && cnt === maxCount
                                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 font-bold'
                                        : !isBalanced && cnt === minCount
                                          ? 'bg-sky-500/15 border-sky-400/40 text-sky-200 font-bold'
                                          : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                                    }`}
                                  >
                                    <span>
                                      {teamNameById.get(tId) ?? `Equipo #${tId}`}
                                    </span>
                                    <strong className="text-yellow-400 font-mono">
                                      {cnt} PJ
                                    </strong>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Vista Tarjetas en Móvil (sin scroll horizontal) */}
                          <div className="lg:hidden space-y-3">
                            {tournament.matches.map((m) => {
                              const edit = getMatchEditState(m);
                              const homeVal = edit.homeTeamId;
                              const awayVal = edit.awayTeamId;
                              const dateVal = edit.scheduledAt;
                              const courtVal = edit.courtNumber;
                              const mapVal = edit.courtMapUrl;
                              const refVal = edit.refereeId;
                              const hasSameTeams = homeVal === awayVal;
                              const hasUnsavedChanges = Boolean(
                                scheduleEdits[m.id],
                              );

                              const isSavingThis =
                                scheduleMatchMutation.isPending &&
                                scheduleMatchMutation.variables?.match.id ===
                                  m.id;

                              return (
                                <div
                                  key={m.id}
                                  className={`rounded-2xl border bg-zinc-950/90 p-4 space-y-3 text-xs transition ${
                                    hasSameTeams
                                      ? 'border-rose-500/60'
                                      : hasUnsavedChanges
                                        ? 'border-yellow-400/50'
                                        : 'border-zinc-800'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                                    <div className="text-[11px] text-zinc-400 font-semibold">
                                      Partido #{m.id} • {m.phase?.name ?? 'Fase'} •{' '}
                                      {m.status} ({m.homeSetsWon}-{m.awaySetsWon})
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      {Boolean(m.refereeId) &&
                                      Boolean(m.scheduledAt) ? (
                                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]">
                                          ✓ Confirmado
                                        </span>
                                      ) : (
                                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold text-[10px]">
                                          ⚠ Falta Juez o Fecha
                                        </span>
                                      )}
                                      {hasUnsavedChanges && (
                                        <span className="px-2 py-0.5 rounded bg-yellow-400/15 text-yellow-300 border border-yellow-400/30 font-bold text-[10px]">
                                          Sin guardar
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-amber-400 mb-1">
                                        Equipo Local
                                      </label>
                                      <select
                                        value={homeVal}
                                        onChange={(e) =>
                                          updateEditField(
                                            m,
                                            'homeTeamId',
                                            e.target.value,
                                          )
                                        }
                                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white font-bold text-xs focus:border-yellow-400 outline-none"
                                      >
                                        {teamOptions}
                                      </select>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => swapMatchTeams(m)}
                                      title="Invertir Local y Visitante"
                                      className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-yellow-400 text-xs font-bold inline-flex items-center justify-center gap-1 transition"
                                    >
                                      <ArrowLeftRight className="w-3.5 h-3.5" />
                                      <span className="sm:hidden">Invertir</span>
                                    </button>

                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-sky-400 mb-1">
                                        Equipo Visitante
                                      </label>
                                      <select
                                        value={awayVal}
                                        onChange={(e) =>
                                          updateEditField(
                                            m,
                                            'awayTeamId',
                                            e.target.value,
                                          )
                                        }
                                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white font-bold text-xs focus:border-yellow-400 outline-none"
                                      >
                                        {teamOptions}
                                      </select>
                                    </div>
                                  </div>
                                  {hasSameTeams && (
                                    <p className="text-[11px] font-bold text-rose-400">
                                      ⚠ El equipo local y el visitante deben ser
                                      diferentes.
                                    </p>
                                  )}

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                                        Fecha y Hora
                                      </label>
                                      <input
                                        type="datetime-local"
                                        value={dateVal}
                                        onChange={(e) =>
                                          updateEditField(
                                            m,
                                            'scheduledAt',
                                            e.target.value,
                                          )
                                        }
                                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs"
                                      />
                                      <span className="block mt-1 text-[10px] text-zinc-400">
                                        Actual: {formatMatchDateTimeLabel(m.scheduledAt)}
                                      </span>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                                        Cancha
                                      </label>
                                      <input
                                        type="text"
                                        placeholder="Ej. Cancha Principal"
                                        value={courtVal}
                                        onChange={(e) =>
                                          updateEditField(
                                            m,
                                            'courtNumber',
                                            e.target.value,
                                          )
                                        }
                                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                                        Link Google Maps
                                      </label>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="url"
                                          placeholder="https://maps.google.com/..."
                                          value={mapVal}
                                          onChange={(e) =>
                                            updateEditField(
                                              m,
                                              'courtMapUrl',
                                              e.target.value,
                                            )
                                          }
                                          className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs"
                                        />
                                        {mapVal && (
                                          <a
                                            href={mapVal}
                                            target="_blank"
                                            rel="noreferrer"
                                            title="Abrir en Google Maps"
                                            className="p-2 rounded-xl bg-zinc-800 text-yellow-400 hover:bg-yellow-400 hover:text-zinc-950 shrink-0"
                                          >
                                            <ExternalLink className="w-3.5 h-3.5" />
                                          </a>
                                        )}
                                      </div>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                                        Juez Asignado
                                      </label>
                                      <select
                                        disabled={isAnyAdminMutationPending}
                                        value={refVal}
                                        onChange={(e) =>
                                          handleAssignRefereeChange(
                                            m,
                                            e.target.value,
                                          )
                                        }
                                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs disabled:opacity-50"
                                      >
                                        <option value="">-- Sin Juez --</option>
                                        {referees?.map((r) => (
                                          <option key={r.id} value={r.id}>
                                            {r.name}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-3 gap-2 pt-1">
                                    <button
                                      type="button"
                                      disabled={isAnyAdminMutationPending}
                                      onClick={() => openMatchResultEditor(m)}
                                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 transition"
                                    >
                                      <Edit3 className="w-3.5 h-3.5 text-yellow-400" />
                                      Marcador
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        isAnyAdminMutationPending ||
                                        isSavingThis ||
                                        hasSameTeams
                                      }
                                      onClick={() =>
                                        scheduleMatchMutation.mutate({
                                          match: m,
                                        })
                                      }
                                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-black bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-zinc-950 transition"
                                    >
                                      {isSavingThis ? (
                                        <>
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                          Guardando...
                                        </>
                                      ) : (
                                        'Guardar'
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isAnyAdminMutationPending}
                                      onClick={() => setMatchToDelete(m)}
                                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 disabled:opacity-50 transition"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Eliminar
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Vista Tabla en Escritorio */}
                          <div className="hidden lg:block overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-zinc-800 text-zinc-400 uppercase text-[10px]">
                                  <th className="py-2.5 px-2">
                                    Equipos (Local vs Visitante) / Fase
                                  </th>
                                  <th className="py-2.5 px-2">Fecha y Hora</th>
                                  <th className="py-2.5 px-2">
                                    Nombre Cancha (String)
                                  </th>
                                  <th className="py-2.5 px-2">
                                    Link Google Maps
                                  </th>
                                  <th className="py-2.5 px-2">Juez Asignado</th>
                                  <th className="py-2.5 px-2 text-right">
                                    Guardar
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {tournament.matches.map((m) => {
                                  const edit = getMatchEditState(m);
                                  const homeVal = edit.homeTeamId;
                                  const awayVal = edit.awayTeamId;
                                  const dateVal = edit.scheduledAt;
                                  const courtVal = edit.courtNumber;
                                  const mapVal = edit.courtMapUrl;
                                  const refVal = edit.refereeId;
                                  const hasSameTeams = homeVal === awayVal;
                                  const hasUnsavedChanges = Boolean(
                                    scheduleEdits[m.id],
                                  );

                                  return (
                                    <tr
                                      key={m.id}
                                      className={`border-b transition ${
                                        hasSameTeams
                                          ? 'border-rose-500/50 bg-rose-950/20'
                                          : hasUnsavedChanges
                                            ? 'border-yellow-400/30 bg-yellow-400/5'
                                            : 'border-zinc-800/70 hover:bg-zinc-800/40'
                                      }`}
                                    >
                                      <td className="py-2.5 px-2 min-w-[290px]">
                                        <div className="flex items-center gap-1.5">
                                          <select
                                            value={homeVal}
                                            title="Equipo Local"
                                            onChange={(e) =>
                                              updateEditField(
                                                m,
                                                'homeTeamId',
                                                e.target.value,
                                              )
                                            }
                                            className="w-36 px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-amber-300 font-bold text-xs focus:border-yellow-400 outline-none"
                                          >
                                            {teamOptions}
                                          </select>
                                          <button
                                            type="button"
                                            onClick={() => swapMatchTeams(m)}
                                            title="Invertir Local y Visitante"
                                            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-yellow-400 transition shrink-0"
                                          >
                                            <ArrowLeftRight className="w-3 h-3" />
                                          </button>
                                          <select
                                            value={awayVal}
                                            title="Equipo Visitante"
                                            onChange={(e) =>
                                              updateEditField(
                                                m,
                                                'awayTeamId',
                                                e.target.value,
                                              )
                                            }
                                            className="w-36 px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sky-300 font-bold text-xs focus:border-yellow-400 outline-none"
                                          >
                                            {teamOptions}
                                          </select>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] text-zinc-400">
                                          <span>
                                            #{m.id} • {m.phase?.name ?? 'Fase'} •{' '}
                                            {m.status} ({m.homeSetsWon}-
                                            {m.awaySetsWon})
                                          </span>
                                          {Boolean(m.refereeId) &&
                                          Boolean(m.scheduledAt) ? (
                                            <span className="text-emerald-400 font-bold">
                                              ✓ Confirmado
                                            </span>
                                          ) : (
                                            <span className="text-amber-300 font-bold">
                                              ⚠ Falta Juez/Hora
                                            </span>
                                          )}
                                          {hasSameTeams && (
                                            <span className="text-rose-400 font-bold">
                                              ⚠ Mismo equipo
                                            </span>
                                          )}
                                          {!hasSameTeams && hasUnsavedChanges && (
                                            <span className="text-yellow-400 font-bold">
                                              • Sin guardar
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td className="py-2.5 px-2">
                                        <input
                                          type="datetime-local"
                                          value={dateVal}
                                          onChange={(e) =>
                                            updateEditField(
                                              m,
                                              'scheduledAt',
                                              e.target.value,
                                            )
                                          }
                                          className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs"
                                        />
                                        <span className="block mt-1 text-[10px] text-zinc-400 whitespace-nowrap">
                                          Actual: {formatMatchDateTimeLabel(m.scheduledAt)}
                                        </span>
                                      </td>
                                      <td className="py-2.5 px-2">
                                        <div className="flex items-center gap-1">
                                          <MapPin className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
                                          <input
                                            type="text"
                                            placeholder="Ej. Cancha Principal"
                                            value={courtVal}
                                            onChange={(e) =>
                                              updateEditField(
                                                m,
                                                'courtNumber',
                                                e.target.value,
                                              )
                                            }
                                            className="w-32 px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs"
                                          />
                                        </div>
                                      </td>
                                      <td className="py-2.5 px-2">
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="url"
                                            placeholder="https://maps.google.com/..."
                                            value={mapVal}
                                            onChange={(e) =>
                                              updateEditField(
                                                m,
                                                'courtMapUrl',
                                                e.target.value,
                                              )
                                            }
                                            className="w-40 px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs"
                                          />
                                          {mapVal && (
                                            <a
                                              href={mapVal}
                                              target="_blank"
                                              rel="noreferrer"
                                              title="Abrir en Google Maps"
                                              className="p-1.5 rounded-lg bg-zinc-800 text-yellow-400 hover:bg-yellow-400 hover:text-zinc-950"
                                            >
                                              <ExternalLink className="w-3.5 h-3.5" />
                                            </a>
                                          )}
                                        </div>
                                      </td>
                                      <td className="py-2.5 px-2">
                                        <select
                                          disabled={isAnyAdminMutationPending}
                                          value={refVal}
                                          onChange={(e) =>
                                            handleAssignRefereeChange(
                                              m,
                                              e.target.value,
                                            )
                                          }
                                          className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs disabled:opacity-50"
                                        >
                                          <option value="">-- Sin Juez --</option>
                                          {referees?.map((r) => (
                                            <option key={r.id} value={r.id}>
                                              {r.name}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                      <td className="py-2.5 px-2 text-right">
                                        <div className="inline-flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            disabled={isAnyAdminMutationPending}
                                            onClick={() =>
                                              openMatchResultEditor(m)
                                            }
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 transition"
                                            title="Corregir Marcador / Resultado"
                                          >
                                            <Edit3 className="w-3 h-3 text-yellow-400" />
                                            Marcador
                                          </button>
                                          <button
                                            type="button"
                                            disabled={
                                              isAnyAdminMutationPending ||
                                              hasSameTeams
                                            }
                                            onClick={() =>
                                              scheduleMatchMutation.mutate({
                                                match: m,
                                              })
                                            }
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-black bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-zinc-950 transition"
                                          >
                                            {scheduleMatchMutation.isPending &&
                                            scheduleMatchMutation.variables
                                              ?.match.id === m.id ? (
                                              <>
                                                <Loader2 className="w-3 h-3 animate-spin" />
                                                Guardando...
                                              </>
                                            ) : (
                                              'Guardar'
                                            )}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isAnyAdminMutationPending}
                                            onClick={() => setMatchToDelete(m)}
                                            title="Eliminar partido"
                                            className="inline-flex items-center justify-center p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 disabled:opacity-50 transition"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })()}
                </div>
              )}
            </div>
            );
          })}
        </div>
      </div>

      <ConfirmDeleteModal
        isOpen={Boolean(finishingTournament)}
        title="Finalizar Torneo"
        description={
          finishingTournament
            ? `¿Confirmas que deseas finalizar "${finishingTournament.name}"? El torneo pasará a estado FINALIZADO y seguirá visible en la vista pública de Torneos Activos.`
            : ''
        }
        isLoading={finishTournamentMutation.isPending}
        variant="warning"
        confirmLabel="Aceptar, Finalizar"
        loadingLabel="Finalizando..."
        onCancel={() => setFinishingTournament(null)}
        onConfirm={() => {
          if (finishingTournament) {
            finishTournamentMutation.mutate(finishingTournament.id);
          }
        }}
      />

      {/* Modal: Corregir Marcador / Resultado del Partido */}
      {editingMatchResult && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMatchResultMutation.mutate();
            }}
            className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-zinc-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-yellow-400">
                  Corrección Oficial de Marcador
                </span>
                <h3 className="text-base font-black text-white">
                  {editingMatchResult.match.homeTeam.name} vs{' '}
                  {editingMatchResult.match.awayTeam.name}
                </h3>
              </div>
              <button
                type="button"
                disabled={updateMatchResultMutation.isPending}
                onClick={() => setEditingMatchResult(null)}
                className="text-xs text-zinc-400 hover:text-white disabled:opacity-40"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                  Sets Ganados ({editingMatchResult.match.homeTeam.name})
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={5}
                  value={editingMatchResult.homeSetsWon}
                  onChange={(e) =>
                    setEditingMatchResult({
                      ...editingMatchResult,
                      homeSetsWon: e.target.value.replace(/[^0-9]/g, ''),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-black text-center text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                  Sets Ganados ({editingMatchResult.match.awayTeam.name})
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={5}
                  value={editingMatchResult.awaySetsWon}
                  onChange={(e) =>
                    setEditingMatchResult({
                      ...editingMatchResult,
                      awaySetsWon: e.target.value.replace(/[^0-9]/g, ''),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-black text-center text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                  Estado del Partido
                </label>
                <select
                  value={editingMatchResult.status}
                  onChange={(e) =>
                    setEditingMatchResult({
                      ...editingMatchResult,
                      status: e.target.value as MatchSummary['status'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                >
                  <option value="SCHEDULED">SCHEDULED (Programado)</option>
                  <option value="IN_PROGRESS">IN_PROGRESS (En Curso)</option>
                  <option value="FINISHED">FINISHED (Finalizado)</option>
                  <option value="CANCELLED">CANCELLED (Cancelado)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-zinc-400 mb-1">
                  Equipo Ganador
                </label>
                <select
                  value={editingMatchResult.winnerTeamId}
                  onChange={(e) =>
                    setEditingMatchResult({
                      ...editingMatchResult,
                      winnerTeamId: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                >
                  <option value="">-- Sin Ganador --</option>
                  <option value={editingMatchResult.match.homeTeam.id}>
                    {editingMatchResult.match.homeTeam.name} (Local)
                  </option>
                  <option value={editingMatchResult.match.awayTeam.id}>
                    {editingMatchResult.match.awayTeam.name} (Visitante)
                  </option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-zinc-400">
                  Parciales por Set
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEditingMatchResult({
                      ...editingMatchResult,
                      sets: [
                        ...editingMatchResult.sets,
                        {
                          setNumber: editingMatchResult.sets.length + 1,
                          homeScore: '',
                          awayScore: '',
                        },
                      ],
                    })
                  }
                  className="text-[11px] font-bold text-yellow-400 hover:underline"
                >
                  + Agregar Set
                </button>
              </div>

              <div className="space-y-2 max-h-40 overflow-y-auto">
                {editingMatchResult.sets.map((s, idx) => (
                  <div
                    key={s.setNumber}
                    className="flex items-center gap-2 bg-zinc-950 p-2 rounded-xl border border-zinc-800"
                  >
                    <span className="text-xs font-bold text-zinc-400 w-14">
                      Set {s.setNumber}:
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={s.homeScore}
                      onChange={(e) => {
                        const updatedSets = [...editingMatchResult.sets];
                        updatedSets[idx] = {
                          ...s,
                          homeScore: e.target.value.replace(/[^0-9]/g, ''),
                        };
                        setEditingMatchResult({
                          ...editingMatchResult,
                          sets: updatedSets,
                        });
                      }}
                      className="w-20 px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-bold text-center text-white"
                    />
                    <span className="text-xs text-zinc-500">-</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={s.awayScore}
                      onChange={(e) => {
                        const updatedSets = [...editingMatchResult.sets];
                        updatedSets[idx] = {
                          ...s,
                          awayScore: e.target.value.replace(/[^0-9]/g, ''),
                        };
                        setEditingMatchResult({
                          ...editingMatchResult,
                          sets: updatedSets,
                        });
                      }}
                      className="w-20 px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-bold text-center text-white"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={updateMatchResultMutation.isPending}
                onClick={() => setEditingMatchResult(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-800 text-zinc-300 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={updateMatchResultMutation.isPending}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-zinc-950 transition"
              >
                {updateMatchResultMutation.isPending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Actualizando Marcador...
                  </>
                ) : (
                  'Guardar Resultado'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Registrar Partido Amistoso / Fogueo */}
      {isFriendlyModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!createFriendlyMatchMutation.isPending) {
              setIsFriendlyModalOpen(false);
            }
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!friendlyForm.homeTeamId || !friendlyForm.awayTeamId) {
                toast.error('Selecciona el equipo local y el visitante.');
                return;
              }
              if (friendlyForm.homeTeamId === friendlyForm.awayTeamId) {
                toast.error('El equipo local y visitante deben ser diferentes.');
                return;
              }
              createFriendlyMatchMutation.mutate();
            }}
            className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-zinc-950 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-yellow-400" />
                  Nuevo Partido Amistoso / Fogueo
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Crea un enfrentamiento directo sin generar fixture completo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFriendlyModalOpen(false)}
                className="p-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                  Torneo contenedor (opcional)
                </label>
                <select
                  value={friendlyForm.tournamentId}
                  onChange={(e) => {
                    const nextTId = e.target.value;
                    const selectedT = tournaments?.find(
                      (t) => String(t.id) === nextTId,
                    );
                    const defaultPhaseId =
                      selectedT?.phases && selectedT.phases.length > 0
                        ? String(selectedT.phases[selectedT.phases.length - 1].id)
                        : '';
                    setFriendlyForm((p) => ({
                      ...p,
                      tournamentId: nextTId,
                      phaseId: defaultPhaseId,
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                >
                  <option value="">
                    Automático: Partidos Amistosos / Fogueo
                  </option>
                  {tournaments
                    ?.filter((t) => t.status === 'ACTIVE')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>

              {(() => {
                const selectedT = tournaments?.find(
                  (t) => String(t.id) === friendlyForm.tournamentId,
                );
                if (!selectedT?.phases || selectedT.phases.length === 0) {
                  return null;
                }
                return (
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                      Fase del Torneo
                    </label>
                    <select
                      value={friendlyForm.phaseId}
                      onChange={(e) =>
                        setFriendlyForm((p) => ({
                          ...p,
                          phaseId: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                    >
                      {selectedT.phases.map((ph) => (
                        <option key={ph.id} value={ph.id}>
                          {ph.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                    Equipo Local *
                  </label>
                  <select
                    required
                    value={friendlyForm.homeTeamId}
                    onChange={(e) =>
                      setFriendlyForm((p) => ({
                        ...p,
                        homeTeamId: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                  >
                    <option value="">Selecciona equipo...</option>
                    {allTeams?.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                    Equipo Visitante *
                  </label>
                  <select
                    required
                    value={friendlyForm.awayTeamId}
                    onChange={(e) =>
                      setFriendlyForm((p) => ({
                        ...p,
                        awayTeamId: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                  >
                    <option value="">Selecciona equipo...</option>
                    {allTeams
                      ?.filter((team) => String(team.id) !== friendlyForm.homeTeamId)
                      .map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                    Fecha y Hora
                  </label>
                  <input
                    type="datetime-local"
                    value={friendlyForm.scheduledAt}
                    onChange={(e) =>
                      setFriendlyForm((p) => ({
                        ...p,
                        scheduledAt: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                    Juez Asignado
                  </label>
                  <select
                    value={friendlyForm.refereeId}
                    onChange={(e) =>
                      setFriendlyForm((p) => ({
                        ...p,
                        refereeId: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:border-yellow-400 outline-none"
                  >
                    <option value="">Sin juez asignado</option>
                    {referees?.map((ref) => (
                      <option key={ref.id} value={ref.id}>
                        {ref.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                    Cancha / Sede
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Coliseo Principal"
                    value={friendlyForm.courtNumber}
                    onChange={(e) =>
                      setFriendlyForm((p) => ({
                        ...p,
                        courtNumber: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:border-yellow-400 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1">
                    Link Google Maps
                  </label>
                  <input
                    type="url"
                    placeholder="https://maps.google.com/..."
                    value={friendlyForm.courtMapUrl}
                    onChange={(e) =>
                      setFriendlyForm((p) => ({
                        ...p,
                        courtMapUrl: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:border-yellow-400 outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                disabled={createFriendlyMatchMutation.isPending}
                onClick={() => setIsFriendlyModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-300 border border-zinc-800 transition"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={createFriendlyMatchMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-zinc-950 transition"
              >
                {createFriendlyMatchMutation.isPending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Creando...
                  </>
                ) : (
                  'Crear Partido'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(matchToDelete)}
        title="Eliminar Partido"
        description={
          matchToDelete
            ? `¿Estás seguro de eliminar el partido #${matchToDelete.id} (${matchToDelete.homeTeam.name} vs ${matchToDelete.awayTeam.name})? Se borrarán también sus sets y marcadores registrados.`
            : ''
        }
        isLoading={deleteMatchMutation.isPending}
        onCancel={() => setMatchToDelete(null)}
        onConfirm={() => {
          if (matchToDelete) {
            deleteMatchMutation.mutate(matchToDelete.id);
          }
        }}
      />

      <BlockingActionOverlay
        open={Boolean(adminBlockingOverlay)}
        title={adminBlockingOverlay?.title ?? 'Procesando...'}
        subtitle={adminBlockingOverlay?.subtitle}
      />

      </div>
    </AdminSidebarLayout>
  );
};
