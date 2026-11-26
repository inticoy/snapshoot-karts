import { trackShape } from "./config";

export type Sample = {
  x: number;
  z: number;
  along: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
};

export type Track = {
  samples: Sample[];
  length: number;
  pointAt(distance: number): Sample;
  project(x: number, z: number): Sample & { lateral: number };
};

const wrap = (value: number, length: number) => ((value % length) + length) % length;

export function buildTrack(): Track {
  const { straight: length, radius } = trackShape;
  const raw: { x: number; z: number }[] = [];
  const straights = 28;
  const arc = 32;
  for (let i = 0; i < straights; i++) raw.push({ x: -length / 2 + (length * i) / straights, z: -radius });
  for (let i = 0; i < arc; i++) {
    const angle = -Math.PI / 2 + (Math.PI * i) / arc;
    raw.push({ x: length / 2 + Math.cos(angle) * radius, z: Math.sin(angle) * radius });
  }
  for (let i = 0; i < straights; i++) raw.push({ x: length / 2 - (length * i) / straights, z: radius });
  for (let i = 0; i < arc; i++) {
    const angle = Math.PI / 2 + (Math.PI * i) / arc;
    raw.push({ x: -length / 2 + Math.cos(angle) * radius, z: Math.sin(angle) * radius });
  }

  const samples: Sample[] = [];
  let along = 0;
  for (let i = 0; i < raw.length; i++) {
    const next = raw[(i + 1) % raw.length];
    const tx = next.x - raw[i].x;
    const tz = next.z - raw[i].z;
    const mag = Math.hypot(tx, tz) || 1;
    samples.push({
      x: raw[i].x, z: raw[i].z, along,
      tx: tx / mag, tz: tz / mag,
      nx: tz / mag, nz: -tx / mag,
    });
    along += mag;
  }

  const pointAt = (distance: number): Sample => {
    const target = wrap(distance, along);
    let index = 0;
    for (let i = 0; i < samples.length; i++) {
      const end = i === samples.length - 1 ? along : samples[i + 1].along;
      if (target >= samples[i].along && target < end) { index = i; break; }
    }
    const a = samples[index];
    const b = samples[(index + 1) % samples.length];
    const span = (b.along > a.along ? b.along : along) - a.along;
    const t = span > 0 ? (target - a.along) / span : 0;
    return {
      x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, along: target,
      tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz,
    };
  };

  const project = (x: number, z: number) => {
    let best = Infinity;
    let hit = { ...samples[0], lateral: 0 };
    for (let i = 0; i < samples.length; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % samples.length];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const ab2 = abx * abx + abz * abz;
      const t = ab2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * abx + (z - a.z) * abz) / ab2)) : 0;
      const cx = a.x + abx * t;
      const cz = a.z + abz * t;
      const dx = x - cx;
      const dz = z - cz;
      const dist = dx * dx + dz * dz;
      if (dist < best) {
        best = dist;
        const span = Math.hypot(abx, abz);
        hit = { ...a, x: cx, z: cz, along: a.along + span * t, lateral: dx * a.nx + dz * a.nz };
      }
    }
    return hit;
  };

  return { samples, length: along, pointAt, project };
}
