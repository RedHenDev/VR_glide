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
    // Legacy aliases kept in sync for callers expecting the original keys.
    rightTriggerDeg: 30,
    rightResetDeg: 15,
    leftDeadzoneDeg: 2,
    leftFullDeg: 30,
    leftMaxThrust: 1,
    manualDeadzoneDeg: 2,
    manualFullDeg: 30,
    manualMaxThrust: 1,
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

  const VALID_MODES = new Set(['manual', 'constant', 'harpoon']);
  const orientationSample = { roll: 0, forwardY: 0 };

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

    const deadzone = options.manualDeadzoneDeg !== undefined ? options.manualDeadzoneDeg : options.leftDeadzoneDeg;
    const full = options.manualFullDeg !== undefined ? options.manualFullDeg : options.leftFullDeg;
    const maxManual = options.manualMaxThrust !== undefined ? options.manualMaxThrust : options.leftMaxThrust;
    if (Number.isFinite(deadzone)) target.manualDeadzoneDeg = target.leftDeadzoneDeg = deadzone;
    if (Number.isFinite(full)) target.manualFullDeg = target.leftFullDeg = full;
    if (Number.isFinite(maxManual)) target.manualMaxThrust = target.leftMaxThrust = maxManual;

    if (Number.isFinite(options.constantTriggerDeg)) target.constantTriggerDeg = options.constantTriggerDeg;
    if (Number.isFinite(options.constantResetDeg)) target.constantResetDeg = options.constantResetDeg;
    if (Number.isFinite(options.constantThrust)) target.constantThrust = options.constantThrust;
    if (Number.isFinite(options.harpoonTriggerDeg)) target.harpoonTriggerDeg = options.harpoonTriggerDeg;
    if (Number.isFinite(options.harpoonResetDeg)) target.harpoonResetDeg = options.harpoonResetDeg;
    if (Number.isFinite(options.harpoonHoldMs)) target.harpoonHoldMs = options.harpoonHoldMs;
    if (Number.isFinite(options.maxThrust)) target.maxThrust = options.maxThrust;
    if (Number.isFinite(options.verticalLookLimit)) target.verticalLookLimit = options.verticalLookLimit;
    if (VALID_MODES.has(options.defaultMode)) target.defaultMode = options.defaultMode;
    return target;
  }

  function createRollController(options = {}) {
    const settings = mergeSettings({ ...HEAD_ROLL }, options);
    let mode = VALID_MODES.has(options.mode) ? options.mode : settings.defaultMode;
    let constantOn = false;
    let menuArmed = true;
    let constantArmed = true;
    let harpoonArmed = true;
    let leftThrust = 0;
    let menuToggle = 0;
    let constantChange = 0;
    let harpoonHoldMs = 0;
    let harpoonProgress = 0;
    let harpoonFired = false;

    function clearTransients() {
      menuArmed = true;
      constantArmed = true;
      harpoonArmed = true;
      leftThrust = 0;
      menuToggle = 0;
      constantChange = 0;
      harpoonHoldMs = 0;
      harpoonProgress = 0;
      harpoonFired = false;
    }

    return {
      settings,
      applyConfig(cfg) {
        mergeSettings(settings, cfg);
      },
      mode() { return mode; },
      setMode(nextMode) {
        if (!VALID_MODES.has(nextMode) || nextMode === mode) return mode;
        mode = nextMode;
        if (mode !== 'constant') constantOn = false;
        leftThrust = 0;
        constantArmed = true;
        harpoonArmed = true;
        harpoonHoldMs = 0;
        harpoonProgress = 0;
        harpoonFired = false;
        constantChange = 0;
        return mode;
      },
      reset() {
        constantOn = false;
        clearTransients();
      },
      update(quaternion, dtMs = 16, opts = {}) {
        menuToggle = 0;
        constantChange = 0;
        harpoonFired = false;
        const { roll, forwardY } = orientation(quaternion, orientationSample);
        if (Math.abs(forwardY) >= settings.verticalLookLimit) {
          leftThrust = 0;
          harpoonHoldMs = 0;
          harpoonProgress = 0;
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
          harpoonHoldMs = 0;
          harpoonProgress = 0;
          return;
        }

        const harpoonEnabled = !opts || opts.harpoonEnabled !== false;
        const locoRoll = sideRoll(roll, settings.locomotionRollSide);
        if (mode === 'manual') {
          leftThrust = leftRollThrust(locoRoll, settings);
          // Past the walk/flight cap, keep full thrust and charge the harpoon.
          if (harpoonEnabled && harpoonArmed && locoRoll > settings.manualFullDeg) {
            harpoonHoldMs += Math.max(0, dtMs || 0);
            const holdTarget = Math.max(1, settings.harpoonHoldMs);
            harpoonProgress = Math.min(1, harpoonHoldMs / holdTarget);
            if (harpoonHoldMs >= holdTarget) {
              harpoonFired = true;
              harpoonArmed = false;
              harpoonHoldMs = 0;
              harpoonProgress = 1;
            }
          } else {
            harpoonHoldMs = 0;
            harpoonProgress = 0;
            if (!harpoonArmed && locoRoll <= settings.manualFullDeg) {
              harpoonArmed = true;
            }
          }
        } else if (mode === 'constant') {
          leftThrust = 0;
          harpoonHoldMs = 0;
          harpoonProgress = 0;
          if (constantArmed && locoRoll > settings.constantTriggerDeg) {
            constantArmed = false;
            constantOn = !constantOn;
            constantChange = constantOn ? 1 : -1;
          } else if (!constantArmed && locoRoll < settings.constantResetDeg) {
            constantArmed = true;
          }
        } else if (mode === 'harpoon') {
          leftThrust = 0;
          if (harpoonEnabled && harpoonArmed && locoRoll >= settings.harpoonTriggerDeg) {
            harpoonHoldMs += Math.max(0, dtMs || 0);
            const holdTarget = Math.max(1, settings.harpoonHoldMs);
            harpoonProgress = Math.min(1, harpoonHoldMs / holdTarget);
            if (harpoonHoldMs >= holdTarget) {
              harpoonFired = true;
              harpoonArmed = false;
              harpoonHoldMs = 0;
              harpoonProgress = 1;
            }
          } else {
            harpoonHoldMs = 0;
            harpoonProgress = 0;
            if (!harpoonArmed && locoRoll < settings.harpoonResetDeg) {
              harpoonArmed = true;
            }
          }
        }
      },
      leftThrust() { return leftThrust; },
      constantOn() { return constantOn; },
      thrustLevel() {
        if (mode === 'constant') return constantOn ? settings.constantThrust : 0;
        if (mode === 'manual') return leftThrust;
        return 0;
      },
      harpoonProgress() { return harpoonProgress; },
      harpoonCharging() { return (mode === 'harpoon' || mode === 'manual') && harpoonHoldMs > 0 && harpoonProgress < 1; },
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
      takeConstantChange() {
        const change = constantChange;
        constantChange = 0;
        return change;
      },
      takeHarpoonFire() {
        const fired = harpoonFired;
        harpoonFired = false;
        return fired;
      },
      setConstant(on) {
        constantOn = Boolean(on);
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
