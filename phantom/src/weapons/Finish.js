import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

// Fine, directional abrasions shared by the hard coatings.
export function coating() {
  const rand = mulberry32(370);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#dfdfdf';
  ctx.fillRect(0, 0, 256, 256);
  for (let i=0; i<11000; i++) {
    ctx.fillStyle = rand() < .5 ? '#24262925' : '#ffffff99';
    ctx.fillRect(rand()*256, rand()*256, 1+rand()**6*28, .9);
  }
  for (let i=0; i<60; i++) {
    ctx.fillStyle = '#ffffffb0';
    ctx.fillRect(rand()*256, rand()*256, .6, rand()**3*45);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// The optic's local origin is the existing animated aiming point.
export function optic(frame, mat, compact) {
  if (compact) {
    // Low, open sight. Keep the sight origin at the same optical axis.
    function block(material, x, y, w, h, d) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
      mesh.position.set(x,y,0);
      frame.add(mesh);
    }
    block(mat.bodyDark, 0,-.024,.092,.012,.056);
    for (const s of [-1,1]) {
      block(mat.body, s*.035,-.012,.018,.022,.039);
      block(mat.copper, s*.035,-.008,.019,.005,.04);
      block(mat.cyan, s*.035,-.005,.007,.004,.041);
    }
    return;
  }
  const scale = 1;
  const hood = new THREE.Group();
  hood.scale.setScalar(scale);
  frame.add(hood);
  const edge = (path, w, h, c) => {
    path.moveTo(-w+c, -h);
    for (const [x,y] of [[w-c,-h],[w,-h+c],[w,h-c],[w-c,h],[-w+c,h],[-w,h-c],[-w,-h+c]]) {
      path.lineTo(x,y);
    }
    path.closePath();
    return path;
  };
  function rim(w, h, z, d, material) {
    const shape = edge(new THREE.Shape(), w, h, .021);
    shape.holes.push(edge(new THREE.Path(), .048, .042, .014));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: d, bevelSegments: 1, bevelSize: .0018, bevelThickness: .0018,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.z = z;
    hood.add(mesh);
  }
  rim(.064, .059, -.044, .064, mat.bodyDark);
  rim(.062, .057, .02, .006, mat.brushed);
  rim(.059, .054, .027, .002, mat.polymer);
  rim(.067, .061, -.034, .013, compact ? mat.copper : mat.shell);
  const lens = new THREE.Mesh(new THREE.ShapeGeometry(edge(new THREE.Shape(), .049, .043, .014)), mat.glass);
  hood.add(lens);
  const reticle = new THREE.Mesh(new THREE.RingGeometry(.014, .0154, 36, 1, 2.1, 5.23), mat.dot);
  reticle.position.z = .004;
  reticle.name = 'aim-ring';
  hood.add(reticle);
  for (const side of [-1,1]) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.015,16), mat.body);
    dial.rotation.z = Math.PI/2;
    dial.position.set(side*.069,-.014,-.005);
    hood.add(dial);
    for (let i=0; i<3; i++) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(.008,.004,.003),i===2 ? mat.cyan : mat.brushed);
      led.position.set(side*.054, -.012+i*.012, .031);
      hood.add(led);
    }
  }
}

export function outfit(model, group, compact) {
  const m = model.mat;
  function plate(mat, x,y,z, w,h,d, angle=0, radius=.006) {
    const mesh = model._box(w,h,d,mat,x,y,z,radius);
    mesh.rotation.x = angle;
    group.add(mesh);
    return mesh;
  }
  function pin(x, y, z) {
    for (const [r, offset, mat] of [[.009,0,m.brushed],[.004,-.001,m.polymer]]) {
      const mesh = model._cylinder(r,r,.003,mat,x+offset,y,z,6);
      mesh.rotation.z = Math.PI/2;
      group.add(mesh);
    }
  }

  if (compact) {
    plate(m.bodyDark, 0,.041,-.184, .087,.065,.236);
    plate(m.copper, 0,.041,-.29, .09,.068,.018);
    plate(m.bodyDark, 0,.03,-.31, .091,.084,.034);
    plate(m.brushed, 0,.032,.019, .068,.065,.012);
    plate(m.polymer, 0,.032,.026, .055,.049,.008);
    for (let i=0; i<3; i++) {
      plate(m.cyan, -.014+.014*i,.032,.032, .007,.019,.002,0,0);
      plate(m.bodyDark, 0,.057,-.21-.024*i, .09,.034,.011,.32,.002);
    }
    for (let i=0; i<6; i++) plate(m.brushed, 0,.037,-.006-i*.012, .083,.058,.005,.18,.001);
    plate(m.copper, -.038,-.016,-.064, .013,.016,.046,-.2);
    pin(-.044,.031,-.084);
    pin(-.036,-.036,-.162);
  } else {
    // Floating ceramic carapace and a recessed heat exchanger.
    for (const side of [-1,1]) {
      plate(m.shell, side*.063,.01,-.216,.024,.097,.31);
      plate(m.copper,side*.064,.01,-.367, .025,.098,.024);
      plate(m.bodyDark,side*.076,.031,-.225, .007,.036,.24);
      for (let i=0; i<9; i++) {
        plate(i===0 ? m.copper : m.brushed,side*.081,.031,-.326+i*.025,.007,.032,.009,.36,.002);
      }
      plate(m.bodyDark,side*.056,.006,-.507,.02,.09,.226);
      for (let i=0;i<6;i++) plate(m.brushed,side*.067,.008,-.584+i*.032,.012,.076,.015,.28,.004);
      plate(m.shell, side*.056,.047,-.012,.027,.086,.089);
      plate(m.polymer,side*.056,.047,.032,.02,.064,.009);
      plate(m.cyan,side*.056,.064,.038,.009,.015,.003,0,0);
    }
    plate(m.body,0,.063,-.515,.084,.032,.253);
    for (let i=0;i<7;i++) plate(m.polymer,0,.081,-.62+i*.03,.069,.013,.014,0,.002);
    for (const z of [-.663,-.69,-.762,-.807]) {
      const ring = model._cylinder(.034,.034,.016,z===-.762 ? m.copper : m.bodyDark,0,.002,z,16);
      ring.rotation.x = Math.PI/2;
      group.add(ring);
    }
    for (const z of [-.34,-.085]) pin(-.076,-.013,z);
    pin(-.07,.064,.005);
    plate(m.copper,0,.09,-.022,.124,.042,.018);
    plate(m.bodyDark,0,.085,.001,.115,.054,.039);
    plate(m.polymer,0,.087,.024,.082,.035,.01);
    for (let i=0;i<5;i++) plate(i===4 ? m.amber : m.cyan,-.026+i*.013,.089,.031,.007,.013,.003,0,0);
    for (let i=0;i<6;i++) plate(m.bodyDark,0,.069,.077+.022*i,.096,.031,.012,0,.003);
    plate(m.brushed,0,.12,-.128,.11,.026,.127);
    plate(m.copper,0,.127,-.076,.113,.013,.015);
    plate(m.copper,-.084,.041,-.054,.032,.023,.041);
  }

  // Armoured glove and cuff follow the existing weapon rig during sway.
  const hand = new THREE.Group();
  hand.position.set(compact ? -.024 : -.052, compact ? -.127 : -.097, compact ? .017 : -.482);
  group.add(hand);
  const glove = (mat,x,y,z,w,h,d,angle=0) => {
    const part = model._box(w,h,d,mat,x,y,z,.035);
    part.rotation.x = angle;
    hand.add(part);
    return part;
  };
  glove(m.polymer,0,-.017,0,.106,.126,.133);
  glove(m.bodyDark,-.044,-.009,.009,.039,.1,.105,.15);
  glove(m.body,-.064,-.003,.011,.012,.069,.078,.15);
  glove(m.polymer,-.022,.056,-.024,.059,.051,.13,.37);
  for (let i=0;i<4;i++) {
    glove(m.polymer,.047,.024-i*.031,-.057,.104,.033,.054,.14);
    glove(m.bodyDark,-.014,.022-i*.031,-.059,.042,.025,.037,.12);
  }
  // Fluted, tapered cuff with an inset scale along the back of the wrist.
  const axis = compact ? new THREE.Vector3(.15,-.77,.64) : new THREE.Vector3(-.68,-.48,.58);
  axis.normalize();
  const cuff = new THREE.Group();
  cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis);
  hand.add(cuff);
  for (let i=0; i<7; i++) {
    const radius = .095 + i*.004;
    const ridge = model._cylinder(radius,radius-.003,.018,m.polymer,0,.335+i*.032,0,14);
    cuff.add(ridge);
  }
  for (let i=0;i<6;i++) {
    const scale = model._box(.068,.13,.016,i%3 ? m.body : m.bodyDark,0,0,0,.005);
    const a = i*Math.PI/3;
    scale.rotation.y = a;
    scale.position.set(.097*Math.sin(a),.253,.097*Math.cos(a));
    cuff.add(scale);
  }
  for (const [dist,r1,r2,len,mat] of [
    [.35,.133,.061,.59,m.polymer], [.105,.082,.079,.048,m.bodyDark],
    [.136,.085,.085,.014,m.brushed], [.164,.089,.086,.04,m.body],
    [.185,.089,.089,.006,m.cyan], [.254,.103,.092,.13,m.bodyDark],
    [.327,.105,.104,.016,m.copper],
  ]) {
    const part = model._cylinder(r1,r2,len,mat,0,0,0,12);
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis);
    part.position.copy(axis).multiplyScalar(dist);
    hand.add(part);
  }
  // The pistol retains its firing hand. A second hand enters from below
  // for magazine changes, while the rifle's support hand leaves the rail.
  if (!compact) return hand;
  const support = hand.clone();
  support.position.set(-.32,-.65,.07);
  support.rotation.z = -.6;
  group.add(support);
  return support;
}
