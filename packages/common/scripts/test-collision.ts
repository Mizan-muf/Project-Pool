import assert from "node:assert/strict";
import { TABLE, simulateShot, type GameState, type ShotSnapshot } from "../src/index";

function baseTurnState(): GameState["turn"] {
  return {
    currentPlayer: "player1",
    tableOpen: true,
    breakShotPending: false,
    assignments: {
      player1: null,
      player2: null
    }
  };
}

function speedFromSnapshot(snapshot: ShotSnapshot, ballNumber: number): number {
  const ball = snapshot.gameState.balls.find((b) => b.number === ballNumber);
  if (!ball) {
    return 0;
  }
  return Math.hypot(ball.velocity.x, ball.velocity.y);
}

function testHeadOnBallCollision(): void {
  const cueStartX = TABLE.width * 0.3;
  const cueY = TABLE.height * 0.5;
  const objectStartX = cueStartX + 0.32;

  const state: GameState = {
    timestampMs: 0,
    turn: baseTurnState(),
    balls: [
      {
        id: 0,
        group: "cue",
        number: 0,
        position: { x: cueStartX, y: cueY },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      },
      {
        id: 1,
        group: "solid",
        number: 1,
        position: { x: objectStartX, y: cueY },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      }
    ]
  };

  const snapshots = simulateShot(state, {
    angle: 0,
    power: 0.7,
    spin: { side: 0, vertical: 0 }
  });

  assert(snapshots.length > 0, "No snapshots generated for head-on test.");
  const final = snapshots[snapshots.length - 1].gameState;
  const objectBall = final.balls.find((b) => b.number === 1);
  assert(objectBall, "Object ball missing in final state.");
  assert(
    objectBall.position.x > objectStartX + 0.05,
    `Expected object ball to move after collision, got x=${objectBall.position.x.toFixed(4)}`
  );

  const hadObjectMotion = snapshots.some((snap) => speedFromSnapshot(snap, 1) > 0.03);
  assert(hadObjectMotion, "Object ball never gained velocity from cue impact.");
}

function testCushionCollision(): void {
  const nearRightRail = TABLE.width - TABLE.ballRadius - 0.03;

  const state: GameState = {
    timestampMs: 0,
    turn: baseTurnState(),
    balls: [
      {
        id: 0,
        group: "cue",
        number: 0,
        position: { x: nearRightRail, y: TABLE.height * 0.5 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      }
    ]
  };

  const snapshots = simulateShot(state, {
    angle: 0,
    power: 0.45,
    spin: { side: 0, vertical: 0 }
  });

  assert(snapshots.length > 0, "No snapshots generated for cushion test.");
  const bouncedLeft = snapshots.some((snap) => {
    const cue = snap.gameState.balls[0];
    return cue.velocity.x < -0.03;
  });
  assert(bouncedLeft, "Cue ball never bounced back from right cushion.");
}

function run(): void {
  testHeadOnBallCollision();
  testCushionCollision();
  console.log("Collision tests passed: ball-ball and cushion collision behavior detected.");
}

run();
