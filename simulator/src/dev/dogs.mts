/** Dev turntable: ?d=elsa,bezik&post=sit&yaw=40&dist=1&speed=0&t=2&snarl=1 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadDog } from '../dogs/model.mts';
import { LOOKS } from '../dogs/looks.mts';
import type { Posture } from '../dogs/rig.mts';
import { G } from '../render/lighting.mts';

const q = new URLSearchParams(location.search);
const n = (k: string, d: number) => Number(q.get(k) ?? d);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
document.body.append(r.domElement);
const s = new THREE.Scene(); const dark = q.get('dark') === '1';
s.background = new THREE.Color(dark ? 0x0b0d12 : 0xb9b2a8);
s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(dark ? 0x9fb8ff : 0xfff0dc, dark ? 1.2 : 2.6); sun.position.set(1.5, 2.2, 1.6); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 }); s.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshLambertMaterial({ color: dark ? 0x333338 : 0xa08a70 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor, new THREE.AmbientLight(0xffffff, dark ? 0.3 : 1.2));
if (q.get('nofloor')) floor.visible = false;
const names = (q.get('d') ?? 'elsa').split(',');
const posts = (q.get('post') ?? 'stand').split(',') as Posture[];
const big = LOOKS[names[0]].kind === 'dobe';
const sp = big ? 0.75 : 0.5;
const dogs = await Promise.all(names.map(async (k, i) => {
  const d = await loadDog('/assets/', LOOKS[k], n('shells', 16));
  d.root.position.x = (i - (names.length - 1) / 2) * sp; d.root.rotation.y = THREE.MathUtils.degToRad(n('yaw', 30));
  d.probe.uUp.value.setScalar(dark ? 0.25 : 1.6); d.probe.uDown.value.set(0.55, 0.48, 0.42).multiplyScalar(dark ? 0.2 : 1);
  Object.assign(d.rig.input, { posture: posts[i % posts.length], speed: n('speed', 0), snarl: n('snarl', 0), pant: n('pant', 0), mouth: n('mouth', 0), wag: n('wag', 0), tail: n('tail', 0.8), ears: n('ears', 0.9), tilt: n('tilt', 0), lid: posts[i % posts.length] === 'sleep' ? 1 : 0 });
  d.fur.uHackle.value = n('snarl', 0);
  s.add(d.root); return d;
}));
G.uIR.value = n('ir', 0);
const cam = new THREE.PerspectiveCamera(n('fov', 35), innerWidth / innerHeight, 0.02, 50);
const h = n('cy', big ? 0.5 : 0.2); cam.position.set(0, n('ch', h + 0.1), n('dist', big ? 2.4 : 1.1)); cam.lookAt(n('cx', 0), h, 0);
for (const d of dogs) { if (q.get('look')) d.rig.input.look = cam.position.clone(); for (let i = 0; i < n('t', 2) * 60; i++) d.update(1 / 60); }
r.render(s, cam);
(window as unknown as { ready: boolean }).ready = true;
