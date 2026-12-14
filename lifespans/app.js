/* Literary Lifespans — a dependency-free timeline.
   Data lives in data.json; this file only draws it. */

const SVGNS = 'http://www.w3.org/2000/svg';
const M = { right: 88, bottom: 44, left: 214 };
const ROW_H = 30, BAR_H = 18, BAR_R = 4;
const RIBBON_H = 18, RIBBON_SUB_GAP = 2, RIBBON_GAP = 9;
const LANE_H = 17;

const state = {
  data: null,
  groups: new Set(),
  disciplines: new Set(),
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

function isDark() {
  const t = document.documentElement.getAttribute('data-theme');
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

function palette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, f) => cs.getPropertyValue(n).trim() || f;
  const dark = isDark();
  return {
    surface: v('--surface', '#F8F9F6'),
    band: dark ? '#222B36' : '#E7ECE7',
    ribbonA: dark ? '#1F2732' : '#EDF0EC',
    ribbonB: dark ? '#2A3440' : '#DFE5E0',
    ribbonAccent: v('--accent-soft', '#EADCE5'),
    rule: v('--rule', '#CAD1CB'),
    text: v('--ink', '#1B2430'),
    muted: v('--muted', '#5A6570'),
    grid: dark ? '#232C37' : '#E6EAE6',
    accent: v('--accent', '#6A2C5B'),
    group: {
      russian: v('--series-russian'),
      british: v('--series-british'),
      elsewhere: v('--series-elsewhere'),
    },
  };
}

function node(name, attrs = {}, text) {
  const n = document.createElementNS(SVGNS, name);
  for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, val);
  if (text !== undefined) n.textContent = text;
  return n;
}

const SANS = "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif";
const SERIF = SANS;
const DATA = "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
const CH_SANS = 5.9;    /* Figtree advance at 11px */
const CH_DATA = 6.65;   /* Plex Mono advance at 11px */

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
function discDef(id) { return (state.data.disciplines || []).find((d) => d.id === id) || {}; }
function groupColour(P, id) { return P.group[id] || P.muted; }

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
    .filter((p) => state.groups.has(p.group) && state.disciplines.has(p.discipline))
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
    el('names').replaceChildren();
    el('names').style.height = '0px';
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
    const x0 = x(e.start), x1 = x(e.end);
    const years = e.start === e.end ? `${e.start}` : `${e.start}\u2013${e.end}`;
    const w = e.label.length * CH_SANS + CH_SANS + years.length * CH_DATA;
    /* Centred on the band, so a label wider than the band overhangs evenly
       and still reads as belonging to it. Clamped inside the plot. */
    const tx = Math.max(M.left + w / 2, Math.min((x0 + x1) / 2, M.left + innerW - w / 2));
    annos.push({
      type: 'era', label: e.label, years, ex0: x0, ex1: x1,
      tx, x0: tx - w / 2 - 6, x1: tx + w / 2 + 6,
    });
  }
  for (const m of state.data.moments) {
    const mx = x(m.year);
    annos.push({
      type: 'moment', label: m.label, years: `${m.year}`, year: m.year,
      x0: mx, x1: mx + 5 * CH_DATA + (m.label.length + 2) * CH_SANS,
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
  for (const d of (state.data.disciplines || [])) {
    if (d.texture !== 'hatch') continue;
    for (const g of state.data.groups) {
      const pat = node('pattern', {
        id: `hatch-${d.id}-${g.id}`, width: 5, height: 5,
        patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${d.angle || 45})`,
      });
      pat.append(node('rect', { width: 5, height: 5, fill: groupColour(P, g.id) }));
      pat.append(node('rect', { width: 2, height: 5, fill: P.surface, opacity: 0.5 }));
      defs.append(pat);
    }
  }
  chart.append(defs);

  const pinned = [];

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
      stroke: P.accent, 'stroke-width': 1, 'stroke-dasharray': '2 4', opacity: 0.6,
    }));
  }

  /* annotation labels */
  for (const a of annos) {
    const y = ribTop - 12 - a.lane * LANE_H;
    if (a.type === 'era') {
      chart.append(node('path', {
        d: `M${a.ex0} ${y + 2} L${a.ex0} ${y + 7} L${a.ex1} ${y + 7} L${a.ex1} ${y + 2}`,
        fill: 'none', stroke: P.muted, 'stroke-width': 1, opacity: 0.75,
      }));
    }
    const era = a.type === 'era';
    const label = node('text', {
      x: era ? a.tx : a.x0 + 5, y, fill: P.muted,
      'text-anchor': era ? 'middle' : 'start',
      'font-size': 11, 'letter-spacing': '0.02em',
    });
    const words = node('tspan', { 'font-family': SANS }, a.label);
    const dates = node('tspan', { 'font-family': DATA }, a.years);
    if (era) { label.append(words, document.createTextNode(' '), dates); }
    else { label.append(dates, document.createTextNode('  '), words); }
    chart.append(label);
  }

  /* reign ribbons */
  let ry = ribTop;
  for (const r of rib) {
    const rh = ribbonHeight(r);
    chart.append(node('text', {
      x: M.left - 14, y: ry + rh / 2, fill: P.muted, 'text-anchor': 'end',
      'dominant-baseline': 'central', 'font-family': SANS, 'font-size': 11,
    }, r.label));
    pinned.push({ cls: 'r', top: ry + rh / 2, text: r.label });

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
      'font-family': DATA, 'font-size': major ? 12 : 11,
      'font-weight': major ? 500 : 400, 'text-anchor': 'middle',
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
    const gdef = discDef(p.discipline);
    const colour = groupColour(P, p.group);
    const barFill = gdef.texture === 'hatch'
      ? `url(#hatch-${p.discipline}-${p.group})` : colour;
    const g = node('g', p.faded ? { class: 'dim' } : {});

    g.append(node('text', {
      x: M.left - 14, y: yMid, fill: P.text, 'text-anchor': 'end',
      'dominant-baseline': 'central', 'font-family': SANS, 'font-size': 14,
      'font-weight': 600,
    }, p.name));
    pinned.push({ cls: 'n', top: yMid, text: p.name, faded: p.faded });

    const x0 = x(p.birth), x1 = x(p.death);
    const bar = node('rect', {
      x: x0, y: yTop, width: Math.max(2, x1 - x0), height: BAR_H,
      rx: BAR_R, ry: BAR_R, fill: barFill, class: 'bar',
    });
    const age = p.death - p.birth;
    const groupLabel = `${groupDef(p.group).label || ''} ${(discDef(p.discipline).label || '').replace(/s$/, '').toLowerCase()}`.trim();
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
      'font-family': DATA, 'font-size': 11,
    }, `${p.birth}–${p.death}`));

    if (state.showWorks) {
      for (const w of p.works) {
        const inside = w.year >= p.birth && w.year <= p.death && !w.posthumous;
        const cx = x(w.year);
        const m = gdef.marker || 'circle';
        const r = m === 'circle' ? 3.6 : m === 'diamond' ? 4.4 : 3.3;
        const dot = m === 'diamond'
          ? node('path', { d: `M${cx} ${yMid - r}L${cx + r} ${yMid}L${cx} ${yMid + r}L${cx - r} ${yMid}Z` })
          : m === 'square'
            ? node('rect', { x: cx - r, y: yMid - r, width: r * 2, height: r * 2 })
            : node('circle', { cx, cy: yMid, r });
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

  const names = el('names');
  names.style.height = H + 'px';
  names.replaceChildren(...pinned.map((p) => {
    const s = document.createElement('span');
    s.className = p.cls + (p.faded ? ' faded' : '');
    s.style.top = p.top + 'px';
    s.textContent = p.text;
    return s;
  }));
}

/* ---------- table view ---------- */
function renderTable() {
  const body = el('tableBody');
  body.replaceChildren();
  for (const p of visiblePeople()) {
    const tr = document.createElement('tr');
    const label = `${groupDef(p.group).label || ''} ${(discDef(p.discipline).label || '').replace(/s$/, '').toLowerCase()}`.trim();
    tr.innerHTML = `<td>${esc(p.name)}</td><td class="num">${p.birth}–${p.death}</td><td class="num">${p.death - p.birth}</td>` +
      `<td>${esc(label)}</td><td>${p.works.map((w) => `${esc(w.title)} (${w.year})`).join('; ')}</td>`;
    body.append(tr);
  }
  const rbody = el('reignBody');
  rbody.replaceChildren();
  for (const r of (state.data.ribbons || [])) {
    for (const s of r.segments) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${esc(s.label)}</td>` +
        `<td class="num">${s.start === s.end ? s.start : `${s.start}–${s.end}`}</td>` +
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
/* An SVG rasterised through an <img> is its own document and cannot see the
   page's webfonts, so the faces are inlined into the export. If the fetch
   fails the export still works, in the fallback stack. */
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;600' +
  '&family=IBM+Plex+Mono:wght@400;500&display=swap';
let FONT_CSS;
async function fontCss() {
  if (FONT_CSS !== undefined) return FONT_CSS;
  FONT_CSS = '';
  try {
    let css = await (await fetch(FONT_URL)).text();
    const urls = [...new Set([...css.matchAll(/url\((https:\/\/[^)]+)\)/g)].map((m) => m[1]))];
    const pairs = await Promise.all(urls.map(async (u) => {
      const bytes = new Uint8Array(await (await fetch(u)).arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return [u, 'data:font/woff2;base64,' + btoa(bin)];
    }));
    for (const [u, d] of pairs) css = css.split(u).join(d);
    FONT_CSS = css;
  } catch (e) { FONT_CSS = ''; }
  return FONT_CSS;
}

function serialise(css) {
  const clone = chart.cloneNode(true);
  clone.setAttribute('xmlns', SVGNS);
  clone.querySelectorAll('.dim').forEach((n) => n.setAttribute('opacity', '0.2'));
  if (css) {
    const style = document.createElementNS(SVGNS, 'style');
    style.textContent = css;
    clone.insertBefore(style, clone.firstChild);
  }
  return new XMLSerializer().serializeToString(clone);
}

function busy(id, on) {
  const b = el(id);
  b.disabled = on;
  b.textContent = on ? 'Preparing…' : b.dataset.label;
}

async function exportSVG() {
  busy('svgBtn', true);
  const s = serialise(await fontCss());
  busy('svgBtn', false);
  download(new Blob([s], { type: 'image/svg+xml' }), 'literary-lifespans.svg');
}

async function exportPNG() {
  busy('pngBtn', true);
  const css = await fontCss();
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
    busy('pngBtn', false);
  };
  img.onerror = () => busy('pngBtn', false);
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialise(css));
}

/* ---------- controls ---------- */
function chipRow(boxId, defs, set, textured) {
  const box = el(boxId);
  box.replaceChildren();
  for (const g of defs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-sm';
    b.setAttribute('aria-pressed', String(set.has(g.id)));
    let mark;
    if (textured) {
      const angle = g.angle || 45;
      mark = g.texture === 'hatch'
        ? `<span class="swatch" style="background-color:var(--muted);background-image:repeating-linear-gradient(${angle}deg,rgba(255,255,255,.7) 0 1.5px,transparent 1.5px 3.5px)"></span>`
        : '<span class="swatch" style="background-color:var(--muted)"></span>';
    } else {
      mark = `<span class="swatch" style="background-color:var(--series-${g.id})"></span>`;
    }
    b.innerHTML = mark + esc(g.short || g.label);
    b.title = g.label;
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', String(!on));
      on ? set.delete(g.id) : set.add(g.id);
      refresh();
    });
    box.append(b);
  }
}

function buildFilters() {
  chipRow('filters', state.data.groups, state.groups, false);
  chipRow('discFilters', state.data.disciplines || [], state.disciplines, true);
}

/* The masthead stamp, in the almanac's own form */
function renderStamp() {
  const people = state.data.people;
  const counts = {};
  for (const p of people) counts[p.discipline] = (counts[p.discipline] || 0) + 1;
  const rows = (state.data.disciplines || [])
    .filter((d) => counts[d.id])
    .map((d) => [d.label, counts[d.id]]);
  rows.push(['Works listed', people.reduce((n, p) => n + p.works.length, 0)]);
  rows.push(['Span', `${Math.min(...people.map((p) => p.birth))}\u2013${Math.max(...people.map((p) => p.death))}`]);
  el('stamp').innerHTML = rows
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
}

/* Theme: shares the almanac's stored choice, so it carries between pages */
function currentTheme() {
  try { return localStorage.getItem('almanac-theme') || 'auto'; } catch (e) { return 'auto'; }
}
function setTheme(choice) {
  if (choice === 'light' || choice === 'dark') document.documentElement.setAttribute('data-theme', choice);
  else document.documentElement.removeAttribute('data-theme');
  try {
    if (choice === 'auto') localStorage.removeItem('almanac-theme');
    else localStorage.setItem('almanac-theme', choice);
  } catch (e) {}
  document.querySelectorAll('[data-theme-pick]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.themePick === choice));
  });
  render();
}

function listWords(items) {
  if (items.length <= 1) return items.join('');
  return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
}

function renderHint() {
  const hidden = (state.data.disciplines || []).filter((d) => !state.disciplines.has(d.id));
  const hint = el('hint');
  if (!hidden.length) { hint.hidden = true; return; }
  const names = hidden.map((d, i) => {
    const label = d.label.toLowerCase();
    return i === 0 ? label[0].toUpperCase() + label.slice(1) : label;
  });
  /* every label is a plural noun, so the verb stays plural; only the
     word "button" changes with the count */
  const btn = hidden.length === 1 ? 'button' : 'buttons';
  hint.innerHTML = `${esc(listWords(names))} are hidden. ` +
    `Switch them on with the <b>${hidden.map((d) => esc(d.short || d.label)).join('</b> and <b>')}</b> ` +
    `${btn} above.`;
  hint.hidden = false;
}

function refresh() { render(); renderTable(); renderHint(); }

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
  document.querySelectorAll('[data-theme-pick]').forEach((b) => {
    b.addEventListener('click', () => setTheme(b.dataset.themePick));
  });
  setTheme(currentTheme());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (currentTheme() === 'auto') render();
  });
  for (const id of ['svgBtn', 'pngBtn']) el(id).dataset.label = el(id).textContent;
  el('svgBtn').onclick = exportSVG;
  el('pngBtn').onclick = exportPNG;
  let t;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 120); });
}

async function boot() {
  let data = window.TIMELINE_DATA;
  if (!data) {
    try { data = await (await fetch('data.json')).json(); }
    catch { document.body.innerHTML = '<p style="padding:40px;font-family:sans-serif">Could not load <code>data.json</code>. Serve this folder over HTTP (e.g. <code>python3 -m http.server</code>) rather than opening the file directly.</p>'; return; }
  }
  state.data = data;
  state.groups = new Set(data.groups.map((g) => g.id));
  state.disciplines = new Set(
    (data.disciplines || []).filter((d) => d.on !== false).map((d) => d.id));
  el('title').textContent = data.title;
  el('subtitle').textContent = data.subtitle || '';
  if (data.home && data.home.url) {
    const home = el('home');
    home.href = data.home.url;
    home.textContent = `\u2190 ${data.home.label || 'Home'}`;
  }
  renderStamp();
  document.title = data.title;
  buildFilters();
  wire();
  refresh();
}
boot();
