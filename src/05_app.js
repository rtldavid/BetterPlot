// ---------- app wiring ----------
const svg = $('#svg'), world = $('#world'), overlay = world.querySelector('.lOverlay');
const propsEl = $('#props'), statusEl = $('#status'), ghost = $('#ghost');
let drag = null, rafPending = false, propsKey = '';

function theme() { return THEMES[ui.theme]; }
function applyTheme() {
  const th = theme(); const root = document.documentElement;
  for (const k in CSS_MAP) root.style.setProperty(CSS_MAP[k], th[k]);
  root.dataset.theme = ui.theme;
  $('#btnTheme').textContent = ui.theme === 'dark' ? 'Light mode' : 'Dark mode';
}
function setView() {
  world.setAttribute('transform', 'translate(' + ui.view.x + ' ' + ui.view.y + ') scale(' + ui.view.z + ')');
  $('#zoomLbl').textContent = Math.round(ui.view.z * 100) + '%';
}
function toWorld(ev) {
  const r = svg.getBoundingClientRect();
  return { x: (ev.clientX - r.left - ui.view.x) / ui.view.z, y: (ev.clientY - r.top - ui.view.y) / ui.view.z };
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 1800); }
function setStatus(s) { statusEl.textContent = s; }

function refresh(props) {
  computeRoutes();
  renderAll(world, theme(), true, state.showGrid);
  renderOverlay(overlay, theme());
  $('#btnGrid').classList.toggle('on', state.showGrid);
  $('#btnSnap').classList.toggle('on', state.snap);
  if (props) renderProps(); else syncPropsHeader();
  scheduleSave();
}
function quickRender() { // during drags: reroute + redraw without touching the props panel
  if (rafPending) return; rafPending = true;
  requestAnimationFrame(() => { rafPending = false; computeRoutes(); renderAll(world, theme(), true, state.showGrid); renderOverlay(overlay, theme()); });
}
let saveTimer = null;
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem('betterplot.doc', JSON.stringify(state)); } catch (e) {} }, 400); }

// ---------- selection helpers ----------
function select(ids, add) { if (!add) ui.sel.clear(); for (const id of ids) ui.sel.add(id); renderOverlay(overlay, theme()); renderProps(); }
function selectedEdges() { return Array.from(ui.sel).map(edgeById).filter(Boolean); }
function deleteSelection() {
  if (!ui.sel.size) return;
  pushUndo();
  const ids = ui.sel;
  const gonePorts = new Set();
  for (const n of state.nodes) if (ids.has(n.id)) { n.inputs.forEach(p => gonePorts.add(p.id)); n.outputs.forEach(p => gonePorts.add(p.id)); }
  state.nodes = state.nodes.filter(n => !ids.has(n.id));
  state.shapes = state.shapes.filter(s => !ids.has(s.id));
  state.edges = state.edges.filter(e => !ids.has(e.id));
  for (const e of state.edges) { e.a = e.a.filter(p => !gonePorts.has(p)); e.b = e.b.filter(p => !gonePorts.has(p)); }
  state.edges = state.edges.filter(e => hasReal(e.a) && hasReal(e.b));
  ui.sel.clear();
  refresh(true);
}
function duplicateSelection() {
  const nodes = state.nodes.filter(n => ui.sel.has(n.id)), shapes = state.shapes.filter(s => ui.sel.has(s.id));
  if (!nodes.length && !shapes.length) return;
  pushUndo();
  const map = new Map(); const newIds = [];
  for (const n of nodes) {
    const c = JSON.parse(JSON.stringify(n)); c.id = nid(); c.x += 40; c.y += 40;
    for (const p of c.inputs.concat(c.outputs)) { const old = p.id; p.id = nid(); map.set(old, p.id); }
    state.nodes.push(c); newIds.push(c.id);
  }
  for (const e of state.edges) {
    const ok = p => map.has(p) || isPending(p), mp = p => isPending(p) ? 'pending:' + nid() : map.get(p);
    if (e.a.every(ok) && e.b.every(ok) && hasReal(e.a) && hasReal(e.b)) {
      const c = JSON.parse(JSON.stringify(e)); c.id = nid(); c.a = e.a.map(mp); c.b = e.b.map(mp); state.edges.push(c);
    }
  }
  for (const s of shapes) { const c = JSON.parse(JSON.stringify(s)); c.id = nid(); c.x += 40; c.y += 40; if (c.kind === 'line') { c.x2 += 40; c.y2 += 40; } state.shapes.push(c); newIds.push(c.id); }
  ui.sel = new Set(newIds);
  refresh(true);
}

// ---------- edges ----------
function connectPorts(pidA, pidB) {
  const A = findPort(pidA), B = findPort(pidB);
  if (!A || !B) return false;
  if (A.side === B.side) { toast('Connect an output to an input'); return false; }
  const src = A.side === 'out' ? pidA : pidB, dst = A.side === 'out' ? pidB : pidA;
  if (state.edges.some(e => e.a.length === 1 && e.b.length === 1 && e.a[0] === src && e.b[0] === dst)) return false;
  pushUndo();
  state.edges.push({ id: nid(), a: [src], b: [dst], stroke: state.defaults.stroke, width: state.defaults.width, dash: state.defaults.dash, count: 1, label: '', conductors: state.defaults.conductors || 0 });
  return true;
}
function addPortToEdge(edge, pid) {
  const P = findPort(pid); if (!P) return false;
  const key = P.side === 'out' ? 'a' : 'b', other = key === 'a' ? 'b' : 'a';
  if (edge[key].includes(pid)) return false;
  pushUndo();
  // fill an unassigned slot on this side first, otherwise grow both sides so the fan-out stays matched
  const slot = edge[key].findIndex(isPending);
  if (slot >= 0) edge[key][slot] = pid;
  else { edge[key].push(pid); edge[other].push('pending:' + nid()); }
  edge.count = Math.max(edge.count || 1, edge.a.length, edge.b.length);
  if (edge[other].some(isPending)) toast('The other end of the bundle now has an open stub — drag it to a port');
  return true;
}
function resolvePending(edge, key, ref, pid) {
  const P = findPort(pid); if (!P) return false;
  if ((key === 'a') !== (P.side === 'out')) { toast(key === 'a' ? 'This stub needs an output port' : 'This stub needs an input port'); return false; }
  if (edge[key].includes(pid)) { toast('That port is already on this path'); return false; }
  const i = edge[key].indexOf(ref); if (i < 0) return false;
  pushUndo(); edge[key][i] = pid; return true;
}
function hoverTargets(ev) {
  const hover = document.elementFromPoint(ev.clientX, ev.clientY);
  const c = sel => (hover && hover.closest) ? hover.closest(sel) : null;
  return { port: c('[data-port]'), edge: c('[data-edge]'), pend: c('[data-pend]'), node: c('[data-node]') };
}

// ---------- tools ----------
function setTool(t) {
  ui.tool = t;
  $$('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  svg.classList.toggle('tool-pan', t === 'pan');
  svg.classList.toggle('tool-draw', ['rect', 'ellipse', 'line', 'text'].includes(t));
  const hints = { select: 'Drag from a port to connect. Drop a connection onto an existing line to bundle it.', pan: 'Drag to pan. Scroll to move, Ctrl+scroll to zoom.',
    rect: 'Drag to draw a rectangle.', ellipse: 'Drag to draw an ellipse.', line: 'Drag to draw a line.', text: 'Click or drag to place a text box.' };
  $('#hint').textContent = hints[t] || '';
}

// ---------- pointer handling on the canvas ----------
svg.addEventListener('pointerdown', ev => {
  if (ev.button !== 0 && ev.button !== 1) return;
  const t = ev.target;
  const wp = toWorld(ev);
  svg.setPointerCapture(ev.pointerId);
  if (ev.button === 1 || ui.tool === 'pan' || ui.space) { drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, ox: ui.view.x, oy: ui.view.y }; svg.classList.add('dragging'); ev.preventDefault(); return; }
  if (['rect', 'ellipse', 'line', 'text'].includes(ui.tool)) {
    drag = { kind: 'draw', start: { x: snap(wp.x), y: snap(wp.y) }, shape: null }; return;
  }
  const handle = t.closest('[data-handle]');
  if (handle) {
    const s = shapeById(handle.dataset.shape);
    drag = { kind: 'resize', shape: s, handle: handle.dataset.handle, orig: JSON.parse(JSON.stringify(s)), start: wp };
    pushUndo(); return;
  }
  const pend = t.closest('[data-pend]');
  if (pend) { const [eid, key, ref] = pend.dataset.pend.split('|'); drag = { kind: 'connect', pend: { edge: edgeById(eid), key, ref }, at: wp, cur: wp }; return; }
  const port = t.closest('[data-port]');
  if (port) {
    drag = { kind: 'connect', from: port.dataset.port, cur: wp };
    return;
  }
  const nodeEl = t.closest('[data-node]'), edgeEl = t.closest('[data-edge]'), shapeEl = t.closest('[data-shape]');
  const hitId = nodeEl ? nodeEl.dataset.node : (shapeEl ? shapeEl.dataset.shape : (edgeEl ? edgeEl.dataset.edge : null));
  if (hitId) {
    const multi = ev.shiftKey || ev.ctrlKey || ev.metaKey;
    if (multi) { if (ui.sel.has(hitId)) ui.sel.delete(hitId); else ui.sel.add(hitId); renderOverlay(overlay, theme()); renderProps(); }
    else if (!ui.sel.has(hitId)) select([hitId]);
    if (edgeEl && !nodeEl && !shapeEl) {
      const seg = t.closest('[data-seg]');
      if (seg && !multi) drag = { kind: 'bend', edge: edgeById(hitId), seg: +seg.dataset.seg, start: wp, moved: false };
      return;
    }
    const items = [];
    for (const id of ui.sel) { const n = nodeById(id); if (n) items.push({ n, x: n.x, y: n.y }); const s = shapeById(id); if (s) items.push({ s, x: s.x, y: s.y, x2: s.x2, y2: s.y2 }); }
    drag = { kind: 'move', items, start: wp, moved: false };
    return;
  }
  // empty canvas: marquee
  const addSel = ev.shiftKey || ev.ctrlKey || ev.metaKey;
  drag = { kind: 'marquee', start: wp, add: addSel };
  if (!addSel && ui.sel.size) select([]);
});

svg.addEventListener('pointermove', ev => {
  const wp = toWorld(ev);
  if (!drag) {
    const p = ev.target.closest && ev.target.closest('[data-port]');
    const pid = p ? p.dataset.port : null;
    if (pid !== ui.hoverPort) { ui.hoverPort = pid; renderNodes(world.querySelector('.lNodes'), theme(), true); }
    return;
  }
  if (drag.kind === 'pan') { ui.view.x = drag.ox + ev.clientX - drag.sx; ui.view.y = drag.oy + ev.clientY - drag.sy; setView(); return; }
  if (drag.kind === 'move') {
    const dx = wp.x - drag.start.x, dy = wp.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.moved) { drag.moved = true; pushUndo(); }
    for (const it of drag.items) {
      if (it.n) { it.n.x = snap(it.x + dx); it.n.y = snap(it.y + dy); }
      else { const nx = snap(it.x + dx), ny = snap(it.y + dy); const ddx = nx - it.s.x, ddy = ny - it.s.y; it.s.x = nx; it.s.y = ny; if (it.s.kind === 'line') { it.s.x2 += ddx; it.s.y2 += ddy; } }
    }
    quickRender(); return;
  }
  if (drag.kind === 'bend') {
    if (!drag.moved && Math.hypot(wp.x - drag.start.x, wp.y - drag.start.y) < 3) return;
    if (!drag.moved) { drag.moved = true; pushUndo(); beginBend(drag); }
    moveBend(drag, wp);
    quickRender(); return;
  }
  if (drag.kind === 'connect') {
    drag.cur = wp;
    const H = hoverTargets(ev);
    snapSideForHover(drag, H, wp);
    const pid = H.port ? H.port.dataset.port : drag.snapPid;
    if (pid !== ui.hoverPort) { ui.hoverPort = pid; renderNodes(world.querySelector('.lNodes'), theme(), true); }
    renderOverlay(overlay, theme());
    const end = H.port ? (() => { const B = findPort(pid); return portPos(B.node, B.side, B.index); })() : wp;
    let start;
    if (drag.pend) start = drag.at;
    else {
      const A = findPort(drag.from); if (!A) return;
      const a = portPos(A.node, A.side, A.index), o = SIDE_DIR[a.side];
      start = { x: a.x + DX[o] * STUB, y: a.y + DY[o] * STUB };
      el('path', { d: 'M' + a.x + ' ' + a.y + 'L' + start.x + ' ' + start.y, stroke: theme().accent, 'stroke-width': 2, 'pointer-events': 'none' }, overlay);
    }
    el('path', { d: pathD(zRoute(start, end)), fill: 'none', stroke: theme().accent, 'stroke-width': 2, 'stroke-dasharray': '5 4', 'pointer-events': 'none' }, overlay);
    if (H.edge && !drag.pend) { const r = routes.get(H.edge.dataset.edge); if (r) el('path', { d: pathD(r.trunk), fill: 'none', stroke: theme().live, 'stroke-width': 8, opacity: .5, 'pointer-events': 'none' }, overlay); }
    setStatus(H.pend && !drag.pend ? 'Release to fill this open stub' : (H.edge && !drag.pend) ? 'Release to add this port to the bundle' : (H.port ? 'Release to connect' : 'Drag to a port'));
    return;
  }
  if (drag.kind === 'marquee') {
    renderOverlay(overlay, theme());
    const x = Math.min(drag.start.x, wp.x), y = Math.min(drag.start.y, wp.y), w = Math.abs(wp.x - drag.start.x), h = Math.abs(wp.y - drag.start.y);
    drag.box = { x, y, w, h };
    el('rect', { x, y, width: w, height: h, fill: theme().soft, stroke: theme().accent, 'stroke-width': 1 / ui.view.z, 'pointer-events': 'none' }, overlay);
    return;
  }
  if (drag.kind === 'draw') {
    const sx = snap(wp.x), sy = snap(wp.y);
    if (!drag.shape) {
      if (Math.hypot(sx - drag.start.x, sy - drag.start.y) < 1) return;
      pushUndo();
      drag.shape = newShape(ui.tool, drag.start.x, drag.start.y);
      state.shapes.push(drag.shape);
    }
    const s = drag.shape;
    if (s.kind === 'line') { s.x2 = sx; s.y2 = sy; }
    else { s.x = Math.min(drag.start.x, sx); s.y = Math.min(drag.start.y, sy); s.w = Math.max(state.grid, Math.abs(sx - drag.start.x)); s.h = Math.max(state.grid, Math.abs(sy - drag.start.y)); }
    quickRender(); return;
  }
  if (drag.kind === 'resize') {
    const s = drag.shape, o = drag.orig, sx = snap(wp.x), sy = snap(wp.y);
    if (s.kind === 'line') { if (drag.handle === 'p1') { s.x = sx; s.y = sy; } else { s.x2 = sx; s.y2 = sy; } }
    else {
      let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      if (drag.handle.includes('w')) x0 = sx; if (drag.handle.includes('e')) x1 = sx;
      if (drag.handle.includes('n')) y0 = sy; if (drag.handle.includes('s')) y1 = sy;
      s.x = Math.min(x0, x1); s.y = Math.min(y0, y1); s.w = Math.max(state.grid, Math.abs(x1 - x0)); s.h = Math.max(state.grid, Math.abs(y1 - y0));
    }
    quickRender();
  }
});

svg.addEventListener('pointerup', ev => {
  if (!drag) return;
  const d = drag; drag = null;
  svg.classList.remove('dragging');
  const wp = toWorld(ev);
  if (d.kind === 'bend') {
    if (d.moved) { d.edge.route = simplify(d.edge.route); refresh(false); }
    return;
  }
  if (d.kind === 'connect') {
    const H = hoverTargets(ev);
    if (!H.port && d.snapPid) H.port = { dataset: { port: d.snapPid } };
    ui.hoverPort = null;
    let changed = false;
    if (d.pend) { if (H.port && d.pend.edge) changed = resolvePending(d.pend.edge, d.pend.key, d.pend.ref, H.port.dataset.port); }
    else if (H.pend) { const [eid, key, ref] = H.pend.dataset.pend.split('|'); const e = edgeById(eid); if (e) changed = resolvePending(e, key, ref, d.from); }
    else if (H.port && H.port.dataset.port !== d.from) { changed = connectPorts(d.from, H.port.dataset.port); if (changed) d.newEdge = state.edges[state.edges.length - 1]; }
    else if (H.edge) { const e = edgeById(H.edge.dataset.edge); if (e) changed = addPortToEdge(e, d.from); }
    setStatus('Ready');
    if (!changed && d.sideOrig) { for (const [id, o] of d.sideOrig) { const n = nodeById(id); if (n) { n.sides = o; sizeNode(n); } } }
    if (changed && d.newEdge) nudgeToAlign(d.newEdge);
    if (changed) refresh(true); else { computeRoutes(); renderAll(world, theme(), true, state.showGrid); renderOverlay(overlay, theme()); }
    return;
  }
  if (d.kind === 'move') { if (d.moved) refresh(false); return; }
  if (d.kind === 'marquee') {
    if (d.box && (d.box.w > 2 || d.box.h > 2)) {
      const b = d.box; const inside = (x, y, w, h) => x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y;
      const ids = [];
      for (const n of state.nodes) if (inside(n.x, n.y, n.w, n.h)) ids.push(n.id);
      for (const s of state.shapes) { const sb = shapeBox(s); if (inside(sb.x, sb.y, sb.w, sb.h)) ids.push(s.id); }
      for (const e of state.edges) { const r = routes.get(e.id); if (r && r.trunk.every(p => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h)) ids.push(e.id); }
      select(ids, d.add);
    } else renderOverlay(overlay, theme());
    return;
  }
  if (d.kind === 'draw') {
    let s = d.shape;
    if (!s) {
      if (ui.tool !== 'text') { setTool('select'); return; }
      pushUndo(); s = newShape('text', d.start.x, d.start.y); state.shapes.push(s);
    }
    setTool('select');
    ui.sel = new Set([s.id]);
    refresh(true);
    if (s.kind === 'text') { const ta = propsEl.querySelector('textarea'); if (ta) { ta.focus(); ta.select(); } }
    return;
  }
  if (d.kind === 'resize') { refresh(false); }
});

svg.addEventListener('dblclick', ev => {
  const port = ev.target.closest('[data-port]');
  if (port) {
    const P = findPort(port.dataset.port); if (!P) return;
    const v = prompt('Signal label for ' + P.node.name + ' · ' + P.port.label, P.port.sig || '');
    if (v === null) return;
    pushUndo(); P.port.sig = v.trim(); refresh(true); return;
  }
  const nodeEl = ev.target.closest('[data-node]');
  if (nodeEl) { select([nodeEl.dataset.node]); const inp = propsEl.querySelector('[data-bind="name"]'); if (inp) { inp.focus(); inp.select(); } return; }
  const shapeEl = ev.target.closest('[data-shape]');
  if (shapeEl) { select([shapeEl.dataset.shape]); const ta = propsEl.querySelector('textarea'); if (ta) { ta.focus(); } }
});

svg.addEventListener('wheel', ev => {
  ev.preventDefault();
  const r = svg.getBoundingClientRect();
  const mx = ev.clientX - r.left, my = ev.clientY - r.top;
  if (ev.ctrlKey || ev.metaKey) { // pinch / Ctrl+wheel zooms about the cursor
    const f = Math.exp(-ev.deltaY * 0.0015);
    const z = clamp(ui.view.z * f, 0.15, 4);
    ui.view.x = mx - (mx - ui.view.x) * (z / ui.view.z); ui.view.y = my - (my - ui.view.y) * (z / ui.view.z); ui.view.z = z;
  } else if (ev.shiftKey) { ui.view.x -= (ev.deltaY || ev.deltaX); }
  else { ui.view.x -= ev.deltaX; ui.view.y -= ev.deltaY; }
  setView(); renderOverlay(overlay, theme());
}, { passive: false });

function zoomBy(f) { const r = svg.getBoundingClientRect(); const mx = r.width / 2, my = r.height / 2; const z = clamp(ui.view.z * f, 0.15, 4);
  ui.view.x = mx - (mx - ui.view.x) * (z / ui.view.z); ui.view.y = my - (my - ui.view.y) * (z / ui.view.z); ui.view.z = z; setView(); renderOverlay(overlay, theme()); }
function fitView() {
  const b = contentBounds(); const r = svg.getBoundingClientRect();
  const z = clamp(Math.min((r.width - 80) / b.w, (r.height - 80) / b.h, 2), 0.15, 2);
  ui.view.z = z; ui.view.x = (r.width - b.w * z) / 2 - b.x * z; ui.view.y = (r.height - b.h * z) / 2 - b.y * z; setView(); renderOverlay(overlay, theme());
}

// ---------- bend dragging ----------
function beginBend(d) {
  const r = routes.get(d.edge.id); if (!r) { d.dead = true; return; }
  let M = r.mid.map(p => ({ x: p.x, y: p.y }));
  // find the run of the trunk (tip to tip) that the grabbed drawn segment lies on; the drawn line also includes the
  // port stubs and may have merged collinear points, so match by geometry rather than by index
  const ga = r.trunk[d.seg], gb = r.trunk[d.seg + 1], gHoriz = Math.abs(ga.y - gb.y) < 0.5;
  let j = -1;
  for (let k = 0; k + 1 < M.length; k++) {
    const a = M[k], b = M[k + 1], h = Math.abs(a.y - b.y) < 0.5;
    if (h !== gHoriz) continue;
    if (h ? Math.abs(a.y - ga.y) > 0.5 : Math.abs(a.x - ga.x) > 0.5) continue;
    const lo = h ? Math.min(a.x, b.x) : Math.min(a.y, b.y), hi = h ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const glo = h ? Math.min(ga.x, gb.x) : Math.min(ga.y, gb.y), ghi = h ? Math.max(ga.x, gb.x) : Math.max(ga.y, gb.y);
    if (hi >= glo - 0.5 && lo <= ghi + 0.5) { j = k; break; }
  }
  if (j < 0) j = d.seg === 0 ? 0 : M.length - 2;   // grabbed a port stub: act on the adjacent run
  let horiz;
  if (M.length === 2) { // straight trunk: pull the middle out into a U between the two fixed tips
    const a = M[0], b = M[1];
    horiz = Math.abs(a.y - b.y) < 0.5;
    M = [a, { ...a }, { ...b }, b]; j = 1;
  } else {
    if (j === 0) { M.splice(1, 0, { ...M[0] }); j = 1; }                                  // first bend is a fixed tip: split off a copy
    if (j + 1 === M.length - 1) M.splice(M.length - 1, 0, { ...M[M.length - 1] });         // same at the far tip
    horiz = Math.abs(M[j].y - M[j + 1].y) < 0.5;
    if (Math.abs(M[j].x - M[j + 1].x) < 0.5 && horiz) horiz = Math.abs(M[j - 1].y - M[j].y) > 0.5; // degenerate: perpendicular to the previous run
  }
  d.edge.route = M; d.j = j; d.horiz = horiz;
}
function moveBend(d, wp) {
  if (d.dead) return;
  const M = d.edge.route, j = d.j;
  const before = [{ ...M[j] }, { ...M[j + 1] }];
  if (d.horiz) { const y = snap(wp.y); M[j].y = y; M[j + 1].y = y; }
  else { const x = snap(wp.x); M[j].x = x; M[j + 1].x = x; }
  // a bend may not be dragged through an icon: the moved run and the two runs it stretches must stay clear
  const affected = M.slice(Math.max(0, j - 1), Math.min(M.length, j + 3));
  if (pathHitsNode(affected, new Set(), 4)) { M[j] = before[0]; M[j + 1] = before[1]; setStatus('That would run the path under an icon'); }
  else setStatus('Ready');
}
function straightenEdge(e) {
  const r = routes.get(e.id); if (!r || !r.A.single || !r.B.single) { toast('Straighten works on single-port paths'); return; }
  const A = findPort(e.a[0]), B = findPort(e.b[0]); if (!A || !B || A.node === B.node) return;
  const pa = r.A.ports[0], pb = r.B.ports[0];
  const horizontal = (pa.side === 'left' || pa.side === 'right') && (pb.side === 'left' || pb.side === 'right');
  const vertical = (pa.side === 'top' || pa.side === 'bottom') && (pb.side === 'top' || pb.side === 'bottom');
  if (!horizontal && !vertical) { toast('These ports face different ways, so the line cannot be straight'); return; }
  const linksOf = n => state.edges.filter(x => x.a.concat(x.b).some(pid => { const P = isPending(pid) ? null : findPort(pid); return P && P.node === n; })).length;
  const mover = linksOf(B.node) <= linksOf(A.node) ? B.node : A.node, other = mover === B.node ? A.node : B.node;
  const pm = mover === B.node ? pb : pa, po = mover === B.node ? pa : pb;
  pushUndo();
  if (horizontal) mover.y += po.y - pm.y; else mover.x += po.x - pm.x;
  delete e.route;
  refresh(false);
}
function nudgeToAlign(e) {
  // a brand-new connection whose far icon has no other links: level the ports so the line runs straight
  const A = findPort(e.a[0]), B = findPort(e.b[0]); if (!A || !B || A.node === B.node) return;
  const pa = portPos(A.node, 'out', A.index), pb = portPos(B.node, 'in', B.index);
  if (!((pa.side === 'left' || pa.side === 'right') && (pb.side === 'left' || pb.side === 'right'))) return;
  const links = n => state.edges.filter(x => x !== e && x.a.concat(x.b).some(pid => { const P = isPending(pid) ? null : findPort(pid); return P && P.node === n; })).length;
  const dy = pa.y - pb.y;
  if (Math.abs(dy) < 0.5 || Math.abs(dy) > state.grid * 2) return;
  if (links(B.node) === 0) B.node.y += dy; else if (links(A.node) === 0) A.node.y -= dy;
}
// While dragging a connection, an icon whose matching side has a single port pulls that port toward the cursor once
// the cursor comes within three grid squares of the icon: left, right or bottom, whichever is nearest (never the top).
function snapSideForHover(d, H, wp) {
  d.snapPid = null;
  const wantIn = d.pend ? d.pend.key !== 'a' : (() => { const P = findPort(d.from); return P && P.side === 'out'; })();
  const io = wantIn ? 'in' : 'out';
  const reach = 3 * state.grid;
  let best = null, bestDist = Infinity;
  for (const n of state.nodes) {
    const list = io === 'in' ? n.inputs : n.outputs;
    if (list.length !== 1) continue;
    if (d.from && findPort(d.from).node === n) continue;
    if (wp.x < n.x - reach || wp.x > n.x + n.w + reach || wp.y < n.y - reach || wp.y > n.y + n.h + reach) continue;
    const dist = Math.hypot(wp.x - (n.x + n.w / 2), wp.y - (n.y + n.h / 2));
    if (dist < bestDist) { best = n; bestDist = dist; }
  }
  if (!best) return;
  const n = best, list = io === 'in' ? n.inputs : n.outputs;
  const rx = (wp.x - (n.x + n.w / 2)) / (n.w / 2), ry = (wp.y - (n.y + n.h / 2)) / (n.h / 2);
  let side;
  if (Math.abs(rx) > Math.abs(ry) || ry < 0) side = rx > 0 ? 'right' : 'left';   // above the icon still means left or right
  else side = 'bottom';
  n.sides = n.sides || { in: 'left', out: 'right' };
  if (n.sides[io] !== side) {
    d.sideOrig = d.sideOrig || new Map();
    if (!d.sideOrig.has(n.id)) d.sideOrig.set(n.id, { ...n.sides });
    n.sides[io] = side; sizeNode(n);
    computeRoutes(); renderAll(world, theme(), true, state.showGrid);
  }
  d.snapPid = list[0].id;
}

function zoomToSelection() {
  if (!ui.sel.size) { toast('Select something first'); return; }
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const add = (x, y, w, h) => { minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x + w); maxy = Math.max(maxy, y + h); };
  for (const id of ui.sel) {
    const n = nodeById(id); if (n) { add(n.x - 40, n.y - 20, n.w + 80, n.h + 40); continue; }
    const sh = shapeById(id); if (sh) { const b = shapeBox(sh); add(b.x, b.y, b.w, b.h); continue; }
    const r = routes.get(id); if (r) for (const p of r.trunk) add(p.x, p.y, 0, 0);
  }
  if (minx === Infinity) return;
  const b = { x: minx, y: miny, w: Math.max(maxx - minx, 40), h: Math.max(maxy - miny, 40) };
  const rc = svg.getBoundingClientRect();
  const z = clamp(Math.min((rc.width - 80) / b.w, (rc.height - 80) / b.h), 0.15, 3);
  ui.view.z = z; ui.view.x = (rc.width - b.w * z) / 2 - b.x * z; ui.view.y = (rc.height - b.h * z) / 2 - b.y * z;
  setView(); renderOverlay(overlay, theme());
}

function newShape(kind, x, y) {
  const base = { id: nid(), kind, x, y, stroke: 'auto', width: 1.5, dash: 'solid', fill: 'none' };
  if (kind === 'line') return Object.assign(base, { x2: x + state.grid, y2: y, arrow: false });
  if (kind === 'text') return Object.assign(base, { w: 140, h: 40, text: 'Text', fontSize: 13, align: 'left', bold: false });
  return Object.assign(base, { w: state.grid, h: state.grid });
}

// ---------- keyboard ----------
window.addEventListener('keydown', ev => {
  const tag = (ev.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
  if (ev.key === ' ' && !typing) { ui.space = true; svg.classList.add('tool-pan'); ev.preventDefault(); return; }
  if (typing) { if (ev.key === 'Escape') ev.target.blur(); return; }
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); duplicateSelection(); return; }
  if (mod && ev.key.toLowerCase() === 'a') { ev.preventDefault(); select(state.nodes.map(n => n.id).concat(state.shapes.map(s => s.id), state.edges.map(e => e.id))); return; }
  if (mod && ev.key.toLowerCase() === 's') { ev.preventDefault(); saveJson(); return; }
  if (mod && ev.key.toLowerCase() === 'o') { ev.preventDefault(); $('#fileOpen').click(); return; }
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSelection(); return; }
  if (ev.key === 'Escape') { if (drag) { drag = null; } setTool('select'); select([]); return; }
  const tools = { v: 'select', h: 'pan', r: 'rect', e: 'ellipse', l: 'line', t: 'text' };
  if (!mod && tools[ev.key.toLowerCase()]) { setTool(tools[ev.key.toLowerCase()]); return; }
  if (!mod && ev.key.toLowerCase() === 'g') { state.showGrid = !state.showGrid; refresh(false); return; }
  if (!mod && ev.key.toLowerCase() === 'z') { zoomToSelection(); return; }
  if (!mod && ev.key.toLowerCase() === 's') { state.snap = !state.snap; refresh(false); return; }
  if (ev.key.startsWith('Arrow') && ui.sel.size) {
    ev.preventDefault();
    const step = ev.shiftKey ? state.grid : 1;
    const dx = ev.key === 'ArrowLeft' ? -step : ev.key === 'ArrowRight' ? step : 0, dy = ev.key === 'ArrowUp' ? -step : ev.key === 'ArrowDown' ? step : 0;
    pushUndo();
    for (const id of ui.sel) { const n = nodeById(id); if (n) { n.x += dx; n.y += dy; } const s = shapeById(id); if (s) { s.x += dx; s.y += dy; if (s.kind === 'line') { s.x2 += dx; s.y2 += dy; } } }
    refresh(false);
  }
});
window.addEventListener('keyup', ev => { if (ev.key === ' ') { ui.space = false; if (ui.tool !== 'pan') svg.classList.remove('tool-pan'); } });
