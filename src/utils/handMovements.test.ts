import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeFingerStates,
  classifyStaticHandPose,
  createInitialMovementTrackerState,
  createVirtualPoseLandmarks,
  stepMovementTracker,
} from './handMovements';
import {
  MIN_PINCH_THRESHOLD_NORM,
  stepHandInteraction,
  type HandTrackingState,
} from './handGeometry';

function makeHandState(x: number, y: number, pose: Parameters<typeof createVirtualPoseLandmarks>[2], index = 0): HandTrackingState {
  const lm = createVirtualPoseLandmarks(x, y, pose);
  const res = stepHandInteraction([], null, lm, index, 'Virtual', {
    width: 1000,
    height: 700,
    pinchThresholdNorm: MIN_PINCH_THRESHOLD_NORM,
    smoothingAlpha: 1,
    captureRadiusPx: 50,
    mirrorX: false,
  });
  return {
    ...res.handState,
    cursor: { x, y },
  };
}

test('classifyStaticHandPose accurately detects open_palm, fist, pinch, point, victory, and thumbs_up', () => {
  const openLm = createVirtualPoseLandmarks(0.5, 0.5, 'open_palm');
  const openPose = classifyStaticHandPose(openLm, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(openPose.id, 'open_palm');
  assert.equal(openPose.extendedCount, 5);

  const fistLm = createVirtualPoseLandmarks(0.5, 0.5, 'fist');
  const fistPose = classifyStaticHandPose(fistLm, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(fistPose.id, 'fist');
  assert.equal(fistPose.extendedCount, 0);

  const pinchLm = createVirtualPoseLandmarks(0.5, 0.5, 'pinch');
  const pinchPose = classifyStaticHandPose(pinchLm, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(pinchPose.id, 'pinch');

  const pointLm = createVirtualPoseLandmarks(0.5, 0.5, 'point');
  const pointPose = classifyStaticHandPose(pointLm, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(pointPose.id, 'point');
  assert.equal(pointPose.fingerStates.index, true);
  assert.equal(pointPose.fingerStates.middle, false);

  const victoryLm = createVirtualPoseLandmarks(0.5, 0.5, 'victory');
  const victoryPose = classifyStaticHandPose(victoryLm, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(victoryPose.id, 'victory');
  assert.equal(victoryPose.fingerStates.index, true);
  assert.equal(victoryPose.fingerStates.middle, true);
  assert.equal(victoryPose.fingerStates.ring, false);

  const thumbLm = createVirtualPoseLandmarks(0.5, 0.5, 'thumbs_up');
  const thumbPose = classifyStaticHandPose(thumbLm, MIN_PINCH_THRESHOLD_NORM);
  assert.equal(thumbPose.id, 'thumbs_up');
  assert.equal(analyzeFingerStates(thumbLm).thumb, true);
});

test('stepMovementTracker detects fast horizontal and vertical swipes and logs events', () => {
  let state = createInitialMovementTrackerState();

  const h1 = makeHandState(0.25, 0.50, 'open_palm');
  const r1 = stepMovementTracker(state, [h1], { width: 1000, height: 700, nowMs: 1000 });
  state = r1.nextState;
  assert.equal(r1.movement.id, 'open_palm');
  assert.ok(r1.newEvent);

  // Rapid rightward sweep (+0.25 * 1000px = 250px in 120ms -> >2000 px/s)
  const h2 = makeHandState(0.50, 0.50, 'open_palm');
  const r2 = stepMovementTracker(state, [h2], { width: 1000, height: 700, nowMs: 1120 });
  state = r2.nextState;
  assert.equal(r2.movement.id, 'swipe_right');
  assert.equal(r2.movement.category, 'dynamique');
  assert.ok(r2.movement.velocityPxPerSec > 340);
  assert.ok(r2.newEvent);
  assert.equal(r2.newEvent?.movementId, 'swipe_right');

  // Rapid upward movement (anchor at y=0.50 then fast move to y=0.20 in 160ms)
  const h3a = makeHandState(0.50, 0.50, 'open_palm');
  state = stepMovementTracker(state, [h3a], { width: 1000, height: 700, nowMs: 1850 }).nextState;
  const h3b = makeHandState(0.50, 0.20, 'open_palm');
  const r3 = stepMovementTracker(state, [h3b], { width: 1000, height: 700, nowMs: 2010 });
  assert.equal(r3.movement.id, 'swipe_up');
});

test('stepMovementTracker detects circular motion, wave oscillation, pinch_click, and two-hand zoom', () => {
  let state = createInitialMovementTrackerState();

  // Circle sweep (14 samples around (0.5, 0.5) clockwise)
  let lastMovementId = state.current.id;
  for (let i = 0; i < 14; i++) {
    const angle = (i / 13) * Math.PI * 1.75;
    const cx = 0.5 + Math.cos(angle) * 0.14;
    const cy = 0.5 + Math.sin(angle) * 0.14;
    const h = makeHandState(cx, cy, 'point');
    const res = stepMovementTracker(state, [h], {
      width: 1000,
      height: 700,
      nowMs: 2000 + i * 65,
    });
    state = res.nextState;
    lastMovementId = res.movement.id;
  }
  assert.equal(lastMovementId, 'circle_cw');

  // Pinch click priority
  const pinchHand = makeHandState(0.5, 0.5, 'pinch');
  const clickRes = stepMovementTracker(state, [pinchHand], {
    width: 1000,
    height: 700,
    nowMs: 4000,
    pinchClicked: true,
  });
  assert.equal(clickRes.movement.id, 'pinch_click');
  state = clickRes.nextState;

  // Two-hand zoom recognition
  const zoomRes = stepMovementTracker(state, [pinchHand, makeHandState(0.7, 0.5, 'pinch', 1)], {
    width: 1000,
    height: 700,
    nowMs: 4200,
    twoHandZoomActive: true,
    zoomScale: 1.45,
  });
  assert.equal(zoomRes.movement.id, 'two_hand_zoom_in');
  assert.equal(zoomRes.movement.category, 'bimanuel');

  // Wave oscillation with open palm
  let waveState = createInitialMovementTrackerState();
  const xs = [0.40, 0.58, 0.39, 0.60, 0.40, 0.58, 0.42, 0.56, 0.45];
  let waveDetected = false;
  for (let i = 0; i < xs.length; i++) {
    const h = makeHandState(xs[i], 0.5, 'open_palm');
    const res = stepMovementTracker(waveState, [h], {
      width: 1000,
      height: 700,
      nowMs: 5000 + i * 75,
    });
    waveState = res.nextState;
    if (res.movement.id === 'wave') waveDetected = true;
  }
  assert.equal(waveDetected, true);
});
