(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideBoidsConfig = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULTS = Object.freeze({
    numberOfBoids: 1000
  });

  const LIMITS = Object.freeze({
    numberOfBoids: [0, 4000]
  });

  function cloneDefaults() {
    return { ...DEFAULTS };
  }

  function parseNumber(raw, key) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return undefined;
    const [min, max] = LIMITS[key];
    const rounded = Math.round(value);
    if (rounded < min || rounded > max) return undefined;
    return rounded;
  }

  function parse(text) {
    const parsed = cloneDefaults();
    let section = '';
    for (const line of String(text).split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        section = trimmed.slice(1, -1);
        continue;
      }
      const split = trimmed.indexOf('=');
      if (split < 0) continue;
      const key = trimmed.slice(0, split).trim();
      const raw = trimmed.slice(split + 1).trim();
      if (!key || !raw) continue;
      if (section && section !== 'boids') continue;
      if (key !== 'numberOfBoids') continue;
      const value = parseNumber(raw, key);
      if (value === undefined) continue;
      parsed.numberOfBoids = value;
    }
    return parsed;
  }

  return { DEFAULTS, LIMITS, cloneDefaults, parse };
});
