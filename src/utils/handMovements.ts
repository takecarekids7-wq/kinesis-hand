import {
  clampNormalized,
  computePinchMetrics,
  distance2D,
  MIN_PINCH_THRESHOLD_NORM,
  type HandTrackingState,
  type Landmark,
} from './handGeometry';

export type VirtualPoseType =
  | 'open_palm'
  | 'fist'
  | 'pinch'
  | 'point'
  | 'victory'
  | 'thumbs_up';

export type DynamicGestureDemoType = 'swipe_right' | 'swipe_left' | 'circle' | 'wave';

export type HandMovementId =
  | 'idle'
  | 'steady'
  | 'open_palm'
  | 'fist'
  | 'pinch'
  | 'pinch_click'
  | 'point'
  | 'victory'
  | 'thumbs_up'
  | 'swipe_left'
  | 'swipe_right'
  | 'swipe_up'
  | 'swipe_down'
  | 'circle_cw'
  | 'circle_ccw'
  | 'wave'
  | 'two_hand_zoom_in'
  | 'two_hand_zoom_out';

export type MovementCategory = 'pose' | 'dynamique' | 'bimanuel' | 'attente';

export interface FingerStates {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
}

export const EMPTY_FINGER_STATES: FingerStates = {
  thumb: false,
  index: false,
  middle: false,
  ring: false,
  pinky: false,
};

export interface MotionTrailSample {
  x: number;
  y: number;
  z?: number;
  timestampMs: number;
  isPinching: boolean;
}

export interface DetectedMovement {
  id: HandMovementId;
  label: string;
  category: MovementCategory;
  description: string;
  confidence: number; // 0..100
  velocityPxPerSec: number;
  directionDeg: number | null;
  fingerStates: FingerStates;
  extendedCount: number;
  detectedAtMs: number;
}

export interface MovementEventLogEntry {
  uid: string;
  movementId: HandMovementId;
  label: string;
  category: MovementCategory;
  detail: string;
  confidence: number;
  velocityPxPerSec: number;
  timestampMs: number;
  timeLabel: string;
}

export interface MovementCatalogItem {
  id: HandMovementId;
  label: string;
  category: Exclude<MovementCategory, 'attente'>;
  shortHint: string;
  virtualPose?: VirtualPoseType;
  virtualDynamic?: DynamicGestureDemoType;
}

export const HAND_MOVEMENT_CATALOG: MovementCatalogItem[] = [
  {
    id: 'open_palm',
    label: 'Main ouverte',
    category: 'pose',
    shortHint: '5 doigts étendus',
    virtualPose: 'open_palm',
  },
  {
    id: 'fist',
    label: 'Poing fermé',
    category: 'pose',
    shortHint: 'Tous les doigts repliés',
    virtualPose: 'fist',
  },
  {
    id: 'pinch',
    label: 'Pincement',
    category: 'pose',
    shortHint: 'Pouce + index joints (min)',
    virtualPose: 'pinch',
  },
  {
    id: 'point',
    label: 'Pointage',
    category: 'pose',
    shortHint: 'Index tendu seul',
    virtualPose: 'point',
  },
  {
    id: 'victory',
    label: 'Signe V',
    category: 'pose',
    shortHint: 'Index + majeur tendus',
    virtualPose: 'victory',
  },
  {
    id: 'thumbs_up',
    label: 'Pouce levé',
    category: 'pose',
    shortHint: 'Pouce dressé vers le haut',
    virtualPose: 'thumbs_up',
  },
  {
    id: 'swipe_right',
    label: 'Balayage droite',
    category: 'dynamique',
    shortHint: 'Glissement rapide →',
    virtualDynamic: 'swipe_right',
  },
  {
    id: 'swipe_left',
    label: 'Balayage gauche',
    category: 'dynamique',
    shortHint: 'Glissement rapide ←',
    virtualDynamic: 'swipe_left',
  },
  {
    id: 'swipe_up',
    label: 'Mouvement haut',
    category: 'dynamique',
    shortHint: 'Élévation rapide ↑',
  },
  {
    id: 'swipe_down',
    label: 'Mouvement bas',
    category: 'dynamique',
    shortHint: 'Descente rapide ↓',
  },
  {
    id: 'circle_cw',
    label: 'Rotation circulaire',
    category: 'dynamique',
    shortHint: 'Boucle complète ↻ / ↺',
    virtualDynamic: 'circle',
  },
  {
    id: 'wave',
    label: 'Salutation',
    category: 'dynamique',
    shortHint: 'Oscillation main ouverte',
    virtualDynamic: 'wave',
  },
  {
    id: 'pinch_click',
    label: 'Clic pincement',
    category: 'dynamique',
    shortHint: 'Pincement bref',
  },
  {
    id: 'two_hand_zoom_in',
    label: 'Zoom 2 mains',
    category: 'bimanuel',
    shortHint: 'Écartement / rapprochement',
  },
];

export interface MovementTrackerState {
  samples: MotionTrailSample[];
  current: DetectedMovement;
  lastDynamicTriggerMs: number;
  lastLoggedId: HandMovementId;
  lastLoggedAtMs: number;
  prevZoomScale: number;
  eventCounter: number;
}

export const IDLE_MOVEMENT: DetectedMovement = {
  id: 'idle',
  label: 'Aucune main détectée',
  category: 'attente',
  description: 'Placez une main devant la caméra ou déplacez la main virtuelle sur la scène.',
  confidence: 0,
  velocityPxPerSec: 0,
  directionDeg: null,
  fingerStates: EMPTY_FINGER_STATES,
  extendedCount: 0,
  detectedAtMs: 0,
};

export function createInitialMovementTrackerState(): MovementTrackerState {
  return {
    samples: [],
    current: { ...IDLE_MOVEMENT },
    lastDynamicTriggerMs: -Infinity,
    lastLoggedId: 'idle',
    lastLoggedAtMs: -Infinity,
    prevZoomScale: 1,
    eventCounter: 0,
  };
}

export function analyzeFingerStates(landmarks: Landmark[]): FingerStates {
  if (landmarks.length < 21) {
    return { ...EMPTY_FINGER_STATES };
  }

  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];
  const palmCenterX = (wrist.x + indexMcp.x + pinkyMcp.x) / 3;
  const palmCenterY = (wrist.y + indexMcp.y + pinkyMcp.y) / 3;
  const palmScale = Math.max(0.05, distance2D(wrist, landmarks[9]));

  // Thumb: check extension away from palm center & pinky MCP
  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  const thumbTipSpread = distance2D(thumbTip, pinkyMcp) / palmScale;
  const thumbIpSpread = distance2D(thumbIp, pinkyMcp) / palmScale;
  const thumbCenterDist = distance2D(thumbTip, { x: palmCenterX, y: palmCenterY }) / palmScale;
  const thumb = thumbTipSpread > thumbIpSpread * 1.08 && thumbCenterDist > 0.72;

  const isExtended = (tipIdx: number, pipIdx: number) => {
    const tipDist = distance2D(landmarks[tipIdx], wrist);
    const pipDist = distance2D(landmarks[pipIdx], wrist);
    return tipDist > pipDist * 1.12;
  };

  return {
    thumb,
    index: isExtended(8, 6),
    middle: isExtended(12, 10),
    ring: isExtended(16, 14),
    pinky: isExtended(20, 18),
  };
}

export function countExtendedFingers(f: FingerStates): number {
  return (
    (f.thumb ? 1 : 0) +
    (f.index ? 1 : 0) +
    (f.middle ? 1 : 0) +
    (f.ring ? 1 : 0) +
    (f.pinky ? 1 : 0)
  );
}

export function classifyStaticHandPose(
  landmarks: Landmark[],
  pinchThresholdNorm = MIN_PINCH_THRESHOLD_NORM
): {
  id: HandMovementId;
  label: string;
  description: string;
  confidence: number;
  fingerStates: FingerStates;
  extendedCount: number;
} {
  if (landmarks.length < 21) {
    return {
      id: 'idle',
      label: 'Aucune main détectée',
      description: 'En attente de landmarks anatomiques.',
      confidence: 0,
      fingerStates: { ...EMPTY_FINGER_STATES },
      extendedCount: 0,
    };
  }

  const pinch = computePinchMetrics(landmarks, 1000, 1000, pinchThresholdNorm, false);
  const fingerStates = analyzeFingerStates(landmarks);
  const extendedCount = countExtendedFingers(fingerStates);

  if (pinch.isPinching) {
    const margin = Math.max(0, 1 - pinch.distanceNorm / Math.max(0.04, pinchThresholdNorm));
    return {
      id: 'pinch',
      label: 'Pincement',
      description: `Pouce et index en contact (ratio ${pinch.distanceNorm.toFixed(2)} ≤ ${pinchThresholdNorm.toFixed(2)})`,
      confidence: Math.round(86 + margin * 13),
      fingerStates,
      extendedCount,
    };
  }

  // Thumbs up: thumb extended upward (thumbTip.y noticeably above wrist and IP), other 4 curled
  const thumbUpward = landmarks[4].y < landmarks[3].y - 0.015 && landmarks[4].y < landmarks[5].y;
  if (
    fingerStates.thumb &&
    thumbUpward &&
    !fingerStates.index &&
    !fingerStates.middle &&
    !fingerStates.ring &&
    !fingerStates.pinky
  ) {
    return {
      id: 'thumbs_up',
      label: 'Pouce levé',
      description: 'Pouce dressé vers le haut, quatre doigts repliés.',
      confidence: 92,
      fingerStates,
      extendedCount,
    };
  }

  // Victory / Peace sign: index + middle extended, ring + pinky curled
  if (
    fingerStates.index &&
    fingerStates.middle &&
    !fingerStates.ring &&
    !fingerStates.pinky
  ) {
    return {
      id: 'victory',
      label: 'Signe V',
      description: 'Index et majeur étendus en V, annulaire et auriculaire repliés.',
      confidence: 93,
      fingerStates,
      extendedCount,
    };
  }

  // Pointing: only index extended among the 4 main fingers
  if (
    fingerStates.index &&
    !fingerStates.middle &&
    !fingerStates.ring &&
    !fingerStates.pinky
  ) {
    return {
      id: 'point',
      label: 'Pointage',
      description: 'Index tendu pour pointer une direction ou un élément.',
      confidence: 91,
      fingerStates,
      extendedCount,
    };
  }

  // Fist: 0 extended fingers (or only slight thumb tuck)
  if (
    !fingerStates.index &&
    !fingerStates.middle &&
    !fingerStates.ring &&
    !fingerStates.pinky &&
    !fingerStates.thumb
  ) {
    return {
      id: 'fist',
      label: 'Poing fermé',
      description: 'Tous les doigts sont repliés vers la paume.',
      confidence: 94,
      fingerStates,
      extendedCount,
    };
  }

  // Open palm: at least 4 fingers extended
  if (extendedCount >= 4) {
    return {
      id: 'open_palm',
      label: 'Main ouverte',
      description: `${extendedCount} doigts étendus · posture d'ouverture complète.`,
      confidence: extendedCount === 5 ? 96 : 87,
      fingerStates,
      extendedCount,
    };
  }

  return {
    id: 'open_palm',
    label: 'Main active',
    description: `${extendedCount} doigt${extendedCount > 1 ? 's' : ''} levé${extendedCount > 1 ? 's' : ''}.`,
    confidence: 78,
    fingerStates,
    extendedCount,
  };
}

function formatTimeHHMMSS(timestampMs: number): string {
  const totalSec = Math.max(0, Math.floor(timestampMs / 1000));
  const hrs = Math.floor(totalSec / 3600) % 24;
  const mins = Math.floor(totalSec / 60) % 60;
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function detectOscillationWave(samples: MotionTrailSample[], width: number): boolean {
  if (samples.length < 8) return false;
  const latest = samples[samples.length - 1];
  const recent = samples.filter((s) => latest.timestampMs - s.timestampMs <= 950);
  if (recent.length < 8) return false;

  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const s of recent) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }

  const spanXPx = (maxX - minX) * width;
  const spanYPx = (maxY - minY) * width;
  if (spanXPx < 55 || spanYPx > spanXPx * 0.9) return false;

  let reversals = 0;
  let prevDir = 0;
  for (let i = 1; i < recent.length; i++) {
    const dxPx = (recent[i].x - recent[i - 1].x) * width;
    if (Math.abs(dxPx) < 4) continue;
    const dir = dxPx > 0 ? 1 : -1;
    if (prevDir !== 0 && dir !== prevDir) {
      reversals++;
    }
    prevDir = dir;
  }

  return reversals >= 2;
}

function detectCircleMotion(
  samples: MotionTrailSample[],
  width: number,
  height: number
): 'circle_cw' | 'circle_ccw' | null {
  if (samples.length < 10) return null;
  const latest = samples[samples.length - 1];
  const recent = samples.filter((s) => latest.timestampMs - s.timestampMs <= 1200);
  if (recent.length < 10) return null;

  let cx = 0;
  let cy = 0;
  for (const s of recent) {
    cx += s.x;
    cy += s.y;
  }
  cx /= recent.length;
  cy /= recent.length;

  let avgRadiusPx = 0;
  for (const s of recent) {
    avgRadiusPx += Math.hypot((s.x - cx) * width, (s.y - cy) * height);
  }
  avgRadiusPx /= recent.length;
  if (avgRadiusPx < 28) return null;

  let totalAngle = 0;
  for (let i = 1; i < recent.length; i++) {
    const a0 = Math.atan2((recent[i - 1].y - cy) * height, (recent[i - 1].x - cx) * width);
    const a1 = Math.atan2((recent[i].y - cy) * height, (recent[i].x - cx) * width);
    let delta = a1 - a0;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    totalAngle += delta;
  }

  if (Math.abs(totalAngle) >= Math.PI * 1.25) {
    return totalAngle > 0 ? 'circle_cw' : 'circle_ccw';
  }
  return null;
}

export interface StepMovementParams {
  width: number;
  height: number;
  nowMs: number;
  pinchThresholdNorm?: number;
  twoHandZoomActive?: boolean;
  zoomScale?: number;
  pinchClicked?: boolean;
}

export function stepMovementTracker(
  prevState: MovementTrackerState,
  hands: HandTrackingState[],
  params: StepMovementParams
): {
  nextState: MovementTrackerState;
  movement: DetectedMovement;
  newEvent: MovementEventLogEntry | null;
} {
  const {
    width,
    height,
    nowMs,
    pinchThresholdNorm = MIN_PINCH_THRESHOLD_NORM,
    twoHandZoomActive = false,
    zoomScale = 1,
    pinchClicked = false,
  } = params;

  if (hands.length === 0) {
    return {
      nextState: {
        ...prevState,
        samples: [],
        current: { ...IDLE_MOVEMENT, detectedAtMs: nowMs },
      },
      movement: { ...IDLE_MOVEMENT, detectedAtMs: nowMs },
      newEvent: null,
    };
  }

  const primary = hands[0];
  const pose = classifyStaticHandPose(primary.landmarks, pinchThresholdNorm);

  const nextSamples = [
    ...prevState.samples.filter((s) => nowMs - s.timestampMs <= 1300),
    {
      x: primary.cursor.x,
      y: primary.cursor.y,
      timestampMs: nowMs,
      isPinching: primary.isPinching,
    },
  ];

  // Instantaneous velocity over the last ~200ms window (excluding the newly appended sample)
  const prevSamples = nextSamples.slice(0, -1);
  const velRef =
    prevSamples.find((s) => nowMs - s.timestampMs <= 220) ??
    prevSamples[prevSamples.length - 1] ??
    nextSamples[0];
  const dtSec = Math.max(0.016, (nowMs - velRef.timestampMs) / 1000);
  const dxPx = (primary.cursor.x - velRef.x) * width;
  const dyPx = (primary.cursor.y - velRef.y) * height;
  const distPx = Math.hypot(dxPx, dyPx);
  const velocityPxPerSec =
    prevSamples.length >= 1 && nowMs > velRef.timestampMs && dtSec <= 0.8
      ? Math.round(distPx / dtSec)
      : 0;
  const directionDeg =
    distPx > 8 ? Math.round(((Math.atan2(dyPx, dxPx) * 180) / Math.PI + 360) % 360) : null;

  let detected: DetectedMovement = {
    id: pose.id,
    label: pose.label,
    category: 'pose',
    description: pose.description,
    confidence: pose.confidence,
    velocityPxPerSec,
    directionDeg,
    fingerStates: pose.fingerStates,
    extendedCount: pose.extendedCount,
    detectedAtMs: nowMs,
  };

  let lastDynamicTriggerMs = prevState.lastDynamicTriggerMs;
  const canTriggerDynamic = nowMs - prevState.lastDynamicTriggerMs >= 320;
  const recentComplexDynamic =
    nowMs - prevState.lastDynamicTriggerMs < 650 &&
    (prevState.current.id === 'circle_cw' ||
      prevState.current.id === 'circle_ccw' ||
      prevState.current.id === 'wave');

  if (twoHandZoomActive && hands.length >= 2) {
    const zoomIn = zoomScale >= prevState.prevZoomScale;
    detected = {
      id: zoomIn ? 'two_hand_zoom_in' : 'two_hand_zoom_out',
      label: zoomIn ? 'Écartement à 2 mains' : 'Rapprochement à 2 mains',
      category: 'bimanuel',
      description: `Double pincement détecté · facteur ${Math.round(zoomScale * 100)} %`,
      confidence: 95,
      velocityPxPerSec,
      directionDeg,
      fingerStates: pose.fingerStates,
      extendedCount: pose.extendedCount,
      detectedAtMs: nowMs,
    };
  } else if (pinchClicked) {
    detected = {
      id: 'pinch_click',
      label: 'Clic par pincement',
      category: 'dynamique',
      description: 'Contact rapide pouce-index détecté (seuil minimal 0,12).',
      confidence: 97,
      velocityPxPerSec,
      directionDeg,
      fingerStates: pose.fingerStates,
      extendedCount: pose.extendedCount,
      detectedAtMs: nowMs,
    };
    lastDynamicTriggerMs = nowMs;
  } else if (
    pose.id === 'open_palm' &&
    canTriggerDynamic &&
    detectOscillationWave(nextSamples, width)
  ) {
    detected = {
      id: 'wave',
      label: 'Salutation (oscillation)',
      category: 'dynamique',
      description: 'Allers-retours horizontaux répétés avec la main ouverte.',
      confidence: 90,
      velocityPxPerSec,
      directionDeg,
      fingerStates: pose.fingerStates,
      extendedCount: pose.extendedCount,
      detectedAtMs: nowMs,
    };
    lastDynamicTriggerMs = nowMs;
  } else {
    const circleDir = canTriggerDynamic ? detectCircleMotion(nextSamples, width, height) : null;
    if (circleDir) {
      detected = {
        id: circleDir,
        label: circleDir === 'circle_cw' ? 'Rotation circulaire ↻' : 'Rotation circulaire ↺',
        category: 'dynamique',
        description:
          circleDir === 'circle_cw'
            ? 'Trajectoire circulaire dans le sens horaire.'
            : 'Trajectoire circulaire dans le sens antihoraire.',
        confidence: 91,
        velocityPxPerSec,
        directionDeg,
        fingerStates: pose.fingerStates,
        extendedCount: pose.extendedCount,
        detectedAtMs: nowMs,
      };
      lastDynamicTriggerMs = nowMs;
    } else if (recentComplexDynamic) {
      detected = {
        ...prevState.current,
        velocityPxPerSec,
        directionDeg,
        fingerStates: pose.fingerStates,
        extendedCount: pose.extendedCount,
        detectedAtMs: nowMs,
      };
    } else if (velocityPxPerSec >= 340 && distPx >= 55) {
      // Fast directional swipe
      const absX = Math.abs(dxPx);
      const absY = Math.abs(dyPx);
      if (absX >= absY * 1.15) {
        const isRight = dxPx > 0;
        detected = {
          id: isRight ? 'swipe_right' : 'swipe_left',
          label: isRight ? 'Balayage vers la droite' : 'Balayage vers la gauche',
          category: 'dynamique',
          description: `Translation horizontale rapide (${velocityPxPerSec} px/s).`,
          confidence: Math.min(98, Math.round(80 + Math.min(18, (velocityPxPerSec - 340) / 35))),
          velocityPxPerSec,
          directionDeg,
          fingerStates: pose.fingerStates,
          extendedCount: pose.extendedCount,
          detectedAtMs: nowMs,
        };
      } else if (absY >= absX * 1.15) {
        const isDown = dyPx > 0;
        detected = {
          id: isDown ? 'swipe_down' : 'swipe_up',
          label: isDown ? 'Mouvement vers le bas' : 'Mouvement vers le haut',
          category: 'dynamique',
          description: `Translation verticale rapide (${velocityPxPerSec} px/s).`,
          confidence: Math.min(98, Math.round(80 + Math.min(18, (velocityPxPerSec - 340) / 35))),
          velocityPxPerSec,
          directionDeg,
          fingerStates: pose.fingerStates,
          extendedCount: pose.extendedCount,
          detectedAtMs: nowMs,
        };
      }
    } else if (
      nowMs - prevState.lastDynamicTriggerMs < 650 &&
      prevState.current.category === 'dynamique' &&
      pose.id !== 'pinch'
    ) {
      // Hold dynamic label briefly (~650ms) so the user can clearly read fast gestures
      detected = {
        ...prevState.current,
        velocityPxPerSec,
        directionDeg,
        fingerStates: pose.fingerStates,
        extendedCount: pose.extendedCount,
        detectedAtMs: nowMs,
      };
    }
  }

  // Decide whether to emit a new log entry (pose switch or fresh dynamic event after cooldown)
  const cooldownMs = detected.category === 'dynamique' ? 550 : 900;
  const changed = detected.id !== prevState.lastLoggedId;
  const cooledDown = nowMs - prevState.lastLoggedAtMs >= cooldownMs;
  let newEvent: MovementEventLogEntry | null = null;
  let lastLoggedId = prevState.lastLoggedId;
  let lastLoggedAtMs = prevState.lastLoggedAtMs;
  let eventCounter = prevState.eventCounter;

  if (detected.id !== 'idle' && (changed || (detected.category !== 'pose' && cooledDown))) {
    eventCounter += 1;
    lastLoggedId = detected.id;
    lastLoggedAtMs = nowMs;
    newEvent = {
      uid: `evt-${eventCounter}-${Math.round(nowMs)}`,
      movementId: detected.id,
      label: detected.label,
      category: detected.category,
      detail:
        detected.velocityPxPerSec > 40
          ? `${detected.velocityPxPerSec} px/s · ${detected.confidence}%`
          : `${detected.extendedCount}/5 doigts · ${detected.confidence}%`,
      confidence: detected.confidence,
      velocityPxPerSec: detected.velocityPxPerSec,
      timestampMs: nowMs,
      timeLabel: formatTimeHHMMSS(Date.now()),
    };
  }

  return {
    nextState: {
      samples: nextSamples,
      current: detected,
      lastDynamicTriggerMs,
      lastLoggedId,
      lastLoggedAtMs,
      prevZoomScale: zoomScale,
      eventCounter,
    },
    movement: detected,
    newEvent,
  };
}

/**
 * Generates realistic 21-landmark hand coordinates for any of the 6 core poses
 * so the virtual hand simulator exercises the exact same MediaPipe gesture classifier.
 */
export function createVirtualPoseLandmarks(
  targetX: number,
  targetY: number,
  pose: VirtualPoseType
): Landmark[] {
  const x = clampNormalized(targetX, 0.04);
  const y = clampNormalized(targetY, 0.04);
  const s = 0.16;

  const wrist: Landmark = { x: x + 0.02 * s, y: y + 1.45 * s };
  const mcpIndex: Landmark = { x: x - 0.18 * s, y: y + 0.68 * s };
  const mcpMiddle: Landmark = { x: x + 0.06 * s, y: y + 0.68 * s };
  const mcpRing: Landmark = { x: x + 0.28 * s, y: y + 0.74 * s };
  const mcpPinky: Landmark = { x: x + 0.48 * s, y: y + 0.86 * s };

  if (pose === 'pinch') {
    const pinchGap = 0.008;
    const indexTip: Landmark = { x: x + pinchGap * 0.35, y: y - pinchGap * 0.25 };
    const thumbTip: Landmark = { x: x - pinchGap * 0.65, y: y + pinchGap * 0.35 };
    return [
      wrist,
      { x: x - 0.35 * s, y: y + 1.15 * s },
      { x: x - 0.52 * s, y: y + 0.78 * s },
      { x: x - 0.40 * s, y: y + 0.42 * s },
      thumbTip,
      mcpIndex,
      { x: x - 0.08 * s, y: y + 0.40 * s },
      { x: indexTip.x - 0.02 * s, y: indexTip.y + 0.18 * s },
      indexTip,
      mcpMiddle,
      { x: x + 0.14 * s, y: y + 0.40 * s },
      { x: x + 0.20 * s, y: y + 0.18 * s },
      { x: x + 0.24 * s, y: y - 0.02 * s },
      mcpRing,
      { x: x + 0.38 * s, y: y + 0.50 * s },
      { x: x + 0.44 * s, y: y + 0.32 * s },
      { x: x + 0.48 * s, y: y + 0.16 * s },
      mcpPinky,
      { x: x + 0.58 * s, y: y + 0.68 * s },
      { x: x + 0.64 * s, y: y + 0.54 * s },
      { x: x + 0.68 * s, y: y + 0.40 * s },
    ];
  }

  const fingerJoints = (
    mcp: Landmark,
    spreadX: number,
    extended: boolean,
    lenScale = 1
  ): [Landmark, Landmark, Landmark, Landmark] => {
    if (extended) {
      return [
        mcp,
        { x: mcp.x + spreadX * 0.25 * s, y: mcp.y - 0.28 * s * lenScale },
        { x: mcp.x + spreadX * 0.45 * s, y: mcp.y - 0.52 * s * lenScale },
        { x: mcp.x + spreadX * 0.62 * s, y: mcp.y - 0.74 * s * lenScale },
      ];
    }
    // Curled inward toward wrist/palm so tipDist < pipDist
    return [
      mcp,
      { x: mcp.x + spreadX * 0.08 * s, y: mcp.y - 0.14 * s },
      { x: mcp.x + spreadX * 0.04 * s, y: mcp.y + 0.12 * s },
      { x: mcp.x + spreadX * 0.02 * s, y: mcp.y + 0.28 * s },
    ];
  };

  const thumbExtended = pose === 'open_palm' || pose === 'thumbs_up';
  const indexExtended = pose === 'open_palm' || pose === 'point' || pose === 'victory';
  const middleExtended = pose === 'open_palm' || pose === 'victory';
  const ringExtended = pose === 'open_palm';
  const pinkyExtended = pose === 'open_palm';

  const thumbChain: [Landmark, Landmark, Landmark, Landmark] =
    pose === 'thumbs_up'
      ? [
          { x: x - 0.30 * s, y: y + 1.05 * s },
          { x: x - 0.46 * s, y: y + 0.68 * s },
          { x: x - 0.48 * s, y: y + 0.30 * s },
          { x: x - 0.45 * s, y: y - 0.12 * s },
        ]
      : thumbExtended
        ? [
            { x: x - 0.32 * s, y: y + 1.12 * s },
            { x: x - 0.58 * s, y: y + 0.80 * s },
            { x: x - 0.76 * s, y: y + 0.48 * s },
            { x: x - 0.92 * s, y: y + 0.20 * s },
          ]
        : [
            { x: x - 0.26 * s, y: y + 1.15 * s },
            { x: x - 0.22 * s, y: y + 0.92 * s },
            { x: x - 0.04 * s, y: y + 0.82 * s },
            { x: x + 0.12 * s, y: y + 0.88 * s },
          ];

  const indexChain = fingerJoints(mcpIndex, -0.35, indexExtended, 1.0);
  const middleChain = fingerJoints(mcpMiddle, 0.05, middleExtended, 1.08);
  const ringChain = fingerJoints(mcpRing, 0.38, ringExtended, 0.96);
  const pinkyChain = fingerJoints(mcpPinky, 0.68, pinkyExtended, 0.82);

  return [
    wrist,
    ...thumbChain,
    ...indexChain,
    ...middleChain,
    ...ringChain,
    ...pinkyChain,
  ];
}
