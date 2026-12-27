(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideFlightControls = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Positive roll raises the camera's right side, which is the user's own left in a headset.
  const HEAD_ROLL = {
    leftDeadzoneDeg: 15,
    leftFullDeg: 30,
    leftMaxThrust: 1,
    rightTriggerDeg: 30,
    rightResetDeg: 15,
    constantThrust: 0.5,
    maxThrust: 1,
    verticalLookLimit: 0.85
  };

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

  function leftRollThrust(roll, settings) {
    if (roll <= settings.leftDeadzoneDeg) return 0;
    const span = settings.leftFullDeg - settings.leftDeadzoneDeg;
    if (span <= 0) return settings.leftMaxThrust;
    const t = (roll - settings.leftDeadzoneDeg) / span;
    return (t >= 1 ? 1 : t) * settings.leftMaxThrust;
  }

  function createRollController(options = {}) {
    const settings = {
      leftDeadzoneDeg: options.leftDeadzoneDeg === undefined ? HEAD_ROLL.leftDeadzoneDeg : options.leftDeadzoneDeg,
      leftFullDeg: options.leftFullDeg === undefined ? HEAD_ROLL.leftFullDeg : options.leftFullDeg,
      leftMaxThrust: options.leftMaxThrust === undefined ? HEAD_ROLL.leftMaxThrust : options.leftMaxThrust,
      rightTriggerDeg: options.rightTriggerDeg === undefined ? HEAD_ROLL.rightTriggerDeg : options.rightTriggerDeg,
      rightResetDeg: options.rightResetDeg === undefined ? HEAD_ROLL.rightResetDeg : options.rightResetDeg,
      constantThrust: options.constantThrust === undefined ? HEAD_ROLL.constantThrust : options.constantThrust,
      maxThrust: options.maxThrust === undefined ? HEAD_ROLL.maxThrust : options.maxThrust,
      verticalLookLimit: options.verticalLookLimit === undefined ? HEAD_ROLL.verticalLookLimit : options.verticalLookLimit
    };
    let constantOn = false;
    let rightArmed = true;
    let leftThrust = 0;
    let toggleChange = 0;
    return {
      settings,
      reset() {
        constantOn = false;
        rightArmed = true;
        leftThrust = 0;
        toggleChange = 0;
      },
      update(quaternion) {
        toggleChange = 0;
        const { roll, forwardY } = orientation(quaternion, orientationSample);
        if (Math.abs(forwardY) >= settings.verticalLookLimit) {
          leftThrust = 0;
          return;
        }
        leftThrust = leftRollThrust(roll, settings);
        const rightRoll = -roll;
        if (rightArmed && rightRoll > settings.rightTriggerDeg) {
          rightArmed = false;
          toggleChange = 1;
        } else if (!rightArmed && rightRoll < settings.rightResetDeg) {
          rightArmed = true;
        }
      },
      leftThrust() { return leftThrust; },
      constantOn() { return constantOn; },
      thrustLevel() {
        if (!constantOn) return leftThrust;
        const span = settings.leftMaxThrust <= 0 ? 0 : leftThrust / settings.leftMaxThrust;
        const boosted = settings.constantThrust + span * (settings.maxThrust - settings.constantThrust);
        return boosted > settings.maxThrust ? settings.maxThrust : boosted;
      },
      takeToggleChange() {
        const change = toggleChange;
        toggleChange = 0;
        return change;
      },
      setConstant(on) {
        constantOn = Boolean(on);
      }
    };
  }

  return { HEAD_ROLL, orientation, leftRollThrust, createRollController };
});
