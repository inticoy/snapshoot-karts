import * as THREE from "three";
import { wheelRadius } from "./config";
import type { Racer } from "./race";

export type KartWheel = {
  anchor: THREE.Group;
  spin: THREE.Group;
  front: boolean;
};

export type KartView = {
  root: THREE.Group;
  body: THREE.Group;
  wheels: KartWheel[];
  roll: number;
};

export function buildKart(color: number): KartView {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color });
  const shell = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.28, 1.7), paint);
  shell.position.set(0, 0.48, 0);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.16, 0.42), new THREE.MeshLambertMaterial({ color: 0xf4f1ea }));
  nose.position.set(0, 0.42, 0.92);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.42), new THREE.MeshLambertMaterial({ color: 0x1b1e27 }));
  seat.position.set(0, 0.68, -0.12);
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.22), paint);
  spoiler.position.set(0, 0.78, -0.78);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), paint);
  wing.position.set(0, 0.64, -0.78);
  body.add(shell, nose, seat, spoiler, wing);
  root.add(body);

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.22, 16);
  const treadGeo = new THREE.BoxGeometry(0.06, wheelRadius * 2.02, 0.24);
  const rubber = new THREE.MeshLambertMaterial({ color: 0x17191d });
  const stripe = new THREE.MeshLambertMaterial({ color: 0xf4f6f8 });
  const wheels = [
    [-0.52, 0.58, true],
    [0.52, 0.58, true],
    [-0.52, -0.62, false],
    [0.52, -0.62, false],
  ].map(([x, z, front]) => {
    const anchor = new THREE.Group();
    anchor.position.set(Number(x), wheelRadius, Number(z));
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, rubber);
    // Cylinder spans local Y. A quarter-turn on Z lays that axle on local X.
    // The stripe stays in the spin group so rotation.x is the roll, not a tumble.
    tire.rotation.z = Math.PI / 2;
    spin.add(tire, new THREE.Mesh(treadGeo, stripe));
    anchor.add(spin);
    root.add(anchor);
    return { anchor, spin, front: Boolean(front) };
  });
  return { root, body, wheels, roll: 0 };
}

export function placeKart(view: KartView, racer: Racer, dt: number) {
  const signed = racer.vx * Math.sin(racer.heading) + racer.vz * Math.cos(racer.heading);
  view.roll = (view.roll + signed * dt / wheelRadius) % (Math.PI * 2);
  view.root.position.set(racer.x, 0, racer.z);
  view.root.rotation.y = racer.heading;
  view.body.rotation.z = -racer.steer * 0.1;
  view.body.rotation.x = racer.boost > 0 ? -0.05 : 0;
  view.body.position.y = racer.boost > 0 ? 0.05 : 0;
  for (const wheel of view.wheels) {
    wheel.spin.rotation.x = view.roll;
    wheel.anchor.rotation.y = wheel.front ? racer.steer * 0.42 : 0;
  }
}
