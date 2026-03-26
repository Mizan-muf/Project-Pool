export const TABLE = {
  width: 2.54,
  height: 1.27,
  ballRadius: 0.028575,
  pocketRadius: 0.06,
  tickMs: 16
} as const;

export const PHYSICS = {
  maxShotSpeed: 5.2,
  substepsPerTick: 4,
  slidingDeceleration: 1.45,
  rollingDeceleration: 0.38,
  slideToRollPerSecond: 1.6,
  spinDecayPerSecond: 0.75,
  verticalSpinAcceleration: 0.95,
  sideSpinCurveAcceleration: 0.7,
  ballRestitution: 0.96,
  cushionRestitution: 0.88,
  collisionTangentialFriction: 0.18,
  cushionSpinTransfer: 0.28,
  postCollisionSlip: 0.7,
  spinTransferToObject: 0.24,
  spinRetentionAfterHit: 0.55,
  pocketCaptureScale: 0.94,
  stopSpeed: 0.005,
  maxShotDurationMs: 20_000
} as const;
