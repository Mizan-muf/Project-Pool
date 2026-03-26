import { generateRackLayout } from "./rules/rack";
import type { GameState } from "./types";

export function createInitialGameState(): GameState {
  return {
    timestampMs: Date.now(),
    balls: generateRackLayout(),
    turn: {
      currentPlayer: "player1",
      tableOpen: true,
      breakShotPending: true,
      assignments: {
        player1: null,
        player2: null
      }
    }
  };
}
