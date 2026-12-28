(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideFlightControls = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Positive roll raises the camera's right side, which is the user's own left in a headset.
  const HEAD_ROLL = {
    menuRollSide: 'right',
    locomotionRollSide: 'left',
    menuTriggerDeg: 30,
    menuResetDeg: 15,
    // Near menu-side roll fires the harpoon after returning toward level.
    harpoonRollDeg: 5,
    harpoonRollResetDeg: 2,
    // Legacy aliases kept in sync for callers expecting the original keys.
    rightTriggerDeg: 30,
    rightResetDeg: 15,
    leftDeadzoneDeg: 2,
    leftFullDeg: 30,
    leftMaxThrust: 1,
    manualDeadzoneDeg: 2,
    manualFullDeg: 30,
    manualMaxThrust: 1,
    autoTriggerDeg: 15,
    autoResetDeg: 8,
    autoThrust: 0.5,
    constantTriggerDeg: 15,
    constantResetDeg: 8,
    constantThrust: 0.5,
    harpoonTriggerDeg: 15,
    harpoonResetDeg: 8,
    harpoonHoldMs: 600,
    maxThrust: 1,
    verticalLookLimit: 0.85,
    defaultMode: 'manual'
  };

  const VALID_MODES = new Set(['manual', 'auto', 'harpoon']);
  const orientationSample = { roll: 0, forwardY: 0 };

  function normalizeMode(mode) {
    if (mode === 'constant') return 'auto';
    return mode;
  }

  function orientation(quaternion, out) {
    const { x, y, z, w } = quaternion;
    const rightY = 2 * (x * y + z * w);
    const upY = 1 - 2 * (x * x + z * z);
    const forwardY = 2 * (x * w - y * z);
    const sample = out || { roll: 0, forwardY: 0 };
    sample.roll = Math.atan2(rightY, upY) * 180 / Math.PI;
    sample.forwardY = forwardY;
    return sample;
  }

  function sideRoll(roll, side) {
    return side === 'right' ? -roll : roll;
  }

  function leftRollThrust(roll, settings) {
    const deadzone = settings.manualDeadzoneDeg !== undefined ? settings.manualDeadzoneDeg : settings.leftDeadzoneDeg;
    const full = settings.manualFullDeg !== undefined ? settings.manualFullDeg : settings.leftFullDeg;
    const max = settings.manualMaxThrust !== undefined ? settings.manualMaxThrust : settings.leftMaxThrust;
    if (roll <= deadzone) return 0;
    const span = full - deadzone;
    if (span <= 0) return max;
    const t = (roll - deadzone) / span;
    return (t >= 1 ? 1 : t) * max;
  }

  function mergeSettings(target, options) {
    if (!options) return target;
    if (options.menuRollSide === 'left' || options.menuRollSide === 'right') target.menuRollSide = options.menuRollSide;
    if (options.locomotionRollSide === 'left' || options.locomotionRollSide === 'right') target.locomotionRollSide = options.locomotionRollSide;

    const menuTrigger = options.menuTriggerDeg !== undefined ? options.menuTriggerDeg : options.rightTriggerDeg;
    const menuReset = options.menuResetDeg !== undefined ? options.menuResetDeg : options.rightResetDeg;
    if (Number.isFinite(menuTrigger)) target.menuTriggerDeg = target.rightTriggerDeg = menuTrigger;
    if (Number.isFinite(menuReset)) target.menuResetDeg = target.rightResetDeg = menuReset;

    if (Number.isFinite(options.harpoonRollDeg)) target.harpoonRollDeg = options.harpoonRollDeg;
    if (Number.isFinite(options.harpoonRollResetDeg)) target.harpoonRollResetDeg = options.harpoonRollResetDeg;

    const deadzone = options.manualDeadzoneDeg !== undefined ? options.manualDeadzoneDeg : options.leftDeadzoneDeg;
    const full = options.manualFullDeg !== undefined ? options.manualFullDeg : options.leftFullDeg;
    const maxManual = options.manualMaxThrust !== undefined ? options.manualMaxThrust : options.leftMaxThrust;
    if (Number.isFinite(deadzone)) target.manualDeadzoneDeg = target.leftDeadzoneDeg = deadzone;
    if (Number.isFinite(full)) target.manualFullDeg = target.leftFullDeg = full;
    if (Number.isFinite(maxManual)) target.manualMaxThrust = target.leftMaxThrust = maxManual;

    const autoTrigger = options.autoTriggerDeg !== undefined ? options.autoTriggerDeg : options.constantTriggerDeg;
    const autoReset = options.autoResetDeg !== undefined ? options.autoResetDeg : options.constantResetDeg;
    const autoThrust = options.autoThrust !== undefined ? options.autoThrust : options.constantThrust;
    if (Number.isFinite(autoTrigger)) target.autoTriggerDeg = target.constantTriggerDeg = autoTrigger;
    if (Number.isFinite(autoReset)) target.autoResetDeg = target.constantResetDeg = autoReset;
    if (Number.isFinite(autoThrust)) target.autoThrust = target.constantThrust = autoThrust;
    if (Number.isFinite(options.harpoonTriggerDeg)) target.harpoonTriggerDeg = options.harpoonTriggerDeg;
    if (Number.isFinite(options.harpoonResetDeg)) target.harpoonResetDeg = options.harpoonResetDeg;
    if (Number.isFinite(options.harpoonHoldMs)) target.harpoonHoldMs = options.harpoonHoldMs;
    if (Number.isFinite(options.maxThrust)) target.maxThrust = options.maxThrust;
    if (Number.isFinite(options.verticalLookLimit)) target.verticalLookLimit = options.verticalLookLimit;
    const defaultMode = normalizeMode(options.defaultMode);
    if (VALID_MODES.has(defaultMode)) target.defaultMode = defaultMode;
    return target;
  }

  function createRollController(options = {}) {
    const settings = mergeSettings({ ...HEAD_ROLL }, options);
    let mode = VALID_MODES.has(normalizeMode(options.mode)) ? normalizeMode(options.mode) : settings.defaultMode;
    let autoOn = false;
    let menuArmed = true;
    let autoArmed = true;
    let harpoonArmed = true;
    let harpoonPeek = false;
    let leftThrust = 0;
    let menuToggle = 0;
    let autoChange = 0;
    let harpoonFired = false;

    function clearTransients() {
      menuArmed = true;
      autoArmed = true;
      harpoonArmed = true;
      harpoonPeek = false;
      leftThrust = 0;
      menuToggle = 0;
      autoChange = 0;
      harpoonFired = false;
    }

    function updateHarpoonRoll(menuRoll, opts) {
      const harpoonEnabled = !opts || opts.harpoonEnabled !== false;
      if (!harpoonEnabled) {
        harpoonPeek = false;
        return;
      }
      // A far menu roll passes through the near harpoon angle. Cancel the peek
      // so only a near roll that returns toward level fires.
      if (menuRoll > settings.menuTriggerDeg) {
        harpoonPeek = false;
        harpoonArmed = false;
        return;
      }
      if (harpoonArmed && menuRoll >= settings.harpoonRollDeg) {
        harpoonPeek = true;
      }
      if (harpoonPeek && menuRoll <= settings.harpoonRollResetDeg) {
        harpoonFired = true;
        harpoonArmed = false;
        harpoonPeek = false;
        return;
      }
      if (!harpoonArmed && menuRoll < settings.harpoonRollResetDeg) {
        harpoonArmed = true;
      }
    }

    return {
      settings,
      applyConfig(cfg) {
        mergeSettings(settings, cfg);
      },
      mode() { return mode; },
      setMode(nextMode) {
        const resolved = normalizeMode(nextMode);
        if (!VALID_MODES.has(resolved) || resolved === mode) return mode;
        mode = resolved;
        if (mode !== 'auto') autoOn = false;
        leftThrust = 0;
        autoArmed = true;
        harpoonArmed = true;
        harpoonPeek = false;
        harpoonFired = false;
        autoChange = 0;
        return mode;
      },
      reset() {
        autoOn = false;
        clearTransients();
      },
      update(quaternion, dtMs = 16, opts = {}) {
        menuToggle = 0;
        autoChange = 0;
        harpoonFired = false;
        const { roll, forwardY } = orientation(quaternion, orientationSample);
        if (Math.abs(forwardY) >= settings.verticalLookLimit) {
          leftThrust = 0;
          harpoonPeek = false;
          return;
        }

        const menuRoll = sideRoll(roll, settings.menuRollSide);
        if (menuArmed && menuRoll > settings.menuTriggerDeg) {
          menuArmed = false;
          menuToggle = 1;
        } else if (!menuArmed && menuRoll < settings.menuResetDeg) {
          menuArmed = true;
        }

        if (opts && opts.skipLocomotion) {
          leftThrust = 0;
          harpoonPeek = false;
          return;
        }

        updateHarpoonRoll(menuRoll, opts);

        const locoRoll = sideRoll(roll, settings.locomotionRollSide);
        if (mode === 'manual') {
          leftThrust = leftRollThrust(locoRoll, settings);
        } else if (mode === 'auto') {
          leftThrust = 0;
          if (autoArmed && locoRoll > settings.autoTriggerDeg) {
            autoArmed = false;
            autoOn = !autoOn;
            autoChange = autoOn ? 1 : -1;
          } else if (!autoArmed && locoRoll < settings.autoResetDeg) {
            autoArmed = true;
          }
        } else if (mode === 'harpoon') {
          leftThrust = 0;
        }
      },
      leftThrust() { return leftThrust; },
      autoOn() { return autoOn; },
      constantOn() { return autoOn; },
      thrustLevel() {
        if (mode === 'auto') return autoOn ? settings.autoThrust : 0;
        if (mode === 'manual') return leftThrust;
        return 0;
      },
      harpoonProgress() { return 0; },
      harpoonCharging() { return false; },
      takeMenuToggle() {
        const change = menuToggle;
        menuToggle = 0;
        return change;
      },
      takeToggleChange() {
        const change = menuToggle;
        menuToggle = 0;
        return change;
      },
      takeAutoChange() {
        const change = autoChange;
        autoChange = 0;
        return change;
      },
      takeConstantChange() {
        const change = autoChange;
        autoChange = 0;
        return change;
      },
      takeHarpoonFire() {
        const fired = harpoonFired;
        harpoonFired = false;
        return fired;
      },
      setAuto(on) {
        autoOn = Boolean(on);
      },
      setConstant(on) {
        autoOn = Boolean(on);
      }
    };
  }

  const DEFAULT_JUMP_SPEED = 8.5;
  const GROUND_PROBE = 0.25;
  const GROUND_SLACK = 0.06;
  const JUMP_BUFFER_MS = 140;

  function canJump(state) {
    if (!state) return false;
    return !state.vr && Boolean(state.gravityOn) && Boolean(state.grounded) && !state.harpoonActive;
  }

  function applyJump(state) {
    const jumpSpeed = state && Number.isFinite(state.jumpSpeed) ? state.jumpSpeed : DEFAULT_JUMP_SPEED;
    const verticalVelocity = state && Number.isFinite(state.verticalVelocity) ? state.verticalVelocity : 0;
    if (!canJump(state)) {
      return { jumped: false, verticalVelocity, grounded: Boolean(state && state.grounded) };
    }
    return { jumped: true, verticalVelocity: jumpSpeed, grounded: false };
  }

  function queueJump(now, bufferMs = JUMP_BUFFER_MS) {
    const stamp = Number.isFinite(now) ? now : 0;
    const windowMs = Number.isFinite(bufferMs) ? Math.max(0, bufferMs) : JUMP_BUFFER_MS;
    return stamp + windowMs;
  }

  function jumpBuffered(until, now) {
    return Number.isFinite(until) && Number.isFinite(now) && now <= until;
  }

  function groundedAfterProbe(startY, endY, probeDrop, slack) {
    const drop = Number.isFinite(probeDrop) ? probeDrop : GROUND_PROBE;
    const margin = Number.isFinite(slack) ? slack : GROUND_SLACK;
    return Number.isFinite(startY) && Number.isFinite(endY) && endY > startY - drop + margin;
  }

  const TAP_SLACK = 12;
  const TAP_MAX_MS = 400;

  function isTap(moved, heldMs) {
    return moved <= TAP_SLACK && heldMs <= TAP_MAX_MS;
  }

  return {
    HEAD_ROLL,
    normalizeMode,
    orientation,
    sideRoll,
    leftRollThrust,
    createRollController,
    DEFAULT_JUMP_SPEED,
    GROUND_PROBE,
    GROUND_SLACK,
    JUMP_BUFFER_MS,
    canJump,
    applyJump,
    queueJump,
    jumpBuffered,
    groundedAfterProbe,
    isTap
  };
});
