import { PHYSICS, TABLE } from "../constants";
import type { GameState, ShotParams, ShotSnapshot, ShotTelemetry } from "../types";

interface BallDynamics {
  slip: number;
  sideSpin: number;
  verticalSpin: number;
}

export interface SimulatedShotResult {
  snapshots: ShotSnapshot[];
  telemetry: ShotTelemetry;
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

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function speedOf(vx: number, vy: number): number {
  return Math.hypot(vx, vy);
}

function pocketCenters(): Array<{ x: number; y: number }> {
  return [
    { x: 0, y: 0 },
    { x: TABLE.width / 2, y: 0 },
    { x: TABLE.width, y: 0 },
    { x: 0, y: TABLE.height },
    { x: TABLE.width / 2, y: TABLE.height },
    { x: TABLE.width, y: TABLE.height }
  ];
}

const POCKETS = pocketCenters();

function applySpinForces(
  vx: number,
  vy: number,
  dynamics: BallDynamics,
  dtSec: number
): { vx: number; vy: number } {
  const speed = speedOf(vx, vy);
  if (speed <= PHYSICS.stopSpeed) {
    return { vx, vy };
  }

  const dirX = vx / speed;
  const dirY = vy / speed;
  let nextVx = vx;
  let nextVy = vy;

  if (Math.abs(dynamics.verticalSpin) > 0.0001) {
    const boost = dynamics.verticalSpin * PHYSICS.verticalSpinAcceleration * dtSec;
    nextVx += dirX * boost;
    nextVy += dirY * boost;
  }

  if (Math.abs(dynamics.sideSpin) > 0.0001) {
    const curve = dynamics.sideSpin * PHYSICS.sideSpinCurveAcceleration * dtSec;
    nextVx += -dirY * curve;
    nextVy += dirX * curve;
  }

  const spinDamping = Math.max(0, 1 - PHYSICS.spinDecayPerSecond * dtSec);
  dynamics.sideSpin *= spinDamping;
  dynamics.verticalSpin *= spinDamping;

  return { vx: nextVx, vy: nextVy };
}

function applySurfaceFriction(
  vx: number,
  vy: number,
  dynamics: BallDynamics,
  dtSec: number
): { vx: number; vy: number } {
  const speed = speedOf(vx, vy);
  if (speed <= PHYSICS.stopSpeed) {
    dynamics.slip = 0;
    return { vx: 0, vy: 0 };
  }

  const deceleration =
    PHYSICS.rollingDeceleration +
    (PHYSICS.slidingDeceleration - PHYSICS.rollingDeceleration) * dynamics.slip;
  const reduced = Math.max(0, speed - deceleration * dtSec);
  const ratio = reduced / speed;
  const nextVx = vx * ratio;
  const nextVy = vy * ratio;

  dynamics.slip = Math.max(0, dynamics.slip - PHYSICS.slideToRollPerSecond * dtSec);

  if (reduced <= PHYSICS.stopSpeed) {
    return { vx: 0, vy: 0 };
  }

  return { vx: nextVx, vy: nextVy };
}

function resolveRailCollision(
  x: number,
  y: number,
  vx: number,
  vy: number,
  dynamics: BallDynamics
): { x: number; y: number; vx: number; vy: number; hitRail: boolean } {
  const minX = TABLE.ballRadius;
  const maxX = TABLE.width - TABLE.ballRadius;
  const minY = TABLE.ballRadius;
  const maxY = TABLE.height - TABLE.ballRadius;

  let nextX = x;
  let nextY = y;
  let nextVx = vx;
  let nextVy = vy;
  let hitRail = false;

  if (nextX < minX) {
    nextX = minX;
    nextVx = Math.abs(nextVx) * PHYSICS.cushionRestitution;
    nextVy += dynamics.sideSpin * PHYSICS.cushionSpinTransfer;
    dynamics.sideSpin *= 0.6;
    dynamics.slip = Math.max(dynamics.slip, 0.5);
    hitRail = true;
  } else if (nextX > maxX) {
    nextX = maxX;
    nextVx = -Math.abs(nextVx) * PHYSICS.cushionRestitution;
    nextVy -= dynamics.sideSpin * PHYSICS.cushionSpinTransfer;
    dynamics.sideSpin *= 0.6;
    dynamics.slip = Math.max(dynamics.slip, 0.5);
    hitRail = true;
  }

  if (nextY < minY) {
    nextY = minY;
    nextVy = Math.abs(nextVy) * PHYSICS.cushionRestitution;
    nextVx -= dynamics.sideSpin * PHYSICS.cushionSpinTransfer;
    dynamics.sideSpin *= 0.6;
    dynamics.slip = Math.max(dynamics.slip, 0.5);
    hitRail = true;
  } else if (nextY > maxY) {
    nextY = maxY;
    nextVy = -Math.abs(nextVy) * PHYSICS.cushionRestitution;
    nextVx += dynamics.sideSpin * PHYSICS.cushionSpinTransfer;
    dynamics.sideSpin *= 0.6;
    dynamics.slip = Math.max(dynamics.slip, 0.5);
    hitRail = true;
  }

  return { x: nextX, y: nextY, vx: nextVx, vy: nextVy, hitRail };
}

function maybePocketBall(x: number, y: number): boolean {
  const captureRadius = TABLE.pocketRadius * PHYSICS.pocketCaptureScale;
  for (const pocket of POCKETS) {
    const dx = x - pocket.x;
    const dy = y - pocket.y;
    if (dx * dx + dy * dy <= captureRadius * captureRadius) {
      return true;
    }
  }
  return false;
}

function resolveBallBallCollisions(
  state: GameState,
  dynamicsById: Map<number, BallDynamics>,
  telemetry: ShotTelemetry
): void {
  const minDistance = TABLE.ballRadius * 2;
  const minDistanceSq = minDistance * minDistance;

  for (let i = 0; i < state.balls.length; i += 1) {
    const ballA = state.balls[i];
    if (ballA.isPocketed) {
      continue;
    }

    for (let j = i + 1; j < state.balls.length; j += 1) {
      const ballB = state.balls[j];
      if (ballB.isPocketed) {
        continue;
      }

      const dx = ballB.position.x - ballA.position.x;
      const dy = ballB.position.y - ballA.position.y;
      const distSq = dx * dx + dy * dy;
      if (distSq > minDistanceSq) {
        continue;
      }

      const dist = Math.sqrt(Math.max(distSq, 1e-12));
      const normalX = dist > 0 ? dx / dist : 1;
      const normalY = dist > 0 ? dy / dist : 0;

      const overlap = minDistance - dist;
      if (overlap > 0) {
        const push = overlap / 2;
        ballA.position.x -= normalX * push;
        ballA.position.y -= normalY * push;
        ballB.position.x += normalX * push;
        ballB.position.y += normalY * push;
      }

      const relVx = ballB.velocity.x - ballA.velocity.x;
      const relVy = ballB.velocity.y - ballA.velocity.y;
      const normalVelocity = relVx * normalX + relVy * normalY;
      if (normalVelocity >= 0) {
        continue;
      }

      if (telemetry.firstObjectBallHit === null) {
        if (ballA.number === 0 && ballB.number !== 0) {
          telemetry.firstObjectBallHit = ballB.number;
        } else if (ballB.number === 0 && ballA.number !== 0) {
          telemetry.firstObjectBallHit = ballA.number;
        }
      }

      const impulse = (-(1 + PHYSICS.ballRestitution) * normalVelocity) / 2;
      ballA.velocity.x -= impulse * normalX;
      ballA.velocity.y -= impulse * normalY;
      ballB.velocity.x += impulse * normalX;
      ballB.velocity.y += impulse * normalY;

      const tangentX = -normalY;
      const tangentY = normalX;
      const tangentVelocity = relVx * tangentX + relVy * tangentY;
      const tangentImpulse = tangentVelocity * PHYSICS.collisionTangentialFriction;
      ballA.velocity.x += tangentImpulse * tangentX * 0.5;
      ballA.velocity.y += tangentImpulse * tangentY * 0.5;
      ballB.velocity.x -= tangentImpulse * tangentX * 0.5;
      ballB.velocity.y -= tangentImpulse * tangentY * 0.5;

      const dynamicsA = dynamicsById.get(ballA.id);
      const dynamicsB = dynamicsById.get(ballB.id);
      if (dynamicsA) {
        dynamicsA.slip = Math.max(dynamicsA.slip, PHYSICS.postCollisionSlip);
      }
      if (dynamicsB) {
        dynamicsB.slip = Math.max(dynamicsB.slip, PHYSICS.postCollisionSlip);
      }

      if (ballA.number === 0 && dynamicsA && dynamicsB) {
        dynamicsB.sideSpin = clamp(
          dynamicsB.sideSpin + dynamicsA.sideSpin * PHYSICS.spinTransferToObject,
          -1,
          1
        );
        dynamicsB.verticalSpin = clamp(
          dynamicsB.verticalSpin + dynamicsA.verticalSpin * PHYSICS.spinTransferToObject,
          -1,
          1
        );
        dynamicsA.sideSpin *= PHYSICS.spinRetentionAfterHit;
        dynamicsA.verticalSpin *= PHYSICS.spinRetentionAfterHit;
      }

      if (ballB.number === 0 && dynamicsA && dynamicsB) {
        dynamicsA.sideSpin = clamp(
          dynamicsA.sideSpin + dynamicsB.sideSpin * PHYSICS.spinTransferToObject,
          -1,
          1
        );
        dynamicsA.verticalSpin = clamp(
          dynamicsA.verticalSpin + dynamicsB.verticalSpin * PHYSICS.spinTransferToObject,
          -1,
          1
        );
        dynamicsB.sideSpin *= PHYSICS.spinRetentionAfterHit;
        dynamicsB.verticalSpin *= PHYSICS.spinRetentionAfterHit;
      }
    }
  }
}

export function simulateShotWithTelemetry(
  initialState: GameState,
  shot: ShotParams
): SimulatedShotResult {
  const state = cloneGameState(initialState);
  const cueBall = state.balls.find((ball) => ball.number === 0);
  if (!cueBall || cueBall.isPocketed) {
    return {
      snapshots: [],
      telemetry: {
        firstObjectBallHit: null,
        railContactsAfterFirstHit: 0,
        pocketedBallNumbers: [],
        cueBallScratched: false
      }
    };
  }

  const telemetry: ShotTelemetry = {
    firstObjectBallHit: null,
    railContactsAfterFirstHit: 0,
    pocketedBallNumbers: [],
    cueBallScratched: false
  };

  const dynamicsById = new Map<number, BallDynamics>();
  for (const ball of state.balls) {
    dynamicsById.set(ball.id, {
      slip: 0,
      sideSpin: 0,
      verticalSpin: 0
    });
  }

  const normalizedPower = clamp(shot.power, 0, 1);
  const speed = normalizedPower * PHYSICS.maxShotSpeed;
  cueBall.velocity.x = Math.cos(shot.angle) * speed;
  cueBall.velocity.y = Math.sin(shot.angle) * speed;
  const cueDynamics = dynamicsById.get(cueBall.id);
  if (cueDynamics) {
    cueDynamics.slip = 1;
    cueDynamics.sideSpin = clamp(shot.spin.side, -1, 1);
    cueDynamics.verticalSpin = clamp(shot.spin.vertical, -1, 1);
  }

  const snapshots: ShotSnapshot[] = [];
  let elapsedMs = 0;

  while (elapsedMs <= PHYSICS.maxShotDurationMs) {
    const dtSec = TABLE.tickMs / 1000 / PHYSICS.substepsPerTick;

    for (let substep = 0; substep < PHYSICS.substepsPerTick; substep += 1) {
      for (const ball of state.balls) {
        if (ball.isPocketed) {
          continue;
        }

        const dynamics = dynamicsById.get(ball.id);
        if (!dynamics) {
          continue;
        }

        const spinAdjusted = applySpinForces(ball.velocity.x, ball.velocity.y, dynamics, dtSec);
        ball.velocity.x = spinAdjusted.vx;
        ball.velocity.y = spinAdjusted.vy;

        const frictionAdjusted = applySurfaceFriction(
          ball.velocity.x,
          ball.velocity.y,
          dynamics,
          dtSec
        );
        ball.velocity.x = frictionAdjusted.vx;
        ball.velocity.y = frictionAdjusted.vy;

        ball.position.x += ball.velocity.x * dtSec;
        ball.position.y += ball.velocity.y * dtSec;

        if (maybePocketBall(ball.position.x, ball.position.y)) {
          ball.isPocketed = true;
          ball.velocity.x = 0;
          ball.velocity.y = 0;
          telemetry.pocketedBallNumbers.push(ball.number);
          if (ball.number === 0) {
            telemetry.cueBallScratched = true;
          }
          continue;
        }

        const bounced = resolveRailCollision(
          ball.position.x,
          ball.position.y,
          ball.velocity.x,
          ball.velocity.y,
          dynamics
        );
        ball.position.x = bounced.x;
        ball.position.y = bounced.y;
        ball.velocity.x = bounced.vx;
        ball.velocity.y = bounced.vy;
        if (bounced.hitRail && telemetry.firstObjectBallHit !== null) {
          telemetry.railContactsAfterFirstHit += 1;
        }
      }

      resolveBallBallCollisions(state, dynamicsById, telemetry);
    }

    elapsedMs += TABLE.tickMs;
    state.timestampMs = initialState.timestampMs + elapsedMs;
    snapshots.push({
      timeMs: elapsedMs,
      gameState: cloneGameState(state)
    });

    const allStopped = state.balls.every((ball) => {
      const speedNow = Math.hypot(ball.velocity.x, ball.velocity.y);
      return ball.isPocketed || speedNow <= PHYSICS.stopSpeed;
    });
    if (allStopped) {
      break;
    }
  }

  return { snapshots, telemetry };
}

export function simulateShot(initialState: GameState, shot: ShotParams): ShotSnapshot[] {
  return simulateShotWithTelemetry(initialState, shot).snapshots;
}
