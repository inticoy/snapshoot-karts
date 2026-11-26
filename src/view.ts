import * as THREE from "three";
import { buildKart, placeKart, type KartView } from "./kart";
import type { Race, Racer } from "./race";

export class View {
  readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
  private world = new THREE.Group();
  private boxes = new THREE.Group();
  private patches = new THREE.Group();
  private readonly camTarget = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  readonly karts: KartView[] = [];

  constructor() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.id = "view";
    this.scene.background = new THREE.Color(0x8ec8ef);
    this.scene.fog = new THREE.Fog(0x8ec8ef, 90, 280);
    this.scene.add(new THREE.HemisphereLight(0xfff4d8, 0x2d5a32, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.35);
    sun.position.set(40, 70, 18);
    this.scene.add(sun);
    this.scene.add(this.world);
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  mount(race: Race) {
    this.disposeWorld();
    this.karts.length = 0;
    const grass = new THREE.Mesh(new THREE.CircleGeometry(240, 64), new THREE.MeshLambertMaterial({ color: 0x3d8a45 }));
    grass.rotation.x = -Math.PI / 2;
    this.world.add(grass);
    const clearance = Math.min(...race.track.samples.map((sample) => Math.hypot(sample.x, sample.z)));
    if (clearance > 16) {
      const infield = new THREE.Mesh(
        new THREE.CircleGeometry(clearance - 10, 48),
        new THREE.MeshLambertMaterial({ color: race.course.id === "lake" ? 0x3a78c2 : 0x2f6a38 }),
      );
      infield.rotation.x = -Math.PI / 2;
      infield.position.y = 0.012;
      this.world.add(infield);
    }
    this.world.add(ribbon(race, race.track.halfWidth + 1.15, 0xd9d3c6, 0.02));
    this.world.add(ribbon(race, race.track.halfWidth, 0x4c5362, 0.05));
    this.world.add(ribbon(race, 0.12, 0xf7f8fb, 0.07));
    const start = race.track.pointAt(0);
    const line = new THREE.Mesh(
      new THREE.BoxGeometry(race.track.halfWidth * 1.7, 0.04, 0.55),
      new THREE.MeshBasicMaterial({ color: 0xf7f8fb }),
    );
    line.position.set(start.x, 0.09, start.z);
    line.rotation.y = Math.atan2(start.tx, start.tz);
    this.world.add(line);

    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2e });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x1f7a3a });
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.8, 6);
    const leafGeo = new THREE.ConeGeometry(0.95, 1.8, 7);
    race.track.samples.forEach((sample, index) => {
      if (index % 14 !== 0) return;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.4;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.y = 1.55;
      tree.add(trunk, leaf);
      tree.position.set(
        sample.x + sample.nx * (race.track.halfWidth + 4.5),
        0,
        sample.z + sample.nz * (race.track.halfWidth + 4.5),
      );
      this.world.add(tree);
    });

    this.boxes = new THREE.Group();
    const boxMat = new THREE.MeshLambertMaterial({ color: 0xffd400 });
    for (const box of race.boxes) {
      const spot = race.track.pointAt(box.along);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), boxMat);
      mesh.position.set(spot.x, 0.85, spot.z);
      this.boxes.add(mesh);
    }
    this.world.add(this.boxes);
    this.patches = new THREE.Group();
    this.world.add(this.patches);
    for (const racer of race.racers) {
      const kart = buildKart(racer.spec.color);
      this.world.add(kart.root);
      this.karts.push(kart);
    }
    this.sync(race, 0);
  }

  sync(race: Race, dt: number) {
    race.racers.forEach((racer, index) => placeKart(this.karts[index], racer, dt));
    this.boxes.children.forEach((child, index) => {
      child.visible = race.boxes[index].back <= 0;
      child.rotation.y += dt;
    });
    this.clearPatches();
    for (const patch of race.patches) {
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(1.45, 14),
        new THREE.MeshBasicMaterial({ color: 0x161616, transparent: true, opacity: 0.88 }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(patch.x, 0.08, patch.z);
      this.patches.add(mesh);
    }
  }

  follow(racer: Racer, snap = false) {
    const back = 8;
    this.camTarget.set(
      racer.x - Math.sin(racer.heading) * back,
      3.6,
      racer.z - Math.cos(racer.heading) * back,
    );
    if (snap) this.camera.position.copy(this.camTarget);
    else this.camera.position.lerp(this.camTarget, 0.14);
    this.look.set(racer.x, 0.9, racer.z);
    this.camera.lookAt(this.look);
  }

  orbit(race: Race, time: number) {
    const spot = race.track.pointAt(time * 16);
    this.camera.position.set(spot.x - spot.tx * 16 + spot.nx * 7, 8.5, spot.z - spot.tz * 16 + spot.nz * 7);
    this.camera.lookAt(spot.x, 0.4, spot.z);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  private clearPatches() {
    for (const child of this.patches.children) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.patches.clear();
  }

  private disposeWorld() {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    this.world.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geos.add(mesh.geometry);
      if (Array.isArray(mesh.material)) mesh.material.forEach((material) => mats.add(material));
      else if (mesh.material) mats.add(mesh.material);
    });
    geos.forEach((geometry) => geometry.dispose());
    mats.forEach((material) => material.dispose());
    this.world.clear();
  }
}

function ribbon(race: Race, width: number, color: number, y: number) {
  const samples = race.track.samples;
  const positions: number[] = [];
  const indices: number[] = [];
  samples.forEach((sample, index) => {
    positions.push(sample.x + sample.nx * width, y, sample.z + sample.nz * width);
    positions.push(sample.x - sample.nx * width, y, sample.z - sample.nz * width);
    const a = index * 2;
    const next = ((index + 1) % samples.length) * 2;
    indices.push(a, next, a + 1, next, next + 1, a + 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute("normal");
  let up = 0;
  for (let i = 0; i < normal.count; i++) up += normal.getY(i);
  if (up < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i];
      indices[i] = indices[i + 1];
      indices[i + 1] = swap;
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
  }
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
}
