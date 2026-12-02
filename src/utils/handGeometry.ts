export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export interface PointNode {
  id: string;
  label: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  color: string;
  z?: number; // centered depth -0.5..0.5
  homeX?: number;
  homeY?: number;
  homeZ?: number;
  vx?: number;
  vy?: number;
  vz?: number;
}

export type ConnectionMode = 'free' | 'chain' | 'polygon' | 'curve' | 'dynamic';
export type FieldBehaviorMode = 'repel' | 'attract' | 'swirl' | 'pinch';
export type GestureType = 'idle' | 'hover' | 'pinch' | 'open_palm' | 'fist';

export interface HandTrackingState {
  handIndex: number;
  handedness: 'Left' | 'Right' | 'Virtual';
  gesture: GestureType;
  cursor: { x: number; y: number }; // normalized 0..1
  pinchDistanceNorm: number;
  pinchDistancePx: number;
  isPinching: boolean;
  grabbedPointId: string | null;
  hoveredPointId: string | null;
  landmarks: Landmark[];
}

export interface ViewportTransform {
  scale: number;
  panX: number;
  panY: number;
}

export const DEFAULT_VIEWPORT: ViewportTransform = {
  scale: 1,
  panX: 0,
  panY: 0,
};

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3.0;

export interface TwoHandZoomState {
  active: boolean;
  initialSpanNorm: number;
  initialScale: number;
  anchorWorld: { x: number; y: number };
  focalScreen: { x: number; y: number };
  spanPx: number;
  handA: { x: number; y: number } | null;
  handB: { x: number; y: number } | null;
}

export const INACTIVE_TWO_HAND_ZOOM: TwoHandZoomState = {
  active: false,
  initialSpanNorm: 0,
  initialScale: 1,
  anchorWorld: { x: 0.5, y: 0.5 },
  focalScreen: { x: 0.5, y: 0.5 },
  spanPx: 0,
  handA: null,
  handB: null,
};

export const MIN_PINCH_THRESHOLD_NORM = 0.12;

export interface PinchClickDetectorState {
  wasPinching: boolean;
  lastClickAtMs: number;
}

export const DEFAULT_PINCH_CLICK_STATE: PinchClickDetectorState = {
  wasPinching: false,
  lastClickAtMs: -Infinity,
};

export function detectPinchClickEdge(
  isPinching: boolean,
  prev: PinchClickDetectorState,
  nowMs: number,
  cooldownMs = 420
): { clicked: boolean; nextState: PinchClickDetectorState } {
  const canClick = nowMs - prev.lastClickAtMs >= cooldownMs;
  const clicked = isPinching && !prev.wasPinching && canClick;
  return {
    clicked,
    nextState: {
      wasPinching: isPinching,
      lastClickAtMs: clicked ? nowMs : prev.lastClickAtMs,
    },
  };
}

export interface InteractionParams {
  width: number;
  height: number;
  pinchThresholdNorm: number;
  smoothingAlpha: number;
  captureRadiusPx: number;
  mirrorX?: boolean;
  viewport?: ViewportTransform;
  disablePointGrab?: boolean;
}

export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  // Palm
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Knuckles
];

export const POINT_PALETTE = [
  '#06B6D4', // Cyan
  '#F59E0B', // Amber
  '#38BDF8', // Sky
  '#10B981', // Emerald
  '#A78BFA', // Violet
  '#FB7185', // Rose
];

export function clampNormalized(value: number, margin = 0.03): number {
  return Math.max(margin, Math.min(1 - margin, value));
}

export function smoothPosition(
  prev: { x: number; y: number } | null,
  next: { x: number; y: number },
  alpha: number
): { x: number; y: number } {
  if (!prev) return { x: next.x, y: next.y };
  const clampedAlpha = Math.max(0.05, Math.min(1, alpha));
  return {
    x: prev.x + (next.x - prev.x) * clampedAlpha,
    y: prev.y + (next.y - prev.y) * clampedAlpha,
  };
}

export function distance2D(
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function computePinchMetrics(
  landmarks: Landmark[],
  width: number,
  height: number,
  pinchThresholdNorm: number,
  mirrorX = false
) {
  const rawThumb = landmarks[4] ?? { x: 0.5, y: 0.5 };
  const rawIndex = landmarks[8] ?? { x: 0.5, y: 0.5 };

  const thumbTip = {
    x: mirrorX ? 1 - rawThumb.x : rawThumb.x,
    y: rawThumb.y,
  };
  const indexTip = {
    x: mirrorX ? 1 - rawIndex.x : rawIndex.x,
    y: rawIndex.y,
  };

  // Normalize pinch distance relative to palm scale (wrist 0 to middle MCP 9) when available,
  // blended with raw normalized screen distance so depth stays consistent.
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const rawDistNorm = distance2D(thumbTip, indexTip);
  let normalizedRatio = rawDistNorm;

  if (wrist && middleMcp) {
    const palmSize = Math.max(0.08, distance2D(wrist, middleMcp));
    normalizedRatio = rawDistNorm / (palmSize * 2.2);
  }

  const distancePx = Math.hypot(
    (thumbTip.x - indexTip.x) * width,
    (thumbTip.y - indexTip.y) * height
  );

  const isPinching = normalizedRatio <= pinchThresholdNorm;

  // When pinching, midpoint between thumb & index feels most natural; otherwise index tip leads
  const cursor = isPinching
    ? {
        x: clampNormalized((thumbTip.x + indexTip.x) / 2, 0.02),
        y: clampNormalized((thumbTip.y + indexTip.y) / 2, 0.02),
      }
    : {
        x: clampNormalized(indexTip.x, 0.02),
        y: clampNormalized(indexTip.y, 0.02),
      };

  return {
    thumbTip,
    indexTip,
    cursor,
    distanceNorm: normalizedRatio,
    distancePx,
    isPinching,
  };
}

export function classifyHandGesture(
  landmarks: Landmark[],
  pinchThresholdNorm: number
): GestureType {
  if (landmarks.length < 21) return 'idle';

  const wrist = landmarks[0];
  const pinch = computePinchMetrics(landmarks, 1000, 1000, pinchThresholdNorm, false);
  if (pinch.isPinching) {
    return 'pinch';
  }

  const fingerPairs: Array<[number, number]> = [
    [8, 6],   // Index tip vs PIP
    [12, 10], // Middle tip vs PIP
    [16, 14], // Ring tip vs PIP
    [20, 18], // Pinky tip vs PIP
  ];

  let extendedCount = 0;
  for (const [tipIdx, pipIdx] of fingerPairs) {
    const tipDist = distance2D(landmarks[tipIdx], wrist);
    const pipDist = distance2D(landmarks[pipIdx], wrist);
    if (tipDist > pipDist * 1.08) {
      extendedCount++;
    }
  }

  if (extendedCount === 0) return 'fist';
  if (extendedCount >= 4) return 'open_palm';
  return 'hover';
}

export function clampZoom(scale: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, scale));
}

export function worldToScreen(
  pt: { x: number; y: number },
  viewport: ViewportTransform = DEFAULT_VIEWPORT
): { x: number; y: number } {
  return {
    x: pt.x * viewport.scale + viewport.panX,
    y: pt.y * viewport.scale + viewport.panY,
  };
}

export function screenToWorld(
  pt: { x: number; y: number },
  viewport: ViewportTransform = DEFAULT_VIEWPORT
): { x: number; y: number } {
  const safeScale = Math.max(0.05, viewport.scale);
  return {
    x: (pt.x - viewport.panX) / safeScale,
    y: (pt.y - viewport.panY) / safeScale,
  };
}

export function clampViewportPan(
  panX: number,
  panY: number,
  scale: number
): { panX: number; panY: number } {
  // Keep workspace center (0.5, 0.5) within [0.1, 0.9] of screen viewport
  const minPan = 0.1 - 0.5 * scale;
  const maxPan = 0.9 - 0.5 * scale;
  return {
    panX: Math.max(minPan, Math.min(maxPan, panX)),
    panY: Math.max(minPan, Math.min(maxPan, panY)),
  };
}

export function zoomViewportAtFocalPoint(
  viewport: ViewportTransform,
  targetScale: number,
  focalScreen: { x: number; y: number } = { x: 0.5, y: 0.5 }
): ViewportTransform {
  const nextScale = clampZoom(targetScale);
  const focalWorld = screenToWorld(focalScreen, viewport);
  const rawPanX = focalScreen.x - focalWorld.x * nextScale;
  const rawPanY = focalScreen.y - focalWorld.y * nextScale;
  const { panX, panY } = clampViewportPan(rawPanX, rawPanY, nextScale);
  return { scale: nextScale, panX, panY };
}

export function stepTwoHandZoom(
  hands: HandTrackingState[],
  prevZoom: TwoHandZoomState,
  viewport: ViewportTransform,
  width: number,
  height: number
): { viewport: ViewportTransform; zoomState: TwoHandZoomState } {
  if (hands.length < 2 || !hands[0].isPinching || !hands[1].isPinching) {
    return {
      viewport,
      zoomState: {
        ...INACTIVE_TWO_HAND_ZOOM,
        initialScale: viewport.scale,
      },
    };
  }

  const handA = hands[0].cursor;
  const handB = hands[1].cursor;
  const focalScreen = {
    x: (handA.x + handB.x) / 2,
    y: (handA.y + handB.y) / 2,
  };
  const spanNorm = Math.max(0.03, Math.hypot(handA.x - handB.x, handA.y - handB.y));
  const spanPx = Math.hypot((handA.x - handB.x) * width, (handA.y - handB.y) * height);

  if (!prevZoom.active) {
    const anchorWorld = screenToWorld(focalScreen, viewport);
    return {
      viewport,
      zoomState: {
        active: true,
        initialSpanNorm: spanNorm,
        initialScale: viewport.scale,
        anchorWorld,
        focalScreen,
        spanPx,
        handA,
        handB,
      },
    };
  }

  const ratio = spanNorm / Math.max(0.03, prevZoom.initialSpanNorm);
  const nextScale = clampZoom(prevZoom.initialScale * ratio);
  const rawPanX = focalScreen.x - prevZoom.anchorWorld.x * nextScale;
  const rawPanY = focalScreen.y - prevZoom.anchorWorld.y * nextScale;
  const { panX, panY } = clampViewportPan(rawPanX, rawPanY, nextScale);

  return {
    viewport: { scale: nextScale, panX, panY },
    zoomState: {
      ...prevZoom,
      active: true,
      focalScreen,
      spanPx,
      handA,
      handB,
    },
  };
}

export function findNearestPoint(
  points: PointNode[],
  cursorNorm: { x: number; y: number },
  width: number,
  height: number,
  captureRadiusPx: number,
  excludeIds: Set<string> = new Set(),
  viewport: ViewportTransform = DEFAULT_VIEWPORT
): PointNode | null {
  let closest: PointNode | null = null;
  let minDistPx = captureRadiusPx;

  for (const pt of points) {
    if (excludeIds.has(pt.id)) continue;
    const screenPt = worldToScreen(pt, viewport);
    const dx = (screenPt.x - cursorNorm.x) * width;
    const dy = (screenPt.y - cursorNorm.y) * height;
    const d = Math.hypot(dx, dy);
    if (d <= minDistPx) {
      minDistPx = d;
      closest = pt;
    }
  }
  return closest;
}

export function stepHandInteraction(
  points: PointNode[],
  prevHandState: HandTrackingState | null,
  rawLandmarks: Landmark[],
  handIndex: number,
  handedness: 'Left' | 'Right' | 'Virtual',
  params: InteractionParams,
  claimedPointIds: Set<string> = new Set()
): { nextPoints: PointNode[]; handState: HandTrackingState } {
  const mirrorX = Boolean(params.mirrorX);
  const viewport = params.viewport ?? DEFAULT_VIEWPORT;
  const transformedLandmarks = mirrorX
    ? rawLandmarks.map((lm) => ({ ...lm, x: 1 - lm.x }))
    : rawLandmarks;

  const metrics = computePinchMetrics(
    transformedLandmarks,
    params.width,
    params.height,
    params.pinchThresholdNorm,
    false
  );

  const smoothedCursor = smoothPosition(
    prevHandState?.cursor ?? null,
    metrics.cursor,
    params.smoothingAlpha
  );

  const gesture = classifyHandGesture(transformedLandmarks, params.pinchThresholdNorm);

  let grabbedPointId = prevHandState?.grabbedPointId ?? null;

  // Validate previously grabbed point still exists
  if (grabbedPointId && !points.some((p) => p.id === grabbedPointId)) {
    grabbedPointId = null;
  }

  // Release if disabled (e.g. during 2-hand zoom), no longer pinching, or fist closed
  if (params.disablePointGrab || !metrics.isPinching || gesture === 'fist') {
    grabbedPointId = null;
  } else if (!grabbedPointId && metrics.isPinching) {
    const target = findNearestPoint(
      points,
      smoothedCursor,
      params.width,
      params.height,
      params.captureRadiusPx,
      claimedPointIds,
      viewport
    );
    if (target) {
      grabbedPointId = target.id;
    }
  }

  let hoveredPointId: string | null = grabbedPointId;
  if (!hoveredPointId && !params.disablePointGrab) {
    const hoverTarget = findNearestPoint(
      points,
      smoothedCursor,
      params.width,
      params.height,
      params.captureRadiusPx,
      claimedPointIds,
      viewport
    );
    hoveredPointId = hoverTarget?.id ?? null;
  }

  let nextPoints = points;
  if (grabbedPointId) {
    const worldCursor = screenToWorld(smoothedCursor, viewport);
    const clampedX = clampNormalized(worldCursor.x);
    const clampedY = clampNormalized(worldCursor.y);
    nextPoints = points.map((pt) =>
      pt.id === grabbedPointId ? { ...pt, x: clampedX, y: clampedY } : pt
    );
  }

  return {
    nextPoints,
    handState: {
      handIndex,
      handedness,
      gesture,
      cursor: smoothedCursor,
      pinchDistanceNorm: metrics.distanceNorm,
      pinchDistancePx: metrics.distancePx,
      isPinching: metrics.isPinching,
      grabbedPointId,
      hoveredPointId,
      landmarks: transformedLandmarks,
    },
  };
}

/**
 * Generates a realistic 21-landmark synthetic hand centered around an index/pinch target
 * so the virtual hand simulator exercises the exact same MediaPipe gesture pipeline.
 */
export function createVirtualHandLandmarks(
  targetX: number,
  targetY: number,
  isPinching: boolean
): Landmark[] {
  const x = clampNormalized(targetX, 0.02);
  const y = clampNormalized(targetY, 0.02);

  // Palm scale in normalized space
  const s = 0.16;
  const pinchGap = isPinching ? 0.008 : 0.075;

  // Index tip sits at (x, y) when open, or midpoint when pinching
  const indexTip: Landmark = { x: x + pinchGap * 0.35, y: y - pinchGap * 0.25 };
  const thumbTip: Landmark = { x: x - pinchGap * 0.65, y: y + pinchGap * 0.35 };

  const wrist: Landmark = { x: x + 0.03 * s, y: y + 1.45 * s };

  return [
    wrist,                                                      // 0: Wrist
    { x: x - 0.35 * s, y: y + 1.15 * s },                       // 1: Thumb CMC
    { x: x - 0.55 * s, y: y + 0.78 * s },                       // 2: Thumb MCP
    { x: x - 0.52 * s - pinchGap * 0.3, y: y + 0.45 * s },      // 3: Thumb IP
    thumbTip,                                                   // 4: Thumb Tip

    { x: x - 0.18 * s, y: y + 0.68 * s },                       // 5: Index MCP
    { x: x - 0.08 * s, y: y + 0.40 * s },                       // 6: Index PIP
    { x: indexTip.x - 0.02 * s, y: indexTip.y + 0.18 * s },     // 7: Index DIP
    indexTip,                                                   // 8: Index Tip

    { x: x + 0.06 * s, y: y + 0.68 * s },                       // 9: Middle MCP
    { x: x + 0.14 * s, y: y + 0.40 * s },                       // 10: Middle PIP
    { x: x + 0.20 * s, y: y + 0.18 * s },                       // 11: Middle DIP
    { x: x + 0.24 * s, y: y - 0.02 * s },                       // 12: Middle Tip

    { x: x + 0.28 * s, y: y + 0.74 * s },                       // 13: Ring MCP
    { x: x + 0.38 * s, y: y + 0.50 * s },                       // 14: Ring PIP
    { x: x + 0.44 * s, y: y + 0.32 * s },                       // 15: Ring DIP
    { x: x + 0.48 * s, y: y + 0.16 * s },                       // 16: Ring Tip

    { x: x + 0.48 * s, y: y + 0.86 * s },                       // 17: Pinky MCP
    { x: x + 0.58 * s, y: y + 0.68 * s },                       // 18: Pinky PIP
    { x: x + 0.64 * s, y: y + 0.54 * s },                       // 19: Pinky DIP
    { x: x + 0.68 * s, y: y + 0.40 * s },                       // 20: Pinky Tip
  ];
}

export interface DynamicEdge {
  a: number;
  b: number;
  distance: number;
  strength: number; // 0..1
}

export function computeDynamicConnections(
  points: PointNode[],
  maxDistNorm = 0.30,
  maxNeighbors = 3
): DynamicEdge[] {
  if (points.length < 2) return [];

  const edgeMap = new Map<string, DynamicEdge>();
  const safeMaxDist = Math.max(0.05, maxDistNorm);

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const az = a.z ?? 0;
    const candidates: Array<{ j: number; d: number }> = [];

    for (let j = 0; j < points.length; j++) {
      if (i === j) continue;
      const b = points[j];
      const bz = b.z ?? 0;
      const d = Math.hypot(a.x - b.x, a.y - b.y, (az - bz) * 0.65);
      candidates.push({ j, d });
    }

    candidates.sort((c1, c2) => c1.d - c2.d);

    let added = 0;
    for (const c of candidates) {
      if (added >= maxNeighbors) break;
      // Always connect at least the single nearest star within extended fallback range
      const limit = added === 0 ? safeMaxDist * 1.45 : safeMaxDist;
      if (c.d > limit) break;

      const minIdx = Math.min(i, c.j);
      const maxIdx = Math.max(i, c.j);
      const key = `${minIdx}-${maxIdx}`;
      if (!edgeMap.has(key)) {
        const strength = Math.max(0.15, Math.min(1, 1 - c.d / limit));
        edgeMap.set(key, {
          a: minIdx,
          b: maxIdx,
          distance: c.d,
          strength,
        });
      }
      added++;
    }
  }

  return Array.from(edgeMap.values());
}

export function computeShapeMetrics(
  points: PointNode[],
  mode: ConnectionMode,
  width: number,
  height: number
): { perimeterPx: number; areaPx2: number } {
  if (points.length < 2 || mode === 'free') {
    return { perimeterPx: 0, areaPx2: 0 };
  }

  if (mode === 'dynamic') {
    const maxDist = points.length > 24 ? 0.22 : 0.34;
    const maxNeighbors = points.length > 24 ? 3 : 4;
    const edges = computeDynamicConnections(points, maxDist, maxNeighbors);
    let perimeterPx = 0;
    for (const edge of edges) {
      const a = points[edge.a];
      const b = points[edge.b];
      perimeterPx += Math.hypot((b.x - a.x) * width, (b.y - a.y) * height);
    }
    return { perimeterPx, areaPx2: 0 };
  }

  let perimeterPx = 0;
  for (let i = 0; i < points.length - 1; i++) {
    perimeterPx += Math.hypot(
      (points[i + 1].x - points[i].x) * width,
      (points[i + 1].y - points[i].y) * height
    );
  }

  let areaPx2 = 0;
  if (mode === 'polygon' && points.length >= 3) {
    const last = points[points.length - 1];
    const first = points[0];
    perimeterPx += Math.hypot(
      (first.x - last.x) * width,
      (first.y - last.y) * height
    );

    // Shoelace formula
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      sum += a.x * width * (b.y * height) - b.x * width * (a.y * height);
    }
    areaPx2 = Math.abs(sum) / 2;
  }

  return { perimeterPx, areaPx2 };
}

export type PresetKey =
  | 'field'
  | 'dense'
  | 'random'
  | 'quad'
  | 'triangle'
  | 'constellation'
  | 'wave';

export function buildFieldPoints(cols = 8, rows = 6): PointNode[] {
  const points: PointNode[] = [];
  const marginX = 0.08;
  const marginY = 0.11;
  const spanX = 1 - marginX * 2;
  const spanY = 1 - marginY * 2;
  let index = 1;

  for (let r = 0; r < rows; r++) {
    const ny = rows > 1 ? r / (rows - 1) : 0.5;
    const y = marginY + ny * spanY;
    for (let c = 0; c < cols; c++) {
      const nx = cols > 1 ? c / (cols - 1) : 0.5;
      const x = marginX + nx * spanX;
      const z = Math.sin(nx * Math.PI * 1.5) * Math.cos(ny * Math.PI) * 0.18;
      points.push({
        id: `p${index}`,
        label: `P${index}`,
        x,
        y,
        z,
        homeX: x,
        homeY: y,
        homeZ: z,
        vx: 0,
        vy: 0,
        vz: 0,
        color: POINT_PALETTE[(r + c) % POINT_PALETTE.length],
      });
      index++;
    }
  }
  return points;
}

export function generateRandomConstellation(
  count = 16,
  rng: () => number = Math.random
): PointNode[] {
  const safeCount = Math.max(8, Math.min(32, count));
  const clusterCount = 3;
  const centers = Array.from({ length: clusterCount }, (_, idx) => {
    const angle = (idx / clusterCount) * Math.PI * 2 + rng() * 0.9;
    const radius = 0.18 + rng() * 0.12;
    return {
      x: 0.5 + Math.cos(angle) * radius,
      y: 0.5 + Math.sin(angle) * radius * 0.82,
      z: (rng() - 0.5) * 0.36,
    };
  });

  const points: PointNode[] = [];
  const stamp = Math.floor(rng() * 100000);

  for (let i = 0; i < safeCount; i++) {
    let x: number;
    let y: number;
    let z: number;

    if (i < safeCount - 4) {
      // Spiral & clustered holographic constellation nodes
      const center = centers[i % clusterCount];
      const armAngle = (i / safeCount) * Math.PI * 4 + rng() * 0.75;
      const spread = 0.06 + rng() * 0.15;
      x = clampNormalized(center.x + Math.cos(armAngle) * spread, 0.08);
      y = clampNormalized(center.y + Math.sin(armAngle) * spread * 0.85, 0.10);
      z = Math.max(-0.36, Math.min(0.36, center.z + (rng() - 0.5) * 0.26));
    } else {
      // Outer orbital beacon anchors bridging the constellation
      const outerAngle = ((i - (safeCount - 4)) / 4) * Math.PI * 2 + rng() * 0.6;
      x = clampNormalized(0.5 + Math.cos(outerAngle) * (0.33 + rng() * 0.07), 0.08);
      y = clampNormalized(0.5 + Math.sin(outerAngle) * (0.28 + rng() * 0.08), 0.10);
      z = Math.max(-0.36, Math.min(0.36, (rng() - 0.5) * 0.56));
    }

    points.push({
      id: `rc-${stamp}-${i + 1}`,
      label: `P${i + 1}`,
      x,
      y,
      z,
      homeX: x,
      homeY: y,
      homeZ: z,
      vx: 0,
      vy: 0,
      vz: 0,
      color: POINT_PALETTE[i % POINT_PALETTE.length],
    });
  }

  return points;
}

function withHomeAnchors(raw: PointNode[]): PointNode[] {
  return raw.map((pt) => {
    const z = pt.z ?? 0;
    return {
      ...pt,
      z,
      homeX: pt.homeX ?? pt.x,
      homeY: pt.homeY ?? pt.y,
      homeZ: pt.homeZ ?? z,
      vx: 0,
      vy: 0,
      vz: 0,
    };
  });
}

export function buildPresetPoints(preset: PresetKey): PointNode[] {
  switch (preset) {
    case 'field':
      return buildFieldPoints(8, 6);
    case 'dense':
      return buildFieldPoints(10, 8);
    case 'random':
      return generateRandomConstellation(16);
    case 'triangle':
      return withHomeAnchors([
        { id: 'p1', label: 'P1', x: 0.5, y: 0.24, z: 0.20, color: POINT_PALETTE[0] },
        { id: 'p2', label: 'P2', x: 0.28, y: 0.72, z: -0.14, color: POINT_PALETTE[1] },
        { id: 'p3', label: 'P3', x: 0.72, y: 0.72, z: -0.14, color: POINT_PALETTE[2] },
      ]);
    case 'constellation':
      return withHomeAnchors([
        { id: 'p1', label: 'P1', x: 0.22, y: 0.34, z: -0.18, color: POINT_PALETTE[0] },
        { id: 'p2', label: 'P2', x: 0.38, y: 0.24, z: 0.14, color: POINT_PALETTE[1] },
        { id: 'p3', label: 'P3', x: 0.56, y: 0.42, z: 0.24, color: POINT_PALETTE[2] },
        { id: 'p4', label: 'P4', x: 0.76, y: 0.30, z: -0.10, color: POINT_PALETTE[3] },
        { id: 'p5', label: 'P5', x: 0.64, y: 0.70, z: 0.18, color: POINT_PALETTE[4] },
        { id: 'p6', label: 'P6', x: 0.34, y: 0.74, z: -0.22, color: POINT_PALETTE[5] },
      ]);
    case 'wave':
      return withHomeAnchors([
        { id: 'p1', label: 'P1', x: 0.16, y: 0.52, z: -0.22, color: POINT_PALETTE[0] },
        { id: 'p2', label: 'P2', x: 0.33, y: 0.26, z: 0.16, color: POINT_PALETTE[1] },
        { id: 'p3', label: 'P3', x: 0.50, y: 0.52, z: 0.26, color: POINT_PALETTE[2] },
        { id: 'p4', label: 'P4', x: 0.67, y: 0.76, z: 0.10, color: POINT_PALETTE[3] },
        { id: 'p5', label: 'P5', x: 0.84, y: 0.48, z: -0.20, color: POINT_PALETTE[4] },
      ]);
    case 'quad':
    default:
      return withHomeAnchors([
        { id: 'p1', label: 'P1', x: 0.30, y: 0.30, z: 0.16, color: POINT_PALETTE[0] },
        { id: 'p2', label: 'P2', x: 0.70, y: 0.30, z: -0.16, color: POINT_PALETTE[1] },
        { id: 'p3', label: 'P3', x: 0.70, y: 0.70, z: 0.16, color: POINT_PALETTE[2] },
        { id: 'p4', label: 'P4', x: 0.30, y: 0.70, z: -0.16, color: POINT_PALETTE[3] },
      ]);
  }
}

export interface ReactiveFieldParams {
  width: number;
  height: number;
  influenceRadiusPx: number;
  fieldStrength: number; // 0.1..1.0
  mode: Exclude<FieldBehaviorMode, 'pinch'>;
  viewport?: ViewportTransform;
  dtScale?: number;
}

export function stepReactiveField(
  points: PointNode[],
  hands: Array<{ cursor: { x: number; y: number }; isPinching?: boolean }>,
  params: ReactiveFieldParams
): { nextPoints: PointNode[]; hasMotion: boolean } {
  const {
    width,
    height,
    influenceRadiusPx,
    fieldStrength,
    mode,
    viewport = DEFAULT_VIEWPORT,
  } = params;
  const dtScale = Math.max(0.4, Math.min(2.0, params.dtScale ?? 1));
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const minDim = Math.min(safeW, safeH);
  const invScale = 1 / Math.max(0.25, viewport.scale);
  const aspectX = (minDim / safeW) * invScale;
  const aspectY = (minDim / safeH) * invScale;

  const handWorlds = hands.map((h) => ({
    world: screenToWorld(h.cursor, viewport),
    boost: h.isPinching ? 1.25 : 1.0,
  }));

  const springK = 0.085;
  const damping = 0.78;
  const forceMag = 0.048 * Math.max(0.1, Math.min(1.5, fieldStrength));

  let anyMotion = false;
  const nextPoints: PointNode[] = new Array(points.length);

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const hx = pt.homeX ?? pt.x;
    const hy = pt.homeY ?? pt.y;
    const hz = pt.homeZ ?? pt.z ?? 0;
    const pz = pt.z ?? 0;
    let vx = pt.vx ?? 0;
    let vy = pt.vy ?? 0;
    let vz = pt.vz ?? 0;

    // Elastic spring back to resting lattice coordinate
    let fx = (hx - pt.x) * springK;
    let fy = (hy - pt.y) * springK;
    let fz = (hz - pz) * springK;

    for (let h = 0; h < handWorlds.length; h++) {
      const hand = handWorlds[h];
      const dxWorld = pt.x - hand.world.x;
      const dyWorld = pt.y - hand.world.y;
      const dxPx = dxWorld * safeW * viewport.scale;
      const dyPx = dyWorld * safeH * viewport.scale;
      const distPx = Math.hypot(dxPx, dyPx);

      if (distPx < influenceRadiusPx) {
        const falloff = Math.pow(1 - distPx / Math.max(1, influenceRadiusPx), 1.5);
        const nx = distPx > 1e-3 ? dxPx / distPx : 1;
        const ny = distPx > 1e-3 ? dyPx / distPx : 0;
        const mag = falloff * forceMag * hand.boost;

        if (mode === 'repel') {
          fx += nx * aspectX * mag;
          fy += ny * aspectY * mag;
          fz -= falloff * mag * 0.7;
        } else if (mode === 'attract') {
          const pullScale = Math.min(1, distPx / 26);
          fx -= nx * aspectX * mag * 0.9 * pullScale;
          fy -= ny * aspectY * mag * 0.9 * pullScale;
          fz += falloff * mag * 0.75;
        } else if (mode === 'swirl') {
          const tangX = -ny;
          const tangY = nx;
          fx += (tangX * 0.92 + nx * 0.22) * aspectX * mag;
          fy += (tangY * 0.92 + ny * 0.22) * aspectY * mag;
          fz += Math.sin(i * 0.9) * falloff * mag * 0.55;
        }
      }
    }

    vx = (vx + fx * dtScale) * damping;
    vy = (vy + fy * dtScale) * damping;
    vz = (vz + fz * dtScale) * damping;

    const nextX = clampNormalized(pt.x + vx * dtScale, 0.02);
    const nextY = clampNormalized(pt.y + vy * dtScale, 0.02);
    const nextZ = Math.max(-0.45, Math.min(0.45, pz + vz * dtScale));

    const moved =
      Math.abs(nextX - pt.x) > 1e-5 ||
      Math.abs(nextY - pt.y) > 1e-5 ||
      Math.abs(nextZ - pz) > 1e-5 ||
      Math.abs(vx) > 2e-4 ||
      Math.abs(vy) > 2e-4 ||
      Math.abs(vz) > 2e-4;

    if (moved) {
      anyMotion = true;
      nextPoints[i] = {
        ...pt,
        homeX: hx,
        homeY: hy,
        homeZ: hz,
        x: nextX,
        y: nextY,
        z: nextZ,
        vx,
        vy,
        vz,
      };
    } else {
      nextPoints[i] = pt;
    }
  }

  return {
    nextPoints: anyMotion ? nextPoints : points,
    hasMotion: anyMotion,
  };
}

export interface Hand3DRotationState {
  azimuth: number; // radians
  polar: number; // radians
  prevCursor: { x: number; y: number } | null;
  active: boolean;
  rotatingHandIndex: number | null;
  dualHandPinchRotate: boolean;
}

export const MIN_3D_POLAR = 0.28;
export const MAX_3D_POLAR = Math.PI * 0.82;
export const DEFAULT_3D_AZIMUTH = 0;
export const DEFAULT_3D_POLAR = 1.42;

export const DEFAULT_HAND_3D_ROTATION: Hand3DRotationState = {
  azimuth: DEFAULT_3D_AZIMUTH,
  polar: DEFAULT_3D_POLAR,
  prevCursor: null,
  active: false,
  rotatingHandIndex: null,
  dualHandPinchRotate: false,
};

export interface Hand3DRotationParams {
  enabled: boolean;
  isTwoHandZoom?: boolean;
  sensitivityX?: number;
  sensitivityY?: number;
}

export function stepHand3DRotation(
  hands: HandTrackingState[],
  prev: Hand3DRotationState,
  params: Hand3DRotationParams
): Hand3DRotationState {
  if (!params.enabled || params.isTwoHandZoom || hands.length === 0) {
    if (!prev.prevCursor && !prev.active && prev.rotatingHandIndex === null && !prev.dualHandPinchRotate) {
      return prev;
    }
    return {
      ...prev,
      prevCursor: null,
      active: false,
      rotatingHandIndex: null,
      dualHandPinchRotate: false,
    };
  }

  let rotatingHand = hands[0];
  let dualHandPinchRotate = false;

  if (hands.length >= 2) {
    const pinchingHands = hands.filter((h) => h.isPinching);
    if (pinchingHands.length === 1) {
      const otherHand = hands.find((h) => !h.isPinching);
      if (otherHand) {
        rotatingHand = otherHand;
        dualHandPinchRotate = true;
      }
    } else if (pinchingHands.length >= 2) {
      return {
        ...prev,
        prevCursor: null,
        active: false,
        rotatingHandIndex: null,
        dualHandPinchRotate: false,
      };
    }
  }

  // Closed fist or active point-grabbing on the rotating hand acts as a clutch to freeze angle
  if (rotatingHand.gesture === 'fist' || rotatingHand.grabbedPointId !== null) {
    return {
      ...prev,
      prevCursor: null,
      active: false,
      rotatingHandIndex: rotatingHand.handIndex,
      dualHandPinchRotate: false,
    };
  }

  const cursor = rotatingHand.cursor;
  if (!prev.prevCursor || prev.rotatingHandIndex !== rotatingHand.handIndex) {
    return {
      ...prev,
      prevCursor: { x: cursor.x, y: cursor.y },
      active: true,
      rotatingHandIndex: rotatingHand.handIndex,
      dualHandPinchRotate,
    };
  }

  const dx = cursor.x - prev.prevCursor.x;
  const dy = cursor.y - prev.prevCursor.y;
  const moveMag = Math.hypot(dx, dy);

  if (moveMag < 1e-4) {
    return {
      ...prev,
      active: true,
      rotatingHandIndex: rotatingHand.handIndex,
      dualHandPinchRotate,
    };
  }

  const sensX = params.sensitivityX ?? Math.PI * 2.4;
  const sensY = params.sensitivityY ?? Math.PI * 1.25;

  const nextAzimuth = prev.azimuth - dx * sensX;
  const nextPolar = Math.max(
    MIN_3D_POLAR,
    Math.min(MAX_3D_POLAR, prev.polar - dy * sensY)
  );

  return {
    azimuth: nextAzimuth,
    polar: nextPolar,
    prevCursor: { x: cursor.x, y: cursor.y },
    active: true,
    rotatingHandIndex: rotatingHand.handIndex,
    dualHandPinchRotate,
  };
}

export function createVirtualTwoHandsLandmarks(
  pointerX: number,
  pointerY: number,
  isPinching: boolean
): [Landmark[], Landmark[]] {
  const halfSpan = Math.max(0.06, Math.min(0.42, Math.abs(pointerX - 0.5)));
  const clampedY = clampNormalized(pointerY, 0.12);
  const rightHand = createVirtualHandLandmarks(0.5 + halfSpan, clampedY, isPinching);
  const leftHand = createVirtualHandLandmarks(0.5 - halfSpan, clampedY, isPinching);
  return [leftHand, rightHand];
}

export function createVirtualPinchRotateHandsLandmarks(
  rotateHandX: number,
  rotateHandY: number,
  pinchAnchorX = 0.24,
  pinchAnchorY = 0.56,
  rightIsPinching = false
): [Landmark[], Landmark[]] {
  const leftPinchingHand = createVirtualHandLandmarks(
    clampNormalized(pinchAnchorX, 0.08),
    clampNormalized(pinchAnchorY, 0.12),
    true
  );
  const rightRotatingHand = createVirtualHandLandmarks(
    clampNormalized(rotateHandX, 0.04),
    clampNormalized(rotateHandY, 0.06),
    rightIsPinching
  );
  return [leftPinchingHand, rightRotatingHand];
}

export function getGestureLabelFr(
  gesture: GestureType,
  isGrabbing: boolean,
  isTwoHandZoom = false,
  fieldMode: FieldBehaviorMode = 'pinch',
  isHandRotating3D = false,
  isDualHandPinchRotate = false
): string {
  if (isTwoHandZoom) return 'Pincement à 2 mains · Zoom de la zone';
  if (isHandRotating3D) {
    if (gesture === 'fist') return 'Poing fermé · Rotation 3D figée';
    if (isDualHandPinchRotate) {
      return '1 main pince · L’autre main fait pivoter la scène 3D';
    }
    return 'Rotation 3D par la main · Poing fermé pour figer';
  }
  if (fieldMode === 'repel') return 'Champ réactif · Répulsion par la main';
  if (fieldMode === 'attract') return 'Champ réactif · Attraction vers la main';
  if (fieldMode === 'swirl') return 'Champ réactif · Vortex gestuel';
  if (isGrabbing) return 'Pincement · Déplacement du point';
  switch (gesture) {
    case 'pinch':
      return 'Pincement détecté';
    case 'open_palm':
      return 'Main ouverte · Survol libre';
    case 'fist':
      return 'Poing fermé · Relâchement';
    case 'hover':
      return 'Pointage · Positionnement du curseur';
    case 'idle':
    default:
      return 'Aucune main détectée';
  }
}
