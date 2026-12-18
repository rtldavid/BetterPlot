// ---------- rendering (shared by the live canvas and export) ----------
function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function text(parent, x, y, str, attrs) {
  const t = el('text', Object.assign({ x, y, 'font-family': FONT, 'font-size': 11 }, attrs), parent);
  t.textContent = str;
  return t;
}

function renderGrid(layer, th, size, on) {
  layer.innerHTML = '';
  if (!on) return;
  const defs = el('defs', {}, layer);
  const pat = el('pattern', { id: 'gridPat', width: size, height: size, patternUnits: 'userSpaceOnUse' }, defs);
  el('path', { d: 'M ' + size + ' 0 V ' + size + ' M 0 ' + size + ' H ' + size, fill: 'none', stroke: th.grid, 'stroke-width': 1 }, pat);
  el('rect', { x: -40000, y: -40000, width: 80000, height: 80000, fill: 'url(#gridPat)', 'pointer-events': 'none' }, layer);
}

function renderShapes(layer, th, live) {
  layer.innerHTML = '';
  for (const s of state.shapes) {
    const g = el('g', { 'data-shape': s.id }, layer);
    const stroke = colorOf(s.stroke, th), w = s.width || 1.5, da = dashArray(s.dash, w);
    const fill = (!s.fill || s.fill === 'none') ? 'none' : (s.fill === 'auto' ? th.panel : s.fill);
    if (s.kind === 'rect') el('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: 3, fill, stroke, 'stroke-width': w, 'stroke-dasharray': da }, g);
    else if (s.kind === 'ellipse') el('ellipse', { cx: s.x + s.w / 2, cy: s.y + s.h / 2, rx: s.w / 2, ry: s.h / 2, fill, stroke, 'stroke-width': w, 'stroke-dasharray': da }, g);
    else if (s.kind === 'line') {
      el('path', { d: 'M' + s.x + ' ' + s.y + 'L' + s.x2 + ' ' + s.y2, fill: 'none', stroke, 'stroke-width': w, 'stroke-dasharray': da, 'stroke-linecap': 'round' }, g);
      if (s.arrow) arrowHead(g, { x: s.x, y: s.y }, { x: s.x2, y: s.y2 }, stroke, w);
      if (s.conductors > 0) { const dx = s.x2 - s.x, dy = s.y2 - s.y, len = Math.hypot(dx, dy) || 1; conductorTicks(g, { x: (s.x + s.x2) / 2, y: (s.y + s.y2) / 2 }, dx / len, dy / len, s.conductors, stroke, w); }
      if (live) el('path', { d: 'M' + s.x + ' ' + s.y + 'L' + s.x2 + ' ' + s.y2, fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(12, w + 8) }, g);
    } else if (s.kind === 'text') {
      const fs = s.fontSize || 13;
      if (fill !== 'none') el('rect', { x: s.x, y: s.y, width: s.w, height: s.h, fill, stroke: 'none' }, g);
      const lines = String(s.text || '').split('\n');
      const anchor = s.align === 'center' ? 'middle' : (s.align === 'right' ? 'end' : 'start');
      const tx = s.align === 'center' ? s.x + s.w / 2 : (s.align === 'right' ? s.x + s.w - 5 : s.x + 5);
      const t = el('text', { x: tx, y: s.y + 4 + fs, 'font-family': FONT, 'font-size': fs, fill: stroke, 'text-anchor': anchor, 'font-weight': s.bold ? 600 : 400 }, g);
      lines.forEach((ln, i) => { const ts = el('tspan', { x: tx, dy: i ? fs * 1.3 : 0 }, t); ts.textContent = ln || ' '; });
      if (live) el('rect', { x: s.x, y: s.y, width: s.w, height: s.h, fill: 'transparent', stroke: 'none' }, g);
    }
  }
}

// Conductor ticks, the way electrical plans mark a cable run: one slanted tick across the wire per conductor.
function conductorTicks(parent, p, ux, uy, n, color, w) {
  n = clamp(Math.round(n || 0), 0, 12);
  if (!n) return;
  const gap = 5, half = 6;
  // slant the ticks a little toward the direction of travel
  let tx = -uy + 0.45 * ux, ty = ux + 0.45 * uy; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
  let d = '';
  for (let k = 0; k < n; k++) {
    const o = (k - (n - 1) / 2) * gap, cx = p.x + ux * o, cy = p.y + uy * o;
    d += 'M' + (cx - tx * half).toFixed(2) + ' ' + (cy - ty * half).toFixed(2) + 'L' + (cx + tx * half).toFixed(2) + ' ' + (cy + ty * half).toFixed(2);
  }
  el('path', { d, stroke: color, 'stroke-width': Math.max(1.5, Math.min(w, 2.5)), fill: 'none', 'stroke-linecap': 'round' }, parent);
}

function arrowHead(parent, from, to, color, w) {
  const L = 5 + w * 1.6, W = 3 + w;
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const bx = to.x - ux * L, by = to.y - uy * L;
  const p = [[to.x, to.y], [bx + uy * W, by - ux * W], [bx - uy * W, by + ux * W]].map(q => q.join(',')).join(' ');
  el('polygon', { points: p, fill: color, stroke: 'none' }, parent);
}

function renderEdges(layer, th, live) {
  layer.innerHTML = '';
  for (const e of state.edges) {
    const r = routes.get(e.id);
    if (!r) continue;
    const g = el('g', { 'data-edge': e.id }, layer);
    const color = colorOf(e.stroke, th), w = e.width || 2, da = dashArray(e.dash, w);
    const common = { fill: 'none', stroke: color, 'stroke-width': w, 'stroke-dasharray': da, 'stroke-linejoin': 'round', 'stroke-linecap': 'butt' };
    for (const side of [r.A, r.B]) if (!side.single) el('path', { d: 'M' + side.collector.x + ' ' + side.collector.y0 + 'V' + side.collector.y1, ...common }, g);
    for (const br of r.branches) el('path', { d: pathD(br), ...common }, g);
    el('path', { d: pathD(r.trunk), ...common }, g);
    // arrowheads at destination ports
    if (r.B.single) { const n = r.trunk.length; arrowHead(g, r.trunk[n - 2], r.trunk[n - 1], color, w); }
    else for (const p of r.B.ports) arrowHead(g, { x: p.x + r.B.inward.x * -10, y: p.y + r.B.inward.y * -10 }, p, color, w);
    // unassigned fan-out slots: the far end of a bundle that still needs a home
    for (const [key, side] of [['a', r.A], ['b', r.B]]) {
      if (!side.stubs || !side.stubs.length) continue;
      const hi = live ? th.warn : color;
      const yFrom = side.stubs[0].y - PITCH, yTo = side.stubs[side.stubs.length - 1].y;
      el('path', { d: 'M' + side.collector.x + ' ' + yFrom + 'V' + yTo, fill: 'none', stroke: hi, 'stroke-width': w + (live ? 1 : 0), 'stroke-dasharray': '3 3' }, g);
      for (const st of side.stubs) {
        if (live) {
          const ring = el('circle', { cx: st.x, cy: st.y, r: 9, fill: 'none', stroke: th.warn, 'stroke-width': 2, 'pointer-events': 'none' }, g);
          if (!window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            el('animate', { attributeName: 'r', values: '6;14;6', dur: '1.2s', repeatCount: 'indefinite' }, ring);
            el('animate', { attributeName: 'opacity', values: '1;0.1;1', dur: '1.2s', repeatCount: 'indefinite' }, ring);
          }
        }
        el('circle', { cx: st.x, cy: st.y, r: live ? 5.5 : 3.5, fill: live ? th.warn : 'none', stroke: hi, 'stroke-width': 1.5, 'data-pend': e.id + '|' + key + '|' + st.ref, style: live ? 'cursor:crosshair' : null }, g);
      }
    }
    // multi-signal slash
    const m = polyMid(r.trunk);
    if (e.count > 1) {
      const s = 6;
      el('path', { d: m.horiz ? 'M' + (m.x - s * .7) + ' ' + (m.y + s) + 'L' + (m.x + s * .7) + ' ' + (m.y - s)
                               : 'M' + (m.x - s) + ' ' + (m.y + s * .7) + 'L' + (m.x + s) + ' ' + (m.y - s * .7),
        stroke: color, 'stroke-width': Math.max(1.5, w), fill: 'none' }, g);
      text(g, m.horiz ? m.x + 8 : m.x + 9, m.horiz ? m.y - 6 : m.y + 4, String(e.count), { fill: th.text, 'font-size': 10, 'font-weight': 600 });
    }
    // conductor ticks (electrical wire runs)
    if (e.conductors > 0) { const c = conductorSpot(r.trunk, m, e.count > 1 ? 18 + e.conductors * 2.5 : 0); conductorTicks(g, c, c.ux, c.uy, e.conductors, color, w); }
    if (e.label) text(g, m.horiz ? m.x : m.x + 9, m.horiz ? m.y - (e.count > 1 ? 16 : 6) : m.y - 8, e.label, { fill: th.dim, 'font-size': 10.5, 'text-anchor': m.horiz ? 'middle' : 'start' });
    if (live) {
      const hit = { fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(12, w + 8) };
      // one hit path per trunk segment so bends can be dragged
      for (let i = 1; i < r.trunk.length; i++) {
        const a = r.trunk[i - 1], b = r.trunk[i], horiz = Math.abs(a.y - b.y) < 0.5;
        el('path', { d: 'M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y, ...hit, 'data-seg': i - 1, style: 'cursor:' + (horiz ? 'ns-resize' : 'ew-resize') }, g);
      }
      for (const br of r.branches) el('path', { d: pathD(br), ...hit }, g);
    }
  }
}

function renderNodes(layer, th, live) {
  layer.innerHTML = '';
  for (const n of state.nodes) {
    const L = nodeLayout(n);
    const g = el('g', { 'data-node': n.id }, layer);
    el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 6, fill: th.panel, stroke: th.line2, 'stroke-width': 1 }, g);
    el('path', { d: 'M' + (n.x + 1) + ' ' + (n.y + HEAD) + 'H' + (n.x + n.w - 1), stroke: th.line, 'stroke-width': 1 }, g);
    text(g, n.x + n.w / 2, n.y + 17, n.name, { fill: th.text, 'font-size': 12, 'font-weight': 600, 'text-anchor': 'middle' });
    const iconTop = n.y + HEAD + (L.top ? TB : 0), iconBottom = n.y + n.h - (L.bottom ? TB : 0);
    const ig = el('g', { transform: 'translate(' + (n.x + n.w / 2 - 20) + ' ' + (iconTop + (iconBottom - iconTop - 40) / 2) + ')',
      fill: 'none', stroke: th.dim, 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    ig.innerHTML = ICONS[TYPES[n.type].icon];
    ['in', 'out'].forEach(io => {
      const list = io === 'in' ? n.inputs : n.outputs;
      list.forEach((p, i) => {
        const pos = portPos(n, io, i), side = pos.side;
        const hot = live && ui.hoverPort === p.id;
        el('circle', { cx: pos.x, cy: pos.y, r: hot ? 6 : 4, fill: hot ? th.accent : th.panel2, stroke: hot ? th.accent : th.dim, 'stroke-width': 1.2, 'data-port': p.id, 'data-side': io }, g);
        // connector label, inside the icon
        if (side === 'left') text(g, pos.x + 10, pos.y + 3.5, p.label, { fill: th.text, 'font-size': 10, 'text-anchor': 'start' });
        else if (side === 'right') text(g, pos.x - 10, pos.y + 3.5, p.label, { fill: th.text, 'font-size': 10, 'text-anchor': 'end' });
        else if (side === 'top') text(g, pos.x, pos.y + HEAD + 12, p.label, { fill: th.text, 'font-size': 10, 'text-anchor': 'middle' });
        else text(g, pos.x, pos.y - 7, p.label, { fill: th.text, 'font-size': 10, 'text-anchor': 'middle' });
        // signal label, outside the icon
        if (p.sig) {
          let lx, ly, anchor;
          if (side === 'left') { lx = pos.x - 7; ly = pos.y - 5; anchor = 'end'; }
          else if (side === 'right') { lx = pos.x + 7; ly = pos.y - 5; anchor = 'start'; }
          else if (side === 'top') { lx = pos.x + 7; ly = pos.y - 8; anchor = 'start'; }
          else { lx = pos.x + 7; ly = pos.y + 15; anchor = 'start'; }
          text(g, lx, ly, p.sig, { fill: th.dim, 'font-size': 10, 'text-anchor': anchor, 'data-siglabel': p.id });
        }
        if (live) el('circle', { cx: pos.x, cy: pos.y, r: 9, fill: 'transparent', 'data-port': p.id, 'data-side': io }, g);
      });
    });
  }
}

function renderOverlay(layer, th) {
  layer.innerHTML = '';
  for (const id of ui.sel) {
    const n = nodeById(id);
    if (n) { el('rect', { x: n.x - 3, y: n.y - 3, width: n.w + 6, height: n.h + 6, rx: 8, fill: 'none', stroke: th.accent, 'stroke-width': 1.5, 'stroke-dasharray': '4 3', 'pointer-events': 'none' }, layer); continue; }
    const e = edgeById(id);
    if (e) {
      const r = routes.get(e.id); if (!r) continue;
      el('path', { d: pathD(r.trunk), fill: 'none', stroke: th.accent, 'stroke-width': (e.width || 2) + 5, opacity: .35, 'pointer-events': 'none', 'stroke-linejoin': 'round' }, layer);
      for (const br of r.branches) el('path', { d: pathD(br), fill: 'none', stroke: th.accent, 'stroke-width': (e.width || 2) + 5, opacity: .35, 'pointer-events': 'none' }, layer);
      continue;
    }
    const s = shapeById(id);
    if (s) {
      const H = 7 / ui.view.z;
      const handle = (x, y, name) => el('rect', { x: x - H / 2, y: y - H / 2, width: H, height: H, fill: th.panel2, stroke: th.accent, 'stroke-width': 1.2 / ui.view.z, 'data-handle': name, 'data-shape': s.id, style: 'cursor:pointer' }, layer);
      if (s.kind === 'line') { handle(s.x, s.y, 'p1'); handle(s.x2, s.y2, 'p2'); }
      else {
        el('rect', { x: s.x - 2, y: s.y - 2, width: s.w + 4, height: s.h + 4, fill: 'none', stroke: th.accent, 'stroke-width': 1, 'stroke-dasharray': '4 3', 'pointer-events': 'none' }, layer);
        handle(s.x, s.y, 'nw'); handle(s.x + s.w, s.y, 'ne'); handle(s.x, s.y + s.h, 'sw'); handle(s.x + s.w, s.y + s.h, 'se');
      }
    }
  }
}

function renderAll(container, th, live, showGrid) {
  renderGrid(container.querySelector('.lGrid'), th, state.grid, showGrid);
  renderShapes(container.querySelector('.lShapes'), th, live);
  renderEdges(container.querySelector('.lEdges'), th, live);
  renderNodes(container.querySelector('.lNodes'), th, live);
}

function contentBounds() {
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const add = (x, y, w, h) => { minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x + w); maxy = Math.max(maxy, y + h); };
  for (const n of state.nodes) {
    const ext = io => Math.max(0, ...(io === 'in' ? n.inputs : n.outputs).map(p => labelExt(p, portSide(n, io))));
    const L = nodeLayout(n);
    const left = 12 + (L.inS === 'left' ? ext('in') : 0) + (L.outS === 'left' ? ext('out') : 0), right = 12 + (L.inS === 'right' ? ext('in') : 0) + (L.outS === 'right' ? ext('out') : 0);
    add(n.x - left, n.y - (L.top ? 24 : 6), n.w + left + right, n.h + (L.top ? 24 : 6) + (L.bottom ? 24 : 6));
  }
  for (const s of state.shapes) { const b = shapeBox(s); add(b.x, b.y, b.w, b.h); }
  for (const r of routes.values()) { for (const p of r.trunk) add(p.x, p.y - 14, 0, 14); for (const side of [r.A, r.B]) if (side.stubs) for (const st of side.stubs) add(st.x - 40, st.y - 4, 80, 24); }
  if (minx === Infinity) return { x: 0, y: 0, w: 400, h: 300 };
  return { x: minx, y: miny, w: maxx - minx, h: maxy - miny };
}
