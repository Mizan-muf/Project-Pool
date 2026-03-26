import type { BallGroup, GameState, ShotTelemetry, TurnState } from "../types";

type PlayerId = "player1" | "player2";
type AssignableGroup = "solid" | "stripe";

export interface TurnResolutionInput {
  preShot: GameState;
  postShot: GameState;
  telemetry: ShotTelemetry;
}

export interface TurnResolution {
  foul: boolean;
  winner: PlayerId | null;
  nextState: GameState;
  nextPlayer: PlayerId;
  message: string;
}

function cloneGameState(state: GameState): GameState {
  return {
    timestampMs: state.timestampMs,
    turn: {
      currentPlayer: state.turn.currentPlayer,
      tableOpen: state.turn.tableOpen,
      breakShotPending: state.turn.breakShotPending,
      assignments: { ...state.turn.assignments }
    },
    balls: state.balls.map((ball) => ({
      ...ball,
      position: { ...ball.position },
      velocity: { ...ball.velocity }
    }))
  };
}

function opponent(player: PlayerId): PlayerId {
  return player === "player1" ? "player2" : "player1";
}

function groupForBallNumber(ballNumber: number): BallGroup {
  if (ballNumber === 0) {
    return "cue";
  }
  if (ballNumber === 8) {
    return "eight";
  }
  return ballNumber <= 7 ? "solid" : "stripe";
}

function remainingGroupBalls(state: GameState, group: AssignableGroup): number {
  return state.balls.filter((ball) => {
    if (ball.isPocketed) {
      return false;
    }
    return groupForBallNumber(ball.number) === group;
  }).length;
}

function countPocketedByGroup(pocketedBallNumbers: number[], group: AssignableGroup): number {
  return pocketedBallNumbers.filter((num) => groupForBallNumber(num) === group).length;
}

function assignGroupsFromPocketed(
  turn: TurnState,
  pocketedBallNumbers: number[],
  currentPlayer: PlayerId
): void {
  const solids = countPocketedByGroup(pocketedBallNumbers, "solid");
  const stripes = countPocketedByGroup(pocketedBallNumbers, "stripe");

  if (solids === 0 && stripes === 0) {
    return;
  }

  if (solids > 0 && stripes > 0) {
    return;
  }

  const other = opponent(currentPlayer);
  if (solids > 0) {
    turn.assignments[currentPlayer] = "solid";
    turn.assignments[other] = "stripe";
    turn.tableOpen = false;
    return;
  }

  turn.assignments[currentPlayer] = "stripe";
  turn.assignments[other] = "solid";
  turn.tableOpen = false;
}

function isLegalFirstHit(preShot: GameState, firstObjectBallHit: number | null): boolean {
  if (firstObjectBallHit === null) {
    return false;
  }

  const player = preShot.turn.currentPlayer;
  const ownGroup = preShot.turn.assignments[player];
  if (preShot.turn.tableOpen || !ownGroup) {
    return firstObjectBallHit !== 8;
  }

  const targetGroup = remainingGroupBalls(preShot, ownGroup) > 0 ? ownGroup : "eight";
  return groupForBallNumber(firstObjectBallHit) === targetGroup;
}

function resolveEightBallOutcome(
  preShot: GameState,
  telemetry: ShotTelemetry,
  foul: boolean
): PlayerId | null {
  if (!telemetry.pocketedBallNumbers.includes(8)) {
    return null;
  }

  const current = preShot.turn.currentPlayer;
  const other = opponent(current);
  const ownGroup = preShot.turn.assignments[current];

  if (foul || telemetry.cueBallScratched) {
    return other;
  }

  if (!ownGroup) {
    return other;
  }

  const ownRemaining = remainingGroupBalls(preShot, ownGroup);
  return ownRemaining === 0 ? current : other;
}

export function resolveTurn(input: TurnResolutionInput): TurnResolution {
  const nextState = cloneGameState(input.postShot);
  const current = input.preShot.turn.currentPlayer;
  const other = opponent(current);

  const objectPocketed = input.telemetry.pocketedBallNumbers.filter(
    (num) => num !== 0 && num !== 8
  );

  let foul = false;
  const reasons: string[] = [];

  if (input.telemetry.cueBallScratched) {
    foul = true;
    reasons.push("scratch");
  }

  if (!isLegalFirstHit(input.preShot, input.telemetry.firstObjectBallHit)) {
    foul = true;
    reasons.push("illegal first contact");
  }

  if (input.preShot.turn.breakShotPending) {
    const breakValid =
      objectPocketed.length > 0 || input.telemetry.railContactsAfterFirstHit > 0;
    if (!breakValid) {
      foul = true;
      reasons.push("invalid break (no rail or pocket after contact)");
    }
  }

  if (!foul && input.preShot.turn.tableOpen) {
    assignGroupsFromPocketed(nextState.turn, objectPocketed, current);
  } else {
    nextState.turn.tableOpen = input.preShot.turn.tableOpen;
    nextState.turn.assignments = { ...input.preShot.turn.assignments };
  }

  const winner = resolveEightBallOutcome(input.preShot, input.telemetry, foul);

  if (winner) {
    nextState.turn.currentPlayer = winner;
    nextState.turn.breakShotPending = false;
    return {
      foul,
      winner,
      nextState,
      nextPlayer: winner,
      message: winner === current ? "8-ball win." : "8-ball loss."
    };
  }

  const activeGroup = nextState.turn.assignments[current];
  let keepTurn = false;

  if (!foul) {
    if (nextState.turn.tableOpen || !activeGroup) {
      keepTurn = objectPocketed.length > 0;
    } else {
      keepTurn = objectPocketed.some((num) => groupForBallNumber(num) === activeGroup);
    }
  }

  const nextPlayer = foul ? other : keepTurn ? current : other;
  nextState.turn.currentPlayer = nextPlayer;
  nextState.turn.breakShotPending = false;

  const message = foul
    ? `Foul: ${reasons.join(", ")}.`
    : keepTurn
      ? "Legal shot. Continue."
      : "Legal shot. Turn passes.";

  return {
    foul,
    winner: null,
    nextState,
    nextPlayer,
    message
  };
}
