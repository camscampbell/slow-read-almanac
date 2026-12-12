/* Literary Lifespans — a dependency-free timeline.
   Data lives in data.json; this file only draws it. */

const SVGNS = 'http://www.w3.org/2000/svg';
const M = { right: 88, bottom: 44, left: 176 };
const ROW_H = 30, BAR_H = 18, BAR_R = 4;
const RIBBON_H = 18, RIBBON_SUB_GAP = 2, RIBBON_GAP = 9;
const LANE_H = 17;

const state = {
  data: null,
  groups: new Set(),
  showWorks: true,
  showReigns: true,
  fullReigns: false,
  zoom: 1,
  query: '',
  focus: null,
};

const el = (id) => document.getElementById(id);
const chart = el('chart');
const tip = el('tooltip');

function palette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  const dark = document.documentElement.dataset.theme === 'dark';
  return {
    surface: v('--surface-1'),
    band: dark ? '#24231f' : '#f4f0ea',
    ribbonA: dark ? '#262523' : '#eeeae3',
    ribbonB: dark ? '#2f2d2a' : '#e3ddd3',
    ribbonAccent: dark ? '#3c342a' : '#e9dcc5',
    rule: v('--rule'),
    text: v('--text-primary'),
    muted: v('--text-secondary'),
    grid: dark ? '#2e2c2a' : '#edeae5',
    group: {
      russian: v('--series-russian'),
      british: v('--series-british'),
      european: v('--series-european'),
    },
  };
}

function node(name, attrs = {}, text) {
  const n = document.createElementNS(SVGNS, name);
  for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, val);
  if (text !== undefined) n.textContent = text;
  return n;
}

const SANS = 'ui-sans-serif, -apple-system, Segoe UI, Helvetica, Arial, sans-serif';
const SERIF = 'Lora, Iowan Old Style, Georgia, Times New Roman, serif';
const CH_SANS = 5.95;   /* approx advance width at 11px */

/* ---------- tooltip ---------- */
function showTip(html, evt) {
  tip.innerHTML = html;
  tip.style.opacity = '1';
  moveTip(evt);
}
function moveTip(evt) {
  const pad = 14, r = tip.getBoundingClientRect();
  let x = evt.clientX + pad, y = evt.clientY + pad;
  if (x + r.width > innerWidth - 8) x = evt.clientX - r.width - pad;
  if (y + r.height > innerHeight - 8) y = evt.clientY - r.height - pad;
  tip.style.left = Math.max(8, x) + 'px';
  tip.style.top = Math.max(8, y) + 'px';
}
function hideTip() { tip.style.opacity = '0'; }
function attachTip(n, html) {
  n.addEventListener('mouseenter', (e) => showTip(html, e));
  n.addEventListener('mousemove', moveTip);
  n.addEventListener('mouseleave', hideTip);
}

/* ---------- helpers ---------- */
function allocateLanes(items) {
  const lanes = [];
  for (const it of items) {
    let i = 0;
    while (lanes[i] !== undefined && lanes[i] > it.x0 - 10) i++;
    lanes[i] = it.x1;
    it.lane = i;
  }
  return Math.max(1, lanes.length);
}

function groupDef(id) { return state.data.groups.find((g) => g.id === id) || {}; }
function groupColour(P, id) {
  const g = groupDef(id);
  return P.group[g.colour || id] || P.muted;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function ribbons() {
  return state.showReigns ? (state.data.ribbons || []) : [];
}
function ribbonSubLanes(r) {
  return Math.max(...r.segments.map((s) => (s.lane || 0) + 1), 1);
}
function ribbonHeight(r) {
  const n = ribbonSubLanes(r);
  return n * RIBBON_H + (n - 1) * RIBBON_SUB_GAP;
}

function visiblePeople() {
  const q = state.query.trim().toLowerCase();
  return state.data.people
    .filter((p) => state.groups.has(p.group))
    .slice()
    .sort((a, b) => a.birth - b.birth || a.name.localeCompare(b.name))
    .map((p) => ({
      ...p,
      faded: (q && !p.name.toLowerCase().includes(q) &&
              !p.works.some((w) => w.title.toLowerCase().includes(q))) ||
             (state.focus && state.focus !== p.name),
    }));
}

/* ---------- render ---------- */
function render() {
  const P = palette();
  const people = visiblePeople();
  chart.replaceChildren();
  if (!people.length) {
    chart.setAttribute('width', 400); chart.setAttribute('height', 80);
    chart.append(node('text', { x: 8, y: 40, fill: P.muted, 'font-family': SANS, 'font-size': 14 },
      'No writers match the current filters.'));
    return;
  }

  /* domain */
  const maxWork = Math.max(...people.flatMap((p) => p.works.map((w) => w.year)), 0);
  let lo = Math.min(...people.map((p) => p.birth)) - 8;
  let hi = Math.max(...people.map((p) => p.death), maxWork) + 8;
  if (state.fullReigns) {
    for (const r of ribbons()) {
      lo = Math.min(lo, ...r.segments.map((s) => s.start));
      hi = Math.max(hi, ...r.segments.map((s) => s.end));
    }
  }
  const minY = Math.floor(lo / 10) * 10, maxY = Math.ceil(hi / 10) * 10;
  const span = maxY - minY;

  const avail = Math.max(360, el('scroller').clientWidth - M.left - M.right);
  const pxPerYear = (avail / span) * state.zoom;
  const innerW = span * pxPerYear;
  const x = (yr) => M.left + (yr - minY) * pxPerYear;

  /* annotations (eras + moments) occupy stacked label lanes above everything */
  const annos = [];
  for (const e of state.data.eras) {
    const x0 = x(e.start), x1 = x(e.end), lw = e.label.length * CH_SANS;
    const wide = (x1 - x0) >= lw;
    annos.push({
      type: 'era', label: e.label, ex0: x0, ex1: x1, wide,
      tx: wide ? (x0 + x1) / 2 : x0, x0, x1: wide ? x1 : x0 + lw + 12,
    });
  }
  for (const m of state.data.moments) {
    const mx = x(m.year);
    annos.push({
      type: 'moment', label: `${m.year}  ${m.label}`, year: m.year,
      x0: mx, x1: mx + (m.label.length + 6) * CH_SANS,
    });
  }
  const laneCount = allocateLanes(annos);

  const rib = ribbons();
  const ribBlock = rib.reduce((t, r) => t + ribbonHeight(r) + RIBBON_GAP, 0);
  const top = 16 + laneCount * LANE_H + 10 + ribBlock;
  const ribTop = top - ribBlock;

  const rows = people.length;
  const plotH = rows * ROW_H;
  const W = Math.round(innerW + M.left + M.right);
  const H = top + plotH + M.bottom;

  chart.setAttribute('width', W);
  chart.setAttribute('height', H);
  chart.setAttribute('viewBox', `0 0 ${W} ${H}`);
  chart.append(node('rect', { x: 0, y: 0, width: W, height: H, fill: P.surface }));

  /* hatch fills for textured categories */
  const defs = node('defs');
  for (const g of state.data.groups) {
    if (g.texture !== 'hatch') continue;
    const pat = node('pattern', {
      id: `hatch-${g.id}`, width: 5, height: 5,
      patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)',
    });
    pat.append(node('rect', { width: 5, height: 5, fill: groupColour(P, g.id) }));
    pat.append(node('rect', { width: 2, height: 5, fill: P.surface, opacity: 0.5 }));
    defs.append(pat);
  }
  chart.append(defs);

  /* era bands behind the plot */
  for (const e of state.data.eras) {
    const x0 = x(e.start), x1 = x(e.end);
    chart.append(node('rect', { x: x0, y: top, width: Math.max(1, x1 - x0), height: plotH, fill: P.band }));
    for (const bx of [x0, x1]) {
      chart.append(node('line', { x1: bx, x2: bx, y1: top, y2: top + plotH, stroke: P.rule, 'stroke-width': 1 }));
    }
  }

  /* moment lines run through the ribbons as well as the plot */
  for (const m of state.data.moments) {
    const mx = x(m.year);
    chart.append(node('line', {
      x1: mx, x2: mx, y1: ribTop, y2: top + plotH,
      stroke: P.muted, 'stroke-width': 1, 'stroke-dasharray': '2 4', opacity: 0.55,
    }));
  }

  /* annotation labels */
  for (const a of annos) {
    const y = ribTop - 12 - a.lane * LANE_H;
    if (a.type === 'era') {
      chart.append(node('path', {
        d: `M${a.ex0} ${y + 2} L${a.ex0} ${y + 7} L${a.ex1} ${y + 7} L${a.ex1} ${y + 2}`,
        fill: 'none', stroke: P.muted, 'stroke-width': 1, opacity: 0.55,
      }));
    }
    chart.append(node('text', {
      x: a.type === 'moment' ? a.x0 + 5 : a.tx, y, fill: P.muted,
      'text-anchor': a.type === 'era' && a.wide ? 'middle' : 'start',
      'font-family': SANS, 'font-size': 11, 'letter-spacing': '0.02em',
    }, a.label));
  }

  /* reign ribbons */
  let ry = ribTop;
  for (const r of rib) {
    const rh = ribbonHeight(r);
    chart.append(node('text', {
      x: M.left - 14, y: ry + rh / 2, fill: P.muted, 'text-anchor': 'end',
      'dominant-baseline': 'central', 'font-family': SANS, 'font-size': 11,
    }, r.label));

    const tick = {}, labels = [];
    r.segments.forEach((s) => {
      const s0 = Math.max(s.start, minY), s1 = Math.min(s.end, maxY);
      if (s1 <= s0) return;
      const lane = s.lane || 0;
      const sx = x(s0), sw = Math.max(1, x(s1) - sx);
      const sy = ry + lane * (RIBBON_H + RIBBON_SUB_GAP);
      tick[lane] = (tick[lane] || 0) + 1;
      const fill = s.accent ? P.ribbonAccent : (tick[lane] % 2 ? P.ribbonA : P.ribbonB);
      const seg = node('rect', {
        x: sx + 0.5, y: sy, width: Math.max(1, sw - 1), height: RIBBON_H,
        rx: 2, ry: 2, fill, style: 'cursor:pointer',
      });
      const years = s.start === s.end ? `${s.start}` : `${s.start}–${s.end}`;
      attachTip(seg, `<div class="tt-name">${esc(s.label)}</div>` +
        `<div class="tt-meta">${years} · ${Math.max(1, s.end - s.start)} years · ${esc(r.label)}</div>` +
        (s.note ? `<div style="margin-top:6px">${esc(s.note)}</div>` : ''));
      chart.append(seg);

      const full = s.label.length * CH_SANS, short = (s.short || s.label).length * CH_SANS;
      const label = sw > full + 10 ? s.label : (sw > short + 8 ? (s.short || s.label) : null);
      if (label) {
        labels.push(node('text', {
          x: sx + sw / 2, y: sy + RIBBON_H / 2, fill: P.text, 'text-anchor': 'middle',
          'dominant-baseline': 'central', 'font-family': SANS, 'font-size': 11,
          'pointer-events': 'none', opacity: 0.85,
        }, label));
      } else if (lane > 0 || s.accent) {
        labels.push(node('text', {
          x: sx + sw + 6, y: sy + RIBBON_H / 2, fill: P.muted, 'text-anchor': 'start',
          'dominant-baseline': 'central', 'font-family': SANS, 'font-size': 11,
          'pointer-events': 'none',
        }, s.short || s.label));
      }
    });
    labels.forEach((n) => chart.append(n));
    ry += rh + RIBBON_GAP;
  }

  /* decade grid + axis */
  const stepYears = pxPerYear * 10 < 34 ? (pxPerYear * 20 < 34 ? 50 : 20) : 10;
  for (let yr = Math.ceil(minY / stepYears) * stepYears; yr <= maxY; yr += stepYears) {
    const gx = x(yr);
    const major = yr % 50 === 0;
    chart.append(node('line', {
      x1: gx, x2: gx, y1: top, y2: top + plotH,
      stroke: major ? P.rule : P.grid, 'stroke-width': 1,
    }));
    chart.append(node('text', {
      x: gx, y: top + plotH + 20, fill: major ? P.text : P.muted,
      'font-family': SANS, 'font-size': major ? 12 : 11,
      'font-weight': major ? 600 : 400, 'text-anchor': 'middle',
    }, yr));
  }
  chart.append(node('line', {
    x1: M.left, x2: M.left + innerW, y1: top + plotH, y2: top + plotH,
    stroke: P.rule, 'stroke-width': 1,
  }));

  /* writer rows */
  people.forEach((p, i) => {
    const yTop = top + i * ROW_H + (ROW_H - BAR_H) / 2;
    const yMid = yTop + BAR_H / 2;
    const gdef = groupDef(p.group);
    const colour = groupColour(P, p.group);
    const barFill = gdef.texture === 'hatch' ? `url(#hatch-${p.group})` : colour;
    const g = node('g', p.faded ? { class: 'dim' } : {});

    g.append(node('text', {
      x: M.left - 14, y: yMid, fill: P.text, 'text-anchor': 'end',
      'dominant-baseline': 'central', 'font-family': SERIF, 'font-size': 14,
    }, p.name));

    const x0 = x(p.birth), x1 = x(p.death);
    const bar = node('rect', {
      x: x0, y: yTop, width: Math.max(2, x1 - x0), height: BAR_H,
      rx: BAR_R, ry: BAR_R, fill: barFill, class: 'bar',
    });
    const age = p.death - p.birth;
    const groupLabel = (state.data.groups.find((gr) => gr.id === p.group) || {}).label || '';
    const worksHtml = p.works.map((w) =>
      `<li>${esc(w.title)} <em>(${w.year}${w.posthumous ? ', posth.' : ''})</em></li>`).join('');
    attachTip(bar, `<div class="tt-name">${esc(p.name)}</div>` +
      `<div class="tt-meta">${p.birth}–${p.death} · ${age} years · ${esc(groupLabel)}</div>` +
      (worksHtml ? `<ul>${worksHtml}</ul>` : ''));
    bar.addEventListener('click', () => {
      state.focus = state.focus === p.name ? null : p.name;
      render();
    });
    g.append(bar);

    /* keep the date label clear of any marker sitting just past the bar */
    let labelX = x1 + 8;
    if (state.showWorks) {
      for (const w of p.works) {
        const wx = x(w.year);
        if (wx > x1 && wx - x1 < 64) labelX = Math.max(labelX, wx + 11);
      }
    }
    g.append(node('text', {
      x: labelX, y: yMid, fill: P.muted, 'dominant-baseline': 'central',
      'font-family': SANS, 'font-size': 11,
    }, `${p.birth}–${p.death}`));

    if (state.showWorks) {
      for (const w of p.works) {
        const inside = w.year >= p.birth && w.year <= p.death && !w.posthumous;
        const cx = x(w.year), r = gdef.marker === 'diamond' ? 4.4 : 3.6;
        const shape = gdef.marker === 'diamond'
          ? node('path', { d: `M${cx} ${yMid - r}L${cx + r} ${yMid}L${cx} ${yMid + r}L${cx - r} ${yMid}Z` })
          : node('circle', { cx, cy: yMid, r });
        const dot = shape;
        for (const [k, v] of Object.entries({
          fill: P.surface, stroke: inside ? 'none' : colour,
          'stroke-width': inside ? 0 : 1.6, style: 'cursor:pointer',
        })) dot.setAttribute(k, v);
        attachTip(dot, `<div class="tt-name">${esc(w.title)}</div>` +
          `<div class="tt-meta">${w.year} · ${esc(p.name)}${w.posthumous ? ' · published posthumously' : ''}</div>`);
        g.append(dot);
      }
    }
    chart.append(g);
  });
}

/* ---------- table view ---------- */
function renderTable() {
  const body = el('tableBody');
  body.replaceChildren();
  for (const p of visiblePeople()) {
    const tr = document.createElement('tr');
    const label = (state.data.groups.find((g) => g.id === p.group) || {}).label || '';
    tr.innerHTML = `<td>${esc(p.name)}</td><td>${p.birth}–${p.death}</td><td>${p.death - p.birth}</td>` +
      `<td>${esc(label)}</td><td>${p.works.map((w) => `${esc(w.title)} (${w.year})`).join('; ')}</td>`;
    body.append(tr);
  }
  const rbody = el('reignBody');
  rbody.replaceChildren();
  for (const r of (state.data.ribbons || [])) {
    for (const s of r.segments) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${esc(s.label)}</td>` +
        `<td>${s.start === s.end ? s.start : `${s.start}–${s.end}`}</td>` +
        `<td>${esc(r.label)}</td><td>${esc(s.note || '')}</td>`;
      rbody.append(tr);
    }
  }
}

/* ---------- export ---------- */
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function serialise() {
  const clone = chart.cloneNode(true);
  clone.setAttribute('xmlns', SVGNS);
  clone.querySelectorAll('.dim').forEach((n) => n.setAttribute('opacity', '0.18'));
  return new XMLSerializer().serializeToString(clone);
}
function exportSVG() {
  download(new Blob([serialise()], { type: 'image/svg+xml' }), 'literary-lifespans.svg');
}
function exportPNG() {
  const scale = 2;
  const w = +chart.getAttribute('width'), h = +chart.getAttribute('height');
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = w * scale; c.height = h * scale;
    const ctx = c.getContext('2d');
    ctx.fillStyle = palette().surface;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => download(b, 'literary-lifespans.png'), 'image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialise());
}

/* ---------- controls ---------- */
function buildFilters() {
  const box = el('filters');
  box.replaceChildren();
  for (const g of state.data.groups) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.setAttribute('aria-pressed', 'true');
    const hatch = g.texture === 'hatch'
      ? 'background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.6) 0 1.5px,transparent 1.5px 3.5px);'
      : '';
    b.innerHTML = `<span class="dot" style="background-color:var(--series-${g.colour || g.id});${hatch}"></span>` +
      esc(g.short || g.label);
    b.title = g.label;
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', String(!on));
      on ? state.groups.delete(g.id) : state.groups.add(g.id);
      refresh();
    });
    box.append(b);
  }
}
function refresh() { render(); renderTable(); }

function toggle(id, key) {
  el(id).onclick = (e) => {
    state[key] = !state[key];
    e.target.setAttribute('aria-pressed', String(state[key]));
    render();
  };
}

function wire() {
  el('zoomIn').onclick = () => { state.zoom = Math.min(8, state.zoom * 1.4); render(); };
  el('zoomOut').onclick = () => { state.zoom = Math.max(1, state.zoom / 1.4); render(); };
  el('zoomReset').onclick = () => { state.zoom = 1; state.focus = null; render(); };
  el('search').oninput = (e) => { state.query = e.target.value; refresh(); };
  toggle('worksBtn', 'showWorks');
  toggle('reignsBtn', 'showReigns');
  toggle('fullBtn', 'fullReigns');
  el('tableBtn').onclick = (e) => {
    const on = el('tableView').hidden;
    el('tableView').hidden = !on;
    e.target.setAttribute('aria-pressed', String(on));
  };
  el('themeBtn').onclick = (e) => {
    const dark = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
    e.target.textContent = dark ? 'Dark' : 'Light';
    render();
  };
  el('svgBtn').onclick = exportSVG;
  el('pngBtn').onclick = exportPNG;
  let t;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 120); });
  if (matchMedia('(prefers-color-scheme: dark)').matches) el('themeBtn').click();
}

async function boot() {
  let data = window.TIMELINE_DATA;
  if (!data) {
    try { data = await (await fetch('data.json')).json(); }
    catch { document.body.innerHTML = '<p style="padding:40px;font-family:sans-serif">Could not load <code>data.json</code>. Serve this folder over HTTP (e.g. <code>python3 -m http.server</code>) rather than opening the file directly.</p>'; return; }
  }
  state.data = data;
  state.groups = new Set(data.groups.map((g) => g.id));
  el('title').textContent = data.title;
  el('subtitle').textContent = data.subtitle || '';
  if (data.home && data.home.url) {
    const home = el('home');
    home.href = data.home.url;
    home.textContent = `\u2190 ${data.home.label || 'Home'}`;
    home.hidden = false;
  }
  document.title = data.title;
  buildFilters();
  wire();
  refresh();
}
boot();
