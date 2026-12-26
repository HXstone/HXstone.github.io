import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

// One world-scale wear layer, independent of the tiled surface UVs.
// All coordinates here are metres in the original, unmodified layout.
function weatherDeck(world) {
  const id = world.levelId;
  const rand = mulberry32(8352);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1536;
  const ctx = canvas.getContext('2d');
  ctx.translate(768,768);
  ctx.scale(24,24);
  function stain(x,z,w,d,rgb,amount) {
    ctx.save();
    ctx.translate(x,z);
    ctx.scale(w,d);
    const g = ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'rgba('+rgb+','+amount+')');
    g.addColorStop(1,'rgba('+rgb+',0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  const sand = id === 'desert';
  const ice = id === 'polar';
  const soot = id === 'foundry';
  const wet = id === 'port';
  const tint = sand ? '191,132,72' : ice ? '203,232,248' : '10,14,17';
  const industrial = sand || soot || wet;
  for (let i=0; i<440; i++) {
    const x = rand()*56-28, z = rand()*55-27;
    stain(x,z,.26+rand()*2,.36+rand()*3,tint,industrial ? .27 : .125);
  }
  for (const {box} of world.colliders) {
    if (box.min.y > .1 || box.max.y < .35) continue;
    for (const x of [box.min.x,box.max.x]) for (const z of [box.min.z,box.max.z]) {
      stain(x,z,1+rand(),.6+rand(),tint,sand || ice ? .86 : .42);
    }
  }
  if (industrial) {
    for (const x of [-2.6,1.6,11.4,-12.1]) {
      ctx.save();
      ctx.translate(x,0);
      ctx.rotate((rand()-.5)*.19);
      for (const s of [-1,1]) {
        for (let z=-24; z<30; z+=.145) {
          ctx.fillStyle = 'rgba(23,19,14,'+(.09+rand()*.25)+')';
          ctx.fillRect(s*.83,z,.28,.089);
          ctx.fillRect(s*.83+.08,z,.04,.16);
          if (rand()<.25) stain(s*.83,z,.43,1.8,tint,.125);
        }
      }
      ctx.restore();
    }
  }
  if (soot) {
    for (const [x,z] of [[0,-4.6],[-11,-24],[11,-24]]) {
      for (let i=0;i<135;i++) {
        const a=rand()*Math.PI*2, r=2+rand()*4;
        stain(x+Math.cos(a)*r,z+Math.sin(a)*r,.35+rand()*1.5,.6+rand(),
          i%3 ? '38,19,15' : '162,65,25',.55);
      }
    }
  }
  if (ice || sand) {
    for (let i=0; i<220; i++) {
      const side = i%2 ? 1 : -1;
      const z = rand()*46-21;
      stain(side*(sand ? 5.6 : 5.15) + rand()-.5,z,.32+rand()*.98,.65+rand()*1.3,tint,.58);
    }
  }
  if (wet) {
    for (let i=0; i<90; i++) {
      const x=rand()*52-26,z=rand()*46-20;
      stain(x,z,1.5+rand(),1+rand()*3,'8,26,43',.68);
      for (let j=0;j<30;j++) {
        ctx.fillStyle = 'rgba(113,177,201,'+rand()*.25+')';
        ctx.fillRect(x+rand()-.6,z+rand()*2-1,rand()*.58,.042);
      }
    }
  }
  for (let i=0; i<6500; i++) {
    ctx.fillStyle = 'rgba('+tint+','+(rand()*(ice ? .21 : .49))+')';
    ctx.fillRect(rand()*56-28,rand()*56-28,.055,.04+rand()**4*.42);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = world.materials.anisotropy;
  const material = new THREE.MeshBasicMaterial({map:texture, transparent:true, depthWrite:false});
  world.ownedAssets.push({texture,material});
  const layer = new THREE.Mesh(new THREE.PlaneGeometry(64,64),material);
  layer.rotation.x = -Math.PI/2;
  layer.position.y = .013;
  world.root.add(layer);
}

// Cargo codes occupy cells on one atlas. Their UVs survive static batching.
export function cargoPlate(world,x,z,y,w,h) {
  if (!world.cargo) {
    const canvas = document.createElement('canvas');
    canvas.width=1024;
    canvas.height=1024;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = world.materials.anisotropy;
    const material = new THREE.MeshBasicMaterial({map:texture, toneMapped:false});
    world.cargo={ctx:canvas.getContext('2d'),material,count:0};
    world.ownedAssets.push({material,texture});
  }
  const {ctx,material} = world.cargo;
  const cell = world.cargo.count++;
  const u=cell%4,v=Math.floor(cell/4);
  const zone = z>10 ? 'A' : z>0 ? 'B' : 'C';
  ctx.save();
  ctx.translate(u*256,v*128);
  ctx.fillStyle='#111b25';
  ctx.fillRect(0,0,256,128);
  ctx.fillStyle=zone==='A' ? '#ffae52' : zone==='B' ? '#57dbeb' : '#d2db8a';
  ctx.fillRect(4,4,13,120);
  ctx.font='bold 62px monospace';
  ctx.fillText(zone+' / '+String(cell+1).padStart(2,'0'),22,74,211);
  ctx.font='17px monospace';
  ctx.fillStyle='#dbeefa';
  ctx.fillText((x<0?'WEST':'EAST')+'   PX'+(y>0?'2':'1')+'   SEALED',24,104);
  ctx.restore();
  material.map.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(w*.258,h*.29);
  const uv = geo.attributes.uv;
  for (let i=0;i<4;i++) uv.setXY(i,(u+.02+uv.getX(i)*.96)/4,1-(v+.98-uv.getY(i)*.96)/8);
  return new THREE.Mesh(geo,material);
}

export function dressSite(world, paint, panel) {
  const {levelId:id,materials:m,root} = world;
  weatherDeck(world);
  const beam = (mat,...args) => panel(root,mat,...args);
  const sign = (title, detail, x,y,z, w, rotation=0, accent='#83ebff') =>
    world.addLabel([title,detail,''],{x,y,z,w,h:w*.29,rotation,accent});
  if (id==='site-09') {
    for (const side of [-1,1]) {
      for (let i=0; i<12; i++) {
        const z=8-i*1.47;
        beam(m.cyanSoft,side*6.4,.016,z,.074,.005,.92);
        beam(m.steel,side*6.53,.016,z,.08,.005,1.42);
      }
      sign('02    COMMAND','NORTH  /  MAIN DECK',side*7.48,2.66,-11.74,3.85);
    }
    // Side-on barricade at spawn: expose its crossbar and anchoring bolts.
    beam(m.steel,0,.31,20.75,.58,.1,.28);
    for (const s of [-1,1]) beam(m.amber,s*.224,.37,20.77,.065,.026,.14);
  }
  if (id==='foundry') {
    for (const side of [-1,1]) {
      for (const x of [7.4,8,8.6]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.24,.24,45,12),m.containerRust);
        pipe.rotation.x=Math.PI/2;
        pipe.position.set(side*x,6.35,-1);
        root.add(pipe);
      }
      for (let z=-22;z<22;z+=5) {
        beam(m.steel,side*8,6.35,z,2,.68,.23);
        beam(m.amber,side*8,5.99,z,1.42,.06,.1);
        beam(m.blackMetal,side*8,7.38,z,.12,1.6,.12);
      }
    }
    beam(m.blackMetal,0,4.94,16.421,4.2,1.24,.06);
    sign('<   CRANE  L2','WEST STAIRS',0,4.94,16.46,4.05,0,'#ff993a');
    sign('<   CRANE  L2','WEST STAIRS',-17.9,3.72,2.92,3.38,0,'#ff993a');
    for (let i=0;i<12;i++) beam(paint,-23.3,.017,2+i*.43,2.1,.006,.072);
  }
  if (id==='port') {
    // Reflective puddles with a broken silhouette and a distant dock crane.
    const water = new THREE.MeshStandardMaterial({ color:0x213847, roughness:.15, metalness:.66 });
    world.ownedAssets.push({material:water});
    const rand=mulberry32(859);
    for(let i=0;i<38;i++) {
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1,16),water);
      puddle.rotation.x=-Math.PI/2;
      puddle.position.set(rand()*32-16,.014,rand()*44-20);
      puddle.scale.set(.6+rand()*1.8,.12+rand()*.49,1);
      root.add(puddle);
    }
    for(const x of [-11,11]) {
      beam(m.containerRust,x,8,-34,1.15,16,1.3);
      beam(m.steel,x,16,-34,13,.56,.82);
      beam(m.red,x,19,-34,.26,.27,.26);
      for(const s of [-1,1]) beam(m.containerRust,x+s*3,17.55,-34,.12,6.64,.13,s*1.14);
      beam(m.containerBlue,x,17.34,-34,.74,3.1,.77);
      beam(m.rubber,x+4,12,-34,.1,8,.1);
    }
  }
  if (id==='polar') {
    const frostMat = m.ice.clone();
    frostMat.opacity = .23;
    world.ownedAssets.push({material:frostMat});
    const rand=mulberry32(98);
    for(const side of [-1,1]) {
      for(let i=0;i<36;i++) {
        const bank = new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),m.snow);
        bank.position.set(side*(4.8-rand()*.45),-.035,16.55+rand()*10);
        bank.scale.set(.35+rand()*.53,.12+rand()*.29,.56+rand()*.76);
        root.add(bank);
      }
      for(let i=0;i<33;i++) {
        const h=.08+rand()**2*.68;
        const frost=new THREE.Mesh(new THREE.ConeGeometry(.048+rand()*.057,h,6),m.snow);
        frost.rotation.z=Math.PI;
        frost.position.set(side*(.43+rand()*3.44),4.43-h/2,16.61);
        root.add(frost);
      }
      beam(frostMat,side*5.11,2.28,21,.045,3.42,8);
      beam(m.snow,side*4.8,4.24,21.65,.63,.18,10);
      sign('VOSTOK  03','CRYOGENIC LOCK',side*4.94,2.38,19.1,3.38,-side*Math.PI/2);
    }
    world.mainSpot.intensity *= .67;
  }
  if (id==='silo') {
    for(let i=0;i<4;i++) {
      const a=i*Math.PI/2;
      const x=Math.sin(a),z=Math.cos(a);
      const quadrant=new THREE.Group();
      quadrant.rotation.y=a;
      root.add(quadrant);
      panel(quadrant,m.blackMetal,0,4.03,7.65,5.34,1.95,.16);
      sign(['S  /  01','E  /  02','N  /  03','W  /  04'][i],
        'LAUNCH RING   /   L1',x*7.75,4.04,z*7.75,5.24,a,'#ffa33d');
      for(let j=0;j<=i;j++) panel(quadrant,m.white,j*.36-.54,3.23,7.75,.24,.06,.04);
    }
  }
  if(id==='desert') {
    const rand=mulberry32(364);
    for(let i=0;i<29;i++) {
      const a=i*2*Math.PI/29, size=rand()*9+3;
      for(let j=0;j<4;j++) {
        const r=size+3-j*.75;
        const mesa=new THREE.Mesh(new THREE.CylinderGeometry(r-.4,r,j===0 ? 14 : 2.8,7),j%2 ? m.sandbag : m.sand);
        mesa.position.set(Math.cos(a)*58,size+j*2.56-6-(j===0?5.6:0),Math.sin(a)*58);
        mesa.rotation.y=a;
        root.add(mesa);
      }
    }
  }
  if (id==='research') {
    // Recessed observation banks with individually racked sample canisters.
    for(const s of [-1,1]) {
      for(const z of [19.2,23.7]) {
        beam(m.blackMetal,s*5.02,2.09,z,.11,2.4,4);
        for(let i=0;i<5;i++) {
          const tankZ=z+(i-2)*.65;
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(.135,.135,1.26,10),m.cyanSoft);
          tank.position.set(s*4.91,2.05,tankZ);
          root.add(tank);
          for(const y of [1.44,2.67]) beam(m.steel,s*4.9,y,tankZ,.29,.21,.32);
          beam(m.darkPanel,s*4.74,2.05,tankZ,.045,.93,.18);
        }
        beam(m.glass,s*4.69,2.05,z,.022,1.7,3.97);
        for(const y of [1.14,2.98]) beam(paint,s*4.84,y,z,.48,.2,4);
        sign('HX  /  '+(z<21?'02':'01'),'SAMPLE STORAGE',s*4.73,3.55,z,2.6,-s*Math.PI/2);
      }
      for(const z of [17.3,21.42,25.68]) {
        beam(m.labPanel,s*4.86,2.65,z,.58,5.3,.38);
        beam(m.white,s*4.54,2.65,z,.05,3.67,.085);
        beam(m.labPanel,s*2.36,5.02,z,4.72,.48,.48);
        beam(m.cyan,s*2.36,4.76,z,3.7,.035,.19);
      }
    }
  }
  if (id==='citadel') {
    // Buttressed crown above the exclusion volume, high-level service bridges.
    for(let i=0;i<12;i++) {
      const fin=new THREE.Group();
      root.add(fin);
      fin.position.z=-1;
      fin.rotation.y=i*Math.PI/6;
      const h=i%2?3:5;
      panel(fin,m.blackMetal,0,9+h/2,3.49,.89,h,1.26);
      panel(fin,paint,0,9+h/2,4.14,.52,h,.11);
      panel(fin,m.red,0,9+h/2,4.21,.083,h*.85,.034);
    }
    for(const s of [-1,1]) {
      beam(m.darkPanel,s*18,9.46,-1,29,1.28,2.3);
      beam(m.red,s*18,9.56,.17,28,.055,.05);
      for(let i=0;i<9;i++) beam(m.steel,s*(6+i*3),9.45,.26,.26,1.73,.26,s*.66);
      beam(m.steel,s*23,9.2,-14,1.12,.82,26);
    }
  }
}
