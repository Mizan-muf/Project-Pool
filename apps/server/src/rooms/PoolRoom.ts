import { Room } from "colyseus";
import {
  createInitialGameState,
  resolveTurn,
  simulateShotWithTelemetry,
  type GameState
} from "@pool/common";

interface RoomState {
  gameState: GameState;
  status: "waiting" | "in_play";
}

interface FireMessage {
  angle: number;
  power: number;
  spin: {
    side: number;
    vertical: number;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

export class PoolRoom extends Room<RoomState> {
  override maxClients = 2;

  override onCreate(): void {
    this.setState({
      gameState: createInitialGameState(),
      status: "waiting"
    });

    this.onMessage("fire", (_client, message: FireMessage) => {
      if (this.state.status !== "in_play") {
        return;
      }

      const simulated = simulateShotWithTelemetry(this.state.gameState, {
        angle: Number.isFinite(message.angle) ? message.angle : 0,
        power: clamp(Number.isFinite(message.power) ? message.power : 0, 0, 1),
        spin: {
          side: clamp(Number.isFinite(message.spin?.side) ? message.spin.side : 0, -1, 1),
          vertical: clamp(
            Number.isFinite(message.spin?.vertical) ? message.spin.vertical : 0,
            -1,
            1
          )
        }
      });

      let turnResult = null;
      if (simulated.snapshots.length > 0) {
        const postShot = simulated.snapshots[simulated.snapshots.length - 1].gameState;
        turnResult = resolveTurn({
          preShot: this.state.gameState,
          postShot,
          telemetry: simulated.telemetry
        });
        this.state.gameState = turnResult.nextState;
      }

      this.broadcast("shot_snapshots", simulated.snapshots);
      this.broadcast("shot_telemetry", simulated.telemetry);
      if (turnResult) {
        this.broadcast("turn_result", turnResult);
      }
    });
  }

  override onJoin(): void {
    if (this.clients.length === 2) {
      this.state.status = "in_play";
      this.broadcast("match_ready", {
        status: this.state.status
      });
    }
  }

  override onLeave(): void {
    this.state.status = "waiting";
    this.broadcast("opponent_left", {
      status: this.state.status
    });
  }
}
