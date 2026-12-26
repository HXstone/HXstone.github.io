import * as THREE from 'three';
import { dressSite } from './SiteDetails.js';
import { mulberry32 } from '../utils/math.js';

// Horizon, upper sky, haze, practical light, painted trim.
const grades = {
  'site-09': [0x6191a5, 0x071322, 0x26485b, 'cyan', 0xd56624],
  foundry:   [0xff9560, 0x271124, 0x623020, 'amber', 0xdc6022],
  port:      [0x59799d, 0x050921, 0x234969, 'blue', 0xe48a30],
  polar:     [0xd0e9ff, 0x27547e, 0x466784, 'blue', 0x2861aa],
  silo:      [0x63849d, 0x101d32, 0x375670, 'amber', 0xd4861a],
  desert:    [0xffc38b, 0x483752, 0xc6784a, 'amber', 0xae4621],
  research:  [0x97dcd6, 0x0d2943, 0x436469, 'cyan', 0x187978],
  citadel:   [0xb15153, 0x170e20, 0x582632, 'red', 0x9f252f],
};

function panel(parent, mat, x, y, z, w, h, d, tilt = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.z = tilt;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function lightFacility(world) {
  const { levelId, scene, root, materials: m, directional, hemi } = world;
  const [horizon, zenith, haze, lamp, trim] = grades[levelId];
  const daylight = levelId === 'desert';
  scene.fog.color.setHex(haze);
  hemi.intensity *= 1.56;
  hemi.groundColor.setHex(haze);
  directional.intensity *= daylight ? 2.95 : 1.8;
  directional.shadow.bias = -0.00035;
  if (daylight) directional.color.setHex(0xffdec1);

  for (const light of world.sceneLights) {
    if (light.isSpotLight) light.intensity *= levelId === 'polar' ? .39 : .73;
  }

  const paint = new THREE.MeshStandardMaterial({ color: trim, roughness: .48, metalness: .31 });
  world.ownedAssets.push({ material: paint });
  // A backlit sky beyond the roofs. Vertex colours keep this a single draw.
  const dome = new THREE.SphereGeometry(91, 64, 48);
  const positions = dome.attributes.position;
  const sky = new THREE.Color(zenith);
  const rim = new THREE.Color(horizon);
  const color = new THREE.Color();
  const colors = [];
  for (let i = 0; i < positions.count; i++) {
    color.copy(rim).lerp(sky, 1 - Math.exp(-Math.max(0, positions.getY(i)) / 20));
    colors.push(color.r, color.g, color.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.BackSide });
  world.ownedAssets.push({ material: skyMat });
  root.add(new THREE.Mesh(dome, skyMat));

  // Distant silhouettes stay outside the perimeter, including on the raised walkways.
  const rand = mulberry32(704);
  const skyline = new THREE.Group();
  root.add(skyline);
  for (let i = 0; i < 46; i++) {
    const a = i * Math.PI / 23;
    const radius = 57 + rand() * 12;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const h = 6 + rand() ** 2 * (daylight ? 14 : 26);
    if (daylight || levelId === 'polar') {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1), m.wallDark);
      rock.scale.set(10 + rand() * 7, h, 12);
      rock.position.set(x, -3, z);
      rock.rotation.y = a;
      root.add(rock);
      if (i % 5) continue;
    }
    const w = 3 + rand() * 7;
    panel(skyline, m.darkPanel, x, h/2, z, w, h, w);
    panel(skyline, m.blackMetal, x, h, z, w*.75, 2, w*.75);
    if (i % 3 === 0) {
      panel(skyline, m.steel, x, h+3, z, .22, 6, .22);
      panel(skyline, m.red, x, h+6, z, .24, .26, .24);
    }
    for (let j = 0; j < 3; j++) {
      panel(skyline, j === 2 ? m[lamp] : m.cyanSoft, x, h-1-j*.68, z, w+.04, .12, w+.04);
    }
  }
  decorateWalls(world, paint, m[lamp]);
  detailMachinery(world, paint, m[lamp]);
  groundShadows(world);
  dressSite(world, paint, panel);
  if (levelId === 'site-09') buildIntake(world, paint);
}

// Surface details are added before static batching. No registration with
// World's collision, navigation, occlusion or hitscan collections.
function decorateWalls(world, paint, light) {
  const { materials: m } = world;
  for (const { mesh, name } of world.colliders) {
    if (!mesh || mesh.parent !== world.root || mesh.geometry.type !== 'BoxGeometry') continue;
    const { width: w, height: h, depth: d } = mesh.geometry.parameters;
    const span = Math.max(w, d);
    const thickness = Math.min(w, d);
    if (h < 2.6 || span < 4 || thickness > 1 || mesh.position.y > h/2+.1) continue;
    const wall = new THREE.Group();
    world.root.add(wall);
    wall.position.set(mesh.position.x, 0, mesh.position.z);
    wall.rotation.y = w > d ? 0 : Math.PI/2;
    const count = Math.ceil(span / 5);
    const pitch = span/count;
    panel(wall, m.blackMetal, 0, .21, 0, span, .42, thickness+.09);
    panel(wall, paint, 0, .48, 0, span, .09, thickness+.045);
    panel(wall, m.steel, 0, h-.55, 0, span, .28, thickness+.08);
    for (let i=0; i<count; i++) {
      const x = (i+.5)*pitch - span/2;
      if (i) {
        panel(wall, m.steel, x-pitch/2, h/2, 0, .25, h, thickness+.13);
        panel(wall, m.blackMetal, x-pitch/2, h*.46, 0, .11, h*.72, thickness+.15);
      }
      if (i%2 && name.includes('perimeter')) continue;
      panel(wall, m.blackMetal, x, h-.55, 0, pitch*.65, .19, thickness+.135);
      panel(wall, light, x, h-.56, 0, pitch*.55, .055, thickness+.14);
      panel(wall, paint, x-pitch*.28, h-.55, 0, .12, .17, thickness+.15);
    }
  }
}

// Soft contact at the base of cover. A single mesh uses vertex alpha instead
// of an extra screen-space pass. The centre stays open under railings.
function groundShadows(world) {
  const positions = [], colors = [], indices = [];
  for (const { box, name, mesh } of world.colliders) {
    const { min, max } = box;
    if (Math.abs(min.y) > .05 || max.y < .3 || !Number.isFinite(max.x + max.z)) continue;
    const start = positions.length / 3;
    const bleed = name === 'barrier' ? .22 : .46;
    for (const pad of [-.035, bleed]) {
      const y = .015;
      const local = mesh && ['barrier','crate','container'].includes(name);
      const width = local ? mesh.geometry.parameters.width : max.x-min.x;
      const depth = local ? mesh.geometry.parameters.depth : max.z-min.z;
      const angle = local ? mesh.parent.rotation.y : 0;
      for (const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        const dx = u*(width/2+pad), dz = v*(depth/2+pad);
        positions.push((min.x+max.x)/2+dx*Math.cos(angle)+dz*Math.sin(angle), y,
          (min.z+max.z)/2+dz*Math.cos(angle)-dx*Math.sin(angle));
      }
      for (let i=0; i<4; i++) colors.push(0,0,0,pad<0 ? .63 : 0);
    }
    for (let i=0; i<4; i++) {
      const a = start+i, b = start+(i+1)%4;
      indices.push(a,b,a+4,b,b+4,a+4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  mat.forceSinglePass = true;
  world.ownedAssets.push({ material: mat });
  world.root.add(new THREE.Mesh(geo, mat));
}

// Match each machine's taper and segment count so bands sit flush against
// its original silhouette. Reuse the static batching and local light palette.
function detailMachinery(world, paint, light) {
  const { materials: m } = world;
  const machines = ['crucible','cryo core','containment column','launch silo','uplink tower'];
  for (const { mesh, name } of world.colliders) {
    if (!machines.includes(name)) continue;
    const { radiusTop, radiusBottom, height, radialSegments } = mesh.geometry.parameters;
    const radius = t => THREE.MathUtils.lerp(radiusBottom, radiusTop, t);
    for (const [t, mat, depth] of [[.26, m.steel, .16],[.31, light, .045],
      [.79, m.blackMetal, .22],[.83, paint, .105],[.96, m.steel, .14]]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(
        radius(t)+.065, radius(t)+.082, depth, radialSegments, 1, true,
      ), mat);
      band.position.y = height*(t-.5);
      mesh.add(band);
    }
    const count = radialSegments;
    for (let i=0; i<count; i++) {
      const a = (i+.5)*2*Math.PI/count;
      const fin = new THREE.Group();
      fin.rotation.y = a;
      mesh.add(fin);
      const r = radius(.55)*Math.cos(Math.PI/count);
      const slope = (radiusTop-radiusBottom)/height;
      const w = r*4.9/count;
      const y = height*.05;
      panel(fin, m.blackMetal, 0,y,r+.035, w,height*.42,.093).rotation.x = slope;
      panel(fin, i%3 ? m.steel : paint, 0,y,r+.092, w*.8,height*.39,.055).rotation.x = slope;
      panel(fin, light, 0,y,r+.13, w*.12,height*(i%3 ? .24 : .35),.036).rotation.x = slope;
    }
  }
}

function buildIntake(world, paint) {
  const { root, materials: m } = world;
  // Fixed induction coils surround the original rotating containment cage.
  for (const [y,r,h,mat] of [[.68,3.05,.24,m.blackMetal],[.79,2.95,.11,paint],
    [5.08,2.9,.22,m.steel],[5.24,2.78,.14,m.blackMetal],[5.34,2.62,.07,m.cyanSoft]]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,48),mat);
    band.position.set(0,y,-1.4);
    root.add(band);
  }
  for (let i=0; i<32; i++) {
    const coil = new THREE.Group();
    coil.rotation.y = i*Math.PI/16;
    coil.position.z = -1.4;
    root.add(coil);
    panel(coil, m.blackMetal, 0,.32,5.52,.89,.31,.12);
    panel(coil, m.steel, 0,.35,5.59,.74,.21,.09);
    panel(coil, i%4 ? m.cyanSoft : m.amber, 0,.35,5.64,.38,.04,.02);
    panel(coil, m.darkPanel, 0,5.22,2.84,.4,.42,.25);
    if (i%4 === 2) {
      panel(coil, m.blackMetal, 0,2.95,2.81,.28,4.51,.23);
      panel(coil, paint, 0,3,2.94,.205,3.86,.074);
      for (const y of [1.25,2.88,4.58]) {
        panel(coil, m.steel, 0,y,2.96,.42,.31,.27);
        panel(coil, m.white, 0,y,3.104,.22,.045,.025);
      }
    }
  }
  // Twin cooling trunks frame the approach to the containment chamber.
  for (const side of [-1, 1]) {
    const x = side*5.66;
    panel(root, m.steel, x, 2.81, 9.5, .64, 5.62, .66);
    panel(root, paint, x, 2.87, 9.85, .4, 5.02, .08);
    for (const y of [.45, 1, 3.85, 4.4, 5.12]) {
      panel(root, m.blackMetal, x, y, 9.5, .74, .19, .87);
      panel(root, m.steel, x, y, 9.95, .52, .095, .05);
    }
    panel(root, m.steel, side*4.76, 4.96, 9.5, .38, 1.8, .58, -side*.79);
    panel(root, m.white, side*4.76, 4.96, 9.8, .055, 1.42, .04, -side*.79);
    panel(root, m.darkPanel, side*8.26, 2.73, 9.82, 4.12, 3.66, .08);
    panel(root, paint, side*8.26, 1.06, 9.88, 4.12, .17, .07);
    world.addLabel(['09  /  CORE', 'CONTAINMENT', 'SOUTH INTAKE'], {
      x: side*8.26, y: 3.3, z: 9.878, w: 3.7, h: 1.3, accent: '#ff9342',
    });
    for (let i=0; i<6; i++) {
      panel(root, m.steel, side*8.26, 1.45+i*.16, 9.928, 3.52, .09, .14);
    }
    world.addGlowSprite(x, 3, 10.16, 3.6, 0xff873b, .28);
    const bounce = new THREE.PointLight(0xff8038, 17, 9, 2);
    bounce.position.set(side*7, 3.9, 12.4);
    world.addSceneLight(bounce);

    for (const z of [4, 10, 16, 22]) {
      panel(root, m.blackMetal, side*5.8, 7.72, z, .84, .28, 5.96);
      panel(root, m.steel, side*5.8, 7.53, z, .7, .18, 4.8);
      panel(root, m.white, side*5.8, 7.42, z, .26, .045, 4.12);
      panel(root, paint, side*5.8, 7.53, z+2.54, .8, .2, .26);
      for (let i=0; i<3; i++) {
        panel(root, m.steel, side*(6.7+i*.38), 7.9, z, .24, .28, 6);
      }
    }
    for (let i=0; i<10; i++) {
      const z = 10.9+i*1.04;
      panel(root, m.steel, side*3.4, .013, z, .36, .005, 1.02);
      panel(root, m.blackMetal, side*3.4, .017, z, .26, .004, .9);
      panel(root, i%3 ? m.cyanSoft : m.white, side*3.4, .02, z, .065, .005, .48);
      panel(root, paint, side*3.06, .013, z, .073, .005, .96);
    }
  }
  panel(root, m.darkPanel, 0, 5.93, 9.5, 12, .77, .67);
  for (let i=-5;i<=5;i++) {
    panel(root, m.steel, i, 5.93, 9.91, .18, .72, .18, .48);
  }
  panel(root, m.white, 0, 5.31, 9.73, 6.3, .065, .085);
  world.addLabel(['REACTOR HALL', 'SITE-09   /   SOUTH ACCESS', 'CLEARANCE 04'], {
    x: 0, y: 5.88, z: 10.06, w: 3.55, h: .96,
  });
}
