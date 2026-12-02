import {
  DEFAULT_VIEWPORT,
  HAND_CONNECTIONS,
  worldToScreen,
  type HandTrackingState,
  type TwoHandZoomState,
  type ViewportTransform,
} from './handGeometry';
import type { DetectedMovement, MotionTrailSample } from './handMovements';

export interface RenderStageOptions {
  width: number;
  height: number;
  hands: HandTrackingState[];
  motionTrail: MotionTrailSample[];
  detectedMovement: DetectedMovement;
  showGrid: boolean;
  showSkeleton: boolean;
  captureRadiusPx: number;
  viewport?: ViewportTransform;
  twoHandZoom?: TwoHandZoomState | null;
}

export function renderGestureStage(
  ctx: CanvasRenderingContext2D,
  options: RenderStageOptions
): void {
  const {
    width,
    height,
    hands,
    motionTrail,
    detectedMovement,
    showGrid,
    showSkeleton,
    captureRadiusPx,
    viewport = DEFAULT_VIEWPORT,
    twoHandZoom = null,
  } = options;

  ctx.clearRect(0, 0, width, height);

  // 1. Precision Coordinate Grid & Calibration Reticle
  if (showGrid) {
    drawCoordinateGrid(ctx, width, height, viewport);
  }

  // 2. Motion Trail Ribbon (visualizes swipes, circles, waves)
  if (motionTrail.length >= 2) {
    drawMotionTrail(ctx, motionTrail, width, height, viewport);
  }

  // 3. Two-Hand Zoom Span Bridge
  if (twoHandZoom?.active && twoHandZoom.handA && twoHandZoom.handB) {
    drawTwoHandZoomOverlay(ctx, twoHandZoom, viewport.scale, width, height);
  }

  // 4. Hand Skeletons, Fingertip Highlights, Velocity Vector & Cursors
  for (let i = 0; i < hands.length; i++) {
    const hand = hands[i];
    if (showSkeleton && hand.landmarks.length === 21) {
      drawHandSkeleton(ctx, hand, width, height, i === 0 ? detectedMovement : null);
    }
    drawHandCursor(
      ctx,
      hand,
      width,
      height,
      captureRadiusPx,
      i === 0 ? detectedMovement : null
    );
  }
}

function drawMotionTrail(
  ctx: CanvasRenderingContext2D,
  trail: MotionTrailSample[],
  width: number,
  height: number,
  viewport: ViewportTransform
): void {
  ctx.save();
  const count = trail.length;
  for (let i = 1; i < count; i++) {
    const prev = worldToScreen(trail[i - 1], viewport);
    const curr = worldToScreen(trail[i], viewport);
    const progress = i / count;
    const isPinchSegment = trail[i].isPinching;

    ctx.beginPath();
    ctx.moveTo(prev.x * width, prev.y * height);
    ctx.lineTo(curr.x * width, curr.y * height);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5 + progress * 4.5;
    ctx.strokeStyle = isPinchSegment
      ? `rgba(245, 158, 11, ${(0.15 + progress * 0.72).toFixed(2)})`
      : `rgba(34, 211, 238, ${(0.12 + progress * 0.68).toFixed(2)})`;
    ctx.stroke();
  }
  ctx.restore();
}

function drawTwoHandZoomOverlay(
  ctx: CanvasRenderingContext2D,
  zoom: TwoHandZoomState,
  scale: number,
  width: number,
  height: number
): void {
  if (!zoom.handA || !zoom.handB) return;
  const ax = zoom.handA.x * width;
  const ay = zoom.handA.y * height;
  const bx = zoom.handB.x * width;
  const by = zoom.handB.y * height;
  const fx = zoom.focalScreen.x * width;
  const fy = zoom.focalScreen.y * height;

  ctx.save();

  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(fx, fy, 16, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();

  const zoomText = `${Math.round(scale * 100)} %`;
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(11, 14, 23, 0.9)';
  ctx.fillRect(fx - 26, fy - 34, 52, 20);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.6)';
  ctx.lineWidth = 1;
  ctx.strokeRect(fx - 26, fy - 34, 52, 20);
  ctx.fillStyle = '#FDE68A';
  ctx.fillText(zoomText, fx, fy - 24);

  ctx.restore();
}

function drawCoordinateGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  viewport: ViewportTransform
): void {
  const step = 0.1;
  ctx.save();
  ctx.lineWidth = 1;

  for (let idx = -10; idx <= 20; idx++) {
    const worldCoord = idx * step;
    const isBounds = idx === 0 || idx === 10;
    const isMajor = idx % 2 === 0;
    const screenPt = worldToScreen({ x: worldCoord, y: worldCoord }, viewport);
    const sx = screenPt.x * width;
    const sy = screenPt.y * height;

    ctx.strokeStyle = isBounds
      ? 'rgba(6, 182, 212, 0.22)'
      : isMajor
        ? 'rgba(148, 163, 184, 0.10)'
        : 'rgba(148, 163, 184, 0.04)';

    if (sx >= -2 && sx <= width + 2) {
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();

      if (isMajor && idx > 0 && idx < 10) {
        ctx.font = '400 10px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
        ctx.fillText(worldCoord.toFixed(1), sx + 4, height - 8);
      }
    }

    if (sy >= -2 && sy <= height + 2) {
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();

      if (isMajor && idx > 0 && idx < 10) {
        ctx.font = '400 10px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
        ctx.fillText(worldCoord.toFixed(1), 8, sy - 4);
      }
    }
  }

  const center = worldToScreen({ x: 0.5, y: 0.5 }, viewport);
  const cx = center.x * width;
  const cy = center.y * height;
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.16)';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, height);
  ctx.moveTo(0, cy);
  ctx.lineTo(width, cy);
  ctx.stroke();

  const baseRadius = Math.min(width, height) * 0.28 * viewport.scale;
  if (baseRadius > 24 && baseRadius < Math.max(width, height) * 2.2) {
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([18, 12]);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.20)';
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 1.48, -0.35, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 1.48, Math.PI * 1.05, Math.PI * 1.85);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  hand: HandTrackingState,
  width: number,
  height: number,
  movement: DetectedMovement | null
): void {
  const { landmarks, isPinching } = hand;
  ctx.save();

  ctx.lineWidth = 2.4;
  ctx.strokeStyle = isPinching ? 'rgba(245, 158, 11, 0.82)' : 'rgba(56, 189, 248, 0.72)';
  for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
    const a = landmarks[startIdx];
    const b = landmarks[endIdx];
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * width, a.y * height);
    ctx.lineTo(b.x * width, b.y * height);
    ctx.stroke();
  }

  // Pinch distance bridge between thumb tip (4) and index tip (8)
  const thumb = landmarks[4];
  const index = landmarks[8];
  if (thumb && index) {
    ctx.beginPath();
    ctx.moveTo(thumb.x * width, thumb.y * height);
    ctx.lineTo(index.x * width, index.y * height);
    ctx.lineWidth = isPinching ? 3.5 : 1.5;
    ctx.setLineDash(isPinching ? [] : [3, 3]);
    ctx.strokeStyle = isPinching ? '#F59E0B' : '#22D3EE';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Highlight extended fingertips based on fingerStates
  const tipStates: Record<number, boolean> = movement
    ? {
        4: movement.fingerStates.thumb,
        8: movement.fingerStates.index,
        12: movement.fingerStates.middle,
        16: movement.fingerStates.ring,
        20: movement.fingerStates.pinky,
      }
    : {};

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const lx = lm.x * width;
    const ly = lm.y * height;
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    const isExtendedTip = Boolean(tipStates[i]);

    if (isTip && (isExtendedTip || (isPinching && (i === 4 || i === 8)))) {
      ctx.beginPath();
      ctx.arc(lx, ly, 9, 0, Math.PI * 2);
      ctx.fillStyle = isPinching && (i === 4 || i === 8)
        ? 'rgba(245, 158, 11, 0.22)'
        : 'rgba(34, 211, 238, 0.18)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(lx, ly, isTip ? 5 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle =
      isPinching && (i === 4 || i === 8)
        ? '#F59E0B'
        : isExtendedTip
          ? '#22D3EE'
          : i === 0
            ? '#38BDF8'
            : '#E2E8F0';
    ctx.fill();
  }

  ctx.restore();
}

function drawHandCursor(
  ctx: CanvasRenderingContext2D,
  hand: HandTrackingState,
  width: number,
  height: number,
  radiusPx: number,
  movement: DetectedMovement | null
): void {
  const cx = hand.cursor.x * width;
  const cy = hand.cursor.y * height;

  ctx.save();

  ctx.beginPath();
  ctx.arc(cx, cy, radiusPx * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = hand.isPinching
    ? 'rgba(245, 158, 11, 0.34)'
    : 'rgba(6, 182, 212, 0.24)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Velocity vector arrow when moving fast
  if (movement && movement.velocityPxPerSec >= 160 && movement.directionDeg !== null) {
    const rad = (movement.directionDeg * Math.PI) / 180;
    const vecLen = Math.min(72, 22 + movement.velocityPxPerSec / 18);
    const ex = cx + Math.cos(rad) * vecLen;
    const ey = cy + Math.sin(rad) * vecLen;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F59E0B';
    ctx.stroke();

    const headLen = 9;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - headLen * Math.cos(rad - 0.45), ey - headLen * Math.sin(rad - 0.45));
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - headLen * Math.cos(rad + 0.45), ey - headLen * Math.sin(rad + 0.45));
    ctx.stroke();
  }

  const arm = 10;
  ctx.strokeStyle = hand.isPinching ? '#F59E0B' : '#06B6D4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx - 4, cy);
  ctx.moveTo(cx + 4, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy - 4);
  ctx.moveTo(cx, cy + 4);
  ctx.lineTo(cx, cy + arm);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, hand.isPinching ? 4.5 : 3.2, 0, Math.PI * 2);
  ctx.fillStyle = hand.isPinching ? '#F59E0B' : '#06B6D4';
  ctx.fill();

  // Floating detected label directly beside the hand cursor
  if (movement && movement.id !== 'idle') {
    const tag = movement.label;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    const textW = ctx.measureText(tag).width;
    const boxW = textW + 16;
    const boxX = Math.min(width - boxW - 12, Math.max(12, cx + 18));
    const boxY = Math.max(54, cy - 30);

    ctx.fillStyle = 'rgba(5, 11, 22, 0.9)';
    ctx.fillRect(boxX, boxY, boxW, 22);
    ctx.strokeStyle =
      movement.category === 'dynamique' || movement.category === 'bimanuel'
        ? 'rgba(245, 158, 11, 0.7)'
        : 'rgba(34, 211, 238, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(boxX, boxY, boxW, 22);

    ctx.fillStyle =
      movement.category === 'dynamique' || movement.category === 'bimanuel'
        ? '#FDE68A'
        : '#CFFAFE';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, boxX + 8, boxY + 11);
  }

  ctx.restore();
}
