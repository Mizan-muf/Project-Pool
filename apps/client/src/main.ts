import { Application, Container, Graphics, Text } from "pixi.js";
import {
  TABLE,
  createInitialGameState,
  simulateShot,
  type BallState,
  type GameState,
  type ShotSnapshot
} from "@pool/common";
import "./style.css";

interface LayoutState {
  scale: number;
  tableX: number;
  tableY: number;
}

interface ReplayFrame {
  timeMs: number;
  gameState: GameState;
}

interface ActiveReplay {
  frames: ReplayFrame[];
  startedAtMs: number;
  durationMs: number;
}

interface Vec2 {
  x: number;
  y: number;
}

const app = new Application({
  resizeTo: window,
  antialias: true,
  backgroundColor: 0x10251e
});

const canvas = app.view as HTMLCanvasElement;
document.getElementById("app")?.appendChild(canvas);

const root = new Container();
const tableLayer = new Container();
const guideLayer = new Container();
const ballLayer = new Container();
const hudLayer = new Container();
root.addChild(tableLayer, guideLayer, ballLayer, hudLayer);
app.stage.addChild(root);

const margin = 40;
const ballGraphics = new Map<number, Graphics>();

let authoritativeState = createInitialGameState();
let layout = computeLayout();
let activeReplay: ActiveReplay | null = null;

let pointerScreen: Vec2 = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
let aimAngle = 0;
let chargingShot = false;
let chargeStartMs = 0;
let shotPower = 0.15;

let ballInHandMode = authoritativeState.turn.breakShotPending;
let draggingCueBall = false;
let dragStartWorld: Vec2 | null = null;

const spinState = {
  side: 0,
  vertical: 0
};

const hintText = new Text("Aim with pointer. Hold click for power, release to shoot.", {
  fill: 0xf4f4f4,
  fontFamily: "Trebuchet MS",
  fontSize: 15
});
hudLayer.addChild(hintText);

const powerBarBg = new Graphics();
const powerBarFill = new Graphics();
hudLayer.addChild(powerBarBg, powerBarFill);

createSpinControls();
drawTable();
syncBallGraphics(authoritativeState.balls);
renderBallStates(authoritativeState.balls);
positionHud();
refreshGuides();

window.addEventListener("resize", () => {
  layout = computeLayout();
  drawTable();
  redrawBallGeometry();
  renderBallStates(authoritativeState.balls);
  if (activeReplay) {
    const state = stateAtReplayElapsed(activeReplay, performance.now() - activeReplay.startedAtMs);
    renderBallStates(state.balls);
  }
  positionHud();
  refreshGuides();
});

window.addEventListener("keydown", (event) => {
  if (event.key.toLowerCase() === "b" && !activeReplay) {
    ballInHandMode = !ballInHandMode;
    hintText.text = ballInHandMode
      ? "Ball-in-hand active. Drag cue ball to place."
      : "Ball-in-hand disabled. Aim and shoot.";
    refreshGuides();
  }
});

canvas.addEventListener("pointermove", (event: PointerEvent) => {
  pointerScreen = canvasPoint(event);
  if (draggingCueBall) {
    updateCueBallDrag(pointerToWorld(pointerScreen));
  }
  updateAimAngle();
  refreshGuides();
});

canvas.addEventListener("pointerdown", (event: PointerEvent) => {
  if (activeReplay) {
    return;
  }

  pointerScreen = canvasPoint(event);
  const cueBall = cueBallFrom(authoritativeState);
  if (!cueBall || cueBall.isPocketed) {
    return;
  }

  if (ballInHandMode && isPointerOnCueBall(pointerScreen, cueBall)) {
    draggingCueBall = true;
    dragStartWorld = { ...cueBall.position };
    hintText.text = "Drag cue ball. Release to validate placement.";
    refreshGuides();
    return;
  }

  if (ballInHandMode) {
    hintText.text = "Ball-in-hand active. Drag the cue ball first.";
    return;
  }

  chargingShot = true;
  chargeStartMs = performance.now();
  shotPower = 0.15;
  hintText.text = "Charging shot...";
  refreshGuides();
});

canvas.addEventListener("pointerup", () => {
  if (draggingCueBall) {
    finalizeCueBallPlacement();
    draggingCueBall = false;
    dragStartWorld = null;
    refreshGuides();
    return;
  }

  if (!chargingShot || activeReplay || ballInHandMode) {
    chargingShot = false;
    return;
  }

  chargingShot = false;
  shoot(aimAngle, shotPower);
  refreshGuides();
});

canvas.addEventListener("pointerleave", () => {
  if (chargingShot && !ballInHandMode && !activeReplay) {
    chargingShot = false;
    shoot(aimAngle, shotPower);
  }
  if (draggingCueBall) {
    finalizeCueBallPlacement();
    draggingCueBall = false;
    dragStartWorld = null;
  }
  refreshGuides();
});

app.ticker.add(() => {
  if (chargingShot) {
    const heldMs = performance.now() - chargeStartMs;
    shotPower = Math.min(1, 0.15 + heldMs / 1200);
  }

  if (activeReplay) {
    const elapsed = performance.now() - activeReplay.startedAtMs;
    const interpolated = stateAtReplayElapsed(activeReplay, elapsed);
    renderBallStates(interpolated.balls);
    if (elapsed >= activeReplay.durationMs) {
      authoritativeState = cloneGameState(activeReplay.frames[activeReplay.frames.length - 1].gameState);
      activeReplay = null;
      hintText.text = "Shot complete. Aim and shoot again.";
    }
  } else {
    renderBallStates(authoritativeState.balls);
  }

  refreshGuides();
});

function shoot(angle: number, power: number): void {
  const snapshots = simulateShot(authoritativeState, {
    angle,
    power,
    spin: {
      side: spinState.side,
      vertical: spinState.vertical
    }
  });

  if (snapshots.length === 0) {
    hintText.text = "No valid shot produced.";
    return;
  }

  const frames = toReplayFrames(authoritativeState, snapshots);
  activeReplay = {
    frames,
    startedAtMs: performance.now(),
    durationMs: frames[frames.length - 1].timeMs
  };
  hintText.text = "Replaying authoritative snapshots...";
}

function createSpinControls(): void {
  const host = document.getElementById("app");
  if (!host) {
    return;
  }

  const panel = document.createElement("div");
  panel.className = "controls-panel";
  panel.innerHTML = `
    <div class="controls-title">Spin & Shot</div>
    <label>English: <span id="spin-side-label">0.00</span></label>
    <input id="spin-side" type="range" min="-1" max="1" step="0.01" value="0" />
    <label>Draw / Follow: <span id="spin-vertical-label">0.00</span></label>
    <input id="spin-vertical" type="range" min="-1" max="1" step="0.01" value="0" />
    <div class="controls-tip">Press <b>B</b> to toggle ball-in-hand mode</div>
  `;
  host.appendChild(panel);

  const side = panel.querySelector<HTMLInputElement>("#spin-side");
  const vertical = panel.querySelector<HTMLInputElement>("#spin-vertical");
  const sideLabel = panel.querySelector<HTMLElement>("#spin-side-label");
  const verticalLabel = panel.querySelector<HTMLElement>("#spin-vertical-label");

  side?.addEventListener("input", () => {
    spinState.side = Number(side.value);
    if (sideLabel) {
      sideLabel.textContent = spinState.side.toFixed(2);
    }
  });

  vertical?.addEventListener("input", () => {
    spinState.vertical = Number(vertical.value);
    if (verticalLabel) {
      verticalLabel.textContent = spinState.vertical.toFixed(2);
    }
  });
}

function computeLayout(): LayoutState {
  const sx = (window.innerWidth - margin * 2) / TABLE.width;
  const sy = (window.innerHeight - margin * 2) / TABLE.height;
  const scale = Math.max(1, Math.min(sx, sy));
  return {
    scale,
    tableX: (window.innerWidth - TABLE.width * scale) / 2,
    tableY: (window.innerHeight - TABLE.height * scale) / 2
  };
}

function drawTable(): void {
  tableLayer.removeChildren();

  const frame = new Graphics();
  frame.beginFill(0x4b2c19);
  frame.drawRoundedRect(
    layout.tableX - 20,
    layout.tableY - 20,
    TABLE.width * layout.scale + 40,
    TABLE.height * layout.scale + 40,
    20
  );
  frame.endFill();
  tableLayer.addChild(frame);

  const cloth = new Graphics();
  cloth.beginFill(0x0f6a4b);
  cloth.drawRoundedRect(
    layout.tableX,
    layout.tableY,
    TABLE.width * layout.scale,
    TABLE.height * layout.scale,
    14
  );
  cloth.endFill();
  tableLayer.addChild(cloth);

  const kitchenGuide = new Graphics();
  kitchenGuide.lineStyle(1.5, 0xe9db9f, 0.35);
  kitchenGuide.moveTo(layout.tableX + TABLE.width * 0.5 * layout.scale, layout.tableY);
  kitchenGuide.lineTo(
    layout.tableX + TABLE.width * 0.5 * layout.scale,
    layout.tableY + TABLE.height * layout.scale
  );
  tableLayer.addChild(kitchenGuide);

  for (const pocket of pocketCenters()) {
    const pocketGraphic = new Graphics();
    pocketGraphic.beginFill(0x111111);
    pocketGraphic.drawCircle(
      layout.tableX + pocket.x * layout.scale,
      layout.tableY + pocket.y * layout.scale,
      TABLE.pocketRadius * layout.scale
    );
    pocketGraphic.endFill();
    tableLayer.addChild(pocketGraphic);
  }
}

function syncBallGraphics(balls: BallState[]): void {
  for (const ball of balls) {
    if (ballGraphics.has(ball.id)) {
      continue;
    }
    const graphic = new Graphics();
    ballGraphics.set(ball.id, graphic);
    ballLayer.addChild(graphic);
  }
  redrawBallGeometry();
}

function redrawBallGeometry(): void {
  for (const [id, graphic] of ballGraphics.entries()) {
    const ball = authoritativeState.balls.find((b) => b.id === id);
    if (!ball) {
      continue;
    }
    graphic.clear();
    graphic.lineStyle(2, 0x2a2a2a, 0.6);
    graphic.beginFill(ballColor(ball));
    graphic.drawCircle(0, 0, TABLE.ballRadius * layout.scale);
    graphic.endFill();
  }
}

function renderBallStates(balls: BallState[]): void {
  syncBallGraphics(balls);
  for (const ball of balls) {
    const graphic = ballGraphics.get(ball.id);
    if (!graphic) {
      continue;
    }
    graphic.visible = !ball.isPocketed;
    graphic.x = layout.tableX + ball.position.x * layout.scale;
    graphic.y = layout.tableY + ball.position.y * layout.scale;
  }
}

function refreshGuides(): void {
  guideLayer.removeChildren();
  drawPowerBar();
  const cueBall = cueBallFrom(authoritativeState);
  if (!cueBall || cueBall.isPocketed || activeReplay) {
    return;
  }

  if (ballInHandMode) {
    drawPlacementZone();
    return;
  }

  drawCueStick(cueBall);
  drawAimAssist(cueBall);
}

function drawPowerBar(): void {
  const width = 190;
  const height = 12;
  const x = 16;
  const y = 40;
  powerBarBg.clear();
  powerBarBg.beginFill(0x0f0f0f, 0.7);
  powerBarBg.drawRoundedRect(x, y, width, height, 5);
  powerBarBg.endFill();

  powerBarFill.clear();
  powerBarFill.beginFill(0xf28d35, 0.95);
  powerBarFill.drawRoundedRect(x + 2, y + 2, (width - 4) * shotPower, height - 4, 4);
  powerBarFill.endFill();
}

function drawCueStick(cueBall: BallState): void {
  const cue = new Graphics();
  const cuePos = worldToScreen(cueBall.position);
  const pullBack = 30 + shotPower * 40;
  const len = 220;
  const dir = { x: Math.cos(aimAngle), y: Math.sin(aimAngle) };
  const start = {
    x: cuePos.x - dir.x * (pullBack + len),
    y: cuePos.y - dir.y * (pullBack + len)
  };
  const end = {
    x: cuePos.x - dir.x * pullBack,
    y: cuePos.y - dir.y * pullBack
  };
  cue.lineStyle(5, 0xd4b27e, 0.9);
  cue.moveTo(start.x, start.y);
  cue.lineTo(end.x, end.y);
  guideLayer.addChild(cue);
}

function drawAimAssist(cueBall: BallState): void {
  const hit = firstBallHitPrediction(cueBall, aimAngle, authoritativeState.balls);
  if (!hit) {
    const fallback = new Graphics();
    const cuePos = worldToScreen(cueBall.position);
    fallback.lineStyle(2, 0xffffff, 0.35);
    fallback.moveTo(cuePos.x, cuePos.y);
    fallback.lineTo(cuePos.x + Math.cos(aimAngle) * 240, cuePos.y + Math.sin(aimAngle) * 240);
    guideLayer.addChild(fallback);
    return;
  }

  const cuePos = worldToScreen(cueBall.position);
  const ghostPos = worldToScreen(hit.ghostCenter);
  const objectPos = worldToScreen(hit.object.position);

  const lineToGhost = new Graphics();
  lineToGhost.lineStyle(2, 0xf7f2d0, 0.8);
  lineToGhost.moveTo(cuePos.x, cuePos.y);
  lineToGhost.lineTo(ghostPos.x, ghostPos.y);
  guideLayer.addChild(lineToGhost);

  const ghostBall = new Graphics();
  ghostBall.lineStyle(2, 0xffffff, 0.7);
  ghostBall.beginFill(0xffffff, 0.15);
  ghostBall.drawCircle(ghostPos.x, ghostPos.y, TABLE.ballRadius * layout.scale);
  ghostBall.endFill();
  guideLayer.addChild(ghostBall);

  const objectPathEnd = {
    x: objectPos.x + hit.objectPath.x * 170,
    y: objectPos.y + hit.objectPath.y * 170
  };
  const objectPath = new Graphics();
  objectPath.lineStyle(2, 0xffdb5c, 0.9);
  objectPath.moveTo(objectPos.x, objectPos.y);
  objectPath.lineTo(objectPathEnd.x, objectPathEnd.y);
  guideLayer.addChild(objectPath);

  const cueDeflectEnd = {
    x: ghostPos.x + hit.cueDeflection.x * 140,
    y: ghostPos.y + hit.cueDeflection.y * 140
  };
  const cueDeflect = new Graphics();
  cueDeflect.lineStyle(2, 0x8be0ff, 0.9);
  cueDeflect.moveTo(ghostPos.x, ghostPos.y);
  cueDeflect.lineTo(cueDeflectEnd.x, cueDeflectEnd.y);
  guideLayer.addChild(cueDeflect);

  const spinCurve = new Graphics();
  const curveMag = spinState.side * 75;
  const followMag = spinState.vertical * 45;
  const control = {
    x: cueDeflectEnd.x + -hit.cueDeflection.y * curveMag,
    y: cueDeflectEnd.y + hit.cueDeflection.x * curveMag - followMag
  };
  const tail = {
    x: cueDeflectEnd.x + hit.cueDeflection.x * 80 + -hit.cueDeflection.y * curveMag * 0.35,
    y: cueDeflectEnd.y + hit.cueDeflection.y * 80 + hit.cueDeflection.x * curveMag * 0.35
  };
  spinCurve.lineStyle(2, 0x4de88f, 0.85);
  spinCurve.moveTo(ghostPos.x, ghostPos.y);
  spinCurve.quadraticCurveTo(control.x, control.y, tail.x, tail.y);
  guideLayer.addChild(spinCurve);
}

function drawPlacementZone(): void {
  const zone = new Graphics();
  zone.beginFill(0xd0f1e3, 0.09);
  zone.drawRect(
    layout.tableX,
    layout.tableY,
    (TABLE.width * layout.scale) / 2,
    TABLE.height * layout.scale
  );
  zone.endFill();
  guideLayer.addChild(zone);
}

function firstBallHitPrediction(cueBall: BallState, angle: number, balls: BallState[]) {
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  let nearestT = Number.POSITIVE_INFINITY;
  let target: BallState | null = null;

  for (const ball of balls) {
    if (ball.number === 0 || ball.isPocketed) {
      continue;
    }
    const ray = rayCircleHit(cueBall.position, dir, ball.position, TABLE.ballRadius * 2);
    if (ray === null || ray < 0 || ray > nearestT) {
      continue;
    }
    nearestT = ray;
    target = ball;
  }

  if (!target || !Number.isFinite(nearestT)) {
    return null;
  }

  const ghostCenter = {
    x: cueBall.position.x + dir.x * nearestT,
    y: cueBall.position.y + dir.y * nearestT
  };
  const normal = normalize({
    x: target.position.x - ghostCenter.x,
    y: target.position.y - ghostCenter.y
  });
  const incoming = dir;
  const dot = incoming.x * normal.x + incoming.y * normal.y;
  let cueDeflection = {
    x: incoming.x - normal.x * dot,
    y: incoming.y - normal.y * dot
  };
  cueDeflection = normalize(cueDeflection);

  return {
    object: target,
    ghostCenter,
    objectPath: normal,
    cueDeflection
  };
}

function rayCircleHit(origin: Vec2, dir: Vec2, center: Vec2, radius: number): number | null {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const b = 2 * (ox * dir.x + oy * dir.y);
  const c = ox * ox + oy * oy - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) {
    return null;
  }
  const root = Math.sqrt(disc);
  const t1 = (-b - root) / 2;
  const t2 = (-b + root) / 2;
  if (t1 >= 0) {
    return t1;
  }
  if (t2 >= 0) {
    return t2;
  }
  return null;
}

function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-9) {
    return { x: 1, y: 0 };
  }
  return { x: v.x / len, y: v.y / len };
}

function updateAimAngle(): void {
  const cueBall = cueBallFrom(authoritativeState);
  if (!cueBall) {
    return;
  }
  const cuePos = worldToScreen(cueBall.position);
  aimAngle = Math.atan2(pointerScreen.y - cuePos.y, pointerScreen.x - cuePos.x);
}

function updateCueBallDrag(targetWorld: Vec2): void {
  const cueBall = cueBallFrom(authoritativeState);
  if (!cueBall) {
    return;
  }
  cueBall.position.x = clamp(targetWorld.x, TABLE.ballRadius, TABLE.width - TABLE.ballRadius);
  cueBall.position.y = clamp(targetWorld.y, TABLE.ballRadius, TABLE.height - TABLE.ballRadius);
}

function finalizeCueBallPlacement(): void {
  const cueBall = cueBallFrom(authoritativeState);
  if (!cueBall || !dragStartWorld) {
    return;
  }

  if (!isCuePlacementValid(cueBall.position, authoritativeState)) {
    cueBall.position = { ...dragStartWorld };
    hintText.text = "Invalid cue-ball placement. Position reset.";
    return;
  }

  hintText.text = "Cue ball placed. Disable ball-in-hand or press B to continue.";
}

function isCuePlacementValid(position: Vec2, state: GameState): boolean {
  if (state.turn.breakShotPending && position.x > TABLE.width * 0.5) {
    return false;
  }

  for (const ball of state.balls) {
    if (ball.number === 0 || ball.isPocketed) {
      continue;
    }
    const dx = ball.position.x - position.x;
    const dy = ball.position.y - position.y;
    if (dx * dx + dy * dy < (TABLE.ballRadius * 2) ** 2) {
      return false;
    }
  }

  for (const pocket of pocketCenters()) {
    const dx = position.x - pocket.x;
    const dy = position.y - pocket.y;
    if (dx * dx + dy * dy <= TABLE.pocketRadius ** 2) {
      return false;
    }
  }

  return true;
}

function isPointerOnCueBall(pointer: Vec2, cueBall: BallState): boolean {
  const cue = worldToScreen(cueBall.position);
  const dx = pointer.x - cue.x;
  const dy = pointer.y - cue.y;
  return dx * dx + dy * dy <= (TABLE.ballRadius * layout.scale * 1.5) ** 2;
}

function pocketCenters(): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: TABLE.width / 2, y: 0 },
    { x: TABLE.width, y: 0 },
    { x: 0, y: TABLE.height },
    { x: TABLE.width / 2, y: TABLE.height },
    { x: TABLE.width, y: TABLE.height }
  ];
}

function cueBallFrom(state: GameState): BallState | undefined {
  return state.balls.find((ball) => ball.number === 0);
}

function toReplayFrames(initialState: GameState, snapshots: ShotSnapshot[]): ReplayFrame[] {
  return [{ timeMs: 0, gameState: cloneGameState(initialState) }, ...snapshots];
}

function stateAtReplayElapsed(replay: ActiveReplay, elapsedMs: number): GameState {
  const clampedElapsed = Math.max(0, Math.min(elapsedMs, replay.durationMs));
  if (clampedElapsed <= 0 || replay.frames.length === 1) {
    return cloneGameState(replay.frames[0].gameState);
  }

  for (let i = 0; i < replay.frames.length - 1; i += 1) {
    const a = replay.frames[i];
    const b = replay.frames[i + 1];
    if (clampedElapsed < b.timeMs) {
      const span = Math.max(1, b.timeMs - a.timeMs);
      const t = (clampedElapsed - a.timeMs) / span;
      return interpolateStates(a.gameState, b.gameState, t);
    }
  }
  return cloneGameState(replay.frames[replay.frames.length - 1].gameState);
}

function interpolateStates(a: GameState, b: GameState, t: number): GameState {
  const bById = new Map<number, BallState>();
  for (const ball of b.balls) {
    bById.set(ball.id, ball);
  }

  return {
    timestampMs: Math.round(a.timestampMs + (b.timestampMs - a.timestampMs) * t),
    turn: {
      currentPlayer: b.turn.currentPlayer,
      tableOpen: b.turn.tableOpen,
      breakShotPending: b.turn.breakShotPending,
      assignments: { ...b.turn.assignments }
    },
    balls: a.balls.map((ballA) => {
      const ballB = bById.get(ballA.id) ?? ballA;
      const pocketed = ballA.isPocketed || ballB.isPocketed;
      return {
        ...ballA,
        isPocketed: pocketed,
        position: pocketed
          ? { ...ballB.position }
          : {
              x: ballA.position.x + (ballB.position.x - ballA.position.x) * t,
              y: ballA.position.y + (ballB.position.y - ballA.position.y) * t
            },
        velocity: {
          x: ballA.velocity.x + (ballB.velocity.x - ballA.velocity.x) * t,
          y: ballA.velocity.y + (ballB.velocity.y - ballA.velocity.y) * t
        }
      };
    })
  };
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

function worldToScreen(world: Vec2): Vec2 {
  return {
    x: layout.tableX + world.x * layout.scale,
    y: layout.tableY + world.y * layout.scale
  };
}

function pointerToWorld(screen: Vec2): Vec2 {
  return {
    x: (screen.x - layout.tableX) / layout.scale,
    y: (screen.y - layout.tableY) / layout.scale
  };
}

function canvasPoint(event: PointerEvent): Vec2 {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
}

function ballColor(ball: BallState): number {
  if (ball.number === 0) {
    return 0xf5f5f5;
  }
  if (ball.number === 8) {
    return 0x161616;
  }
  return ball.number <= 7 ? 0xc99326 : 0x204ea6;
}

function positionHud(): void {
  hintText.x = 14;
  hintText.y = 12;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
