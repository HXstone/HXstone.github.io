/**
 * Authoritative mission flow and countdown.
 *
 * The countdown is intentionally owned by this one object. Entering the safe
 * zone never starts it, completing the objective never resets it, and the only
 * success path is physically entering the extraction zone while the clock is
 * still above zero. Everything else (HUD, pause screen, stats) reads from here.
 */

import { canReach } from '../utils/interact.js';

export const MISSION_STATE = Object.freeze({
  SAFE_ZONE: 'SAFE_ZONE',
  MISSION_ACTIVE: 'MISSION_ACTIVE',
  OBJECTIVE_COMPLETED: 'OBJECTIVE_COMPLETED',
  EXTRACTION_ACTIVE: 'EXTRACTION_ACTIVE',
  MISSION_SUCCESS: 'MISSION_SUCCESS',
  MISSION_FAILED: 'MISSION_FAILED',
});

const DEFAULT_TIME_LIMIT = 12 * 60;
const OBJECTIVE_RADIUS = 2.9;
const OBJECTIVE_VERTICAL = 1.35;
const OBJECTIVE_FACING = 0.15;

const pointInZone = (zone, position, inset = 0) => {
  if (!zone || !position) return false;
  return (
    position.x >= zone.x - zone.w / 2 + inset &&
    position.x <= zone.x + zone.w / 2 - inset &&
    position.z >= zone.z - zone.d / 2 + inset &&
    position.z <= zone.z + zone.d / 2 - inset
  );
};

export class MissionDirector {
  constructor({ game, world, level, ui, audio }) {
    this.game = game;
    this.world = world;
    this.level = level;
    this.ui = ui;
    this.audio = audio;
    this.player = game.player;
    this.enemies = game.enemies;
    this.campaign = game.campaign;

    this.layout = world.missionLayout;
    this.timeLimit = Number(level.timeLimit) || Number(this.layout?.timeLimit) || DEFAULT_TIME_LIMIT;
    this.state = MISSION_STATE.SAFE_ZONE;
    this.remaining = this.timeLimit;
    this.elapsed = 0;
    this.started = false;
    this.ended = false;
    this.objectiveComplete = false;
    this.objectiveReady = !this.requiresClear;
    this.extractionActive = false;
    this.warnings = new Set();
    this.navAccumulator = 0;

    this.reset();
  }

  get safeZone() {
    return this.layout?.safeZone || null;
  }

  get extraction() {
    return this.layout?.extraction || null;
  }

  get objective() {
    return this.world.objectiveConsole || this.layout?.objective || null;
  }

  get requiresClear() {
    return Boolean(this.layout?.objective?.requiresClear);
  }

  /** Reason shown while the primary objective is still latched. */
  get lockedLabel() {
    const objective = this.layout?.objective || {};
    const label = objective.lockedLabel || 'OBJECTIVE LOCKED';
    const reason = objective.lockReason || 'ELIMINATE COMMAND GUARD';
    return `${label} // ${reason}`;
  }

  get objectiveLocked() {
    return this.requiresClear && !this.objectiveReady && !this.ended;
  }

  get objectiveStatus() {
    switch (this.state) {
      case MISSION_STATE.SAFE_ZONE:
        return 'STANDBY';
      case MISSION_STATE.MISSION_ACTIVE:
        if (this.objectiveLocked) return 'LOCKED';
        return this.objectiveComplete ? 'SECURED' : this.requiresClear ? 'UNLOCKED' : 'PENDING';
      case MISSION_STATE.OBJECTIVE_COMPLETED:
      case MISSION_STATE.EXTRACTION_ACTIVE:
        return 'SECURED';
      case MISSION_STATE.MISSION_SUCCESS:
        return 'COMPLETE';
      default:
        return 'FAILED';
    }
  }

  get objectiveHint() {
    switch (this.state) {
      case MISSION_STATE.SAFE_ZONE:
        return 'CLOCK STARTS WHEN YOU LEAVE THE SAFE ZONE // KILLS NEVER END THE MISSION';
      case MISSION_STATE.MISSION_ACTIVE:
        if (this.objectiveLocked) {
          return 'COMMAND GUARD MUST FALL BEFORE THE UPLINK WILL ACCEPT INPUT';
        }
        if (this.requiresClear && this.objectiveReady && !this.objectiveComplete) {
          return 'UPLINK UNLOCKED // OVERLOAD THE CONSOLE';
        }
        return 'KILLS DO NOT END THE MISSION // SECURE THE PRIMARY OBJECTIVE';
      case MISSION_STATE.OBJECTIVE_COMPLETED:
      case MISSION_STATE.EXTRACTION_ACTIVE:
        return `ENTER THE EXFIL PAD BEFORE 00:00 // ${this.extraction?.label || 'EXTRACTION'}`;
      default:
        return '';
    }
  }

  get extractionLabel() {
    return this.extraction?.label || 'EXTRACTION';
  }

  get isPlayingPhase() {
    return (
      this.state === MISSION_STATE.MISSION_ACTIVE ||
      this.state === MISSION_STATE.OBJECTIVE_COMPLETED ||
      this.state === MISSION_STATE.EXTRACTION_ACTIVE
    );
  }

  get phaseLabel() {
    switch (this.state) {
      case MISSION_STATE.SAFE_ZONE:
        return 'SAFE ZONE';
      case MISSION_STATE.MISSION_ACTIVE:
        return 'MISSION ACTIVE';
      case MISSION_STATE.OBJECTIVE_COMPLETED:
        return 'OBJECTIVE COMPLETE';
      case MISSION_STATE.EXTRACTION_ACTIVE:
        return 'EXFIL ACTIVE';
      case MISSION_STATE.MISSION_SUCCESS:
        return 'EXFIL SUCCESSFUL';
      default:
        return 'MISSION FAILED';
    }
  }

  reset() {
    this.state = MISSION_STATE.SAFE_ZONE;
    this.remaining = this.timeLimit;
    this.elapsed = 0;
    this.started = false;
    this.ended = false;
    this.objectiveComplete = false;
    this.objectiveReady = !this.requiresClear;
    this.extractionActive = false;
    this.warnings.clear();
    this.navAccumulator = 0;

    if (this.player) this.player.invulnerable = true;
    this.enemies?.setCombatEnabled(false);
    this.world.setAlarm(false);
    this.world.setObjectiveState(this.requiresClear ? 'locked' : 'available');
    this.world.setExtractionActive(false);

    this.ui.setMissionPhase('SAFE_ZONE', {
      objective: this.layout?.objective?.hudTitle || this.level.objective,
      extraction: this.layout?.extraction?.label || 'EXTRACTION',
      remaining: this.timeLimit,
      frozen: true,
    });
    this.ui.setTimer(this.timeLimit, { frozen: true, label: 'EXFIL WINDOW' });
    this.ui.setObjective(this.layout?.objective?.hudTitle || this.level.objective);
    this.ui.setObjectiveState({
      status: this.objectiveStatus,
      progress: 0,
      locked: this.requiresClear,
      lockReason: this.requiresClear ? this.lockedLabel : '',
      hint: this.objectiveHint,
    });
    this.ui.updateNavigation({ active: false });
    this.ui.updateExfilGuide({ visible: false });
    this.ui.setIntelPrompt(false);
    this.ui.hideEventBanner();
  }

  begin() {
    // resetMission() has already restored the world and HUD. This only arms the
    // safe-zone state; the countdown starts when the player physically leaves.
    this.player.invulnerable = true;
    this.enemies?.setCombatEnabled(false);
    this.ui.setMissionPhase('SAFE_ZONE', {
      objective: this.layout?.objective?.hudTitle || this.level.objective,
      extraction: this.layout?.extraction?.label || 'EXTRACTION',
      remaining: this.timeLimit,
      frozen: true,
    });
    this.ui.setTimer(this.timeLimit, { frozen: true, label: 'EXFIL WINDOW' });
    this.ui.setObjectiveState({
      status: this.objectiveStatus,
      progress: 0,
      locked: this.requiresClear,
      lockReason: this.requiresClear ? this.lockedLabel : '',
      hint: this.objectiveHint,
    });
    this.ui.updateNavigation({ active: false });
    this.ui.showToast('SAFE ZONE // CROSS THE THRESHOLD TO START THE CLOCK', 3200);
  }

  update(dt) {
    if (this.ended) return;

    if (this.state === MISSION_STATE.SAFE_ZONE) {
      if (!this._isInsideSafeZone(this.player.position)) {
        this._startClock();
      }
      return;
    }

    if (!this.isPlayingPhase) return;

    const previous = this.remaining;
    this.elapsed += dt;
    this.remaining = Math.max(0, this.timeLimit - this.elapsed);

    this._updateWarnings(previous);
    this.navAccumulator += dt;
    if (this.navAccumulator >= 0.1) {
      this.navAccumulator = 0;
      this._updateNavigation();
    }

    if (this.remaining <= 0) {
      this.remaining = 0;
      this.ui.setTimer(0, { frozen: false, label: 'EXFIL WINDOW' });
      this.fail('timeout');
      return;
    }

    if (this.extractionActive && this._isInsideExtraction(this.player.position)) {
      this._succeed();
    }
  }

  _startClock() {
    if (this.state !== MISSION_STATE.SAFE_ZONE) return;
    this.started = true;
    this.state = MISSION_STATE.MISSION_ACTIVE;
    this.player.invulnerable = false;
    this.enemies?.setCombatEnabled(true);
    this.world.setObjectiveState(this.requiresClear ? 'locked' : 'available');
    this.ui.setMissionPhase('MISSION_ACTIVE', {
      objective: this.layout?.objective?.hudTitle || this.level.objective,
      extraction: this.layout?.extraction?.label || 'EXTRACTION',
      remaining: this.remaining,
      frozen: false,
    });
    this.ui.setTimer(this.remaining, { frozen: false, label: 'TIME TO EXFIL' });
    this.ui.setObjectiveState({
      status: this.objectiveStatus,
      progress: 0,
      locked: this.objectiveLocked,
      lockReason: this.objectiveLocked ? this.lockedLabel : '',
      hint: this.objectiveHint,
    });
    this.ui.hideTutorial({ remember: true });
    this.ui.updateHostiles(this._hostileSummary());
    this.ui.showToast('MISSION ACTIVE // EXFIL CLOCK RUNNING', 2200);
    this.audio?.heartbeat?.();
    this.campaign?.onMissionStart?.();
    this._updateNavigation();
  }

  _updateWarnings(previous) {
    for (const threshold of [180, 60]) {
      if (previous > threshold && this.remaining <= threshold && !this.warnings.has(threshold)) {
        this.warnings.add(threshold);
        this.ui.markTimerCritical(threshold === 60);
        this.campaign?.onTimeWarning?.(threshold, this.remaining);
      }
    }
    if (this.remaining <= 60) this.ui.markTimerCritical(true);
  }

  _hostileSummary() {
    return {
      remaining: this.enemies?.totalRemaining ?? 0,
      total: this.enemies?.totalEnemies ?? 0,
      killed: this.enemies?.killed ?? 0,
    };
  }

  _playerFloor() {
    const feet = this.player?.position?.y ?? 0;
    return feet > 1.2 ? 2 : 1;
  }

  /**
   * Vertical route hint. When the target is on another deck, find the authored
   * stair that connects the player's level to the target level and report the
   * direction, name and distance to its landing.
   */
  _resolveVertical(target, targetY, targetFloor) {
    const feet = this.player?.position?.y ?? 0;
    const delta = targetY - feet;
    const playerFloor = this._playerFloor();
    if (Math.abs(delta) <= 0.85) {
      return {
        active: false,
        state: 'level',
        floor: targetFloor,
        playerFloor,
        delta,
      };
    }
    const up = delta > 0;
    const anchorLevel = up ? targetY : feet;
    let best = null;
    for (const stair of this.world.stairways || []) {
      if (Math.abs(stair.height - anchorLevel) > 0.85) continue;
      const anchor = up ? stair.bottom : stair.top;
      const dx = anchor.x - this.player.position.x;
      const dz = anchor.z - this.player.position.z;
      const distance = Math.hypot(dx, dz);
      if (!best || distance < best.distance) {
        best = {
          stair,
          distance,
          bearing: Math.atan2(dx, -dz) + this.player.yaw,
        };
      }
    }
    return {
      active: true,
      state: up ? 'up' : 'down',
      floor: targetFloor,
      playerFloor,
      delta,
      stairName: best?.stair.name || null,
      stairDirection: best?.stair.direction || null,
      stairDistance: best?.distance ?? null,
      stairBearing: best?.bearing ?? null,
    };
  }

  _updateNavigation() {
    const target = this.extractionActive ? this.extraction : this.layout?.objective;
    if (!target) {
      this.ui.updateNavigation({ active: false });
      return;
    }
    const dx = target.x - this.player.position.x;
    const dz = target.z - this.player.position.z;
    const distance = Math.hypot(dx, dz);
    const targetY = Number(target.y) || 0;
    const floor = target.floor ?? (targetY > 1 ? 2 : 1);
    // Compass 0deg is north (-Z). Screen arrow rotates clockwise.
    const targetBearing = Math.atan2(dx, -dz);
    const locked = this.objectiveLocked && !this.extractionActive;
    const label = this.extractionActive
      ? `EXFIL // ${this.extractionLabel}`
      : locked
        ? this.lockedLabel
        : `OBJECTIVE // ${this.layout.objective.zoneLabel || this.layout.objective.label}`;
    this.ui.updateNavigation({
      active: this.started && !this.ended,
      label,
      distance,
      bearing: targetBearing + this.player.yaw,
      extraction: this.extractionActive,
      locked,
      floor,
      targetY,
      vertical: this._resolveVertical(target, targetY, floor),
    });

    // The big extraction vector is a post-clear reward: it only appears once
    // every hostile is down, and points at the physical pad even while locked.
    const extraction = this.extraction;
    if (extraction) {
      const gx = extraction.x - this.player.position.x;
      const gz = extraction.z - this.player.position.z;
      this.ui.updateExfilGuide({
        visible: Boolean(this.world.extractionGuideVisible && this.started && !this.ended),
        bearing: Math.atan2(gx, -gz) + this.player.yaw,
        distance: Math.hypot(gx, gz),
        active: this.extractionActive,
        label: this.extractionLabel,
        lockReason: this.requiresClear && this.objectiveReady && !this.objectiveComplete
          ? 'OVERLOAD THE UPLINK'
          : 'SECURE OBJECTIVE',
      });
    }
  }

  _objectiveReach() {
    const objective = this.objective;
    if (!objective) return { ok: false, reason: 'missing' };
    return canReach({
      world: this.world,
      player: this.player,
      target: { x: objective.position.x, y: objective.y, z: objective.position.z },
      radius: OBJECTIVE_RADIUS,
      maxVertical: OBJECTIVE_VERTICAL,
      minFacing: OBJECTIVE_FACING,
      targetHeight: 1.2,
      clearance: 0.9,
    });
  }

  getPrompt(position = this.player.position) {
    this.lastInteractDebug = null;
    if (this.state !== MISSION_STATE.MISSION_ACTIVE) return null;
    const objective = this.objective;
    if (!objective || this.objectiveComplete) return null;
    if (this.requiresClear && !this.objectiveReady) return null;
    const reach = this._objectiveReach(position);
    this.lastInteractDebug = reach;
    if (!reach.ok) return null;
    return {
      kind: 'objective',
      label: objective.promptLabel || 'CROWN ARCHIVE',
      action: objective.action || 'ACCESS',
    };
  }

  /**
   * Display-only prompt for the latched Citadel console. It explains why the
   * console cannot be used yet without allowing the interaction.
   */
  getLockedPrompt() {
    if (this.state !== MISSION_STATE.MISSION_ACTIVE) return null;
    if (!this.requiresClear || this.objectiveReady || this.objectiveComplete) return null;
    const reach = this._objectiveReach();
    this.lastInteractDebug = reach;
    if (!reach.ok) return null;
    return {
      kind: 'objective-locked',
      label: this.lockedLabel,
      action: 'LOCKED',
      locked: true,
    };
  }

  interactObjective(position = this.player.position) {
    const prompt = this.getPrompt(position);
    if (!prompt || this.objectiveComplete) return false;
    const objective = this.objective;
    this.objectiveComplete = true;
    this.state = MISSION_STATE.OBJECTIVE_COMPLETED;
    objective.complete = true;
    this.world.activateObjective();
    this.campaign?.onObjectiveComplete?.();
    this.ui.setObjectiveState({
      status: this.objectiveStatus,
      progress: 1,
      locked: false,
      lockReason: '',
      hint: this.objectiveHint,
    });
    this.ui.showEventBanner({
      id: 'objective-complete',
      kicker: 'PRIMARY OBJECTIVE COMPLETE',
      title: 'EXFIL AUTHORIZED',
      sub: `CLOCK IS STILL RUNNING // REACH ${this.extractionLabel}`,
      accent: 'cyan',
      hold: 4600,
    });
    this.ui.showToast('PRIMARY OBJECTIVE COMPLETE // EXTRACTION AUTHORIZED', 2800);
    this.audio?.pickup?.();
    this.audio?.objectiveComplete?.();

    // The objective is complete, but the mission is not. The same clock
    // continues running while the extraction pad opens.
    this._activateExtraction();
    return true;
  }

  _activateExtraction() {
    this.extractionActive = true;
    this.state = MISSION_STATE.EXTRACTION_ACTIVE;
    this.world.setExtractionActive(true);
    this.world.setAlarm(true);
    this.game.deployExtractionResponse();
    this.ui.setMissionPhase('EXTRACTION_ACTIVE', {
      objective: `EXFIL // ${this.extraction?.label || 'EXTRACTION'}`,
      extraction: this.extraction?.label || 'EXTRACTION',
      remaining: this.remaining,
      frozen: false,
    });
    this.ui.setObjective(`EXTRACT // ${this.extraction?.label || 'EXTRACTION'}`);
    this.ui.setObjectiveState({
      status: this.objectiveStatus,
      progress: 1,
      locked: false,
      lockReason: '',
      hint: this.objectiveHint,
    });
    this.ui.showEventBanner({
      id: 'extraction-active',
      kicker: 'EXTRACTION ACTIVE',
      title: 'PROCEED TO EXFIL',
      sub: `${this.extractionLabel} // ${Math.ceil(this.remaining / 60)} MIN REMAINING`,
      accent: 'amber',
      hold: 4200,
    });
    this.ui.showToast(
      `EXFIL ACTIVE // ${Math.ceil(this.remaining / 60)} MIN REMAINING // MOVE NOW`,
      3600,
    );
    this.audio?.extractionActive?.();
    this.campaign?.onExtractionActive?.();
    this._updateNavigation();
  }

  onAllEnemiesDown() {
    if (!this.requiresClear || this.objectiveReady || this.ended) return false;
    this.objectiveReady = true;
    this.world.setObjectiveState('available');
    const readyTitle = this.layout?.objective?.readyTitle || 'OVERLOAD THE UPLINK';
    this.ui.setObjective(readyTitle);
    this.ui.setObjectiveState({
      status: this.objectiveStatus,
      progress: 0,
      locked: false,
      lockReason: '',
      hint: this.objectiveHint,
    });
    this.ui.showEventBanner({
      id: 'uplink-ready',
      kicker: 'COMMAND GUARD BROKEN',
      title: 'UPLINK EXPOSED',
      sub: 'OVERLOAD THE UPLINK CONSOLE',
      accent: 'cyan',
      hold: 4600,
    });
    this.ui.showToast('COMMAND GUARD BROKEN // UPLINK EXPOSED', 2800);
    this.audio?.objectiveComplete?.();
    this.campaign?.onObjectiveReady?.();
    return true;
  }

  onEnemyKilled() {
    // The HUD is driven by Game/EnemyManager. This hook exists so the flow can
    // later add scripted beats without creating a second kill tracker.
  }

  fail(reason = 'timeout') {
    if (this.ended) return;
    this.ended = true;
    this.state = MISSION_STATE.MISSION_FAILED;
    this.player.invulnerable = true;
    this.enemies?.setCombatEnabled(false);
    this.ui.markTimerCritical(false);
    this.ui.setObjectiveState({ status: 'FAILED', hint: '' });
    this.ui.updateNavigation({ active: false });
    this.ui.updateExfilGuide({ visible: false });
    this.ui.hideEventBanner();
    this.game.failMission(reason);
  }

  markFailed(reason = 'killed') {
    if (this.ended) return;
    this.ended = true;
    this.state = MISSION_STATE.MISSION_FAILED;
    this.player.invulnerable = true;
    this.enemies?.setCombatEnabled(false);
    this.ui.setObjectiveState({ status: 'FAILED', hint: '' });
    this.ui.updateNavigation({ active: false });
    this.ui.updateExfilGuide({ visible: false });
    this.ui.hideEventBanner();
    this.failureReason = reason;
  }

  _succeed() {
    if (this.ended) return;
    this.ended = true;
    this.state = MISSION_STATE.MISSION_SUCCESS;
    this.player.invulnerable = true;
    this.enemies?.setCombatEnabled(false);
    this.ui.setMissionPhase('MISSION_SUCCESS', {
      objective: 'EXFIL COMPLETE',
      extraction: this.extraction?.label || 'EXTRACTION',
      remaining: this.remaining,
      frozen: true,
    });
    this.ui.setObjectiveState({
      status: this.objectiveStatus,
      progress: 1,
      locked: false,
      lockReason: '',
      hint: '',
    });
    this.ui.setTimer(this.remaining, { frozen: true, label: 'TIME TO EXFIL' });
    this.ui.updateNavigation({ active: false });
    this.ui.updateExfilGuide({ visible: false });
    this.ui.hideEventBanner();
    this.campaign?.onExtractionReached?.();
    this.game.completeMissionByExtraction();
  }

  _isInsideSafeZone(position) {
    return pointInZone(this.safeZone, position, 0.15);
  }

  _isInsideExtraction(position) {
    const zone = this.extraction;
    if (!zone) return false;
    if (!pointInZone(zone, position, 0.15)) return false;
    if (zone.y !== undefined && Math.abs(position.y - zone.y) > 2.5) return false;
    return true;
  }

  getSnapshot() {
    return {
      state: this.state,
      started: this.started,
      elapsed: Number(this.elapsed.toFixed(2)),
      remaining: Number(this.remaining.toFixed(2)),
      timeLimit: this.timeLimit,
      objectiveComplete: this.objectiveComplete,
      objectiveReady: this.objectiveReady,
      objectiveLocked: this.objectiveLocked,
      objectiveStatus: this.objectiveStatus,
      objectiveHint: this.objectiveHint,
      lockedLabel: this.lockedLabel,
      extractionActive: this.extractionActive,
      safeZone: this.safeZone ? { ...this.safeZone } : null,
      objective: this.layout?.objective
        ? {
            x: this.objective?.position?.x ?? this.layout.objective.x,
            y: this.objective?.position?.y ?? this.layout.objective.y ?? 0,
            z: this.objective?.position?.z ?? this.layout.objective.z,
            label: this.layout.objective.zoneLabel || this.layout.objective.promptLabel,
            requiresClear: this.requiresClear,
          }
        : null,
      extraction: this.extraction ? { ...this.extraction } : null,
      navigation: (() => {
        const target = this.extractionActive ? this.extraction : this.layout?.objective;
        if (!target) return null;
        const targetY = Number(target.y) || 0;
        const floor = target.floor ?? (targetY > 1 ? 2 : 1);
        return {
          label: this.extractionActive
            ? `EXFIL // ${this.extractionLabel}`
            : this.objectiveLocked
              ? this.lockedLabel
              : `OBJECTIVE // ${this.layout.objective.zoneLabel || ''}`,
          targetY,
          floor,
          vertical: this._resolveVertical(target, targetY, floor),
        };
      })(),
    };
  }
}
