import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  DEFAULT_3D_AZIMUTH,
  DEFAULT_3D_POLAR,
  DEFAULT_HAND_3D_ROTATION,
  DEFAULT_PINCH_CLICK_STATE,
  DEFAULT_VIEWPORT,
  HAND_CONNECTIONS,
  INACTIVE_TWO_HAND_ZOOM,
  clampNormalized,
  clampZoom,
  computePinchMetrics,
  createVirtualTwoHandsLandmarks,
  detectPinchClickEdge,
  stepHand3DRotation,
  stepHandInteraction,
  stepTwoHandZoom,
  type Hand3DRotationState,
  type HandTrackingState,
  type PinchClickDetectorState,
  type TwoHandZoomState,
  type ViewportTransform,
} from '../utils/handGeometry';
import {
  createInitialMovementTrackerState,
  createVirtualPoseLandmarks,
  stepMovementTracker,
  type DynamicGestureDemoType,
  type MovementEventLogEntry,
  type VirtualPoseType,
} from '../utils/handMovements';
import type { StageTelemetry } from './CanvasStage2D';
import type { HandLandmarker } from '../services/mediapipeHands';

interface HologramStage3DProps {
  viewport: ViewportTransform;
  onViewportChange: (next: ViewportTransform) => void;
  showGrid: boolean;
  showSkeleton: boolean;
  handRotate3D: boolean;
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
  resetSignal: number;
}

const BASE_CAM_DIST = 4.2;
const DEFAULT_TARGET = new THREE.Vector3(0, -0.05, 0);
const MAX_HAND_JOINTS = 42;
const MAX_HAND_BONES = 46;
const MAX_TRAIL_POINTS = 64;

const _vecA = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _spherical = new THREE.Spherical();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _colorCyan = new THREE.Color(0x22d3ee);
const _colorSky = new THREE.Color(0x38bdf8);
const _colorAmber = new THREE.Color(0xf59e0b);
const _colorSlate = new THREE.Color(0xe2e8f0);

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software rasterizer|softpipe/i.test(rendererStr);
  } catch {
    return false;
  }
}

function createPolarProjectorTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(half, half, 8, half, half, half);
  grad.addColorStop(0, 'rgba(34, 211, 238, 0.28)');
  grad.addColorStop(0.35, 'rgba(6, 182, 212, 0.12)');
  grad.addColorStop(0.8, 'rgba(6, 182, 212, 0.04)');
  grad.addColorStop(1, 'rgba(5, 9, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const radii = [56, 108, 162, 214, 244];
  for (let i = 0; i < radii.length; i++) {
    ctx.beginPath();
    ctx.arc(half, half, radii[i], 0, Math.PI * 2);
    ctx.lineWidth = i === 2 || i === 4 ? 1.6 : 1;
    ctx.strokeStyle =
      i === 4
        ? 'rgba(34, 211, 238, 0.52)'
        : i === 2
          ? 'rgba(245, 158, 11, 0.34)'
          : 'rgba(56, 189, 248, 0.25)';
    ctx.stroke();
  }

  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const isMid = deg % 15 === 0;
    const r0 = isMajor ? 228 : isMid ? 235 : 239;
    const r1 = 244;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(rad) * r0, half + Math.sin(rad) * r0);
    ctx.lineTo(half + Math.cos(rad) * r1, half + Math.sin(rad) * r1);
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.strokeStyle = isMajor ? 'rgba(34, 211, 238, 0.75)' : 'rgba(34, 211, 238, 0.30)';
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
  ctx.lineWidth = 1;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(half - 244, half);
  ctx.lineTo(half + 244, half);
  ctx.moveTo(half, half - 244);
  ctx.lineTo(half, half + 244);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function HologramStage3D({
  viewport,
  onViewportChange,
  showGrid,
  showSkeleton,
  handRotate3D,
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
  resetSignal,
}: HologramStage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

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
    handRotate3D,
    pinchThresholdNorm,
    smoothingAlpha,
    captureRadiusPx,
  });
  settingsRef.current = {
    showGrid,
    showSkeleton,
    handRotate3D,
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
  const handRotationRef = useRef<Hand3DRotationState>({ ...DEFAULT_HAND_3D_ROTATION });
  const trackerRef = useRef(createInitialMovementTrackerState());
  const virtualPointerRef = useRef({ x: 0.52, y: 0.52, isPinching: false });
  const stageSizeRef = useRef({ width: 960, height: 600 });
  const resetCameraFnRef = useRef<(() => void) | null>(null);
  const syncViewportScaleToCameraRef = useRef<((scale: number) => void) | null>(null);

  useEffect(() => {
    if (resetSignal > 0) {
      resetCameraFnRef.current?.();
    }
  }, [resetSignal]);

  useEffect(() => {
    syncViewportScaleToCameraRef.current?.(viewport.scale);
  }, [viewport.scale]);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const initialW = Math.max(320, Math.round(mountEl.clientWidth || 960));
    const initialH = Math.max(320, Math.round(mountEl.clientHeight || 600));
    stageSizeRef.current = { width: initialW, height: initialH };
    onStageResizeRef.current({ width: initialW, height: initialH });

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialW, initialH, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x050b16, 1);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('data-testid', 'hologram-stage-3d');
    mountEl.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050b16, 0.045);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(44, initialW / initialH, 0.1, 60);
    let currentAzimuth = handRotationRef.current.azimuth;
    let currentPolar = handRotationRef.current.polar;
    _spherical.set(BASE_CAM_DIST / clampZoom(viewportRef.current.scale), currentPolar, currentAzimuth);
    camera.position.setFromSpherical(_spherical).add(DEFAULT_TARGET);

    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(DEFAULT_TARGET);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.5;
    controls.maxDistance = 8.6;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.update();

    let updatingCameraFromProgram = false;
    syncViewportScaleToCameraRef.current = (scale: number) => {
      const targetDist = BASE_CAM_DIST / clampZoom(scale);
      _dir.copy(camera.position).sub(controls.target);
      const currentDist = _dir.length();
      if (Math.abs(currentDist - targetDist) > 0.03 && currentDist > 0.001) {
        updatingCameraFromProgram = true;
        _dir.normalize().multiplyScalar(targetDist);
        camera.position.copy(controls.target).add(_dir);
        controls.update();
        updatingCameraFromProgram = false;
      }
    };

    resetCameraFnRef.current = () => {
      updatingCameraFromProgram = true;
      handRotationRef.current = { ...DEFAULT_HAND_3D_ROTATION };
      currentAzimuth = DEFAULT_3D_AZIMUTH;
      currentPolar = DEFAULT_3D_POLAR;
      controls.target.copy(DEFAULT_TARGET);
      _spherical.set(BASE_CAM_DIST, currentPolar, currentAzimuth);
      camera.position.setFromSpherical(_spherical).add(DEFAULT_TARGET);
      controls.update();
      updatingCameraFromProgram = false;
    };

    const handleControlsChange = () => {
      if (updatingCameraFromProgram) return;
      _dir.copy(camera.position).sub(controls.target);
      const dist = _dir.length();
      _spherical.setFromVector3(_dir);
      if (!handRotationRef.current.active) {
        handRotationRef.current = {
          ...handRotationRef.current,
          azimuth: _spherical.theta,
          polar: _spherical.phi,
        };
        currentAzimuth = _spherical.theta;
        currentPolar = _spherical.phi;
      }
      const nextScale = clampZoom(BASE_CAM_DIST / Math.max(0.5, dist));
      if (Math.abs(nextScale - viewportRef.current.scale) > 0.015) {
        const nextVp: ViewportTransform = {
          ...viewportRef.current,
          scale: nextScale,
        };
        viewportRef.current = nextVp;
        onViewportChangeRef.current(nextVp);
      }
    };
    controls.addEventListener('change', handleControlsChange);

    // Three-point holographic lighting
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x050914, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.8);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);

    const amberRimLight = new THREE.DirectionalLight(0xf59e0b, 0.9);
    amberRimLight.position.set(-4, 2.5, -3.5);
    scene.add(amberRimLight);

    const emitterLight = new THREE.PointLight(0x06b6d4, 1.4, 7.5);
    emitterLight.position.set(0, -1.2, 0);
    scene.add(emitterLight);

    // Holographic projector pedestal
    const projectorGroup = new THREE.Group();
    projectorGroup.position.set(0, -1.25, 0);
    scene.add(projectorGroup);

    const polarTex = createPolarProjectorTexture();
    const discGeo = new THREE.CircleGeometry(2.35, 64);
    const discMat = new THREE.MeshBasicMaterial({
      map: polarTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const polarDisc = new THREE.Mesh(discGeo, discMat);
    polarDisc.rotation.x = -Math.PI / 2;
    projectorGroup.add(polarDisc);

    const innerRingGeo = new THREE.TorusGeometry(0.55, 0.016, 10, 48);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.9,
      metalness: 0.7,
      roughness: 0.25,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = Math.PI / 2;
    projectorGroup.add(innerRing);

    const arcGeo = new THREE.TorusGeometry(1.75, 0.014, 8, 36, Math.PI * 0.42);
    const arcMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.7,
      metalness: 0.65,
      roughness: 0.28,
    });
    const orbitalArcs = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const arc = new THREE.Mesh(arcGeo, arcMat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = (i * Math.PI * 2) / 3;
      orbitalArcs.add(arc);
    }
    projectorGroup.add(orbitalArcs);

    const amberArcGeo = new THREE.TorusGeometry(1.22, 0.012, 8, 32, Math.PI * 0.35);
    const amberArcMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.8,
      metalness: 0.7,
      roughness: 0.25,
    });
    const amberArcs = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const arc = new THREE.Mesh(amberArcGeo, amberArcMat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = i * Math.PI + 0.4;
      amberArcs.add(arc);
    }
    projectorGroup.add(amberArcs);

    const coneGeo = new THREE.CylinderGeometry(1.75, 0.45, 2.1, 32, 1, true);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.04,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamCone = new THREE.Mesh(coneGeo, coneMat);
    beamCone.position.y = 1.05;
    projectorGroup.add(beamCone);

    const cageGeo = new THREE.BoxGeometry(3.4, 2.1, 2.2);
    const cageEdgesGeo = new THREE.EdgesGeometry(cageGeo);
    cageGeo.dispose();
    const cageMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.16,
    });
    const cageLines = new THREE.LineSegments(cageEdgesGeo, cageMat);
    cageLines.position.set(0, 0.12, 0);
    scene.add(cageLines);

    // 3D Hand Skeleton Joints & Bones
    const jointGeo = new THREE.SphereGeometry(0.046, 14, 10);
    const jointMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x083344,
      emissiveIntensity: 0.5,
      metalness: 0.25,
      roughness: 0.25,
    });
    const handJointsMesh = new THREE.InstancedMesh(jointGeo, jointMat, MAX_HAND_JOINTS);
    handJointsMesh.frustumCulled = false;
    handJointsMesh.count = 0;
    for (let i = 0; i < MAX_HAND_JOINTS; i++) {
      handJointsMesh.setColorAt(i, _colorSky);
    }
    scene.add(handJointsMesh);

    const bonePositions = new Float32Array(MAX_HAND_BONES * 2 * 3);
    const boneGeo = new THREE.BufferGeometry();
    boneGeo.setAttribute('position', new THREE.BufferAttribute(bonePositions, 3));
    boneGeo.setDrawRange(0, 0);
    const boneMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    const handBonesLines = new THREE.LineSegments(boneGeo, boneMat);
    handBonesLines.frustumCulled = false;
    scene.add(handBonesLines);

    // 3D Motion Trail Line
    const trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.frustumCulled = false;
    scene.add(trailLine);

    const updateSize = () => {
      const w = Math.max(320, Math.round(mountEl.clientWidth));
      const h = Math.max(320, Math.round(mountEl.clientHeight));
      stageSizeRef.current = { width: w, height: h };
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      onStageResizeRef.current({ width: w, height: h });
    };
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(mountEl);

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const nx = clampNormalized((e.clientX - rect.left) / Math.max(1, rect.width), 0.02);
      const ny = clampNormalized((e.clientY - rect.top) / Math.max(1, rect.height), 0.02);
      if (modeRef.current.virtualHandActive && !modeRef.current.autoDemoActive) {
        virtualPointerRef.current.x = nx;
        virtualPointerRef.current.y = ny;
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || modeRef.current.autoDemoActive) return;
      const rect = canvas.getBoundingClientRect();
      const nx = clampNormalized((e.clientX - rect.left) / Math.max(1, rect.width), 0.02);
      const ny = clampNormalized((e.clientY - rect.top) / Math.max(1, rect.height), 0.02);

      if (modeRef.current.virtualHandActive) {
        virtualPointerRef.current = { x: nx, y: ny, isPinching: true };
        pinchClickStateRef.current = { wasPinching: true, lastClickAtMs: performance.now() };
      }
      onPinchClickRef.current?.({ x: nx, y: ny }, false);
    };

    const handlePointerUp = () => {
      virtualPointerRef.current.isPinching = false;
    };

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);

    let contextLost = false;
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const handleContextRestored = () => {
      contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const gl = renderer.getContext() as WebGL2RenderingContext;
    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;

    const afterDraw = (cb: () => void) => {
      if (!isSoftwareGl || typeof gl.fenceSync !== 'function') {
        rafId = requestAnimationFrame(cb);
        return;
      }
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (disposed) {
          gl.deleteSync(fence);
          return;
        }
        polls++;
        const state = gl.getSyncParameter(fence, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED && polls < 40) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(fence);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    };

    let lastVideoTime = -1;
    let frameCount = 0;
    let fpsClock = performance.now();
    let currentFps = 0;
    let lastTelemetryEmit = 0;
    let prevFrameTime = performance.now();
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
            viewport: DEFAULT_VIEWPORT,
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

      handRotationRef.current = stepHand3DRotation(nextHands, handRotationRef.current, {
        enabled: cfg.handRotate3D,
        isTwoHandZoom: zoomStep.zoomState.active,
      });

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

      if (currentViewport.scale !== viewportRef.current.scale) {
        viewportRef.current = currentViewport;
        onViewportChangeRef.current(currentViewport);
      }

      return { nextHands, currentViewport, movement: tracked.movement };
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dtMs = Math.max(4, Math.min(45, now - prevFrameTime));
      prevFrameTime = now;

      frameCount++;
      const fpsElapsed = now - fpsClock;
      if (fpsElapsed >= 450 || (currentFps === 0 && frameCount >= 2 && fpsElapsed > 40)) {
        currentFps = Math.max(1, Math.round((frameCount * 1000) / Math.max(1, fpsElapsed)));
        frameCount = 0;
        fpsClock = now;
      }

      const cfg = settingsRef.current;
      const {
        cameraActive: camOn,
        virtualHandActive: virtOn,
        virtualTwoHandsActive: twoHandsOn,
        autoDemoActive: demoOn,
        virtualPose: pose,
      } = modeRef.current;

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
              const [leftLm, rightLm] = createVirtualTwoHandsLandmarks(targetX, targetY, isPinching);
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
        handRotationRef.current = stepHand3DRotation([], handRotationRef.current, { enabled: false });
        const { width, height } = stageSizeRef.current;
        const emptyTracked = stepMovementTracker(trackerRef.current, [], {
          width,
          height,
          nowMs: now,
        });
        trackerRef.current = emptyTracked.nextState;
        nextHands = [];
        movement = emptyTracked.movement;
      }

      if (!contextLost) {
        const elapsedSec = now * 0.001;
        orbitalArcs.rotation.y = elapsedSec * 0.28;
        amberArcs.rotation.y = -elapsedSec * 0.42;
        innerRing.rotation.z = elapsedSec * 0.65;
        cageLines.visible = cfg.showGrid;
        polarDisc.visible = cfg.showGrid;

        // Update 3D Hand Skeletons
        let jointCount = 0;
        let boneVerts = 0;
        const bonePosAttr = boneGeo.getAttribute('position') as THREE.BufferAttribute;

        if (cfg.showSkeleton && nextHands.length > 0) {
          for (let hIdx = 0; hIdx < Math.min(2, nextHands.length); hIdx++) {
            const hand = nextHands[hIdx];
            const lmList = hand.landmarks;
            if (lmList.length === 21) {
              for (let j = 0; j < 21; j++) {
                const lm = lmList[j];
                _vecA.set(
                  (lm.x - 0.5) * 3.2,
                  (0.5 - lm.y) * 2.2 + 0.15,
                  0.35 - (lm.z ?? 0) * 1.4
                );
                const isTip = j === 4 || j === 8 || j === 12 || j === 16 || j === 20;
                const isExtendedTip =
                  (j === 4 && movement.fingerStates.thumb) ||
                  (j === 8 && movement.fingerStates.index) ||
                  (j === 12 && movement.fingerStates.middle) ||
                  (j === 16 && movement.fingerStates.ring) ||
                  (j === 20 && movement.fingerStates.pinky);
                _scale.setScalar(isTip ? (isExtendedTip ? 1.45 : 1.05) : 0.78);
                _quat.identity();
                _mat4.compose(_vecA, _quat, _scale);
                handJointsMesh.setMatrixAt(jointCount, _mat4);
                handJointsMesh.setColorAt(
                  jointCount,
                  (j === 4 || j === 8) && hand.isPinching
                    ? _colorAmber
                    : isExtendedTip
                      ? _colorCyan
                      : j === 0
                        ? _colorSky
                        : _colorSlate
                );
                jointCount++;
              }

              for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
                if (boneVerts + 2 > MAX_HAND_BONES * 2) break;
                const la = lmList[aIdx];
                const lb = lmList[bIdx];
                if (!la || !lb) continue;
                bonePosAttr.setXYZ(
                  boneVerts,
                  (la.x - 0.5) * 3.2,
                  (0.5 - la.y) * 2.2 + 0.15,
                  0.35 - (la.z ?? 0) * 1.4
                );
                bonePosAttr.setXYZ(
                  boneVerts + 1,
                  (lb.x - 0.5) * 3.2,
                  (0.5 - lb.y) * 2.2 + 0.15,
                  0.35 - (lb.z ?? 0) * 1.4
                );
                boneVerts += 2;
              }
            }
          }
        }

        handJointsMesh.count = jointCount;
        handJointsMesh.instanceMatrix.needsUpdate = true;
        if (handJointsMesh.instanceColor) handJointsMesh.instanceColor.needsUpdate = true;
        bonePosAttr.needsUpdate = true;
        boneGeo.setDrawRange(0, boneVerts);

        // Update 3D motion trail ribbon
        const samples = trackerRef.current.samples;
        const trailPosAttr = trailGeo.getAttribute('position') as THREE.BufferAttribute;
        const trailCount = Math.min(samples.length, MAX_TRAIL_POINTS);
        const startOffset = samples.length - trailCount;
        for (let i = 0; i < trailCount; i++) {
          const s = samples[startOffset + i];
          trailPosAttr.setXYZ(i, (s.x - 0.5) * 3.2, (0.5 - s.y) * 2.2 + 0.15, 0.35);
        }
        trailPosAttr.needsUpdate = true;
        trailGeo.setDrawRange(0, trailCount >= 2 ? trailCount : 0);

        const handTrackingForRotation = cfg.handRotate3D && (camOn || virtOn || demoOn) && !activeDynamicRef.current;
        controls.enableRotate = !handTrackingForRotation;

        if (handTrackingForRotation) {
          const dtSec = dtMs * 0.001;
          const targetAz = handRotationRef.current.azimuth;
          const targetPol = handRotationRef.current.polar;
          if (isSoftwareGl) {
            currentAzimuth = targetAz;
            currentPolar = targetPol;
          } else {
            currentAzimuth = THREE.MathUtils.damp(currentAzimuth, targetAz, 11, dtSec);
            currentPolar = THREE.MathUtils.damp(currentPolar, targetPol, 11, dtSec);
          }

          if (
            handRotationRef.current.active ||
            Math.abs(currentAzimuth - targetAz) > 1e-4 ||
            Math.abs(currentPolar - targetPol) > 1e-4
          ) {
            updatingCameraFromProgram = true;
            const currentDist = Math.max(
              1.5,
              Math.min(8.6, BASE_CAM_DIST / clampZoom(currentViewport.scale))
            );
            _spherical.set(currentDist, currentPolar, currentAzimuth);
            camera.position.setFromSpherical(_spherical).add(controls.target);
            controls.update();
            updatingCameraFromProgram = false;
          } else {
            controls.update();
          }
        } else {
          controls.update();
        }

        renderer.render(scene, camera);
      }

      if (now - lastTelemetryEmit > 80) {
        lastTelemetryEmit = now;
        const azDeg = ((Math.round((currentAzimuth * 180) / Math.PI) % 360) + 360) % 360;
        const polDeg = Math.round((currentPolar * 180) / Math.PI);
        onTelemetryUpdateRef.current({
          hands: nextHands,
          fps: currentFps,
          twoHandZoomActive: twoHandZoomRef.current.active,
          zoomScale: currentViewport.scale,
          movement,
          handRotateActive: handRotationRef.current.active,
          dualHandPinchRotate: handRotationRef.current.dualHandPinchRotate,
          rotatingHandIndex: handRotationRef.current.rotatingHandIndex,
          azimuthDeg: azDeg,
          polarDeg: polDeg,
        });
      }

      afterDraw(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlsChange);
      controls.dispose();
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      polarTex.dispose();
      discGeo.dispose();
      discMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      arcGeo.dispose();
      arcMat.dispose();
      amberArcGeo.dispose();
      amberArcMat.dispose();
      coneGeo.dispose();
      coneMat.dispose();
      cageEdgesGeo.dispose();
      cageMat.dispose();
      jointGeo.dispose();
      jointMat.dispose();
      boneGeo.dispose();
      boneMat.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      renderer.dispose();

      if (canvas.parentElement === mountEl) {
        mountEl.removeChild(canvas);
      }
    };
  }, [landmarkerRef, videoRef]);

  return (
    <div
      ref={mountRef}
      className="absolute inset-0 z-10 h-full w-full cursor-crosshair"
    />
  );
}
