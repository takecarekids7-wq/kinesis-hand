import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Layers, Minus, Orbit, Plus, RotateCcw } from 'lucide-react';
import {
  DEFAULT_VIEWPORT,
  zoomViewportAtFocalPoint,
  type ViewportTransform,
} from '../utils/handGeometry';
import type {
  DynamicGestureDemoType,
  MovementEventLogEntry,
  VirtualPoseType,
} from '../utils/handMovements';
import type { HandLandmarker } from '../services/mediapipeHands';
import { CanvasStage2D, type StageTelemetry } from './CanvasStage2D';
import { HologramStage3D } from './HologramStage3D';

export type ViewMode = '2d' | '3d';

interface GestureStageProps {
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  viewport: ViewportTransform;
  onViewportChange: (next: ViewportTransform) => void;
  showGrid: boolean;
  showSkeleton: boolean;
  handRotate3D: boolean;
  onToggleHandRotate3D: () => void;
  pinchThresholdNorm: number;
  smoothingAlpha: number;
  captureRadiusPx: number;
  videoOpacity: number;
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
  telemetry: StageTelemetry;
}

const CATEGORY_LABELS: Record<string, string> = {
  pose: 'Posture statique',
  dynamique: 'Mouvement dynamique',
  bimanuel: 'Geste à 2 mains',
  attente: 'Veille',
};

export function GestureStage({
  viewMode,
  onChangeViewMode,
  viewport,
  onViewportChange,
  showGrid,
  showSkeleton,
  handRotate3D,
  onToggleHandRotate3D,
  pinchThresholdNorm,
  smoothingAlpha,
  captureRadiusPx,
  videoOpacity,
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
  telemetry,
}: GestureStageProps) {
  const [resetSignal, setResetSignal] = useState(0);
  const [clickPulse, setClickPulse] = useState<{ id: number; x: number; y: number } | null>(null);
  const [pinchClickCount, setPinchClickCount] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const clickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  const handlePinchClick = useCallback(
    (cursor: { x: number; y: number }, triggerDomClick: boolean) => {
      const pulseId = Date.now() + Math.random();
      setClickPulse({ id: pulseId, x: cursor.x, y: cursor.y });
      setPinchClickCount((c) => c + 1);

      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
      clickTimerRef.current = window.setTimeout(() => {
        setClickPulse(null);
      }, 460);

      if (triggerDomClick && stageRef.current) {
        const rect = stageRef.current.getBoundingClientRect();
        const clientX = rect.left + cursor.x * rect.width;
        const clientY = rect.top + cursor.y * rect.height;
        const hitEls = document.elementsFromPoint(clientX, clientY);
        for (const el of hitEls) {
          const btn = el.closest('button') as HTMLButtonElement | null;
          if (btn && !btn.disabled) {
            btn.click();
            break;
          }
        }
      }
    },
    []
  );

  const handleZoomStep = (delta: number) => {
    const nextViewport = zoomViewportAtFocalPoint(
      viewport,
      viewport.scale + delta,
      { x: 0.5, y: 0.5 }
    );
    onViewportChange(nextViewport);
  };

  const handleResetZoom = () => {
    onViewportChange(DEFAULT_VIEWPORT);
    if (viewMode === '3d') {
      setResetSignal((n) => n + 1);
    }
  };

  const primaryHand = telemetry.hands[0] ?? null;
  const movement = telemetry.movement;
  const isDynamic = movement.category === 'dynamique' || movement.category === 'bimanuel';

  const statusMode = cameraActive
    ? 'Caméra active'
    : virtualHandActive || autoDemoActive
      ? 'Main virtuelle'
      : 'Capteur en veille';
  const statusGlyph = cameraActive || virtualHandActive || autoDemoActive ? '●' : '○';
  const statusColor = cameraActive
    ? 'text-emerald-400'
    : virtualHandActive || autoDemoActive
      ? 'text-cyan-400'
      : 'text-slate-400';

  const displayZoomPct = Math.round(viewport.scale * 100);

  return (
    <div
      id="stage"
      ref={stageRef}
      data-zoom={displayZoomPct}
      data-view-mode={viewMode}
      data-movement-id={movement.id}
      data-pinch-clicks={pinchClickCount}
      className="relative flex-1 min-h-[440px] lg:h-[676px] rounded-xl holo-surface overflow-hidden select-none"
    >
      {/* Corner Alignment Reticles */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-2 top-2 z-30 h-4 w-4 border-l-2 border-t-2 border-cyan-400/60"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-2 z-30 h-4 w-4 border-r-2 border-t-2 border-cyan-400/60"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 left-2 z-30 h-4 w-4 border-b-2 border-l-2 border-cyan-400/60"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 right-2 z-30 h-4 w-4 border-b-2 border-r-2 border-cyan-400/60"
      />

      {/* Mirrored live camera video layer */}
      <video
        ref={videoRef}
        playsInline
        muted
        aria-hidden="true"
        style={{ opacity: cameraActive && viewMode === '2d' ? videoOpacity : 0 }}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover -scale-x-100 transition-opacity duration-200"
      />

      {viewMode === '2d' ? (
        <CanvasStage2D
          viewport={viewport}
          onViewportChange={onViewportChange}
          showGrid={showGrid}
          showSkeleton={showSkeleton}
          pinchThresholdNorm={pinchThresholdNorm}
          smoothingAlpha={smoothingAlpha}
          captureRadiusPx={captureRadiusPx}
          cameraActive={cameraActive}
          virtualHandActive={virtualHandActive}
          virtualTwoHandsActive={virtualTwoHandsActive}
          autoDemoActive={autoDemoActive}
          virtualPose={virtualPose}
          dynamicDemo={dynamicDemo}
          videoRef={videoRef}
          landmarkerRef={landmarkerRef}
          onStageResize={onStageResize}
          onTelemetryUpdate={onTelemetryUpdate}
          onMovementEvent={onMovementEvent}
          onPinchClick={handlePinchClick}
        />
      ) : (
        <HologramStage3D
          viewport={viewport}
          onViewportChange={onViewportChange}
          showGrid={showGrid}
          showSkeleton={showSkeleton}
          handRotate3D={handRotate3D}
          pinchThresholdNorm={pinchThresholdNorm}
          smoothingAlpha={smoothingAlpha}
          captureRadiusPx={captureRadiusPx}
          cameraActive={cameraActive}
          virtualHandActive={virtualHandActive}
          virtualTwoHandsActive={virtualTwoHandsActive}
          autoDemoActive={autoDemoActive}
          virtualPose={virtualPose}
          dynamicDemo={dynamicDemo}
          videoRef={videoRef}
          landmarkerRef={landmarkerRef}
          onStageResize={onStageResize}
          onTelemetryUpdate={onTelemetryUpdate}
          onMovementEvent={onMovementEvent}
          onPinchClick={handlePinchClick}
          resetSignal={resetSignal}
        />
      )}

      {clickPulse && (
        <div
          key={clickPulse.id}
          data-testid="pinch-click-ripple"
          aria-hidden="true"
          style={{
            left: `${clickPulse.x * 100}%`,
            top: `${clickPulse.y * 100}%`,
          }}
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
        >
          <span className="block h-11 w-11 rounded-full border-2 border-amber-400/90 bg-cyan-400/15 animate-ping" />
          <span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.9)]" />
        </div>
      )}

      {/* Top-Left Live Movement Recognition Banner */}
      <div className="pointer-events-none absolute left-4 top-4 z-20 max-w-[340px] rounded-lg holo-hud-box px-3.5 py-2.5 space-y-1">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className={statusColor} aria-hidden="true">
            {statusGlyph}
          </span>
          <span className="text-cyan-100 font-medium">{statusMode}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-300">
            {CATEGORY_LABELS[movement.category] ?? movement.category}
          </span>
        </div>

        <div
          data-testid="stage-movement-badge"
          className={`font-display text-lg font-semibold tracking-wide leading-tight ${
            movement.id === 'idle'
              ? 'text-slate-400'
              : isDynamic
                ? 'text-amber-300'
                : 'text-cyan-200'
          }`}
        >
          {movement.label}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-300">
          <span>
            {movement.id === 'idle' ? '—' : `${movement.confidence}% confiance`}
          </span>
          <span aria-hidden="true">·</span>
          <span>{movement.extendedCount}/5 doigts</span>
          {movement.velocityPxPerSec > 40 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">{movement.velocityPxPerSec} px/s</span>
            </>
          )}
        </div>
      </div>

      {/* Top-Right View Switcher + Hand Rotation + Zoom Controls */}
      <div className="absolute right-4 top-4 z-30 flex flex-wrap items-center justify-end gap-2">
        {viewMode === '3d' && (
          <button
            type="button"
            onClick={onToggleHandRotate3D}
            aria-pressed={handRotate3D}
            data-testid="hand-rotate-3d-toggle"
            title="Activer ou désactiver la rotation de la scène 3D par la main"
            className={`inline-flex items-center gap-1.5 rounded-lg holo-hud-box px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              handRotate3D
                ? 'border-amber-400/60 text-amber-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Orbit className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Rotation 3D : {handRotate3D ? 'Oui' : 'Non'}</span>
          </button>
        )}

        <div
          role="group"
          aria-label="Mode de visualisation"
          className="flex items-center gap-0.5 rounded-lg holo-hud-box p-1"
        >
          <button
            type="button"
            onClick={() => onChangeViewMode('2d')}
            aria-pressed={viewMode === '2d'}
            data-testid="view-mode-2d"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              viewMode === '2d'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Vue 2D</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('3d')}
            aria-pressed={viewMode === '3d'}
            data-testid="view-mode-3d"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              viewMode === '3d'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
            }`}
          >
            <Box className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Vue 3D</span>
          </button>
        </div>

        <div
          role="group"
          aria-label="Contrôles de zoom"
          className="flex items-center gap-1 rounded-lg holo-hud-box p-1"
        >
          <button
            type="button"
            onClick={() => handleZoomStep(-0.25)}
            aria-label="Dézoomer"
            title="Dézoomer"
            className="rounded p-1.5 text-slate-300 hover:bg-cyan-500/15 hover:text-cyan-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleResetZoom}
            data-testid="zoom-level"
            aria-label="Réinitialiser le zoom à 100 %"
            title="Réinitialiser la vue (100 %)"
            className="min-w-[54px] rounded px-2 py-1 font-mono text-xs font-medium tabular-nums text-cyan-100 hover:bg-cyan-500/15 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {displayZoomPct} %
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep(0.25)}
            aria-label="Zoomer"
            title="Zoomer"
            className="rounded p-1.5 text-slate-300 hover:bg-cyan-500/15 hover:text-cyan-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {(displayZoomPct !== 100 || viewMode === '3d') && (
            <button
              type="button"
              onClick={handleResetZoom}
              aria-label="Recentrer la vue"
              title="Recentrer la vue"
              className="rounded p-1.5 text-cyan-300 hover:bg-cyan-500/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom-Left Live Coordinate & Kinematics Readout */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-20 flex items-center gap-3 rounded-lg holo-hud-box px-3 py-1.5 font-mono text-xs tabular-nums text-cyan-100">
        <span>X {primaryHand ? primaryHand.cursor.x.toFixed(3) : '—'}</span>
        <span className="text-cyan-800" aria-hidden="true">·</span>
        <span>Y {primaryHand ? primaryHand.cursor.y.toFixed(3) : '—'}</span>
        <span className="text-cyan-800" aria-hidden="true">·</span>
        <span className="text-cyan-300">
          {primaryHand ? `${primaryHand.pinchDistanceNorm.toFixed(2)} pinc.` : '—'}
        </span>
        {pinchClickCount > 0 && (
          <>
            <span className="text-cyan-800" aria-hidden="true">·</span>
            <span
              data-testid="pinch-click-counter"
              className={clickPulse ? 'text-amber-300 font-semibold' : 'text-cyan-300'}
            >
              {clickPulse ? 'Clic !' : `${pinchClickCount} clic${pinchClickCount > 1 ? 's' : ''}`}
            </span>
          </>
        )}
        <span className="hidden sm:inline text-cyan-800" aria-hidden="true">·</span>
        <span className="hidden sm:inline text-slate-400">{telemetry.fps} IPS</span>
      </div>
    </div>
  );
}
