import * as THREE from 'three';

// Ceramic paint, identification stripe and shoulder width by chassis.
const finishes = {
  assault:   [0x77818a, 0xc33c29, .182],
  marksman:  [0x617b91, 0x419aca, .151],
  defender:  [0xc7c4af, 0xe5962a, .205],
  heavy:     [0x616562, 0xf35c22, .228],
  elite:     [0x434450, 0xe1a350, .192],
  commander: [0xeee6cc, 0xb92821, .224],
};
const carbon = 0x11171f;
const alloy = 0x495666;
const steel = 0x9aa6a9;

// Bake a set of tapered, chamfered plates into one mesh per moving pivot.
// Vertices carry the paint colour so squad members share the same shader.
function shell(draw) {
  const pos = [], colors = [];
  function plate(hex, x,y,z, w,h,d, taper = 1, roll = 0, pitch = 0) {
    const color = new THREE.Color(hex);
    const rotation = new THREE.Euler(pitch, 0, roll);
    const cut = Math.min(w,d)*.23;
    const outline = [[cut,0],[w-cut,0],[w,cut],[w,d-cut],[w-cut,d],[cut,d],[0,d-cut],[0,cut]];
    const vertices = [];
    for (const [level, scale] of [[-.5,taper],[-.37,taper*1.09],[.32,1.04],[.5,.84]]) {
      for (const [u,v] of outline) {
        const p = new THREE.Vector3((u-w/2)*scale,level*h,(v-d/2)*scale).applyEuler(rotation);
        vertices.push([x+p.x, y+p.y, z+p.z]);
      }
    }
    function tri(a,b,c) {
      for (const index of [a,b,c]) {
        pos.push(...vertices[index]);
        colors.push(color.r,color.g,color.b);
      }
    }
    for (let i=0; i<8; i++) {
      for (let j=0; j<24; j+=8) {
        const a = i+j, b = (i+1)%8+j;
        tri(a,a+8,b);
        tri(b,a+8,b+8);
      }
      if (i>0 && i<7) {
        tri(0,i,i+1);
        tri(24,25+i,24+i);
      }
    }
  }
  draw(plate);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function fitArmor(unit) {
  const { role, visual, head, gun, assets, visorMaterial, coreMaterial } = unit;
  const [paint, stripe, width] = finishes[role] || finishes.assault;
  const reinforced = ['heavy','commander','defender'].includes(role);
  const scout = role === 'marksman';
  function mount(parent, key, draw, material = assets.plating) {
    // Each role shares the same baked parts across all its units.
    const id = role + '-' + key;
    assets.geos[id] ??= shell(draw);
    parent.add(new THREE.Mesh(assets.geos[id], material));
  }

  mount(head, 'helmet', p => {
    p(carbon,0,0,0, .272,.23,.295,.72);
    p(paint,0,.081,.015, .295,.121,.316,1.03);
    p(stripe,0,.117,.012, .056,.063,.29);
    p(alloy,0,-.079,-.109, .134,.109,.119,.66);
    for (let i=0;i<3;i++) p(carbon,0,-.058-i*.018,-.166+i*.004, .065,.009,.015);
    for (const s of [-1,1]) {
      p(paint,s*.095,-.067,-.086, .055,.105,.12,.78,-s*.45);
      p(alloy,s*.138,-.006,.019, .041,.115,.128,.84);
      p(stripe,s*.156,.003,.026, .017,.075,.064);
      p(carbon,s*.06,.04,-.151, .145,.044,.046,1,s*.19);
      if (role === 'commander' || role === 'elite') {
        p(stripe,s*.132,.101,.055, .024,.173,.105,.75,-s*.27,-.45);
      }
    }
    if (scout) {
      p(carbon,-.087,.012,-.143, .095,.105,.113);
      p(steel,-.087,.012,-.201, .085,.086,.013);
    }
  });
  mount(head, 'eyes', p => {
    for (const s of [-1,1]) p(0xffffff,s*.058,.004,-.162, .113,.026,.025,.88,s*.16);
    if (scout) p(0xffffff,-.087,.012,-.212, .051,.052,.013);
  }, visorMaterial);

  mount(visual, 'body', p => {
    p(carbon,0,1.285,0, .51,.503,.338,.68);
    p(alloy,0,1.554,0, .18,.154,.175);
    p(carbon,0,.934,0, .407,.214,.279,.76);
    p(paint,0,.926,-.116, .156,.161,.09,.61);
    p(alloy,0,1.326,.211, .351,.393,.193,.86);
    p(carbon,0,1.335,.303, .266,.301,.05,.9);
    if (role === 'commander') {
      for (const s of [-1,1]) {
        p(paint,s*.16,1.44,.249,.084,.42,.118,.78,-s*.26);
        p(stripe,s*.078,1.379,.344,.173,.05,.032,.91,s*.48);
      }
    }
    if (role === 'heavy') {
      for (const s of [-1,1]) p(alloy,s*.18,1.29,.234,.119,.41,.161,.98);
    }
    for (let i=0; i<4; i++) p(alloy,0,1.24+i*.047,.331, .186,.019,.021);
    for (let i=0; i<3; i++) p(alloy,0,1.035+i*.065,-.124, .254+i*.038,.07,.103,.8);
    for (const s of [-1,1]) {
      p(paint,s*.143,1.357,-.137, .222,.287,.145,.72,-s*.29);
      p(stripe,s*.177,1.407,-.217, .14,.039,.021,.96,s*.27);
      p(alloy,s*.115,1.49,-.124, .226,.086,.137,.78,s*.25);
      p(carbon,s*.324,1.422,0, .164,.19,.237,.79);
      p(paint,s*.353,1.482,0, width,.159,.321,1.13,s*-.26);
      p(stripe,s*.368,1.5,-.004, width*.28,.169,.334,1.1,s*-.26);
      p(carbon,s*.372,1.452,-.161, .084,.042,.023);
      p(alloy,s*.171,.948,0, .092,.175,.28,.91,-s*.15);
      if (reinforced) {
        p(paint,s*.406,1.379,0, .085,.173,.272,.82,s*.14);
        p(stripe,s*.216,1.542,.124, .053,.15,.222,.75);
      }
      if (scout || role === 'commander') {
        p(carbon,s*.171,1.63,.204, .016,.363,.018,1,-s*.124);
      }
    }
    // Thorax-mounted emitter, mechanically linked to the existing muzzle.
    p(carbon,.26,1.174,-.102, .142,.139,.237);
    p(steel,0,1.29,-.202, .203,.19,.064,.87);
    p(carbon,0,1.29,-.24, .166,.161,.024,.87);
  });
  mount(visual, 'power', p => {
    p(0xffffff,0,1.293,-.256, .091,.085,.016,.76);
    for (const s of [-1,1]) {
      p(0xffffff,s*.371,1.45,-.176, .047,.014,.011);
      p(0xffffff,s*.112,1.397,.335, .017,.105,.014);
    }
  }, coreMaterial);

  unit.launcher = new THREE.Group();
  gun.add(unit.launcher);
  mount(unit.launcher, 'emitter', p => {
    p(carbon,0,0,0, .118,.137,.434);
    p(paint,0,.018,-.087, .129,.101,.217);
    p(alloy,0,0,-.314, .056,.063,.302);
    p(carbon,0,0,-.466, .085,.094,.138);
    p(stripe,0,0,-.444, .091,.098,.032);
    p(alloy,0,.079,-.062, .054,.051,.202);
    for (let i=0;i<4;i++) p(carbon,0,.003,-.26-i*.037, .076,.081,.019);
  });
  mount(unit.launcher, 'bore', p => p(0xffffff,0,0,-.539,.043,.044,.008), visorMaterial);

  for (const s of [-1,1]) {
    // Visual hinges run independently of the original animated hit meshes.
    const shoulder = new THREE.Group();
    shoulder.position.copy((s < 0 ? unit.leftArm : unit.rightArm).position);
    visual.add(shoulder);
    const elbow = new THREE.Group();
    elbow.position.y = -.336;
    shoulder.add(elbow);
    unit.armRig.push({ shoulder, elbow, side: s });
    mount(shoulder, 'upper'+s, p => {
      p(carbon,0,-.198,0, .106,.36,.112,.76);
      p(alloy,0,-.164,0, .117,.21,.132,.72);
      p(steel,s*.052,-.326,0, .045,.11,.104);
      p(carbon,s*.075,-.326,0, .018,.059,.06);
      p(carbon,0,-.014,0, .14,.151,.16);
    });
    mount(elbow, 'lower'+s, p => {
      p(carbon,0,0,0, .123,.128,.138);
      p(steel,0,-.073,0, .082,.141,.093);
      p(paint,0,-.165,0, .13,.228,.148,.67);
      p(stripe,0,-.117,0, .136,.037,.15,.93);
      p(carbon,0,-.313,0, .105,.145,.124,.75);
      p(alloy,s*.039,-.324,0, .043,.093,.099);
      for(let j=0;j<3;j++) p(steel,0,-.303-.028*j,-.046,.077,.02,.041);
    });
    mount(s<0 ? unit.leftLeg : unit.rightLeg, 'leg'+s, p => {
      p(carbon,0,-.226,0, .132,.413,.153,.75);
      p(paint,0,-.219,-.036, .152,.27,.143,.72,s*.055);
      p(alloy,s*.058,-.231,.045, .046,.256,.088,.84);
      p(steel,0,-.415,.006, .144,.122,.131);
      p(carbon,0,-.627,0, .124,.374,.132,.72);
      p(paint,0,-.605,-.031, role === 'heavy' ? .159 : .135,.286,.129,.64);
      p(alloy,0,-.438,-.075, .144,.144,.098,.7);
      p(stripe,0,-.443,-.128, .084,.027,.019);
      p(alloy,0,-.791,-.011, .132,.164,.155);
      p(carbon,0,-.867,-.055, .161,.14,.281,1.01);
      p(paint,0,-.834,-.136, .149,.082,.119,1.02);
    });
  }
}
