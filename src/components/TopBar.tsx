import { Camera, CameraOff } from 'lucide-react';

interface TopBarProps {
  cameraActive: boolean;
  cameraLoading: boolean;
  onToggleCamera: () => void;
}

export function TopBar({
  cameraActive,
  cameraLoading,
  onToggleCamera,
}: TopBarProps) {
  return (
    <header className="w-full border-b border-cyan-500/20 bg-[#050914]/95">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3 sm:px-6">
        <a
          href="#stage"
          className="font-display text-lg font-semibold tracking-wider text-cyan-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
        >
          Kinesis
        </a>

        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
        >
          <a
            href="#stage"
            className="hover:text-cyan-200 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Capteur
          </a>
          <a
            href="#movement-readout"
            className="hover:text-cyan-200 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Mouvement
          </a>
          <a
            href="#movement-catalog"
            className="hover:text-cyan-200 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Répertoire
          </a>
          <a
            href="#movement-log"
            className="hover:text-cyan-200 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Journal
          </a>
          <a
            href="#guide"
            className="hover:text-cyan-200 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Guide
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleCamera}
            disabled={cameraLoading}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-60 ${
              cameraActive
                ? 'bg-[#081224] text-cyan-200 hover:bg-cyan-500/15 border border-cyan-500/45'
                : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
            }`}
          >
            {cameraActive ? (
              <CameraOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {cameraLoading
                ? 'Chargement...'
                : cameraActive
                  ? 'Arrêter la caméra'
                  : 'Activer la caméra'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
