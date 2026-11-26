import * as THREE from "three";
import { kartTune, raceTune, trackShape } from "./config";
import { aiDrive, createRace, separate, standings, stepRacer, type Drive, type Racer } from "./race";

const race = createRace();
const keys = new Set<string>();
const touch = { left: false, right: false, drift: false };
addEventListener("keydown", (event) => keys.add(event.key.toLowerCase()));
addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
for (const id of ["left", "right", "drift"] as const) {
  const button = document.getElementById(id)!;
  const set = (down: boolean) => {
    if (id === "drift") touch.drift = down;
    else touch[id] = down;
  };
  button.addEventListener("pointerdown", (event) => { event.preventDefault(); set(true); });
  button.addEventListener("pointerup", () => set(false));
  button.addEventListener("pointerleave", () => set(false));
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);
addEventListener("resize", () => renderer.setSize(innerWidth, innerHeight));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec8ef);
scene.fog = new THREE.Fog(0x8ec8ef, 80, 260);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 400);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
scene.add(new THREE.HemisphereLight(0xfff4d8, 0x2d5a32, 1.15));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(30, 50, 20);
scene.add(sun);

const grass = new THREE.Mesh(
  new THREE.CircleGeometry(220, 64),
  new THREE.MeshLambertMaterial({ color: 0x3d8a45 }),
);
grass.rotation.x = -Math.PI / 2;
scene.add(grass);

function ribbon(width: number, color: number, y: number) {
  const samples = race.track.samples;
  const positions: number[] = [];
  const indices: number[] = [];
  samples.forEach((sample, index) => {
    positions.push(sample.x + sample.nx * width, y, sample.z + sample.nz * width);
    positions.push(sample.x - sample.nx * width, y, sample.z - sample.nz * width);
    if (index < samples.length) {
      const a = index * 2;
      const next = ((index + 1) % samples.length) * 2;
      indices.push(a, next, a + 1, next, next + 1, a + 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
  scene.add(mesh);
}
ribbon(trackShape.halfWidth + 1.15, 0xd8d2c4, 0.02);
ribbon(trackShape.halfWidth, 0x4b5160, 0.05);

const start = race.track.pointAt(0);
const line = new THREE.Mesh(
  new THREE.BoxGeometry(trackShape.halfWidth * 2, 0.05, 0.45),
  new THREE.MeshBasicMaterial({ color: 0xf4f7fb }),
);
line.position.set(start.x, 0.06, start.z);
line.rotation.y = Math.atan2(start.tx, start.tz);
scene.add(line);

function kartMesh(color: number) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, 1.9), new THREE.MeshLambertMaterial({ color }));
  body.position.y = 0.48;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.55), new THREE.MeshLambertMaterial({ color: 0xf7f4ee }));
  nose.position.set(0, 0.42, 0.95);
  group.add(body, nose);
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 12), new THREE.MeshLambertMaterial({ color: 0x1b1d22 }));
  wheel.rotation.z = Math.PI / 2;
  for (const [x, z] of [[-0.55, 0.62], [0.55, 0.62], [-0.55, -0.62], [0.55, -0.62]] as const) {
    const copy = wheel.clone();
    copy.position.set(x, 0.24, z);
    group.add(copy);
  }
  scene.add(group);
  return group;
}

const meshes = race.racers.map((racer) => kartMesh(racer.color));
const pos = document.getElementById("pos")!;
const lap = document.getElementById("lap")!;
const speed = document.getElementById("speed")!;
const boostBar = document.getElementById("boostBar")!;
const banner = document.getElementById("banner")!;

function playerDrive(): Drive {
  const touching = touch.left || touch.right || touch.drift;
  const gas = keys.has("arrowup") || keys.has("w") || touching;
  const brake = keys.has("arrowdown") || keys.has("s");
  const steer = (keys.has("arrowleft") || keys.has("a") || touch.left ? -1 : 0) + (keys.has("arrowright") || keys.has("d") || touch.right ? 1 : 0);
  return { throttle: brake ? -1 : gas ? 1 : 0, steer: Math.max(-1, Math.min(1, steer)), drift: keys.has("shift") || touch.drift };
}

let last = performance.now();
let bank = 0;
function frame(now: number) {
  bank = Math.min(0.05, bank + (now - last) / 1000);
  last = now;
  const dt = 1 / 60;
  while (bank >= dt) {
    race.time += dt;
    race.started = race.time >= raceTune.countdown;
    if (race.started) {
      for (const racer of race.racers) {
        if (racer.finished) continue;
        stepRacer(race, racer, racer.player ? playerDrive() : aiDrive(race, racer), dt);
      }
      separate(race);
    }
    bank -= dt;
  }
  draw(dt);
  requestAnimationFrame(frame);
}

function draw(dt: number) {
  const player = race.racers[0];
  race.racers.forEach((racer, index) => place(meshes[index], racer, dt));
  const behind = 7.5;
  const height = 3.4;
  camera.position.lerp(new THREE.Vector3(
    player.x - Math.sin(player.heading) * behind,
    height,
    player.z - Math.cos(player.heading) * behind,
  ), 0.12);
  camera.lookAt(player.x, 0.8, player.z);

  const order = standings(race);
  const placeNo = order.findIndex((racer) => racer.player) + 1;
  pos.innerHTML = `${placeNo}<small> / ${race.racers.length}</small>`;
  lap.textContent = player.finished ? "완주" : `랩 ${Math.min(raceTune.laps, player.lap + 1)} / ${raceTune.laps}`;
  speed.textContent = `${Math.round(Math.hypot(player.vx, player.vz) * 3.2)} km/h`;
  const charge = player.boost > 0 ? 1 : Math.min(1, player.drift / kartTune.driftCharge);
  boostBar.style.width = `${charge * 100}%`;
  boostBar.style.background = player.boost > 0 ? "#7dff9a" : "#ffd15a";
  banner.textContent = !race.started ? String(Math.max(1, Math.ceil(raceTune.countdown - race.time))) : player.finished ? `${placeNo}위` : "";
  renderer.render(scene, camera);
}

function place(mesh: THREE.Group, racer: Racer, dt: number) {
  mesh.position.set(racer.x, 0, racer.z);
  mesh.rotation.y = racer.heading;
  const spin = Math.hypot(racer.vx, racer.vz) * dt * 2;
  mesh.children.forEach((child, index) => { if (index > 1) child.rotateX(spin); });
}

requestAnimationFrame(frame);
