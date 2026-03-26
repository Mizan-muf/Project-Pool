import { TABLE } from "../constants";
import type { BallState } from "../types";

const ROW_GAP = TABLE.ballRadius * 1.9;
const COL_GAP = TABLE.ballRadius * 2.1;

function ballGroupFromNumber(ballNumber: number): BallState["group"] {
  if (ballNumber === 0) {
    return "cue";
  }
  if (ballNumber === 8) {
    return "eight";
  }
  return ballNumber <= 7 ? "solid" : "stripe";
}

function shuffle<T>(arr: T[]): T[] {
  const next = [...arr];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export function generateRackLayout(): BallState[] {
  const cueBall: BallState = {
    id: 0,
    number: 0,
    group: "cue",
    isPocketed: false,
    velocity: { x: 0, y: 0 },
    position: {
      x: TABLE.width * 0.25,
      y: TABLE.height * 0.5
    }
  };

  const solids = shuffle([1, 2, 3, 4, 5, 6, 7]);
  const stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);
  const corners = [solids.pop()!, stripes.pop()!];
  const middleBalls = shuffle([...solids, ...stripes]);

  const triangleNumbers = [
    middleBalls.pop()!,
    middleBalls.pop()!,
    corners[0],
    8,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    middleBalls.pop()!,
    corners[1]
  ];

  const rackTopX = TABLE.width * 0.72;
  const rackTopY = TABLE.height * 0.5;
  const objectBalls: BallState[] = [];

  let index = 0;
  for (let row = 0; row < 5; row += 1) {
    const x = rackTopX + row * ROW_GAP;
    for (let col = 0; col <= row; col += 1) {
      const y = rackTopY - (row * COL_GAP) / 2 + col * COL_GAP;
      const number = triangleNumbers[index];
      objectBalls.push({
        id: number,
        number,
        group: ballGroupFromNumber(number),
        isPocketed: false,
        velocity: { x: 0, y: 0 },
        position: { x, y }
      });
      index += 1;
    }
  }

  return [cueBall, ...objectBalls];
}

