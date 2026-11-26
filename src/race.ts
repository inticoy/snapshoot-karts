import { karts, raceTune, tuneFor, type Course, type KartSpec } from "./config";
import { buildTrack, type Track } from "./track";

export type Drive = { throttle: number; steer: number; drift: boolean; use: boolean };
export type Item = "boost" | "oil";

export type Racer = {
  name: string;
  player: boolean;
  spec: KartSpec;
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  along: number;
  traveled: number;
  lap: number;
  drift: number;
  boost: number;
  steer: number;
  item: Item | null;
  finished: number;
  slow: number;
};

export type Box = { along: number; back: number };
export type Patch = { x: number; z: number; life: number };

export type Race = {
  track: Track;
  course: Course;
  racers: Racer[];
  boxes: Box[];
  patches: Patch[];
  time: number;
  started: boolean;
};

export const racerNames = ["나", "립", "모카", "준", "페리", "다트"];

const turn = (value: number) => {
  const circle = Math.PI * 2;
  return ((value % circle) + circle) % circle;
};

const delta = (from: number, to: number) => {
  let diff = turn(to) - turn(from);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
};

export function createRace(course: Course, kartId: string, solo = false): Race {
  const track = buildTrack(course);
  const chosen = karts.find((kart) => kart.id === kartId) ?? karts[0];
  const count = solo ? 1 : raceTune.racers;
  const racers = racerNames.slice(0, count).map((name, index): Racer => {
    const spec = index === 0 ? chosen : karts[index % karts.length];
    const row = Math.floor(index / 2);
    const side = index % 2 === 0 ? -1 : 1;
    const spot = track.pointAt(-12 - row * 4.4);
    return {
      name, player: index === 0, spec,
      x: spot.x + spot.nx * side * 2.15, z: spot.z + spot.nz * side * 2.15,
      // heading 0 faces +z. Positive heading turns CCW, which is screen-left with the chase camera.
      heading: Math.atan2(spot.tx, spot.tz),
      vx: 0, vz: 0, along: spot.along, traveled: -12 - row * 4.4, lap: 0,
      drift: 0, boost: 0, steer: 0, item: null, finished: 0, slow: 0,
    };
  });
  const boxes = solo ? [] : [0.22, 0.48, 0.74].map((mark) => ({ along: track.length * mark, back: 0 }));
  return { track, course, racers, boxes, patches: [], time: 0, started: false };
}

export function lapOf(race: Race, racer: Racer) {
  if (racer.finished > 0) return race.course.laps;
  const lap = Math.floor(Math.max(0, racer.traveled) / race.track.length) + 1;
  return Math.min(race.course.laps, Math.max(1, lap));
}

export function stepRacer(race: Race, racer: Racer, drive: Drive, dt: number) {
  const tune = tuneFor(racer.spec);
  const input = racer.finished > 0 ? { throttle: 0, steer: 0, drift: false, use: false } : drive;
  const hx = Math.sin(racer.heading);
  const hz = Math.cos(racer.heading);
  if (input.use && racer.item) {
    if (racer.item === "boost") racer.boost = Math.max(racer.boost, tune.boostTime);
    if (racer.item === "oil") race.patches.push({ x: racer.x - hx * 3.2, z: racer.z - hz * 3.2, life: 12 });
    racer.item = null;
  }
  const speed = Math.hypot(racer.vx, racer.vz);
  const drifting = input.drift && speed > 9 && Math.abs(input.steer) > 0.2;
  const forward = Math.max(0, input.throttle);
  const reverse = Math.max(0, -input.throttle);
  const accel = (racer.boost > 0 ? tune.accel * 1.45 : tune.accel);
  racer.vx += hx * accel * forward * dt;
  racer.vz += hz * accel * forward * dt;
  racer.vx -= hx * accel * 0.45 * reverse * dt;
  racer.vz -= hz * accel * 0.45 * reverse * dt;
  if (racer.finished > 0) {
    racer.vx *= 1 - 2.4 * dt;
    racer.vz *= 1 - 2.4 * dt;
  }
  const blend = Math.min(1, (drifting ? tune.driftGrip : tune.grip) * dt);
  racer.vx += (hx * speed - racer.vx) * blend;
  racer.vz += (hz * speed - racer.vz) * blend;
  const next = Math.hypot(racer.vx, racer.vz);
  const reverseCap = reverse > 0 && forward === 0 ? 0.35 : 1;
  const cap = (racer.boost > 0 ? tune.boostSpeed : tune.maxSpeed) * (racer.slow > 0 ? 0.62 : 1) * reverseCap;
  if (next > cap) {
    racer.vx *= cap / next;
    racer.vz *= cap / next;
  }
  racer.vx *= 1 - tune.drag * dt;
  racer.vz *= 1 - tune.drag * dt;
  racer.steer = input.steer;
  racer.heading = turn(racer.heading + input.steer * (drifting ? tune.driftSteer : tune.steer) * Math.min(1, next / 9) * dt);
  if (drifting) racer.drift += dt;
  else {
    if (racer.drift >= tune.driftSuper) racer.boost = Math.max(racer.boost, tune.boostTime * 1.35);
    else if (racer.drift >= tune.driftMini) racer.boost = Math.max(racer.boost, tune.boostTime);
    racer.drift = 0;
  }
  if (racer.boost > 0) racer.boost -= dt;
  if (racer.slow > 0) racer.slow -= dt;
  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;

  const on = race.track.project(racer.x, racer.z, racer.along);
  if (Math.abs(on.lateral) > race.track.barrier) {
    const clamped = Math.sign(on.lateral || 1) * race.track.barrier;
    racer.x = on.x + on.nx * clamped;
    racer.z = on.z + on.nz * clamped;
    racer.vx *= 0.42;
    racer.vz *= 0.42;
  } else if (Math.abs(on.lateral) > race.track.halfWidth) {
    racer.vx *= 1 - 2.6 * dt;
    racer.vz *= 1 - 2.6 * dt;
  }
  for (const patch of race.patches) {
    if (patch.life > 0 && Math.hypot(patch.x - racer.x, patch.z - racer.z) < 1.8) racer.slow = 0.8;
  }

  let moved = on.along - racer.along;
  if (moved > race.track.length / 2) moved -= race.track.length;
  if (moved < -race.track.length / 2) moved += race.track.length;
  racer.traveled += moved;
  racer.along = on.along;
  racer.lap = lapOf(race, racer);
  if (racer.traveled >= race.course.laps * race.track.length && racer.finished === 0) racer.finished = race.time;
  if (racer.item === null) {
    for (const box of race.boxes) {
      const spot = race.track.pointAt(box.along);
      const near = Math.hypot(spot.x - racer.x, spot.z - racer.z) < 3.2;
      if (box.back <= 0 && near) {
        racer.item = Math.round(box.along) % 2 === 0 ? "boost" : "oil";
        box.back = 8;
        break;
      }
    }
  }
}

export function aiDrive(race: Race, racer: Racer): Drive {
  const ahead = race.track.pointAt(racer.along + raceTune.aiLookahead);
  const diff = delta(racer.heading, Math.atan2(ahead.x - racer.x, ahead.z - racer.z));
  const steer = Math.max(-1, Math.min(1, diff * 1.7));
  const drifting = Math.abs(diff) > 0.42 && Math.hypot(racer.vx, racer.vz) > 20;
  return { throttle: 1, steer, drift: drifting, use: racer.item === "boost" };
}

export function separate(race: Race) {
  for (let i = 0; i < race.racers.length; i++) {
    for (let j = i + 1; j < race.racers.length; j++) {
      const a = race.racers[i];
      const b = race.racers[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const need = 2.1;
      if (dist >= need) continue;
      const push = (need - dist) / 2;
      const nx = dx / dist;
      const nz = dz / dist;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
      a.vx -= nx * 3; a.vz -= nz * 3;
      b.vx += nx * 3; b.vz += nz * 3;
    }
  }
}

export function stepRace(race: Race, driveFor: (racer: Racer) => Drive, dt: number) {
  if (!race.started) return;
  race.time += dt;
  for (const racer of race.racers) stepRacer(race, racer, driveFor(racer), dt);
  separate(race);
  tickWorld(race, dt);
}

export function tickWorld(race: Race, dt: number) {
  for (const box of race.boxes) if (box.back > 0) box.back -= dt;
  race.patches = race.patches.filter((patch) => (patch.life -= dt) > 0);
}

export function standings(race: Race) {
  return race.racers.slice().sort((a, b) => (a.finished || Infinity) - (b.finished || Infinity) || b.traveled - a.traveled);
}
