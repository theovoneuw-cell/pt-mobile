'use strict';

/* Graphiques en SVG, sans dépendance. Étiquettes posées au bout des courbes,
   pas de légende à côté ; les séries se distinguent par le trait autant que
   par la couleur. Lecture à la souris, au doigt ou aux flèches du clavier. */

const Charts = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    parent?.appendChild(n);
    return n;
  }

  /** Échelle ronde : { min, max, ticks }. */
  function niceScale(min, max, count) {
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, ticks: [0, 1] };
    if (min === max) { min -= Math.abs(min || 1) * 0.1; max += Math.abs(max || 1) * 0.1; }
    const raw = (max - min) / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step * 0.001; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { min: lo, max: hi, ticks };
  }

  /** Point le plus proche d'un instant (les points sont triés). */
  function proche(points, t) {
    let a = 0, b = points.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (points[m].t < t) a = m; else b = m; }
    return t - points[a].t <= points[b].t - t ? points[a] : points[b];
  }

  /**
   * o : { height, series: [{ name, color, width, dash, marches, endLabel, point, points: [{ t, v }] }],
   *       band: [i, j], refLines: [{ v, label }], yFormat, xFormat, hoverFormat, ariaLabel, zeroBased, montants }
   */
  function render(host, o) {
    host.textContent = '';
    const live = o.series.filter((s) => s.points?.length);
    const W = Math.max(260, host.clientWidth);
    const etroit = W < 520;
    const H = etroit ? Math.min(o.height, Math.round(W * 0.66)) : o.height;
    const long = Math.max(0, ...live.map((s) => String(s.endLabel || '').length));
    const M = { t: 18, r: long ? Math.round(long * 6.6 + 12) : 8, b: 24, l: 0 };
    const iw = W - M.l - M.r, ih = H - M.t - M.b;

    let tMin = Infinity, tMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (const s of live) for (const p of s.points) {
      if (p.t < tMin) tMin = p.t; if (p.t > tMax) tMax = p.t;
      if (p.v < vMin) vMin = p.v; if (p.v > vMax) vMax = p.v;
    }
    for (const r of o.refLines || []) { vMin = Math.min(vMin, r.v); vMax = Math.max(vMax, r.v); }
    if (tMin === tMax) { tMin -= 1; tMax += 1; }
    const pad = (vMax - vMin) * 0.06 || Math.abs(vMax || 1) * 0.05;
    // une projection part de zéro ; un suivi de valeur se lit sur sa plage utile
    const zero = o.zeroBased && vMin >= 0;
    const sc = niceScale(zero ? 0 : vMin - pad, zero ? vMax : vMax + pad, etroit ? 3 : 4);
    const X = (t) => M.l + ((t - tMin) / (tMax - tMin)) * iw;
    const Y = (v) => M.t + ih - ((v - sc.min) / (sc.max - sc.min)) * ih;
    const xy = (p) => `${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`;
    const trace = (s) => s.points.map((p, i) => !i ? 'M' + xy(p)
      : s.marches ? `H${X(p.t).toFixed(1)}V${Y(p.v).toFixed(1)}` : 'L' + xy(p)).join('');
    const cl = o.montants ? 'montant' : '';

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': o.ariaLabel || '', tabindex: 0 });

    const textes = [];            // écrits après les courbes, pour rester lisibles dessus
    for (const t of sc.ticks) {
      const y = Y(t);
      el('line', { class: 'grille', x1: 0, x2: M.l + iw, y1: y.toFixed(1), y2: y.toFixed(1) }, svg);
      textes.push([{ x: 0, y: (y - 5).toFixed(1) }, o.yFormat(t)]);
    }

    if (o.band) {
      const [a, b] = o.band.map((i) => o.series[i].points);
      el('polygon', { points: b.map(xy).concat(a.slice().reverse().map(xy)).join(' '), fill: 'var(--encre)', 'fill-opacity': 0.06 }, svg);
    }
    const notes = [];
    for (const r of o.refLines || []) {
      const y = Y(r.v);
      el('line', { x1: 0, x2: M.l + iw, y1: y.toFixed(1), y2: y.toFixed(1), stroke: 'var(--encre-3)', 'stroke-dasharray': '3 4' }, svg);
      if (r.label) notes.push({ y, s: r.label });
    }

    // deux seuils serrés : le nom du plus bas passe sous sa ligne
    notes.sort((a, b) => a.y - b.y);
    notes.forEach((n, i) => textes.push([{ x: M.l + iw, y: (i && n.y - notes[i - 1].y < 18 ? n.y + 15 : n.y - 6).toFixed(1), 'text-anchor': 'end' }, n.s]));

    const fins = [];
    for (const s of live) {
      const col = s.color || 'var(--encre)';
      el('path', { d: trace(s), stroke: col, 'stroke-width': s.width || 1.75, 'stroke-dasharray': s.dash }, svg);
      const d = s.points[s.points.length - 1];
      if (s.point) el('circle', { cx: X(d.t), cy: Y(d.v), r: 5, fill: 'var(--marque)', stroke: 'var(--fond)', 'stroke-width': 2 }, svg);
      if (s.endLabel) fins.push({ y: Y(d.v) + 4, s });
    }
    for (const [a, s] of textes) el('text', { ...a, class: cl }, svg).textContent = s;
    // deux courbes qui finissent au même niveau : on écarte les étiquettes
    fins.sort((a, b) => a.y - b.y);
    for (let i = 1; i < fins.length; i++) fins[i].y = Math.max(fins[i].y, fins[i - 1].y + 15);
    let bas = M.t + ih + 2;
    for (let i = fins.length - 1; i >= 0; i--) { fins[i].y = Math.min(fins[i].y, bas); bas = fins[i].y - 15; }
    for (const f of fins) {
      el('text', { class: `${f.s.point ? 'fin ' : ''}${f.s.libre ? '' : cl}`, x: M.l + iw + 9, y: f.y.toFixed(1) }, svg).textContent = f.s.endLabel;
    }

    const nx = iw > 460 ? 5 : 3;
    let labels = Array.from({ length: nx }, (_, i) => {
      const t = tMin + ((tMax - tMin) * i) / (nx - 1);
      return { t, s: o.xFormat(t), a: !i ? 'start' : i === nx - 1 ? 'end' : 'middle' };
    });
    if (new Set(labels.map((l) => l.s)).size < nx) labels = [labels[0], labels[nx - 1]].filter((l, i, t) => !i || l.s !== t[0].s);
    for (const l of labels) el('text', { x: X(l.t).toFixed(1), y: H - 4, 'text-anchor': l.a }, svg).textContent = l.s;
    host.appendChild(svg);

    if (o.hoverFormat) lecture(host, svg, { o, live, X, Y, M, iw, ih, W, tMin, tMax });
  }

  function lecture(host, svg, c) {
    const { o, live, X, Y, M, iw, ih, W, tMin, tMax } = c;
    const g = el('g', { visibility: 'hidden' }, svg);
    const guide = el('line', { y1: M.t, y2: M.t + ih, stroke: 'var(--encre)' }, g);
    const points = live.map(() => el('circle', { r: 3.5, fill: 'var(--encre)', stroke: 'var(--fond)', 'stroke-width': 1.5 }, g));
    const bulle = document.createElement('div');
    bulle.className = 'bulle';
    host.appendChild(bulle);
    let attente = 0, x = 0;

    const montrer = () => {
      attente = 0;
      const t = tMin + ((Math.min(M.l + iw, Math.max(M.l, x)) - M.l) / iw) * (tMax - tMin);
      const ancre = proche(live[0].points, t).t;
      const vals = live.map((s) => ({ s, p: s.marches ? s.points.filter((p) => p.t <= ancre).pop() || s.points[0] : proche(s.points, ancre) }));
      const gx = X(ancre);
      guide.setAttribute('x1', gx); guide.setAttribute('x2', gx);
      vals.forEach((v, i) => { points[i].setAttribute('cx', gx); points[i].setAttribute('cy', Y(v.p.v)); });
      g.setAttribute('visibility', 'visible');
      bulle.innerHTML = o.hoverFormat(ancre, vals);
      bulle.style.visibility = 'visible';
      // la bulle reste en haut et change seulement de côté
      const droite = gx > W * 0.5;
      bulle.style.left = droite ? '0' : 'auto';
      bulle.style.right = droite ? 'auto' : '0';
    };
    const cacher = () => {
      cancelAnimationFrame(attente); attente = 0;
      g.setAttribute('visibility', 'hidden');
      bulle.style.visibility = 'hidden';
    };
    const viser = (e) => {
      const b = svg.getBoundingClientRect();
      x = ((e.clientX - b.left) / b.width) * W;
      attente ||= requestAnimationFrame(montrer);
    };
    svg.addEventListener('pointerdown', viser);
    svg.addEventListener('pointermove', viser);
    for (const n of ['pointerleave', 'pointercancel', 'blur']) svg.addEventListener(n, cacher);
    svg.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') cacher(); });
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return cacher();
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      x = Math.min(M.l + iw, Math.max(M.l, (x || M.l + iw) + (e.key === 'ArrowRight' ? 1 : -1) * iw / 30));
      montrer();
    });
  }

  /* Redessine quand la largeur change, et seulement alors. */
  const dernier = new WeakMap();
  const ro = new ResizeObserver((es) => {
    for (const { target: h } of es) {
      const d = dernier.get(h);
      if (d && h.clientWidth && h.clientWidth !== d.w) { d.w = h.clientWidth; render(h, d.o); }
    }
  });
  function draw(host, o) {
    if (!dernier.has(host)) ro.observe(host);
    dernier.set(host, { o, w: host.clientWidth });
    if (host.clientWidth) render(host, o);
  }
  /** Remplace le graphique par un message. */
  function vide(host, texte) {
    dernier.delete(host); ro.unobserve(host);
    host.innerHTML = `<div class="vide">${texte}</div>`;
  }
  return { draw, vide };
})();
