(function () {
  const canvas = document.getElementById("login-orb");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, h = 0, dpr = 1, raf = 0, last = 0, time = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, on: 0, ton: 0 };
  let energy = 0;
  const waves = [];

  const rings = [
    { r: 1.0, tilt: 0.38, rot: -0.5, spin: 0.05, speed: 0.55, e: 2 },
    { r: 0.8, tilt: 0.3, rot: 0.9, spin: -0.07, speed: -0.8, e: 2 },
    { r: 0.62, tilt: 0.52, rot: 2.1, spin: 0.09, speed: 1.05, e: 1 },
    { r: 1.18, tilt: 0.22, rot: 1.5, spin: -0.035, speed: 0.38, e: 1 },
  ];
  const dust = Array.from({ length: 70 }, () => ({
    x: Math.random(), y: Math.random(), s: Math.random() * 1.4 + 0.3,
    v: Math.random() * 0.012 + 0.003, p: Math.random() * 6.28,
  }));

  function resize() {
    const box = canvas.parentElement.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = box.width; h = box.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function ringPoint(ring, ang, R) {
    const spin = ring.rot + time * ring.spin;
    const x = Math.cos(ang) * R;
    const y = Math.sin(ang) * R * ring.tilt;
    const c = Math.cos(spin), s = Math.sin(spin);
    return { x: x * c - y * s, y: x * s + y * c, depth: Math.sin(ang) };
  }

  function pull(x, y, cx, cy) {
    const dx = pointer.px - (cx + x), dy = pointer.py - (cy + y);
    const d = Math.hypot(dx, dy);
    const f = pointer.on * Math.max(0, 1 - d / 190);
    return { x: x + dx * f * 0.45, y: y + dy * f * 0.45, f };
  }

  function frame(now) {
    const dt = Math.min((now - last) / 1000 || 0, 0.05);
    last = now;
    energy += (0 - energy) * Math.min(dt * 1.2, 1);
    time += dt * (reduce ? 0.5 : 1) * (1 + energy * 2.5 + pointer.on * 0.6);
    pointer.on += (pointer.ton - pointer.on) * 0.08;
    pointer.x += (pointer.tx - pointer.x) * 0.04;
    pointer.y += (pointer.ty - pointer.y) * 0.04;
    ctx.clearRect(0, 0, w, h);

    const bx = w * 0.56, by = h * 0.38;
    const cx = bx + pointer.x * 40 + (pointer.px - bx) * 0.1 * pointer.on;
    const cy = by + pointer.y * 30 + (pointer.py - by) * 0.1 * pointer.on;
    const R = Math.min(w, h) * 0.32;

    dust.forEach((d) => {
      const tw = 0.25 + 0.25 * Math.sin(time * 0.8 + d.p);
      const px = ((d.x + Math.sin(time * d.v * 6 + d.p) * 0.02) % 1) * w;
      const py = ((d.y - time * d.v) % 1 + 1) % 1 * h;
      ctx.fillStyle = `rgba(225,228,232,${tw * 0.6})`;
      ctx.beginPath(); ctx.arc(px, py, d.s, 0, 6.283); ctx.fill();
    });

    if (pointer.on > 0.01) {
      const g = ctx.createRadialGradient(pointer.px, pointer.py, 0, pointer.px, pointer.py, 130);
      g.addColorStop(0, `rgba(240,242,246,${0.16 * pointer.on})`);
      g.addColorStop(1, "rgba(240,242,246,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pointer.px, pointer.py, 130, 0, 6.283); ctx.fill();
    }

    const pulse = 1 + 0.06 * Math.sin(time * 1.6) + energy * 0.25;
    const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.25);
    halo.addColorStop(0, "rgba(235,238,242,0.20)");
    halo.addColorStop(0.35, "rgba(200,205,212,0.07)");
    halo.addColorStop(1, "rgba(200,205,212,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.25, 0, 6.283); ctx.fill();

    const electrons = [];
    rings.forEach((ring, i) => {
      const RR = R * ring.r;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(220,224,230,0.22)";
      ctx.beginPath();
      for (let k = 0; k <= 120; k++) {
        const p = ringPoint(ring, (k / 120) * 6.2832, RR);
        k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.restore();
      for (let n = 0; n < ring.e; n++) {
        const base = time * ring.speed + n * Math.PI + i;
        electrons.push({ ring, RR, base });
      }
    });

    electrons.forEach((el) => {
      for (let t = 22; t >= 0; t--) {
        const a = el.base - t * 0.045 * Math.sign(el.ring.speed);
        const p = ringPoint(el.ring, a, el.RR);
        const f = 1 - t / 22;
        const q = pull(p.x, p.y, cx, cy);
        ctx.fillStyle = `rgba(240,242,245,${f * f * (0.55 + q.f * 0.4)})`;
        ctx.beginPath(); ctx.arc(cx + q.x, cy + q.y, 0.8 + f * (2.2 + q.f * 2), 0, 6.283); ctx.fill();
      }
    });

    for (let i = waves.length - 1; i >= 0; i--) {
      const wv = waves[i];
      wv.t += dt;
      const k = wv.t / 1.6;
      if (k >= 1) { waves.splice(i, 1); continue; }
      ctx.strokeStyle = `rgba(240,242,246,${(1 - k) * 0.45})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(wv.x, wv.y, k * R * 1.9, 0, 6.283); ctx.stroke();
    }

    // núcleo
    const nr = R * 0.17 * pulse;
    const core = ctx.createRadialGradient(cx - nr * 0.3, cy - nr * 0.35, nr * 0.1, cx, cy, nr);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(0.45, "#d7dbe1");
    core.addColorStop(1, "#6e747d");
    ctx.shadowColor = "rgba(235,238,245,0.7)";
    ctx.shadowBlur = 40 * pulse;
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(cx, cy, nr, 0, 6.283); ctx.fill();
    ctx.shadowBlur = 0;

    // elétrons à frente do núcleo
    electrons.forEach((el) => {
      const p = ringPoint(el.ring, el.base, el.RR);
      const front = p.depth > 0 ? 1 : 0.55;
      ctx.shadowColor = "rgba(255,255,255,0.9)";
      const q = pull(p.x, p.y, cx, cy);
      ctx.shadowBlur = 14 + q.f * 22;
      ctx.fillStyle = `rgba(255,255,255,${front})`;
      ctx.beginPath(); ctx.arc(cx + q.x, cy + q.y, 3.2 + p.depth * 0.9 + q.f * 2.5, 0, 6.283); ctx.fill();
      ctx.shadowBlur = 0;
    });

    raf = requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize);
  canvas.parentElement.addEventListener("pointermove", (e) => {
    const b = canvas.getBoundingClientRect();
    pointer.tx = (e.clientX - b.left) / b.width - 0.5;
    pointer.ty = (e.clientY - b.top) / b.height - 0.5;
    pointer.px = e.clientX - b.left;
    pointer.py = e.clientY - b.top;
    pointer.ton = 1;
  });
  canvas.parentElement.addEventListener("pointerleave", () => { pointer.ton = 0; pointer.tx = 0; pointer.ty = 0; });
  canvas.parentElement.addEventListener("pointerdown", (e) => {
    const b = canvas.getBoundingClientRect();
    waves.push({ x: e.clientX - b.left, y: e.clientY - b.top, t: 0 });
    energy = Math.min(energy + 1, 1.5);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else { last = performance.now(); raf = requestAnimationFrame(frame); }
  });
  resize();
  requestAnimationFrame(frame);
})();
