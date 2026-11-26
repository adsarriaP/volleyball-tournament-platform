import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MatchStatus,
  PhaseType,
  TournamentCategory,
  TournamentFormatType,
  TournamentStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateTournamentInput {
  name: string;
  formatType: TournamentFormatType;
  category?: TournamentCategory;
  maxTeams?: number;
  groupsCount?: number;
  maxSets?: number;
  pointsRegularSet?: number;
  pointsFinalSet?: number;
  pointsDifference?: number;
  qualifiersPerGroup?: number;
  startDate?: string;
  endDate?: string;
  dailyStartHour?: number;
  dailyEndHour?: number;
}

export interface StartTournamentInput {
  teamIds?: number[];
  groupsCount?: number;
}

export interface StandingEntry {
  teamId: number;
  teamName: string;
  delegateName?: string | null;
  logoUrl?: string | null;
  groupName?: string;
  played: number;
  won: number;
  lost: number;
  setsWon: number;
  setsLost: number;
  points: number;
  scheduledMatchesCount?: number;
  isQualified?: boolean;
}

@Injectable()
export class TournamentsService {
  constructor(private readonly prisma: PrismaService) {}

  async createTournament(input: CreateTournamentInput) {
    const startDate = input.startDate ? new Date(input.startDate) : null;
    const endDate = input.endDate ? new Date(input.endDate) : null;

    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException(
        'La fecha de fin del torneo no puede ser anterior a la fecha de inicio.',
      );
    }

    return this.prisma.tournament.create({
      data: {
        name: input.name.trim(),
        formatType: input.formatType,
        category: input.category ?? TournamentCategory.STANDARD,
        isPublished: false,
        maxTeams: input.maxTeams ?? 20,
        groupsCount: input.groupsCount ?? 2,
        maxSets: input.maxSets ?? 3,
        pointsRegularSet: input.pointsRegularSet ?? 25,
        pointsFinalSet: input.pointsFinalSet ?? 15,
        pointsDifference: input.pointsDifference ?? 2,
        qualifiersPerGroup: input.qualifiersPerGroup ?? 2,
        startDate,
        endDate,
        dailyStartHour: input.dailyStartHour ?? 8,
        dailyEndHour: input.dailyEndHour ?? 18,
      },
    });
  }

  async findAllTournaments(publishedOnly = false) {
    const tournaments = await this.prisma.tournament.findMany({
      where: publishedOnly ? { isPublished: true } : undefined,
      include: {
        teams: true,
        phases: {
          include: {
            groups: {
              include: {
                members: {
                  include: { team: true },
                },
              },
            },
          },
          orderBy: { phaseOrder: 'asc' },
        },
        matches: {
          include: {
            homeTeam: true,
            awayTeam: true,
            referee: {
              select: { id: true, name: true, email: true },
            },
          },
          orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return tournaments.map((t) => {
      const teamMap = new Map<
        number,
        {
          id: number;
          name: string;
          delegateName?: string | null;
          logoUrl?: string | null;
        }
      >();
      for (const directTeam of t.teams) {
        teamMap.set(directTeam.id, directTeam);
      }
      for (const m of t.matches) {
        teamMap.set(m.homeTeam.id, m.homeTeam);
        teamMap.set(m.awayTeam.id, m.awayTeam);
      }
      for (const p of t.phases) {
        for (const g of p.groups) {
          for (const gm of g.members) {
            teamMap.set(gm.team.id, gm.team);
          }
        }
      }
      return {
        ...t,
        teams: Array.from(teamMap.values()),
      };
    });
  }

  private sortStandings(rows: StandingEntry[]): StandingEntry[] {
    return rows.sort(
      (a, b) =>
        b.points - a.points ||
        b.won - a.won ||
        b.setsWon - b.setsLost - (a.setsWon - a.setsLost),
    );
  }

  async findTournamentDetail(tournamentId: number, teamIdFilter?: number) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: {
        teams: {
          include: { players: true },
        },
        phases: {
          include: {
            groups: {
              include: {
                members: {
                  include: {
                    team: {
                      include: { players: true },
                    },
                  },
                },
              },
            },
          },
          orderBy: { phaseOrder: 'asc' },
        },
        matches: {
          include: {
            phase: true,
            homeTeam: { include: { players: true } },
            awayTeam: { include: { players: true } },
            winnerTeam: true,
            referee: {
              select: { id: true, name: true, email: true },
            },
            sets: {
              orderBy: { setNumber: 'asc' },
            },
          },
          orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!tournament) {
      throw new NotFoundException(`El torneo #${tournamentId} no existe.`);
    }

    const teamsMap = new Map<
      number,
      {
        id: number;
        name: string;
        delegateName?: string | null;
        logoUrl?: string | null;
        players: {
          id: number;
          teamId: number;
          firstName: string;
          lastName: string;
          jerseyNumber: number;
        }[];
      }
    >();

    for (const directTeam of tournament.teams) {
      teamsMap.set(directTeam.id, directTeam);
    }
    for (const phase of tournament.phases) {
      for (const group of phase.groups) {
        for (const member of group.members) {
          teamsMap.set(member.team.id, member.team);
        }
      }
    }
    for (const match of tournament.matches) {
      teamsMap.set(match.homeTeam.id, match.homeTeam);
      teamsMap.set(match.awayTeam.id, match.awayTeam);
    }

    const participatingTeams = Array.from(teamsMap.values());

    // Conteo de partidos programados por equipo
    const matchesCountByTeam = new Map<number, number>();
    for (const m of tournament.matches) {
      matchesCountByTeam.set(
        m.homeTeamId,
        (matchesCountByTeam.get(m.homeTeamId) ?? 0) + 1,
      );
      matchesCountByTeam.set(
        m.awayTeamId,
        (matchesCountByTeam.get(m.awayTeamId) ?? 0) + 1,
      );
    }

    // Mapa de equipo -> nombre de grupo
    const teamGroupNameMap = new Map<number, string>();
    for (const phase of tournament.phases) {
      for (const group of phase.groups) {
        for (const member of group.members) {
          teamGroupNameMap.set(member.teamId, group.name);
        }
      }
    }

    const standingsMap = new Map<number, StandingEntry>();

    for (const team of participatingTeams) {
      standingsMap.set(team.id, {
        teamId: team.id,
        teamName: team.name,
        delegateName: team.delegateName ?? null,
        logoUrl: team.logoUrl ?? null,
        groupName: teamGroupNameMap.get(team.id) ?? 'General',
        played: 0,
        won: 0,
        lost: 0,
        setsWon: 0,
        setsLost: 0,
        points: 0,
        scheduledMatchesCount: matchesCountByTeam.get(team.id) ?? 0,
      });
    }

    for (const m of tournament.matches) {
      if (m.status === MatchStatus.FINISHED) {
        const homeRow = standingsMap.get(m.homeTeamId);
        const awayRow = standingsMap.get(m.awayTeamId);
        if (homeRow && awayRow) {
          homeRow.played += 1;
          awayRow.played += 1;
          homeRow.setsWon += m.homeSetsWon;
          homeRow.setsLost += m.awaySetsWon;
          awayRow.setsWon += m.awaySetsWon;
          awayRow.setsLost += m.homeSetsWon;

          // Si ambos equipos ganaron al menos 1 set (ej. 1-1 en sets decidido por puntos o 2-1 tiebreak):
          const sharedSets = m.homeSetsWon > 0 && m.awaySetsWon > 0;

          if (m.winnerTeamId === m.homeTeamId) {
            homeRow.won += 1;
            awayRow.lost += 1;
            homeRow.points += sharedSets ? 2 : 3;
            awayRow.points += sharedSets ? 1 : 0;
          } else if (m.winnerTeamId === m.awayTeamId) {
            awayRow.won += 1;
            homeRow.lost += 1;
            awayRow.points += sharedSets ? 2 : 3;
            homeRow.points += sharedSets ? 1 : 0;
          } else if (m.winnerTeamId === null) {
            // Empate oficial determinado por el árbitro / administrador
            homeRow.points += 1;
            awayRow.points += 1;
          }
        }
      }
    }

    // Construir Tablas de Posiciones separadas por Grupo
    const groupsBuckets = new Map<string, StandingEntry[]>();
    for (const entry of standingsMap.values()) {
      const gName = entry.groupName ?? 'General';
      if (!groupsBuckets.has(gName)) {
        groupsBuckets.set(gName, []);
      }
      groupsBuckets.get(gName)!.push({ ...entry });
    }

    const groupStandings = Array.from(groupsBuckets.entries()).map(
      ([groupName, rows]) => {
        const sorted = this.sortStandings(rows).map((r, idx) => ({
          ...r,
          isQualified: idx < tournament.qualifiersPerGroup,
        }));
        return {
          groupName,
          qualifiersPerGroup: tournament.qualifiersPerGroup,
          standings: sorted,
        };
      },
    );

    const standings = this.sortStandings(
      Array.from(standingsMap.values()),
    ).map((r, idx) => ({
      ...r,
      isQualified:
        idx < tournament.qualifiersPerGroup * tournament.groupsCount,
    }));

    const filteredMatches = teamIdFilter
      ? tournament.matches.filter(
          (m) => m.homeTeamId === teamIdFilter || m.awayTeamId === teamIdFilter,
        )
      : tournament.matches;

    return {
      ...tournament,
      teams: participatingTeams.map((tm) => ({
        ...tm,
        scheduledMatchesCount: matchesCountByTeam.get(tm.id) ?? 0,
      })),
      standings,
      groupStandings,
      filteredMatches,
      liveMatches: filteredMatches.filter(
        (m) => m.status === MatchStatus.IN_PROGRESS,
      ),
      upcomingMatches: filteredMatches.filter(
        (m) => m.status === MatchStatus.SCHEDULED,
      ),
      finishedMatches: filteredMatches.filter(
        (m) => m.status === MatchStatus.FINISHED,
      ),
    };
  }

  /**
   * Genera jornadas Round-Robin (Método del Círculo / Berger) para que ningún equipo
   * repita partido antes de que todos los demás hayan jugado su jornada.
   */
  private buildRoundRobinRounds(
    teamIds: number[],
  ): { homeTeamId: number; awayTeamId: number }[][] {
    if (teamIds.length < 2) {
      return [];
    }

    const list = [...teamIds];
    if (list.length % 2 !== 0) {
      list.push(-1); // Descanso (BYE)
    }

    const n = list.length;
    const roundsCount = n - 1;
    const half = n / 2;
    const rounds: { homeTeamId: number; awayTeamId: number }[][] = [];

    for (let round = 0; round < roundsCount; round++) {
      const roundPairs: { homeTeamId: number; awayTeamId: number }[] = [];
      for (let i = 0; i < half; i++) {
        const t1 = list[i];
        const t2 = list[n - 1 - i];
        if (t1 !== -1 && t2 !== -1) {
          if (i === 0 && round % 2 === 1) {
            roundPairs.push({ homeTeamId: t2, awayTeamId: t1 });
          } else {
            roundPairs.push({ homeTeamId: t1, awayTeamId: t2 });
          }
        }
      }
      rounds.push(roundPairs);

      // Rotación horaria manteniendo fijo el primer elemento
      const last = list.pop()!;
      list.splice(1, 0, last);
    }

    return rounds;
  }

  private assignAutomaticSchedule(
    pairings: { homeTeamId: number; awayTeamId: number; phaseId: number }[],
    startDate: Date | null,
    endDate: Date | null,
    dailyStartHour: number,
    dailyEndHour: number,
  ): {
    homeTeamId: number;
    awayTeamId: number;
    phaseId: number;
    scheduledAt: Date;
  }[] {
    const baseStart = startDate ? new Date(startDate) : new Date();
    baseStart.setHours(0, 0, 0, 0);

    const baseEnd =
      endDate && endDate >= baseStart
        ? new Date(endDate)
        : new Date(baseStart.getTime() + 6 * 24 * 60 * 60 * 1000);
    baseEnd.setHours(0, 0, 0, 0);

    const startH = Math.max(6, Math.min(20, dailyStartHour || 8));
    const endH = Math.max(startH + 1, Math.min(22, dailyEndHour || 18));

    const candidateSlots: Date[] = [];
    const cursor = new Date(baseStart);
    while (cursor <= baseEnd) {
      for (let hour = startH; hour < endH; hour++) {
        const slot = new Date(cursor);
        slot.setHours(hour, 0, 0, 0);
        candidateSlots.push(slot);
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    if (candidateSlots.length === 0) {
      const fallback = new Date();
      fallback.setHours(8, 0, 0, 0);
      candidateSlots.push(fallback);
    }

    const busyTeamsBySlot = new Map<number, Set<number>>();
    let slotCursor = 0;

    return pairings.map((pair) => {
      let chosenSlot: Date | null = null;

      for (let attempt = 0; attempt < candidateSlots.length * 4; attempt++) {
        const idx = (slotCursor + attempt) % candidateSlots.length;
        const slotDate = candidateSlots[idx];
        const key = slotDate.getTime();
        const busySet = busyTeamsBySlot.get(key) ?? new Set<number>();

        if (
          !busySet.has(pair.homeTeamId) &&
          !busySet.has(pair.awayTeamId)
        ) {
          busySet.add(pair.homeTeamId);
          busySet.add(pair.awayTeamId);
          busyTeamsBySlot.set(key, busySet);
          chosenSlot = slotDate;
          slotCursor = (idx + 1) % candidateSlots.length;
          break;
        }
      }

      if (!chosenSlot) {
        chosenSlot =
          candidateSlots[slotCursor % candidateSlots.length] ?? new Date();
        slotCursor++;
      }

      return {
        ...pair,
        scheduledAt: chosenSlot,
      };
    });
  }

  /**
   * Inicia el torneo:
   * 1. Toma EXCLUSIVAMENTE los equipos inscritos a este torneo específico (`tournamentId: tournament.id`).
   * 2. Si son 20 equipos y 2 grupos de 10:
   *    - Genera 9 partidos intragrupo por cada equipo (Todos contra Todos en Grupo A y B = 90 partidos).
   *    - Genera 1 partido intergrupal cruzado (A[k] vs B[k] = 10 partidos).
   *    - TOTAL GARANTIZADO: 10 partidos programados por equipo (100 partidos en total).
   * 3. Asigna horarios de 8:00 AM a 6:00 PM sin cruces simultáneos.
   */
  async startTournamentAndGenerateMatchups(
    tournamentId: number,
    input: StartTournamentInput,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const tournament = await tx.tournament.findUnique({
          where: { id: tournamentId },
          include: { matches: true },
        });

        if (!tournament) {
          throw new NotFoundException(`El torneo #${tournamentId} no existe.`);
        }

        if (tournament.matches.length > 0) {
          throw new BadRequestException(
            'Este torneo ya fue iniciado y cuenta con cruces generados.',
          );
        }

      // Buscar EXCLUSIVAMENTE equipos asociados a este torneo específico
      const teams = await tx.team.findMany({
        where:
          input.teamIds && input.teamIds.length > 0
            ? { id: { in: input.teamIds }, tournamentId: tournament.id }
            : { tournamentId: tournament.id },
        orderBy: { id: 'asc' },
      });

      if (teams.length < 2) {
        throw new BadRequestException(
          `Se requieren al menos 2 equipos registrados en este torneo para iniciar. Actualmente tiene ${teams.length} equipos inscritos.`,
        );
      }

      const rawPairings: {
        homeTeamId: number;
        awayTeamId: number;
        phaseId: number;
      }[] = [];

      if (tournament.formatType === TournamentFormatType.KNOCKOUT_ONLY) {
        const phaseName =
          teams.length >= 16
            ? 'Octavos de Final'
            : teams.length >= 8
              ? 'Cuartos de Final'
              : teams.length >= 4
                ? 'Semifinales'
                : 'Gran Final';

        const phase = await tx.tournamentPhase.create({
          data: {
            tournamentId: tournament.id,
            name: phaseName,
            phaseOrder: 1,
            phaseType: PhaseType.SINGLE_ELIMINATION,
          },
        });

        for (let i = 0; i + 1 < teams.length; i += 2) {
          rawPairings.push({
            phaseId: phase.id,
            homeTeamId: teams[i].id,
            awayTeamId: teams[i + 1].id,
          });
        }
      } else {
        const requestedGroups =
          tournament.formatType === TournamentFormatType.LEAGUE_ONLY
            ? 1
            : Math.max(1, input.groupsCount ?? tournament.groupsCount ?? 2);

        // Garantizar al menos 2 equipos por grupo para evitar grupos con 0 partidos
        const groupsCount =
          tournament.formatType === TournamentFormatType.LEAGUE_ONLY
            ? 1
            : Math.min(requestedGroups, Math.max(1, Math.floor(teams.length / 2)));

        const phase = await tx.tournamentPhase.create({
          data: {
            tournamentId: tournament.id,
            name:
              tournament.formatType === TournamentFormatType.LEAGUE_ONLY
                ? 'Liga Regular (Todos contra Todos)'
                : `Fase Regular (${groupsCount} Grupos)`,
            phaseOrder: 1,
            phaseType: PhaseType.ROUND_ROBIN,
          },
        });

        const groupBuckets: (typeof teams)[] = Array.from(
          { length: groupsCount },
          () => [],
        );

        teams.forEach((team, idx) => {
          groupBuckets[idx % groupsCount].push(team);
        });

        const roundsByGroup: { homeTeamId: number; awayTeamId: number }[][][] =
          [];

        for (let gIdx = 0; gIdx < groupsCount; gIdx++) {
          const groupLetter = String.fromCharCode(65 + gIdx);
          const group = await tx.phaseGroup.create({
            data: {
              phaseId: phase.id,
              name:
                groupsCount === 1 ? 'Grupo Único' : `Grupo ${groupLetter}`,
            },
          });

          const bucket = groupBuckets[gIdx];
          if (bucket.length > 0) {
            await tx.teamGroupMember.createMany({
              data: bucket.map((t) => ({
                groupId: group.id,
                teamId: t.id,
              })),
              skipDuplicates: true,
            });
          }

          // Partidos Todos contra Todos ordenados por Jornadas (Método del Círculo / Berger)
          roundsByGroup.push(
            this.buildRoundRobinRounds(bucket.map((t) => t.id)),
          );
        }

        // Intercalar jornadas entre grupos para evitar que un mismo equipo juegue varios partidos seguidos
        const maxRounds = Math.max(
          0,
          ...roundsByGroup.map((grpRounds) => grpRounds.length),
        );
        for (let r = 0; r < maxRounds; r++) {
          for (let gIdx = 0; gIdx < roundsByGroup.length; gIdx++) {
            const roundPairs = roundsByGroup[gIdx][r];
            if (roundPairs) {
              for (const pair of roundPairs) {
                rawPairings.push({
                  phaseId: phase.id,
                  homeTeamId: pair.homeTeamId,
                  awayTeamId: pair.awayTeamId,
                });
              }
            }
          }
        }

        // Si son 2 grupos (ej. 2 grupos de 10 equipos donde cada uno tiene 9 partidos intragrupo):
        // Se añade 1 partido intergrupal cruzado (A[k] vs B[k]) para garantizar EXACTAMENTE 10 partidos por equipo.
        if (groupsCount === 2 && groupBuckets[0].length === groupBuckets[1].length) {
          const bucketA = groupBuckets[0];
          const bucketB = groupBuckets[1];
          for (let k = 0; k < bucketA.length; k++) {
            rawPairings.push({
              phaseId: phase.id,
              homeTeamId: bucketA[k].id,
              awayTeamId: bucketB[k].id,
            });
          }
        }
      }

      if (rawPairings.length === 0) {
        throw new BadRequestException(
          'No se pudieron generar cruces con la configuración actual de grupos y equipos. Verifica los equipos inscritos.',
        );
      }

      // Asignar fechas y horarios automáticos entre 8:00 AM y 6:00 PM
      const scheduledPairings = this.assignAutomaticSchedule(
        rawPairings,
        tournament.startDate,
        tournament.endDate,
        tournament.dailyStartHour,
        tournament.dailyEndHour,
      );

      if (scheduledPairings.length > 0) {
        await tx.match.createMany({
          data: scheduledPairings.map((item) => ({
            tournamentId: tournament.id,
            phaseId: item.phaseId,
            homeTeamId: item.homeTeamId,
            awayTeamId: item.awayTeamId,
            status: MatchStatus.SCHEDULED,
            scheduledAt: item.scheduledAt,
            courtNumber: null,
            courtMapUrl: null,
            refereeId: null,
          })),
        });
      }

      const generatedMatches = await tx.match.findMany({
        where: { tournamentId: tournament.id },
        include: {
          homeTeam: true,
          awayTeam: true,
          phase: true,
        },
        orderBy: { id: 'asc' },
      });

      return {
        tournamentId: tournament.id,
        totalMatchesGenerated: generatedMatches.length,
        matches: generatedMatches,
      };
    },
    {
      maxWait: 20000,
      timeout: 90000,
    });
  }

  async advanceGroupQualifiersToKnockout(tournamentId: number) {
    const detail = await this.findTournamentDetail(tournamentId);

    // 1. Revisar si ya existe una fase eliminatoria previa (ej. Semifinales o Cuartos)
    const phases = detail.phases ?? [];
    const lastPhase = phases.length > 0 ? phases[phases.length - 1] : null;

    if (lastPhase && lastPhase.phaseType === PhaseType.SINGLE_ELIMINATION) {
      const lastPhaseMatches = detail.matches.filter(
        (m) => m.phaseId === lastPhase.id,
      );

      if (lastPhaseMatches.length === 0) {
        throw new BadRequestException(
          `La fase ${lastPhase.name} no cuenta con partidos para avanzar.`,
        );
      }

      const pendingMatches = lastPhaseMatches.filter(
        (m) => m.status !== MatchStatus.FINISHED,
      );
      if (pendingMatches.length > 0) {
        throw new BadRequestException(
          `Aún hay ${pendingMatches.length} partido(s) pendiente(s) en ${lastPhase.name}. Los jueces deben finalizar todos los partidos antes de generar la siguiente ronda.`,
        );
      }

      if (
        lastPhaseMatches.length === 1 ||
        lastPhase.name.toLowerCase().includes('gran final')
      ) {
        throw new BadRequestException(
          'El torneo ya disputó la Gran Final y no admite más rondas eliminatorias.',
        );
      }

      // Extraer los ganadores determinados por los árbitros (winnerTeamId)
      const winners: number[] = [];
      for (const m of lastPhaseMatches) {
        if (!m.winnerTeamId) {
          throw new BadRequestException(
            `El partido #${m.id} (${m.homeTeam.name} vs ${m.awayTeam.name}) finalizó en empate sin ganador. En fases eliminatorias el juez debe declarar un equipo ganador (por sets o diferencia de puntos) para avanzar a la final.`,
          );
        }
        winners.push(m.winnerTeamId);
      }

      if (winners.length < 2) {
        throw new BadRequestException(
          'Se requieren al menos 2 equipos ganadores para generar la siguiente ronda eliminatoria.',
        );
      }

      const nextPhaseName =
        winners.length === 2
          ? 'Gran Final'
          : winners.length === 4
            ? 'Semifinales'
            : `Fase Eliminatoria (${winners.length} Equipos)`;

      return this.prisma.$transaction(
        async (tx) => {
          const phase = await tx.tournamentPhase.create({
            data: {
              tournamentId: detail.id,
              name: nextPhaseName,
              phaseOrder: detail.phases.length + 1,
              phaseType: PhaseType.SINGLE_ELIMINATION,
            },
          });

          const rawPairings: {
            homeTeamId: number;
            awayTeamId: number;
            phaseId: number;
          }[] = [];

          for (let i = 0; i + 1 < winners.length; i += 2) {
            rawPairings.push({
              phaseId: phase.id,
              homeTeamId: winners[i],
              awayTeamId: winners[i + 1],
            });
          }

          const scheduled = this.assignAutomaticSchedule(
            rawPairings,
            detail.endDate ?? detail.startDate,
            detail.endDate ?? detail.startDate,
            detail.dailyStartHour,
            detail.dailyEndHour,
          );

          const createdMatches = [];
          for (const p of scheduled) {
            const m = await tx.match.create({
              data: {
                tournamentId: detail.id,
                phaseId: p.phaseId,
                homeTeamId: p.homeTeamId,
                awayTeamId: p.awayTeamId,
                scheduledAt: p.scheduledAt,
                status: MatchStatus.SCHEDULED,
              },
              include: {
                homeTeam: true,
                awayTeam: true,
                phase: true,
              },
            });
            createdMatches.push(m);
          }

          return {
            phaseName: nextPhaseName,
            totalKnockoutMatches: createdMatches.length,
            matches: createdMatches,
          };
        },
        { maxWait: 20000, timeout: 60000 },
      );
    }

    // 2. Si venimos de Fase de Grupos
    if (
      !detail.groupStandings ||
      detail.groupStandings.length === 0
    ) {
      throw new BadRequestException(
        'No existen grupos configurados en este torneo para avanzar a la fase eliminatoria.',
      );
    }

    const qualifiedByGroup = detail.groupStandings.map((g) =>
      g.standings.filter((s) => s.isQualified),
    );

    const allQualified = qualifiedByGroup.flat();
    if (allQualified.length < 2) {
      throw new BadRequestException(
        'Se requieren al menos 2 equipos clasificados para generar la fase final.',
      );
    }

    const phaseName =
      allQualified.length >= 8
        ? 'Cuartos de Final (Fase Eliminatoria)'
        : allQualified.length === 4
          ? 'Semifinales (Fase Final)'
          : 'Gran Final';

    return this.prisma.$transaction(async (tx) => {
      const phase = await tx.tournamentPhase.create({
        data: {
          tournamentId: detail.id,
          name: phaseName,
          phaseOrder: detail.phases.length + 1,
          phaseType: PhaseType.SINGLE_ELIMINATION,
        },
      });

      const pairings: {
        homeTeamId: number;
        awayTeamId: number;
        phaseId: number;
      }[] = [];

      if (qualifiedByGroup.length === 2) {
        const groupA = qualifiedByGroup[0];
        const groupB = qualifiedByGroup[1];
        const maxLen = Math.min(groupA.length, groupB.length);
        for (let i = 0; i < maxLen; i++) {
          const home = groupA[i];
          const away = groupB[maxLen - 1 - i];
          if (home && away && home.teamId !== away.teamId) {
            pairings.push({
              phaseId: phase.id,
              homeTeamId: home.teamId,
              awayTeamId: away.teamId,
            });
          }
        }
      } else {
        for (let i = 0; i + 1 < allQualified.length; i += 2) {
          pairings.push({
            phaseId: phase.id,
            homeTeamId: allQualified[i].teamId,
            awayTeamId: allQualified[i + 1].teamId,
          });
        }
      }

      const scheduled = this.assignAutomaticSchedule(
        pairings,
        detail.endDate ?? detail.startDate,
        detail.endDate ?? detail.startDate,
        detail.dailyStartHour,
        detail.dailyEndHour,
      );

      const createdMatches = [];
      for (const p of scheduled) {
        const m = await tx.match.create({
          data: {
            tournamentId: detail.id,
            phaseId: p.phaseId,
            homeTeamId: p.homeTeamId,
            awayTeamId: p.awayTeamId,
            scheduledAt: p.scheduledAt,
            status: MatchStatus.SCHEDULED,
          },
          include: {
            homeTeam: true,
            awayTeam: true,
            phase: true,
          },
        });
        createdMatches.push(m);
      }

      return {
        phaseName,
        totalKnockoutMatches: createdMatches.length,
        matches: createdMatches,
      };
    });
  }

  async updateTournament(
    id: number,
    input: Partial<CreateTournamentInput>,
  ) {
    const existing = await this.prisma.tournament.findUnique({
      where: { id },
      include: { _count: { select: { teams: true } } },
    });

    if (!existing) {
      throw new NotFoundException(`El torneo #${id} no existe.`);
    }

    if (
      input.maxTeams !== undefined &&
      input.maxTeams < existing._count.teams
    ) {
      throw new BadRequestException(
        `No puedes reducir el cupo a ${input.maxTeams} porque ya hay ${existing._count.teams} equipos inscritos.`,
      );
    }

    const startDate =
      input.startDate !== undefined
        ? input.startDate
          ? new Date(input.startDate)
          : null
        : existing.startDate;
    const endDate =
      input.endDate !== undefined
        ? input.endDate
          ? new Date(input.endDate)
          : null
        : existing.endDate;

    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException(
        'La fecha de fin del torneo no puede ser anterior a la fecha de inicio.',
      );
    }

    const startHour = input.dailyStartHour ?? existing.dailyStartHour;
    const endHour = input.dailyEndHour ?? existing.dailyEndHour;
    if (endHour <= startHour) {
      throw new BadRequestException(
        'La hora de cierre diaria debe ser posterior a la hora de inicio.',
      );
    }

    return this.prisma.tournament.update({
      where: { id },
      data: {
        name: input.name !== undefined ? input.name.trim() : undefined,
        formatType: input.formatType,
        category: input.category,
        maxTeams: input.maxTeams,
        groupsCount: input.groupsCount,
        maxSets: input.maxSets,
        pointsRegularSet: input.pointsRegularSet,
        pointsFinalSet: input.pointsFinalSet,
        pointsDifference: input.pointsDifference,
        qualifiersPerGroup: input.qualifiersPerGroup,
        startDate: input.startDate !== undefined ? startDate : undefined,
        endDate: input.endDate !== undefined ? endDate : undefined,
        dailyStartHour: input.dailyStartHour,
        dailyEndHour: input.dailyEndHour,
      },
    });
  }

  async publishTournament(id: number) {
    const existing = await this.prisma.tournament.findUnique({
      where: { id },
      include: {
        matches: {
          include: {
            homeTeam: true,
            awayTeam: true,
          },
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException(`El torneo #${id} no existe.`);
    }

    const activeMatches = existing.matches.filter(
      (m) => m.status !== MatchStatus.CANCELLED,
    );

    if (activeMatches.length === 0) {
      throw new BadRequestException(
        'No se puede publicar el torneo porque aún no tiene partidos generados. Primero inscribe los equipos y presiona "Iniciar y Generar Cruces".',
      );
    }

    const missingReferee = activeMatches.filter((m) => !m.refereeId);
    const missingSchedule = activeMatches.filter((m) => !m.scheduledAt);
    const invalidTeams = activeMatches.filter(
      (m) => m.homeTeamId === m.awayTeamId,
    );

    if (
      missingReferee.length > 0 ||
      missingSchedule.length > 0 ||
      invalidTeams.length > 0
    ) {
      const reasons: string[] = [];
      if (missingReferee.length > 0) {
        reasons.push(
          `${missingReferee.length} partido(s) sin juez asignado`,
        );
      }
      if (missingSchedule.length > 0) {
        reasons.push(
          `${missingSchedule.length} partido(s) sin fecha y hora programada`,
        );
      }
      if (invalidTeams.length > 0) {
        reasons.push(
          `${invalidTeams.length} partido(s) con el mismo equipo como local y visitante`,
        );
      }

      throw new BadRequestException(
        `No se puede publicar el torneo aún. Todos los partidos asociados deben estar confirmados: faltan ${reasons.join(', ')}.`,
      );
    }

    return this.prisma.tournament.update({
      where: { id },
      data: { isPublished: true },
    });
  }

  async finishTournament(id: number) {
    const existing = await this.prisma.tournament.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`El torneo #${id} no existe.`);
    }
    if (existing.status === TournamentStatus.FINISHED) {
      throw new BadRequestException('Este torneo ya se encuentra finalizado.');
    }

    return this.prisma.tournament.update({
      where: { id },
      data: { status: TournamentStatus.FINISHED },
    });
  }

  async deleteTournament(id: number) {
    const existing = await this.prisma.tournament.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`El torneo #${id} no existe.`);
    }

    return this.prisma.tournament.delete({
      where: { id },
    });
  }
}
