import { kartTune, raceTune, trackShape } from "./config";
import { buildTrack, type Track } from "./track";

export type Drive = { throttle: number; steer: number; drift: boolean };

export type Racer = {
  name: string;
  player: boolean;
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
  finished: number;
  color: number;
};

export type Race = {
  track: Track;
  racers: Racer[];
  time: number;
  started: boolean;
};

const angle = (value: number) => {
  const turn = Math.PI * 2;
  return ((value % turn) + turn) % turn;
};

const deltaAngle = (from: number, to: number) => {
  let diff = angle(to) - angle(from);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
};

export function createRace(): Race {
  const track = buildTrack();
  const colors = [0x2f6fed, 0xf08a24, 0x1f9d57];
  const names = ["나", "오렌지", "그린"];
  const racers = names.map((name, index): Racer => {
    const spot = track.pointAt(0);
    const lateral = (index - 1) * 3.2;
    return {
      name, player: index === 0, color: colors[index],
      x: spot.x + spot.nx * lateral, z: spot.z + spot.nz * lateral,
      heading: Math.atan2(spot.tx, spot.tz),
      vx: 0, vz: 0, along: 0, traveled: 0, lap: 0,
      drift: 0, boost: 0, finished: 0,
    };
  });
  return { track, racers, time: 0, started: false };
}

export function stepRacer(race: Race, racer: Racer, drive: Drive, dt: number) {
  const speed = Math.hypot(racer.vx, racer.vz);
  const drifting = drive.drift && speed > 10;
  const headingX = Math.sin(racer.heading);
  const headingZ = Math.cos(racer.heading);
  const accel = racer.boost > 0 ? kartTune.accel * 1.55 : kartTune.accel;
  racer.vx += headingX * accel * Math.max(0, drive.throttle) * dt;
  racer.vz += headingZ * accel * Math.max(0, drive.throttle) * dt;
  if (drive.throttle < 0) {
    racer.vx *= 1 - 3.4 * dt;
    racer.vz *= 1 - 3.4 * dt;
  }

  const grip = drifting ? kartTune.driftGrip : kartTune.grip;
  const blend = Math.min(1, grip * dt);
  racer.vx += (headingX * speed - racer.vx) * blend;
  racer.vz += (headingZ * speed - racer.vz) * blend;
  const next = Math.hypot(racer.vx, racer.vz);
  const cap = racer.boost > 0 ? kartTune.boostSpeed : kartTune.maxSpeed;
  if (next > cap) {
    racer.vx *= cap / next;
    racer.vz *= cap / next;
  }
  racer.vx *= 1 - kartTune.drag * dt;
  racer.vz *= 1 - kartTune.drag * dt;

  const rate = drifting ? kartTune.driftSteer : kartTune.steer;
  racer.heading = angle(racer.heading + drive.steer * rate * Math.min(1, next / 10) * dt);
  if (drifting) racer.drift += dt;
  else {
    if (racer.drift >= kartTune.driftCharge) racer.boost = kartTune.boostTime;
    racer.drift = 0;
  }
  if (racer.boost > 0) racer.boost -= dt;

  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;
  const on = race.track.project(racer.x, racer.z);
  if (Math.abs(on.lateral) > trackShape.barrier) {
    const clamped = Math.sign(on.lateral) * trackShape.barrier;
    racer.x = on.x + on.nx * clamped;
    racer.z = on.z + on.nz * clamped;
    racer.vx *= 0.35;
    racer.vz *= 0.35;
  } else if (Math.abs(on.lateral) > trackShape.halfWidth) {
    racer.vx *= 1 - 2.4 * dt;
    racer.vz *= 1 - 2.4 * dt;
  }

  let moved = on.along - racer.along;
  if (moved > race.track.length / 2) moved -= race.track.length;
  if (moved < -race.track.length / 2) moved += race.track.length;
  racer.traveled += moved;
  racer.along = on.along;
  racer.lap = Math.max(0, Math.floor(racer.traveled / race.track.length));
  if (racer.lap >= raceTune.laps && racer.finished === 0) racer.finished = race.time;
}

export function aiDrive(race: Race, racer: Racer): Drive {
  const ahead = race.track.pointAt(racer.along + raceTune.aiLookahead + (racer.color === 0xf08a24 ? 2 : 0));
  const desired = Math.atan2(ahead.x - racer.x, ahead.z - racer.z);
  const diff = deltaAngle(racer.heading, desired);
  const steer = Math.max(-1, Math.min(1, diff * 1.8));
  return { throttle: 1, steer, drift: Math.abs(diff) > 0.45 && Math.hypot(racer.vx, racer.vz) > 22 };
}

export function separate(race: Race) {
  const racers = race.racers;
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i];
      const b = racers[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const need = kartTune.radius * 2;
      if (dist >= need) continue;
      const push = (need - dist) / 2;
      const nx = dx / dist;
      const nz = dz / dist;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      const kick = 4;
      a.vx -= nx * kick;
      a.vz -= nz * kick;
      b.vx += nx * kick;
      b.vz += nz * kick;
    }
  }
}

export function standings(race: Race) {
  return race.racers.slice().sort((a, b) => b.traveled - a.traveled);
}
