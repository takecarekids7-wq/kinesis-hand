import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_3D_POLAR,
  DEFAULT_HAND_3D_ROTATION,
  DEFAULT_PINCH_CLICK_STATE,
  DEFAULT_VIEWPORT,
  INACTIVE_TWO_HAND_ZOOM,
  MAX_3D_POLAR,
  MAX_ZOOM,
  MIN_3D_POLAR,
  MIN_PINCH_THRESHOLD_NORM,
  MIN_ZOOM,
  buildFieldPoints,
  buildPresetPoints,
  classifyHandGesture,
  computeDynamicConnections,
  computePinchMetrics,
  computeShapeMetrics,
  createVirtualHandLandmarks,
  createVirtualPinchRotateHandsLandmarks,
  createVirtualTwoHandsLandmarks,
  detectPinchClickEdge,
  generateRandomConstellation,
  screenToWorld,
  smoothPosition,
  stepHand3DRotation,
  stepHandInteraction,
  stepReactiveField,
  stepTwoHandZoom,
  worldToScreen,
  zoomViewportAtFocalPoint,
} from './handGeometry';

test('smoothPosition interpolates monotonically toward target', () => {
  const first = smoothPosition(null, { x: 0.5, y: 0.5 }, 0.3);
  assert.deepEqual(first, { x: 0.5, y: 0.5 });

  const next = smoothPosition({ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.6 }, 0.5);
  assert.ok(Math.abs(next.x - 0.5) < 1e-6);
  assert.ok(Math.abs(next.y - 0.4) < 1e-6);
});

test('createVirtualHandLandmarks produces 21 landmarks and triggers pinch when closed', () => {
  const openHand = createVirtualHandLandmarks(0.4, 0.5, false);
  assert.equal(openHand.length, 21);
  const openMetrics = computePinchMetrics(openHand, 1000, 600, 0.22);
  assert.equal(openMetrics.isPinching, false);

  const pinchedHand = createVirtualHandLandmarks(0.4, 0.5, true);
  assert.equal(pinchedHand.length, 21);
  const pinchMetrics = computePinchMetrics(pinchedHand, 1000, 600, 0.22);
  assert.equal(pinchMetrics.isPinching, true);
  assert.equal(classifyHandGesture(pinchedHand, 0.22), 'pinch');
});

test('stepHandInteraction grabs nearest point on pinch, drags it, and releases on unpinch', () => {
  const initialPoints = buildPresetPoints('quad');
  const params = {
    width: 1000,
    height: 800,
    pinchThresholdNorm: 0.22,
    smoothingAlpha: 1, // direct tracking for deterministic test
    captureRadiusPx: 60,
    mirrorX: false,
  };

  // Hover near P1 (0.30, 0.30) without pinching
  const hoverHand = createVirtualHandLandmarks(0.31, 0.31, false);
  const step1 = stepHandInteraction(initialPoints, null, hoverHand, 0, 'Virtual', params);
  assert.equal(step1.handState.hoveredPointId, 'p1');
  assert.equal(step1.handState.grabbedPointId, null);
  assert.equal(step1.nextPoints[0].x, 0.30);

  // Pinch near P1 -> grabs P1
  const pinchGrabHand = createVirtualHandLandmarks(0.31, 0.31, true);
  const step2 = stepHandInteraction(step1.nextPoints, step1.handState, pinchGrabHand, 0, 'Virtual', params);
  assert.equal(step2.handState.grabbedPointId, 'p1');

  // Drag while pinching to (0.55, 0.45)
  const pinchDragHand = createVirtualHandLandmarks(0.55, 0.45, true);
  const step3 = stepHandInteraction(step2.nextPoints, step2.handState, pinchDragHand, 0, 'Virtual', params);
  assert.equal(step3.handState.grabbedPointId, 'p1');
  assert.ok(Math.abs(step3.nextPoints[0].x - 0.55) < 0.02);
  assert.ok(Math.abs(step3.nextPoints[0].y - 0.45) < 0.02);

  // Release pinch -> point remains at new location, grab cleared
  const releaseHand = createVirtualHandLandmarks(0.60, 0.50, false);
  const step4 = stepHandInteraction(step3.nextPoints, step3.handState, releaseHand, 0, 'Virtual', params);
  assert.equal(step4.handState.grabbedPointId, null);
  assert.ok(Math.abs(step4.nextPoints[0].x - 0.55) < 0.02);
});

test('computeShapeMetrics computes square perimeter and area accurately', () => {
  const quad = buildPresetPoints('quad'); // 0.3..0.7 in X and Y
  const { perimeterPx, areaPx2 } = computeShapeMetrics(quad, 'polygon', 1000, 1000);
  // Side = 0.4 * 1000 = 400px -> perimeter = 1600px, area = 160000px2
  assert.ok(Math.abs(perimeterPx - 1600) < 1e-3);
  assert.ok(Math.abs(areaPx2 - 160000) < 1e-3);
});

test('worldToScreen and screenToWorld are exact inverses across zoomed viewports', () => {
  const zoomed = zoomViewportAtFocalPoint(DEFAULT_VIEWPORT, 2.0, { x: 0.5, y: 0.5 });
  assert.equal(zoomed.scale, 2.0);
  const worldPt = { x: 0.32, y: 0.68 };
  const screenPt = worldToScreen(worldPt, zoomed);
  const roundTrip = screenToWorld(screenPt, zoomed);
  assert.ok(Math.abs(roundTrip.x - worldPt.x) < 1e-6);
  assert.ok(Math.abs(roundTrip.y - worldPt.y) < 1e-6);
});

test('stepTwoHandZoom scales workspace proportionally when two hands pinch and spread', () => {
  const points = buildPresetPoints('quad');
  const params = {
    width: 1000,
    height: 800,
    pinchThresholdNorm: 0.24,
    smoothingAlpha: 1,
    captureRadiusPx: 52,
    mirrorX: false,
  };

  // Start with two hands pinching at x = 0.4 and x = 0.6 (span = 0.2)
  const [lmA1, lmB1] = createVirtualTwoHandsLandmarks(0.6, 0.5, true);
  const hA1 = stepHandInteraction(points, null, lmA1, 0, 'Virtual', { ...params, disablePointGrab: true }).handState;
  const hB1 = stepHandInteraction(points, null, lmB1, 1, 'Virtual', { ...params, disablePointGrab: true }).handState;

  const start = stepTwoHandZoom([hA1, hB1], INACTIVE_TWO_HAND_ZOOM, DEFAULT_VIEWPORT, 1000, 800);
  assert.equal(start.zoomState.active, true);
  assert.equal(start.viewport.scale, 1);

  // Spread hands apart to x = 0.25 and x = 0.75 (span = 0.5 -> 2.5x scale)
  const [lmA2, lmB2] = createVirtualTwoHandsLandmarks(0.75, 0.5, true);
  const hA2 = stepHandInteraction(points, hA1, lmA2, 0, 'Virtual', { ...params, disablePointGrab: true }).handState;
  const hB2 = stepHandInteraction(points, hB1, lmB2, 1, 'Virtual', { ...params, disablePointGrab: true }).handState;

  const spread = stepTwoHandZoom([hA2, hB2], start.zoomState, start.viewport, 1000, 800);
  assert.equal(spread.zoomState.active, true);
  assert.ok(spread.viewport.scale > 2.0 && spread.viewport.scale <= MAX_ZOOM);

  // Pinch inward to x = 0.44 and x = 0.56 (span = 0.12 -> ~0.6x scale)
  const [lmA3, lmB3] = createVirtualTwoHandsLandmarks(0.56, 0.5, true);
  const hA3 = stepHandInteraction(points, hA2, lmA3, 0, 'Virtual', { ...params, disablePointGrab: true }).handState;
  const hB3 = stepHandInteraction(points, hB2, lmB3, 1, 'Virtual', { ...params, disablePointGrab: true }).handState;

  const pinchIn = stepTwoHandZoom([hA3, hB3], spread.zoomState, spread.viewport, 1000, 800);
  assert.ok(pinchIn.viewport.scale < 1.0 && pinchIn.viewport.scale >= MIN_ZOOM);

  // Release one hand -> zoom deactivates cleanly while preserving scale
  const [lmA4, lmB4] = createVirtualTwoHandsLandmarks(0.56, 0.5, false);
  const hA4 = stepHandInteraction(points, hA3, lmA4, 0, 'Virtual', params).handState;
  const hB4 = stepHandInteraction(points, hB3, lmB4, 1, 'Virtual', params).handState;

  const released = stepTwoHandZoom([hA4, hB4], pinchIn.zoomState, pinchIn.viewport, 1000, 800);
  assert.equal(released.zoomState.active, false);
  assert.equal(released.viewport.scale, pinchIn.viewport.scale);
});

test('stepHandInteraction maps zoomed screen cursor accurately to world point coordinates', () => {
  const points = buildPresetPoints('quad'); // P1 at (0.30, 0.30)
  const zoomed = zoomViewportAtFocalPoint(DEFAULT_VIEWPORT, 2.0, { x: 0.5, y: 0.5 });
  // Screen position of P1 at 2x zoom around (0.5, 0.5): 0.5 + (0.30 - 0.5)*2 = 0.10
  const p1Screen = worldToScreen(points[0], zoomed);
  assert.ok(Math.abs(p1Screen.x - 0.10) < 1e-6);

  const params = {
    width: 1000,
    height: 800,
    pinchThresholdNorm: 0.24,
    smoothingAlpha: 1,
    captureRadiusPx: 52,
    mirrorX: false,
    viewport: zoomed,
  };

  const grabHand = createVirtualHandLandmarks(p1Screen.x, p1Screen.y, true);
  const step1 = stepHandInteraction(points, null, grabHand, 0, 'Virtual', params);
  assert.equal(step1.handState.grabbedPointId, 'p1');

  // Move to screen center (0.5, 0.5) -> world (0.5, 0.5)
  const dragHand = createVirtualHandLandmarks(0.5, 0.5, true);
  const step2 = stepHandInteraction(step1.nextPoints, step1.handState, dragHand, 0, 'Virtual', params);
  assert.ok(Math.abs(step2.nextPoints[0].x - 0.5) < 0.02);
  assert.ok(Math.abs(step2.nextPoints[0].y - 0.5) < 0.02);
});

test('buildFieldPoints fills screen evenly with 48 or 80 anchored points', () => {
  const field48 = buildPresetPoints('field');
  assert.equal(field48.length, 48);
  assert.ok(field48.every((pt) => pt.homeX !== undefined && pt.homeY !== undefined));
  assert.ok(field48[0].x < 0.15 && field48[field48.length - 1].x > 0.85);
  assert.ok(field48[0].y < 0.15 && field48[field48.length - 1].y > 0.85);

  const dense80 = buildFieldPoints(10, 8);
  assert.equal(dense80.length, 80);
});

test('stepReactiveField pushes, attracts, swirls points based on hand position and springs back when idle', () => {
  let points = buildPresetPoints('field');
  const handCenter = { x: 0.5, y: 0.5 };

  // Find a point near the center within influence radius
  const centerIdx = points.findIndex(
    (pt) => Math.hypot(pt.x - handCenter.x, pt.y - handCenter.y) < 0.2
  );
  assert.ok(centerIdx >= 0);
  const originPt = points[centerIdx];
  const initialDist = Math.hypot(originPt.x - handCenter.x, originPt.y - handCenter.y);

  // 1. Repel mode pushes nearby points away from hand cursor
  for (let i = 0; i < 6; i++) {
    const res = stepReactiveField(points, [{ cursor: handCenter }], {
      width: 1000,
      height: 700,
      influenceRadiusPx: 220,
      fieldStrength: 0.7,
      mode: 'repel',
    });
    points = res.nextPoints;
    assert.equal(res.hasMotion, true);
  }
  const repelledDist = Math.hypot(
    points[centerIdx].x - handCenter.x,
    points[centerIdx].y - handCenter.y
  );
  assert.ok(repelledDist > initialDist);

  // 2. When hand leaves (empty hands), points elastically return toward homeX/homeY
  for (let i = 0; i < 60; i++) {
    points = stepReactiveField(points, [], {
      width: 1000,
      height: 700,
      influenceRadiusPx: 220,
      fieldStrength: 0.7,
      mode: 'repel',
    }).nextPoints;
  }
  assert.ok(Math.abs(points[centerIdx].x - originPt.x) < 0.01);
  assert.ok(Math.abs(points[centerIdx].y - originPt.y) < 0.01);

  // 3. Attract mode pulls nearby points closer to hand cursor
  for (let i = 0; i < 6; i++) {
    points = stepReactiveField(points, [{ cursor: handCenter }], {
      width: 1000,
      height: 700,
      influenceRadiusPx: 220,
      fieldStrength: 0.7,
      mode: 'attract',
    }).nextPoints;
  }
  const attractedDist = Math.hypot(
    points[centerIdx].x - handCenter.x,
    points[centerIdx].y - handCenter.y
  );
  assert.ok(attractedDist < initialDist);
});

test('generateRandomConstellation builds 3D clustered nodes and computeDynamicConnections produces weighted links', () => {
  let seed = 42;
  const deterministicRng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const constellation = generateRandomConstellation(16, deterministicRng);
  assert.equal(constellation.length, 16);
  assert.ok(
    constellation.every(
      (pt) =>
        pt.x >= 0.08 &&
        pt.x <= 0.92 &&
        pt.y >= 0.10 &&
        pt.y <= 0.90 &&
        pt.z !== undefined &&
        pt.z >= -0.36 &&
        pt.z <= 0.36 &&
        pt.homeZ === pt.z
    )
  );

  const edges = computeDynamicConnections(constellation, 0.34, 4);
  assert.ok(edges.length >= 12);
  assert.ok(edges.every((e) => e.a < e.b && e.strength >= 0.15 && e.strength <= 1));

  const metrics = computeShapeMetrics(constellation, 'dynamic', 1000, 700);
  assert.ok(metrics.perimeterPx > 0);
  assert.equal(metrics.areaPx2, 0);
});

test('stepReactiveField updates 3D z depth when hand interacts and relaxes back to homeZ', () => {
  let constellation = generateRandomConstellation(12);
  const targetIdx = 0;
  const originZ = constellation[targetIdx].z ?? 0;
  const handCursor = { x: constellation[targetIdx].x, y: constellation[targetIdx].y };

  for (let i = 0; i < 6; i++) {
    const res = stepReactiveField(constellation, [{ cursor: handCursor }], {
      width: 1000,
      height: 700,
      influenceRadiusPx: 240,
      fieldStrength: 0.8,
      mode: 'repel',
    });
    constellation = res.nextPoints;
  }

  assert.notEqual(constellation[targetIdx].z, originZ);

  for (let i = 0; i < 80; i++) {
    constellation = stepReactiveField(constellation, [], {
      width: 1000,
      height: 700,
      influenceRadiusPx: 240,
      fieldStrength: 0.8,
      mode: 'repel',
    }).nextPoints;
  }

  assert.ok(Math.abs((constellation[targetIdx].z ?? 0) - originZ) < 0.015);
});

test('stepHand3DRotation rotates 3D scene smoothly with hand movement and freezes on fist clutch or 2-hand zoom', () => {
  const points = buildPresetPoints('quad');
  const params = {
    width: 1000,
    height: 700,
    pinchThresholdNorm: 0.24,
    smoothingAlpha: 1,
    captureRadiusPx: 52,
    mirrorX: false,
    disablePointGrab: true,
  };

  // Frame 1: hand enters at (0.4, 0.5) -> initializes anchor without jumping
  const lm1 = createVirtualHandLandmarks(0.4, 0.5, false);
  const h1 = stepHandInteraction(points, null, lm1, 0, 'Virtual', params).handState;
  const r1 = stepHand3DRotation([h1], DEFAULT_HAND_3D_ROTATION, { enabled: true });
  assert.equal(r1.active, true);
  assert.equal(r1.azimuth, 0);
  assert.equal(r1.polar, DEFAULT_3D_POLAR);

  // Frame 2: hand sweeps right & upward to (0.65, 0.35) -> rotates azimuth & polar
  const lm2 = createVirtualHandLandmarks(0.65, 0.35, false);
  const h2 = stepHandInteraction(points, h1, lm2, 0, 'Virtual', params).handState;
  const r2 = stepHand3DRotation([h2], r1, { enabled: true });
  assert.equal(r2.active, true);
  assert.ok(r2.azimuth < 0); // moving hand right rotates scene rightward (camera azimuth decreases)
  assert.ok(r2.polar > DEFAULT_3D_POLAR && r2.polar <= MAX_3D_POLAR);

  // Extreme downward swipe clamps polar cleanly at MIN_3D_POLAR
  const lm3 = createVirtualHandLandmarks(0.65, 0.98, false);
  const h3 = stepHandInteraction(points, h2, lm3, 0, 'Virtual', params).handState;
  const r3 = stepHand3DRotation([h3], r2, { enabled: true, sensitivityY: Math.PI * 4 });
  assert.ok(r3.polar >= MIN_3D_POLAR && r3.polar <= MAX_3D_POLAR);

  // Fist clutch freezes rotation angle while clearing prevCursor
  const fistHand = { ...h3, gesture: 'fist' as const };
  const rFist = stepHand3DRotation([fistHand], r3, { enabled: true });
  assert.equal(rFist.active, false);
  assert.equal(rFist.prevCursor, null);
  assert.equal(rFist.azimuth, r3.azimuth);
  assert.equal(rFist.polar, r3.polar);

  // Two-hand zoom pauses 3D hand rotation while preserving current angle
  const rZoom = stepHand3DRotation([h2, h1], r3, { enabled: true, isTwoHandZoom: true });
  assert.equal(rZoom.active, false);
  assert.equal(rZoom.azimuth, r3.azimuth);
});

test('stepHand3DRotation lets the non-pinching hand rotate the 3D scene when the other hand pinches', () => {
  const points = buildPresetPoints('quad');
  const params = {
    width: 1000,
    height: 700,
    pinchThresholdNorm: 0.24,
    smoothingAlpha: 1,
    captureRadiusPx: 52,
    mirrorX: false,
    disablePointGrab: false,
  };

  // Left hand (index 0) pinches near P1 (0.30, 0.30); Right hand (index 1) is open at (0.65, 0.50)
  const [lmLeft1, lmRight1] = createVirtualPinchRotateHandsLandmarks(0.65, 0.50, 0.30, 0.30, false);
  const stepL1 = stepHandInteraction(points, null, lmLeft1, 0, 'Left', params);
  const stepR1 = stepHandInteraction(stepL1.nextPoints, null, lmRight1, 1, 'Right', params);
  assert.equal(stepL1.handState.isPinching, true);
  assert.equal(stepL1.handState.grabbedPointId, 'p1');
  assert.equal(stepR1.handState.isPinching, false);

  // Frame 1 initializes anchor on non-pinching hand (handIndex 1) without jumping
  const rot1 = stepHand3DRotation(
    [stepL1.handState, stepR1.handState],
    DEFAULT_HAND_3D_ROTATION,
    { enabled: true }
  );
  assert.equal(rot1.active, true);
  assert.equal(rot1.dualHandPinchRotate, true);
  assert.equal(rot1.rotatingHandIndex, 1);
  assert.equal(rot1.azimuth, 0);

  // Frame 2: pinching left hand moves slightly while dragging P1, right hand sweeps to (0.82, 0.38)
  const [lmLeft2, lmRight2] = createVirtualPinchRotateHandsLandmarks(0.82, 0.38, 0.34, 0.32, false);
  const stepL2 = stepHandInteraction(stepR1.nextPoints, stepL1.handState, lmLeft2, 0, 'Left', params);
  const stepR2 = stepHandInteraction(stepL2.nextPoints, stepR1.handState, lmRight2, 1, 'Right', params);

  const rot2 = stepHand3DRotation(
    [stepL2.handState, stepR2.handState],
    rot1,
    { enabled: true }
  );
  assert.equal(rot2.active, true);
  assert.equal(rot2.dualHandPinchRotate, true);
  assert.equal(rot2.rotatingHandIndex, 1);
  assert.ok(rot2.azimuth < 0);
  assert.ok(rot2.polar > DEFAULT_HAND_3D_ROTATION.polar);

  // Reverse roles: hand 1 pinches and hand 0 opens -> resets anchor cleanly on hand 0 with zero jump
  const lmLeftOpen = createVirtualHandLandmarks(0.34, 0.32, false);
  const lmRightPinch = createVirtualHandLandmarks(0.82, 0.38, true);
  const stepL3 = stepHandInteraction(stepR2.nextPoints, stepL2.handState, lmLeftOpen, 0, 'Left', params);
  const stepR3 = stepHandInteraction(stepL3.nextPoints, stepR2.handState, lmRightPinch, 1, 'Right', params);
  const rot3 = stepHand3DRotation(
    [stepL3.handState, stepR3.handState],
    rot2,
    { enabled: true }
  );
  assert.equal(rot3.active, true);
  assert.equal(rot3.dualHandPinchRotate, true);
  assert.equal(rot3.rotatingHandIndex, 0);
  assert.equal(rot3.azimuth, rot2.azimuth);

  // Now hand 0 moves while hand 1 holds pinch -> hand 0 rotates the scene
  const lmLeftOpenMove = createVirtualHandLandmarks(0.20, 0.45, false);
  const stepL4 = stepHandInteraction(stepR3.nextPoints, stepL3.handState, lmLeftOpenMove, 0, 'Left', params);
  const rot4 = stepHand3DRotation(
    [stepL4.handState, stepR3.handState],
    rot3,
    { enabled: true }
  );
  assert.equal(rot4.active, true);
  assert.equal(rot4.rotatingHandIndex, 0);
  assert.ok(rot4.azimuth > rot3.azimuth);
});

test('MIN_PINCH_THRESHOLD_NORM is 0.12 and reliably distinguishes virtual pinch vs open hand', () => {
  assert.equal(MIN_PINCH_THRESHOLD_NORM, 0.12);
  const openHand = createVirtualHandLandmarks(0.5, 0.5, false);
  const openMetrics = computePinchMetrics(openHand, 1000, 700, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(openMetrics.isPinching, false);

  const pinchedHand = createVirtualHandLandmarks(0.5, 0.5, true);
  const pinchMetrics = computePinchMetrics(pinchedHand, 1000, 700, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(pinchMetrics.isPinching, true);
});

test('detectPinchClickEdge triggers once on rising pinch edge and enforces cooldown', () => {
  const s0 = DEFAULT_PINCH_CLICK_STATE;
  const idle = detectPinchClickEdge(false, s0, 1000);
  assert.equal(idle.clicked, false);

  const firstClick = detectPinchClickEdge(true, idle.nextState, 1100, 420);
  assert.equal(firstClick.clicked, true);

  // Sustained hold does not re-trigger
  const held = detectPinchClickEdge(true, firstClick.nextState, 1200, 420);
  assert.equal(held.clicked, false);

  // Release then immediate re-pinch inside cooldown does not trigger
  const released = detectPinchClickEdge(false, held.nextState, 1300, 420);
  const tooSoon = detectPinchClickEdge(true, released.nextState, 1400, 420);
  assert.equal(tooSoon.clicked, false);

  // Release and pinch after cooldown triggers again
  const released2 = detectPinchClickEdge(false, tooSoon.nextState, 1500, 420);
  const secondClick = detectPinchClickEdge(true, released2.nextState, 1600, 420);
  assert.equal(secondClick.clicked, true);
});

