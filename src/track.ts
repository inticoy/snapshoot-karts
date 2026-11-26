import type { Course } from "./config";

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
  halfWidth: number;
  barrier: number;
  pointAt(distance: number): Sample;
  project(x: number, z: number, hint?: number): Sample & { lateral: number };
};

const wrap = (value: number, length: number) => ((value % length) + length) % length;

function densify(points: { x: number; z: number }[], step: number) {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const count = Math.max(1, Math.round(len / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return out;
}

export function buildTrack(course: Course): Track {
  const raw = densify(course.points, 3);
  const samples: Sample[] = [];
  let along = 0;
  for (let i = 0; i < raw.length; i++) {
    const next = raw[(i + 1) % raw.length];
    const tx = next.x - raw[i].x;
    const tz = next.z - raw[i].z;
    const mag = Math.hypot(tx, tz) || 1;
    samples.push({
      x: raw[i].x, z: raw[i].z, along,
      tx: tx / mag, tz: tz / mag, nx: tz / mag, nz: -tx / mag,
    });
    along += mag;
  }
  const cx = samples.reduce((sum, sample) => sum + sample.x, 0) / samples.length;
  const cz = samples.reduce((sum, sample) => sum + sample.z, 0) / samples.length;
  const outward = samples.reduce((sum, sample) => sum + (sample.x - cx) * sample.nx + (sample.z - cz) * sample.nz, 0);
  if (outward < 0) samples.forEach((sample) => { sample.nx *= -1; sample.nz *= -1; });

  const pointAt = (distance: number): Sample => {
    const target = wrap(distance, along);
    let index = 0;
    for (let i = 0; i < samples.length; i++) {
      const end = i === samples.length - 1 ? along : samples[i + 1].along;
      if (target >= samples[i].along && target < end) { index = i; break; }
    }
    const a = samples[index];
    const b = samples[(index + 1) % samples.length];
    const span = (b.along > a.along ? b.along : along) - a.along || 1;
    const t = Math.min(1, Math.max(0, (target - a.along) / span));
    return {
      x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, along: target,
      tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz,
    };
  };

  const project = (x: number, z: number, hint?: number) => {
    let best = Infinity;
    let bestGap = Infinity;
    let hit = { ...samples[0], lateral: 0 };
    const take = (i: number) => {
      const a = samples[i];
      const b = samples[(i + 1) % samples.length];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const ab2 = abx * abx + abz * abz || 1;
      const t = Math.min(1, Math.max(0, ((x - a.x) * abx + (z - a.z) * abz) / ab2));
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const dx = x - px;
      const dz = z - pz;
      const dist = Math.hypot(dx, dz);
      const alongPoint = a.along + Math.hypot(abx, abz) * t;
      let gap = hint === undefined ? 0 : Math.abs(wrap(alongPoint - hint, along));
      gap = Math.min(gap, along - gap);
      if (dist < best - 0.6 || (Math.abs(dist - best) <= 0.6 && gap < bestGap)) {
        best = dist;
        bestGap = gap;
        hit = { ...a, x: px, z: pz, along: alongPoint, lateral: dx * a.nx + dz * a.nz };
      }
    };
    let limited = false;
    for (let i = 0; i < samples.length; i++) {
      if (hint !== undefined) {
        let gap = Math.abs(wrap(samples[i].along - hint, along));
        gap = Math.min(gap, along - gap);
        if (gap > 48) continue;
        limited = true;
      }
      take(i);
    }
    if (hint !== undefined && !limited) for (let i = 0; i < samples.length; i++) take(i);
    return hit;
  };

  return { samples, length: along, halfWidth: course.width, barrier: course.width + 1.5, pointAt, project };
}
