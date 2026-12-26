import { mulberry32 } from '../utils/math.js';

// Decay (seconds), reflected level, first arrival (ms), high cut (Hz),
// machinery fundamental, ventilation resonance and default foot contact.
const spaces = {
  'site-09': [1.18, .22, 23, 5200, 48, 280, 'metal'],
  foundry: [1.48, .26, 32, 3600, 35, 138, 'grit'],
  port: [.68, .12, 46, 3900, 29, 440, 'wet'],
  polar: [.87, .16, 18, 6700, 52, 680, 'snow'],
  silo: [1.85, .32, 40, 4600, 41, 175, 'metal'],
  desert: [.42, .075, 64, 2600, 27, 530, 'grit'],
  research: [.77, .19, 14, 6100, 56, 355, 'hard'],
  citadel: [1.62, .28, 36, 4200, 33, 115, 'metal'],
};

export function spaceFor(level) {
  const [decay, wet, arrival, cutoff, motor, air, floor] = spaces[level] || spaces['site-09'];
  return { decay, wet, arrival, cutoff, motor, air, floor };
}

// One stereo impulse per active space. Direct sound stays on the original
// effects bus. Distant early reflections diffuse into a damped noise tail.
export function roomImpulse(ctx, room) {
  const random = mulberry32(4027);
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, Math.ceil(room.decay * rate), rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    const start = Math.floor((room.arrival + channel * 1.7) * rate / 1000);
    let memory = 0;
    for (let i = start; i < data.length; i++) {
      const t = (i - start) / rate;
      memory += (random() * 2 - 1 - memory) * (.51 / (1 + 6*t));
      data[i] = memory * .08 * Math.min(1, t*24) * Math.exp(-6.9*t/room.decay);
    }
    for (const [ms, gain] of [[0,.56], [13,-.38], [31,.25], [52,-.15], [76,.08]]) {
      data[start + Math.floor((ms + random()*2)*rate/1000)] += gain;
    }
  }
  return buffer;
}

// Pan relative to the listener's yaw, not the world's X axis.
export function listenerPan(source, player) {
  if (!player) return 0;
  const dx = source.x - player.position.x, dz = source.z - player.position.z;
  const right = Math.cos(player.yaw)*dx - Math.sin(player.yaw)*dz;
  return .87 * right / Math.max(.5, Math.hypot(dx,dz));
}
