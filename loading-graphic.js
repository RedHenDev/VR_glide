(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideLoadingGraphic = factory();
  if (typeof document !== 'undefined') root.GlideLoadingGraphic.mount();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const PERM = new Uint8Array(512);
  const GRAD = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1]
  ];
  const BACKGROUND = '#000000';
  const NEON = '#39ff5a';
  const FLIGHT_SPEED = 7;
  const ROWS = 18;
  const NEAR = 1.6;
  const CAMERA_HEIGHT = 3.1;
  const TERRAIN_AMPLITUDE = 4.2;

  let targetProgress = 0;
  let shownProgress = 0;
  let redraw = null;

  (function seedPerm() {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let seed = 1337;
    for (let i = 255; i > 0; i--) {
      seed = (seed * 16807) % 2147483647;
      const j = seed % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  })();

  function fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function grad(hash, x, y) {
    const g = GRAD[hash & 7];
    return g[0] * x + g[1] * y;
  }

  function perlin2(x, y) {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const aa = PERM[PERM[xi] + yi];
    const ab = PERM[PERM[xi] + yi + 1];
    const ba = PERM[PERM[xi + 1] + yi];
    const bb = PERM[PERM[xi + 1] + yi + 1];
    const x1 = lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
    const x2 = lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v);
  }

  function heartbeat(seconds) {
    const cycle = ((seconds % 1.08) + 1.08) % 1.08;
    const pulse = (center, width) => {
      const d = (cycle - center) / width;
      return Math.exp(-0.5 * d * d);
    };
    return Math.min(1, pulse(0.09, 0.038) + 0.62 * pulse(0.26, 0.046));
  }

  function hexPath(ctx, cx, cy, radius) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI / 6 + i * Math.PI / 3;
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function landscapeHeight(x, z, amplitude = TERRAIN_AMPLITUDE) {
    const n = perlin2(x * 0.14 + 0.37, z * 0.14 + 0.61) * 0.8 + perlin2(x * 0.29 + 7.3, z * 0.29 + 3.1) * 0.2;
    return n * amplitude;
  }

  function cellThreshold(x, z) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= h >>> 13;
    const scatter = (h >>> 0) / 4294967296;
    const patch = Math.min(1, Math.max(0, 0.5 + perlin2(x * 0.21 + 40.5, z * 0.21 + 11.5) * 1.4));
    return scatter * 0.4 + patch * 0.6;
  }

  function cellFilled(x, z, progress) {
    return progress > 0 && cellThreshold(x, z) < progress;
  }

  function drawLandscape(ctx, cx, cy, radius, travel, progress) {
    const focal = radius * 0.95;
    const horizon = cy - radius * 0.5;
    const base = Math.floor(travel);
    const offset = travel - base;
    let camera = CAMERA_HEIGHT + landscapeHeight(0, travel + 3) * 0.8;
    for (let z = 0; z <= 4; z++) {
      for (let x = -2; x <= 2; x++) camera = Math.max(camera, landscapeHeight(x, travel + z) + 1.2);
    }
    const halfWidth = radius * 0.9;

    const rows = [];
    for (let index = 0; index <= ROWS; index++) {
      rows.push({ z: base + index, depth: NEAR + index - offset, points: new Map() });
    }
    const vertex = (entry, x) => {
      let point = entry.points.get(x);
      if (!point) {
        const h = landscapeHeight(x, entry.z);
        const s = focal / entry.depth;
        point = { x: cx + x * s, y: horizon + (camera - h) * s, h };
        entry.points.set(x, point);
      }
      return point;
    };

    for (let index = ROWS - 1; index >= 0; index--) {
      const near = rows[index];
      const far = rows[index + 1];
      const reach = Math.min(18, Math.ceil((halfWidth * far.depth) / focal) + 1);
      const fadeOut = Math.max(0, 1 - near.depth / (NEAR + ROWS));
      const alpha = Math.min(1, Math.pow(fadeOut, 1.3) * 1.8);

      for (let x = -reach; x < reach; x++) {
        const a = vertex(near, x);
        const b = vertex(near, x + 1);
        const c = vertex(far, x + 1);
        const d = vertex(far, x);
        if (Math.max(a.x, b.x, c.x, d.x) < cx - radius || Math.min(a.x, b.x, c.x, d.x) > cx + radius) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        if (cellFilled(x, near.z, progress)) {
          const slope = (d.h - a.h) * 0.9 + (b.h - a.h) * 0.6;
          const height = (a.h + b.h + c.h + d.h) / 4;
          const light = Math.min(1, Math.max(0, 0.45 + slope * 0.8 + height * 0.12));
          const level = (0.15 + 0.85 * fadeOut) * (0.3 + 0.7 * light);
          ctx.fillStyle = 'rgb(' + Math.round(8 + 30 * level) + ',' + Math.round(30 + 150 * level) + ',' + Math.round(14 + 40 * level) + ')';
        } else {
          ctx.fillStyle = BACKGROUND;
        }
        ctx.fill();
      }

      ctx.beginPath();
      for (let x = -reach; x <= reach; x++) {
        const a = vertex(near, x);
        const d = vertex(far, x);
        if (x === -reach) ctx.moveTo(a.x, a.y);
        else ctx.lineTo(a.x, a.y);
        ctx.lineTo(d.x, d.y);
        ctx.moveTo(a.x, a.y);
      }
      ctx.strokeStyle = 'rgba(57,255,90,' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 0.6 + fadeOut * 0.9;
      ctx.stroke();
    }
  }

  function makeStars(count, width, height) {
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.1 + 0.3,
        a: Math.random() * 0.55 + 0.2
      });
    }
    return stars;
  }

  function spawnShooter(width, height) {
    const fromLeft = Math.random() < 0.5;
    return {
      x: fromLeft ? Math.random() * width * 0.4 : width * 0.6 + Math.random() * width * 0.4,
      y: Math.random() * height * 0.45,
      vx: (fromLeft ? 1 : -1) * (220 + Math.random() * 180),
      vy: 90 + Math.random() * 80,
      life: 1.05 + Math.random() * 0.4,
      age: 0
    };
  }

  function setMessage(text) {
    const overlay = document.querySelector('#world-loading');
    if (!overlay) return;
    const label = overlay.querySelector('.world-loading-label');
    if (label) label.textContent = text;
    else overlay.textContent = text;
  }

  function setProgress(value) {
    if (!Number.isFinite(value)) return targetProgress;
    targetProgress = Math.max(targetProgress, Math.min(1, value));
    if (redraw) redraw();
    return targetProgress;
  }

  function mount() {
    const overlay = document.querySelector('#world-loading');
    if (!overlay || overlay.dataset.graphicMounted === 'true') return null;
    overlay.dataset.graphicMounted = 'true';

    let canvas = overlay.querySelector('.world-loading-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'world-loading-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      overlay.insertBefore(canvas, overlay.firstChild);
    }

    const ctx = canvas.getContext('2d');
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stars = [];
    let shooters = [];
    let nextShot = 0.15;
    let raf = 0;
    let running = false;
    let last = 0;
    let travel = 0;
    let width = 0;
    let height = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = overlay.clientWidth || window.innerWidth;
      height = overlay.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = makeStars(Math.round((width * height) / 18000), width, height);
    }

    function draw(now) {
      const t = now / 1000;
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#ffffff';
      for (const star of stars) {
        ctx.globalAlpha = star.a;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const shot of shooters) {
        const fadeOut = 1 - shot.age / shot.life;
        const tail = 78;
        const speed = Math.hypot(shot.vx, shot.vy);
        const nx = shot.vx / speed;
        const ny = shot.vy / speed;
        const gradient = ctx.createLinearGradient(shot.x, shot.y, shot.x - nx * tail, shot.y - ny * tail);
        gradient.addColorStop(0, 'rgba(255,255,255,' + (0.95 * fadeOut) + ')');
        gradient.addColorStop(1, 'rgba(57,255,90,0)');
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(shot.x, shot.y);
        ctx.lineTo(shot.x - nx * tail, shot.y - ny * tail);
        ctx.stroke();
      }

      const mark = overlay.querySelector('.world-loading-hex');
      const box = mark ? mark.getBoundingClientRect() : { left: width / 2 - 110, top: height / 2 - 80, width: 220, height: 220 };
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      const radius = Math.max(72, Math.min(box.width, box.height) * 0.46);
      const beat = reduceMotion ? 0 : heartbeat(t);
      const pulseRadius = radius * (1 + beat * 0.045);

      ctx.save();
      hexPath(ctx, cx, cy, radius - 1.5);
      ctx.clip();
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      drawLandscape(ctx, cx, cy, radius, travel, shownProgress);
      ctx.restore();

      ctx.save();
      ctx.shadowColor = NEON;
      ctx.shadowBlur = 10 + beat * 18;
      hexPath(ctx, cx, cy, pulseRadius);
      ctx.strokeStyle = beat > 0.35 ? '#eaffec' : NEON;
      ctx.lineWidth = 2.2 + beat * 2.4;
      ctx.stroke();
      hexPath(ctx, cx, cy, pulseRadius - 4);
      ctx.strokeStyle = 'rgba(57,255,90,' + (0.35 + beat * 0.45) + ')';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }

    function frame(now) {
      if (!running) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      travel += dt * FLIGHT_SPEED;
      shownProgress += (targetProgress - shownProgress) * Math.min(1, dt * 6);
      nextShot -= dt;
      if (nextShot <= 0 && shooters.length < 3) {
        shooters.push(spawnShooter(width, height));
        nextShot = 0.9 + Math.random() * 1.8;
      }
      for (const shot of shooters) {
        shot.age += dt;
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
      }
      shooters = shooters.filter((shot) => shot.age < shot.life && shot.x > -40 && shot.x < width + 40 && shot.y < height + 40);
      draw(now);
      raf = requestAnimationFrame(frame);
    }

    function drawStill() {
      shownProgress = targetProgress;
      draw(0);
    }

    function start() {
      if (running || overlay.hidden) return;
      running = true;
      last = 0;
      resize();
      if (reduceMotion) {
        redraw = drawStill;
        drawStill();
        return;
      }
      if (shooters.length === 0) {
        shooters.push(spawnShooter(width, height));
        shooters.push(spawnShooter(width, height));
      }
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      redraw = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    const observer = new MutationObserver(() => {
      if (overlay.hidden) stop();
      else start();
    });
    observer.observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('resize', () => {
      if (!overlay.hidden) {
        resize();
        if (reduceMotion) drawStill();
      }
    });
    start();
    return { start, stop, setMessage, setProgress };
  }

  return {
    perlin2,
    heartbeat,
    landscapeHeight,
    cellFilled,
    setMessage,
    setProgress,
    mount
  };
});
