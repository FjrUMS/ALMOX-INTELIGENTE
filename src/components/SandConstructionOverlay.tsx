import React, { useEffect, useRef } from 'react';
import umStudiosEmblem from '../assets/images/almox_emblem_icon_1797879152334.jpg';
import {
  BUILDING_BUILD_DURATION_MS,
  MAX_CITY_BUILDINGS,
} from '../types/almox';

interface SandConstructionOverlayProps {
  visible: boolean;
  exiting: boolean;
  companyLogoUrl?: string;
  companyName?: string;
  onExited: () => void;
}

type BuildingFormat =
  | 'tall_slim'
  | 'wide_low'
  | 'stepped_tower'
  | 'crane_top'
  | 'water_tank'
  | 'gable_warehouse'
  | 'twin_blocks';

type TruckState = 'loading' | 'departing' | 'away' | 'returning';
type CraneCargoType = 'beam' | 'block' | 'panel';

interface SandParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

interface BuildingSpec {
  slotRatio: number;
  format: BuildingFormat;
  hueShift: number;
  floors: number;
  widthFactor: number;
}

// Timing constants for staged entry choreography
const FRAME_INTERVAL_MS = 33; // ~30 fps for low CPU & battery use
const EARTH_COVER_DURATION_MS = 9000; // 9s smooth outside-in earth cover
const LOGO_FADE_START_COVER = 0.72; // logos appear softly once screen is well covered
const GROUND_FADE_MS = 1200;

const EXCAVATOR_ENTER_START_MS = EARTH_COVER_DURATION_MS; // 9.0s
const EXCAVATOR_ENTER_END_MS = 13000; // 13.0s

// Workers enter one by one with staggered spacing (never all at once)
const WORKER_WB_START_MS = 11800;
const WORKER_WB_END_MS = 15200;
const WORKER_BRICK_START_MS = 13300;
const WORKER_BRICK_END_MS = 16500;
const WORKER_ENG_START_MS = 14800;
const WORKER_ENG_END_MS = 17800;
const WORKER_CARRIER_START_MS = 16300;
const WORKER_CARRIER_END_MS = 19300;
const WORKER_DRINKER_START_MS = 17800;
const WORKER_DRINKER_END_MS = 20500;

const TRUCK_ENTER_START_MS = 18500;
const TRUCK_ENTER_END_MS = 22800;
const SCENE_READY_MS = 23000; // 5-min building clock & crane work begin here

const EXIT_DURATION_MS = 1100;
const TRUCK_CYCLE_MS = 60 * 1000; // every 1 minute full truck leaves and returns empty
const TRUCK_LOADING_END_MS = 50 * 1000;
const TRUCK_DEPART_END_MS = 53.5 * 1000;
const TRUCK_AWAY_END_MS = 56.5 * 1000;
const SCOOP_DURATION_MS = 4200; // ~12 scoops per 50s loading window

// Bricklayer calm 1-brick-at-a-time wall constants
const WALL_COLS = 10;
const WALL_ROWS = 4;
const WALL_TOTAL_BRICKS = WALL_COLS * WALL_ROWS;
const BRICK_CYCLE_MS = 4400; // pick -> carry -> place -> pause (spread mortar & level)
const WALL_SHIFT_MS = 2200; // smooth transition to next wall segment

const ALL_FORMATS: BuildingFormat[] = [
  'tall_slim',
  'wide_low',
  'stepped_tower',
  'crane_top',
  'water_tank',
  'gable_warehouse',
  'twin_blocks',
];

const FORMAT_PROPS: Record<
  BuildingFormat,
  { minFloors: number; maxFloors: number; widthFactor: number }
> = {
  tall_slim: { minFloors: 8, maxFloors: 10, widthFactor: 0.68 },
  wide_low: { minFloors: 3, maxFloors: 4, widthFactor: 1.3 },
  stepped_tower: { minFloors: 6, maxFloors: 8, widthFactor: 1.08 },
  crane_top: { minFloors: 6, maxFloors: 8, widthFactor: 0.94 },
  water_tank: { minFloors: 5, maxFloors: 6, widthFactor: 0.88 },
  gable_warehouse: { minFloors: 3, maxFloors: 4, widthFactor: 1.2 },
  twin_blocks: { minFloors: 5, maxFloors: 7, widthFactor: 1.15 },
};

const SLOT_RATIOS = [0.11, 0.24, 0.37, 0.5, 0.63, 0.76, 0.89];

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function segmentProgress(clock: number, start: number, end: number): number {
  return clamp01((clock - start) / Math.max(1, end - start));
}

function generateCitySpecs(previousLastFormat?: BuildingFormat): BuildingSpec[] {
  const specs: BuildingSpec[] = [];
  let prevFormat: BuildingFormat | undefined = previousLastFormat;
  const usedBag: BuildingFormat[] = [];

  for (let i = 0; i < MAX_CITY_BUILDINGS; i++) {
    if (usedBag.length === 0) {
      const fresh = [...ALL_FORMATS];
      for (let j = fresh.length - 1; j > 0; j--) {
        const k = Math.floor(Math.random() * (j + 1));
        [fresh[j], fresh[k]] = [fresh[k], fresh[j]];
      }
      usedBag.push(...fresh);
    }

    let pickIndex = usedBag.findIndex((fmt) => fmt !== prevFormat);
    if (pickIndex === -1) pickIndex = 0;
    const format = usedBag.splice(pickIndex, 1)[0];
    prevFormat = format;

    const props = FORMAT_PROPS[format];
    const floors =
      props.minFloors +
      Math.floor(Math.random() * (props.maxFloors - props.minFloors + 1));

    specs.push({
      slotRatio: SLOT_RATIOS[i] ?? 0.5,
      format,
      hueShift: Math.round((Math.random() - 0.5) * 28),
      floors,
      widthFactor: props.widthFactor,
    });
  }

  return specs;
}

function shadeEarth(baseR: number, baseG: number, baseB: number, delta: number): string {
  const r = Math.max(0, Math.min(255, Math.round(baseR + delta)));
  const g = Math.max(0, Math.min(255, Math.round(baseG + delta * 0.75)));
  const b = Math.max(0, Math.min(255, Math.round(baseB + delta * 0.55)));
  return `rgb(${r},${g},${b})`;
}

export const SandConstructionOverlay: React.FC<SandConstructionOverlayProps> = ({
  visible,
  exiting,
  companyLogoUrl,
  companyName,
  onExited,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logosRef = useRef<HTMLDivElement | null>(null);
  const exitingRef = useRef(exiting);
  const exitStartRef = useRef<number | null>(null);
  const onExitedRef = useRef(onExited);

  useEffect(() => {
    onExitedRef.current = onExited;
  }, [onExited]);

  useEffect(() => {
    exitingRef.current = exiting;
    if (exiting && exitStartRef.current === null) {
      exitStartRef.current = performance.now();
    }
    if (!exiting) {
      exitStartRef.current = null;
    }
  }, [exiting]);

  useEffect(() => {
    if (!visible) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastDrawTime = 0;
    let paused = document.visibilityState !== 'visible';

    // Master choreography clock (starts at 0 when overlay becomes visible)
    let introClockMs = 0;
    let coverT = 0; // 0 = edges open, 1 = fully covered in earth color
    let coverExitStartT: number | null = null;
    let coverExitDurationMs = EXIT_DURATION_MS;

    let elapsedBuildMs = 0;
    let truckCycleMs = 0;
    let scoopClockMs = 0;
    let lastScoopCounted = false;
    let truckFill = 0.02;
    let citySpecs = generateCitySpecs();
    let lastCityCycleIndex = 0;
    let finishedCalled = false;

    let sandParticles: SandParticle[] = [];
    let dustPuffs: DustPuff[] = [];

    // Independent worker animation clocks
    const wheelbarrowWorker = { xRatio: 0.44, dir: -1 as 1 | -1, phase: 0, wheelAngle: 0 };
    const carrierWorker = { xRatio: 0.72, dir: -1 as 1 | -1, phase: 1.4 };
    const drinkerWorker = {
      xRatio: 0.64,
      dir: 1 as 1 | -1,
      phase: 2.2,
      state: 'walk' as 'walk' | 'drink',
      timerMs: 0,
      nextDrinkInMs: 9000,
    };
    const engineer = { phase: 0 };

    // Calm brick-by-brick wall builder state (10 bricks per row, fixed permanently once placed)
    const bricklayer = {
      placedCount: 0,
      brickClockMs: 0,
      shifting: false,
      shiftMs: 0,
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        paused = true;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        paused = false;
        lastFrameTime = performance.now();
        if (!rafId && !finishedCalled) {
          rafId = requestAnimationFrame(loop);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const drawEarthCoverFrame = (width: number, height: number, rawCoverT: number) => {
      const e = easeInOutCubic(rawCoverT);
      if (e <= 0.001) return;

      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, 'rgba(36, 25, 16, 0.92)');
      bgGrad.addColorStop(0.58, 'rgba(64, 44, 27, 0.94)');
      bgGrad.addColorStop(1, 'rgba(92, 63, 37, 0.96)');

      if (e >= 0.998) {
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);
        return;
      }

      // Closing frame from the 4 outer edges inward toward the center (even-odd hole)
      const holeW = width * (1 - e);
      const holeH = height * (1 - e);
      const holeX = (width - holeW) / 2;
      const holeY = (height - holeH) / 2;
      const holeR = Math.min(holeW, holeH) * 0.14;

      ctx.save();
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.roundRect(holeX, holeY, Math.max(0, holeW), Math.max(0, holeH), Math.max(0, holeR));
      ctx.fill('evenodd');

      // Soft feathered earth rings along the advancing inner border so there is no harsh edge
      const bands = [
        { inset: 0, widthPx: 44, alpha: 0.24 },
        { inset: 14, widthPx: 28, alpha: 0.18 },
        { inset: 28, widthPx: 18, alpha: 0.11 },
      ];
      for (const b of bands) {
        const bw = holeW - b.inset * 2;
        const bh = holeH - b.inset * 2;
        if (bw <= 4 || bh <= 4) continue;
        ctx.strokeStyle = `rgba(74, 50, 30, ${b.alpha * Math.sin(e * Math.PI)})`;
        ctx.lineWidth = b.widthPx;
        ctx.beginPath();
        ctx.roundRect(
          holeX + b.inset,
          holeY + b.inset,
          bw,
          bh,
          Math.max(0, Math.min(bw, bh) * 0.14)
        );
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawWindowsOnBlock = (
      x: number,
      topY: number,
      w: number,
      h: number,
      floorH: number,
      winProgress: number,
      seed: number,
      wideRibbon = false
    ) => {
      if (winProgress <= 0 || h < floorH * 0.85) return;
      const floors = Math.floor(h / floorH);
      if (wideRibbon) {
        const winH = Math.max(5, Math.floor(floorH * 0.44));
        for (let f = 0; f < floors; f++) {
          const fy = topY + h - (f + 1) * floorH + (floorH - winH) * 0.55;
          ctx.fillStyle =
            (f + seed) % 2 === 0
              ? `rgba(232, 190, 120, ${0.38 * winProgress})`
              : `rgba(50, 35, 22, ${0.65 * winProgress})`;
          ctx.fillRect(x + 6, fy, Math.max(8, w - 12), winH);
        }
        return;
      }

      const cols = w >= 66 ? 3 : w >= 42 ? 2 : 1;
      const gap = 6;
      const winW = Math.max(5, Math.floor((w - 14 - (cols - 1) * gap) / cols));
      const winH = Math.max(5, Math.floor(floorH * 0.5));
      for (let f = 0; f < floors; f++) {
        const fy = topY + h - (f + 1) * floorH + (floorH - winH) * 0.55;
        for (let c = 0; c < cols; c++) {
          const fx = x + 7 + c * (winW + gap);
          const lit = (f * 3 + c + seed) % 3 === 0;
          ctx.fillStyle = lit
            ? `rgba(234, 192, 122, ${0.46 * winProgress})`
            : `rgba(48, 34, 22, ${0.68 * winProgress})`;
          ctx.fillRect(fx, fy, winW, winH);
        }
      }
    };

    const drawTowerCrane = (
      spec: BuildingSpec,
      bx: number,
      bw: number,
      groundY: number,
      baseBottom: number,
      totalH: number,
      floorH: number,
      progress: number,
      isActive: boolean,
      floorIndex: number,
      subP: number,
      sideDir: 1 | -1
    ) => {
      // Mast sits cleanly alongside the building, extending above total roof height
      const mastX = sideDir === 1 ? bx + bw + 13 : bx - 13;
      const mastTopY = baseBottom - totalH - 42;
      const jibY = mastTopY + 8;
      const jibReachOver = bw + 26; // reaches from base staging pile across building width
      const counterLen = 28;
      const isComplete = progress >= 0.99;

      ctx.save();

      // Tower mast lattice (no jitter, crisp architectural amber steel)
      ctx.strokeStyle = '#C99236';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mastX - 3.5, groundY - 2);
      ctx.lineTo(mastX - 3.5, mastTopY);
      ctx.moveTo(mastX + 3.5, groundY - 2);
      ctx.lineTo(mastX + 3.5, mastTopY);
      ctx.stroke();

      // Cross bracing on mast
      ctx.strokeStyle = 'rgba(217, 158, 58, 0.72)';
      ctx.lineWidth = 0.95;
      const braceStep = 14;
      ctx.beginPath();
      for (let y = groundY - 2; y > mastTopY + braceStep; y -= braceStep) {
        ctx.moveTo(mastX - 3.5, y);
        ctx.lineTo(mastX + 3.5, y - braceStep);
        ctx.moveTo(mastX + 3.5, y);
        ctx.lineTo(mastX - 3.5, y - braceStep);
      }
      ctx.stroke();

      // Compute smooth jib swing factor and trolley position synced to the active floor delivery
      // dirToBuild points from mast over the building; pickup side is slightly beyond mast edge
      const dirToBuild = sideDir === 1 ? -1 : 1;
      const stagingGroundX = mastX - dirToBuild * 18;
      const buildCenterX = bx + bw * 0.5;
      const targetFloorTopY = baseBottom - (floorIndex + 1) * floorH;

      // Active crane delivery cycle (slow, steady, zero trembling):
      // 0.00 -> 0.14: swing to staging pile & lower hook to attach material
      // 0.14 -> 0.42: hoist material straight up from base to above target floor
      // 0.42 -> 0.68: rotate jib slowly across building & position over target floor
      // 0.68 -> 0.86: lower material smoothly onto target floor
      // 0.86 -> 1.00: material seated, hook releases & lifts gently back up
      let jibScale = 1; // horizontal foreshortening for subtle 2D jib rotation feel
      let hookX = buildCenterX;
      let hookY = jibY + 28;
      let carrying = false;
      let cargoAlpha = 1;

      if (isActive && !isComplete && progress >= 0.08 && progress < 0.92) {
        const hoistTopY = Math.min(jibY + 22, targetFloorTopY - 22);
        const pickY = groundY - 12;

        if (subP < 0.14) {
          const t = easeInOutQuad(subP / 0.14);
          jibScale = 0.78 + t * 0.16;
          hookX = stagingGroundX;
          hookY = jibY + 28 + t * (pickY - (jibY + 28));
        } else if (subP < 0.42) {
          const t = easeInOutCubic((subP - 0.14) / 0.28);
          jibScale = 0.94;
          hookX = stagingGroundX;
          hookY = pickY - t * (pickY - hoistTopY);
          carrying = true;
        } else if (subP < 0.68) {
          const t = easeInOutCubic((subP - 0.42) / 0.26);
          // Slight gentle foreshortening curve while jib rotates slowly toward building
          jibScale = 0.94 + Math.sin(t * Math.PI) * 0.06;
          hookX = stagingGroundX + t * (buildCenterX - stagingGroundX);
          hookY = hoistTopY;
          carrying = true;
        } else if (subP < 0.86) {
          const t = easeInOutCubic((subP - 0.68) / 0.18);
          jibScale = 1;
          hookX = buildCenterX;
          hookY = hoistTopY + t * (targetFloorTopY - hoistTopY);
          carrying = true;
        } else {
          const t = easeOutCubic((subP - 0.86) / 0.14);
          jibScale = 1;
          hookX = buildCenterX;
          hookY = targetFloorTopY - t * 24;
          carrying = t < 0.45;
          cargoAlpha = 1 - t;
        }
      } else {
        // Parked calmly at top of tower
        jibScale = 0.92;
        hookX = mastX + dirToBuild * (bw * 0.46) * jibScale;
        hookY = jibY + 24;
      }

      const jibTipX = mastX + dirToBuild * jibReachOver * jibScale;
      const counterTipX = mastX - dirToBuild * counterLen * jibScale;

      // Apex tower peak & stay cables
      const apexY = mastTopY - 12;
      ctx.strokeStyle = '#DF9E3A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mastX - 3, mastTopY);
      ctx.lineTo(mastX, apexY);
      ctx.lineTo(mastX + 3, mastTopY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(228, 198, 152, 0.52)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mastX, apexY);
      ctx.lineTo(jibTipX - dirToBuild * 10, jibY);
      ctx.moveTo(mastX, apexY);
      ctx.lineTo(counterTipX, jibY);
      ctx.stroke();

      // Main jib (lança) & counter-jib (contralança)
      ctx.strokeStyle = '#E0A13C';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(counterTipX, jibY);
      ctx.lineTo(jibTipX, jibY);
      ctx.stroke();

      // Thin upper truss chord on jib
      ctx.strokeStyle = 'rgba(224, 161, 60, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(counterTipX + dirToBuild * 4, jibY - 4);
      ctx.lineTo(jibTipX - dirToBuild * 6, jibY - 4);
      ctx.stroke();

      // Concrete counterweight block on counter-jib
      const cwX = counterTipX + (dirToBuild === 1 ? 0 : -11);
      ctx.fillStyle = '#57402B';
      ctx.fillRect(cwX, jibY - 2, 11, 8);
      ctx.fillStyle = '#73563A';
      ctx.fillRect(cwX, jibY - 2, 11, 3);

      // Operator cab near mast/jib junction
      ctx.fillStyle = '#3B2B1E';
      ctx.fillRect(mastX - 4.5, jibY + 1, 9, 8);
      ctx.fillStyle = 'rgba(232, 194, 128, 0.55)';
      ctx.fillRect(mastX + (dirToBuild === 1 ? 0.5 : -3.5), jibY + 2.5, 3, 4);

      // Subtle staging pile of beams/blocks at base of active crane
      if (isActive && !isComplete) {
        ctx.fillStyle = '#7C5D3D';
        ctx.fillRect(stagingGroundX - 10, groundY - 5, 20, 4);
        ctx.fillStyle = '#9C7A52';
        ctx.fillRect(stagingGroundX - 8, groundY - 9, 16, 3.5);
      }

      // Trolley riding smoothly along jib directly above the hook
      const clampedTrolleyX =
        dirToBuild === 1
          ? Math.max(counterTipX + 4, Math.min(jibTipX - 4, hookX))
          : Math.max(jibTipX + 4, Math.min(counterTipX - 4, hookX));

      ctx.fillStyle = '#332418';
      ctx.fillRect(clampedTrolleyX - 3.5, jibY + 1, 7, 4);

      // Hoist cable & hook block
      ctx.strokeStyle = 'rgba(238, 218, 186, 0.78)';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(clampedTrolleyX, jibY + 4);
      ctx.lineTo(hookX, hookY - 4);
      ctx.stroke();

      // Hook
      ctx.fillStyle = '#6E4624';
      ctx.fillRect(hookX - 3, hookY - 4, 6, 4.5);
      ctx.strokeStyle = '#E6C285';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(hookX, hookY + 2, 2.2, 0, Math.PI * 1.1);
      ctx.stroke();

      // Suspended construction material (alternating beam / block / panel per floor)
      if (carrying) {
        const cargoTypes: CraneCargoType[] = ['beam', 'block', 'panel'];
        const cargoType = cargoTypes[floorIndex % cargoTypes.length];
        ctx.save();
        ctx.globalAlpha *= cargoAlpha;
        // Sling cables from hook to cargo
        ctx.strokeStyle = 'rgba(232, 208, 172, 0.65)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(hookX, hookY + 2);
        ctx.lineTo(hookX - 9, hookY + 8);
        ctx.moveTo(hookX, hookY + 2);
        ctx.lineTo(hookX + 9, hookY + 8);
        ctx.stroke();

        if (cargoType === 'beam') {
          ctx.fillStyle = '#9C7348';
          ctx.fillRect(hookX - 13, hookY + 8, 26, 4.5);
          ctx.fillStyle = '#C99E67';
          ctx.fillRect(hookX - 13, hookY + 8, 26, 1.5);
        } else if (cargoType === 'block') {
          ctx.fillStyle = '#8E7358';
          ctx.fillRect(hookX - 9, hookY + 7, 18, 9);
          ctx.strokeStyle = '#523B26';
          ctx.lineWidth = 1;
          ctx.strokeRect(hookX - 9, hookY + 7, 18, 9);
        } else {
          ctx.fillStyle = '#B88D5E';
          ctx.fillRect(hookX - 11, hookY + 6, 22, 10);
          ctx.fillStyle = 'rgba(60, 42, 26, 0.55)';
          ctx.fillRect(hookX - 7, hookY + 8.5, 14, 5);
        }
        ctx.restore();
      }

      ctx.restore();
    };

    const drawBuilding = (
      spec: BuildingSpec,
      progress: number,
      isActive: boolean,
      skylineLeft: number,
      skylineWidth: number,
      groundY: number,
      baseBuildingW: number,
      floorH: number,
      nowMs: number,
      buildingIndex: number
    ) => {
      if (progress <= 0) return;
      const bw = Math.round(baseBuildingW * spec.widthFactor);
      const totalH = spec.floors * floorH + 8;
      const bx = Math.round(skylineLeft + skylineWidth * spec.slotRatio - bw / 2);
      const baseBottom = groundY - 6;

      // Foundation pad (0 -> 0.08)
      const padP = clamp01(progress / 0.08);
      ctx.fillStyle = shadeEarth(96, 70, 48, spec.hueShift);
      ctx.fillRect(bx - 6, groundY - 6 * padP, bw + 12, 6 * padP);

      // Compute floor-by-floor rise driven by crane deliveries (0.08 -> 0.92)
      const riseNorm = clamp01((progress - 0.08) / 0.84);
      const floorFloat = riseNorm * spec.floors;
      const completedFloors = Math.min(spec.floors, Math.floor(floorFloat));
      const activeFloorIndex = Math.min(spec.floors - 1, completedFloors);
      const subP = completedFloors >= spec.floors ? 1 : floorFloat - completedFloors;

      // New floor appears smoothly only AFTER the crane lowers the material (subP >= 0.82)
      const emergingFloorFrac =
        progress >= 0.92
          ? 0
          : subP >= 0.82
          ? easeOutCubic((subP - 0.82) / 0.18)
          : 0;
      const effectiveFloors =
        progress >= 0.92 ? spec.floors : completedFloors + emergingFloorFrac;
      const currentH = effectiveFloors > 0 ? Math.max(4, effectiveFloors * floorH) : 0;
      const topY = baseBottom - currentH;
      const winP = clamp01((progress - 0.35) / 0.5);
      const seed = Math.round(spec.slotRatio * 100);

      if (currentH > 0) {
        if (spec.format === 'twin_blocks') {
          const gap = Math.max(6, Math.round(bw * 0.16));
          const halfW = Math.floor((bw - gap) / 2);
          const hLeft = currentH;
          const hRight = Math.max(4, currentH * 0.86);

          ctx.fillStyle = shadeEarth(138, 100, 68, spec.hueShift);
          ctx.fillRect(bx, baseBottom - hLeft, halfW, hLeft);
          ctx.fillStyle = shadeEarth(84, 58, 38, spec.hueShift);
          ctx.fillRect(bx + halfW - 5, baseBottom - hLeft, 5, hLeft);
          drawWindowsOnBlock(bx, baseBottom - hLeft, halfW - 4, hLeft, floorH, winP, seed);

          const rx = bx + halfW + gap;
          ctx.fillStyle = shadeEarth(130, 94, 62, spec.hueShift);
          ctx.fillRect(rx, baseBottom - hRight, halfW, hRight);
          ctx.fillStyle = shadeEarth(80, 56, 36, spec.hueShift);
          ctx.fillRect(rx + halfW - 5, baseBottom - hRight, 5, hRight);
          drawWindowsOnBlock(rx, baseBottom - hRight, halfW - 4, hRight, floorH, winP, seed + 2);

          if (riseNorm > 0.6) {
            const bridgeY = baseBottom - hRight * 0.62;
            ctx.fillStyle = shadeEarth(104, 74, 50, spec.hueShift);
            ctx.fillRect(bx + halfW, bridgeY, gap, Math.max(6, floorH * 0.55));
          }
        } else if (spec.format === 'stepped_tower') {
          const tier1Draw = Math.min(currentH, totalH * 0.52);
          ctx.fillStyle = shadeEarth(142, 104, 70, spec.hueShift);
          ctx.fillRect(bx, baseBottom - tier1Draw, bw, tier1Draw);
          ctx.fillStyle = shadeEarth(86, 60, 38, spec.hueShift);
          ctx.fillRect(bx + bw - 8, baseBottom - tier1Draw, 8, tier1Draw);
          drawWindowsOnBlock(bx, baseBottom - tier1Draw, bw - 6, tier1Draw, floorH, winP, seed);

          if (currentH > totalH * 0.52) {
            const tier2W = Math.round(bw * 0.72);
            const tier2X = bx + Math.round((bw - tier2W) / 2);
            const tier2H = Math.min(currentH - totalH * 0.52, totalH * 0.28);
            const t2Bottom = baseBottom - totalH * 0.52;
            ctx.fillStyle = shadeEarth(152, 112, 76, spec.hueShift);
            ctx.fillRect(tier2X, t2Bottom - tier2H, tier2W, tier2H);
            ctx.fillStyle = shadeEarth(88, 62, 40, spec.hueShift);
            ctx.fillRect(tier2X + tier2W - 6, t2Bottom - tier2H, 6, tier2H);
            drawWindowsOnBlock(tier2X, t2Bottom - tier2H, tier2W - 5, tier2H, floorH, winP, seed + 1);
          }

          if (currentH > totalH * 0.8) {
            const tier3W = Math.round(bw * 0.44);
            const tier3X = bx + Math.round((bw - tier3W) / 2);
            const tier3H = currentH - totalH * 0.8;
            const t3Bottom = baseBottom - totalH * 0.8;
            ctx.fillStyle = shadeEarth(162, 122, 82, spec.hueShift);
            ctx.fillRect(tier3X, t3Bottom - tier3H, tier3W, tier3H);
            drawWindowsOnBlock(tier3X, t3Bottom - tier3H, tier3W, tier3H, floorH, winP, seed + 3);
          }
        } else {
          ctx.fillStyle = shadeEarth(142, 104, 70, spec.hueShift);
          ctx.fillRect(bx, topY, bw, currentH);
          ctx.fillStyle = shadeEarth(84, 58, 38, spec.hueShift);
          ctx.fillRect(bx + bw - Math.min(9, bw * 0.22), topY, Math.min(9, bw * 0.22), currentH);

          // Floor slabs
          const slabCount = Math.floor(effectiveFloors);
          ctx.fillStyle = shadeEarth(108, 78, 52, spec.hueShift);
          for (let f = 1; f <= slabCount; f++) {
            ctx.fillRect(bx - 1, baseBottom - f * floorH, bw + 2, 2.5);
          }

          drawWindowsOnBlock(
            bx,
            topY,
            bw - 6,
            currentH,
            floorH,
            winP,
            seed,
            spec.format === 'wide_low'
          );

          if (spec.format === 'gable_warehouse' && riseNorm > 0.35) {
            const doorW = Math.round(bw * 0.34);
            const doorH = Math.min(currentH * 0.55, floorH * 1.4);
            ctx.fillStyle = '#3F2D1E';
            ctx.fillRect(bx + (bw - doorW) / 2, baseBottom - doorH, doorW, doorH);
            ctx.strokeStyle = 'rgba(205, 168, 122, 0.35)';
            ctx.lineWidth = 1;
            for (let dy = 6; dy < doorH; dy += 6) {
              ctx.beginPath();
              ctx.moveTo(bx + (bw - doorW) / 2, baseBottom - dy);
              ctx.lineTo(bx + (bw + doorW) / 2, baseBottom - dy);
              ctx.stroke();
            }
          }
        }

        // Scaffolding while actively building
        if (progress < 0.94) {
          ctx.strokeStyle = 'rgba(206, 168, 120, 0.44)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(bx - 5, baseBottom);
          ctx.lineTo(bx - 5, topY - 8);
          ctx.moveTo(bx + bw + 5, baseBottom);
          ctx.lineTo(bx + bw + 5, topY - 8);
          for (let sy = baseBottom - floorH; sy > topY; sy -= floorH) {
            ctx.moveTo(bx - 5, sy);
            ctx.lineTo(bx + bw + 5, sy);
          }
          ctx.stroke();
        }
      }

      // Signature rooftop feature once building reaches finishing stage
      if (progress >= 0.9) {
        const capP = clamp01((progress - 0.9) / 0.1);
        ctx.save();
        ctx.globalAlpha *= capP;

        if (spec.format === 'water_tank') {
          const legH = 11;
          const tankW = Math.min(bw * 0.56, 30);
          const tankH = 14;
          const tx = bx + (bw - tankW) / 2;
          ctx.strokeStyle = '#4E3724';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(tx + 3, topY);
          ctx.lineTo(tx + 5, topY - legH);
          ctx.moveTo(tx + tankW - 3, topY);
          ctx.lineTo(tx + tankW - 5, topY - legH);
          ctx.stroke();
          ctx.fillStyle = '#8F6F4E';
          ctx.fillRect(tx, topY - legH - tankH, tankW, tankH);
          ctx.fillStyle = '#6A4E33';
          ctx.fillRect(tx - 2, topY - legH - tankH - 3, tankW + 4, 3);
        } else if (spec.format === 'gable_warehouse') {
          ctx.fillStyle = shadeEarth(106, 68, 42, spec.hueShift);
          ctx.beginPath();
          ctx.moveTo(bx - 4, topY);
          ctx.lineTo(bx + bw / 2, topY - 18);
          ctx.lineTo(bx + bw + 4, topY);
          ctx.closePath();
          ctx.fill();
        } else if (spec.format === 'tall_slim') {
          ctx.fillStyle = shadeEarth(104, 74, 50, spec.hueShift);
          ctx.fillRect(bx - 2, topY - 5, bw + 4, 5);
          ctx.strokeStyle = '#D9B178';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(bx + bw / 2, topY - 5);
          ctx.lineTo(bx + bw / 2, topY - 24);
          ctx.stroke();
          const blink = 0.4 + 0.6 * Math.sin(nowMs * 0.004 + seed);
          ctx.fillStyle = `rgba(239, 118, 68, ${blink})`;
          ctx.beginPath();
          ctx.arc(bx + bw / 2, topY - 25, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = shadeEarth(102, 72, 48, spec.hueShift);
          ctx.fillRect(bx - 2, topY - 4, bw + 4, 4);
        }

        ctx.restore();
      }

      // Tower crane actively constructs every building in progress;
      // stays calmly parked atop finished crane_top buildings as part of the skyline.
      const sideDir: 1 | -1 = buildingIndex >= Math.floor(MAX_CITY_BUILDINGS / 2) ? -1 : 1;
      if (isActive || spec.format === 'crane_top') {
        drawTowerCrane(
          spec,
          bx,
          bw,
          groundY,
          baseBottom,
          spec.floors * floorH,
          floorH,
          progress,
          isActive,
          activeFloorIndex,
          subP,
          sideDir
        );
      }
    };

    const drawDumpTruck = (
      x: number,
      groundY: number,
      scale: number,
      fillRatio: number,
      moving: boolean,
      wheelSpin: number
    ) => {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(scale, scale);

      const bounce = moving ? Math.sin(wheelSpin * 2.5) * 1.1 : 0;
      ctx.translate(0, bounce);

      ctx.fillStyle = 'rgba(20, 12, 7, 0.46)';
      ctx.beginPath();
      ctx.ellipse(0, 2 - bounce, 68, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      if (fillRatio > 0.03) {
        const moundH = Math.min(1, fillRatio) * 30;
        ctx.fillStyle = '#C79B63';
        ctx.beginPath();
        ctx.moveTo(-54, -26);
        ctx.quadraticCurveTo(-22, -26 - moundH - 4, 9, -26);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#DBB47B';
        ctx.beginPath();
        ctx.moveTo(-42, -26);
        ctx.quadraticCurveTo(-20, -26 - moundH, 2, -26);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = '#7A4F2B';
      ctx.beginPath();
      ctx.moveTo(-60, -22);
      ctx.lineTo(-56, -46);
      ctx.lineTo(12, -46);
      ctx.lineTo(14, -22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4A2F19';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#603D20';
      ctx.fillRect(-44, -44, 4, 21);
      ctx.fillRect(-26, -44, 4, 21);
      ctx.fillRect(-8, -44, 4, 21);

      ctx.fillStyle = '#2B2017';
      ctx.fillRect(-58, -22, 114, 9);

      ctx.fillStyle = '#B87A35';
      ctx.beginPath();
      ctx.moveTo(16, -22);
      ctx.lineTo(16, -50);
      ctx.lineTo(44, -50);
      ctx.lineTo(54, -34);
      ctx.lineTo(54, -22);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#3B2C20';
      ctx.beginPath();
      ctx.moveTo(22, -45);
      ctx.lineTo(41, -45);
      ctx.lineTo(48, -34);
      ctx.lineTo(22, -34);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#C6956B';
      ctx.beginPath();
      ctx.arc(31, -38.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(31, -39.5, 4.1, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(26, -39.6, 10, 1.5);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(27, -35, 8, 2);

      for (const wx of [-42, -16, 36]) {
        ctx.save();
        ctx.translate(wx, -11);
        ctx.rotate(wheelSpin);
        ctx.fillStyle = '#1E1611';
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8A6743';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3A281A';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(4, 0);
        ctx.moveTo(0, -4);
        ctx.lineTo(0, 4);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    };

    const drawExcavator = (
      x: number,
      groundY: number,
      scale: number,
      scoopPhase: number,
      mode: 'digging' | 'waiting' | 'retreating' | 'entering',
      nowMs: number
    ): { bucketX: number; bucketY: number; dumping: boolean } => {
      let boomAngle = -0.95;
      let stickAngle = 1.15;
      let bucketAngle = 0.25;
      let dumping = false;
      let hasSand = false;

      if (mode === 'retreating' || mode === 'entering') {
        boomAngle = -1.12;
        stickAngle = 1.38;
        bucketAngle = -0.1;
      } else if (mode === 'waiting') {
        boomAngle = -1.18 + Math.sin(nowMs * 0.002) * 0.025;
        stickAngle = 0.62;
        bucketAngle = -0.15;
      } else if (scoopPhase < 0.26) {
        const t = scoopPhase / 0.26;
        boomAngle = -0.88 + t * 0.14;
        stickAngle = 1.95 + t * 0.28;
        bucketAngle = -0.35 + t * 0.9;
      } else if (scoopPhase < 0.52) {
        const t = (scoopPhase - 0.26) / 0.26;
        boomAngle = -0.74 + t * 0.18;
        stickAngle = 2.23 - t * 1.73;
        bucketAngle = 0.55 - t * 0.2;
        hasSand = true;
      } else if (scoopPhase < 0.8) {
        const t = (scoopPhase - 0.52) / 0.28;
        boomAngle = -0.56 + t * 0.06;
        stickAngle = 0.5 - t * 0.06;
        bucketAngle = 0.35 - t * 1.15;
        dumping = t > 0.16 && t < 0.86;
        hasSand = t < 0.62;
      } else {
        const t = (scoopPhase - 0.8) / 0.2;
        boomAngle = -0.5 - t * 0.38;
        stickAngle = 0.44 + t * 1.51;
        bucketAngle = -0.8 + t * 0.45;
      }

      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(scale, scale);

      ctx.fillStyle = 'rgba(20, 12, 7, 0.48)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 54, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#241A13';
      ctx.beginPath();
      ctx.roundRect(-42, -16, 84, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#6B5239';
      for (const tx of [-28, -10, 8, 26]) {
        ctx.beginPath();
        ctx.arc(tx, -8, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      const rumble =
        mode === 'retreating' || mode === 'entering'
          ? Math.sin(nowMs * 0.03) * 0.9
          : Math.sin(nowMs * 0.015) * 0.35;
      ctx.translate(0, rumble);

      ctx.fillStyle = '#C98A2E';
      ctx.beginPath();
      ctx.roundRect(-36, -38, 66, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#5C3C20';
      ctx.fillRect(-38, -36, 18, 18);

      ctx.fillStyle = '#DF9E3A';
      ctx.beginPath();
      ctx.moveTo(-14, -38);
      ctx.lineTo(-10, -64);
      ctx.lineTo(18, -64);
      ctx.lineTo(24, -38);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#33251B';
      ctx.beginPath();
      ctx.moveTo(-6, -42);
      ctx.lineTo(-4, -59);
      ctx.lineTo(14, -59);
      ctx.lineTo(19, -42);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#C6956B';
      ctx.beginPath();
      ctx.arc(5, -50, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(5, -51, 3.6, Math.PI, 0);
      ctx.fill();

      const blink = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
      ctx.fillStyle = `rgba(255, 198, 70, ${blink})`;
      ctx.beginPath();
      ctx.arc(2, -67, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(22, -32);
      ctx.rotate(boomAngle);
      ctx.fillStyle = '#C98A2E';
      ctx.strokeStyle = '#5A3A1B';
      ctx.lineWidth = 1.6;
      ctx.fillRect(0, -6, 72, 12);
      ctx.strokeRect(0, -6, 72, 12);

      ctx.translate(72, 0);
      ctx.rotate(stickAngle);
      ctx.fillStyle = '#B87826';
      ctx.fillRect(0, -4.5, 58, 9);
      ctx.strokeRect(0, -4.5, 58, 9);

      ctx.translate(58, 0);
      ctx.rotate(bucketAngle);
      ctx.fillStyle = '#3B2B1E';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(20, -2);
      ctx.lineTo(17, 14);
      ctx.lineTo(2, 10);
      ctx.closePath();
      ctx.fill();

      if (hasSand) {
        ctx.fillStyle = '#D9B178';
        ctx.beginPath();
        ctx.arc(10, 3, 6.5, Math.PI, 0);
        ctx.fill();
      }

      const matrix = ctx.getTransform();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const bucketX = (matrix.e + 12 * matrix.a + 8 * matrix.c) / dpr;
      const bucketY = (matrix.f + 12 * matrix.b + 8 * matrix.d) / dpr;

      ctx.restore();
      return { bucketX, bucketY, dumping };
    };

    const drawWheelbarrowWorker = (
      x: number,
      dir: 1 | -1,
      groundY: number,
      scale: number
    ) => {
      const legSwing = Math.sin(wheelbarrowWorker.phase) * 4 * scale;
      const bob = Math.abs(Math.sin(wheelbarrowWorker.phase)) * 1.8 * scale;

      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(dir, 1);

      ctx.save();
      ctx.translate(0, -bob);
      ctx.strokeStyle = '#3A2A1E';
      ctx.lineWidth = 2.3 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(-legSwing, 0);
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(legSwing, 0);
      ctx.stroke();

      ctx.fillStyle = '#D97706';
      ctx.fillRect(-4 * scale, -18 * scale, 8 * scale, 10 * scale);
      ctx.strokeStyle = '#C6956B';
      ctx.lineWidth = 1.9 * scale;
      ctx.beginPath();
      ctx.moveTo(2 * scale, -15 * scale);
      ctx.lineTo(10 * scale, -11 * scale);
      ctx.stroke();
      ctx.fillStyle = '#C6956B';
      ctx.beginPath();
      ctx.arc(0, -21.5 * scale, 3.2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#EAB308';
      ctx.beginPath();
      ctx.arc(0, -22.5 * scale, 3.8 * scale, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-4.5 * scale, -22.8 * scale, 9 * scale, 1.5 * scale);
      ctx.restore();

      ctx.strokeStyle = '#4E3724';
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.moveTo(9 * scale, -11 * scale);
      ctx.lineTo(24 * scale, -5 * scale);
      ctx.moveTo(15 * scale, -8 * scale);
      ctx.lineTo(14 * scale, 0);
      ctx.stroke();

      ctx.fillStyle = '#6E4726';
      ctx.beginPath();
      ctx.moveTo(12 * scale, -11 * scale);
      ctx.lineTo(26 * scale, -11 * scale);
      ctx.lineTo(23 * scale, -5 * scale);
      ctx.lineTo(13 * scale, -6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#D9B178';
      ctx.beginPath();
      ctx.arc(19 * scale, -11 * scale, 5.2 * scale, Math.PI, 0);
      ctx.fill();

      ctx.save();
      ctx.translate(25 * scale, -3.5 * scale);
      ctx.rotate(wheelbarrowWorker.wheelAngle);
      ctx.fillStyle = '#1E1611';
      ctx.beginPath();
      ctx.arc(0, 0, 3.6 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9C7A52';
      ctx.lineWidth = 0.9 * scale;
      ctx.beginPath();
      ctx.moveTo(-2.5 * scale, 0);
      ctx.lineTo(2.5 * scale, 0);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    const drawBricklayer = (
      x: number,
      groundY: number,
      scale: number,
      walkingIn: boolean,
      walkPhase: number
    ) => {
      const brickW = 6.2 * scale;
      const brickH = 3.2 * scale;
      const brickGap = 0.8 * scale;
      const wallStartX = 12 * scale;
      const pileX = -16 * scale;
      const pileY = -3.2 * scale;

      ctx.save();
      ctx.translate(x, groundY);

      if (!walkingIn) {
        // Supply stack of loose bricks beside the mason
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            ctx.fillStyle = (r + c) % 2 === 0 ? '#A45032' : '#B8623E';
            ctx.fillRect(
              pileX + c * (brickW + 1),
              -(r + 1) * (brickH + 0.3),
              brickW,
              brickH - 0.3
            );
          }
        }

        // Wall of 10 bricks per row, filled strictly left-to-right, row-by-row.
        // Smooth horizontal slide/fade when moving on to the next wall stretch.
        const shiftP = bricklayer.shifting ? easeInOutCubic(bricklayer.shiftMs / WALL_SHIFT_MS) : 0;
        const wallAlpha = bricklayer.shifting ? 1 - shiftP : 1;
        const wallOffsetX = bricklayer.shifting ? -shiftP * 28 * scale : 0;

        ctx.save();
        ctx.globalAlpha *= wallAlpha;
        ctx.translate(wallOffsetX, 0);

        for (let i = 0; i < bricklayer.placedCount; i++) {
          const row = Math.floor(i / WALL_COLS);
          const col = i % WALL_COLS;
          const stagger = row % 2 === 1 ? brickW * 0.38 : 0;
          const bx = wallStartX + col * (brickW + brickGap) + stagger;
          const by = -(row + 1) * (brickH + 0.8 * scale);

          // Thin mortar bed under each brick
          ctx.fillStyle = '#B8A893';
          ctx.fillRect(bx - 0.3, by + brickH - 0.2, brickW + 0.6, 0.9 * scale);

          // Fixed brick stays permanently in place
          ctx.fillStyle = (row + col) % 2 === 0 ? '#A45032' : '#B8623E';
          ctx.fillRect(bx, by, brickW, brickH);
        }
        ctx.restore();
      }

      // Compute calm single-brick motion path (NO bobbing up and down in place)
      let handX = 8 * scale;
      let handY = -12 * scale;
      let showMovingBrick = false;
      let movingBrickX = 0;
      let movingBrickY = 0;
      let holdingTrowel = true;

      if (!walkingIn && !bricklayer.shifting) {
        const idx = bricklayer.placedCount;
        const targetRow = Math.floor(idx / WALL_COLS);
        const targetCol = idx % WALL_COLS;
        const stagger = targetRow % 2 === 1 ? brickW * 0.38 : 0;
        const targetX = wallStartX + targetCol * (brickW + brickGap) + stagger;
        const targetY = -(targetRow + 1) * (brickH + 0.8 * scale);

        const tMs = bricklayer.brickClockMs;
        if (tMs < 850) {
          // Reach smoothly down to the pile to pick one brick
          const t = easeInOutQuad(tMs / 850);
          handX = 6 * scale + t * (pileX + brickW - 6 * scale);
          handY = -12 * scale + t * (pileY - (-12 * scale));
          holdingTrowel = false;
        } else if (tMs < 2150) {
          // Carry that single brick in one continuous smooth arc to its final slot
          const t = easeInOutCubic((tMs - 850) / 1300);
          const liftArc = Math.sin(t * Math.PI) * 14 * scale;
          movingBrickX = pileX + t * (targetX - pileX);
          movingBrickY = pileY + t * (targetY - pileY) - liftArc;
          handX = movingBrickX + brickW * 0.5;
          handY = movingBrickY;
          showMovingBrick = true;
          holdingTrowel = false;
        } else if (tMs < 2950) {
          // Gently rest and press the brick flat into its final bed
          const t = easeOutCubic((tMs - 2150) / 800);
          movingBrickX = targetX;
          movingBrickY = targetY - (1 - t) * 4.5 * scale;
          handX = movingBrickX + brickW * 0.5;
          handY = movingBrickY - 0.5 * scale;
          showMovingBrick = true;
          holdingTrowel = false;
        } else {
          // Small calm pause: spread mortar / check level across the just-placed brick
          const t = clamp01((tMs - 2950) / (BRICK_CYCLE_MS - 2950));
          handX = targetX + (0.2 + t * 0.65) * brickW;
          handY = targetY - 1.5 * scale;
          holdingTrowel = true;
        }
      }

      const legSwing = walkingIn ? Math.sin(walkPhase) * 3.8 * scale : 0;
      const bodyBob = walkingIn ? Math.abs(Math.sin(walkPhase)) * 1.8 * scale : 0;

      ctx.save();
      ctx.translate(0, -bodyBob);

      // Legs
      ctx.strokeStyle = '#3A2A1E';
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(walkingIn ? -legSwing : -3 * scale, 0);
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(walkingIn ? legSwing : 3 * scale, 0);
      ctx.stroke();

      // Orange vest
      ctx.fillStyle = '#EA580C';
      ctx.fillRect(-4 * scale, -18 * scale, 8 * scale, 10 * scale);

      // Arm moving calmly to pick/carry/seat/level
      ctx.strokeStyle = '#C6956B';
      ctx.lineWidth = 1.9 * scale;
      ctx.beginPath();
      ctx.moveTo(1.5 * scale, -14 * scale);
      ctx.lineTo(walkingIn ? 6 * scale : handX, walkingIn ? -10 * scale : handY);
      ctx.stroke();

      if (showMovingBrick) {
        ctx.fillStyle = '#C06640';
        ctx.fillRect(movingBrickX, movingBrickY, brickW, brickH);
      } else if (holdingTrowel && !walkingIn) {
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(handX, handY - 1 * scale, 4.2 * scale, 1.8 * scale);
      }

      // Head + orange hard hat
      ctx.fillStyle = '#C6956B';
      ctx.beginPath();
      ctx.arc(0, -21.5 * scale, 3.2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.arc(0, -22.5 * scale, 3.8 * scale, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-4.5 * scale, -22.8 * scale, 9 * scale, 1.5 * scale);

      ctx.restore();
      ctx.restore();
    };

    const drawEngineer = (
      x: number,
      groundY: number,
      scale: number,
      walkingIn: boolean,
      walkPhase: number
    ) => {
      const lookUp = !walkingIn && Math.sin(engineer.phase * 0.6) > 0.55;
      const legSwing = walkingIn ? Math.sin(walkPhase) * 3.6 * scale : 0;
      const bob = walkingIn ? Math.abs(Math.sin(walkPhase)) * 1.6 * scale : 0;

      ctx.save();
      ctx.translate(x, groundY - bob);

      ctx.strokeStyle = '#2B3240';
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.moveTo(0, -9 * scale);
      ctx.lineTo(walkingIn ? -legSwing : -2.5 * scale, 0);
      ctx.moveTo(0, -9 * scale);
      ctx.lineTo(walkingIn ? legSwing : 2.5 * scale, 0);
      ctx.stroke();

      ctx.fillStyle = '#2E435A';
      ctx.fillRect(-4.2 * scale, -19.5 * scale, 8.4 * scale, 11 * scale);

      ctx.strokeStyle = '#C6956B';
      ctx.lineWidth = 1.9 * scale;
      ctx.beginPath();
      ctx.moveTo(2 * scale, -15 * scale);
      ctx.lineTo(8 * scale, -14 * scale);
      ctx.stroke();

      ctx.fillStyle = '#DCEAF5';
      ctx.fillRect(6 * scale, -19 * scale, 10 * scale, 7.5 * scale);
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 0.8 * scale;
      ctx.strokeRect(7 * scale, -17.8 * scale, 8 * scale, 5 * scale);

      const headOffsetY = lookUp ? -23.4 * scale : -22.8 * scale;
      ctx.fillStyle = '#C6956B';
      ctx.beginPath();
      ctx.arc(0, headOffsetY, 3.3 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(0, headOffsetY - 1, 4 * scale, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-4.9 * scale, headOffsetY - 1.2 * scale, 9.8 * scale, 1.6 * scale);

      ctx.restore();
    };

    const drawWaterCooler = (x: number, groundY: number, scale: number) => {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.fillStyle = '#4A3624';
      ctx.fillRect(-5 * scale, -9 * scale, 10 * scale, 9 * scale);
      ctx.fillStyle = 'rgba(96, 165, 250, 0.85)';
      ctx.beginPath();
      ctx.roundRect(-4 * scale, -18 * scale, 8 * scale, 9.5 * scale, 2 * scale);
      ctx.fill();
      ctx.fillStyle = '#E0F2FE';
      ctx.fillRect(-2 * scale, -16 * scale, 2 * scale, 5 * scale);
      ctx.restore();
    };

    const drawDrinkerWorker = (
      x: number,
      isDrinking: boolean,
      walkPhase: number,
      groundY: number,
      scale: number
    ) => {
      const bob = isDrinking ? 0 : Math.abs(Math.sin(walkPhase)) * 2 * scale;
      const legSwing = isDrinking ? 0 : Math.sin(walkPhase) * 3.8 * scale;

      ctx.save();
      ctx.translate(x, groundY - bob);

      ctx.strokeStyle = '#3A2A1E';
      ctx.lineWidth = 2.3 * scale;
      ctx.beginPath();
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(-legSwing, 0);
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(legSwing, 0);
      ctx.stroke();

      ctx.fillStyle = '#CA8A04';
      ctx.fillRect(-4 * scale, -18 * scale, 8 * scale, 10 * scale);

      if (isDrinking) {
        ctx.strokeStyle = '#C6956B';
        ctx.lineWidth = 1.9 * scale;
        ctx.beginPath();
        ctx.moveTo(-2 * scale, -14 * scale);
        ctx.lineTo(-5 * scale, -20.5 * scale);
        ctx.stroke();
        ctx.fillStyle = '#7DD3FC';
        ctx.fillRect(-7 * scale, -22 * scale, 3 * scale, 3.6 * scale);
      }

      ctx.fillStyle = '#C6956B';
      ctx.beginPath();
      ctx.arc(0, -21.5 * scale, 3.2 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, -22.5 * scale, 3.8 * scale, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-4.5 * scale, -22.8 * scale, 9 * scale, 1.5 * scale);

      if (isDrinking) {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.beginPath();
        ctx.arc(-8.5 * scale, -26 * scale, 1.6 * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawCarrierWorker = (
      x: number,
      walkPhase: number,
      groundY: number,
      scale: number
    ) => {
      const bob = Math.abs(Math.sin(walkPhase)) * 2 * scale;
      const legSwing = Math.sin(walkPhase) * 3.8 * scale;

      ctx.save();
      ctx.translate(x, groundY - bob);

      ctx.strokeStyle = '#3A2A1E';
      ctx.lineWidth = 2.3 * scale;
      ctx.beginPath();
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(-legSwing, 0);
      ctx.moveTo(0, -8 * scale);
      ctx.lineTo(legSwing, 0);
      ctx.stroke();

      ctx.fillStyle = '#B45309';
      ctx.fillRect(-4 * scale, -18 * scale, 8 * scale, 10 * scale);

      ctx.fillStyle = '#C49A6C';
      ctx.fillRect(-9 * scale, -19.5 * scale, 18 * scale, 2.6 * scale);

      ctx.fillStyle = '#C6956B';
      ctx.beginPath();
      ctx.arc(0, -21.5 * scale, 3.2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, -22.5 * scale, 3.8 * scale, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-4.5 * scale, -22.8 * scale, 9 * scale, 1.5 * scale);

      ctx.restore();
    };

    const loop = (now: number) => {
      if (paused || finishedCalled) return;
      rafId = requestAnimationFrame(loop);

      if (now - lastDrawTime < FRAME_INTERVAL_MS) return;
      const dt = Math.min(200, Math.max(0, now - lastFrameTime));
      lastFrameTime = now;
      lastDrawTime = now;

      const width = window.innerWidth;
      const height = window.innerHeight;
      const isExiting = exitingRef.current;
      let exitT = 0;

      if (isExiting) {
        if (exitStartRef.current === null) exitStartRef.current = now;
        if (coverExitStartT === null) {
          coverExitStartT = coverT;
          // Retreat smoothly from center back to edges even if tapped mid-transition
          coverExitDurationMs = Math.max(650, Math.min(2200, coverT * 1800));
        }
        const elapsedExit = now - exitStartRef.current;
        exitT = clamp01(elapsedExit / EXIT_DURATION_MS);
        const coverOutT = clamp01(elapsedExit / coverExitDurationMs);
        coverT = Math.max(0, coverExitStartT * (1 - coverOutT));

        if (elapsedExit >= Math.max(EXIT_DURATION_MS, coverExitDurationMs) && !finishedCalled) {
          finishedCalled = true;
          ctx.clearRect(0, 0, width, height);
          if (logosRef.current) logosRef.current.style.opacity = '0';
          onExitedRef.current();
          return;
        }
      } else {
        coverExitStartT = null;
        introClockMs += dt;
        coverT = clamp01(introClockMs / EARTH_COVER_DURATION_MS);

        // 5-minute building clock, truck cycle & crane start ONLY once the full scene is ready
        if (introClockMs >= SCENE_READY_MS) {
          elapsedBuildMs += dt;
          truckCycleMs = (truckCycleMs + dt) % TRUCK_CYCLE_MS;
        }
      }

      // Sync top company logos smoothly (DOM ref — zero React re-renders per frame)
      if (logosRef.current) {
        let logoAlpha = 0;
        if (!isExiting) {
          if (coverT >= LOGO_FADE_START_COVER) {
            logoAlpha = easeOutCubic(
              (coverT - LOGO_FADE_START_COVER) / (1 - LOGO_FADE_START_COVER)
            );
          }
        } else {
          const baseLogoAlpha =
            coverExitStartT !== null && coverExitStartT >= LOGO_FADE_START_COVER
              ? easeOutCubic(
                  (coverExitStartT - LOGO_FADE_START_COVER) / (1 - LOGO_FADE_START_COVER)
                )
              : 0;
          logoAlpha = baseLogoAlpha * Math.max(0, 1 - exitT * 1.35);
        }
        logosRef.current.style.opacity = String(logoAlpha.toFixed(3));
      }

      // Determine truck cycle phase (only once scene is ready)
      const sceneReady = introClockMs >= SCENE_READY_MS;
      let truckState: TruckState = 'loading';
      if (sceneReady) {
        if (truckCycleMs < TRUCK_LOADING_END_MS) {
          truckState = 'loading';
        } else if (truckCycleMs < TRUCK_DEPART_END_MS) {
          truckState = 'departing';
        } else if (truckCycleMs < TRUCK_AWAY_END_MS) {
          truckState = 'away';
        } else {
          truckState = 'returning';
        }
      }

      // Reset city & re-shuffle building formats after MAX_CITY_BUILDINGS complete
      const totalCycleMs = BUILDING_BUILD_DURATION_MS * MAX_CITY_BUILDINGS;
      const cityCycleIndex = Math.floor(elapsedBuildMs / totalCycleMs);
      if (cityCycleIndex !== lastCityCycleIndex) {
        const lastFormat = citySpecs[citySpecs.length - 1]?.format;
        citySpecs = generateCitySpecs(lastFormat);
        lastCityCycleIndex = cityCycleIndex;
      }

      const loopedMs = elapsedBuildMs % totalCycleMs;
      const completedCount = Math.floor(loopedMs / BUILDING_BUILD_DURATION_MS);
      const activeProgress =
        (loopedMs % BUILDING_BUILD_DURATION_MS) / BUILDING_BUILD_DURATION_MS;

      // Clear & draw outside-in earth cover first
      ctx.clearRect(0, 0, width, height);
      drawEarthCoverFrame(width, height, coverT);

      // Don't draw scene actors before earth cover finishes closing in
      const sceneAlpha = isExiting ? Math.max(0, 1 - exitT * exitT) : 1;
      if (introClockMs < EXCAVATOR_ENTER_START_MS) {
        return;
      }

      const groundY = Math.round(height * 0.78);
      const groundFade = segmentProgress(
        introClockMs,
        EXCAVATOR_ENTER_START_MS,
        EXCAVATOR_ENTER_START_MS + GROUND_FADE_MS
      );

      ctx.save();
      ctx.globalAlpha = sceneAlpha * groundFade;

      // Warm ambient earth glow near horizon
      const haze = ctx.createRadialGradient(
        width * 0.5,
        groundY - 40,
        20,
        width * 0.5,
        groundY - 40,
        Math.max(width * 0.55, 280)
      );
      haze.addColorStop(0, 'rgba(208, 156, 94, 0.2)');
      haze.addColorStop(1, 'rgba(208, 156, 94, 0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, width, groundY);

      // City skyline (unique shuffled formats + working tower cranes)
      const skylineWidth = Math.min(width * 0.94, 980);
      const skylineLeft = (width - skylineWidth) / 2;
      const baseBuildingW = Math.max(38, Math.min(78, skylineWidth / 11));
      const floorH = Math.max(13, Math.min(24, (height * 0.44) / 10));

      if (sceneReady) {
        for (let i = 0; i < MAX_CITY_BUILDINGS; i++) {
          if (i < completedCount) {
            drawBuilding(
              citySpecs[i],
              1,
              false,
              skylineLeft,
              skylineWidth,
              groundY,
              baseBuildingW,
              floorH,
              now,
              i
            );
          } else if (i === completedCount) {
            drawBuilding(
              citySpecs[i],
              activeProgress,
              true,
              skylineLeft,
              skylineWidth,
              groundY,
              baseBuildingW,
              floorH,
              now,
              i
            );
          }
        }
      }

      // Ground earth bands
      ctx.fillStyle = '#4B3420';
      ctx.fillRect(0, groundY - 2, width, height - groundY + 4);
      ctx.fillStyle = '#6B4B2E';
      ctx.fillRect(0, groundY + 12, width, height - groundY);

      // Core equipment positions
      const sceneScale = Math.max(0.62, Math.min(1.06, width / 940));
      const centerX = width * 0.5;
      const excavatorBaseX = centerX - 66 * sceneScale;
      const pileX = centerX + 10 * sceneScale;
      const parkedTruckX = centerX + 98 * sceneScale;

      // Active sand mound
      ctx.fillStyle = '#B88952';
      ctx.beginPath();
      ctx.moveTo(pileX - 58 * sceneScale, groundY + 2);
      ctx.quadraticCurveTo(pileX, groundY - 46 * sceneScale, pileX + 56 * sceneScale, groundY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#D1A46B';
      ctx.beginPath();
      ctx.moveTo(pileX - 40 * sceneScale, groundY + 2);
      ctx.quadraticCurveTo(pileX - 4 * sceneScale, groundY - 36 * sceneScale, pileX + 34 * sceneScale, groundY + 2);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Draw entities at full sceneAlpha (each smoothly slides in from off-screen)
      ctx.save();
      ctx.globalAlpha = sceneAlpha;

      // --- Dump Truck (enters from right off-screen during Stage 4) ---
      const truckEnteredP = segmentProgress(introClockMs, TRUCK_ENTER_START_MS, TRUCK_ENTER_END_MS);
      if (introClockMs >= TRUCK_ENTER_START_MS) {
        let truckX = parkedTruckX;
        let truckMoving = false;
        let wheelSpin = 0;

        if (!sceneReady) {
          const eased = easeOutCubic(truckEnteredP);
          truckX = width + 170 * sceneScale - eased * (width + 170 * sceneScale - parkedTruckX);
          truckMoving = truckEnteredP < 0.99;
          wheelSpin = -truckEnteredP * 14;
          truckFill = 0.02;
        } else if (truckState === 'departing') {
          const t =
            (truckCycleMs - TRUCK_LOADING_END_MS) / (TRUCK_DEPART_END_MS - TRUCK_LOADING_END_MS);
          const eased = t * t;
          truckX = parkedTruckX + eased * (width - parkedTruckX + 160 * sceneScale);
          truckMoving = true;
          wheelSpin = t * 18;
        } else if (truckState === 'returning') {
          truckFill = 0.02;
          const t = (truckCycleMs - TRUCK_AWAY_END_MS) / (TRUCK_CYCLE_MS - TRUCK_AWAY_END_MS);
          const eased = 1 - Math.pow(1 - t, 2);
          truckX = width + 160 * sceneScale - eased * (width + 160 * sceneScale - parkedTruckX);
          truckMoving = true;
          wheelSpin = -t * 16;
        } else if (truckState === 'loading') {
          if (!isExiting) {
            scoopClockMs = (scoopClockMs + dt) % SCOOP_DURATION_MS;
          }
          const scoopPhase = scoopClockMs / SCOOP_DURATION_MS;
          if (scoopPhase > 0.65 && !lastScoopCounted) {
            lastScoopCounted = true;
            truckFill = Math.min(1, truckFill + 0.092);
          } else if (scoopPhase < 0.2) {
            lastScoopCounted = false;
          }
          const targetFloor = (truckCycleMs / TRUCK_LOADING_END_MS) * 0.94;
          truckFill = Math.min(1, Math.max(truckFill, targetFloor));
        }

        if (!sceneReady || truckState !== 'away') {
          drawDumpTruck(truckX, groundY + 2, sceneScale, truckFill, truckMoving, wheelSpin);
        }
      }

      // --- Excavator (enters from left off-screen during Stage 2; waits until truck arrives) ---
      const excavatorEnterP = segmentProgress(
        introClockMs,
        EXCAVATOR_ENTER_START_MS,
        EXCAVATOR_ENTER_END_MS
      );
      const excavatorEased = easeOutCubic(excavatorEnterP);
      const excavatorStartOffX = -180 * sceneScale;
      const excavatorBaseAtIntro =
        excavatorStartOffX + excavatorEased * (excavatorBaseX - excavatorStartOffX);
      const retreatOffset = isExiting ? exitT * (excavatorBaseAtIntro + 200 * sceneScale) : 0;
      const excavatorX = excavatorBaseAtIntro - retreatOffset;

      const excavatorMode: 'digging' | 'waiting' | 'retreating' | 'entering' = isExiting
        ? 'retreating'
        : excavatorEnterP < 1
        ? 'entering'
        : sceneReady && truckState === 'loading'
        ? 'digging'
        : 'waiting';

      const scoopPhase = scoopClockMs / SCOOP_DURATION_MS;
      const bucketInfo = drawExcavator(
        excavatorX,
        groundY + 2,
        sceneScale,
        scoopPhase,
        excavatorMode,
        now
      );

      // Sand grains & rising dust puffs while dumping into parked truck
      if (excavatorMode === 'digging' && bucketInfo.dumping) {
        if (sandParticles.length < 40) {
          sandParticles.push({
            x: bucketInfo.bucketX + (Math.random() - 0.5) * 6,
            y: bucketInfo.bucketY,
            vx: (Math.random() - 0.5) * 28,
            vy: 48 + Math.random() * 68,
            size: 2 + Math.random() * 2.2,
            alpha: 0.92,
          });
        }
        if (dustPuffs.length < 18 && Math.random() < 0.45) {
          dustPuffs.push({
            x: parkedTruckX - 24 * sceneScale + (Math.random() - 0.5) * 28 * sceneScale,
            y: groundY - 46 * sceneScale,
            vx: (Math.random() - 0.5) * 16,
            vy: -18 - Math.random() * 22,
            radius: (5 + Math.random() * 6) * sceneScale,
            alpha: 0.34,
          });
        }
      }

      if (sandParticles.length > 0) {
        const nextSand: SandParticle[] = [];
        for (const p of sandParticles) {
          p.x += p.vx * (dt / 1000);
          p.y += p.vy * (dt / 1000);
          p.vy += 125 * (dt / 1000);
          p.alpha -= dt / 800;
          if (p.alpha > 0 && p.y < groundY - 22 * sceneScale) {
            ctx.fillStyle = `rgba(222, 182, 120, ${p.alpha})`;
            ctx.fillRect(p.x, p.y, p.size, p.size);
            nextSand.push(p);
          }
        }
        sandParticles = nextSand;
      }

      if (dustPuffs.length > 0) {
        const nextDust: DustPuff[] = [];
        for (const d of dustPuffs) {
          d.x += d.vx * (dt / 1000);
          d.y += d.vy * (dt / 1000);
          d.radius += 11 * (dt / 1000) * sceneScale;
          d.alpha -= dt / 1500;
          if (d.alpha > 0.01) {
            ctx.fillStyle = `rgba(214, 178, 132, ${d.alpha})`;
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
            ctx.fill();
            nextDust.push(d);
          }
        }
        dustPuffs = nextDust;
      }

      // --- Workers (enter one by one from off-screen during Stage 3) ---
      const workerScale = Math.max(0.75, Math.min(1.12, width / 960));
      const activeSpec = citySpecs[Math.min(completedCount, MAX_CITY_BUILDINGS - 1)];
      const activeBuildingX = skylineLeft + skylineWidth * activeSpec.slotRatio;
      const waterCoolerX = Math.min(width - 44, width * 0.86);

      if (groundFade > 0.2) {
        ctx.save();
        ctx.globalAlpha *= groundFade;
        drawWaterCooler(waterCoolerX, groundY + 12, workerScale);
        ctx.restore();
      }

      // 1) Wheelbarrow worker enters from left
      if (introClockMs >= WORKER_WB_START_MS) {
        const p = segmentProgress(introClockMs, WORKER_WB_START_MS, WORKER_WB_END_MS);
        const homeX = wheelbarrowWorker.xRatio * width;
        if (p < 1) {
          const x = -50 + easeOutCubic(p) * (homeX + 50);
          if (!isExiting) {
            wheelbarrowWorker.phase += dt * 0.013;
            wheelbarrowWorker.wheelAngle += dt * 0.018;
          }
          drawWheelbarrowWorker(x, 1, groundY + 12, workerScale);
        } else {
          if (!isExiting) {
            wheelbarrowWorker.xRatio += wheelbarrowWorker.dir * 0.025 * (dt / 1000);
            wheelbarrowWorker.phase += dt * 0.012;
            wheelbarrowWorker.wheelAngle += wheelbarrowWorker.dir * dt * 0.018;
            if (wheelbarrowWorker.xRatio < 0.14) {
              wheelbarrowWorker.xRatio = 0.14;
              wheelbarrowWorker.dir = 1;
            } else if (wheelbarrowWorker.xRatio > 0.44) {
              wheelbarrowWorker.xRatio = 0.44;
              wheelbarrowWorker.dir = -1;
            }
          }
          drawWheelbarrowWorker(
            wheelbarrowWorker.xRatio * width,
            wheelbarrowWorker.dir,
            groundY + 12,
            workerScale
          );
        }
      }

      // 2) Bricklayer enters from left, then lays 1 brick at a time calmly (10/row)
      if (introClockMs >= WORKER_BRICK_START_MS) {
        const p = segmentProgress(introClockMs, WORKER_BRICK_START_MS, WORKER_BRICK_END_MS);
        const brickHomeX = Math.max(
          48,
          Math.min(width - 106 * workerScale, activeBuildingX - 42 * workerScale)
        );
        if (p < 1) {
          const x = -46 + easeOutCubic(p) * (brickHomeX + 46);
          const wp = introClockMs * 0.011;
          drawBricklayer(x, groundY + 12, workerScale, true, wp);
        } else {
          if (!isExiting) {
            if (bricklayer.shifting) {
              bricklayer.shiftMs += dt;
              if (bricklayer.shiftMs >= WALL_SHIFT_MS) {
                bricklayer.shifting = false;
                bricklayer.shiftMs = 0;
                bricklayer.placedCount = 0;
                bricklayer.brickClockMs = 0;
              }
            } else {
              bricklayer.brickClockMs += dt;
              if (bricklayer.brickClockMs >= BRICK_CYCLE_MS) {
                bricklayer.brickClockMs = 0;
                bricklayer.placedCount += 1;
                if (bricklayer.placedCount >= WALL_TOTAL_BRICKS) {
                  bricklayer.shifting = true;
                  bricklayer.shiftMs = 0;
                }
              }
            }
          }
          drawBricklayer(brickHomeX, groundY + 12, workerScale, false, 0);
        }
      }

      // 3) Engineer enters from right with blueprint & white hard hat
      if (introClockMs >= WORKER_ENG_START_MS) {
        const p = segmentProgress(introClockMs, WORKER_ENG_START_MS, WORKER_ENG_END_MS);
        const engHomeX = Math.max(
          76,
          Math.min(width - 64, activeBuildingX + 40 * workerScale)
        );
        if (p < 1) {
          const x = width + 48 - easeOutCubic(p) * (width + 48 - engHomeX);
          drawEngineer(x, groundY + 12, workerScale, true, introClockMs * 0.011);
        } else {
          if (!isExiting) engineer.phase += dt * 0.0022;
          drawEngineer(engHomeX, groundY + 12, workerScale, false, 0);
        }
      }

      // 4) Plank carrier enters from right
      if (introClockMs >= WORKER_CARRIER_START_MS) {
        const p = segmentProgress(introClockMs, WORKER_CARRIER_START_MS, WORKER_CARRIER_END_MS);
        const carrierHomeX = carrierWorker.xRatio * width;
        if (p < 1) {
          const x = width + 52 - easeOutCubic(p) * (width + 52 - carrierHomeX);
          if (!isExiting) carrierWorker.phase += dt * 0.011;
          drawCarrierWorker(x, carrierWorker.phase, groundY + 12, workerScale);
        } else {
          if (!isExiting) {
            carrierWorker.xRatio += carrierWorker.dir * 0.019 * (dt / 1000);
            carrierWorker.phase += dt * 0.01;
            if (carrierWorker.xRatio < 0.56) {
              carrierWorker.xRatio = 0.56;
              carrierWorker.dir = 1;
            } else if (carrierWorker.xRatio > 0.88) {
              carrierWorker.xRatio = 0.88;
              carrierWorker.dir = -1;
            }
          }
          drawCarrierWorker(
            carrierWorker.xRatio * width,
            carrierWorker.phase,
            groundY + 12,
            workerScale
          );
        }
      }

      // 5) Water-drinking worker enters from right
      if (introClockMs >= WORKER_DRINKER_START_MS) {
        const p = segmentProgress(introClockMs, WORKER_DRINKER_START_MS, WORKER_DRINKER_END_MS);
        const drinkerHomeX = drinkerWorker.xRatio * width;
        if (p < 1) {
          const x = width + 56 - easeOutCubic(p) * (width + 56 - drinkerHomeX);
          if (!isExiting) drinkerWorker.phase += dt * 0.011;
          drawDrinkerWorker(x, false, drinkerWorker.phase, groundY + 12, workerScale);
        } else {
          if (!isExiting) {
            drinkerWorker.timerMs += dt;
            if (drinkerWorker.state === 'walk') {
              drinkerWorker.xRatio += drinkerWorker.dir * 0.017 * (dt / 1000);
              drinkerWorker.phase += dt * 0.01;
              if (drinkerWorker.xRatio < 0.52) {
                drinkerWorker.xRatio = 0.52;
                drinkerWorker.dir = 1;
              } else if (drinkerWorker.xRatio > 0.82) {
                drinkerWorker.xRatio = 0.82;
                drinkerWorker.dir = -1;
              }
              if (drinkerWorker.timerMs >= drinkerWorker.nextDrinkInMs) {
                drinkerWorker.state = 'drink';
                drinkerWorker.timerMs = 0;
              }
            } else if (drinkerWorker.timerMs >= 3200) {
              drinkerWorker.state = 'walk';
              drinkerWorker.timerMs = 0;
              drinkerWorker.nextDrinkInMs = 13000 + Math.random() * 6000;
            }
          }
          const isDrinking = drinkerWorker.state === 'drink';
          const x = isDrinking ? waterCoolerX + 9 * workerScale : drinkerWorker.xRatio * width;
          drawDrinkerWorker(x, isDrinking, drinkerWorker.phase, groundY + 12, workerScale);
        }
      }

      // Subtle status label (begins counting once scene is ready)
      if (sceneReady) {
        const minsDone = Math.floor((loopedMs % BUILDING_BUILD_DURATION_MS) / 60000);
        const secsDone = Math.floor(((loopedMs % BUILDING_BUILD_DURATION_MS) % 60000) / 1000);
        const timerLabel = `${String(minsDone).padStart(2, '0')}:${String(secsDone).padStart(2, '0')}`;
        ctx.fillStyle = 'rgba(232, 206, 172, 0.72)';
        ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          `Prédio ${completedCount + 1}/${MAX_CITY_BUILDINGS} · ${timerLabel} / 05:00 · Toque ou mova para voltar`,
          width / 2,
          Math.min(height - 20, groundY + 52)
        );
      }

      ctx.restore();
    };

    if (!paused) {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [visible]);

  if (!visible) return null;

  const hasCompanyLogo = Boolean(companyLogoUrl && companyLogoUrl.trim().length > 0);
  const displayCompanyName = (companyName || 'CDT Realty').trim();

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-[90] pointer-events-none select-none"
      />

      {/* Top centered company logos (always above earth cover, respecting safe area) */}
      <div
        ref={logosRef}
        aria-hidden="true"
        className="fixed inset-x-0 top-0 z-[91] pointer-events-none select-none flex justify-center pt-[max(0.875rem,env(safe-area-inset-top))] px-4 opacity-0"
      >
        <div className="flex items-center gap-3.5 sm:gap-5 px-4 py-2 rounded-lg bg-[#241910]/45 border border-[#E8CEAC]/15">
          <div className="flex items-center gap-2 shrink-0">
            {hasCompanyLogo ? (
              <img
                src={companyLogoUrl}
                alt={displayCompanyName}
                className="h-7 sm:h-8 w-auto max-w-[116px] object-contain"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="text-xs sm:text-[13px] font-semibold tracking-[0.14em] uppercase text-[#F3DEC0] whitespace-nowrap">
                {displayCompanyName}
              </span>
            )}
          </div>

          <span className="h-5 w-px bg-[#E8CEAC]/30 shrink-0" />

          <div className="flex items-center gap-2 shrink-0">
            <img
              src={umStudiosEmblem}
              alt="UM Studios"
              className="h-7 sm:h-8 w-auto max-w-[96px] object-contain rounded-sm"
            />
            <span className="text-[11px] sm:text-xs font-medium tracking-[0.14em] uppercase text-[#E8CEAC]/90 whitespace-nowrap">
              UM Studios
            </span>
          </div>
        </div>
      </div>
    </>
  );
};
