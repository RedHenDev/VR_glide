(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVrConfig = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const VALID_SIDES = new Set(['left', 'right']);
  const VALID_MODES = new Set(['manual', 'auto', 'harpoon']);
  const VALID_SKIES = new Set(['day', 'night']);
  const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
  const KEY_ALIASES = {
    constantTriggerDeg: 'autoTriggerDeg',
    constantResetDeg: 'autoResetDeg',
    constantThrust: 'autoThrust'
  };

  const DEFAULTS = Object.freeze({
    menuRollSide: 'right',
    locomotionRollSide: 'left',
    menuTriggerDeg: 30,
    menuResetDeg: 15,
    harpoonRollDeg: 5,
    harpoonRollResetDeg: 2,
    verticalLookLimit: 0.85,

    defaultMode: 'manual',
    manualDeadzoneDeg: 2,
    manualFullDeg: 30,
    manualMaxThrust: 1,
    autoTriggerDeg: 15,
    autoResetDeg: 8,
    autoThrust: 0.5,
    harpoonTriggerDeg: 15,
    harpoonResetDeg: 8,
    harpoonHoldMs: 600,
    harpoonRange: 512,
    harpoonSpeed: 68,
    harpoonArrivalRadius: 3.5,
    harpoonSwingDrag: 0.28,
    harpoonMaxSwingSpeed: 120,
    harpoonReleaseDamp: 4.5,

    defaultGravity: true,
    gravityAccel: 18,
    maxFallSpeed: 36,
    gravityMoveSpeed: 16,
    jumpSpeed: 8.5,
    standSlopeDeg: 42,

    defaultQuickGaze: false,
    normalDwellMs: 1500,
    quickDwellMs: 600,

    defaultSky: 'day',

    defaultVoiceVr: true,
    defaultVoice: false,

    soundsEnabled: true,
    soundVolume: 0.25,

    panelBg: '#1b2428',
    panelBorder: '#35494e',
    buttonBg: '#27373c',
    buttonHover: '#3a5c5c',
    buttonActive: '#2f6b5f',
    buttonActiveHover: '#3f8476',
    textColor: '#f4faf8',
    accentColor: '#c8ec58',
    dwellTrack: '#334348',
    dwellFill: '#c8ec58',
    harpoonLine: '#8be6d6',
    noticeBg: '#1b2428'
  });

  const NUMBER_LIMITS = {
    menuTriggerDeg: [1, 80],
    menuResetDeg: [0, 75],
    harpoonRollDeg: [1, 40],
    harpoonRollResetDeg: [0, 30],
    verticalLookLimit: [0.1, 0.99],
    manualDeadzoneDeg: [0, 45],
    manualFullDeg: [2, 80],
    manualMaxThrust: [0.1, 2],
    autoTriggerDeg: [1, 80],
    autoResetDeg: [0, 75],
    autoThrust: [0.05, 1.5],
    harpoonTriggerDeg: [1, 80],
    harpoonResetDeg: [0, 75],
    harpoonHoldMs: [100, 6000],
    harpoonRange: [20, 5000],
    harpoonSpeed: [5, 250],
    harpoonArrivalRadius: [1, 25],
    harpoonSwingDrag: [0, 4],
    harpoonMaxSwingSpeed: [20, 250],
    harpoonReleaseDamp: [0.2, 20],
    gravityAccel: [1, 80],
    maxFallSpeed: [4, 150],
    gravityMoveSpeed: [2, 80],
    jumpSpeed: [2, 40],
    standSlopeDeg: [8, 75],
    normalDwellMs: [150, 5000],
    quickDwellMs: [100, 3000],
    soundVolume: [0, 1]
  };

  const BOOL_KEYS = new Set(['defaultGravity', 'defaultQuickGaze', 'defaultVoiceVr', 'defaultVoice', 'soundsEnabled']);
  const COLOR_KEYS = new Set([
    'panelBg', 'panelBorder', 'buttonBg', 'buttonHover',
    'buttonActive', 'buttonActiveHover', 'textColor', 'accentColor',
    'dwellTrack', 'dwellFill', 'harpoonLine', 'noticeBg'
  ]);

  function parseBool(raw) {
    const lower = String(raw).trim().toLowerCase();
    if (lower === 'on' || lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'off' || lower === 'false' || lower === '0' || lower === 'no') return false;
    return null;
  }

  function cloneDefaults() {
    return { ...DEFAULTS };
  }

  function resolveKey(key) {
    return KEY_ALIASES[key] || key;
  }

  function parse(text, base) {
    const cfg = { ...DEFAULTS, ...(base || {}) };
    if (typeof text !== 'string') return cfg;
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('[')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 1) continue;
      const rawKey = trimmed.slice(0, eq).trim();
      const key = resolveKey(rawKey);
      const raw = trimmed.slice(eq + 1).trim();
      if (!rawKey || !raw || !(key in DEFAULTS)) continue;

      if (key === 'menuRollSide' || key === 'locomotionRollSide') {
        const side = raw.toLowerCase();
        if (VALID_SIDES.has(side)) cfg[key] = side;
      } else if (key === 'defaultMode') {
        const mode = raw.toLowerCase() === 'constant' ? 'auto' : raw.toLowerCase();
        if (VALID_MODES.has(mode)) cfg[key] = mode;
      } else if (key === 'defaultSky') {
        const sky = raw.toLowerCase();
        if (VALID_SKIES.has(sky)) cfg[key] = sky;
      } else if (BOOL_KEYS.has(key)) {
        const flag = parseBool(raw);
        if (flag !== null) cfg[key] = flag;
      } else if (COLOR_KEYS.has(key)) {
        if (HEX_COLOR.test(raw)) cfg[key] = raw;
      } else if (NUMBER_LIMITS[key]) {
        const num = Number(raw);
        const [min, max] = NUMBER_LIMITS[key];
        if (Number.isFinite(num) && num >= min && num <= max) cfg[key] = num;
      }
    }
    if (cfg.manualFullDeg <= cfg.manualDeadzoneDeg) cfg.manualFullDeg = cfg.manualDeadzoneDeg + 1;
    if (cfg.menuResetDeg >= cfg.menuTriggerDeg) cfg.menuResetDeg = Math.max(0, cfg.menuTriggerDeg - 1);
    if (cfg.autoResetDeg >= cfg.autoTriggerDeg) cfg.autoResetDeg = Math.max(0, cfg.autoTriggerDeg - 1);
    if (cfg.harpoonResetDeg >= cfg.harpoonTriggerDeg) cfg.harpoonResetDeg = Math.max(0, cfg.harpoonTriggerDeg - 1);
    if (cfg.harpoonRollDeg >= cfg.menuTriggerDeg) cfg.harpoonRollDeg = Math.max(1, cfg.menuTriggerDeg - 1);
    if (cfg.harpoonRollResetDeg >= cfg.harpoonRollDeg) cfg.harpoonRollResetDeg = Math.max(0, cfg.harpoonRollDeg - 1);
    return cfg;
  }

  return { DEFAULTS, cloneDefaults, parse };
});
