'use strict';

/* Le paysage : le contrat dessiné comme une coupe de terrain.
   - une couche par classe d'actifs, la plus stable en bas, la plus mobile en haut ;
   - la ligne de crête est la vraie courbe de valeur, relevé par relevé ;
   - la ligne pointillée est l'argent versé ;
   - l'astre monte derrière la crête à mesure que le contrat rattrape le versé.
   Les épaisseurs suivent la part moyenne de chaque classe. Les variations, elles,
   sont amplifiées, toutes à la même échelle : sans cela, tout serait plat. */

const Paysage = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const N = 120;
  const el = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    parent?.appendChild(n);
    return n;
  };
  const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const moyenne = (t) => t.reduce((a, b) => a + b, 0) / t.length;
  const amorti = (k) => 1 - Math.pow(1 - k, 4);

  /** Ramène une série irrégulière à N colonnes régulières. */
  function colonnes(pts, cle, t0, t1, marches) {
    const out = new Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const t = t0 + ((t1 - t0) * i) / (N - 1);
      while (j < pts.length - 2 && pts[j + 1].t <= t) j++;
      const a = pts[j], b = pts[Math.min(j + 1, pts.length - 1)];
      const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
      out[i] = marches ? (k >= 1 ? b[cle] : a[cle]) : a[cle] + (b[cle] - a[cle]) * k;
    }
    return out;
  }

  const etats = new WeakMap();

  function base(host) {
    let e = etats.get(host);
    if (e) return e;
    host.textContent = '';
    const svg = el('svg', { role: 'img', tabindex: 0, preserveAspectRatio: 'none' }, host);
    e = { host, svg, lignes: null, raf: 0, w: 0, h: 0 };
    etats.set(host, e);
    new ResizeObserver(() => {
      if (host.clientWidth && (host.clientWidth !== e.w || host.clientHeight !== e.h) && e.o) e.peindre(e.o, false);
    }).observe(host);
    brancher(e);
    return e;
  }

  /* ------------------------------------------------ le contrat jusqu'ici */

  /** o : { points: [{ t, total, verse, parts: [v…] }], couches: [{ nom, couleur, clair }], libelle, surLecture, surAstre } */
  function contrat(host, o, entree) {
    const e = base(host);
    e.peindre = (opt, anime) => {
      const W = e.w = host.clientWidth, H = e.h = host.clientHeight;
      if (!W || !H) return;
      const P = opt.points, t0 = P[0].t, t1 = P[P.length - 1].t;
      const total = colonnes(P, 'total', t0, t1);
      const verse = colonnes(P, 'verse', t0, t1, true);
      const cumul = opt.couches.map((_, i) =>
        colonnes(P.map((p) => ({ t: p.t, v: p.parts.slice(0, i + 1).reduce((a, b) => a + b, 0) })), 'v', t0, t1));

      const hi = Math.max(...total, ...verse), lo = Math.min(...total);
      const haut = H * (W < 600 ? 0.47 : 0.4), course = H * 0.24;
      const k = course / Math.max(hi - lo, hi * 0.03);
      const Y = (v) => haut + (hi - v) * k;
      const mt = moyenne(total), T = H - Y(mt);
      let dessous = new Array(N).fill(H);
      const cibles = cumul.map((c, n) => {
        const m = moyenne(c), part = (m / mt) * T;
        // les limites internes ondulent un peu : c'est du dessin, seule la crête se lit
        const f1 = 1.6 + n * 0.7, f2 = 4.1 - n * 0.6, amp = Math.min(9, 3 + part * 0.08);
        dessous = c.map((v, i) => Math.min(dessous[i] - 5, H - part - (v - m) * k
          + amp * (Math.sin((i / N) * f1 * 6.28 + n * 2.1) + 0.45 * Math.sin((i / N) * f2 * 6.28 + n))));
        return dessous;
      });
      cibles[cibles.length - 1] = total.map(Y);
      e.X = (t) => ((t - t0) / (t1 - t0 || 1)) * W;
      e.Y = Y; e.P = P; e.o = opt;

      const sommet = cibles[cibles.length - 1];
      const r = Math.max(34, Math.min(64, W * 0.1));
      const ix = Math.round(N * (W < 600 ? 0.77 : 0.8));
      const ecart = P[P.length - 1].total / (P[P.length - 1].verse || 1) - 1;
      const lever = Math.max(0, Math.min(1, (ecart + 0.1) / 0.2));
      const astre = { x: (ix / (N - 1)) * W, r, y: Math.min(...sommet.slice(ix - 6, ix + 7)) + r - lever * r * 2.7 };
      const yv = verse.map(Y);

      const depart = e.lignes?.length === cibles.length && !entree ? e.lignes : cibles.map((c) => c.map(() => H + 6));
      squelette(e, opt, W, H, astre, yv, Y);
      cancelAnimationFrame(e.raf);
      if (!anime || calme()) return pas(e, cibles, W, H);
      const debut = performance.now(), n = cibles.length, duree = entree ? 900 : 480, retard = entree ? 70 : 0;
      const image = (now) => {
        let fini = true;
        const L = cibles.map((c, i) => {
          const q = Math.min(1, Math.max(0, (now - debut - i * retard) / duree));
          if (q < 1) fini = false;
          const a = amorti(q);
          return c.map((y, j) => depart[i][j] + (y - depart[i][j]) * a);
        });
        pas(e, L, W, H);
        if (!fini) e.raf = requestAnimationFrame(image);
      };
      image(debut);
      entree = false;
    };
    e.peindre(o, true);
  }

  function squelette(e, o, W, H, astre, yv, Y) {
    const { svg } = e;
    svg.textContent = '';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('aria-label', o.libelle);
    for (let i = 0; i < 70; i++) {
      // un semis fixe, tenu à l'écart du texte
      const h = (k) => { const s = Math.sin(i * k + 4.7) * 43758.5453; return s - Math.floor(s); };
      const x = h(12.9898) * W, y = h(78.233) * H * 0.42;
      if (x < W * 0.72 || y < 58) continue;
      el('circle', { class: 'etoile', cx: x.toFixed(0), cy: y.toFixed(0), r: 0.8 + (i % 3) * 0.45 }, svg);
    }
    const a = el('circle', { class: 'astre', cx: astre.x, cy: astre.y, r: astre.r }, svg);
    if (o.surAstre) a.addEventListener('click', o.surAstre);
    // l'argent versé, en marches : il monte à chaque versement
    let d = `M0,${yv[0].toFixed(1)}`;
    for (let i = 1; i < N; i++) if (yv[i] !== yv[i - 1]) d += `H${((i / (N - 1)) * W).toFixed(1)}V${yv[i].toFixed(1)}`;
    el('path', { class: 'verse', d: d + `H${W}` }, svg);
    const tx = el('text', { class: 'verse-txt', x: W - (W < 700 ? 20 : 40), y: (yv[N - 1] - 9).toFixed(1), 'text-anchor': 'end' }, svg);
    tx.textContent = o.verseTxt;
    e.noms = [];
    // de la crête vers le socle : chaque couche recouvre le bas de la précédente
    e.chemins = o.couches.map((c) => ({ c })).reverse().map(({ c }) => el('path', { fill: c.couleur }, svg)).reverse();
    for (const c of o.couches) {
      const t = el('text', { class: 'couche-txt', x: W < 700 ? 20 : 40, fill: c.clair ? '#fff' : '#12243f' }, svg);
      t.textContent = c.nom;
      e.noms.push(t);
    }
    e.curseur = el('g', { visibility: 'hidden', class: 'curseur-t' }, svg);
    e.trait = el('line', { y2: H }, e.curseur);
    e.rond = el('circle', { r: 7 }, e.curseur);
  }

  function pas(e, L, W, H) {
    e.lignes = L;
    const dx = W / (N - 1), a = Math.round(20 / dx), z = Math.round(90 / dx) + 1;
    L.forEach((c, i) => {
      let d = `M0,${H}L0,${c[0].toFixed(1)}`;
      for (let j = 1; j < N; j++) d += `L${(j * dx).toFixed(1)},${c[j].toFixed(1)}`;
      e.chemins[i].setAttribute('d', d + `L${W},${H}Z`);
      // l'étiquette se pose au milieu de sa couche, si elle y tient
      const sous = i ? moyenne(L[i - 1].slice(a, z)) : H;
      const dessus = moyenne(c.slice(a, z));
      const haut = sous - dessus;
      e.noms[i].setAttribute('visibility', haut >= 17 ? 'visible' : 'hidden');
      e.noms[i].setAttribute('y', (dessus + haut / 2 + 4.5).toFixed(1));
    });
  }

  /* ----------------------------------------------------- le contrat demain */

  /** o : { series: [{ nom, couleur, points: [{t, v}], fin, clair }] du fond vers l'avant, yFormat, xFormat, libelle, surLecture } */
  function futur(host, o) {
    const e = base(host);
    e.peindre = (opt) => {
      const W = e.w = host.clientWidth, H = e.h = host.clientHeight;
      if (!W || !H) return;
      const { svg } = e;
      const ref = opt.series[0].points;
      const t0 = ref[0].t, t1 = ref[ref.length - 1].t;
      const vMax = Math.max(...opt.series.flatMap((s) => [s.points[0].v, s.points[s.points.length - 1].v]));
      const haut = H * (W < 600 ? 0.42 : 0.34), bas = H - 28;
      e.X = (t) => ((t - t0) / (t1 - t0)) * W;
      e.Y = (v) => bas - (v / vMax) * (bas - haut);
      e.o = opt; e.P = ref;
      svg.textContent = '';
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('aria-label', opt.libelle);
      for (const s of opt.series) {
        const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${e.X(p.t).toFixed(1)},${e.Y(p.v).toFixed(1)}`).join('');
        el('path', { fill: s.couleur, d: d + `L${W},${H}L0,${H}Z` }, svg);
      }
      // chaque nom suit la pente de sa couche, au milieu de son épaisseur
      const marge = W < 700 ? 20 : 40;
      const Yx = (s, x) => {
        const q = (x / W) * (s.points.length - 1), j = Math.min(s.points.length - 2, Math.floor(q));
        return e.Y(s.points[j].v + (s.points[j + 1].v - s.points[j].v) * (q - j));
      };
      opt.series.forEach((s, i) => {
        const sous = opt.series[i + 1];
        const x1 = W - marge, x0 = x1 - s.nom.length * 8;
        const [a, b] = [x0, x1].map((x) => ({ d: Yx(s, x), f: sous ? Yx(sous, x) : bas }));
        if (Math.min(a.f - a.d, b.f - b.d) < 19) return;
        const lim = (p) => Math.min(p.f, p.d + 44);   // une couche épaisse garde son nom près de la crête
        const ya = (a.d + lim(a)) / 2, yb = (b.d + lim(b)) / 2, ang = Math.atan2(yb - ya, x1 - x0);
        el('text', { class: 'couche-txt', x: x1, y: 4.5, 'text-anchor': 'end', fill: s.clair ? '#fff' : '#12243f',
          transform: `translate(0 ${yb.toFixed(1)}) rotate(${((ang * 180) / Math.PI).toFixed(2)} ${x1} 0)` }, svg).textContent = s.nom;
      });
      const devant = opt.series[opt.series.length - 1];
      for (let i = 0; i < 4; i++) {
        const t = t0 + ((t1 - t0) * i) / 3;
        el('text', { class: 'an-txt', x: !i ? marge : i === 3 ? W - marge : e.X(t).toFixed(1), y: H - 10, fill: devant.clair ? '#fff' : '#12243f', 'text-anchor': !i ? 'start' : i === 3 ? 'end' : 'middle' }, svg)
          .textContent = opt.xFormat(t);
      }
      e.curseur = el('g', { visibility: 'hidden', class: 'curseur-t' }, svg);
      e.trait = el('line', { y2: H }, e.curseur);
      e.rond = el('circle', { r: 7 }, e.curseur);
    };
    e.peindre(o);
  }

  /* --------------------------------------------------------- lecture au doigt */

  function brancher(e) {
    let x = 0, att = 0, i = -1;
    const lire = () => {
      att = 0;
      if (!e.P) return;
      const P = e.P, X = e.X;
      let a = 0, b = P.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (X(P[m].t) < x) a = m; else b = m; }
      i = x - X(P[a].t) <= X(P[b].t) - x ? a : b;
      viser();
    };
    const viser = () => {
      const p = e.P[i], y = e.Y(e.o.valeurLue ? e.o.valeurLue(i) : p.total), px = Math.max(1, Math.min(e.w - 1, e.X(p.t)));
      e.trait.setAttribute('x1', px); e.trait.setAttribute('x2', px); e.trait.setAttribute('y1', y);
      e.rond.setAttribute('cx', px); e.rond.setAttribute('cy', y);
      e.curseur.setAttribute('visibility', 'visible');
      e.o.surLecture?.(i);
    };
    const finir = () => {
      cancelAnimationFrame(att); att = 0; i = -1;
      e.curseur?.setAttribute('visibility', 'hidden');
      e.o?.surLecture?.(null);
    };
    const bouge = (ev) => { x = ev.clientX - e.svg.getBoundingClientRect().left; att ||= requestAnimationFrame(lire); };
    e.svg.addEventListener('pointerdown', (ev) => { if (!ev.target.classList.contains('astre')) bouge(ev); });
    e.svg.addEventListener('pointermove', bouge);
    e.svg.addEventListener('pointerup', (ev) => { if (ev.pointerType !== 'mouse') finir(); });
    for (const n of ['pointerleave', 'pointercancel', 'blur']) e.svg.addEventListener(n, () => { if (i >= 0 || att) finir(); });
    e.svg.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') return finir();
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      i = Math.max(0, Math.min(e.P.length - 1, (i < 0 ? e.P.length : i) + (ev.key === 'ArrowRight' ? 1 : -1)));
      viser();
    });
  }

  return { contrat, futur };
})();

/* ------------------------------------------------------------- mosaïque */

/** Treemap « squarified » : [{ v, … }] triés du plus grand au plus petit → { x, y, w, h } en pixels. */
function mosaique(items, W, H) {
  const total = items.reduce((s, i) => s + i.v, 0);
  const out = [];
  let x = 0, y = 0, w = W, h = H, reste = items.map((i) => ({ i, a: (i.v / total) * W * H }));
  const pire = (r, c) => {
    const s = r.reduce((t, k) => t + k.a, 0);
    return Math.max(...r.map((k) => Math.max((c * c * k.a) / (s * s), (s * s) / (c * c * k.a))));
  };
  while (reste.length) {
    const c = Math.min(w, h), rang = [reste[0]];
    let n = 1;
    while (n < reste.length && pire(rang.concat(reste[n]), c) <= pire(rang, c)) rang.push(reste[n++]);
    reste = reste.slice(n);
    const ep = rang.reduce((t, k) => t + k.a, 0) / c;
    let p = 0;
    for (const k of rang) {
      const l = k.a / ep;
      out.push(w >= h ? { i: k.i, x, y: y + p, w: ep, h: l } : { i: k.i, x: x + p, y, w: l, h: ep });
      p += l;
    }
    if (w >= h) { x += ep; w -= ep; } else { y += ep; h -= ep; }
  }
  return out;
}
