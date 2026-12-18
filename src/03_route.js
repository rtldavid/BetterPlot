// ---------- orthogonal routing ----------
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // E S W N
const OVERLAP = 4, CROSS = 30;

class Heap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) { const k = this.k, v = this.v; k.push(key); v.push(val); let i = k.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= k[i]) break; [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]]; i = p; } }
  pop() { const k = this.k, v = this.v; const top = v[0]; const lk = k.pop(), lv = v.pop();
    if (k.length) { k[0] = lk; v[0] = lv; let i = 0; const n = k.length;
      for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < n && k[l] < k[m]) m = l; if (r < n && k[r] < k[m]) m = r; if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]]; i = m; } }
    return top; }
  get size() { return this.k.length; }
}

function buildGrid() {
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const add = (x, y, w, h) => { minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x + w); maxy = Math.max(maxy, y + h); };
  for (const n of state.nodes) add(n.x, n.y, n.w, n.h);
  for (const s of state.shapes) { const b = shapeBox(s); add(b.x, b.y, b.w, b.h); }
  if (minx === Infinity) return null;
  const PAD = 260;
  minx = Math.floor((minx - PAD) / G) * G; miny = Math.floor((miny - PAD) / G) * G;
  maxx = Math.ceil((maxx + PAD) / G) * G; maxy = Math.ceil((maxy + PAD) / G) * G;
  const cols = Math.round((maxx - minx) / G) + 1, rows = Math.round((maxy - miny) / G) + 1;
  const N = cols * rows;
  const grid = { cols, rows, minx, miny, blocked: new Uint8Array(N), usedH: new Uint8Array(N), usedV: new Uint8Array(N), adj: new Uint8Array(N), near: new Uint8Array(N),
    g: new Float64Array(N * 4), came: new Int32Array(N * 4), closed: new Uint8Array(N * 4) };
  const mark = (arr, x0, y0, x1, y1) => {
    const cx0 = clamp(Math.ceil((x0 - minx) / G), 0, cols - 1), cx1 = clamp(Math.floor((x1 - minx) / G), 0, cols - 1);
    const cy0 = clamp(Math.ceil((y0 - miny) / G), 0, rows - 1), cy1 = clamp(Math.floor((y1 - miny) / G), 0, rows - 1);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) arr[cy * cols + cx] = 1;
  };
  const boxes = state.nodes.map(n => [n.x, n.y, n.x + n.w, n.y + n.h]); // drawn shapes are annotation: paths ignore them
  // cells close to an icon cost extra, so vertical runs settle in the corridor between icons instead of hugging the labels
  for (const b of boxes) mark(grid.near, b[0] - MARGIN - 40, b[1] - MARGIN - 40, b[2] + MARGIN + 40, b[3] + MARGIN + 40);
  for (const b of boxes) mark(grid.blocked, b[0] - MARGIN, b[1] - MARGIN, b[2] + MARGIN, b[3] + MARGIN);
  grid.toCell = (x, y) => [clamp(Math.round((x - minx) / G), 0, cols - 1), clamp(Math.round((y - miny) / G), 0, rows - 1)];
  grid.toPt = (cx, cy) => ({ x: minx + cx * G, y: miny + cy * G });
  return grid;
}

function astar(grid, s, e, sdir, edir, soft) {
  const { cols, rows, blocked, usedH, usedV, adj, near, g, came, closed } = grid;
  g.fill(Infinity); came.fill(-1); closed.fill(0);
  const sCell = s[1] * cols + s[0], eCell = e[1] * cols + e[0];
  const h = c => Math.abs((c % cols) - e[0]) + Math.abs(((c / cols) | 0) - e[1]);
  const heap = new Heap();
  const sIdx = sCell * 4 + sdir; g[sIdx] = 0; heap.push(h(sCell), sIdx);
  let expanded = 0;
  while (heap.size) {
    const idx = heap.pop();
    if (closed[idx]) continue;
    closed[idx] = 1;
    const cell = idx >> 2, dir = idx & 3;
    if (cell === eCell && (edir < 0 || dir === edir)) {
      const cells = []; let i = idx; while (i >= 0) { cells.push(i >> 2); i = came[i]; }
      return cells.reverse();
    }
    if (++expanded > 400000) return null;
    const x = cell % cols, y = (cell - x) / cols;
    for (let d = 0; d < 4; d++) {
      if (d === ((dir + 2) & 3)) continue;
      const nx = x + DX[d], ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nc = ny * cols + nx;
      const hardBlocked = blocked[nc] && nc !== eCell && nc !== sCell;
      if (hardBlocked && !soft) continue;
      const nIdx = nc * 4 + d;
      if (closed[nIdx]) continue;
      // running along another path costs a little; crossing one costs a lot; in soft mode icons cost a lot more
      const along = (d & 1) ? usedV[nc] : usedH[nc], across = (d & 1) ? usedH[nc] : usedV[nc];
      const cost = g[idx] + 1 + (d !== dir ? TURN : 0) + along * OVERLAP + across * CROSS + adj[nc] + near[nc] * 2 + (hardBlocked ? 150 : 0);
      if (cost < g[nIdx]) { g[nIdx] = cost; came[nIdx] = idx; heap.push(cost + h(nc), nIdx); }
    }
  }
  return null;
}

function endGeom(edge, key) {
  const refs = edge[key].map(r => isPending(r) ? null : findPort(r)).filter(Boolean);
  const pending = edge[key].filter(isPending);
  if (!refs.length) return null;
  const pts = refs.map(r => portPos(r.node, r.side, r.index));
  const out = refs[0].side === 'out';
  const outward = SIDE_DIR[pts[0].side];
  const dir = out ? outward : (outward + 2) & 3;          // heading when leaving (out) or arriving (in)
  const vx = DX[outward], vy = DY[outward];
  const ext = Math.max(...refs.map((r, i) => labelExt(r.port, pts[i].side)));   // room for outside signal labels
  if (refs.length === 1 && !pending.length) {
    const p = pts[0];
    return { ports: pts, tip: { x: p.x + vx * (STUB + ext), y: p.y + vy * STUB }, out, dir, single: true, pending: 0, inward: { x: -vx, y: -vy } };
  }
  const sgn = outward === 0 ? 1 : outward === 2 ? -1 : (out ? 1 : -1);
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const edgeX = sgn > 0 ? Math.max(...xs) : Math.min(...xs);
  const cx = edgeX + sgn * (STUB + 8 + ext);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const stubs = [];
  for (const ref of pending) { y1 += PITCH; stubs.push({ x: cx, y: y1, cx, ref }); }   // open slots extend the collector, away from the icon
  // leave a collector heading away from the icon; arrive at one heading toward it
  const cdir = out ? (sgn > 0 ? 0 : 2) : (sgn > 0 ? 2 : 0);
  return { ports: pts, tip: { x: cx, y: Math.round((y0 + y1) / 2) }, collector: { x: cx, y0, y1 }, out, dir: cdir, single: false, pending: pending.length, stubs, inward: { x: -sgn, y: 0 } };
}
function simplify(pts) {
  const out = [];
  for (const p of pts) {
    const q = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
    if (out.length && Math.abs(out[out.length - 1].x - q.x) < 0.01 && Math.abs(out[out.length - 1].y - q.y) < 0.01) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2], b = out[out.length - 1];
      if ((Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - q.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - q.y) < 0.01)) { out[out.length - 1] = q; continue; }
    }
    out.push(q);
  }
  return out;
}

function zRoute(p0, p1) {
  if (Math.abs(p0.y - p1.y) < 0.5 || Math.abs(p0.x - p1.x) < 0.5) return [p0, p1];
  if (p1.x >= p0.x + 20) { const mx = Math.round((p0.x + p1.x) / 2); return [p0, { x: mx, y: p0.y }, { x: mx, y: p1.y }, p1]; }
  const my = Math.round((p0.y + p1.y) / 2);
  return [p0, { x: p0.x, y: my }, { x: p1.x, y: my }, p1];
}

function trunkRoute(grid, A, B) {
  const p0 = A.tip, p1 = B.tip;
  const sdir = A.dir, edir = B.dir;
  // the stub between a port and its tip (where the outside label sits) is off limits, so a path never doubles back over it
  const blockedNow = [];
  if (grid) for (const side of [A, B]) {
    if (!side.single) continue;
    const p = side.ports[0], t = side.tip;
    const a = grid.toCell(p.x, p.y), b = grid.toCell(t.x, t.y);
    const sx = Math.sign(b[0] - a[0]), sy = Math.sign(b[1] - a[1]);
    let x = a[0], y = a[1];
    while (!(x === b[0] && y === b[1])) {
      for (const [dx, dy] of [[0, 0], [sy, sx], [-sy, -sx]]) { // one cell either side too
        const cx = x + dx, cy = y + dy; if (cx < 0 || cy < 0 || cx >= grid.cols || cy >= grid.rows) continue;
        const c = cy * grid.cols + cx; if (!grid.blocked[c]) { grid.blocked[c] = 1; blockedNow.push(c); }
      }
      x += sx; y += sy;
    }
  }
  const s0 = grid ? grid.toCell(p0.x, p0.y) : null, s1 = grid ? grid.toCell(p1.x, p1.y) : null;
  let cells = grid ? astar(grid, s0, s1, sdir, edir) : null;
  if (!cells) cells = grid ? astar(grid, s0, s1, sdir, -1) : null;
  // boxed in (e.g. a port facing an icon placed right against it): take the path that trespasses the least
  if (!cells) cells = grid ? astar(grid, s0, s1, sdir, edir, true) : null;
  for (const c of blockedNow) grid.blocked[c] = 0;
  if (!cells || cells.length < 2) return { pts: zRoute(p0, p1) };
  const P = cells.map(c => grid.toPt(c % grid.cols, (c / grid.cols) | 0));
  // first run: pin to the exact start coordinate
  const runDir = (a, b) => (Math.abs(a.y - b.y) < 0.5 ? 'h' : 'v');
  let k = 1; const d0 = runDir(P[0], P[1]);
  while (k + 1 < P.length && runDir(P[k], P[k + 1]) === d0) k++;
  if (k === P.length - 1) return { pts: zRoute(p0, p1) }; // a single straight run: just join the tips
  for (let i = 0; i <= k; i++) { if (d0 === 'h') P[i].y = p0.y; else P[i].x = p0.x; }
  // last run: pin to the exact end coordinate
  let j = P.length - 2; const d1 = runDir(P[P.length - 1], P[P.length - 2]);
  while (j - 1 >= k && runDir(P[j], P[j - 1]) === d1) j--;
  for (let i = P.length - 1; i >= j; i--) { if (d1 === 'h') P[i].y = p1.y; else P[i].x = p1.x; }
  P[0] = { x: p0.x, y: p0.y };
  P[P.length - 1] = { x: p1.x, y: p1.y };
  let pts = simplify(P);
  if (pts.length === 2 && Math.abs(pts[0].y - pts[1].y) > 0.5 && Math.abs(pts[0].x - pts[1].x) > 0.5) pts = zRoute(p0, p1);
  return { pts };
}

// Mark (sign=+1) or unmark (sign=-1) the cells a polyline occupies, remembering whether the run was horizontal or vertical.
function markPolyline(grid, pts, sign) {
  const bump = (arr, c) => { arr[c] = clamp(arr[c] + sign, 0, 255); };
  for (let i = 1; i < pts.length; i++) {
    const a = grid.toCell(pts[i - 1].x, pts[i - 1].y), b = grid.toCell(pts[i].x, pts[i].y);
    const horiz = a[1] === b[1];
    const sx = Math.sign(b[0] - a[0]), sy = Math.sign(b[1] - a[1]);
    let x = a[0], y = a[1], guard = 0;
    for (;;) {
      const c = y * grid.cols + x;
      bump(horiz ? grid.usedH : grid.usedV, c);
      if (x > 0) bump(grid.adj, c - 1); if (x < grid.cols - 1) bump(grid.adj, c + 1);
      if (y > 0) bump(grid.adj, c - grid.cols); if (y < grid.rows - 1) bump(grid.adj, c + grid.cols);
      if ((x === b[0] && y === b[1]) || ++guard > 100000) break;
      x += sx; y += sy;
    }
  }
}
// Does any run of this polyline pass through an icon (other than the ones it belongs to)?
function pathHitsNode(pts, ownIds, pad) {
  pad = pad == null ? 4 : pad;
  for (const n of state.nodes) {
    if (ownIds.has(n.id)) continue;
    const x0 = n.x - pad, x1 = n.x + n.w + pad, y0 = n.y - pad, y1 = n.y + n.h + pad;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (Math.max(a.x, b.x) > x0 && Math.min(a.x, b.x) < x1 && Math.max(a.y, b.y) > y0 && Math.min(a.y, b.y) < y1) return n;
    }
  }
  return null;
}
function edgeNodeIds(e) { return new Set(e.a.concat(e.b).map(p => { const P = isPending(p) ? null : findPort(p); return P ? P.node.id : null; }).filter(Boolean)); }
// Keep a hand-adjusted trunk attached when its end points move: slide the first/last bend so the runs stay orthogonal.
function adaptManual(M, p0, p1) {
  M = M.map(p => ({ x: p.x, y: p.y }));
  if (M.length < 3) return null;
  const h0 = Math.abs(M[0].y - M[1].y) < 0.5;
  if (h0) M[1].y = p0.y; else M[1].x = p0.x;
  M[0] = { x: p0.x, y: p0.y };
  const n = M.length - 1, h1 = Math.abs(M[n].y - M[n - 1].y) < 0.5;
  if (h1) M[n - 1].y = p1.y; else M[n - 1].x = p1.x;
  M[n] = { x: p1.x, y: p1.y };
  for (let i = 1; i < M.length; i++) if (Math.abs(M[i].x - M[i - 1].x) > 0.5 && Math.abs(M[i].y - M[i - 1].y) > 0.5) return null; // no longer orthogonal: fall back to auto
  return M;
}
function computeRoutes() {
  routes = new Map();
  const grid = buildGrid();
  const geoms = new Map();
  for (const e of state.edges) { const A = endGeom(e, 'a'), B = endGeom(e, 'b'); if (A && B) geoms.set(e.id, { A, B }); }
  const order = state.edges.filter(e => geoms.has(e.id)).sort((a, b) => {
    if (!!a.route !== !!b.route) return a.route ? -1 : 1;
    const ga = geoms.get(a.id), gb = geoms.get(b.id);
    return (Math.abs(ga.A.tip.x - ga.B.tip.x) + Math.abs(ga.A.tip.y - ga.B.tip.y)) - (Math.abs(gb.A.tip.x - gb.B.tip.x) + Math.abs(gb.A.tip.y - gb.B.tip.y));
  });
  // fixed geometry (fan-out branches and collectors) is marked first so trunks route around it
  const fixed = new Map();
  for (const e of order) {
    const { A, B } = geoms.get(e.id);
    const branches = [];
    for (const side of [A, B]) {
      if (side.single) continue;
      for (const p of side.ports) branches.push([{ x: p.x, y: p.y }, { x: side.collector.x, y: p.y }]);
      branches.push([{ x: side.collector.x, y: side.collector.y0 }, { x: side.collector.x, y: side.collector.y1 }]);
    }
    fixed.set(e.id, branches);
    if (grid) for (const br of branches) markPolyline(grid, br, 1);
  }
  const trunks = new Map();
  const routeOne = e => {
    const { A, B } = geoms.get(e.id);
    let pts;
    if (e.route) {
      const M = adaptManual(e.route, A.tip, B.tip);
      // the trunk runs tip to tip, so it may not pass under any icon — including its own end icons
      if (M && !pathHitsNode(M, new Set(), 4)) { e.route = M; pts = simplify(M); } else delete e.route; // an icon moved onto the path: back to auto
    }
    if (!pts) pts = trunkRoute(grid, A, B).pts;
    return pts;
  };
  for (const e of order) { const pts = routeOne(e); trunks.set(e.id, pts); if (grid) markPolyline(grid, pts, 1); }
  // a second look at every automatic path with all the others in place lets early paths dodge later ones
  if (grid && order.length <= 80) for (let pass = 0; pass < 2; pass++) {
    for (const e of order) {
      if (e.route) continue;
      markPolyline(grid, trunks.get(e.id), -1);
      const pts = routeOne(e); trunks.set(e.id, pts); markPolyline(grid, pts, 1);
    }
  }
  for (const e of order) {
    const { A, B } = geoms.get(e.id);
    const pts = trunks.get(e.id);
    const branches = fixed.get(e.id).filter(br => Math.abs(br[0].y - br[1].y) < 0.5); // collectors are drawn separately
    let full = pts.slice();
    if (A.single) full.unshift({ x: A.ports[0].x, y: A.ports[0].y });
    if (B.single) full.push({ x: B.ports[0].x, y: B.ports[0].y });
    full = simplify(full);
    routes.set(e.id, { trunk: full, mid: pts, branches, A, B });
  }
}

function polyLength(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y); return L; }
// The point `dist` along an orthogonal polyline, with the heading (ux, uy) of the run it sits on.
function polyAt(pts, dist) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]; const seg = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (acc + seg >= dist || i === pts.length - 1) {
      const t = seg ? clamp((dist - acc) / seg, 0, 1) : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, horiz: Math.abs(b.y - a.y) < 0.5, ux: seg ? (b.x - a.x) / seg : 1, uy: seg ? (b.y - a.y) / seg : 0, seg: i - 1 };
    }
    acc += seg;
  }
  const p = pts[pts.length - 1]; return { x: p.x, y: p.y, horiz: true, ux: 1, uy: 0, seg: 0 };
}
function polyMid(pts) { return polyAt(pts, polyLength(pts) / 2); }
// Where to put the conductor ticks: the middle of the longest run, moved along if the signal-count slash sits there too.
function conductorSpot(pts, m, clear) {
  let best = 0, bestLen = -1, acc = 0, start = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
    if (seg > bestLen) { bestLen = seg; best = i - 1; start = acc; }
    acc += seg;
  }
  let d = start + bestLen / 2;
  if (m && m.seg === best && clear) d = (bestLen / 2 >= clear + 6) ? d + clear : start + Math.max(bestLen - 6, bestLen / 2);
  return polyAt(pts, d);
}
function pathD(pts) { return pts.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(''); }
