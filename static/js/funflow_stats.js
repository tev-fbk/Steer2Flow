// FunFlow statistics donuts (178 samples), with the groups of the supplementary result split
// (paper/supp/tables/result_split.tex, made by paper/figures/hardness_hunyuan_box/plot.py):
// objects detected = SAM 3 boxes in artifacts/det.json (0 counted as 1), groups 1-3 / 4-6 / 7+;
// distance = mean sensor depth inside the GT mask, tertiles; mask size = % of the image, tertiles;
// motion type = GT annotation (flow_metadata.json). Groups run easy -> hard.
(function () {
  const ORDINAL = ['#84b9f3', '#257de0', '#0f4a96'];  // blue ramp, steps 250 / 450 / 650: easy -> hard
  const CHARTS = [
    { title: 'Objects detected', note: 'same category, target included',
      parts: [['1–3', 67], ['4–6', 59], ['7–27', 52]], colors: ORDINAL },
    { title: 'Distance from the camera', note: 'mean depth of the target (m)',
      parts: [['0.6–1.4 m', 60], ['1.4–1.8 m', 59], ['1.8–4.2 m', 59]], colors: ORDINAL },
    { title: 'Target mask size', note: '% of the image',
      parts: [['4.0–37.5%', 59], ['1.6–4.0%', 59], ['0.3–1.6%', 60]], colors: ORDINAL },
    { title: 'Motion type', note: 'of the target part',
      parts: [['Translation', 132], ['Rotation', 46]], colors: ['#257de0', '#f47230'] },
  ];
  const R = 80, r = 50, GAP = 2;  // outer / inner radius, px gap between slices
  const root = document.getElementById('ff-charts');
  if (!root) return;
  const tip = document.createElement('div');
  tip.className = 'ff-tip';
  document.body.appendChild(tip);

  const pt = (a, rad) => [rad * Math.sin(a), -rad * Math.cos(a)];
  function arc(a0, a1) {
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R), [x2, y2] = pt(a1, r), [x3, y3] = pt(a0, r);
    return `M${x0},${y0}A${R},${R} 0 ${big} 1 ${x1},${y1}L${x2},${y2}A${r},${r} 0 ${big} 0 ${x3},${y3}Z`;
  }
  const textOn = (hex) => {  // dark text on light fills, white on dark ones
    const n = parseInt(hex.slice(1), 16), [cr, cg, cb] = [n >> 16, (n >> 8) & 255, n & 255];
    return 0.299 * cr + 0.587 * cg + 0.114 * cb > 150 ? '#191919' : '#ffffff';
  };

  for (const c of CHARTS) {
    const total = c.parts.reduce((a, p) => a + p[1], 0);
    let a = 0, paths = '', labels = '';
    c.parts.forEach(([name, n], k) => {
      const span = (n / total) * 2 * Math.PI, a1 = a + span;
      const color = c.colors[k];
      paths += `<path d="${arc(a, a1)}" fill="${color}" stroke="#fff" stroke-width="${GAP}" data-tip="${name}: ${n} samples (${(100 * n / total).toFixed(1)}%)"/>`;
      if (span > 0.35) {
        const [lx, ly] = pt(a + span / 2, (R + r) / 2);
        labels += `<text x="${lx}" y="${ly}" fill="${textOn(color)}">${n}</text>`;
      }
      a = a1;
    });
    const legend = c.parts.map(([name, n], k) =>
      `<li><i style="background:${c.colors[k]}"></i>${name}<span>${n} · ${(100 * n / total).toFixed(1)}%</span></li>`).join('');
    const fig = document.createElement('figure');
    fig.className = 'ff-chart';
    fig.innerHTML = `<figcaption><b>${c.title}</b><small>${c.note}</small></figcaption>
      <svg viewBox="${-R - 4} ${-R - 4} ${2 * R + 8} ${2 * R + 8}" role="img" aria-label="${c.title}">
        ${paths}<g class="ff-labels">${labels}</g>
        <text class="ff-total" y="-4">${total}</text><text class="ff-total-sub" y="14">samples</text>
      </svg><ul class="ff-chart-legend">${legend}</ul>`;
    root.appendChild(fig);
  }

  root.addEventListener('mousemove', (e) => {
    const t = e.target.closest('path[data-tip]');
    root.querySelectorAll('path.is-hover').forEach((p) => p !== t && p.classList.remove('is-hover'));
    if (!t) { tip.style.display = 'none'; return; }
    t.classList.add('is-hover');
    tip.textContent = t.dataset.tip;
    tip.style.display = 'block';
    tip.style.left = `${e.clientX + 12}px`;
    tip.style.top = `${e.clientY + 12}px`;
  });
  root.addEventListener('mouseleave', () => {
    tip.style.display = 'none';
    root.querySelectorAll('path.is-hover').forEach((p) => p.classList.remove('is-hover'));
  });
})();
