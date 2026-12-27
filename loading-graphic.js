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

  function fbm(x, y) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < 4; i++) {
      sum += amp * perlin2(x * freq, y * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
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

  function landscapeHeight(x, scroll, seed, amplitude) {
    const n = perlin2(x * 0.009 + scroll, seed) * 0.72 + perlin2(x * 0.018 + scroll, seed + 3.1) * 0.28;
    return n * amplitude;
  }

  function drawLandscape(ctx, cx, cy, radius, scroll) {
    const left = cx - radius;
    const right = cx + radius;
    const step = 8;
    const layers = [
      { seed: 2.1, speed: 0.14, amp: radius * 0.11, base: cy - radius * 0.02, fill: '#1d5a96', line: '#8ec4f0' },
      { seed: 8.4, speed: 0.22, amp: radius * 0.13, base: cy + radius * 0.16, fill: '#4b8fd4', line: '#d4ebff' },
      { seed: 14.7, speed: 0.32, amp: radius * 0.15, base: cy + radius * 0.34, fill: '#e8f4ff', line: '#ffffff' }
    ];
    for (const layer of layers) {
      ctx.beginPath();
      ctx.moveTo(left, cy + radius);
      for (let x = left; x <= right; x += step) {
        const h = landscapeHeight(x, scroll * layer.speed, layer.seed, layer.amp);
        ctx.lineTo(x, layer.base - h);
      }
      ctx.lineTo(right, cy + radius);
      ctx.closePath();
      ctx.fillStyle = layer.fill;
      ctx.fill();
      ctx.beginPath();
      for (let x = left; x <= right; x += step) {
        const h = landscapeHeight(x, scroll * layer.speed, layer.seed, layer.amp);
        if (x === left) ctx.moveTo(x, layer.base - h);
        else ctx.lineTo(x, layer.base - h);
      }
      ctx.strokeStyle = layer.line;
      ctx.lineWidth = 1.5;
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
    let scroll = 0;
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
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#06101c';
      ctx.fillRect(0, 0, width, height);

      for (const star of stars) {
        ctx.globalAlpha = star.a;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const shot of shooters) {
        const fadeOut = 1 - shot.age / shot.life;
        const tail = 78;
        const nx = shot.vx / Math.hypot(shot.vx, shot.vy);
        const ny = shot.vy / Math.hypot(shot.vx, shot.vy);
        const gradient = ctx.createLinearGradient(shot.x, shot.y, shot.x - nx * tail, shot.y - ny * tail);
        gradient.addColorStop(0, 'rgba(255,255,255,' + (0.95 * fadeOut) + ')');
        gradient.addColorStop(1, 'rgba(120,180,255,0)');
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
      const sky = ctx.createLinearGradient(cx, cy - radius, cx, cy + radius);
      sky.addColorStop(0, '#123056');
      sky.addColorStop(1, '#071525');
      ctx.fillStyle = sky;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      drawLandscape(ctx, cx, cy, radius, scroll);
      ctx.restore();

      ctx.save();
      ctx.shadowColor = beat > 0.15 ? '#7ec4ff' : '#4d8fd6';
      ctx.shadowBlur = 10 + beat * 18;
      hexPath(ctx, cx, cy, pulseRadius);
      ctx.strokeStyle = beat > 0.35 ? '#ffffff' : '#d7ecff';
      ctx.lineWidth = 2.2 + beat * 2.4;
      ctx.stroke();
      hexPath(ctx, cx, cy, pulseRadius - 4);
      ctx.strokeStyle = 'rgba(90, 168, 255,' + (0.35 + beat * 0.45) + ')';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }

    function frame(now) {
      if (!running) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      if (!reduceMotion) {
        scroll += dt * 7;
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
      }
      draw(now);
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (running || overlay.hidden) return;
      running = true;
      last = 0;
      resize();
      if (!reduceMotion && shooters.length === 0) {
        shooters.push(spawnShooter(width, height));
        shooters.push(spawnShooter(width, height));
      }
      if (reduceMotion) {
        draw(0);
        return;
      }
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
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
        if (reduceMotion) draw(0);
      }
    });
    start();
    return { start, stop, setMessage };
  }

  return {
    perlin2,
    fbm,
    heartbeat,
    landscapeHeight,
    setMessage,
    mount,
    NIGHT_SKY: Object.freeze({
      background: '#06101c',
      star: '#ffffff',
      shooterHead: 'rgba(255,255,255,0.95)',
      shooterTail: 'rgba(120,180,255,0)',
      shooterTailRgb: Object.freeze([120, 180, 255])
    })
  };
});
