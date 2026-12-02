import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  DEFAULT_PINCH_CLICK_STATE,
  INACTIVE_TWO_HAND_ZOOM,
  clampNormalized,
  computePinchMetrics,
  createVirtualTwoHandsLandmarks,
  detectPinchClickEdge,
  stepHandInteraction,
  stepTwoHandZoom,
  zoomViewportAtFocalPoint,
  type HandTrackingState,
  type PinchClickDetectorState,
  type TwoHandZoomState,
  type ViewportTransform,
} from '../utils/handGeometry';
import {
  createInitialMovementTrackerState,
  createVirtualPoseLandmarks,
  stepMovementTracker,
  type DetectedMovement,
  type DynamicGestureDemoType,
  type MovementEventLogEntry,
  type VirtualPoseType,
} from '../utils/handMovements';
import { renderGestureStage } from '../utils/canvasRenderer';
import type { HandLandmarker } from '../services/mediapipeHands';

export interface StageTelemetry {
  hands: HandTrackingState[];
  fps: number;
  twoHandZoomActive: boolean;
  zoomScale: number;
  movement: DetectedMovement;
  handRotateActive?: boolean;
  dualHandPinchRotate?: boolean;
  rotatingHandIndex?: number | null;
  azimuthDeg?: number;
  polarDeg?: number;
}

interface CanvasStage2DProps {
  viewport: ViewportTransform;
  onViewportChange: (next: ViewportTransform) => void;
  showGrid: boolean;
  showSkeleton: boolean;
  pinchThresholdNorm: number;
  smoothingAlpha: number;
  captureRadiusPx: number;
  cameraActive: boolean;
  virtualHandActive: boolean;
  virtualTwoHandsActive: boolean;
  autoDemoActive: boolean;
  virtualPose: VirtualPoseType;
  dynamicDemo: { type: DynamicGestureDemoType; nonce: number } | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  landmarkerRef: React.RefObject<HandLandmarker | null>;
  onStageResize: (size: { width: number; height: number }) => void;
  onTelemetryUpdate: (telemetry: StageTelemetry) => void;
  onMovementEvent: (event: MovementEventLogEntry) => void;
  onPinchClick?: (cursor: { x: number; y: number }, triggerDomClick: boolean) => void;
}

export function CanvasStage2D({
  viewport,
  onViewportChange,
  showGrid,
  showSkeleton,
  pinchThresholdNorm,
  smoothingAlpha,
  captureRadiusPx,
  cameraActive,
  virtualHandActive,
  virtualTwoHandsActive,
  autoDemoActive,
  virtualPose,
  dynamicDemo,
  videoRef,
  landmarkerRef,
  onStageResize,
  onTelemetryUpdate,
  onMovementEvent,
  onPinchClick,
}: CanvasStage2DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const onTelemetryUpdateRef = useRef(onTelemetryUpdate);
  onTelemetryUpdateRef.current = onTelemetryUpdate;
  const onMovementEventRef = useRef(onMovementEvent);
  onMovementEventRef.current = onMovementEvent;
  const onStageResizeRef = useRef(onStageResize);
  onStageResizeRef.current = onStageResize;
  const onPinchClickRef = useRef(onPinchClick);
  onPinchClickRef.current = onPinchClick;

  const settingsRef = useRef({
    showGrid,
    showSkeleton,
    pinchThresholdNorm,
    smoothingAlpha,
    captureRadiusPx,
  });
  settingsRef.current = {
    showGrid,
    showSkeleton,
    pinchThresholdNorm,
    smoothingAlpha,
    captureRadiusPx,
  };

  const modeRef = useRef({
    cameraActive,
    virtualHandActive,
    virtualTwoHandsActive,
    autoDemoActive,
    virtualPose,
  });
  modeRef.current = {
    cameraActive,
    virtualHandActive,
    virtualTwoHandsActive,
    autoDemoActive,
    virtualPose,
  };

  const activeDynamicRef = useRef<{
    type: DynamicGestureDemoType;
    startMs: number;
  } | null>(null);

  useEffect(() => {
    if (dynamicDemo) {
      activeDynamicRef.current = {
        type: dynamicDemo.type,
        startMs: performance.now(),
      };
    }
  }, [dynamicDemo]);

  const handStatesRef = useRef<HandTrackingState[]>([]);
  const twoHandZoomRef = useRef<TwoHandZoomState>({ ...INACTIVE_TWO_HAND_ZOOM });
  const pinchClickStateRef = useRef<PinchClickDetectorState>({ ...DEFAULT_PINCH_CLICK_STATE });
  const trackerRef = useRef(createInitialMovementTrackerState());
  const virtualPointerRef = useRef({ x: 0.52, y: 0.52, isPinching: false });
  const stageSizeRef = useRef({ width: 960, height: 600 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const width = Math.max(320, Math.round(canvas.clientWidth));
      const height = Math.max(320, Math.round(canvas.clientHeight));
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      stageSizeRef.current = { width, height };
      onStageResizeRef.current({ width, height });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastVideoTime = -1;
    let frameCount = 0;
    let fpsClock = performance.now();
    let currentFps = 0;
    let lastTelemetryEmit = 0;
    const demoStart = performance.now();

    const processHandsAndMovement = (
      rawHands: Array<{
        landmarks: Array<{ x: number; y: number; z?: number }>;
        handedness: 'Left' | 'Right' | 'Virtual';
      }>,
      mirrorX: boolean,
      now: number,
      alphaOverride?: number
    ) => {
      const { width, height } = stageSizeRef.current;
      const cfg = settingsRef.current;
      const alpha = alphaOverride ?? cfg.smoothingAlpha;
      let currentViewport = viewportRef.current;

      let bothPinching = false;
      if (rawHands.length >= 2) {
        const m0 = computePinchMetrics(rawHands[0].landmarks, width, height, cfg.pinchThresholdNorm, mirrorX);
        const m1 = computePinchMetrics(rawHands[1].landmarks, width, height, cfg.pinchThresholdNorm, mirrorX);
        bothPinching = m0.isPinching && m1.isPinching;
      }

      const nextHands: HandTrackingState[] = [];
      for (let i = 0; i < rawHands.length; i++) {
        const prev = handStatesRef.current[i] ?? null;
        const step = stepHandInteraction(
          [],
          prev,
          rawHands[i].landmarks,
          i,
          rawHands[i].handedness,
          {
            width,
            height,
            pinchThresholdNorm: cfg.pinchThresholdNorm,
            smoothingAlpha: alpha,
            captureRadiusPx: cfg.captureRadiusPx,
            mirrorX,
            viewport: currentViewport,
            disablePointGrab: true,
          }
        );
        nextHands.push(step.handState);
      }

      const zoomStep = stepTwoHandZoom(
        nextHands,
        twoHandZoomRef.current,
        currentViewport,
        width,
        height
      );
      twoHandZoomRef.current = zoomStep.zoomState;
      currentViewport = zoomStep.viewport;

      // Rising-edge pinch click detection
      const pinchCandidate = !zoomStep.zoomState.active
        ? (nextHands.find((h) => h.isPinching) ?? nextHands[0] ?? null)
        : null;
      const clickEdge = detectPinchClickEdge(
        Boolean(pinchCandidate?.isPinching),
        pinchClickStateRef.current,
        now
      );
      pinchClickStateRef.current = clickEdge.nextState;
      if (clickEdge.clicked && pinchCandidate) {
        onPinchClickRef.current?.(
          pinchCandidate.cursor,
          modeRef.current.cameraActive || modeRef.current.autoDemoActive
        );
      }

      // Movement recognition & history log emission
      const tracked = stepMovementTracker(trackerRef.current, nextHands, {
        width,
        height,
        nowMs: now,
        pinchThresholdNorm: cfg.pinchThresholdNorm,
        twoHandZoomActive: zoomStep.zoomState.active,
        zoomScale: currentViewport.scale,
        pinchClicked: clickEdge.clicked,
      });
      trackerRef.current = tracked.nextState;
      if (tracked.newEvent) {
        onMovementEventRef.current(tracked.newEvent);
      }

      handStatesRef.current = nextHands;

      if (
        currentViewport.scale !== viewportRef.current.scale ||
        currentViewport.panX !== viewportRef.current.panX ||
        currentViewport.panY !== viewportRef.current.panY
      ) {
        viewportRef.current = currentViewport;
        onViewportChangeRef.current(currentViewport);
      }

      return { nextHands, currentViewport, movement: tracked.movement };
    };

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const { width, height } = stageSizeRef.current;
      const cfg = settingsRef.current;
      const {
        cameraActive: camOn,
        virtualHandActive: virtOn,
        virtualTwoHandsActive: twoHandsOn,
        autoDemoActive: demoOn,
        virtualPose: pose,
      } = modeRef.current;

      frameCount++;
      if (now - fpsClock >= 500) {
        currentFps = Math.round((frameCount * 1000) / (now - fpsClock));
        frameCount = 0;
        fpsClock = now;
      }

      let nextHands: HandTrackingState[] = [];
      let currentViewport = viewportRef.current;
      let movement = trackerRef.current.current;

      const video = videoRef.current;
      const landmarker = landmarkerRef.current;
      if (camOn && video && landmarker && video.readyState >= 2) {
        if (video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          const result = landmarker.detectForVideo(video, now);
          const detected = result.landmarks ?? [];
          const rawHands = detected.map((landmarks, i) => {
            const rawHandedness = result.handedness?.[i]?.[0]?.categoryName;
            const handedness: 'Left' | 'Right' =
              rawHandedness === 'Left' || rawHandedness === 'Right'
                ? rawHandedness
                : 'Right';
            return { landmarks, handedness };
          });

          const processed = processHandsAndMovement(rawHands, true, now);
          nextHands = processed.nextHands;
          currentViewport = processed.currentViewport;
          movement = processed.movement;
        } else {
          nextHands = handStatesRef.current;
          movement = trackerRef.current.current;
        }
      } else if (virtOn || demoOn || activeDynamicRef.current) {
        let targetX = virtualPointerRef.current.x;
        let targetY = virtualPointerRef.current.y;
        let activePose: VirtualPoseType = virtualPointerRef.current.isPinching ? 'pinch' : pose;
        let isTwoHands = twoHandsOn;
        let isPinching = virtualPointerRef.current.isPinching || activePose === 'pinch';

        const dyn = activeDynamicRef.current;
        if (dyn) {
          const elapsed = now - dyn.startMs;
          const duration = dyn.type === 'circle' || dyn.type === 'wave' ? 920 : 520;
          if (elapsed >= duration) {
            activeDynamicRef.current = null;
          } else {
            const p = elapsed / duration;
            isTwoHands = false;
            if (dyn.type === 'swipe_right') {
              activePose = 'open_palm';
              targetX = 0.24 + p * 0.56;
              targetY = 0.50;
            } else if (dyn.type === 'swipe_left') {
              activePose = 'open_palm';
              targetX = 0.80 - p * 0.56;
              targetY = 0.50;
            } else if (dyn.type === 'circle') {
              activePose = 'point';
              const ang = p * Math.PI * 2;
              targetX = 0.50 + Math.cos(ang) * 0.17;
              targetY = 0.50 + Math.sin(ang) * 0.21;
            } else if (dyn.type === 'wave') {
              activePose = 'open_palm';
              targetX = 0.50 + Math.sin(p * Math.PI * 4.5) * 0.16;
              targetY = 0.48;
            }
          }
        } else if (demoOn) {
          const t = ((now - demoStart) / 1000) % 10;
          if (t < 2.0) {
            activePose = 'open_palm';
            targetX = 0.5 + Math.sin(t * 6) * 0.14;
            targetY = 0.48;
          } else if (t < 4.0) {
            activePose = 'point';
            const a = ((t - 2.0) / 2.0) * Math.PI * 2;
            targetX = 0.5 + Math.cos(a) * 0.16;
            targetY = 0.5 + Math.sin(a) * 0.20;
          } else if (t < 6.0) {
            activePose = 'victory';
            targetX = 0.30 + ((t - 4.0) / 2.0) * 0.42;
            targetY = 0.50;
          } else if (t < 8.0) {
            activePose = 'fist';
            targetX = 0.52;
            targetY = 0.52;
          } else {
            activePose = 'thumbs_up';
            targetX = 0.52;
            targetY = 0.46;
          }
          isPinching = false;
        }

        const rawHands = isTwoHands
          ? (() => {
              const [leftLm, rightLm] = createVirtualTwoHandsLandmarks(
                targetX,
                targetY,
                isPinching
              );
              return [
                { landmarks: leftLm, handedness: 'Virtual' as const },
                { landmarks: rightLm, handedness: 'Virtual' as const },
              ];
            })()
          : [
              {
                landmarks: createVirtualPoseLandmarks(targetX, targetY, activePose),
                handedness: 'Virtual' as const,
              },
            ];

        const processed = processHandsAndMovement(
          rawHands,
          false,
          now,
          dyn || demoOn ? 0.65 : undefined
        );
        nextHands = processed.nextHands;
        currentViewport = processed.currentViewport;
        movement = processed.movement;
      } else {
        handStatesRef.current = [];
        twoHandZoomRef.current = { ...INACTIVE_TWO_HAND_ZOOM, initialScale: currentViewport.scale };
        const emptyTracked = stepMovementTracker(trackerRef.current, [], {
          width,
          height,
          nowMs: now,
        });
        trackerRef.current = emptyTracked.nextState;
        nextHands = [];
        movement = emptyTracked.movement;
      }

      if (ctx && canvas) {
        const dpr = window.devicePixelRatio || 1;
        ctx.save();
        ctx.scale(dpr, dpr);
        renderGestureStage(ctx, {
          width,
          height,
          hands: nextHands,
          motionTrail: trackerRef.current.samples,
          detectedMovement: movement,
          showGrid: cfg.showGrid,
          showSkeleton: cfg.showSkeleton,
          captureRadiusPx: cfg.captureRadiusPx,
          viewport: currentViewport,
          twoHandZoom: twoHandZoomRef.current,
        });
        ctx.restore();
      }

      if (now - lastTelemetryEmit > 80) {
        lastTelemetryEmit = now;
        onTelemetryUpdateRef.current({
          hands: nextHands,
          fps: currentFps,
          twoHandZoomActive: twoHandZoomRef.current.active,
          zoomScale: currentViewport.scale,
          movement,
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [landmarkerRef, videoRef]);

  const getNormalizedCoords = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = clampNormalized((e.clientX - rect.left) / Math.max(1, rect.width), 0.02);
    const y = clampNormalized((e.clientY - rect.top) / Math.max(1, rect.height), 0.02);
    return { x, y };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = getNormalizedCoords(e);

    if (virtualHandActive && !autoDemoActive) {
      virtualPointerRef.current = { x: pos.x, y: pos.y, isPinching: true };
      pinchClickStateRef.current = { wasPinching: true, lastClickAtMs: performance.now() };
    }
    onPinchClickRef.current?.(pos, false);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pos = getNormalizedCoords(e);
    if (virtualHandActive && !autoDemoActive) {
      virtualPointerRef.current.x = pos.x;
      virtualPointerRef.current.y = pos.y;
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    virtualPointerRef.current.isPinching = false;
  };

  const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const focal = {
      x: clampNormalized((e.clientX - rect.left) / rect.width, 0.02),
      y: clampNormalized((e.clientY - rect.top) / rect.height, 0.02),
    };
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextViewport = zoomViewportAtFocalPoint(
      viewportRef.current,
      viewportRef.current.scale * factor,
      focal
    );
    viewportRef.current = nextViewport;
    onViewportChange(nextViewport);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="gesture-stage"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      className="absolute inset-0 z-10 block h-full w-full cursor-crosshair touch-none"
    />
  );
}
