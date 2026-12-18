// ---------- icon palette ----------
function renderPalette() {
  const q = $('#search').value.trim().toLowerCase();
  const list = $('#plist'); list.innerHTML = '';
  let any = false;
  for (const cat of CAT_ORDER) {
    const keys = Object.keys(TYPES).filter(k => TYPES[k].cat === cat && (!q || TYPES[k].name.toLowerCase().includes(q) || k.includes(q)));
    if (!keys.length) continue;
    any = true;
    const h = document.createElement('div'); h.className = 'pcat'; h.textContent = cat; list.appendChild(h);
    for (const k of keys) {
      const t = TYPES[k];
      const d = document.createElement('div'); d.className = 'pitem'; d.dataset.type = k; d.title = 'Drag onto the canvas, or click to add';
      d.innerHTML = iconSvg(t.icon) + '<span class="nm">' + esc(t.name) + '</span><span class="io">' + t.inputs + ' in · ' + t.outputs + ' out</span>';
      list.appendChild(d);
    }
  }
  if (!any) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'No icons match "' + q + '".'; list.appendChild(e); }
}
$('#search').addEventListener('input', renderPalette);

let pdrag = null;
$('#plist').addEventListener('pointerdown', ev => {
  const it = ev.target.closest('.pitem'); if (!it || ev.button !== 0) return;
  pdrag = { type: it.dataset.type, sx: ev.clientX, sy: ev.clientY, moved: false };
  ev.preventDefault();
});
window.addEventListener('pointermove', ev => {
  if (!pdrag) return;
  if (!pdrag.moved && Math.hypot(ev.clientX - pdrag.sx, ev.clientY - pdrag.sy) < 4) return;
  pdrag.moved = true;
  ghost.style.display = 'block'; ghost.style.left = (ev.clientX + 12) + 'px'; ghost.style.top = (ev.clientY + 12) + 'px';
  ghost.textContent = TYPES[pdrag.type].name;
});
window.addEventListener('pointerup', ev => {
  if (!pdrag) return;
  const d = pdrag; pdrag = null; ghost.style.display = 'none';
  const r = svg.getBoundingClientRect();
  const over = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
  if (d.moved && !over) return;
  let wp;
  if (d.moved) wp = toWorld(ev); else wp = { x: (r.width / 2 - ui.view.x) / ui.view.z, y: (r.height / 2 - ui.view.y) / ui.view.z };
  addNodeAt(d.type, wp.x - NODE_W / 2, wp.y - 40);
});
function addNodeAt(type, x, y) {
  pushUndo();
  const n = createNode(type, snap(x), snap(y));
  // nudge off any node already occupying the same spot
  while (state.nodes.some(o => Math.abs(o.x - n.x) < 10 && Math.abs(o.y - n.y) < 10)) { n.x += state.grid; n.y += state.grid; }
  state.nodes.push(n);
  ui.sel = new Set([n.id]);
  refresh(true);
}

// ---------- properties panel ----------
function fieldRow(label, inner) { return '<div class="field"><label>' + label + '</label>' + inner + '</div>'; }
function colorField(bind, value) {
  const auto = !value || value === 'auto';
  return '<div class="row"><input type="color" data-bind="' + bind + '" value="' + (auto ? '#3596db' : esc(value)) + '"' + (auto ? ' disabled' : '') + '>' +
    '<label class="row" style="white-space:nowrap"><input type="checkbox" data-bind="' + bind + ':auto"' + (auto ? ' checked' : '') + '> theme colour</label></div>';
}
function dashField(bind, v) {
  const opts = [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['dashdot', 'Dash-dot']];
  return '<select data-bind="' + bind + '">' + opts.map(o => '<option value="' + o[0] + '"' + (v === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
}
function syncPropsHeader() { /* nothing to do for now: the panel is rebuilt on structural changes only */ }

function renderProps() {
  const ids = Array.from(ui.sel);
  let html = '';
  if (ids.length === 0) {
    propsKey = 'doc';
    html += '<h3>Diagram</h3>';
    html += fieldRow('Title', '<input data-bind="doc.title" value="' + esc(state.title) + '">');
    html += fieldRow('Grid size', '<input type="number" min="5" max="100" step="5" data-bind="doc.grid" value="' + state.grid + '">');
    html += '<h4>Defaults for new lines</h4>';
    html += fieldRow('Colour', colorField('doc.defaults.stroke', state.defaults.stroke));
    html += fieldRow('Thickness', '<input type="number" min="0.5" max="12" step="0.5" data-bind="doc.defaults.width" value="' + state.defaults.width + '">');
    html += fieldRow('Style', dashField('doc.defaults.dash', state.defaults.dash));
    html += fieldRow('Conductors', '<input type="number" min="0" max="12" data-bind="doc.defaults.conductors" value="' + (state.defaults.conductors || 0) + '">');
    html += '<div class="hint">Electrical plans mark each conductor in a cable with a tick across the wire. Leave at 0 for signal paths.</div>';
    html += '<h4>Tips</h4><div class="hint">Drag an icon from the left pane onto the canvas. Drag from an output port to an input port to draw a signal path — lines route around other icons automatically.</div>' +
      '<div class="hint">Drop a new connection onto an existing line to bundle several signals into one path; a slash with a count marks the trunk and it fans out beside each icon. The far end grows a matching open stub — drag that stub to a port.</div>' +
      '<div class="hint">Double-click a port to label the signal outside the icon. Connector names inside the icon are edited here when the icon is selected.</div>' +
      '<div class="hint">For electrical layouts, use the Electrical icons (gang boxes, receptacles, switches, fixtures, panel) and set the number of conductors on each wire: one tick is drawn across the wire per conductor.</div>' +
      '<div class="hint">Shortcuts: V select · H pan · R rectangle · E ellipse · L line · T text · G grid · S snap · Del delete · Ctrl+D duplicate · Z zoom to selection · Ctrl+Z undo · Space+drag or middle-drag pan · scroll to move · Ctrl+scroll to zoom.</div>';
    propsEl.innerHTML = html; return;
  }
  if (ids.length > 1) {
    propsKey = 'multi';
    const edges = selectedEdges();
    html += '<h3>' + ids.length + ' items selected</h3>';
    if (edges.length) {
      html += '<h4>' + edges.length + ' line' + (edges.length > 1 ? 's' : '') + '</h4>';
      html += fieldRow('Colour', colorField('edges.stroke', edges.every(e => e.stroke === edges[0].stroke) ? edges[0].stroke : 'auto'));
      html += fieldRow('Thickness', '<input type="number" min="0.5" max="12" step="0.5" data-bind="edges.width" value="' + edges[0].width + '">');
      html += fieldRow('Style', dashField('edges.dash', edges[0].dash));
      html += fieldRow('Conductors', '<input type="number" min="0" max="12" data-bind="edges.conductors" value="' + (edges[0].conductors || 0) + '">');
    }
    html += '<div class="actions"><button data-act="duplicate">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>';
    propsEl.innerHTML = html; return;
  }
  const id = ids[0];
  const n = nodeById(id);
  if (n) {
    propsKey = 'node:' + id;
    const t = TYPES[n.type];
    html += '<h3>' + esc(t.name) + '</h3>';
    html += fieldRow('Name', '<input data-bind="name" value="' + esc(n.name) + '">');
    if (t.cfgIn) html += fieldRow('Inputs', '<input type="number" min="0" max="64" data-bind="nIn" value="' + n.inputs.length + '">');
    if (t.cfgOut) html += fieldRow('Outputs', '<input type="number" min="0" max="64" data-bind="nOut" value="' + n.outputs.length + '">');
    if (!t.cfgIn || !t.cfgOut) html += '<div class="hint">' + n.inputs.length + ' input' + (n.inputs.length === 1 ? '' : 's') + ', ' + n.outputs.length + ' output' + (n.outputs.length === 1 ? '' : 's') + (t.cfgIn || t.cfgOut ? '.' : ' (fixed for this device).') + '</div>';
    const sideSel = (io, cur) => '<select data-bind="side.' + io + '">' + ['left', 'right', 'top', 'bottom'].map(v => '<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>';
    if (n.inputs.length === 1) html += fieldRow('Input side', sideSel('in', portSide(n, 'in')));
    if (n.outputs.length === 1) html += fieldRow('Output side', sideSel('out', portSide(n, 'out')));
    if (n.inputs.length === 1 || n.outputs.length === 1) html += '<div class="hint">A side with a single port can sit on any edge of the icon.</div>';
    const table = (side, list) => {
      if (!list.length) return '';
      let s = '<h4>' + (side === 'in' ? 'Inputs' : 'Outputs') + '</h4><table class="ports"><tr><th>Connector</th><th>Signal label</th></tr>';
      list.forEach((p, i) => { s += '<tr><td><input data-bind="port.' + side + '.' + i + '.label" value="' + esc(p.label) + '"></td><td><input data-bind="port.' + side + '.' + i + '.sig" value="' + esc(p.sig) + '" placeholder="outside label"></td></tr>'; });
      return s + '</table>';
    };
    html += table('in', n.inputs) + table('out', n.outputs);
    html += '<div class="actions"><button data-act="duplicate">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>';
    propsEl.innerHTML = html; return;
  }
  const e = edgeById(id);
  if (e) {
    propsKey = 'edge:' + id;
    html += '<h3>Signal path</h3>';
    html += fieldRow('Colour', colorField('edge.stroke', e.stroke));
    html += fieldRow('Thickness', '<input type="number" min="0.5" max="12" step="0.5" data-bind="edge.width" value="' + e.width + '">');
    html += fieldRow('Style', dashField('edge.dash', e.dash));
    html += fieldRow('Signals', '<input type="number" min="1" max="99" data-bind="edge.count" value="' + (e.count || 1) + '">');
    html += '<div class="hint">More than one signal draws a slash with the count on the line.</div>';
    html += fieldRow('Conductors', '<input type="number" min="0" max="12" data-bind="edge.conductors" value="' + (e.conductors || 0) + '">');
    html += '<div class="hint">For electrical wiring: one tick is drawn across the wire per conductor. 0 draws none.</div>';
    html += fieldRow('Label', '<input data-bind="edge.label" value="' + esc(e.label || '') + '" placeholder="e.g. 1080p59.94 or 14/2 NM">');
    const chips = (key, list) => list.map(pid => { const P = findPort(pid); const lbl = P ? esc(P.node.name) + ' · ' + esc(P.port.label) : (isPending(pid) ? '<span style="color:var(--accent)">open stub — drag it to a port</span>' : ''); if (!lbl) return ''; return '<span class="chip">' + lbl + '<button data-act="unlink" data-key="' + key + '" data-pid="' + pid + '" title="Remove from this path">×</button></span>'; }).join('');
    html += '<h4>From</h4><div class="chips">' + chips('a', e.a) + '</div>';
    html += '<h4>To</h4><div class="chips">' + chips('b', e.b) + '</div>';
    html += '<div class="hint">To add another port, drag from that port and drop it onto this line. Drag any segment of the line to move its bends.</div>';
    html += '<div class="actions"><button data-act="straighten" title="Move the less-connected icon so this line runs straight">Straighten</button>' + (e.route ? '<button data-act="autoroute" title="Discard the hand-placed bends">Auto-route</button>' : '') + '<button data-act="delete" class="danger">Delete</button></div>';
    propsEl.innerHTML = html; return;
  }
  const s = shapeById(id);
  if (s) {
    propsKey = 'shape:' + id;
    const names = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', text: 'Text box' };
    html += '<h3>' + names[s.kind] + '</h3>';
    if (s.kind === 'text') {
      html += '<div class="field" style="grid-template-columns:1fr"><textarea data-bind="shape.text" rows="4">' + esc(s.text) + '</textarea></div>';
      html += fieldRow('Font size', '<input type="number" min="8" max="72" data-bind="shape.fontSize" value="' + s.fontSize + '">');
      html += fieldRow('Align', '<select data-bind="shape.align">' + ['left', 'center', 'right'].map(a => '<option value="' + a + '"' + (s.align === a ? ' selected' : '') + '>' + a + '</option>').join('') + '</select>');
      html += fieldRow('Bold', '<input type="checkbox" data-bind="shape.bold"' + (s.bold ? ' checked' : '') + '>');
      html += fieldRow('Text colour', colorField('shape.stroke', s.stroke));
    } else {
      html += fieldRow('Stroke', colorField('shape.stroke', s.stroke));
      html += fieldRow('Thickness', '<input type="number" min="0.5" max="12" step="0.5" data-bind="shape.width" value="' + s.width + '">');
      html += fieldRow('Style', dashField('shape.dash', s.dash));
      if (s.kind === 'line') html += fieldRow('Arrowhead', '<input type="checkbox" data-bind="shape.arrow"' + (s.arrow ? ' checked' : '') + '>');
      if (s.kind === 'line') html += fieldRow('Conductors', '<input type="number" min="0" max="12" data-bind="shape.conductors" value="' + (s.conductors || 0) + '">');
    }
    if (s.kind !== 'line') {
      const noFill = !s.fill || s.fill === 'none';
      html += fieldRow('Fill', '<div class="row"><input type="color" data-bind="shape.fill" value="' + (noFill ? '#3a3a3a' : esc(s.fill)) + '"' + (noFill ? ' disabled' : '') + '><label class="row" style="white-space:nowrap"><input type="checkbox" data-bind="shape.fill:none"' + (noFill ? ' checked' : '') + '> no fill</label></div>');
    }
    html += '<div class="actions"><button data-act="duplicate">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>';
    propsEl.innerHTML = html; return;
  }
  propsEl.innerHTML = '';
}

function applyBind(bind, inp) {
  const val = inp.type === 'checkbox' ? inp.checked : inp.value;
  const num = parseFloat(val);
  const id = Array.from(ui.sel)[0];
  let structural = false;
  if (bind.endsWith(':auto') || bind.endsWith(':none')) {
    const base = bind.split(':')[0]; const sib = propsEl.querySelector('[data-bind="' + base + '"]');
    if (val) { setPath(base, bind.endsWith(':auto') ? 'auto' : 'none'); if (sib) sib.disabled = true; }
    else { if (sib) { sib.disabled = false; setPath(base, sib.value); } }
    refresh(false); return;
  }
  const nCond = x => clamp(Math.round(parseFloat(x) || 0), 0, 12);   // conductor counts: whole numbers, 0 = none
  function setPath(path, v) {
    if (path === 'name') { nodeById(id).name = v; return; }
    if (path.startsWith('doc.defaults.')) { const k = path.slice(13); state.defaults[k] = k === 'width' ? (parseFloat(v) || 2) : k === 'conductors' ? nCond(v) : v; return; }
    if (path === 'doc.title') { state.title = v; return; }
    if (path === 'doc.grid') { state.grid = clamp(parseFloat(v) || 20, 5, 100); return; }
    if (path.startsWith('edges.')) { const k = path.slice(6); for (const e of selectedEdges()) e[k] = k === 'width' ? (parseFloat(v) || 2) : k === 'conductors' ? nCond(v) : v; return; }
    if (path.startsWith('edge.')) { const k = path.slice(5); const e = edgeById(id); if (k === 'width') e.width = parseFloat(v) || 2; else if (k === 'count') e.count = clamp(Math.round(parseFloat(v) || 1), 1, 99); else if (k === 'conductors') e.conductors = nCond(v); else e[k] = v; return; }
    if (path.startsWith('shape.')) { const k = path.slice(6); const s = shapeById(id); if (k === 'width' || k === 'fontSize') s[k] = parseFloat(v) || (k === 'width' ? 1.5 : 13); else if (k === 'conductors') s[k] = nCond(v); else s[k] = v; return; }
    if (path.startsWith('side.')) { const n = nodeById(id); n.sides = n.sides || { in: 'left', out: 'right' }; n.sides[path.slice(5)] = v; sizeNode(n); return; }
    if (path.startsWith('port.')) { const [, side, i, k] = path.split('.'); const n = nodeById(id); (side === 'in' ? n.inputs : n.outputs)[+i][k] = v; return; }
    if (path === 'nIn' || path === 'nOut') { setPortCount(nodeById(id), path === 'nIn' ? 'in' : 'out', num); structural = true; return; }
  }
  setPath(bind, val);
  pruneSelection();
  refresh(structural);
}
let bindUndoTimer = null, bindUndoKey = '';
propsEl.addEventListener('input', ev => {
  const b = ev.target.dataset.bind; if (!b) return;
  const key = propsKey + '|' + b;
  if (key !== bindUndoKey) { pushUndo(); bindUndoKey = key; }
  clearTimeout(bindUndoTimer); bindUndoTimer = setTimeout(() => { bindUndoKey = ''; }, 1500);
  applyBind(b, ev.target);
});
propsEl.addEventListener('change', ev => {
  const b = ev.target.dataset.bind; if (!b) return;
  if (ev.target.tagName === 'SELECT' || ev.target.type === 'checkbox' || ev.target.type === 'number') {
    const key = propsKey + '|' + b; if (key !== bindUndoKey) { pushUndo(); bindUndoKey = ''; }
    applyBind(b, ev.target);
  }
});
propsEl.addEventListener('click', ev => {
  const btn = ev.target.closest('[data-act]'); if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'delete') deleteSelection();
  else if (act === 'duplicate') duplicateSelection();
  else if (act === 'straighten') { const e = edgeById(Array.from(ui.sel)[0]); if (e) straightenEdge(e); }
  else if (act === 'autoroute') { const e = edgeById(Array.from(ui.sel)[0]); if (e) { pushUndo(); delete e.route; refresh(true); } }
  else if (act === 'unlink') {
    const e = edgeById(Array.from(ui.sel)[0]); if (!e) return;
    pushUndo(); e[btn.dataset.key] = e[btn.dataset.key].filter(p => p !== btn.dataset.pid);
    if (!hasReal(e.a) || !hasReal(e.b)) { state.edges = state.edges.filter(x => x !== e); ui.sel.clear(); }
    refresh(true);
  }
});

// ---------- auto arrange ----------
function layeredOrder(exclude) {
  const nodes = state.nodes, idx = new Map(nodes.map((n, i) => [n.id, i]));
  const succ = nodes.map(() => []), pred = nodes.map(() => []);   // [neighbour, fractional port position]
  for (const e of state.edges) for (const pa of e.a) for (const pb of e.b) {
    if (exclude && exclude.has(e.id)) continue;
    const A = findPort(pa), B = findPort(pb); if (!A || !B || A.node === B.node) continue;
    const u = idx.get(A.node.id), v = idx.get(B.node.id);
    // each entry remembers where the line lands on the neighbour, so nodes sharing a neighbour sort by its port order
    succ[u].push([v, (B.index + 0.5) / B.node.inputs.length]);
    pred[v].push([u, (A.index + 0.5) / A.node.outputs.length]);
  }
  const succSet = succ.map(l => new Set(l.map(x => x[0]))), predSet = pred.map(l => new Set(l.map(x => x[0])));
  const st = new Array(nodes.length).fill(0), back = [];
  const dfs = u => { st[u] = 1; for (const v of succSet[u]) { if (st[v] === 1) back.push([u, v]); else if (!st[v]) dfs(v); } st[u] = 2; };
  for (let i = 0; i < nodes.length; i++) if (!st[i]) dfs(i);
  for (const [u, v] of back) { succSet[u].delete(v); predSet[v].delete(u); }
  const layer = new Array(nodes.length).fill(-1);
  const rank = u => { if (layer[u] >= 0) return layer[u]; layer[u] = 0; let l = 0; for (const p of predSet[u]) l = Math.max(l, rank(p) + 1); layer[u] = l; return l; };
  for (let i = 0; i < nodes.length; i++) rank(i);
  for (let i = 0; i < nodes.length; i++) if (!succSet[i].size && predSet[i].size) { let l = 0; for (const p of predSet[i]) l = Math.max(l, layer[p] + 1); layer[i] = l; }
  const L = Math.max(...layer) + 1;
  const cols = Array.from({ length: L }, () => []);
  nodes.forEach((n, i) => cols[layer[i]].push(i));
  // order within each layer so that lines follow port order: barycenter weighted by where the port sits on the neighbour
  const pos = new Array(nodes.length).fill(0);
  cols.forEach(c => c.forEach((u, k) => pos[u] = k));
  const bary = (u, nb, keepSet) => {
    const arr = nb.filter(x => keepSet.has(x[0]) && layer[x[0]] !== layer[u]);
    if (!arr.length) return null;
    // sort by neighbour position, then by the port position on that neighbour (this is what keeps parallel paths uncrossed)
    return arr.reduce((s, x) => s + pos[x[0]] * 10 + x[1] * 9, 0) / arr.length;
  };
  const sortLayer = (l, useSucc) => {
    const keys = new Map();
    for (const u of cols[l]) { const b = bary(u, useSucc ? succ[u] : pred[u], useSucc ? succSet[u] : predSet[u]); keys.set(u, b == null ? pos[u] * 10 : b); }
    cols[l].sort((a, b) => keys.get(a) - keys.get(b) || pos[a] - pos[b]);
    cols[l].forEach((u, k) => pos[u] = k);
  };
  for (let sweep = 0; sweep < 6; sweep++) {
    for (let l = 1; l < L; l++) sortLayer(l, false);
    for (let l = L - 2; l >= 0; l--) sortLayer(l, true);
  }
  for (let l = 1; l < L; l++) sortLayer(l, false);
  // then swap adjacent nodes whenever that removes crossings (counted per port, both to the previous and next layer)
  const keysOf = (u, nb, keepSet) => nb.filter(x => keepSet.has(x[0]) && layer[x[0]] !== layer[u]).map(x => pos[x[0]] * 10 + x[1] * 9);
  const cross = (u, v) => { // crossings if u sits directly above v
    let n = 0;
    for (const [nbs, sets] of [[pred, predSet], [succ, succSet]]) {
      const ku = keysOf(u, nbs[u], sets[u]), kv = keysOf(v, nbs[v], sets[v]);
      for (const a of ku) for (const b of kv) if (a > b) n++;
    }
    return n;
  };
  for (let round = 0; round < 12; round++) {
    let improved = false;
    for (let l = 0; l < L; l++) {
      const c = cols[l];
      for (let k = 0; k + 1 < c.length; k++) {
        if (cross(c[k + 1], c[k]) < cross(c[k], c[k + 1])) { [c[k], c[k + 1]] = [c[k + 1], c[k]]; c.forEach((u, i) => pos[u] = i); improved = true; }
      }
    }
    if (!improved) break;
  }
  return { cols, layer, succSet, predSet };
}
function autoArrange(mode) {
  if (!state.nodes.length) return;
  pushUndo();
  const nodes = state.nodes;
  let { cols, layer, succSet, predSet } = layeredOrder();
  const L = cols.length;
  if (mode === 'fanout') { arrangeSpider(nodes, cols, layer, succSet, predSet); refresh(false); fitView(); return;
  } else {
    for (const e of state.edges) delete e.route;
    for (const n of nodes) { n.sides = { in: 'left', out: 'right' }; sizeNode(n); }
    // A single-input leaf fed from a lower port of a two-link source (Computer OUT 2 -> Monitor) would force a
    // crossing in the next column; tuck it under its source with the input on top instead.
    const idx = new Map(nodes.map((n, i) => [n.id, i]));
    const under = new Map(); // source index -> leaf index
    const tuckedEdges = new Set();
    for (const e of state.edges) {
      if (e.a.length !== 1 || e.b.length !== 1) continue;
      const A = findPort(e.a[0]), B = findPort(e.b[0]); if (!A || !B) continue;
      const u = idx.get(A.node.id), v = idx.get(B.node.id);
      const leaf = B.node.inputs.length === 1 && !succSet[v].size && predSet[v].size === 1;
      const srcLinks = succSet[u].size + predSet[u].size;
      if (!leaf || srcLinks !== 2 || under.has(u) || A.index === 0) continue;
      if (![...succSet[u]].some(w => w !== v && layer[w] === layer[u] + 1)) continue;
      under.set(u, v); tuckedEdges.add(e.id); B.node.sides.in = 'right'; sizeNode(B.node);   // fed from above on the right; never a top port
    }
    if (tuckedEdges.size) cols = layeredOrder(tuckedEdges).cols;   // re-order without the tucked links pulling on their sources
    const tucked = new Set(under.values());
    const cols2 = cols.map(c => c.filter(u => !tucked.has(u))).filter(c => c.length);
    const GAPX = 160, GAPY = 40, TUCK = 50;
    const stackH = u => nodes[u].h + (under.has(u) ? TUCK + nodes[under.get(u)].h : 0);
    const heights = cols2.map(c => c.reduce((s, u) => s + stackH(u), 0) + GAPY * Math.max(0, c.length - 1));
    const maxH = Math.max(...heights);
    let x = 0;
    cols2.forEach((c, l) => {
      let y = (maxH - heights[l]) / 2;
      for (const u of c) {
        nodes[u].x = snap(x); nodes[u].y = snap(y);
        if (under.has(u)) { const v = under.get(u); nodes[v].x = snap(x); nodes[v].y = snap(y + nodes[u].h + TUCK); }
        y += stackH(u) + GAPY;
      }
      // leave room for outside signal labels on both sides of the gap
      const outExt = Math.max(0, ...c.map(u => nodeLabelExt(nodes[u], 'out')));
      const inExt = l + 1 < cols2.length ? Math.max(0, ...cols2[l + 1].map(u => nodeLabelExt(nodes[u], 'in'))) : 0;
      x += NODE_W + GAPX + outExt + inExt;
    });
  }
  refresh(false);
  fitView();
}

// Portrait / hub-and-spoke arrangement.
// Devices that talk to three or more others are hubs; hubs step down the page (each layer below and a little
// to the right of the previous one, same-layer hubs stacked). Everything else gathers around the hub it talks
// to, ordered by the hub port it uses: low-numbered ports above, middle ports beside (level with their port so the
// line is straight), high-numbered ports below. Pass-through chains run horizontally, each link level with its
// neighbour's port.
function arrangeSpider(nodes, cols, layer, succSet, predSet) {
  const N = nodes.length;
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const nb = i => Array.from(new Set([...succSet[i], ...predSet[i]]));
  const hub = new Array(N).fill(false);
  for (let i = 0; i < N; i++) hub[i] = nb(i).length >= 3;
  for (let i = 0; i < N; i++) if (!hub[i] && nb(i).filter(j => hub[j]).length >= 2) hub[i] = true;
  const isolated = new Set(); for (let i = 0; i < N; i++) if (!nb(i).length) isolated.add(i);
  const parent = new Array(N).fill(-1), depth = new Array(N).fill(-1), attach = new Array(N).fill(-1);
  const q = [];
  for (let i = 0; i < N; i++) if (hub[i]) { depth[i] = 0; attach[i] = i; q.push(i); }
  const bfs = () => { while (q.length) { const u = q.shift(); for (const v of nb(u)) if (depth[v] < 0 && !hub[v]) { depth[v] = depth[u] + 1; parent[v] = u; attach[v] = attach[u]; q.push(v); } } };
  bfs();
  for (let i = 0; i < N; i++) if (depth[i] < 0 && !isolated.has(i)) { hub[i] = true; depth[i] = 0; attach[i] = i; q.push(i); bfs(); }
  // the port pair joining two adjacent nodes u (nearer the hub) and v
  const link = (u, v) => {
    for (const e of state.edges) for (const pa of e.a) for (const pb of e.b) {
      const A = isPending(pa) ? null : findPort(pa), B = isPending(pb) ? null : findPort(pb); if (!A || !B) continue;
      const ia = idx.get(A.node.id), ib = idx.get(B.node.id);
      if (ia === u && ib === v) return { u: A, v: B, feeds: false };
      if (ia === v && ib === u) return { u: B, v: A, feeds: true };
    }
    return null;
  };
  const GX = 90, GY = 100, ROWX = 40, GAP_ROW = 40, PH = 74;
  const kidsOf = u => nb(u).filter(v => parent[v] === u);
  const chainLen = i => { let l = 0, u = i; for (;;) { const k = kidsOf(u); if (!k.length) break; l++; u = k[0]; } return l; };
  const setSides = (i, io, side) => { const n = nodes[i]; n.sides = n.sides || { in: 'left', out: 'right' }; n.sides[io] = side; };
  const orient = (i, slot) => { // rows and chains keep left/right ports; a lone single-port device beside/above/below faces the hub
    const n = nodes[i];
    const single = n.inputs.length + n.outputs.length === 1;
    if (!single || slot === 'left' || slot === 'right') {
      if (slot === 'left' || slot === 'right') {
        const toward = slot === 'left' ? 'right' : 'left', away = slot;
        const L = link(parent[i], i);
        if (L && L.feeds) { setSides(i, 'out', toward); setSides(i, 'in', away); } else { setSides(i, 'in', toward); setSides(i, 'out', away); }
      } else { setSides(i, 'in', 'left'); setSides(i, 'out', 'right'); }
    } else if (slot === 'row') { setSides(i, 'in', 'left'); setSides(i, 'out', 'right'); }
    else if (n.inputs.length) { setSides(i, 'in', slot === 'top' ? 'bottom' : 'right'); setSides(i, 'out', 'right'); } // sink: fed from the hub's output side
    else { setSides(i, 'out', 'left'); setSides(i, 'in', 'left'); }                                                    // source: runs down the hub's input side
    sizeNode(n);
  };
  const portY = (i, P) => portPos(nodes[i], P.side, P.index).y - nodes[i].y;   // port offset inside its icon
  const rel = new Map(), slotOf = new Map();
  // does device i use the same side for its hub link and its onward chain? (then a row placement forces a crossing)
  const sameSide = i => { const L = link(parent[i], i); if (!L) return false; for (const v of kidsOf(i)) { const K = link(i, v); if (K && K.u.side === L.v.side) return true; } return false; };
  const placeChain = (u, slot) => {
    const pu = rel.get(u), nu = nodes[u];
    kidsOf(u).forEach((v, k) => {
      const L = link(u, v);
      orient(v, slot === 'left' || slot === 'right' ? slot : 'row'); slotOf.set(v, slot);
      let dy = L ? portY(u, L.u) - portY(v, L.v) : 0;   // level the joined ports
      if (slot === 'left' || slot === 'right') {
        // the parent's port toward this child faces the hub, so the line has to wrap under the parent: drop the child below it
        const wraps = L && ((slot === 'left') === !L.feeds);
        if (wraps) dy = nu.h + 30 - (L ? portY(v, L.v) : 0);
        const gx = GX + nodeLabelExt(nodes[v], 'in') + nodeLabelExt(nodes[v], 'out') + nodeLabelExt(nu, 'in') + nodeLabelExt(nu, 'out');
        rel.set(v, { x: slot === 'left' ? pu.x - (NODE_W + gx) : pu.x + NODE_W + gx, y: pu.y + dy + k * (PH + GAP_ROW) });
      } else { const rx = ROWX + nodeLabelExt(nodes[v], 'in') + nodeLabelExt(nodes[v], 'out') + nodeLabelExt(nu, 'in') + nodeLabelExt(nu, 'out'); rel.set(v, { x: pu.x + (L && L.feeds ? -(NODE_W + rx) : NODE_W + rx), y: pu.y + dy + k * (PH + GAP_ROW) }); } // rows: sources to the left, sinks to the right
      placeChain(v, slot);
    });
  };
  for (let h = 0; h < N; h++) {
    if (!hub[h]) continue;
    const H = nodes[h]; rel.set(h, { x: 0, y: 0 });
    const direct = []; for (let i = 0; i < N; i++) if (depth[i] === 1 && parent[i] === h) direct.push(i);
    const info = new Map(direct.map(i => { const L = link(h, i); return [i, { L, feeds: L ? L.feeds : false, pidx: L ? L.u.index : 0, pn: L ? (L.u.side === 'in' ? H.inputs.length : H.outputs.length) : 1 }]; }));
    const byPort = (a, b) => info.get(a).pidx - info.get(b).pidx;
    const rows = { top: [], bottom: [] };
    for (const [slot, list] of [['left', direct.filter(i => info.get(i).feeds)], ['right', direct.filter(i => !info.get(i).feeds)]]) {
      let beside = list.slice().sort(byPort);
      // long chains run along the row above or below the hub (keeps the page narrow); short ones sit beside it
      for (const i of beside.slice()) if (chainLen(i) >= 2 && !sameSide(i)) { beside = beside.filter(x => x !== i); rows[info.get(i).pidx < info.get(i).pn / 2 ? 'top' : 'bottom'].push(i); }
      const cap = Math.max(1, Math.ceil((H.h + GAP_ROW) / (PH + GAP_ROW)));
      // too many for the side column: spill to the rows above/below, taking the most extreme ports first and
      // keeping devices whose chain would cross in a row beside the hub
      const extremity = i => Math.abs(info.get(i).pidx + 0.5 - info.get(i).pn / 2);
      const spill = beside.slice().sort((a, b) => (sameSide(a) ? 1 : 0) - (sameSide(b) ? 1 : 0) || extremity(b) - extremity(a) || info.get(b).pidx - info.get(a).pidx);
      for (let k = 0; beside.length > cap && k < spill.length; k++) {
        const i = spill[k]; beside = beside.filter(x => x !== i);
        rows[info.get(i).pidx < info.get(i).pn / 2 ? 'top' : 'bottom'].push(i);
      }
      // beside: level each device with the hub port it uses, pushing down where they would overlap
      let yPrev = -Infinity;
      for (const i of beside) {
        orient(i, slot); slotOf.set(i, slot);
        const inf = info.get(i);
        let y = inf.L ? portY(h, inf.L.u) - portY(i, inf.L.v) : 0;
        if (y < yPrev) y = yPrev;
        const gx = GX + nodeLabelExt(nodes[i], slot === 'left' ? 'out' : 'in') + nodeLabelExt(H, slot === 'left' ? 'in' : 'out');
        rel.set(i, { x: slot === 'left' ? -(NODE_W + gx) : NODE_W + gx, y });
        // a chain partner that has to wrap under this device needs a clear corridor below it
        const wrapsBelow = kidsOf(i).some(v => { const L = link(i, v); return L && ((slot === 'left') === !L.feeds); });
        yPrev = y + nodes[i].h + GAP_ROW + (wrapsBelow ? 30 : 0);
      }
    }
    for (const slot of ['top', 'bottom']) {
      const items = rows[slot]; if (!items.length) continue;
      items.sort((a, b) => (info.get(b).feeds ? 1 : 0) - (info.get(a).feeds ? 1 : 0) || byPort(a, b)); // sources left, sinks right, each in port order
      for (const i of items) orient(i, slot);
      const groupW = i => (chainLen(i) + 1) * NODE_W + chainLen(i) * ROWX;
      const totalW = items.reduce((s, i) => s + groupW(i), 0) + ROWX * (items.length - 1);
      const rowH = Math.max(...items.map(i => nodes[i].h)) + 30;
      let x = H.w / 2 - totalW / 2;
      for (const i of items) {
        const headX = info.get(i).feeds ? x + chainLen(i) * (NODE_W + ROWX) : x;
        rel.set(i, { x: headX, y: slot === 'top' ? -(rowH + GY) : H.h + GY }); slotOf.set(i, slot);
        x += groupW(i) + ROWX;
      }
    }
    for (const i of direct) placeChain(i, slotOf.get(i));
  }
  const cells = new Map();
  for (let h = 0; h < N; h++) if (hub[h]) {
    let minx = 0, miny = 0, maxx = nodes[h].w, maxy = nodes[h].h;
    for (let i = 0; i < N; i++) if (attach[i] === h && rel.has(i)) { const p = rel.get(i); minx = Math.min(minx, p.x); miny = Math.min(miny, p.y); maxx = Math.max(maxx, p.x + nodes[i].w); maxy = Math.max(maxy, p.y + nodes[i].h); }
    cells.set(h, { minx, miny, w: maxx - minx, h: maxy - miny });
  }
  // staircase: each layer of hubs sits below the previous one and starts just right of the previous hub's
  // output side, so trunks run right then down into the next inputs; same-layer hubs stack in port order
  const hubCols = cols.map(c => c.filter(i => hub[i])).filter(c => c.length);
  const STAIR = 140, CGY = 90;
  let y = 0, prevRight = null;
  for (const col of hubCols) {
    let hubX = 0;
    if (prevRight != null) { const leftW = Math.max(...col.map(h => -cells.get(h).minx)); hubX = prevRight + STAIR + leftW; }
    for (const h of col) {
      const c = cells.get(h);
      const hy = y - c.miny;
      for (let i = 0; i < N; i++) if (attach[i] === h && rel.has(i)) { const p = rel.get(i); nodes[i].x = snap(hubX + p.x); nodes[i].y = snap(hy + p.y); }
      y += c.h + CGY;
    }
    prevRight = hubX + NODE_W;
  }
  let ix = 0;
  for (const i of isolated) { const n = nodes[i]; n.sides = { in: 'left', out: 'right' }; sizeNode(n); n.x = snap(ix); n.y = snap(y + 20); ix += NODE_W + ROWX; }
  for (const e of state.edges) delete e.route;
}

// ---------- file I/O ----------
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
function safeName() { return (state.title || 'diagram').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'diagram'; }
function saveJson() { download(safeName() + '.betterplot.json', new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })); toast('Saved ' + safeName() + '.betterplot.json'); }
function loadDoc(obj) {
  const d = blankDoc();
  Object.assign(d, obj);
  d.defaults = Object.assign(blankDoc().defaults, obj.defaults || {});
  for (const n of d.nodes) { if (!TYPES[n.type]) n.type = 'gin'; n.inputs = n.inputs || []; n.outputs = n.outputs || []; n.sides = n.sides || { in: 'left', out: 'right' }; sizeNode(n); }
  d.edges = (d.edges || []).filter(e => e.a && e.b);
  state = d; ui.sel.clear(); undoStack.length = 0; redoStack.length = 0;
  refresh(true); fitView();
}
$('#fileOpen').addEventListener('change', ev => {
  const f = ev.target.files[0]; if (!f) return;
  f.text().then(txt => { try { loadDoc(JSON.parse(txt)); toast('Opened ' + f.name); } catch (e) { toast('That file is not a BetterPlot diagram.'); } });
  ev.target.value = '';
});

// ---------- export ----------
const PAGES = { letter: [8.5, 11], legal: [8.5, 14], tabloid: [11, 17], a4: [8.27, 11.69], a3: [11.69, 16.54], a5: [5.83, 8.27] };
function exportPlan() {
  const page = $('#exPage').value, dpi = +$('#exDpi').value, fit = $('#exFit').checked, margin = +$('#exMargin').value;
  const b = contentBounds(); b.x -= 20; b.y -= 20; b.w += 40; b.h += 40;
  let inW, inH, scale, ox, oy;   // scale: inches per diagram pixel; ox/oy: inch offset of the diagram origin
  if (page === 'auto') { scale = 1 / 96; inW = b.w * scale + 0.4; inH = b.h * scale + 0.4; ox = 0.2 - b.x * scale; oy = 0.2 - b.y * scale; }
  else {
    let [pw, ph] = PAGES[page];
    const orient = $('#exOrient').value;
    if (orient === 'landscape' || (orient === 'auto' && b.w > b.h)) [pw, ph] = [ph, pw];
    inW = pw; inH = ph;
    const aw = pw - 2 * margin, ah = ph - 2 * margin;
    scale = fit ? Math.min(aw / b.w, ah / b.h) : 1 / 96;
    ox = margin + (aw - b.w * scale) / 2 - b.x * scale; oy = margin + (ah - b.h * scale) / 2 - b.y * scale;
  }
  return { inW, inH, scale, ox, oy, dpi, pxW: Math.round(inW * dpi), pxH: Math.round(inH * dpi), page, bounds: b };
}
function updateExportInfo() {
  const page = $('#exPage').value;
  $$('.exPageOpt').forEach(el => el.style.display = page === 'auto' ? 'none' : '');
  $('#exTransRow').style.display = $('#exFmt').value === 'png' ? '' : 'none';
  const P = exportPlan();
  const pct = Math.round(P.scale * 96 * 100);
  $('#exInfo').textContent = P.inW.toFixed(2) + ' × ' + P.inH.toFixed(2) + ' in · ' + P.pxW + ' × ' + P.pxH + ' px · diagram at ' + pct + '%' +
    (P.page !== 'auto' && !$('#exFit').checked && pct === 100 && (P.bounds.w / 96 > P.inW || P.bounds.h / 96 > P.inH) ? ' — larger than the page, it will be cropped' : '');
}
function buildExportSvg(th, P, showGrid, transparent) {
  const root = document.createElementNS(NS, 'svg');
  root.setAttribute('xmlns', NS);
  root.setAttribute('width', P.pxW); root.setAttribute('height', P.pxH);
  root.setAttribute('viewBox', '0 0 ' + P.inW + ' ' + P.inH);
  root.setAttribute('font-family', FONT);
  if (!transparent) el('rect', { x: 0, y: 0, width: P.inW, height: P.inH, fill: th.paper }, root);
  th = Object.assign({}, th, { canvas: transparent ? 'none' : th.paper });
  const clip = el('clipPath', { id: 'pageClip' }, el('defs', {}, root));
  el('rect', { x: 0, y: 0, width: P.inW, height: P.inH }, clip);
  const outer = el('g', { 'clip-path': 'url(#pageClip)' }, root);   // clip in page space, then place the diagram inside
  const cont = el('g', { transform: 'translate(' + P.ox + ' ' + P.oy + ') scale(' + P.scale + ')' }, outer);
  ['lGrid', 'lShapes', 'lEdges', 'lNodes'].forEach(c => el('g', { class: c }, cont));
  if (showGrid) { const gl = cont.querySelector('.lGrid'); renderGrid(gl, th, state.grid, true); const r = gl.querySelector('rect'); const b = P.bounds; r.setAttribute('x', b.x); r.setAttribute('y', b.y); r.setAttribute('width', b.w); r.setAttribute('height', b.h); }
  renderShapes(cont.querySelector('.lShapes'), th, false);
  renderEdges(cont.querySelector('.lEdges'), th, false);
  renderNodes(cont.querySelector('.lNodes'), th, false);
  return root;
}
function svgToCanvas(svgEl, w, h) {
  return new Promise((resolve, reject) => {
    const xml = new XMLSerializer().serializeToString(svgEl);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('render failed')); };
    img.src = url;
  });
}
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
async function doExport() {
  const fmt = $('#exFmt').value, th = THEMES[$('#exTheme').value];
  const P = exportPlan();
  if (P.pxW * P.pxH > 120e6) { toast('That page and resolution is too large to render in the browser — lower the resolution'); return; }
  const svgEl = buildExportSvg(th, P, $('#exGrid').checked, fmt === 'png' && $('#exTrans').checked);
  $('#dlgExport').close();
  setStatus('Exporting…');
  try {
    const canvas = await svgToCanvas(svgEl, P.pxW, P.pxH);
    if (fmt === 'png') {
      canvas.toBlob(blob => { download(safeName() + '.png', blob); toast('Exported ' + safeName() + '.png'); setStatus('Ready'); }, 'image/png');
      return;
    }
    if (!window.jspdf) {
      try { await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); }
      catch (e) {
        const win = window.open('', '_blank');
        if (!win) { toast('PDF library unavailable offline and the print window was blocked — export PNG instead'); setStatus('Ready'); return; }
        win.document.write('<!DOCTYPE html><title>' + esc(state.title) + '</title><style>body{margin:0;background:' + th.paper + '}img{width:' + P.inW + 'in;height:' + P.inH + 'in;display:block}@page{size:' + P.inW + 'in ' + P.inH + 'in;margin:0}</style><img src="' + canvas.toDataURL('image/png') + '">');
        win.document.close(); win.focus(); setTimeout(() => win.print(), 300);
        setStatus('Ready'); toast('PDF library unavailable offline — use the print dialog to save as PDF'); return;
      }
    }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: P.inW > P.inH ? 'landscape' : 'portrait', unit: 'in', format: [P.inW, P.inH], compress: true });
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, P.inW, P.inH, undefined, 'FAST');
    pdf.save(safeName() + '.pdf');
    toast('Exported ' + safeName() + '.pdf');
  } catch (e) { console.error(e); toast('Export failed: ' + e.message); }
  setStatus('Ready');
}

// ---------- toolbar ----------
document.addEventListener('click', ev => {
  const tb = ev.target.closest('[data-tool]'); if (tb) { setTool(tb.dataset.tool); return; }
  const b = ev.target.closest('header [data-act], footer [data-act], dialog [data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'new') { if (!state.nodes.length && !state.shapes.length || confirm('Start a new diagram? Unsaved changes will be lost.')) { state = blankDoc(); ui.sel.clear(); undoStack.length = 0; redoStack.length = 0; ui.view = { x: 80, y: 80, z: 1 }; setView(); refresh(true); } }
  else if (act === 'open') $('#fileOpen').click();
  else if (act === 'save') saveJson();
  else if (act === 'undo') undo();
  else if (act === 'redo') redo();
  else if (act === 'arrange') autoArrange('linear');
  else if (act === 'arrangeFan') autoArrange('fanout');
  else if (act === 'clearPaths') {
    if (!state.edges.length) { toast('There are no paths to delete'); return; }
    if (!confirm('Delete all ' + state.edges.length + ' signal path' + (state.edges.length === 1 ? '' : 's') + '? Icons and shapes stay. You can undo this.')) return;
    pushUndo(); const n = state.edges.length; state.edges = []; pruneSelection(); refresh(true); toast('Deleted ' + n + ' path' + (n === 1 ? '' : 's'));
  }
  else if (act === 'zoomSel') zoomToSelection();
  else if (act === 'grid') { state.showGrid = !state.showGrid; refresh(false); }
  else if (act === 'snap') { state.snap = !state.snap; refresh(false); }
  else if (act === 'export') { $('#exTheme').value = 'light'; updateExportInfo(); $('#dlgExport').showModal(); }
  else if (act === 'exCancel') $('#dlgExport').close();
  else if (act === 'exGo') doExport();
  else if (act === 'theme') { ui.theme = ui.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('betterplot.theme', ui.theme); } catch (e) {} applyTheme(); refresh(false); }
  else if (act === 'zoomIn') zoomBy(1.25);
  else if (act === 'zoomOut') zoomBy(0.8);
  else if (act === 'fit') fitView();
});
$('#dlgExport').addEventListener('change', updateExportInfo);

// ---------- sample diagram ----------
function sampleDoc() {
  const d = blankDoc(); d.title = 'Sample studio';
  const cam1 = createNode('camera', 0, 0), cam2 = createNode('camera', 0, 120), pc = createNode('computer', 0, 240);
  const sw = createNode('atem1', 380, 40), rec = createNode('hyperdeck', 780, 0), mon = createNode('monitor', 780, 160), tv = createNode('tv', 780, 300);
  cam1.name = 'Camera 1'; cam2.name = 'Camera 2'; pc.name = 'Graphics PC'; mon.name = 'Multiview monitor'; tv.name = 'Lobby TV';
  tv.inputs = makePorts(TYPES.tv, 'in', 2); sizeNode(tv);
  cam1.outputs[0].sig = 'SDI 1080p59.94'; cam2.outputs[0].sig = 'SDI 1080p59.94'; pc.outputs[0].sig = 'HDMI';
  sw.inputs[0].sig = 'CAM 1'; sw.inputs[1].sig = 'CAM 2'; sw.inputs[2].sig = 'GFX';
  d.nodes.push(cam1, cam2, pc, sw, rec, mon, tv);
  const E = (a, b, extra) => Object.assign({ id: nid(), a: [a], b: [b], stroke: 'auto', width: 2, dash: 'solid', count: 1, label: '' }, extra || {});
  d.edges.push(E(cam1.outputs[0].id, sw.inputs[0].id), E(cam2.outputs[0].id, sw.inputs[1].id), E(pc.outputs[0].id, sw.inputs[2].id, { dash: 'dashed' }),
    E(sw.outputs[0].id, rec.inputs[0].id, { label: 'PGM' }), E(sw.outputs[6].id, mon.inputs[0].id, { stroke: '#3596db' }),
    { id: nid(), a: [sw.outputs[1].id, sw.outputs[2].id], b: [tv.inputs[0].id, tv.inputs[1].id], stroke: 'auto', width: 2, dash: 'solid', count: 2, label: 'AUX' });
  return d;
}

// ---------- init ----------
(function init() {
  try { const t = localStorage.getItem('betterplot.theme') || localStorage.getItem('videodraw.theme'); if (t === 'light' || t === 'dark') ui.theme = t; } catch (e) {}
  applyTheme();
  renderPalette();
  setTool('select');
  let loaded = false;
  try { const raw = localStorage.getItem('betterplot.doc') || localStorage.getItem('videodraw.doc'); if (raw) { const obj = JSON.parse(raw); if (obj && obj.nodes) { loadDoc(obj); loaded = true; } } } catch (e) {}
  if (!loaded) loadDoc(sampleDoc());
  setView();
  window.addEventListener('resize', () => renderOverlay(overlay, theme()));
})();
