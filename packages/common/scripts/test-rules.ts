import assert from "node:assert/strict";
import { resolveTurn, type GameState, type ShotTelemetry } from "../src/index";

function telemetry(overrides: Partial<ShotTelemetry>): ShotTelemetry {
  return {
    firstObjectBallHit: null,
    railContactsAfterFirstHit: 0,
    pocketedBallNumbers: [],
    cueBallScratched: false,
    ...overrides
  };
}

function testOpenTableAssignment(): void {
  const preShot: GameState = {
    timestampMs: 0,
    turn: {
      currentPlayer: "player1",
      tableOpen: true,
      breakShotPending: false,
      assignments: { player1: null, player2: null }
    },
    balls: [
      {
        id: 0,
        group: "cue",
        number: 0,
        position: { x: 0, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      },
      {
        id: 1,
        group: "solid",
        number: 1,
        position: { x: 1, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      },
      {
        id: 9,
        group: "stripe",
        number: 9,
        position: { x: 2, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      },
      {
        id: 8,
        group: "eight",
        number: 8,
        position: { x: 3, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      }
    ]
  };

  const postShot: GameState = {
    ...preShot,
    balls: preShot.balls.map((b) => ({ ...b }))
  };
  postShot.balls.find((b) => b.number === 1)!.isPocketed = true;

  const result = resolveTurn({
    preShot,
    postShot,
    telemetry: telemetry({
      firstObjectBallHit: 1,
      pocketedBallNumbers: [1]
    })
  });

  assert.equal(result.foul, false);
  assert.equal(result.nextPlayer, "player1");
  assert.equal(result.nextState.turn.tableOpen, false);
  assert.equal(result.nextState.turn.assignments.player1, "solid");
  assert.equal(result.nextState.turn.assignments.player2, "stripe");
}

function testScratchFoul(): void {
  const preShot: GameState = {
    timestampMs: 0,
    turn: {
      currentPlayer: "player1",
      tableOpen: false,
      breakShotPending: false,
      assignments: { player1: "solid", player2: "stripe" }
    },
    balls: [
      {
        id: 0,
        group: "cue",
        number: 0,
        position: { x: 0, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      },
      {
        id: 1,
        group: "solid",
        number: 1,
        position: { x: 1, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      }
    ]
  };

  const postShot: GameState = {
    ...preShot,
    balls: preShot.balls.map((b) => ({ ...b }))
  };
  postShot.balls.find((b) => b.number === 0)!.isPocketed = true;

  const result = resolveTurn({
    preShot,
    postShot,
    telemetry: telemetry({
      firstObjectBallHit: 1,
      pocketedBallNumbers: [0],
      cueBallScratched: true
    })
  });

  assert.equal(result.foul, true);
  assert.equal(result.nextPlayer, "player2");
  assert.equal(result.winner, null);
}

function testEarlyEightBallLoss(): void {
  const preShot: GameState = {
    timestampMs: 0,
    turn: {
      currentPlayer: "player1",
      tableOpen: false,
      breakShotPending: false,
      assignments: { player1: "solid", player2: "stripe" }
    },
    balls: [
      {
        id: 0,
        group: "cue",
        number: 0,
        position: { x: 0, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      },
      {
        id: 1,
        group: "solid",
        number: 1,
        position: { x: 1, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      },
      {
        id: 8,
        group: "eight",
        number: 8,
        position: { x: 2, y: 0 },
        velocity: { x: 0, y: 0 },
        isPocketed: false
      }
    ]
  };

  const postShot: GameState = {
    ...preShot,
    balls: preShot.balls.map((b) => ({ ...b }))
  };
  postShot.balls.find((b) => b.number === 8)!.isPocketed = true;

  const result = resolveTurn({
    preShot,
    postShot,
    telemetry: telemetry({
      firstObjectBallHit: 8,
      pocketedBallNumbers: [8]
    })
  });

  assert.equal(result.winner, "player2");
}

function run(): void {
  testOpenTableAssignment();
  testScratchFoul();
  testEarlyEightBallLoss();
  console.log("Rule tests passed: assignment, foul handling, and 8-ball loss logic.");
}

run();
