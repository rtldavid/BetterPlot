'use strict';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const NS = 'http://www.w3.org/2000/svg';
const NODE_W = 200, HEAD = 26, PITCH = 20, PAD = 14, STUB = 24, G = 10, MARGIN = 14, TURN = 12, TB = 16;
const FONT = '-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
let uidCounter = 1;
const nid = () => 'k' + (uidCounter++).toString(36) + Math.random().toString(36).slice(2, 6);

const THEMES = {
  dark: { bg:'#2f2f2f', panel:'#3a3a3a', panel2:'#333333', chrome:'#2b2b2b',
    line:'rgba(255,255,255,.09)', line2:'rgba(255,255,255,.18)', text:'#e8e8e8', dim:'#9e9e9e',
    accent:'#3596db', accent2:'#2980b9', soft:'rgba(53,150,219,.12)', live:'#5cb85c', offline:'#e35b5b',
    grid:'rgba(255,255,255,.07)', paper:'#2f2f2f', warn:'#f2c230' },
  light: { bg:'#c6c6c6', panel:'#dcdcdc', panel2:'#ebebeb', chrome:'#d2d2d2',
    line:'rgba(0,0,0,.12)', line2:'rgba(0,0,0,.26)', text:'#1e1e1e', dim:'#5e5e5e',
    accent:'#2980b9', accent2:'#1f6a9a', soft:'rgba(41,128,185,.12)', live:'#3f9a3f', offline:'#c94444',
    grid:'rgba(0,0,0,.09)', paper:'#ffffff', warn:'#d9a400' }
};
const CSS_MAP = { bg:'--bg', panel:'--panel', panel2:'--panel-2', chrome:'--chrome', line:'--line', line2:'--line-2',
  text:'--text', dim:'--text-dim', accent:'--accent', accent2:'--accent-2', soft:'--accent-soft', live:'--live', offline:'--offline' };

// Icon primitives. inputs/outputs = defaults; cfg = user can change counts.
const TYPES = {
  camera:    { name:'Camera',             cat:'Sources',    inputs:0, outputs:1, icon:'camera' },
  computer:  { name:'Computer',           cat:'Sources',    inputs:0, outputs:1, cfgOut:true, icon:'computer' },
  gin:       { name:'Generic input',      cat:'Generic',    inputs:0, outputs:1, icon:'gin' },
  gout:      { name:'Generic output',     cat:'Generic',    inputs:1, outputs:0, icon:'gout' },
  router:    { name:'Router matrix',      cat:'Switching',  inputs:8, outputs:8, cfgIn:true, cfgOut:true, icon:'router' },
  vswitch:   { name:'Video switch',       cat:'Switching',  inputs:8, outputs:2, cfgIn:true, cfgOut:true, icon:'vswitch', outLabels:['Program','Multiview'] },
  atem1:     { name:'ATEM 1 Constellation', cat:'Switching', inputs:12, outputs:7, icon:'atem1',
               inLabels:['IN 1','IN 2','IN 3','IN 4','IN 5','IN 6','IN 7','IN 8','IN 9','IN 10','Audio L','Audio R'],
               outLabels:['OUT 1','OUT 2','OUT 3','OUT 4','OUT 5','OUT 6','Multiview'] },
  atemmini:  { name:'ATEM Mini',          cat:'Switching',  inputs:4, outputs:2, icon:'atemmini' },
  da:        { name:'DA',                 cat:'Distribution', inputs:1, outputs:8, cfgOut:true, icon:'da' },
  conv:      { name:'SDI / HDMI converter', cat:'Distribution', inputs:1, outputs:1, cfgIn:true, cfgOut:true, icon:'conv' },
  hyperdeck: { name:'HyperDeck Studio',   cat:'Recording',  inputs:1, outputs:2, icon:'hyperdeck',
               inLabels:['SDI IN'], outLabels:['HDMI OUT','SDI OUT'] },
  recorder:  { name:'Recorder',           cat:'Recording',  inputs:1, outputs:0, cfgIn:true, cfgOut:true, icon:'recorder' },
  tv:        { name:'TV',                 cat:'Displays',   inputs:1, outputs:0, cfgIn:true, cfgOut:true, icon:'tv' },
  projector: { name:'Projector',          cat:'Displays',   inputs:1, outputs:0, cfgIn:true, cfgOut:true, icon:'projector' },
  monitor:   { name:'Monitor',            cat:'Displays',   inputs:1, outputs:0, cfgIn:true, cfgOut:true, icon:'monitor' },
  // Electrical layout primitives. Power arrives on LINE and feeds on to the next device from LOAD;
  // inPrefix/outPrefix name any ports the user adds beyond the defaults.
  panel:     { name:'Breaker panel',      cat:'Electrical', inputs:1, outputs:12, cfgIn:true, cfgOut:true, icon:'panel', inPrefix:'SERVICE', outPrefix:'CKT' },
  jbox:      { name:'Junction box',       cat:'Electrical', inputs:1, outputs:3, cfgIn:true, cfgOut:true, icon:'jbox', inPrefix:'LINE', outPrefix:'LOAD' },
  gang1:     { name:'Single gang box',    cat:'Electrical', inputs:1, outputs:1, cfgIn:true, cfgOut:true, icon:'gang1', inPrefix:'LINE', outPrefix:'LOAD' },
  gang2:     { name:'Double gang box',    cat:'Electrical', inputs:1, outputs:2, cfgIn:true, cfgOut:true, icon:'gang2', inPrefix:'LINE', outPrefix:'LOAD' },
  gang3:     { name:'Triple gang box',    cat:'Electrical', inputs:1, outputs:3, cfgIn:true, cfgOut:true, icon:'gang3', inPrefix:'LINE', outPrefix:'LOAD' },
  gang4:     { name:'Four gang box',      cat:'Electrical', inputs:1, outputs:4, cfgIn:true, cfgOut:true, icon:'gang4', inPrefix:'LINE', outPrefix:'LOAD' },
  recep:     { name:'Duplex receptacle',  cat:'Electrical', inputs:1, outputs:1, cfgIn:true, cfgOut:true, icon:'recep', inPrefix:'LINE', outPrefix:'LOAD' },
  gfci:      { name:'GFCI receptacle',    cat:'Electrical', inputs:1, outputs:1, cfgIn:true, cfgOut:true, icon:'gfci', inPrefix:'LINE', outPrefix:'LOAD' },
  sw1:       { name:'Single-pole switch', cat:'Electrical', inputs:1, outputs:1, cfgIn:true, cfgOut:true, icon:'sw1', inPrefix:'LINE', outPrefix:'LOAD' },
  sw3:       { name:'3-way switch',       cat:'Electrical', inputs:1, outputs:2, cfgIn:true, cfgOut:true, icon:'sw3', inPrefix:'COM', outPrefix:'TRAVELER' },
  dimmer:    { name:'Dimmer',             cat:'Electrical', inputs:1, outputs:1, cfgIn:true, cfgOut:true, icon:'dimmer', inPrefix:'LINE', outPrefix:'LOAD' },
  light:     { name:'Light fixture',      cat:'Electrical', inputs:1, outputs:1, cfgIn:true, cfgOut:true, icon:'light', inPrefix:'LINE', outPrefix:'LOAD' },
  fan:       { name:'Ceiling fan',        cat:'Electrical', inputs:1, outputs:0, cfgIn:true, cfgOut:true, icon:'fan', inPrefix:'LINE', outPrefix:'LOAD' },
};
const CAT_ORDER = ['Sources','Switching','Distribution','Recording','Displays','Electrical','Generic'];

// 40x40 line-art glyphs, stroke = currentColor
const ICONS = {
  camera: '<rect x="5" y="14" width="20" height="14" rx="2"/><path d="M25 19l10-5v12l-10-5z"/><circle cx="15" cy="21" r="4"/><path d="M9 14V9h8"/>',
  computer: '<rect x="6" y="8" width="28" height="18" rx="2"/><path d="M20 26v5M13 31h14"/><path d="M11 13h6" opacity=".6"/>',
  gin: '<path d="M8 11v18"/><path d="M8 20h24M27 15l5 5-5 5"/>',
  gout: '<path d="M32 11v18"/><path d="M6 20h22M23 15l5 5-5 5"/>',
  da: '<path d="M4 20h10"/><path d="M14 20h22M14 20l10-9h12M14 20l10 9h12M14 20l10-4h12M14 20l10 4h12"/>',
  router: '<path d="M8 12h24M8 20h24M8 28h24M12 8v24M20 8v24M28 8v24"/><circle cx="12" cy="20" r="2.2" fill="currentColor"/><circle cx="20" cy="12" r="2.2" fill="currentColor"/><circle cx="28" cy="28" r="2.2" fill="currentColor"/>',
  vswitch: '<path d="M5 12h9l10 8h10M5 20h9M5 28h9l10-8"/><circle cx="24" cy="20" r="2.4" fill="currentColor"/>',
  tv: '<rect x="6" y="11" width="28" height="19" rx="2"/><path d="M13 34h14M14 11l6-6 6 6"/>',
  projector: '<rect x="5" y="14" width="22" height="12" rx="2"/><circle cx="21" cy="20" r="3"/><path d="M27 17l8-4v14l-8-4M9 26v4M23 26v4"/>',
  monitor: '<rect x="6" y="8" width="28" height="18" rx="2"/><path d="M20 26v5M13 31h14M6 22h28"/>',
  recorder: '<rect x="5" y="10" width="30" height="20" rx="2"/><circle cx="14" cy="20" r="4"/><circle cx="26" cy="20" r="4"/><path d="M14 25h12"/>',
  conv: '<rect x="5" y="12" width="30" height="16" rx="2"/><path d="M10 17h14l-3-3M24 17l-3 3M30 23H16l3-3M16 23l3 3"/>',
  atem1: '<rect x="3" y="14" width="34" height="12" rx="1"/><path d="M7 18h2M11 18h2M15 18h2M19 18h2M23 18h2M7 22h2M11 22h2M15 22h2M19 22h2M23 22h2"/><rect x="29" y="17" width="5" height="6"/>',
  hyperdeck: '<rect x="3" y="14" width="34" height="12" rx="1"/><rect x="6" y="17" width="12" height="6"/><circle cx="30" cy="20" r="3"/><path d="M21 18h5M21 22h5"/>',
  atemmini: '<rect x="4" y="12" width="32" height="16" rx="2"/><path d="M8 17h3M13 17h3M18 17h3M23 17h3M8 23h3M13 23h3M18 23h3"/><rect x="29" y="16" width="4" height="9"/>',
  // electrical
  panel: '<rect x="9" y="3" width="22" height="34" rx="1"/><path d="M13 9h6M21 9h6M13 14h6M21 14h6M13 19h6M21 19h6M13 24h6M21 24h6M13 29h6M21 29h6"/><path d="M20 7v24" opacity=".5"/>',
  jbox: '<path d="M13 5h14l8 8v14l-8 8H13l-8-8V13z"/><circle cx="20" cy="20" r="2.2"/><path d="M13 5l7 7 7-7M5 27l7-7M35 27l-7-7" opacity=".4"/>',
  gang1: '<rect x="13" y="5" width="14" height="30" rx="1"/><circle cx="20" cy="9.5" r="1.3"/><circle cx="20" cy="30.5" r="1.3"/><rect x="16" y="14" width="8" height="12" rx=".5" opacity=".5"/>',
  gang2: '<rect x="6" y="5" width="28" height="30" rx="1"/><path d="M20 5v30"/><circle cx="13" cy="9.5" r="1.3"/><circle cx="13" cy="30.5" r="1.3"/><circle cx="27" cy="9.5" r="1.3"/><circle cx="27" cy="30.5" r="1.3"/>',
  gang3: '<rect x="2" y="7" width="36" height="26" rx="1"/><path d="M14 7v26M26 7v26"/><circle cx="8" cy="11" r="1.2"/><circle cx="8" cy="29" r="1.2"/><circle cx="20" cy="11" r="1.2"/><circle cx="20" cy="29" r="1.2"/><circle cx="32" cy="11" r="1.2"/><circle cx="32" cy="29" r="1.2"/>',
  gang4: '<rect x="1" y="8" width="38" height="24" rx="1"/><path d="M10.5 8v24M20 8v24M29.5 8v24"/><circle cx="5.7" cy="12" r="1.1"/><circle cx="5.7" cy="28" r="1.1"/><circle cx="15.3" cy="12" r="1.1"/><circle cx="15.3" cy="28" r="1.1"/><circle cx="24.7" cy="12" r="1.1"/><circle cx="24.7" cy="28" r="1.1"/><circle cx="34.3" cy="12" r="1.1"/><circle cx="34.3" cy="28" r="1.1"/>',
  recep: '<rect x="11" y="3" width="18" height="34" rx="2"/><path d="M16.5 8.5v6M23.5 8.5v6M16.5 23v6M23.5 23v6"/><circle cx="20" cy="17.5" r="1.3"/><circle cx="20" cy="32" r="1.3"/>',
  gfci: '<rect x="11" y="3" width="18" height="34" rx="2"/><path d="M16.5 7v5M23.5 7v5M16.5 28v5M23.5 28v5"/><rect x="15" y="15.5" width="10" height="3.5" rx=".5"/><rect x="15" y="21" width="10" height="3.5" rx=".5"/>',
  sw1: '<rect x="11" y="3" width="18" height="34" rx="2"/><rect x="16.5" y="14" width="7" height="12" rx="1"/><path d="M16.5 20h7"/><circle cx="20" cy="8" r="1.2"/><circle cx="20" cy="32" r="1.2"/>',
  sw3: '<rect x="4" y="3" width="18" height="34" rx="2"/><rect x="9.5" y="14" width="7" height="12" rx="1"/><path d="M9.5 20h7"/><path d="M22 13h14M22 20h14M22 27h14"/>',
  dimmer: '<rect x="11" y="3" width="18" height="34" rx="2"/><circle cx="20" cy="20" r="6.5"/><path d="M20 13.5v4"/><circle cx="20" cy="7" r="1.2"/><circle cx="20" cy="33" r="1.2"/>',
  light: '<circle cx="20" cy="20" r="10"/><path d="M20 4v32M4 20h32"/>',
  fan: '<ellipse cx="20" cy="9.5" rx="3.5" ry="6.5"/><ellipse cx="20" cy="30.5" rx="3.5" ry="6.5"/><ellipse cx="9.5" cy="20" rx="6.5" ry="3.5"/><ellipse cx="30.5" cy="20" rx="6.5" ry="3.5"/><circle cx="20" cy="20" r="3"/>',
};
function iconSvg(key, cls) {
  return '<svg viewBox="0 0 40 40" class="' + (cls || '') + '">' + ICONS[key] + '</svg>';
}

// ---------- document state ----------
let state = blankDoc();
function blankDoc() {
  return { title:'Untitled diagram', nodes:[], edges:[], shapes:[], grid:20, showGrid:true, snap:true,
    defaults:{ stroke:'auto', width:2, dash:'solid', conductors:0 } };
}
const ui = { theme:'dark', tool:'select', sel:new Set(), view:{ x:80, y:80, z:1 }, hoverPort:null, space:false };
let routes = new Map();
const undoStack = [], redoStack = [];

function pushUndo() { undoStack.push(JSON.stringify(state)); if (undoStack.length > 120) undoStack.shift(); redoStack.length = 0; }
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(state)); state = JSON.parse(undoStack.pop()); pruneSelection(); refresh(true); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(state)); state = JSON.parse(redoStack.pop()); pruneSelection(); refresh(true); }

function snap(v) { return state.snap ? Math.round(v / state.grid) * state.grid : Math.round(v); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

// ---------- ports & nodes ----------
function defaultLabel(side, i, n) {
  const base = side === 'in' ? 'IN' : 'OUT';
  return n === 1 ? base : base + ' ' + (i + 1);
}
function makePorts(t, side, n, old) {
  const preset = side === 'in' ? t.inLabels : t.outLabels, prefix = side === 'in' ? t.inPrefix : t.outPrefix;
  const arr = [];
  for (let i = 0; i < n; i++) {
    const o = old && old[i];
    const label = (preset && preset[i]) || (prefix ? (n === 1 ? prefix : prefix + ' ' + (i + 1)) : defaultLabel(side, i, n));
    arr.push({ id: o ? o.id : nid(), label: o ? o.label : label, sig: o ? o.sig : '' });
  }
  return arr;
}
const SIDE_DIR = { right: 0, bottom: 1, left: 2, top: 3 };           // outward direction of each node side (E S W N)
function portSide(n, io) {
  const list = io === 'in' ? n.inputs : n.outputs;
  const want = n.sides && n.sides[io];
  if (list.length === 1 && want && SIDE_DIR[want] != null) return want;
  return io === 'in' ? 'left' : 'right';
}
function nodeLayout(n) {
  const inS = portSide(n, 'in'), outS = portSide(n, 'out');
  const rowsIn = (inS === 'left' || inS === 'right') ? n.inputs.length : 0;
  const rowsOut = (outS === 'left' || outS === 'right') ? n.outputs.length : 0;
  const top = inS === 'top' || outS === 'top', bottom = inS === 'bottom' || outS === 'bottom';
  return { inS, outS, rows: Math.max(rowsIn, rowsOut, 1), top, bottom };
}
// Port centres always land on the same 20px phase (node.y + 50 + 20k), so any two ports can be
// brought level by moving an icon on the snap grid.
function sizeNode(n) {
  n.w = NODE_W;
  const L = nodeLayout(n);
  n.h = HEAD + 2 * PAD + L.rows * PITCH + (L.top ? TB : 0) + (L.bottom ? TB : 0);
}
function createNode(type, x, y) {
  const t = TYPES[type];
  const n = { id: nid(), type, x, y, name: t.name, inputs: makePorts(t, 'in', t.inputs), outputs: makePorts(t, 'out', t.outputs), sides: { in: 'left', out: 'right' } };
  sizeNode(n);
  return n;
}
function setPortCount(n, side, count) {
  const t = TYPES[n.type];
  count = clamp(Math.round(count), 0, 64);
  const key = side === 'in' ? 'inputs' : 'outputs';
  const old = n[key];
  n[key] = makePorts(t, side, count, old);
  const removed = new Set(old.slice(count).map(p => p.id));
  if (removed.size) {
    for (const e of state.edges) { e.a = e.a.filter(pid => !removed.has(pid)); e.b = e.b.filter(pid => !removed.has(pid)); }
    state.edges = state.edges.filter(e => hasReal(e.a) && hasReal(e.b));
  }
  sizeNode(n);
}
function portPos(n, io, i) {
  const L = nodeLayout(n);
  const side = io === 'in' ? L.inS : L.outS;
  if (side === 'top') return { x: n.x + n.w / 2, y: n.y, side };
  if (side === 'bottom') return { x: n.x + n.w / 2, y: n.y + n.h, side };
  const list = io === 'in' ? n.inputs : n.outputs;
  const top = n.y + HEAD + PAD + (L.top ? TB : 0) + Math.floor((L.rows - list.length) / 2) * PITCH;
  return { x: side === 'left' ? n.x : n.x + n.w, y: top + PITCH * (i + 0.5), side };
}
function labelExt(port, side) { return (port.sig && (side === 'left' || side === 'right')) ? Math.ceil(port.sig.length * 5.4 + 8) : 0; }
function nodeLabelExt(n, io) { const side = portSide(n, io); return Math.max(0, ...(io === 'in' ? n.inputs : n.outputs).map(p => labelExt(p, side))); }
const isPending = ref => typeof ref === 'string' && ref.startsWith('pending:');
const hasReal = list => list.some(r => !isPending(r));
function findPort(pid) {
  for (const n of state.nodes) {
    let i = n.inputs.findIndex(p => p.id === pid);
    if (i >= 0) return { node: n, side: 'in', index: i, port: n.inputs[i] };
    i = n.outputs.findIndex(p => p.id === pid);
    if (i >= 0) return { node: n, side: 'out', index: i, port: n.outputs[i] };
  }
  return null;
}
function nodeById(id) { return state.nodes.find(n => n.id === id); }
function edgeById(id) { return state.edges.find(e => e.id === id); }
function shapeById(id) { return state.shapes.find(s => s.id === id); }
function itemById(id) { return nodeById(id) || edgeById(id) || shapeById(id); }
function shapeBox(s) {
  if (s.kind === 'line') return { x: Math.min(s.x, s.x2), y: Math.min(s.y, s.y2), w: Math.abs(s.x2 - s.x), h: Math.abs(s.y2 - s.y) };
  return { x: s.x, y: s.y, w: s.w, h: s.h };
}
function pruneSelection() {
  for (const id of Array.from(ui.sel)) if (!itemById(id)) ui.sel.delete(id);
}
function dashArray(dash, w) {
  if (dash === 'dashed') return (w * 4) + ' ' + (w * 3);
  if (dash === 'dotted') return w + ' ' + (w * 2.2);
  if (dash === 'dashdot') return (w * 5) + ' ' + (w * 2.5) + ' ' + w + ' ' + (w * 2.5);
  return null;
}
function colorOf(c, th) { return (!c || c === 'auto') ? th.text : c; }
