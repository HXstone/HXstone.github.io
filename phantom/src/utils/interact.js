import * as THREE from 'three';

/**
 * Shared close-range interaction test.
 *
 * Every interactable (primary objective, archive terminal, biocell) must pass
 * four checks before it can be used:
 *   1. horizontal range,
 *   2. vertical separation (cannot interact with the floor above/below),
 *   3. facing cone (the player must actually look at it),
 *   4. an unobstructed ray from the eye to a point just in front of the target,
 *      so a wall, floor slab or closed prop between the two blocks the prompt.
 *
 * The target point is pulled towards the player by `clearance` so the ray does
 * not terminate inside the console's own collision box.
 */

const local = {
  eye: new THREE.Vector3(),
  point: new THREE.Vector3(),
  forward: new THREE.Vector3(),
  raycaster: new THREE.Raycaster(),
};

function targetPosition(target) {
  if (!target) return null;
  if (target.position && Number.isFinite(target.position.x)) return target.position;
  if (Number.isFinite(target.x) && Number.isFinite(target.z)) return target;
  return null;
}

function playerForward(player) {
  if (typeof player.getForward === 'function') return player.getForward(local.forward).normalize();
  const yaw = Number(player.yaw) || 0;
  return local.forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
}

/**
 * @returns {{ok: boolean, reason?: string, distance?: number, facing?: number, blocked?: boolean}}
 */
export function canReach({
  world,
  player,
  target,
  radius = 2.9,
  maxVertical = 1.35,
  minFacing = 0.15,
  targetHeight = 1.15,
  clearance = 0.6,
  requireSight = true,
} = {}) {
  if (!world || !player || player.dead) return { ok: false, reason: 'inactive' };
  const position = targetPosition(target);
  if (!position) return { ok: false, reason: 'invalid' };

  const feet = player.position?.y ?? 0;
  const eyeHeight = Number(player.eyeHeight) || 1.64;
  const dx = position.x - player.position.x;
  const dz = position.z - player.position.z;
  const distance = Math.hypot(dx, dz);

  if (distance > radius) return { ok: false, reason: 'range', distance };
  if (Math.abs(feet - (position.y ?? 0)) > maxVertical) {
    return { ok: false, reason: 'vertical', distance };
  }

  const facing = distance < 0.0001
    ? 1
    : (playerForward(player).x * dx + playerForward(player).z * dz) / distance;
  if (facing < minFacing) return { ok: false, reason: 'facing', distance, facing };

  if (!requireSight) return { ok: true, distance, facing };

  const eye = local.eye.set(player.position.x, feet + eyeHeight, player.position.z);
  const normalized = distance > 0.0001 ? 1 / distance : 0;
  const point = local.point.set(
    position.x - dx * normalized * clearance,
    (position.y ?? 0) + targetHeight,
    position.z - dz * normalized * clearance,
  );

  const delta = point.clone().sub(eye);
  const length = delta.length();
  if (length < 0.05) return { ok: true, distance, facing };
  delta.divideScalar(length);
  local.raycaster.set(eye, delta);
  local.raycaster.far = Math.max(0.05, length - 0.06);
  const blocked = local.raycaster.intersectObjects(world.collisionMeshes, false).length > 0;
  if (blocked) return { ok: false, reason: 'occluded', distance, facing, blocked: true };

  return { ok: true, distance, facing };
}

/**
 * Debug-friendly description of why an interaction is unavailable.
 * Used by the development API so vertical/occlusion rules can be verified.
 */
export function describeReach(options) {
  const result = canReach(options);
  return {
    ok: Boolean(result.ok),
    reason: result.reason || null,
    distance: result.distance !== undefined ? Number(result.distance.toFixed(2)) : null,
    facing: result.facing !== undefined ? Number(result.facing.toFixed(3)) : null,
  };
}
