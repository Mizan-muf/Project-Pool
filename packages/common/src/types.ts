export type BallGroup = "solid" | "stripe" | "eight" | "cue";

export interface Vector2 {
  x: number;
  y: number;
}

export interface BallState {
  id: number;
  group: BallGroup;
  number: number;
  position: Vector2;
  velocity: Vector2;
  isPocketed: boolean;
}

export interface PlayerAssignments {
  player1: "solid" | "stripe" | null;
  player2: "solid" | "stripe" | null;
}

export interface TurnState {
  currentPlayer: "player1" | "player2";
  tableOpen: boolean;
  breakShotPending: boolean;
  assignments: PlayerAssignments;
}

export interface GameState {
  timestampMs: number;
  balls: BallState[];
  turn: TurnState;
}

export interface ShotParams {
  angle: number;
  power: number;
  spin: {
    side: number;
    vertical: number;
  };
}

export interface ShotSnapshot {
  timeMs: number;
  gameState: GameState;
}

export interface ShotTelemetry {
  firstObjectBallHit: number | null;
  railContactsAfterFirstHit: number;
  pocketedBallNumbers: number[];
  cueBallScratched: boolean;
}
