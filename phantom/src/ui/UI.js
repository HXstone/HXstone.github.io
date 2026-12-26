import { clamp, formatTime } from '../utils/math.js';
import { DEFAULT_LEVEL_ID, LEVELS, getLevel, getNextLevel } from '../levels/catalog.js';
import { getNarrative, getSpeaker } from '../campaign/narrative.js';
import {
  BINDING_ACTIONS,
  formatBinding,
  getBindingAction,
  isBindableCode,
} from '../core/Bindings.js';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const LEGACY_BEST_TIME_KEY = 'phantom.bestTime.v1';
const BEST_TIMES_KEY = 'phantom.bestTimes.v1';
const COMPLETED_KEY = 'phantom.completed.v1';
const MAX_RADIO_HISTORY = 60;
const MAX_ARCHIVE_ENTRIES = 24;

/**
 * DOM HUD and menu controller. All dynamic text goes through textContent,
 * never innerHTML, and time-sensitive indicators are throttled by the caller
 * where they do not need per-frame reactivity.
 */
export class UI {
  constructor({ settings, audio, callbacks = {} }) {
    this.settings = settings;
    this.audio = audio;
    this.callbacks = callbacks;
    this.modal = null;
    this.lastFocus = null;
    this._timers = new Set();
    this.messages = new Map();
    this._hitTimer = null;
    this._damageTimer = null;
    this._lastAmmo = null;
    this._radioQueue = [];
    this._radioActive = false;
    this.intelOpen = false;
    this.radioActive = false;
    this.level = getLevel(DEFAULT_LEVEL_ID);
    this.bestTimes = {};
    this.completed = new Set();
    this.radioHistory = [];
    this.archiveLog = [];
    this.missionClock = 0;
    this.pauseLogTab = 'radio';
    this.phase = 'SAFE_ZONE';
    this.remainingHostiles = 0;
    this.tutorialVisible = false;
    this.tutorialSeen = this._readTutorialSeen();
    this._tutorialTimer = null;
    this._lastThreatAt = -100;
    this._bindingCapture = null;
    this._focusRoot = null;

    this._cache();
    this._buildOperations();
    this._buildBindings();
    this._initCompass();
    this._bind();
    this._readProgress();
    this.syncSettings();
    this._applyMotionPreference();
    this.setMission(this.level);
  }

  _cache() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      menu: $('menu'),
      boot: $('boot'),
      bootStatus: $('boot-status'),
      pause: $('pause'),
      end: $('end-screen'),
      mobile: $('mobile-notice'),
      damageFlash: $('damage-flash'),
      hitFlash: $('hit-flash'),
      timer: $('timer'),
      timerLabel: $('timer-label'),
      objectivePhase: $('objective-phase'),
      objectiveSubLabel: $('objective-sub-label'),
      missionNav: $('mission-nav'),
      missionNavArrow: $('mission-nav-arrow'),
      missionNavLabel: $('mission-nav-label'),
      missionNavDistance: $('mission-nav-distance'),
      killCount: $('kill-count'),
      objectiveCount: $('objective-count'),
      objectiveTitle: $('objective-title'),
      objectiveFill: $('objective-fill'),
      objectiveBlock: document.querySelector('.objective-block'),
      objectiveStatus: $('objective-status'),
      objectiveLock: $('objective-lock'),
      objectiveHint: $('objective-hint'),
      hostilesRemaining: $('hostiles-remaining'),
      missionNavFloor: $('mission-nav-floor'),
      missionNavVertical: $('mission-nav-vertical'),
      missionNavVerticalText: $('mission-nav-vertical-text'),
      missionNavStairArrow: $('mission-nav-stair-arrow'),
      eventBanner: $('event-banner'),
      eventBannerKicker: $('event-banner-kicker'),
      eventBannerTitle: $('event-banner-title'),
      eventBannerSub: $('event-banner-sub'),
      threatAlert: $('threat-alert'),
      threatTitle: $('threat-title'),
      threatSub: $('threat-sub'),
      threatArrow: $('threat-arrow'),
      exfilGuide: $('exfil-guide'),
      exfilGuideArrow: $('exfil-guide-arrow'),
      exfilGuideLabel: $('exfil-guide-label'),
      exfilGuideDistance: $('exfil-guide-distance'),
      exfilGuideState: $('exfil-guide-state'),
      tutorial: $('tutorial'),
      tutorialKey: $('tutorial-key'),
      tutorialKey2: $('tutorial-key-2'),
      lockPrompt: $('lock-prompt'),
      lockPromptText: $('lock-prompt-text'),
      healthValue: $('health-value'),
      healthFill: $('health-fill'),
      shieldValue: $('shield-value'),
      shieldFill: $('shield-fill'),
      vitals: document.querySelector('.vitals'),
      lowHealth: $('low-health'),
      weaponName: $('weapon-name'),
      weaponMode: $('weapon-mode'),
      weaponClass: $('weapon-class'),
      weaponPanel: document.querySelector('.weapon-panel'),
      ammoCurrent: $('ammo-current'),
      ammoReserve: $('ammo-reserve'),
      ammoFill: $('ammo-fill'),
      reloadState: $('reload-state'),
      crosshair: $('crosshair'),
      hitmarker: $('hitmarker'),
      damageDirection: $('damage-direction'),
      killfeed: $('killfeed'),
      toast: $('toast'),
      reloadPrompt: $('reload-prompt'),
      pickupPrompt: $('pickup-prompt'),
      intelPrompt: $('intel-prompt'),
      intelPromptLabel: $('intel-prompt-label'),
      intelPromptAction: $('intel-prompt-action'),
      intelCard: $('intel-card'),
      intelKicker: $('intel-kicker'),
      intelTitle: $('intel-title'),
      intelBody: $('intel-body'),
      intelSpeaker: $('intel-speaker'),
      radio: $('radio'),
      radioSpeaker: $('radio-speaker'),
      radioRole: $('radio-role'),
      radioText: $('radio-text'),
      compassDeg: $('compass-deg'),
      compassTicks: $('compass-ticks'),
      pauseTime: $('pause-time'),
      pauseRemaining: $('pause-remaining'),
      pauseKills: $('pause-kills'),
      pauseObjective: $('pause-objective'),
      pauseObjectiveStatus: $('pause-objective-status'),
      pauseObjectiveHint: $('pause-objective-hint'),
      pauseLockNote: $('pause-lock-note'),
      pauseRadioList: $('pause-radio-list'),
      pauseArchiveList: $('pause-archive-list'),
      pauseRadioCount: $('pause-radio-count'),
      pauseArchiveCount: $('pause-archive-count'),
      pauseRadioEmpty: $('pause-radio-empty'),
      pauseArchiveEmpty: $('pause-archive-empty'),
      pauseLogRadio: $('pause-log-radio'),
      pauseLogArchive: $('pause-log-archive'),
      pauseTabs: Array.from(document.querySelectorAll('[data-log-tab]')),
      endKicker: $('end-kicker'),
      endTitle: $('end-title'),
      endTitleAccent: $('end-title-accent'),
      endCopy: $('end-copy'),
      endDebrief: $('end-debrief'),
      endGrade: $('end-grade'),
      endRating: $('end-rating'),
      endScore: $('end-score'),
      endTime: $('end-time'),
      endKills: $('end-kills'),
      endAccuracy: $('end-accuracy'),
      endHeadshots: $('end-headshots'),
      endDamage: $('end-damage'),
      endStreak: $('end-streak'),
      endNext: $('end-next'),
      bestTime: $('best-time'),
      menuLocation: $('menu-location'),
      heroCopy: $('hero-copy'),
      activeMission: $('active-mission'),
      activeReadout: $('active-readout'),
      dossierIndex: $('dossier-index'),
      dossierTitle: $('dossier-title'),
      dossierCopy: $('dossier-copy'),
      dossierObjective: $('dossier-objective'),
      dossierHostiles: $('dossier-hostiles'),
      dossierThreat: $('dossier-threat'),
      dossierExfil: $('dossier-exfil'),
      dossierCoords: $('dossier-coords'),
      diagramMain: $('diagram-main'),
      diagramAccent: $('diagram-accent'),
      diagramLabel: $('diagram-label'),
      diagramScale: $('diagram-scale'),
      operationsGrid: $('operations-grid'),
      operationsStatus: $('operations-status'),
      operationsBrief: $('operations-brief-text'),
      operationsBriefSpeaker: $('operations-brief-speaker'),
      sensitivity: $('sensitivity'),
      sensitivityValue: $('sensitivity-value'),
      fov: $('fov'),
      fovValue: $('fov-value'),
      volume: $('volume'),
      volumeValue: $('volume-value'),
      sfxVolume: $('sfx-volume'),
      sfxVolumeValue: $('sfx-volume-value'),
      uiVolume: $('ui-volume'),
      uiVolumeValue: $('ui-volume-value'),
      ambienceVolume: $('ambience-volume'),
      ambienceVolumeValue: $('ambience-volume-value'),
      radioVolume: $('radio-volume'),
      radioVolumeValue: $('radio-volume-value'),
      invertY: $('invert-y'),
      reducedMotion: $('reduced-motion'),
      highContrast: $('high-contrast'),
      subtitles: $('subtitles'),
      tutorialHints: $('tutorial-hints'),
      subtitlePreview: $('subtitle-preview'),
      subtitleSizeNote: $('subtitle-size-note'),
      colorblindNote: $('colorblind-note'),
      sprintModeNote: $('sprint-mode-note'),
      adsModeNote: $('ads-mode-note'),
      subtitleSizeButtons: Array.from(document.querySelectorAll('[data-subtitle-size]')),
      colorblindButtons: Array.from(document.querySelectorAll('[data-colorblind]')),
      sprintModeButtons: Array.from(document.querySelectorAll('[data-sprint-mode]')),
      adsModeButtons: Array.from(document.querySelectorAll('[data-ads-mode]')),
      bindingsGrid: $('bindings-grid'),
      resetBindings: $('reset-bindings'),
      qualityNote: $('quality-note'),
      qualityButtons: Array.from(document.querySelectorAll('[data-quality]')),
      startButton: $('start-button'),
      resetSettings: $('reset-settings'),
      settingsModal: $('settings-modal'),
      controlsModal: $('controls-modal'),
    };
  }

  _initCompass() {
    if (!this.el.compassTicks) return;
    this.compassMarks = [];
    const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
    for (let angle = 0; angle < 360; angle += 15) {
      const mark = document.createElement('span');
      mark.className = `compass__tick${angle % 90 === 0 ? ' compass__tick--major' : ''}`;
      mark.textContent = cardinals[angle] || (angle % 30 === 0 ? String(angle) : '');
      this.el.compassTicks.appendChild(mark);
      this.compassMarks.push({ angle, mark });
    }
  }

  _buildOperations() {
    if (!this.el.operationsGrid) return;
    this.operationCards = new Map();
    for (const level of LEVELS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'operation-card';
      card.dataset.level = level.id;
      card.style.setProperty('--op-accent', level.accent);
      card.setAttribute('aria-pressed', 'false');

      const index = document.createElement('span');
      index.className = 'operation-card__index mono';
      index.textContent = level.index;

      const body = document.createElement('span');
      body.className = 'operation-card__body';
      const meta = document.createElement('span');
      meta.className = 'operation-card__meta mono';
      meta.textContent = `${level.code.replace('OP / ', '')} // ${level.biome}`;
      const name = document.createElement('strong');
      name.className = 'operation-card__name';
      name.textContent = level.name;
      const readout = document.createElement('span');
      readout.className = 'operation-card__readout mono';
      readout.textContent = `${level.readout} // ${String(level.hostiles).padStart(2, '0')} HOSTILES`;
      body.append(meta, name, readout);

      const state = document.createElement('span');
      state.className = 'operation-card__state mono';
      state.textContent = 'READY';

      card.append(index, body, state);
      card.setAttribute('aria-label', `${level.index}. ${level.name}, ${level.location}, ${level.hostiles} hostiles, threat ${level.threat}`);
      this.el.operationsGrid.appendChild(card);
      this.operationCards.set(level.id, { card, state });
    }
  }

  _buildBindings() {
    if (!this.el.bindingsGrid) return;
    this.bindingButtons = new Map();
    for (const action of BINDING_ACTIONS) {
      if (action.mouse) continue;
      const row = document.createElement('div');
      row.className = 'binding-row';

      const label = document.createElement('span');
      label.className = 'binding-row__label mono';
      label.textContent = action.label;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'binding-key mono';
      button.dataset.binding = action.id;
      button.setAttribute('aria-label', `Rebind ${action.label}`);
      button.textContent = formatBinding(this.settings.get('bindings')?.[action.id]);

      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'binding-row__reset mono';
      reset.dataset.bindingReset = action.id;
      reset.textContent = 'DEFAULT';
      reset.setAttribute('aria-label', `Reset ${action.label} to default`);

      row.append(label, button, reset);
      this.el.bindingsGrid.appendChild(row);
      this.bindingButtons.set(action.id, button);
    }
  }

  _bind() {
    const click = this._click.bind(this);

    this.el.startButton?.addEventListener('click', () => {
      click();
      if (this.callbacks.onStart) this.callbacks.onStart();
    });

    document.getElementById('resume-button')?.addEventListener('click', () => {
      click();
      if (this.callbacks.onResume) this.callbacks.onResume();
    });

    document.getElementById('pause-restart')?.addEventListener('click', () => {
      click();
      if (this.callbacks.onRestart) this.callbacks.onRestart();
    });

    document.getElementById('pause-quit')?.addEventListener('click', () => {
      click();
      if (this.callbacks.onAbort) this.callbacks.onAbort();
    });

    document.getElementById('pause-settings')?.addEventListener('click', () => {
      click();
      this.openModal('settings-modal');
    });

    document.getElementById('end-restart')?.addEventListener('click', () => {
      click();
      if (this.callbacks.onRestart) this.callbacks.onRestart();
    });

    document.getElementById('end-menu')?.addEventListener('click', () => {
      click();
      if (this.callbacks.onAbort) this.callbacks.onAbort();
    });

    this.el.endNext?.addEventListener('click', () => {
      click();
      if (this.callbacks.onNext) this.callbacks.onNext();
    });

    this.el.operationsGrid?.addEventListener('click', (event) => {
      const card = event.target.closest('[data-level]');
      if (!card) return;
      const level = getLevel(card.dataset.level);
      click();
      this.closeModal(true);
      if (this.callbacks.onLevelSelect) this.callbacks.onLevelSelect(level.id);
    });

    // Modal triggers and closers.
    for (const trigger of document.querySelectorAll('[data-open]')) {
      trigger.addEventListener('click', () => {
        click();
        this.openModal(trigger.dataset.open);
      });
    }
    for (const closer of document.querySelectorAll('[data-close]')) {
      closer.addEventListener('click', () => {
        click();
        this.closeModal();
      });
    }

    // Settings.
    this.el.sensitivity?.addEventListener('input', (event) => {
      const value = Number(event.target.value);
      this.settings.set('sensitivity', value);
      this._updateSlider(this.el.sensitivity, this.el.sensitivityValue, value.toFixed(2), value, 0.2, 3);
      this._emitSetting('sensitivity', value);
    });

    this.el.fov?.addEventListener('input', (event) => {
      const value = Number(event.target.value);
      this.settings.set('fov', value);
      this._updateSlider(this.el.fov, this.el.fovValue, `${value}°`, value, 65, 105);
      this._emitSetting('fov', value);
    });

    this.el.volume?.addEventListener('input', (event) => {
      const value = Number(event.target.value);
      this.settings.set('volume', value);
      this._updateSlider(this.el.volume, this.el.volumeValue, `${Math.round(value * 100)}%`, value, 0, 1);
      this.audio.setVolume(value);
      this._emitSetting('volume', value);
    });

    const busSliders = [
      [this.el.sfxVolume, this.el.sfxVolumeValue, 'sfxVolume', 'sfx'],
      [this.el.uiVolume, this.el.uiVolumeValue, 'uiVolume', 'ui'],
      [this.el.ambienceVolume, this.el.ambienceVolumeValue, 'ambienceVolume', 'ambience'],
      [this.el.radioVolume, this.el.radioVolumeValue, 'radioVolume', 'radio'],
    ];
    for (const [input, output, key, bus] of busSliders) {
      input?.addEventListener('input', (event) => {
        const value = Number(event.target.value);
        this.settings.set(key, value);
        this._updateSlider(input, output, `${Math.round(value * 100)}%`, value, 0, 1);
        this.audio.setBusVolume(bus, value);
        this._emitSetting(key, value);
      });
    }

    this.el.invertY?.addEventListener('change', (event) => {
      this.settings.set('invertY', event.target.checked);
      this._emitSetting('invertY', event.target.checked);
    });

    this.el.reducedMotion?.addEventListener('change', (event) => {
      this.settings.set('reducedMotion', event.target.checked);
      this._applyMotionPreference();
      this._emitSetting('reducedMotion', event.target.checked);
    });

    this.el.highContrast?.addEventListener('change', (event) => {
      this.settings.set('highContrast', event.target.checked);
      this._applyAccessibility();
      this._emitSetting('highContrast', event.target.checked);
    });

    this.el.subtitles?.addEventListener('change', (event) => {
      this.settings.set('subtitles', event.target.checked);
      this._applyAccessibility();
      this._emitSetting('subtitles', event.target.checked);
    });

    this.el.tutorialHints?.addEventListener('change', (event) => {
      this.settings.set('tutorialHints', event.target.checked);
      if (event.target.checked) this.resetTutorialSeen();
      this._emitSetting('tutorialHints', event.target.checked);
    });

    for (const button of this.el.subtitleSizeButtons) {
      button.addEventListener('click', () => {
        click();
        const size = button.dataset.subtitleSize;
        this.settings.set('subtitleSize', size);
        this._applyAccessibility();
        this._emitSetting('subtitleSize', size);
      });
    }

    for (const button of this.el.colorblindButtons) {
      button.addEventListener('click', () => {
        click();
        const palette = button.dataset.colorblind;
        this.settings.set('colorblind', palette);
        this._applyAccessibility();
        this._emitSetting('colorblind', palette);
      });
    }

    for (const button of this.el.sprintModeButtons) {
      button.addEventListener('click', () => {
        click();
        const mode = button.dataset.sprintMode;
        this.settings.set('sprintMode', mode);
        this._syncModeButtons();
        this._emitSetting('sprintMode', mode);
      });
    }

    for (const button of this.el.adsModeButtons) {
      button.addEventListener('click', () => {
        click();
        const mode = button.dataset.adsMode;
        this.settings.set('adsMode', mode);
        this._syncModeButtons();
        this._emitSetting('adsMode', mode);
      });
    }

    for (const button of this.el.qualityButtons) {
      button.addEventListener('click', () => {
        click();
        const quality = button.dataset.quality;
        this.settings.set('quality', quality);
        this._syncQuality();
        this._emitSetting('quality', quality);
      });
    }

    // Key rebinding: the next key press is captured and written to settings.
    this.el.bindingsGrid?.addEventListener('click', (event) => {
      const reset = event.target.closest('[data-binding-reset]');
      if (reset) {
        click();
        const action = getBindingAction(reset.dataset.bindingReset);
        if (action) this.settings.setBinding(action.id, action.fallback);
        this._applyBindings();
        return;
      }
      const button = event.target.closest('[data-binding]');
      if (!button) return;
      click();
      this._beginBindingCapture(button.dataset.binding);
    });

    this.el.resetBindings?.addEventListener('click', () => {
      click();
      this.settings.resetBindings();
      this._applyBindings();
    });

    this._onCaptureKey = (event) => {
      if (!this._bindingCapture) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === 'Escape') {
        this._cancelBindingCapture();
        return;
      }
      if (!isBindableCode(event.code)) return;
      this.settings.setBinding(this._bindingCapture, event.code);
      this._cancelBindingCapture();
      this._applyBindings();
      this.audio.uiClick();
    };
    window.addEventListener('keydown', this._onCaptureKey, true);

    for (const tab of this.el.pauseTabs) {
      tab.addEventListener('click', () => {
        this._click();
        this.setPauseLogTab(tab.dataset.logTab);
      });
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const next = tab.dataset.logTab === 'radio' ? 'archive' : 'radio';
        this.setPauseLogTab(next);
        this.el.pauseTabs.find((entry) => entry.dataset.logTab === next)?.focus();
      });
    }

    document.getElementById('pause-controls')?.addEventListener('click', () => {
      click();
      this.openModal('controls-modal');
    });

    this.el.resetSettings?.addEventListener('click', () => {
      click();
      this.settings.reset();
      this.syncSettings();
      this.audio.setVolume(this.settings.get('volume'));
      this._emitSetting('reset', true);
    });

    // Esc closes a modal, otherwise is handled by the game's pointer-lock flow.
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Escape' && this.modal) {
        event.preventDefault();
        this.closeModal();
      }
    });

    // Keyboard trap for dialogs and the pause / end overlays.
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const root = this.modal || this._focusRoot;
      if (!root) return;
      const scope = this.modal || root;
      const focusable = Array.from(scope.querySelectorAll(FOCUSABLE)).filter(
        (node) => node.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    // UI audio feedback, delegated to avoid dozens of listeners.
    for (const button of document.querySelectorAll('.btn, .icon-btn, .segmented button')) {
      button.addEventListener('pointerenter', () => this.audio.uiHover());
    }
  }

  _click() {
    this.audio.uiClick();
  }

  _updateSlider(input, output, label, value, min, max) {
    if (!input) return;
    if (output) output.textContent = label;
    const pct = ((value - min) / (max - min)) * 100;
    input.style.setProperty('--fill', `${pct}%`);
  }

  _emitSetting(key, value) {
    document.getElementById('save-warning').hidden = !this.settings.saveFailed;
    if (this.callbacks.onSettingsChange) this.callbacks.onSettingsChange(key, value);
  }

  _applyMotionPreference() {
    const reduced = this.settings.get('reducedMotion');
    document.documentElement.classList.toggle('user-reduced-motion', reduced);
  }

  /** Visual accessibility classes live on <html> so every overlay inherits them. */
  _applyAccessibility() {
    const root = document.documentElement;
    const s = this.settings;
    root.classList.toggle('hc-hud', Boolean(s.get('highContrast')));
    root.classList.toggle('subtitles-off', !s.get('subtitles'));
    root.classList.toggle('subtitles-large', s.get('subtitleSize') === 'large');
    for (const palette of ['deuteranopia', 'protanopia', 'tritanopia']) {
      root.classList.toggle(`cb-${palette}`, s.get('colorblind') === palette);
    }
    for (const button of this.el.subtitleSizeButtons) {
      button.setAttribute('aria-checked', String(button.dataset.subtitleSize === s.get('subtitleSize')));
    }
    for (const button of this.el.colorblindButtons) {
      button.setAttribute('aria-checked', String(button.dataset.colorblind === s.get('colorblind')));
    }
    const colorLabels = {
      off: 'DEFAULT',
      deuteranopia: 'DEUTERANOPIA',
      protanopia: 'PROTANOPIA',
      tritanopia: 'TRITANOPIA',
    };
    if (this.el.colorblindNote) this.el.colorblindNote.textContent = colorLabels[s.get('colorblind')];
    if (this.el.subtitleSizeNote) {
      this.el.subtitleSizeNote.textContent = s.get('subtitleSize') === 'large' ? 'LARGE' : 'STANDARD';
    }
    if (this.el.subtitlePreview) {
      this.el.subtitlePreview.hidden = !s.get('subtitles');
    }
  }

  _syncModeButtons() {
    const sprint = this.settings.get('sprintMode');
    const ads = this.settings.get('adsMode');
    for (const button of this.el.sprintModeButtons) {
      button.setAttribute('aria-checked', String(button.dataset.sprintMode === sprint));
    }
    for (const button of this.el.adsModeButtons) {
      button.setAttribute('aria-checked', String(button.dataset.adsMode === ads));
    }
    if (this.el.sprintModeNote) this.el.sprintModeNote.textContent = sprint.toUpperCase();
    if (this.el.adsModeNote) this.el.adsModeNote.textContent = ads.toUpperCase();
    for (const label of document.querySelectorAll('[data-mode-label]')) {
      const mode = label.dataset.modeLabel === 'sprint' ? sprint : ads;
      label.textContent = mode.toUpperCase();
    }
  }

  _beginBindingCapture(actionId) {
    const action = getBindingAction(actionId);
    if (!action) return;
    if (this._bindingCapture) this._cancelBindingCapture();
    this._bindingCapture = actionId;
    const button = this.bindingButtons?.get(actionId);
    if (button) {
      button.classList.add('is-capturing');
      button.textContent = 'PRESS KEY…';
    }
  }

  _cancelBindingCapture() {
    if (!this._bindingCapture) return;
    const button = this.bindingButtons?.get(this._bindingCapture);
    if (button) button.classList.remove('is-capturing');
    this._bindingCapture = null;
    this._syncBindingButtons();
  }

  _syncBindingButtons() {
    const bindings = this.settings.get('bindings');
    for (const [action, button] of this.bindingButtons || []) {
      button.textContent = formatBinding(bindings[action]);
      button.classList.remove('is-capturing');
      button.setAttribute(
        'title',
        `${getBindingAction(action)?.label || action} — click to rebind`,
      );
    }
  }

  _applyBindings() {
    this._syncBindingButtons();
    this._updateBindingLabels();
    this._emitSetting('bindings', this.settings.get('bindings'));
  }

  /** Rewrite every inline key hint from the live binding map. */
  _updateBindingLabels() {
    const bindings = this.settings.get('bindings');
    for (const node of document.querySelectorAll('[data-bind]')) {
      const action = node.getAttribute('data-bind');
      if (bindings[action]) node.textContent = formatBinding(bindings[action]);
    }
    if (this.el.tutorialKey) this.el.tutorialKey.textContent = formatBinding(bindings.briefing);
    if (this.el.tutorialKey2) this.el.tutorialKey2.textContent = formatBinding(bindings.briefing);
  }

  syncSettings() {
    const s = this.settings.values;
    if (this.el.sensitivity) {
      this.el.sensitivity.value = s.sensitivity;
      this._updateSlider(this.el.sensitivity, this.el.sensitivityValue, Number(s.sensitivity).toFixed(2), s.sensitivity, 0.2, 3);
    }
    if (this.el.fov) {
      this.el.fov.value = s.fov;
      this._updateSlider(this.el.fov, this.el.fovValue, `${s.fov}°`, s.fov, 65, 105);
    }
    if (this.el.volume) {
      this.el.volume.value = s.volume;
      this._updateSlider(this.el.volume, this.el.volumeValue, `${Math.round(s.volume * 100)}%`, s.volume, 0, 1);
    }
    const buses = [
      [this.el.sfxVolume, this.el.sfxVolumeValue, s.sfxVolume],
      [this.el.uiVolume, this.el.uiVolumeValue, s.uiVolume],
      [this.el.ambienceVolume, this.el.ambienceVolumeValue, s.ambienceVolume],
      [this.el.radioVolume, this.el.radioVolumeValue, s.radioVolume],
    ];
    for (const [input, output, value] of buses) {
      if (!input) continue;
      input.value = value;
      this._updateSlider(input, output, `${Math.round(value * 100)}%`, value, 0, 1);
    }
    if (this.el.invertY) this.el.invertY.checked = s.invertY;
    if (this.el.reducedMotion) this.el.reducedMotion.checked = s.reducedMotion;
    if (this.el.highContrast) this.el.highContrast.checked = s.highContrast;
    if (this.el.subtitles) this.el.subtitles.checked = s.subtitles;
    if (this.el.tutorialHints) this.el.tutorialHints.checked = s.tutorialHints;
    this._applyMotionPreference();
    this._applyAccessibility();
    this._syncModeButtons();
    this._syncBindingButtons();
    this._updateBindingLabels();
    this._syncQuality();
  }

  _syncQuality() {
    const quality = this.settings.get('quality');
    for (const button of this.el.qualityButtons) {
      const active = button.dataset.quality === quality;
      button.setAttribute('aria-checked', String(active));
    }
    if (this.el.qualityNote) {
      this.el.qualityNote.textContent =
        quality === 'high' ? 'BLOOM + SHADOWS' : quality === 'medium' ? 'BALANCED' : 'PERFORMANCE';
    }
  }

  openModal(id) {
    const target = document.getElementById(id);
    if (!target) return;
    if (this.modal && this.modal !== target) this.closeModal(true);
    this.lastFocus = document.activeElement;
    this.modal = target;
    target.hidden = false;
    document.body.classList.add('modal-open');
    const first = target.querySelector(FOCUSABLE);
    if (first) requestAnimationFrame(() => first.focus({ preventScroll: true }));
  }

  closeModal(silent = false) {
    if (!this.modal) return;
    this.modal.hidden = true;
    this.modal = null;
    document.body.classList.remove('modal-open');
    if (this.lastFocus && typeof this.lastFocus.focus === 'function') {
      this.lastFocus.focus({ preventScroll: true });
    }
    if (!silent) this.audio.uiClick();
  }

  /* ------------------------------------------------------------------ */
  /* Screen state                                                       */
  /* ------------------------------------------------------------------ */

  setMission(levelOrId) {
    const level = typeof levelOrId === 'string' ? getLevel(levelOrId) : levelOrId;
    if (!level) return;
    this.level = level;

    if (this.el.heroCopy) this.el.heroCopy.textContent = level.hero;
    if (this.el.menuLocation) this.el.menuLocation.textContent = `${level.locationShort} / ${level.coords}`;
    if (this.el.activeMission) this.el.activeMission.textContent = `${level.index} / ${level.name}`;
    if (this.el.activeReadout) this.el.activeReadout.textContent = level.readout;
    if (this.el.dossierIndex) this.el.dossierIndex.textContent = level.code;
    if (this.el.dossierTitle) this.el.dossierTitle.textContent = level.dossierTitle;
    if (this.el.dossierCopy) this.el.dossierCopy.textContent = level.brief;
    if (this.el.dossierObjective) this.el.dossierObjective.textContent = level.objective;
    if (this.el.dossierHostiles) {
      this.el.dossierHostiles.textContent = `${String(level.hostiles).padStart(2, '0')} // ${this.completed.has(level.id) ? 'CLEARED' : 'ACTIVE'}`;
    }
    if (this.el.dossierThreat) this.el.dossierThreat.textContent = level.threat;
    if (this.el.dossierExfil) this.el.dossierExfil.textContent = level.exfilLabel ? `MANUAL // ${level.exfilLabel}` : 'MANUAL';
    if (this.el.dossierCoords) this.el.dossierCoords.textContent = level.coords;
    if (this.el.objectiveTitle) this.el.objectiveTitle.textContent = level.objective;
    if (this.el.diagramMain) this.el.diagramMain.setAttribute('d', level.diagram.main);
    if (this.el.diagramAccent) {
      this.el.diagramAccent.setAttribute('d', level.diagram.accent);
      this.el.diagramAccent.setAttribute('stroke', level.accent);
    }
    if (this.el.diagramLabel) this.el.diagramLabel.textContent = `${level.locationShort} // GRID ${level.index}`;
    if (this.el.diagramScale) this.el.diagramScale.textContent = `THREAT ${level.threat}`;
    const briefLine = getNarrative(level.id).intro?.[0];
    if (this.el.operationsBrief && briefLine) {
      this.el.operationsBrief.textContent = briefLine.text;
      if (this.el.operationsBriefSpeaker) {
        this.el.operationsBriefSpeaker.textContent = `${getSpeaker(briefLine.speaker).name} // MISSION COMMAND`;
      }
    }
    const startIndex = this.el.startButton?.querySelector('.btn__index');
    if (startIndex) startIndex.textContent = level.index;

    this.setObjectiveState({
      status: 'STANDBY',
      progress: 0,
      locked: false,
      lockReason: '',
      hint: 'CLOCK STARTS WHEN YOU LEAVE THE SAFE ZONE // KILLS NEVER END THE MISSION',
    });
    this.updateHostiles({ remaining: level.hostiles, killed: 0, total: level.hostiles });
    this._refreshOperationStates();
    this._renderBestTime();
  }

  _refreshOperationStates() {
    if (!this.operationCards) return;
    for (const level of LEVELS) {
      const entry = this.operationCards.get(level.id);
      if (!entry) continue;
      const active = level.id === this.level.id;
      const cleared = this.completed.has(level.id);
      entry.card.classList.toggle('is-active', active);
      entry.card.classList.toggle('is-cleared', cleared);
      entry.card.setAttribute('aria-pressed', String(active));
      entry.state.textContent = active ? 'ACTIVE' : cleared ? 'CLEARED' : 'READY';
    }
    if (this.el.operationsStatus) {
      this.el.operationsStatus.textContent = `${String(LEVELS.length).padStart(2, '0')} OPERATIONS // ${String(this.completed.size).padStart(2, '0')} CLEARED`;
    }
    if (this.el.dossierHostiles) {
      this.el.dossierHostiles.textContent = `${String(this.level.hostiles).padStart(2, '0')} // ${this.completed.has(this.level.id) ? 'CLEARED' : 'ACTIVE'}`;
    }
  }

  _renderBestTime() {
    const time = this.bestTimes[this.level.id] ?? null;
    this.bestTime = time;
    if (this.el.bestTime) {
      this.el.bestTime.textContent = time ? `BEST TIME ${formatTime(time)}` : 'BEST TIME —:—';
    }
  }

  showMenu() {
    this.el.menu.hidden = false;
    this.el.menu.classList.remove('is-leaving');
    this.el.hud.classList.add('is-hidden');
    this.el.hud.setAttribute('aria-hidden', 'true');
    this.el.pause.hidden = true;
    this.el.end.hidden = true;
    this.el.end.classList.remove('is-defeat');
    this.el.damageFlash.classList.remove('is-active');
    this.el.toast.classList.remove('is-visible');
    this.el.reloadPrompt.classList.remove('is-visible');
    this.el.pickupPrompt.classList.remove('is-visible');
    this.setIntelPrompt(false);
    this.updateNavigation({ active: false });
    this.hideRadio();
    this.hideIntel();
    this.hideEventBanner();
    this.hideThreatAlert();
    this.updateExfilGuide({ visible: false });
    this.hideTutorial();
    this.setLockState({ locked: true, visible: false });
    this._focusRoot = null;
    this.closeModal(true);
    this.syncSettings();
  }

  enterGame() {
    this.el.menu.classList.add('is-leaving');
    this.el.hud.classList.remove('is-hidden');
    this.el.hud.setAttribute('aria-hidden', 'false');
    this.el.pause.hidden = true;
    this.el.end.hidden = true;
    this.el.damageFlash.classList.remove('is-active');
    this.el.hitFlash.classList.remove('is-active');
    this.setIntelPrompt(false);
    this._focusRoot = null;
    this._lastLocked = null;
  }

  showPause(stats = {}) {
    this.el.pause.hidden = false;
    this._focusRoot = this.el.pause;
    this.el.pauseTime.textContent = formatTime(stats.remainingTime ?? stats.elapsed ?? 0);
    this.el.pauseRemaining.textContent = String(stats.remaining ?? 0).padStart(2, '0');
    this.el.pauseKills.textContent = String(stats.kills ?? 0).padStart(2, '0');
    if (stats.objective && this.el.pauseObjective) {
      this.el.pauseObjective.textContent = stats.objective;
    }
    if (stats.objectiveStatus && this.el.pauseObjectiveStatus) {
      this.el.pauseObjectiveStatus.textContent = stats.objectiveStatus;
      this.el.pauseObjectiveStatus.dataset.state = String(stats.objectiveStatus).toLowerCase();
      this.el.pauseObjectiveStatus.classList.toggle('is-locked', stats.objectiveLocked);
    }
    if (stats.objectiveHint && this.el.pauseObjectiveHint) {
      this.el.pauseObjectiveHint.textContent = stats.objectiveHint;
    }
    this._renderPauseLogs();
    this.setPauseLogTab(this.pauseLogTab);
    const resume = this.el.pause.querySelector('#resume-button');
    const first = resume || this.el.pause.querySelector(FOCUSABLE);
    if (first) first.focus({ preventScroll: true });
  }

  hidePause() {
    this.el.pause.hidden = true;
    if (this._focusRoot === this.el.pause) this._focusRoot = null;
  }

  showEnd({ victory, stats, level = this.level, failureReason = null }) {
    this.level = level;
    const timedOut = !victory && failureReason === 'timeout';
    this.el.hud.classList.add('is-hidden');
    this.el.pause.hidden = true;
    this.el.end.hidden = false;
    this._focusRoot = this.el.end;
    this.setIntelPrompt(false);
    this.hideRadio();
    this.hideIntel();
    this.hideEventBanner();
    this.hideThreatAlert();
    this.hideTutorial();
    this.closeModal(true);
    this.el.end.classList.toggle('is-defeat', !victory);

    const accuracy = clamp(stats.accuracy || 0, 0, 1);
    const time = stats.elapsed || 0;
    const kills = Math.max(0, Math.round(stats.kills || 0));
    const total = Math.max(kills, stats.total || kills || 1);
    const headshots = Math.max(0, Math.round(stats.headshots || 0));
    const damage = Math.max(0, Math.round(stats.damageTaken || 0));

    const timeBonus = victory ? Math.max(0, 6000 - Math.round(time * 18)) : 0;
    const rawScore = kills * 1000 + headshots * 140 + Math.round(accuracy * 2000) + timeBonus - damage * 12;
    const score = Math.max(0, rawScore);

    let grade = 'C';
    let rating = 'COMPLIANT';
    if (victory) {
      if (score >= 14500) {
        grade = 'S';
        rating = 'EXEMPLARY';
      } else if (score >= 11500) {
        grade = 'A';
        rating = 'SUPERIOR';
      } else if (score >= 8500) {
        grade = 'B';
        rating = 'EFFECTIVE';
      } else {
        grade = 'C';
        rating = 'ADEQUATE';
      }
    } else {
      grade = 'F';
      rating = 'SIGNAL LOST';
    }

    this.el.endKicker.textContent = victory
      ? `OPERATION COMPLETE // ${level.locationShort} SECURED`
      : timedOut
        ? `EXFIL WINDOW CLOSED // ${level.locationShort} NOT SECURED`
        : `OPERATIVE DOWN // ${level.locationShort} LOST`;
    this.el.endTitle.setAttribute('aria-label', victory ? 'Mission complete' : timedOut ? 'Exfil failed' : 'Signal lost');
    this.el.endTitle.childNodes[0].nodeValue = victory ? 'MISSION' : timedOut ? 'EXFIL' : 'SIGNAL';
    this.el.endTitleAccent.textContent = victory ? 'COMPLETE' : timedOut ? 'FAILED' : 'LOST';
    this.el.endCopy.textContent = victory
      ? level.victoryCopy
      : timedOut
        ? level.timeoutCopy || 'The extraction window closed before you reached the pad. The mission is not complete.'
        : level.defeatCopy;
    if (this.el.endDebrief) {
      this.el.endDebrief.textContent = victory ? stats.debrief || '' : '';
      this.el.endDebrief.hidden = !victory || !stats.debrief;
    }
    this.el.endGrade.textContent = grade;
    this.el.endRating.textContent = rating;
    this.el.endScore.textContent = `SCORE ${String(score).padStart(6, '0')}`;
    this.el.endTime.textContent = formatTime(time);
    this.el.endKills.textContent = `${String(kills).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    this.el.endAccuracy.textContent = `${Math.round(accuracy * 100)}%`;
    this.el.endHeadshots.textContent = String(headshots).padStart(2, '0');
    this.el.endDamage.textContent = String(damage).padStart(3, '0');
    this.el.endStreak.textContent = String(stats.bestStreak || 0).padStart(2, '0');

    if (victory) this._maybeSaveBestTime(time);
    const next = victory ? getNextLevel(level.id) : null;
    if (this.el.endNext) {
      this.el.endNext.hidden = !next;
      this.el.endNext.title = next ? `Continue to ${next.name}` : '';
    }
    this.el.end.classList.toggle('has-next', Boolean(next));

    const first = Array.from(this.el.end.querySelectorAll(FOCUSABLE)).find((node) => node.offsetParent !== null);
    if (first) requestAnimationFrame(() => first.focus({ preventScroll: true }));
  }

  showBootDone() {
    this.el.boot.classList.add('is-done');
    setTimeout(() => {
      this.el.boot.hidden = true;
    }, 800);
  }

  showBootStatus(text) {
    if (this.el.bootStatus) this.el.bootStatus.textContent = text;
  }

  showFatalError() {
    document.getElementById('webgl-error').hidden = false;
    this.el.boot.hidden = true;
  }

  showMobileNotice() {
    this.el.mobile.hidden = false;
    this.el.menu.hidden = true;
    this.el.hud.classList.add('is-hidden');
    this.el.boot.hidden = true;
  }

  /* ------------------------------------------------------------------ */
  /* HUD updates                                                        */
  /* ------------------------------------------------------------------ */

  updateHealth(health, shield) {
    const h = clamp(health, 0, 100);
    const s = clamp(shield, 0, 50);
    this.el.healthValue.textContent = String(Math.ceil(h));
    this.el.shieldValue.textContent = String(Math.ceil(s));
    this.el.healthFill.style.width = `${h}%`;
    this.el.shieldFill.style.width = `${(s / 50) * 100}%`;
    const critical = h <= 30;
    this.el.vitals.classList.toggle('is-critical', critical);
    this.showLowHealthWarning(critical);
  }

  updateAmmo(state) {
    const { current, reserve, max, reloading } = state;
    this.el.ammoCurrent.textContent = String(current).padStart(2, '0');
    this.el.ammoReserve.textContent = String(reserve).padStart(3, '0');
    const ratio = max > 0 ? current / max : 0;
    this.el.ammoFill.style.width = `${ratio * 100}%`;
    this.el.ammoCurrent.classList.toggle('is-low', current > 0 && current <= Math.max(2, Math.ceil(max * 0.18)));
    this.el.weaponPanel.classList.toggle('is-low', current === 0);
    this.el.reloadPrompt.classList.toggle('is-visible', current === 0 && !reloading && reserve > 0);
    this.el.crosshair.classList.toggle('is-empty', current === 0);
    this.el.reloadState.textContent = reloading ? 'RELOADING' : current === 0 ? 'MAG EMPTY' : '';
    if (this.el.ammoCurrent.textContent !== this._lastAmmo) {
      this._lastAmmo = this.el.ammoCurrent.textContent;
      this.el.ammoCurrent.animate(
        [
          { transform: 'translateY(-4px)', opacity: 0.55 },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        { duration: 130, easing: 'cubic-bezier(.22,1,.36,1)' },
      );
    }
  }

  updateWeapon(weapon) {
    this.el.weaponName.textContent = weapon.name;
    this.el.weaponMode.textContent = weapon.mode;
    this.el.weaponClass.textContent = weapon.category;
    const slot = this.el.weaponPanel.querySelector('.weapon-panel__slot b');
    if (slot) slot.textContent = String(weapon.slot).padStart(2, '0');
    this.el.reloadState.textContent = '';
  }

  /**
   * Enemy count and kill progress are deliberately separate readouts.
   * Killing hostiles never advances the primary objective track.
   */
  updateHostiles({ remaining = 0, killed = 0, total = 0 } = {}) {
    const remainingLabel = String(Math.max(0, remaining)).padStart(2, '0');
    const killedLabel = String(Math.max(0, killed)).padStart(2, '0');
    const totalLabel = String(Math.max(0, total)).padStart(2, '0');
    if (this.el.objectiveCount) this.el.objectiveCount.textContent = remainingLabel;
    if (this.el.hostilesRemaining) this.el.hostilesRemaining.textContent = remainingLabel;
    if (this.el.killCount) {
      const totalSpan = this.el.killCount.querySelector('span');
      if (totalSpan) {
        this.el.killCount.childNodes[0].nodeValue = killedLabel;
        totalSpan.textContent = `/${totalLabel}`;
      } else {
        this.el.killCount.textContent = `${killedLabel}/${totalLabel}`;
      }
    }
    this.el.objectiveBlock?.classList.toggle('is-cleared', total > 0 && remaining === 0);
    this.remainingHostiles = Math.max(0, remaining);
    this._syncHostileLabel();
  }

  setDeployment({ currentWave, maxWave, remaining }) {
    this.deployment = { currentWave, maxWave, remaining };
    const label = this.el.objectiveSubLabel;
    if (!label) return;
    const wave = maxWave > 1 ? 'WAVE ' + currentWave + '/' + maxWave + ' · ' : '';
    const title = wave + 'IN FIELD';
    const count = String(remaining).padStart(2, '0');
    if (label.textContent !== title) label.textContent = title;
    if (this.el.objectiveCount.textContent !== count) this.el.objectiveCount.textContent = count;
  }

  _syncHostileLabel() {
    if (!this.el.objectiveSubLabel) return;
    if (this.deployment) return this.setDeployment(this.deployment);
    if (this.remainingHostiles <= 0 && this.phase !== 'SAFE_ZONE') {
      this.el.objectiveSubLabel.textContent = 'SECTOR CLEAR';
      return;
    }
    this.el.objectiveSubLabel.textContent =
      this.phase === 'EXTRACTION_ACTIVE' ? 'HOSTILES STILL ACTIVE' : 'HOSTILES REMAINING';
  }

  setObjectiveState({
    status = null,
    progress = null,
    locked = null,
    lockReason = '',
    hint = null,
  } = {}) {
    if (status && this.el.objectiveStatus) {
      this.el.objectiveStatus.textContent = status;
      this.el.objectiveStatus.dataset.state = String(status).toLowerCase();
    }
    if (locked !== null && this.el.objectiveStatus) {
      this.el.objectiveStatus.classList.toggle('is-locked', Boolean(locked));
    }
    if (this.el.objectiveLock) {
      this.el.objectiveLock.textContent = lockReason || '';
      this.el.objectiveLock.hidden = !lockReason;
    }
    if (progress !== null && this.el.objectiveFill) {
      this.el.objectiveFill.style.width = `${clamp(progress, 0, 1) * 100}%`;
      this.el.objectiveFill.parentElement?.classList.toggle('is-complete', progress >= 1);
    }
    if (hint !== null && this.el.objectiveHint) {
      this.el.objectiveHint.textContent = hint;
      this.el.objectiveHint.hidden = !hint;
    }
  }

  setObjectiveProgress(done) {
    this.setObjectiveState({ progress: done ? 1 : 0 });
  }

  noteClock(elapsed) {
    if (Number.isFinite(elapsed)) this.missionClock = elapsed;
  }

  updateTimer(seconds) {
    this.el.timer.textContent = formatTime(seconds);
  }

  setTimer(seconds, { frozen = false, label = null } = {}) {
    this.el.timer.textContent = formatTime(Math.max(0, seconds));
    this.el.timer.classList.toggle('is-frozen', Boolean(frozen));
    this.el.timer.classList.toggle('is-critical', !frozen && seconds <= 60);
    this.el.timer.parentElement?.classList.toggle('is-critical', !frozen && seconds <= 60);
    if (label && this.el.timerLabel) this.el.timerLabel.textContent = label;
  }

  markTimerCritical(critical) {
    this.el.timer.classList.toggle('is-critical', Boolean(critical));
    this.el.timer.parentElement?.classList.toggle('is-critical', Boolean(critical));
  }

  setMissionPhase(phase, {
    objective = null,
    extraction = 'EXTRACTION',
    frozen = false,
  } = {}) {
    this.phase = phase;
    const kicker = {
      SAFE_ZONE: 'SAFE ZONE // CLOCK HOLD',
      MISSION_ACTIVE: 'ACTIVE DIRECTIVE',
      OBJECTIVE_COMPLETED: 'OBJECTIVE COMPLETE',
      EXTRACTION_ACTIVE: 'EXTRACTION ACTIVE',
      MISSION_SUCCESS: 'EXFIL COMPLETE',
      MISSION_FAILED: 'MISSION FAILED',
    }[phase] || 'ACTIVE DIRECTIVE';
    if (this.el.objectivePhase) this.el.objectivePhase.textContent = kicker;
    if (objective && this.el.objectiveTitle) this.el.objectiveTitle.textContent = objective;
    this._syncHostileLabel();
    if (this.el.timerLabel) {
      this.el.timerLabel.textContent = frozen ? 'EXFIL WINDOW' : 'TIME TO EXFIL';
    }
    if (this.el.timer) this.el.timer.classList.toggle('is-frozen', Boolean(frozen));
    this.el.hud?.classList.toggle('is-exfil', phase === 'EXTRACTION_ACTIVE');
    this.el.hud?.classList.toggle('is-objective', phase === 'OBJECTIVE_COMPLETED' || phase === 'EXTRACTION_ACTIVE');
    if (phase === 'EXTRACTION_ACTIVE' && extraction) {
      this.el.objectiveTitle?.setAttribute('data-extraction', extraction);
    }
  }

  updateNavigation({
    active = false,
    label = '',
    distance = 0,
    bearing = 0,
    extraction = false,
    locked = false,
    floor = 1,
    targetY = 0,
    vertical = null,
  } = {}) {
    if (!this.el.missionNav) return;
    this.el.missionNav.classList.toggle('is-visible', Boolean(active));
    this.el.missionNav.classList.toggle('is-extraction', Boolean(extraction));
    this.el.missionNav.classList.toggle('is-locked', Boolean(locked));
    this.el.missionNav.setAttribute('aria-hidden', String(!active));
    if (!active) {
      if (this.el.missionNavVertical) this.el.missionNavVertical.hidden = true;
      return;
    }
    if (this.el.missionNavLabel) this.el.missionNavLabel.textContent = label;
    if (this.el.missionNavDistance) {
      this.el.missionNavDistance.textContent = `${String(Math.max(0, Math.round(distance))).padStart(3, '0')} M`;
    }
    if (this.el.missionNavArrow) {
      this.el.missionNavArrow.style.transform = `rotate(${(bearing * 180) / Math.PI}deg)`;
    }
    const playerFloor = vertical?.playerFloor ?? 1;
    if (this.el.missionNavFloor) {
      const floorLabel = `L${floor}`;
      this.el.missionNavFloor.textContent = floorLabel;
      this.el.missionNavFloor.classList.toggle('is-up', Boolean(vertical?.active) && vertical?.state === 'up');
      this.el.missionNavFloor.classList.toggle('is-down', Boolean(vertical?.active) && vertical?.state === 'down');
      this.el.missionNavFloor.classList.toggle('is-same', !vertical?.active || playerFloor === floor);
      this.el.missionNavFloor.hidden = false;
    }

    const verticalRow = this.el.missionNavVertical;
    if (!verticalRow) return;
    const show = Boolean(vertical?.active);
    verticalRow.hidden = !show;
    this.el.missionNav.classList.toggle('has-vertical', show);
    if (!show) {
      if (this.el.missionNavVerticalText) this.el.missionNavVerticalText.textContent = '';
      if (this.el.missionNavStairArrow) this.el.missionNavStairArrow.style.transform = 'rotate(0deg)';
      return;
    }
    const up = vertical.state === 'up';
    const delta = Math.abs(Number(vertical.delta) || Math.abs(targetY - 0));
    const distanceLabel = Number.isFinite(vertical.stairDistance)
      ? ` · ${String(Math.max(0, Math.round(vertical.stairDistance))).padStart(2, '0')} M`
      : '';
    const stairName = vertical.stairName ? String(vertical.stairName).toUpperCase() : null;
    const text = stairName
      ? `${up ? 'ASCEND' : 'DESCEND'} // ${stairName}${distanceLabel}`
      : `${up ? 'ASCEND' : 'DESCEND'} // FIND A STAIR TO L${floor} (${delta.toFixed(1)} M)`;
    if (this.el.missionNavVerticalText) this.el.missionNavVerticalText.textContent = text;
    if (this.el.missionNavStairArrow) {
      this.el.missionNavStairArrow.textContent = up ? '↑' : '↓';
      if (vertical.stairBearing !== null && vertical.stairBearing !== undefined) {
        this.el.missionNavStairArrow.style.transform = `rotate(${(vertical.stairBearing * 180) / Math.PI}deg)`;
      } else {
        this.el.missionNavStairArrow.style.transform = 'rotate(0deg)';
      }
    }
    verticalRow.classList.toggle('is-up', up);
    verticalRow.classList.toggle('is-down', !up);
  }

  /**
   * HUD extraction vector, revealed only after the operation is fully cleared.
   * It is separate from the normal mission waypoint: it exists to point at the
   * physical pad, and states plainly whether the objective has authorised it.
   */
  updateExfilGuide({
    visible = false,
    bearing = 0,
    distance = 0,
    active = false,
    label = 'EXTRACTION',
    lockReason = 'SECURE OBJECTIVE',
  } = {}) {
    if (!this.el.exfilGuide) return;
    this.el.exfilGuide.classList.toggle('is-visible', Boolean(visible));
    this.el.exfilGuide.classList.toggle('is-active', Boolean(active));
    this.el.exfilGuide.setAttribute('aria-hidden', String(!visible));
    if (!visible) return;
    if (this.el.exfilGuideArrow) {
      this.el.exfilGuideArrow.style.transform = `rotate(${(bearing * 180) / Math.PI}deg)`;
    }
    if (this.el.exfilGuideLabel) this.el.exfilGuideLabel.textContent = label;
    if (this.el.exfilGuideDistance) {
      this.el.exfilGuideDistance.textContent = `${String(Math.max(0, Math.round(distance))).padStart(3, '0')} M`;
    }
    if (this.el.exfilGuideState) {
      this.el.exfilGuideState.textContent = active
        ? 'ACTIVE // REACH THE PAD'
        : `LOCKED // ${lockReason}`;
    }
  }

  updateCompass(yaw) {
    const deg = ((-yaw * 180) / Math.PI + 360) % 360;
    this.el.compassDeg.textContent = String(Math.round(deg) % 360).padStart(3, '0');
    if (!this.compassMarks) return;
    // The displayed band spans ±60°, matching the masked compass window.
    for (const { angle, mark } of this.compassMarks) {
      let delta = angle - deg;
      delta = ((delta + 540) % 360) - 180;
      const visible = Math.abs(delta) <= 64;
      mark.style.left = `${50 + (delta / 128) * 100}%`;
      mark.style.opacity = visible ? String(1 - Math.abs(delta) / 92) : '0';
      mark.style.visibility = visible ? 'visible' : 'hidden';
    }
  }

  updateCrosshair({ spread, aiming, enemyTarget }) {
    const px = Math.round(3 + spread * 17);
    this.el.crosshair.style.setProperty('--spread', `${px}px`);
    this.el.crosshair.classList.toggle('is-ads', aiming);
    this.el.crosshair.classList.toggle('is-enemy', Boolean(enemyTarget));
  }

  setReloadState(reloading, progress = 0) {
    this.el.reloadState.textContent = reloading ? `RELOADING ${Math.round(progress * 100)}%` : '';
    this.el.reloadPrompt.classList.toggle('is-visible', false);
  }

  setPickupPrompt(visible) {
    this.el.pickupPrompt.classList.toggle('is-visible', Boolean(visible));
  }

  showHitmarker({ headshot = false, killed = false } = {}) {
    const marker = this.el.hitmarker;
    marker.classList.remove('is-hit', 'is-kill', 'is-headshot');
    void marker.offsetWidth;
    marker.classList.add('is-hit');
    if (headshot) marker.classList.add('is-headshot');
    if (killed) marker.classList.add('is-kill');
    clearTimeout(this._hitTimer);
    this._hitTimer = setTimeout(() => {
      marker.classList.remove('is-hit', 'is-kill', 'is-headshot');
    }, 220);
  }

  flashDamage() {
    this.el.damageFlash.classList.add('is-active');
    clearTimeout(this._damageTimer);
    this._damageTimer = setTimeout(() => {
      this.el.damageFlash.classList.remove('is-active');
    }, 280);
  }

  flashHit() {
    this.el.hitFlash.classList.add('is-active');
    setTimeout(() => this.el.hitFlash.classList.remove('is-active'), 80);
  }

  showDirectionalDamage(sourcePosition, playerPosition, yaw) {
    if (!sourcePosition) return;
    const dx = sourcePosition.x - playerPosition.x;
    const dz = sourcePosition.z - playerPosition.z;
    // Conic-gradient 0deg points up (north). The player's facing vector is
    // (-sin(yaw), -cos(yaw)); convert both to a clockwise screen bearing.
    const worldBearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
    const cameraBearing = ((-yaw * 180) / Math.PI + 360) % 360;
    const degrees = (worldBearing - cameraBearing + 360) % 360;
    this.el.damageDirection.style.setProperty('--angle', `${degrees}deg`);
    this.el.damageDirection.classList.remove('is-active');
    void this.el.damageDirection.offsetWidth;
    this.el.damageDirection.classList.add('is-active');
    setTimeout(() => this.el.damageDirection.classList.remove('is-active'), 650);
  }

  addKillFeed(name = 'SENTINEL') {
    const row = document.createElement('div');
    row.className = 'killfeed__row';
    const operative = document.createElement('b');
    operative.textContent = 'PHANTOM-1';
    const glyph = document.createElement('i');
    glyph.textContent = '⌁';
    const target = document.createElement('b');
    target.textContent = name;
    row.append(operative, glyph, target, document.createTextNode('NEUTRALIZED'));
    this.el.killfeed.prepend(row);
    while (this.el.killfeed.children.length > 4) {
      this.el.killfeed.lastElementChild?.remove();
    }
    const timeout = setTimeout(() => {
      row.classList.add('is-fading');
      setTimeout(() => row.remove(), 350);
    }, 3600);
    this._timers.add(timeout);
  }

  setObjective(title) {
    if (this.el.objectiveTitle && title) this.el.objectiveTitle.textContent = title;
  }

  setIntelPrompt(visible, {
    label = 'ARCHIVE NODE',
    action = 'READ',
    key = true,
    locked = false,
  } = {}) {
    if (!this.el.intelPrompt) return;
    if (this.el.intelPromptLabel) this.el.intelPromptLabel.textContent = label;
    if (this.el.intelPromptAction) this.el.intelPromptAction.textContent = action;
    const keyNode = document.getElementById('intel-prompt-key');
    if (keyNode) {
      keyNode.hidden = !key;
      if (key) keyNode.textContent = formatBinding(this.settings.get('bindings')?.interact) || 'F';
    }
    this.el.intelPrompt.classList.toggle('is-locked', Boolean(locked));
    this.el.intelPrompt.classList.toggle('is-visible', Boolean(visible));
  }

  showIntel({ kicker = 'ARCHIVE RECOVERED', title, body, speaker, id = null }) {
    if (!this.el.intelCard) return;
    this.intelOpen = true;
    if (this.el.intelKicker) this.el.intelKicker.textContent = kicker;
    if (this.el.intelTitle) this.el.intelTitle.textContent = title;
    if (this.el.intelBody) this.el.intelBody.textContent = body;
    if (this.el.intelSpeaker) this.el.intelSpeaker.textContent = speaker;
    this.el.intelCard.classList.add('is-visible');
    this.addArchiveEntry({
      id: id || `archive:${this.archiveLog.length}:${title}`,
      kicker,
      title,
      body,
      speaker,
    });
    this.messages.delete('intel');
    this.scheduleMessage('intel', () => this.hideIntel(), 14000);
  }

  /**
   * Pause-menu archive log. Entries survive until mission reset, are not
   * dependent on the transient intel card, and keep the full body text.
   */
  addArchiveEntry(entry) {
    if (!entry || !entry.title) return;
    const key = String(entry.id || entry.title);
    if (this.archiveLog.some((existing) => String(existing.id) === key)) return;
    this.archiveLog.push({
      id: key,
      kicker: entry.kicker || 'ARCHIVE',
      title: entry.title,
      body: entry.body || '',
      speaker: entry.speaker || 'CROWN ARCHIVE',
      at: this.missionClock,
    });
    if (this.archiveLog.length > MAX_ARCHIVE_ENTRIES) this.archiveLog.shift();
    this._renderPauseLogs();
  }

  getArchiveLog() {
    return this.archiveLog.slice();
  }

  getRadioHistory() {
    return this.radioHistory.slice();
  }

  hideIntel() {
    this.intelOpen = false;
    this.messages.delete('intel');
    this.el.intelCard?.classList.remove('is-visible');
  }

  /** Render both pause-menu transcripts. Empty states are explicit. */
  _renderPauseLogs() {
    if (this.el.pauseRadioList) {
      this.el.pauseRadioList.replaceChildren();
      for (const entry of this.radioHistory.slice(-MAX_RADIO_HISTORY)) {
        const item = document.createElement('li');
        item.className = 'radio-log__row';
        const stamp = document.createElement('span');
        stamp.className = 'radio-log__stamp mono';
        stamp.textContent = formatTime(entry.at || 0);
        const speaker = document.createElement('b');
        speaker.className = 'radio-log__speaker mono';
        speaker.textContent = entry.speaker?.name || 'COMMAND';
        speaker.style.setProperty('--speaker-accent', entry.speaker?.accent || '#6be7ff');
        const text = document.createElement('span');
        text.className = 'radio-log__text';
        text.textContent = entry.text;
        item.append(stamp, speaker, text);
        this.el.pauseRadioList.appendChild(item);
      }
      if (this.el.pauseRadioCount) this.el.pauseRadioCount.textContent = String(this.radioHistory.length);
      if (this.el.pauseRadioEmpty) this.el.pauseRadioEmpty.hidden = this.radioHistory.length > 0;
    }

    if (this.el.pauseArchiveList) {
      this.el.pauseArchiveList.replaceChildren();
      for (const entry of this.archiveLog.slice(-MAX_ARCHIVE_ENTRIES).reverse()) {
        const card = document.createElement('article');
        card.className = 'archive-log__row';
        const head = document.createElement('div');
        head.className = 'archive-log__head mono';
        const kicker = document.createElement('span');
        kicker.textContent = entry.kicker;
        const stamp = document.createElement('span');
        stamp.textContent = formatTime(entry.at || 0);
        head.append(kicker, stamp);
        const title = document.createElement('h4');
        title.textContent = entry.title;
        const body = document.createElement('p');
        body.textContent = entry.body;
        const foot = document.createElement('span');
        foot.className = 'archive-log__foot mono';
        foot.textContent = entry.speaker;
        card.append(head, title, body, foot);
        this.el.pauseArchiveList.appendChild(card);
      }
      if (this.el.pauseArchiveCount) this.el.pauseArchiveCount.textContent = String(this.archiveLog.length);
      if (this.el.pauseArchiveEmpty) this.el.pauseArchiveEmpty.hidden = this.archiveLog.length > 0;
    }
  }

  setPauseLogTab(tab) {
    this.pauseLogTab = tab === 'archive' ? 'archive' : 'radio';
    for (const button of this.el.pauseTabs) {
      const active = button.dataset.logTab === this.pauseLogTab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    if (this.el.pauseLogRadio) this.el.pauseLogRadio.hidden = this.pauseLogTab !== 'radio';
    if (this.el.pauseLogArchive) this.el.pauseLogArchive.hidden = this.pauseLogTab !== 'archive';
  }

  // Message lifetimes advance only during gameplay, including the gap
  // between two queued radio lines. Pausing never drains the queue.
  scheduleMessage(channel, callback, ms) {
    this.messages.set(channel, { callback, ms });
  }

  tickMessages(dt) {
    if (!this.messages.size) return;
    for (const [channel, timer] of [...this.messages]) {
      if (this.messages.get(channel) !== timer) continue;
      timer.ms -= dt * 1000;
      if (timer.ms <= 0) {
        this.messages.delete(channel);
        timer.callback();
      }
    }
  }

  _logMessage(speaker, text) {
    if (!text) return;
    const entry = { speaker, text, at: this.missionClock };
    this.radioHistory.push(entry);
    if (this.radioHistory.length > MAX_RADIO_HISTORY) this.radioHistory.shift();
    this._renderPauseLogs();
  }

  showRadio({ speaker, text }) {
    if (!text) return;
    this._logMessage(speaker, text);
    this.audio?.radioBeep?.();
    this._radioQueue.push({ speaker, text });
    if (!this._radioActive) this._playNextRadio();
  }

  _playNextRadio() {
    const line = this._radioQueue.shift();
    if (!line) {
      this._radioActive = false;
      this.radioActive = false;
      return;
    }
    this._radioActive = true;
    this.radioActive = true;
    this.el.radioSpeaker.textContent = line.speaker?.name || 'COMMAND';
    this.el.radioRole.textContent = line.speaker?.role || 'MISSION CHANNEL';
    this.el.radioText.textContent = line.text;
    this.el.radio.style.setProperty('--radio-accent', line.speaker?.accent || '#6be7ff');
    this.el.radio.classList.add('is-visible');
    const duration = clamp(2400 + line.text.length * 38, 3200, 7600);
    this.messages.delete('radio');
    this.scheduleMessage('radio', () => {
      this.el.radio.classList.remove('is-visible');
      this._radioActive = false;
      this.radioActive = false;
      this.scheduleMessage('radio', () => this._playNextRadio(), 180);
    }, duration);
  }

  hideRadio() {
    this.messages.delete('radio');
    this._radioQueue = [];
    this._radioActive = false;
    this.radioActive = false;
    this.el.radio?.classList.remove('is-visible');
  }

  /* ------------------------------------------------------------------ */
  /* Mission event feedback                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Large, readable confirmation for the four mission-critical beats:
   * objective complete, extraction active, uplink unlocked, commander down.
   */
  showEventBanner({ kicker = 'MISSION UPDATE', title = '', sub = '', accent = 'cyan', hold = 4200 } = {}) {
    if (!this.el.eventBanner) return;
    this._logMessage({name: 'MISSION'}, [title, sub].filter(Boolean).join(' // '));
    if (this.el.eventBannerKicker) this.el.eventBannerKicker.textContent = kicker;
    if (this.el.eventBannerTitle) this.el.eventBannerTitle.textContent = title;
    if (this.el.eventBannerSub) this.el.eventBannerSub.textContent = sub;
    this.el.eventBanner.dataset.accent = accent;
    this.el.eventBanner.classList.remove('is-visible');
    // Restart the entrance animation without relying on layout reads.
    void this.el.eventBanner.offsetWidth;
    this.el.eventBanner.classList.add('is-visible');
    this.el.eventBanner.setAttribute('aria-hidden', 'false');
    this.messages.delete('banner');
    this.scheduleMessage('banner', () => this.hideEventBanner(), Math.max(900, hold));
  }

  hideEventBanner() {
    this.messages.delete('banner');
    this.el.eventBanner?.classList.remove('is-visible');
    this.el.eventBanner?.setAttribute('aria-hidden', 'true');
  }

  /**
   * Compact, directional threat warning (marksman lock, commander presence).
   * It never pauses input and never covers the crosshair.
   */
  showThreatAlert({
    title = 'THREAT',
    sub = '',
    accent = 'amber',
    bearing = null,
    duration = 2600,
  } = {}) {
    if (!this.el.threatAlert) return;
    if (this.el.threatTitle) this.el.threatTitle.textContent = title;
    if (this.el.threatSub) this.el.threatSub.textContent = sub;
    this.el.threatAlert.dataset.accent = accent;
    this.el.threatAlert.classList.add('is-visible');
    this.el.threatAlert.setAttribute('aria-hidden', 'false');
    if (this.el.threatArrow) {
      this.el.threatArrow.hidden = bearing === null || bearing === undefined;
      if (Number.isFinite(bearing)) {
        this.el.threatArrow.style.transform = `rotate(${(bearing * 180) / Math.PI}deg)`;
      }
    }
    this.messages.delete('threat');
    this.scheduleMessage('threat', () => this.hideThreatAlert(), Math.max(900, duration));
  }

  hideThreatAlert() {
    this.messages.delete('threat');
    this.el.threatAlert?.classList.remove('is-visible');
    this.el.threatAlert?.setAttribute('aria-hidden', 'true');
  }

  /** Bearing from the player to a world point, in screen-arrow radians. */
  relativeBearing(sourcePosition, playerPosition, yaw = 0) {
    if (!sourcePosition || !playerPosition) return null;
    const dx = sourcePosition.x - playerPosition.x;
    const dz = sourcePosition.z - playerPosition.z;
    return Math.atan2(dx, -dz) + yaw;
  }

  /* ------------------------------------------------------------------ */
  /* Pointer lock + first-run tutorial                                  */
  /* ------------------------------------------------------------------ */

  setLockState({ locked = false, visible = false, text = null, error = null } = {}) {
    if (!this.el.lockPrompt) return;
    const message = text || (error
      ? 'MOUSE CAPTURE BLOCKED // CLICK THE VIEWPORT TO RETRY'
      : 'MOUSE RELEASED // CLICK THE VIEWPORT TO RECAPTURE');
    if (this.el.lockPromptText) this.el.lockPromptText.textContent = message;
    this.el.lockPrompt.classList.toggle('is-visible', Boolean(visible) && !locked);
    this.el.lockPrompt.setAttribute('aria-hidden', String(!(visible && !locked)));
    if (this.el.pauseLockNote) {
      this.el.pauseLockNote.hidden = Boolean(locked);
      this.el.pauseLockNote.textContent = locked
        ? ''
        : error
          ? 'MOUSE CAPTURE FAILED // CLICK RESUME TO RETRY'
          : 'MOUSE RELEASED // RESUME TO RECAPTURE';
    }
  }

  _readTutorialSeen() {
    try {
      return localStorage.getItem('phantom.tutorialSeen.v1') === '1';
    } catch {
      return false;
    }
  }

  markTutorialSeen() {
    this.tutorialSeen = true;
    try {
      localStorage.setItem('phantom.tutorialSeen.v1', '1');
    } catch {
      // Non-fatal.
    }
  }

  resetTutorialSeen() {
    this.tutorialSeen = false;
    try {
      localStorage.removeItem('phantom.tutorialSeen.v1');
    } catch {
      // Non-fatal.
    }
  }

  shouldAutoShowTutorial() {
    return Boolean(this.settings.get('tutorialHints')) && !this.tutorialSeen;
  }

  /**
   * Non-blocking briefing. The card never takes pointer events or focus, so the
   * player can already move while reading it.
   */
  showTutorial({ auto = false, hold = 0 } = {}) {
    if (!this.el.tutorial) return false;
    this.tutorialVisible = true;
    this.el.tutorial.classList.add('is-visible');
    this.el.tutorial.setAttribute('aria-hidden', 'false');
    this._updateBindingLabels();
    clearTimeout(this._tutorialTimer);
    if (hold > 0) this._tutorialTimer = setTimeout(() => this.hideTutorial({ auto }), hold);
    return true;
  }

  hideTutorial({ remember = false, auto = this.tutorialVisible } = {}) {
    if (!this.el.tutorial) return;
    this.tutorialVisible = false;
    clearTimeout(this._tutorialTimer);
    this.el.tutorial.classList.remove('is-visible');
    this.el.tutorial.setAttribute('aria-hidden', 'true');
    if (remember && auto) this.markTutorialSeen();
  }

  toggleTutorial() {
    if (this.tutorialVisible) {
      this.hideTutorial({ remember: true });
      return false;
    }
    this.showTutorial();
    return true;
  }

  showToast(message, duration = 1800) {
    this.el.toast.textContent = message;
    this.el.toast.classList.add('is-visible');
    this.messages.delete('toast');
    this.scheduleMessage('toast', () => this.el.toast.classList.remove('is-visible'), duration);
  }

  showLowHealthWarning(show) {
    this.el.lowHealth.style.display = show ? 'block' : '';
  }

  setMenuRequirementError(message) {
    const requirements = document.querySelector('.menu__requirements');
    if (requirements) requirements.dataset.error = message;
  }

  clearTransient() {
    this.deployment = null;
    this.messages.clear();
    this.el.killfeed.replaceChildren();
    this.el.toast.classList.remove('is-visible');
    this.el.damageDirection.classList.remove('is-active');
    this.el.reloadPrompt.classList.remove('is-visible');
    this.el.pickupPrompt.classList.remove('is-visible');
    this.el.damageFlash.classList.remove('is-active');
    this.el.hitFlash.classList.remove('is-active');
    this.setIntelPrompt(false);
    this.hideRadio();
    this.hideIntel();
    this.hideEventBanner();
    this.hideThreatAlert();
    this.updateExfilGuide({ visible: false });
    this.hideTutorial();
    this.setLockState({ locked: true, visible: false });
    // A restart is a fresh deployment: transcripts and recovered archives are
    // per-mission evidence, not permanent progress.
    this.radioHistory = [];
    this.archiveLog = [];
    this.missionClock = 0;
    this._renderPauseLogs();
    this.setObjectiveState({
      status: 'STANDBY',
      progress: 0,
      locked: false,
      lockReason: '',
      hint: 'CLOCK STARTS WHEN YOU LEAVE THE SAFE ZONE // KILLS NEVER END THE MISSION',
    });
    this.updateHostiles({ remaining: 0, killed: 0, total: 0 });
  }

  _readProgress() {
    this.bestTimes = {};
    this.completed = new Set();
    try {
      const raw = localStorage.getItem(BEST_TIMES_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') {
        for (const level of LEVELS) {
          const value = Number(parsed[level.id]);
          if (Number.isFinite(value) && value > 0) this.bestTimes[level.id] = value;
        }
      }
      // Preserve the original single-mission best time from v1.0 builds.
      if (this.bestTimes['site-09'] === undefined) {
        const legacy = Number(localStorage.getItem(LEGACY_BEST_TIME_KEY));
        if (Number.isFinite(legacy) && legacy > 0) this.bestTimes['site-09'] = legacy;
      }
      const completed = JSON.parse(localStorage.getItem(COMPLETED_KEY) || '[]');
      if (Array.isArray(completed)) {
        for (const id of completed) {
          if (LEVELS.some((level) => level.id === id)) this.completed.add(id);
        }
      }
    } catch {
      // Progress is optional; the campaign remains fully playable in private
      // browsing contexts where storage is unavailable.
    }
    this._renderBestTime();
    this._refreshOperationStates();
  }

  _saveProgress() {
    try {
      localStorage.setItem(BEST_TIMES_KEY, JSON.stringify(this.bestTimes));
      localStorage.setItem(COMPLETED_KEY, JSON.stringify([...this.completed]));
    } catch {
      // Scoring still works without persistence.
    }
  }

  _maybeSaveBestTime(time) {
    if (!Number.isFinite(time) || time <= 0) return;
    const current = this.bestTimes[this.level.id];
    if (current === undefined || time < current) {
      this.bestTimes[this.level.id] = time;
    }
    this.completed.add(this.level.id);
    this._saveProgress();
    this._renderBestTime();
    this._refreshOperationStates();
  }
}
