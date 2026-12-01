import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MatchStatus, Role, SetStatus } from '@prisma/client';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { MatchesService } from '../matches/matches.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CourtLineupPositions,
  VolleyballEngineService,
} from '../volleyball-engine/volleyball-engine.service';
import { ScorePointDto } from './dto/score-point.dto';
import { StartSetDto } from './dto/start-set.dto';
import { UpdateCourtPositionDto } from './dto/update-court-position.dto';
import {
  LiveScoringGateway,
  MatchScoreUpdatedPayload,
} from './live-scoring.gateway';

@Injectable()
export class LiveScoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly volleyballEngine: VolleyballEngineService,
    private readonly liveScoringGateway: LiveScoringGateway,
    private readonly matchesService: MatchesService,
  ) {}

  private async resolvePlayerIdsByJerseys(
    tx: any,
    teamId: number,
    jerseyNumbers: number[],
  ): Promise<number[]> {
    const ids: number[] = [];
    for (const jersey of jerseyNumbers) {
      let player = await tx.player.findFirst({
        where: { teamId, jerseyNumber: jersey },
      });
      if (!player) {
        player = await tx.player.create({
          data: {
            teamId,
            jerseyNumber: jersey,
            firstName: `Jugador #${jersey}`,
            lastName: '',
          },
        });
      }
      ids.push(player.id);
    }
    return ids;
  }

  /**
   * Inicia o configura un set registrando la alineación inicial de 6 jugadores
   * (posiciones 1 a 6) de ambos equipos y el equipo con el primer saque.
   */
  public async startSet(dto: StartSetDto, currentUser: AuthenticatedUser) {
    await this.prisma.$transaction(async (tx) => {
      const match = await tx.match.findUnique({
        where: { id: dto.matchId },
        include: { tournament: true },
      });

      if (!match) {
        throw new NotFoundException(`El partido #${dto.matchId} no existe.`);
      }

      const isAdmin = currentUser.role === Role.ADMIN;
      const isAssignedReferee =
        currentUser.role === Role.REFEREE && match.refereeId === currentUser.id;

      if (!isAdmin && !isAssignedReferee) {
        throw new ForbiddenException(
          'Solo el juez asignado al partido o el administrador puede iniciar un set.',
        );
      }

      const category = match.tournament?.category ?? 'STANDARD';
      const expectedPlayers = category === 'BENJAMIN' ? 3 : category === 'MINI' ? 4 : 6;

      let matchSet = await tx.matchSet.findUnique({
        where: {
          matchId_setNumber: {
            matchId: match.id,
            setNumber: dto.setNumber,
          },
        },
      });

      if (!matchSet) {
        matchSet = await tx.matchSet.create({
          data: {
            matchId: match.id,
            setNumber: dto.setNumber,
            homeScore: 0,
            awayScore: 0,
            servingTeamId: dto.servingTeamId,
            status: SetStatus.IN_PROGRESS,
          },
        });
      } else {
        matchSet = await tx.matchSet.update({
          where: { id: matchSet.id },
          data: {
            servingTeamId: dto.servingTeamId,
            status: SetStatus.IN_PROGRESS,
          },
        });
      }

      const previousLineups =
        dto.setNumber > 1
          ? await tx.setLineup.findMany({
              where: {
                matchSet: {
                  matchId: match.id,
                  setNumber: { lt: dto.setNumber },
                },
              },
              orderBy: { id: 'desc' },
            })
          : [];

      const prevHome = previousLineups.find(
        (l) => l.teamId === match.homeTeamId,
      );
      const prevAway = previousLineups.find(
        (l) => l.teamId === match.awayTeamId,
      );

      const defaultJerseys = Array.from({ length: expectedPlayers }, (_, i) => i + 1);

      const homeIds =
        dto.homeJerseyNumbers && dto.homeJerseyNumbers.length === expectedPlayers
          ? await this.resolvePlayerIdsByJerseys(
              tx,
              match.homeTeamId,
              dto.homeJerseyNumbers,
            )
          : dto.homeLineupPlayerIds && dto.homeLineupPlayerIds.length === expectedPlayers
            ? dto.homeLineupPlayerIds
            : prevHome
              ? [
                  prevHome.pos1PlayerId,
                  prevHome.pos2PlayerId,
                  prevHome.pos3PlayerId,
                  prevHome.pos4PlayerId,
                  prevHome.pos5PlayerId,
                  prevHome.pos6PlayerId,
                ].filter((id): id is number => id !== null && id !== undefined).slice(0, expectedPlayers)
              : await this.resolvePlayerIdsByJerseys(
                  tx,
                  match.homeTeamId,
                  defaultJerseys,
                );

      const awayIds =
        dto.awayJerseyNumbers && dto.awayJerseyNumbers.length === expectedPlayers
          ? await this.resolvePlayerIdsByJerseys(
              tx,
              match.awayTeamId,
              dto.awayJerseyNumbers,
            )
          : dto.awayLineupPlayerIds && dto.awayLineupPlayerIds.length === expectedPlayers
            ? dto.awayLineupPlayerIds
            : prevAway
              ? [
                  prevAway.pos1PlayerId,
                  prevAway.pos2PlayerId,
                  prevAway.pos3PlayerId,
                  prevAway.pos4PlayerId,
                  prevAway.pos5PlayerId,
                  prevAway.pos6PlayerId,
                ].filter((id): id is number => id !== null && id !== undefined).slice(0, expectedPlayers)
              : await this.resolvePlayerIdsByJerseys(
                  tx,
                  match.awayTeamId,
                  defaultJerseys,
                );

      if (homeIds.length < expectedPlayers || awayIds.length < expectedPlayers) {
        throw new BadRequestException(
          `Debes indicar las ${expectedPlayers} posiciones (dorsales) para ambos equipos (categoría ${category}).`,
        );
      }

      const [h1, h2, h3, h4 = null, h5 = null, h6 = null] = homeIds;
      const [a1, a2, a3, a4 = null, a5 = null, a6 = null] = awayIds;

      if (match.status === MatchStatus.SCHEDULED) {
        await tx.match.update({
          where: { id: match.id },
          data: { status: MatchStatus.IN_PROGRESS },
        });
      }

      await tx.setLineup.upsert({
        where: {
          setId_teamId: {
            setId: matchSet.id,
            teamId: match.homeTeamId,
          },
        },
        update: {
          pos1PlayerId: h1,
          pos2PlayerId: h2,
          pos3PlayerId: h3,
          pos4PlayerId: expectedPlayers >= 4 ? h4 : null,
          pos5PlayerId: expectedPlayers >= 5 ? h5 : null,
          pos6PlayerId: expectedPlayers >= 6 ? h6 : null,
        },
        create: {
          setId: matchSet.id,
          teamId: match.homeTeamId,
          pos1PlayerId: h1,
          pos2PlayerId: h2,
          pos3PlayerId: h3,
          pos4PlayerId: expectedPlayers >= 4 ? h4 : null,
          pos5PlayerId: expectedPlayers >= 5 ? h5 : null,
          pos6PlayerId: expectedPlayers >= 6 ? h6 : null,
        },
      });

      await tx.setLineup.upsert({
        where: {
          setId_teamId: {
            setId: matchSet.id,
            teamId: match.awayTeamId,
          },
        },
        update: {
          pos1PlayerId: a1,
          pos2PlayerId: a2,
          pos3PlayerId: a3,
          pos4PlayerId: expectedPlayers >= 4 ? a4 : null,
          pos5PlayerId: expectedPlayers >= 5 ? a5 : null,
          pos6PlayerId: expectedPlayers >= 6 ? a6 : null,
        },
        create: {
          setId: matchSet.id,
          teamId: match.awayTeamId,
          pos1PlayerId: a1,
          pos2PlayerId: a2,
          pos3PlayerId: a3,
          pos4PlayerId: expectedPlayers >= 4 ? a4 : null,
          pos5PlayerId: expectedPlayers >= 5 ? a5 : null,
          pos6PlayerId: expectedPlayers >= 6 ? a6 : null,
        },
      });
    }, { maxWait: 10000, timeout: 15000 });

    const livePayload = await this.matchesService.getMatchLivePayload(
      dto.matchId,
    );
    this.liveScoringGateway.server
      .to(this.liveScoringGateway.getRoomName(dto.matchId))
      .emit('matchScoreUpdated', livePayload);

    return livePayload;
  }

  /**
   * Registra un punto en vivo dentro de una transacción ACID de Prisma
   * y emite el estado actualizado a la sala WebSocket del partido.
   */
  public async scorePoint(
    dto: ScorePointDto,
    currentUser: AuthenticatedUser,
  ): Promise<MatchScoreUpdatedPayload & { liveState?: unknown }> {
    const updatedState = await this.prisma.$transaction(async (tx) => {
      const [match, currentSet] = await Promise.all([
        tx.match.findUnique({
          where: { id: dto.matchId },
          include: {
            tournament: true,
          },
        }),
        tx.matchSet.findUnique({
          where: { id: dto.setId },
          include: {
            lineups: true,
          },
        }),
      ]);

      if (!match) {
        throw new NotFoundException(`El partido #${dto.matchId} no existe.`);
      }

      const isAdmin = currentUser.role === Role.ADMIN;
      const isAssignedReferee =
        currentUser.role === Role.REFEREE && match.refereeId === currentUser.id;

      if (!isAdmin && !isAssignedReferee) {
        throw new ForbiddenException(
          'Solo el juez asignado a este partido o un administrador puede registrar puntos.',
        );
      }

      if (
        match.status === MatchStatus.FINISHED ||
        match.status === MatchStatus.CANCELLED
      ) {
        throw new BadRequestException(
          `El partido se encuentra en estado ${match.status} y no admite más puntos.`,
        );
      }

      if (
        dto.scoringTeamId !== match.homeTeamId &&
        dto.scoringTeamId !== match.awayTeamId
      ) {
        throw new BadRequestException(
          'El equipo anotador no pertenece a este partido.',
        );
      }

      if (!currentSet || currentSet.matchId !== match.id) {
        throw new NotFoundException(
          `El set #${dto.setId} no existe o no pertenece al partido #${match.id}.`,
        );
      }

      if (currentSet.status === SetStatus.COMPLETED) {
        throw new BadRequestException(
          `El set #${currentSet.setNumber} ya está finalizado.`,
        );
      }

      const homeLineupRecord = currentSet.lineups.find(
        (l) => l.teamId === match.homeTeamId,
      );
      const awayLineupRecord = currentSet.lineups.find(
        (l) => l.teamId === match.awayTeamId,
      );

      if (!homeLineupRecord || !awayLineupRecord) {
        throw new BadRequestException(
          'Ambos equipos deben tener su formación inicial registrada en SetLineup antes de anotar puntos.',
        );
      }

      const homeLineup: CourtLineupPositions = {
        pos1PlayerId: homeLineupRecord.pos1PlayerId,
        pos2PlayerId: homeLineupRecord.pos2PlayerId,
        pos3PlayerId: homeLineupRecord.pos3PlayerId,
        pos4PlayerId: homeLineupRecord.pos4PlayerId,
        pos5PlayerId: homeLineupRecord.pos5PlayerId,
        pos6PlayerId: homeLineupRecord.pos6PlayerId,
      };

      const awayLineup: CourtLineupPositions = {
        pos1PlayerId: awayLineupRecord.pos1PlayerId,
        pos2PlayerId: awayLineupRecord.pos2PlayerId,
        pos3PlayerId: awayLineupRecord.pos3PlayerId,
        pos4PlayerId: awayLineupRecord.pos4PlayerId,
        pos5PlayerId: awayLineupRecord.pos5PlayerId,
        pos6PlayerId: awayLineupRecord.pos6PlayerId,
      };

      const category = match.tournament?.category ?? 'STANDARD';
      const playersOnCourt = category === 'BENJAMIN' ? 3 : category === 'MINI' ? 4 : 6;

      const rallyOutcome = this.volleyballEngine.resolveRally({
        homeTeamId: match.homeTeamId,
        awayTeamId: match.awayTeamId,
        currentHomeScore: currentSet.homeScore,
        currentAwayScore: currentSet.awayScore,
        currentServingTeamId: currentSet.servingTeamId,
        scoringTeamId: dto.scoringTeamId,
        homeLineup,
        awayLineup,
        playersOnCourt,
      });

      if (rallyOutcome.didServeChange) {
        if (rallyOutcome.rotatedTeamId === match.homeTeamId) {
          await tx.setLineup.update({
            where: { id: homeLineupRecord.id },
            data: { ...rallyOutcome.newHomeLineup },
          });
        } else if (rallyOutcome.rotatedTeamId === match.awayTeamId) {
          await tx.setLineup.update({
            where: { id: awayLineupRecord.id },
            data: { ...rallyOutcome.newAwayLineup },
          });
        }
      }

      const setCompletion = this.volleyballEngine.evaluateSetCompletion(
        currentSet.setNumber,
        rallyOutcome.newHomeScore,
        rallyOutcome.newAwayScore,
        match.homeTeamId,
        match.awayTeamId,
        {
          maxSets: match.tournament.maxSets,
          pointsRegularSet: match.tournament.pointsRegularSet,
          pointsFinalSet: match.tournament.pointsFinalSet,
          pointsDifference: match.tournament.pointsDifference,
        },
      );

      // Puntos abiertos: el set NO se cierra automáticamente al llegar a la meta.
      // Solo el juez o el administrador cierran el set (finish-set) y el partido (finish-match).
      // `setCompletion` se usa únicamente como sugerencia (punto de set alcanzado).
      const newSetStatus = SetStatus.IN_PROGRESS;

      await tx.matchSet.update({
        where: { id: currentSet.id },
        data: {
          homeScore: rallyOutcome.newHomeScore,
          awayScore: rallyOutcome.newAwayScore,
          servingTeamId: rallyOutcome.newServingTeamId,
          status: newSetStatus,
        },
      });

      const updatedHomeSetsWon = match.homeSetsWon;
      const updatedAwaySetsWon = match.awaySetsWon;
      const updatedMatchStatus: MatchStatus =
        match.status === MatchStatus.SCHEDULED
          ? MatchStatus.IN_PROGRESS
          : match.status;
      const matchWinnerTeamId: number | null = match.winnerTeamId;

      if (match.status === MatchStatus.SCHEDULED) {
        await tx.match.update({
          where: { id: match.id },
          data: {
            status: updatedMatchStatus,
          },
        });
      }

      const payload: MatchScoreUpdatedPayload = {
        matchId: match.id,
        setId: currentSet.id,
        setNumber: currentSet.setNumber,
        homeTeamId: match.homeTeamId,
        awayTeamId: match.awayTeamId,
        homeScore: rallyOutcome.newHomeScore,
        awayScore: rallyOutcome.newAwayScore,
        homeSetsWon: updatedHomeSetsWon,
        awaySetsWon: updatedAwaySetsWon,
        servingTeamId: rallyOutcome.newServingTeamId,
        didServeChange: rallyOutcome.didServeChange,
        rotatedTeamId: rallyOutcome.rotatedTeamId,
        homeLineup: rallyOutcome.newHomeLineup,
        awayLineup: rallyOutcome.newAwayLineup,
        setStatus: newSetStatus,
        setWinnerTeamId: setCompletion.winnerTeamId,
        matchStatus: updatedMatchStatus,
        matchWinnerTeamId,
        updatedAt: new Date().toISOString(),
      };

      return payload;
    }, { maxWait: 10000, timeout: 15000 });

    const liveState = await this.matchesService.getMatchLivePayload(
      dto.matchId,
    );

    this.liveScoringGateway.server
      .to(this.liveScoringGateway.getRoomName(dto.matchId))
      .emit('matchScoreUpdated', {
        ...liveState,
        didServeChange: updatedState.didServeChange,
        rotatedTeamId: updatedState.rotatedTeamId,
      });

    return {
      ...updatedState,
      liveState,
    };
  }

  /**
   * Permite al árbitro o administrador sustituir o corregir directamente
   * el jugador/número en una posición específica de la cancha (P1 a P6).
   */
  public async updateCourtPosition(
    dto: UpdateCourtPositionDto,
    currentUser: AuthenticatedUser,
  ) {
    const match = await this.prisma.match.findUnique({
      where: { id: dto.matchId },
    });

    if (!match) {
      throw new NotFoundException(`El partido #${dto.matchId} no existe.`);
    }

    const isAdmin = currentUser.role === Role.ADMIN;
    const isAssignedReferee =
      currentUser.role === Role.REFEREE && match.refereeId === currentUser.id;

    if (!isAdmin && !isAssignedReferee) {
      throw new ForbiddenException(
        'Solo el juez asignado al partido o el administrador puede modificar las posiciones de cancha.',
      );
    }

    if (dto.positionNumber < 1 || dto.positionNumber > 6) {
      throw new BadRequestException(
        'La posición en cancha debe estar entre P1 y P6.',
      );
    }

    const posField = `pos${dto.positionNumber}PlayerId`;

    const existingLineup = await this.prisma.setLineup.findUnique({
      where: {
        setId_teamId: {
          setId: dto.setId,
          teamId: dto.teamId,
        },
      },
    });

    if (existingLineup) {
      await this.prisma.setLineup.update({
        where: { id: existingLineup.id },
        data: { [posField]: dto.playerId },
      });
    } else {
      await this.prisma.setLineup.create({
        data: {
          setId: dto.setId,
          teamId: dto.teamId,
          pos1PlayerId: dto.playerId,
          pos2PlayerId: dto.playerId,
          pos3PlayerId: dto.playerId,
          [posField]: dto.playerId,
        },
      });
    }

    const liveState = await this.matchesService.getMatchLivePayload(dto.matchId);

    this.liveScoringGateway.server
      .to(this.liveScoringGateway.getRoomName(dto.matchId))
      .emit('matchScoreUpdated', {
        ...liveState,
        didServeChange: false,
        rotatedTeamId: null,
      });

    return liveState;
  }

  /**
   * Permite al árbitro digitar directamente el número de dorsal (#número)
   * de un jugador para colocarlo en la posición P1 a P6 de la cancha.
   * Si no existe un jugador registrado con ese dorsal, lo crea automáticamente.
   */
  public async updateCourtPositionByJersey(
    dto: {
      matchId: number;
      setId: number;
      teamId: number;
      positionNumber: number;
      jerseyNumber: number;
    },
    currentUser: AuthenticatedUser,
  ) {
    const match = await this.prisma.match.findUnique({
      where: { id: dto.matchId },
    });
    if (!match) {
      throw new NotFoundException(`El partido #${dto.matchId} no existe.`);
    }

    const isAdmin = currentUser.role === Role.ADMIN;
    const isAssignedReferee =
      currentUser.role === Role.REFEREE && match.refereeId === currentUser.id;
    if (!isAdmin && !isAssignedReferee) {
      throw new ForbiddenException('No tienes permisos para modificar la cancha.');
    }

    let player = await this.prisma.player.findFirst({
      where: {
        teamId: dto.teamId,
        jerseyNumber: dto.jerseyNumber,
      },
    });

    if (!player) {
      player = await this.prisma.player.create({
        data: {
          teamId: dto.teamId,
          jerseyNumber: dto.jerseyNumber,
          firstName: `Jugador #${dto.jerseyNumber}`,
          lastName: '',
        },
      });
    }

    return this.updateCourtPosition(
      {
        matchId: dto.matchId,
        setId: dto.setId,
        teamId: dto.teamId,
        positionNumber: dto.positionNumber,
        playerId: player.id,
      },
      currentUser,
    );
  }

  private assertCanManageMatch(
    match: { refereeId: number | null },
    currentUser: AuthenticatedUser,
  ) {
    const isAdmin = currentUser.role === Role.ADMIN;
    const isAssignedReferee =
      currentUser.role === Role.REFEREE && match.refereeId === currentUser.id;
    if (!isAdmin && !isAssignedReferee) {
      throw new ForbiddenException(
        'Solo el juez asignado al partido o el administrador puede realizar esta acción.',
      );
    }
  }

  /**
   * Permite al juez o administrador dar por finalizado el set actual.
   */
  /**
   * Permite al juez o administrador corregir directamente el marcador (restar puntos o fijar puntaje)
   * en caso de un error arbitral durante el rally.
   */
  public async adjustScore(
    input: {
      matchId: number;
      setId: number;
      homeScore: number;
      awayScore: number;
      servingTeamId?: number | null;
    },
    currentUser: AuthenticatedUser,
  ) {
    const match = await this.prisma.match.findUnique({
      where: { id: input.matchId },
      include: {
        sets: true,
      },
    });
    if (!match) throw new NotFoundException('El partido no existe.');
    this.assertCanManageMatch(match, currentUser);

    const targetSet = match.sets.find((s) => s.id === input.setId);
    if (!targetSet) {
      throw new NotFoundException(
        `El set #${input.setId} no existe en este partido.`,
      );
    }

    const newHomeScore = Math.max(0, Number(input.homeScore) || 0);
    const newAwayScore = Math.max(0, Number(input.awayScore) || 0);

    await this.prisma.matchSet.update({
      where: { id: targetSet.id },
      data: {
        homeScore: newHomeScore,
        awayScore: newAwayScore,
        servingTeamId:
          input.servingTeamId !== undefined
            ? input.servingTeamId
            : targetSet.servingTeamId,
      },
    });

    const liveState = await this.matchesService.getMatchLivePayload(
      input.matchId,
    );
    this.liveScoringGateway.server
      .to(this.liveScoringGateway.getRoomName(input.matchId))
      .emit('matchScoreUpdated', {
        ...liveState,
        didServeChange: false,
        rotatedTeamId: null,
      });

    return liveState;
  }

  /**
   * Permite al juez o admin cerrar manualmente un set.
   * Sin bloqueo por empate: el juez puede decidir el ganador o registrar empate.
   */
  public async finishSetManually(
    matchId: number,
    setId: number,
    currentUser: AuthenticatedUser,
    explicitWinnerTeamId?: number | null,
  ) {
    const currentSet = await this.prisma.matchSet.findUnique({
      where: { id: setId },
      include: { match: true },
    });
    if (!currentSet || currentSet.matchId !== matchId) {
      throw new NotFoundException('El set no existe en este partido.');
    }
    this.assertCanManageMatch(currentSet.match, currentUser);

    if (currentSet.status === SetStatus.COMPLETED) {
      throw new BadRequestException('Este set ya fue finalizado.');
    }

    let winnerTeamId: number | null = null;
    if (explicitWinnerTeamId !== undefined) {
      winnerTeamId = explicitWinnerTeamId;
    } else if (currentSet.homeScore > currentSet.awayScore) {
      winnerTeamId = currentSet.match.homeTeamId;
    } else if (currentSet.awayScore > currentSet.homeScore) {
      winnerTeamId = currentSet.match.awayTeamId;
    } else {
      winnerTeamId = null;
    }

    await this.prisma.matchSet.update({
      where: { id: setId },
      data: {
        status: SetStatus.COMPLETED,
        winnerTeamId,
      },
    });

    const isHomeWinner = winnerTeamId === currentSet.match.homeTeamId;
    const isAwayWinner = winnerTeamId === currentSet.match.awayTeamId;

    await this.prisma.match.update({
      where: { id: matchId },
      data: {
        homeSetsWon: currentSet.match.homeSetsWon + (isHomeWinner ? 1 : 0),
        awaySetsWon: currentSet.match.awaySetsWon + (isAwayWinner ? 1 : 0),
        status: MatchStatus.IN_PROGRESS,
      },
    });

    const liveState = await this.matchesService.getMatchLivePayload(matchId);
    this.liveScoringGateway.server
      .to(this.liveScoringGateway.getRoomName(matchId))
      .emit('matchScoreUpdated', {
        ...liveState,
        didServeChange: false,
        rotatedTeamId: null,
      });

    return liveState;
  }

  /**
   * Permite al juez o admin dar por terminado el partido completo.
   * Sin bloqueo por empate: se permite empate oficial (winnerTeamId: null)
   * o asignar ganador por decisión arbitral.
   */
  public async finishMatchManually(
    matchId: number,
    currentUser: AuthenticatedUser,
    explicitWinnerTeamId?: number | null,
  ) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: { sets: true },
    });
    if (!match) throw new NotFoundException('El partido no existe.');
    this.assertCanManageMatch(match, currentUser);

    // Si había un set IN_PROGRESS, se finaliza limpiamente
    const inProgressSet = match.sets.find(
      (s) => s.status === SetStatus.IN_PROGRESS,
    );
    let homeSetsWon = match.homeSetsWon;
    let awaySetsWon = match.awaySetsWon;

    if (inProgressSet) {
      let setWinnerTeamId: number | null = null;
      if (inProgressSet.homeScore > inProgressSet.awayScore) {
        setWinnerTeamId = match.homeTeamId;
        homeSetsWon += 1;
      } else if (inProgressSet.awayScore > inProgressSet.homeScore) {
        setWinnerTeamId = match.awayTeamId;
        awaySetsWon += 1;
      }
      await this.prisma.matchSet.update({
        where: { id: inProgressSet.id },
        data: {
          status: SetStatus.COMPLETED,
          winnerTeamId: setWinnerTeamId,
        },
      });
    }

    let finalWinnerTeamId: number | null = null;
    if (explicitWinnerTeamId !== undefined) {
      finalWinnerTeamId = explicitWinnerTeamId;
    } else if (homeSetsWon > awaySetsWon) {
      finalWinnerTeamId = match.homeTeamId;
    } else if (awaySetsWon > homeSetsWon) {
      finalWinnerTeamId = match.awayTeamId;
    } else {
      // Empate oficial
      finalWinnerTeamId = null;
    }

    await this.prisma.match.update({
      where: { id: matchId },
      data: {
        status: MatchStatus.FINISHED,
        homeSetsWon,
        awaySetsWon,
        winnerTeamId: finalWinnerTeamId,
      },
    });

    const liveState = await this.matchesService.getMatchLivePayload(matchId);
    this.liveScoringGateway.server
      .to(this.liveScoringGateway.getRoomName(matchId))
      .emit('matchScoreUpdated', {
        ...liveState,
        didServeChange: false,
        rotatedTeamId: null,
      });

    return liveState;
  }
}
