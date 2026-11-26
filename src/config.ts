export type Course = {
  id: string;
  name: string;
  note: string;
  laps: number;
  width: number;
  points: { x: number; z: number }[];
};

export type KartSpec = {
  id: string;
  name: string;
  note: string;
  color: number;
  speed: number;
  accel: number;
  handle: number;
};

export const courses: Course[] = [
  {
    id: "lake",
    name: "호수 서킷",
    note: "긴 직선과 하단 시케인. 첫 코스.",
    laps: 3,
    width: 8,
    points: [
      { x: -46, z: -28 }, { x: -18, z: -30 }, { x: -6, z: -22 }, { x: 8, z: -30 }, { x: 42, z: -28 },
      { x: 58, z: -12 }, { x: 60, z: 8 }, { x: 48, z: 26 },
      { x: 16, z: 32 }, { x: -16, z: 32 }, { x: -46, z: 26 },
      { x: -60, z: 8 }, { x: -58, z: -12 },
    ],
  },
  {
    id: "ridge",
    name: "고개 서킷",
    note: "구부러진 중속 코너. 드리프트가 이김.",
    laps: 3,
    width: 7.4,
    points: [
      { x: -52, z: -8 }, { x: -28, z: -24 }, { x: 2, z: -16 }, { x: 28, z: -26 }, { x: 54, z: -8 },
      { x: 62, z: 14 }, { x: 36, z: 30 }, { x: 8, z: 16 }, { x: -18, z: 32 }, { x: -48, z: 22 },
      { x: -64, z: 4 },
    ],
  },
];

export const karts: KartSpec[] = [
  { id: "bolt", name: "볼트", note: "최고 속도가 높고 가속은 보통.", color: 0x2f6fed, speed: 1, accel: 0.78, handle: 0.72 },
  { id: "pip", name: "핍", note: "가속이 빠르고 코너가 쉽다.", color: 0xf08a24, speed: 0.82, accel: 1, handle: 0.9 },
  { id: "nori", name: "노리", note: "핸들이 가장 잘 돈다.", color: 0x1f9d57, speed: 0.76, accel: 0.84, handle: 1 },
  { id: "tank", name: "탱크", note: "직선은 빠르고 코너에서 밀린다.", color: 0xc4473a, speed: 0.96, accel: 0.62, handle: 0.55 },
];

export const cupName = "스냅 컵";

export const raceTune = {
  countdown: 3,
  racers: 6,
  aiLookahead: 14,
};

export const placePoints = [10, 8, 6, 4, 3, 1];

export const wheelRadius = 0.32;

export function tuneFor(spec: KartSpec) {
  return {
    accel: 28 * spec.accel,
    maxSpeed: 34 * spec.speed + 6,
    boostSpeed: 48 * spec.speed + 6,
    drag: 0.18,
    steer: 1.7 + spec.handle * 0.9,
    driftSteer: 2.5 + spec.handle,
    grip: 6.5,
    driftGrip: 1.05,
    driftMini: 0.38,
    driftSuper: 0.72,
    boostTime: 0.65,
    radius: 1.2,
    wheel: wheelRadius,
  };
}
