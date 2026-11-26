import * as THREE from "three";
import { courses, tuneFor } from "./config";
import { buildKart, placeKart } from "./kart";
import { aiDrive, createRace, stepRace, stepRacer } from "./race";

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures.push(detail ? `${name}: ${detail}` : name);
};

function simulate(courseId: string, frames: number, solo = false) {
  const course = courses.find((item) => item.id === courseId)!;
  const race = createRace(course, "bolt", solo);
  race.started = true;
  let jump = 0;
  for (let i = 0; i < frames; i++) {
    const before = race.racers.map((racer) => racer.traveled);
    stepRace(race, (racer) => aiDrive(race, racer), 1 / 60);
    race.racers.forEach((racer, index) => {
      if (racer.traveled - before[index] > 12) jump += 1;
    });
  }
  return { race, jump };
}

for (const course of courses) {
  const race = createRace(course, "bolt");
  check(`${course.name} 길이`, race.track.length > 200 && race.track.length < 800, String(race.track.length));
  const first = race.track.samples[0];
  const last = race.track.samples[race.track.samples.length - 1];
  const gap = Math.hypot(first.x - last.x, first.z - last.z);
  check(`${course.name} 폐곡선`, gap < 8, gap.toFixed(2));
  const cx = race.track.samples.reduce((sum, sample) => sum + sample.x, 0) / race.track.samples.length;
  const cz = race.track.samples.reduce((sum, sample) => sum + sample.z, 0) / race.track.samples.length;
  const outward = race.track.samples.reduce((sum, sample) => sum + (sample.x - cx) * sample.nx + (sample.z - cz) * sample.nz, 0);
  check(`${course.name} 바깥 노멀`, outward > 0, String(outward));
}

const straight = createRace(courses[0], "nori");
straight.started = true;
const player = straight.racers[0];
const spot = straight.track.samples.find((sample) => Math.abs(sample.tz) < 0.2) ?? straight.track.pointAt(0);
player.x = spot.x;
player.z = spot.z;
player.heading = Math.atan2(spot.tx, spot.tz);
player.vx = 0;
player.vz = 0;
player.along = spot.along;
player.traveled = spot.along;
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
camera.position.set(
  player.x - Math.sin(player.heading) * 8,
  3.6,
  player.z - Math.cos(player.heading) * 8,
);
camera.lookAt(player.x, 0.9, player.z);
camera.updateMatrixWorld();
const screenRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
screenRight.y = 0;
const x0 = player.x;
const z0 = player.z;
for (let i = 0; i < 50; i++) stepRacer(straight, player, { throttle: 1, steer: -1, drift: false, use: false }, 1 / 60);
const moved = new THREE.Vector3(player.x - x0, 0, player.z - z0);
check("오른쪽 키는 화면 오른쪽", moved.dot(screenRight) > 0.5, `dot ${moved.dot(screenRight).toFixed(2)} move ${moved.x.toFixed(1)},${moved.z.toFixed(1)}`);

const forward = simulate("lake", 120);
const forwardRacer = forward.race.racers[0];
const launched = Math.hypot(forwardRacer.x - forward.race.track.pointAt(-12).x, forwardRacer.z - forward.race.track.pointAt(-12).z);
check("가속하면 앞으로", launched > 8, launched.toFixed(1));

for (const course of courses) {
  const run = simulate(course.id, 60 * 90);
  const unfinished = run.race.racers.filter((racer) => racer.finished === 0).map((racer) => racer.name);
  check(`${course.name} 6명 완주`, unfinished.length === 0, unfinished.join(",") || `t ${run.race.time.toFixed(1)}`);
  check(`${course.name} 진행 점프 없음`, run.jump === 0, String(run.jump));
  const again = simulate(course.id, 60 * 90);
  const same = run.race.racers.every((racer, index) => Math.abs(racer.finished - again.race.racers[index].finished) < 1e-6);
  check(`${course.name} 같은 결과`, same);
}

const trial = simulate("ridge", 60 * 90, true);
check("타임 트라이얼 완주", trial.race.racers[0].finished > 0 && trial.race.boxes.length === 0);
check("랩 3", trial.race.racers[0].lap === 3, String(trial.race.racers[0].lap));

const drift = createRace(courses[0], "pip");
drift.started = true;
const drifter = drift.racers[0];
drifter.vx = Math.sin(drifter.heading) * 20;
drifter.vz = Math.cos(drifter.heading) * 20;
for (let i = 0; i < 40; i++) stepRacer(drift, drifter, { throttle: 1, steer: 1, drift: true, use: false }, 1 / 60);
stepRacer(drift, drifter, { throttle: 1, steer: 0, drift: false, use: false }, 1 / 60);
check("드리프트 가속", drifter.boost > 0, String(drifter.boost));

const itemRace = createRace(courses[0], "bolt");
itemRace.started = true;
const hunter = itemRace.racers[0];
const box = itemRace.track.pointAt(itemRace.boxes[0].along);
hunter.x = box.x;
hunter.z = box.z;
hunter.along = box.along;
stepRacer(itemRace, hunter, { throttle: 0, steer: 0, drift: false, use: false }, 1 / 60);
check("상자", hunter.item === "boost" || hunter.item === "oil", String(hunter.item));
const picked = hunter.item;
stepRacer(itemRace, hunter, { throttle: 0, steer: 0, drift: false, use: true }, 1 / 60);
check("아이템 사용", hunter.item === null && (picked === "oil" ? itemRace.patches.length === 1 : hunter.boost > 0));

const kart = buildKart(0x2f6fed);
const expected = new THREE.Vector3();
kart.root.rotation.y = 0.4;
kart.root.updateMatrixWorld(true);
const tire = kart.wheels[0].spin.children[0] as THREE.Mesh;
tire.updateWorldMatrix(true, false);
const origin = new THREE.Vector3();
const tip = new THREE.Vector3(0, 1, 0);
tire.localToWorld(origin);
tire.localToWorld(tip);
tip.sub(origin).normalize();
expected.set(1, 0, 0).transformDirection(kart.root.matrixWorld);
check("바퀴 축", Math.abs(tip.dot(expected)) > 0.98, tip.dot(expected).toFixed(3));

const roller = createRace(courses[0], "tank").racers[0];
roller.vx = Math.sin(roller.heading) * 10;
roller.vz = Math.cos(roller.heading) * 10;
const beforeRoll = kart.roll;
placeKart(kart, roller, 0.5);
const expectedRoll = (beforeRoll + 10 * 0.5 / tuneFor(roller.spec).wheel) % (Math.PI * 2);
check("전진하면 굴러감", Math.abs(kart.roll - expectedRoll) < 1e-6, String(kart.roll));
kart.root.rotation.y = 0;
kart.wheels[2].spin.rotation.x = 0;
kart.root.updateMatrixWorld(true);
const mark = new THREE.Vector3(0, 0.32, 0);
kart.wheels[2].spin.localToWorld(mark);
kart.wheels[2].spin.rotation.x = Math.PI / 2;
kart.root.updateMatrixWorld(true);
const turned = new THREE.Vector3(0, 0.32, 0);
kart.wheels[2].spin.localToWorld(turned);
check("흰 줄이 축 둘레로", Math.abs(turned.z - mark.z) > 0.2 && Math.abs(turned.y - mark.y) > 0.2);

if (failures.length) {
  console.error(failures.join("\n"));
  throw new Error(`${failures.length} failed`);
}
console.log("selftest ok");
