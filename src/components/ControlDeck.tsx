import {
  Activity,
  Box,
  Hand,
  History,
  Layers,
  Play,
  Square,
  Trash2,
  Video,
  ZoomIn,
} from 'lucide-react';
import {
  HAND_MOVEMENT_CATALOG,
  type DetectedMovement,
  type DynamicGestureDemoType,
  type MovementEventLogEntry,
  type VirtualPoseType,
} from '../utils/handMovements';
import type { ViewMode } from './GestureStage';

interface ControlDeckProps {
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;

  cameraActive: boolean;
  cameraLoading: boolean;
  cameraError: string | null;
  videoDevices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onToggleCamera: () => void;

  virtualHandActive: boolean;
  onToggleVirtualHand: () => void;
  virtualTwoHandsActive: boolean;
  onToggleVirtualTwoHands: () => void;
  autoDemoActive: boolean;
  onToggleAutoDemo: () => void;

  virtualPose: VirtualPoseType;
  onSelectVirtualPose: (pose: VirtualPoseType) => void;
  onTriggerDynamicDemo: (type: DynamicGestureDemoType) => void;

  movement: DetectedMovement;
  history: MovementEventLogEntry[];
  onClearHistory: () => void;
}

const FINGER_ITEMS: Array<{
  key: keyof DetectedMovement['fingerStates'];
  label: string;
}> = [
  { key: 'thumb', label: 'Pouce' },
  { key: 'index', label: 'Index' },
  { key: 'middle', label: 'Majeur' },
  { key: 'ring', label: 'Annul.' },
  { key: 'pinky', label: 'Auric.' },
];

const POSE_BUTTONS: Array<{ id: VirtualPoseType; label: string }> = [
  { id: 'open_palm', label: 'Ouverte' },
  { id: 'fist', label: 'Poing' },
  { id: 'pinch', label: 'Pincement' },
  { id: 'point', label: 'Pointage' },
  { id: 'victory', label: 'Signe V' },
  { id: 'thumbs_up', label: 'Pouce levé' },
];

const DYNAMIC_SIM_BUTTONS: Array<{ id: DynamicGestureDemoType; label: string }> = [
  { id: 'swipe_right', label: 'Balayage →' },
  { id: 'swipe_left', label: 'Balayage ←' },
  { id: 'circle', label: 'Cercle ↻' },
  { id: 'wave', label: 'Salutation' },
];

export function ControlDeck({
  viewMode,
  onChangeViewMode,
  cameraActive,
  cameraLoading,
  cameraError,
  videoDevices,
  selectedDeviceId,
  onSelectDevice,
  onToggleCamera,
  virtualHandActive,
  onToggleVirtualHand,
  virtualTwoHandsActive,
  onToggleVirtualTwoHands,
  autoDemoActive,
  onToggleAutoDemo,
  virtualPose,
  onSelectVirtualPose,
  onTriggerDynamicDemo,
  movement,
  history,
  onClearHistory,
}: ControlDeckProps) {
  const isDynamic = movement.category === 'dynamique' || movement.category === 'bimanuel';

  return (
    <aside
      aria-label="Moniteur de reconnaissance des mouvements"
      className="w-full lg:w-[404px] lg:h-[676px] shrink-0 rounded-xl holo-surface flex flex-col divide-y divide-cyan-500/15 overflow-y-auto"
    >
      {/* Section 1: Source de détection & Simulateur */}
      <section className="px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold tracking-wide text-cyan-100">
            Source &amp; Simulateur
          </h2>
          <div
            role="group"
            aria-label="Sélecteur 2D ou 3D"
            className="flex items-center gap-0.5 rounded-md bg-[#060C18] p-0.5 border border-cyan-500/25"
          >
            <button
              type="button"
              data-testid="deck-view-2d"
              onClick={() => onChangeViewMode('2d')}
              aria-pressed={viewMode === '2d'}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                viewMode === '2d'
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>2D</span>
            </button>
            <button
              type="button"
              data-testid="deck-view-3d"
              onClick={() => onChangeViewMode('3d')}
              aria-pressed={viewMode === '3d'}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                viewMode === '3d'
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Box className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>3D</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={onToggleCamera}
            disabled={cameraLoading}
            className={`col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-60 ${
              cameraActive
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/45 hover:bg-emerald-500/20'
                : 'bg-[#081224] text-cyan-100 border-cyan-500/35 hover:border-cyan-400/60 hover:bg-cyan-500/10'
            }`}
          >
            <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {cameraLoading ? 'Chargement...' : cameraActive ? 'Caméra ON' : 'Caméra'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleVirtualHand}
            aria-pressed={virtualHandActive && !virtualTwoHandsActive}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              virtualHandActive && !virtualTwoHandsActive
                ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200'
                : 'bg-[#060C18] border-cyan-950/80 text-slate-300 hover:border-cyan-500/40'
            }`}
          >
            <Hand className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>1 main</span>
          </button>

          <button
            type="button"
            onClick={onToggleVirtualTwoHands}
            aria-pressed={virtualHandActive && virtualTwoHandsActive}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              virtualHandActive && virtualTwoHandsActive
                ? 'bg-amber-500/15 border-amber-400/60 text-amber-200'
                : 'bg-[#060C18] border-cyan-950/80 text-slate-300 hover:border-cyan-500/40'
            }`}
          >
            <ZoomIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>2 mains</span>
          </button>
        </div>

        {/* Pose & Dynamic Movement Test Controls (for testing without webcam) */}
        <div className="space-y-1">
          <div className="grid grid-cols-3 gap-1">
            {POSE_BUTTONS.map((p) => {
              const active = !cameraActive && virtualHandActive && !virtualTwoHandsActive && virtualPose === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`sim-pose-${p.id}`}
                  onClick={() => onSelectVirtualPose(p.id)}
                  aria-pressed={active}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? 'border-cyan-400/65 bg-cyan-500/15 text-cyan-100'
                      : 'border-cyan-950/80 bg-[#060C18] text-slate-300 hover:border-cyan-500/40 hover:text-cyan-100'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-5 gap-1">
            {DYNAMIC_SIM_BUTTONS.map((d) => (
              <button
                key={d.id}
                type="button"
                data-testid={`sim-dyn-${d.id}`}
                onClick={() => onTriggerDynamicDemo(d.id)}
                className="rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-1 text-[10.5px] font-medium text-amber-200 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {d.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onToggleAutoDemo}
              aria-pressed={autoDemoActive}
              className={`inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10.5px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                autoDemoActive
                  ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                  : 'border-cyan-950/80 bg-[#060C18] text-slate-300 hover:border-cyan-500/40'
              }`}
            >
              {autoDemoActive ? (
                <Square className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              ) : (
                <Play className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              )}
              <span>{autoDemoActive ? 'Stop' : 'Auto'}</span>
            </button>
          </div>
        </div>

        {videoDevices.length > 1 && (
          <div className="space-y-1">
            <label htmlFor="camera-select" className="block text-xs font-medium text-slate-400">
              Périphérique vidéo
            </label>
            <select
              id="camera-select"
              value={selectedDeviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              className="w-full rounded-lg border border-cyan-500/30 bg-[#060C18] px-3 py-1.5 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {videoDevices.map((dev, idx) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label || `Caméra ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}

        {cameraError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-200 space-y-1"
          >
            <p className="font-medium text-rose-100">Caméra indisponible ou refusée</p>
            <p className="text-rose-200/90 leading-relaxed">{cameraError}</p>
          </div>
        )}
      </section>

      {/* Section 2: Mouvement actuellement détecté */}
      <section id="movement-readout" className="px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-cyan-100">
              Mouvement effectué
            </h2>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-cyan-400/85">
            {movement.id === 'idle' ? 'En attente' : `${movement.confidence}% confiance`}
          </span>
        </div>

        <div className="rounded-lg border border-cyan-500/25 bg-[#060C18] p-2.5 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <div
              data-testid="detected-movement-label"
              className={`font-display text-base font-semibold tracking-wide truncate ${
                movement.id === 'idle'
                  ? 'text-slate-400'
                  : isDynamic
                    ? 'text-amber-300'
                    : 'text-cyan-200'
              }`}
            >
              {movement.label}
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
              {movement.velocityPxPerSec} px/s
            </span>
          </div>

          <p className="text-xs text-slate-400 leading-snug">{movement.description}</p>

          {/* 5-Finger Extension Readout */}
          <div
            data-testid="finger-states-grid"
            className="grid grid-cols-5 gap-1 pt-0.5"
          >
            {FINGER_ITEMS.map((finger) => {
              const extended = movement.fingerStates[finger.key];
              return (
                <div
                  key={finger.key}
                  data-finger={finger.key}
                  data-extended={extended ? 'true' : 'false'}
                  className={`rounded border px-1 py-1 text-center font-mono text-[10px] transition-colors ${
                    extended
                      ? 'border-cyan-400/55 bg-cyan-500/15 text-cyan-100'
                      : 'border-slate-800 bg-[#080F1E] text-slate-500'
                  }`}
                >
                  <div className="truncate">{finger.label}</div>
                  <div className="text-[9px] tabular-nums">
                    {extended ? 'Levé' : 'Plié'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Répertoire des mouvements reconnus */}
      <section id="movement-catalog" className="px-3.5 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold tracking-wide text-cyan-100">
            Répertoire reconnu
          </h2>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {HAND_MOVEMENT_CATALOG.length} gestes
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1 max-h-[146px] overflow-y-auto pr-0.5">
          {HAND_MOVEMENT_CATALOG.map((item) => {
            const isMatched =
              movement.id === item.id ||
              (item.id === 'circle_cw' && movement.id === 'circle_ccw') ||
              (item.id === 'two_hand_zoom_in' && movement.id === 'two_hand_zoom_out');

            return (
              <div
                key={item.id}
                data-testid={`catalog-item-${item.id}`}
                data-active={isMatched ? 'true' : 'false'}
                className={`rounded-md border px-2 py-1 transition-colors ${
                  isMatched
                    ? item.category === 'pose'
                      ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-100'
                      : 'border-amber-400/75 bg-amber-500/15 text-amber-100'
                    : 'border-cyan-950/70 bg-[#060C18] text-slate-300'
                }`}
              >
                <div className="text-[11px] font-medium truncate">{item.label}</div>
                <div className="text-[9.5px] text-slate-400 truncate">{item.shortHint}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 4: Journal chronologique des mouvements */}
      <section id="movement-log" className="px-3.5 py-2.5 space-y-1.5 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold tracking-wide text-cyan-100">
              Journal des mouvements
            </h2>
          </div>
          <button
            type="button"
            onClick={onClearHistory}
            disabled={history.length === 0}
            data-testid="clear-history-btn"
            className="inline-flex items-center gap-1 rounded border border-cyan-950/80 bg-[#060C18] px-2 py-0.5 text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Effacer</span>
          </button>
        </div>

        {history.length === 0 ? (
          <div
            data-testid="movement-history-list"
            className="flex-1 min-h-[96px] rounded-lg border border-cyan-500/15 bg-[#060C18] flex items-center justify-center px-3 text-center text-xs text-slate-500"
          >
            Effectuez un geste devant la caméra ou via le simulateur pour l’enregistrer ici.
          </div>
        ) : (
          <ul
            data-testid="movement-history-list"
            className="flex-1 min-h-[96px] overflow-y-auto divide-y divide-cyan-500/10 rounded-lg border border-cyan-500/20 bg-[#060C18]"
          >
            {history.map((entry) => (
              <li
                key={entry.uid}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[10px] tabular-nums text-slate-500 shrink-0">
                    {entry.timeLabel}
                  </span>
                  <span
                    className={`font-medium truncate ${
                      entry.category === 'dynamique' || entry.category === 'bimanuel'
                        ? 'text-amber-200'
                        : 'text-cyan-100'
                    }`}
                  >
                    {entry.label}
                  </span>
                </div>
                <span className="font-mono text-[10px] tabular-nums text-slate-400 shrink-0">
                  {entry.detail}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
