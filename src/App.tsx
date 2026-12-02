import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { GestureStage, type ViewMode } from './components/GestureStage';
import { ControlDeck } from './components/ControlDeck';
import { GestureGuide } from './components/GestureGuide';
import type { StageTelemetry } from './components/CanvasStage2D';
import {
  createHandLandmarker,
  type HandLandmarker,
} from './services/mediapipeHands';
import {
  DEFAULT_VIEWPORT,
  MIN_PINCH_THRESHOLD_NORM,
  type ViewportTransform,
} from './utils/handGeometry';
import {
  IDLE_MOVEMENT,
  type DynamicGestureDemoType,
  type MovementEventLogEntry,
  type VirtualPoseType,
} from './utils/handMovements';

const PINCH_THRESHOLD_NORM = MIN_PINCH_THRESHOLD_NORM;
const SMOOTHING_ALPHA = 0.38;
const CAPTURE_RADIUS_PX = 52;
const VIDEO_OPACITY = 0.48;
const SHOW_SKELETON = true;
const SHOW_GRID = true;
const MAX_HISTORY_ITEMS = 30;

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [handRotate3D, setHandRotate3D] = useState(true);

  // Camera & MediaPipe state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  // Virtual hand & pose/dynamic simulation state
  const [virtualHandActive, setVirtualHandActive] = useState(true);
  const [virtualTwoHandsActive, setVirtualTwoHandsActive] = useState(false);
  const [autoDemoActive, setAutoDemoActive] = useState(false);
  const [virtualPose, setVirtualPose] = useState<VirtualPoseType>('open_palm');
  const [dynamicDemo, setDynamicDemo] = useState<{
    type: DynamicGestureDemoType;
    nonce: number;
  } | null>(null);

  // Stage viewport zoom/pan, live telemetry, and chronological movement log
  const [viewport, setViewport] = useState<ViewportTransform>(DEFAULT_VIEWPORT);
  const [, setStageSize] = useState({ width: 960, height: 600 });
  const [movementHistory, setMovementHistory] = useState<MovementEventLogEntry[]>([]);
  const [telemetry, setTelemetry] = useState<StageTelemetry>({
    hands: [],
    fps: 0,
    twoHandZoomActive: false,
    zoomScale: 1,
    movement: IDLE_MOVEMENT,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraLoading(false);
  }, []);

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Votre navigateur ne prend pas en charge l’accès à la caméra (getUserMedia indisponible).'
        );
        return;
      }

      setCameraError(null);
      setCameraLoading(true);
      setAutoDemoActive(false);

      try {
        if (streamRef.current) {
          for (const track of streamRef.current.getTracks()) {
            track.stop();
          }
          streamRef.current = null;
        }

        if (!landmarkerRef.current) {
          landmarkerRef.current = await createHandLandmarker();
        }

        const targetDeviceId = deviceIdOverride ?? selectedDeviceId;
        const videoConstraints: MediaTrackConstraints = targetDeviceId
          ? { deviceId: { exact: targetDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const devices = await navigator.mediaDevices.enumerateDevices();
        const cameras = devices.filter((d) => d.kind === 'videoinput');
        setVideoDevices(cameras);
        const activeTrackDeviceId = stream.getVideoTracks()[0]?.getSettings().deviceId;
        if (activeTrackDeviceId) {
          setSelectedDeviceId(activeTrackDeviceId);
        }

        setVirtualHandActive(false);
        setCameraActive(true);
      } catch (err) {
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'L’autorisation d’accès à la caméra a été refusée. Autorisez la caméra ou utilisez le simulateur virtuel.'
            : err instanceof DOMException && err.name === 'NotFoundError'
              ? 'Aucune caméra détectée sur cet appareil. Utilisez le simulateur de gestes virtuels.'
              : 'Impossible d’initialiser la caméra ou MediaPipe sur cet appareil.';
        setCameraError(message);
        stopCamera();
      } finally {
        setCameraLoading(false);
      }
    },
    [selectedDeviceId, stopCamera]
  );

  const handleToggleCamera = useCallback(() => {
    if (cameraActive) {
      stopCamera();
    } else {
      void startCamera();
    }
  }, [cameraActive, startCamera, stopCamera]);

  const handleSelectDevice = useCallback(
    (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (cameraActive) {
        void startCamera(deviceId);
      }
    },
    [cameraActive, startCamera]
  );

  const handleToggleVirtualHand = useCallback(() => {
    setVirtualHandActive((prev) => {
      const next = !prev || virtualTwoHandsActive;
      if (next && cameraActive) {
        stopCamera();
      }
      if (!next) {
        setAutoDemoActive(false);
      }
      setVirtualTwoHandsActive(false);
      return next;
    });
  }, [cameraActive, stopCamera, virtualTwoHandsActive]);

  const handleToggleVirtualTwoHands = useCallback(() => {
    setVirtualTwoHandsActive((prev) => {
      const next = !prev;
      if (next) {
        if (cameraActive) stopCamera();
        setVirtualHandActive(true);
      }
      return next;
    });
  }, [cameraActive, stopCamera]);

  const handleToggleAutoDemo = useCallback(() => {
    setAutoDemoActive((prev) => {
      const next = !prev;
      if (next) {
        if (cameraActive) stopCamera();
        setVirtualHandActive(true);
        setVirtualTwoHandsActive(false);
      }
      return next;
    });
  }, [cameraActive, stopCamera]);

  const handleSelectVirtualPose = useCallback(
    (pose: VirtualPoseType) => {
      if (cameraActive) stopCamera();
      setAutoDemoActive(false);
      setVirtualTwoHandsActive(false);
      setVirtualHandActive(true);
      setVirtualPose(pose);
    },
    [cameraActive, stopCamera]
  );

  const handleTriggerDynamicDemo = useCallback(
    (type: DynamicGestureDemoType) => {
      if (cameraActive) stopCamera();
      setAutoDemoActive(false);
      setVirtualTwoHandsActive(false);
      setVirtualHandActive(true);
      setDynamicDemo((prev) => ({ type, nonce: (prev?.nonce ?? 0) + 1 }));
    },
    [cameraActive, stopCamera]
  );

  const handleMovementEvent = useCallback((event: MovementEventLogEntry) => {
    setMovementHistory((prev) => [event, ...prev].slice(0, MAX_HISTORY_ITEMS));
  }, []);

  const handleClearHistory = useCallback(() => {
    setMovementHistory([]);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, [stopCamera]);

  return (
    <div className="min-h-screen holo-backdrop text-slate-100 flex flex-col">
      <TopBar
        cameraActive={cameraActive}
        cameraLoading={cameraLoading}
        onToggleCamera={handleToggleCamera}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 space-y-6">
        {/* Compact Workspace Intro */}
        <div className="flex flex-col gap-1.5 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-wide text-cyan-100 [text-wrap:balance]">
              Système de reconnaissance des mouvements de la main
            </h1>
            <p className="mt-0.5 text-sm text-slate-400 max-w-2xl">
              Détecte et identifie en direct chaque posture et trajectoire effectuée devant la caméra ou via le simulateur gestuel à 21 repères.
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs text-cyan-400/80 whitespace-nowrap shrink-0">
            <span>21 repères MediaPipe</span>
            <span aria-hidden="true">·</span>
            <div className="inline-flex items-center gap-1" role="group" aria-label="Projection 2D ou 3D">
              <span>Projection</span>
              <button
                type="button"
                data-testid="intro-view-2d"
                onClick={() => setViewMode('2d')}
                aria-pressed={viewMode === '2d'}
                className={`rounded px-1.5 py-0.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  viewMode === '2d'
                    ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                    : 'text-cyan-400/80 hover:text-cyan-200 hover:bg-cyan-500/10 border border-transparent'
                }`}
              >
                2D
              </button>
              <span aria-hidden="true">/</span>
              <button
                type="button"
                data-testid="intro-view-3d"
                onClick={() => setViewMode('3d')}
                aria-pressed={viewMode === '3d'}
                className={`rounded px-1.5 py-0.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  viewMode === '3d'
                    ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                    : 'text-cyan-400/80 hover:text-cyan-200 hover:bg-cyan-500/10 border border-transparent'
                }`}
              >
                3D
              </button>
            </div>
            <span aria-hidden="true">·</span>
            <span>Journal temps réel</span>
          </div>
        </div>

        {/* Asymmetric Split Console: Hand Stage + Movement Diagnostic Deck */}
        <div className="flex flex-col lg:flex-row items-stretch gap-5">
          <GestureStage
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            viewport={viewport}
            onViewportChange={setViewport}
            showGrid={SHOW_GRID}
            showSkeleton={SHOW_SKELETON}
            handRotate3D={handRotate3D}
            onToggleHandRotate3D={() => setHandRotate3D((v) => !v)}
            pinchThresholdNorm={PINCH_THRESHOLD_NORM}
            smoothingAlpha={SMOOTHING_ALPHA}
            captureRadiusPx={CAPTURE_RADIUS_PX}
            videoOpacity={VIDEO_OPACITY}
            cameraActive={cameraActive}
            virtualHandActive={virtualHandActive}
            virtualTwoHandsActive={virtualTwoHandsActive}
            autoDemoActive={autoDemoActive}
            virtualPose={virtualPose}
            dynamicDemo={dynamicDemo}
            videoRef={videoRef}
            landmarkerRef={landmarkerRef}
            onStageResize={setStageSize}
            onTelemetryUpdate={setTelemetry}
            onMovementEvent={handleMovementEvent}
            telemetry={telemetry}
          />

          <ControlDeck
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            cameraActive={cameraActive}
            cameraLoading={cameraLoading}
            cameraError={cameraError}
            videoDevices={videoDevices}
            selectedDeviceId={selectedDeviceId}
            onSelectDevice={handleSelectDevice}
            onToggleCamera={handleToggleCamera}
            virtualHandActive={virtualHandActive}
            onToggleVirtualHand={handleToggleVirtualHand}
            virtualTwoHandsActive={virtualTwoHandsActive}
            onToggleVirtualTwoHands={handleToggleVirtualTwoHands}
            autoDemoActive={autoDemoActive}
            onToggleAutoDemo={handleToggleAutoDemo}
            virtualPose={virtualPose}
            onSelectVirtualPose={handleSelectVirtualPose}
            onTriggerDynamicDemo={handleTriggerDynamicDemo}
            movement={telemetry.movement}
            history={movementHistory}
            onClearHistory={handleClearHistory}
          />
        </div>

        <GestureGuide />
      </main>
    </div>
  );
}
