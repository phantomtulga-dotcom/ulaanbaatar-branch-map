const OFFICES = [
  { id: 'office', name: 'Төв салбар', color: '#e53935', pos: [47.9297, 106.9156] },
  { id: 'mongol', name: 'Монгол салбар', color: '#1e88e5', pos: [47.9272, 106.9526] },
  { id: 'altai', name: 'Алтайхотхон салбар', color: '#43a047', pos: [47.9095, 106.8835] },
  { id: 'denj', name: 'Дэнжийн 1000 салбар', color: '#fb8c00', pos: [47.9459, 106.9002] },
  { id: 'nalaikh', name: 'Налайх салбар', color: '#8e24aa', pos: [47.7700, 107.2520] },
];
const OLD_NAMES = { office: 'Оффис', mongol: 'Монгол оффис', altai: 'Алтайхотхон', denj: 'Дэнжийн 1000' };
const KEY = 'ub-office-zones-v1';
const CAL = 2; // bump when default office coordinates are recalibrated
const byId = Object.fromEntries(OFFICES.map(o => [o.id, o]));

const map = L.map('map', { zoomControl: true }).setView([47.9205, 106.915], 12);
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { maxZoom: 19, attribution: 'Tiles © Esri' });
const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, subdomains: 'abc', attribution: '© OpenStreetMap, SRTM, © OpenTopoMap' });
const BASE = { osm, topo, sat };
const baseKey = 'ub-basemap';
(BASE[localStorage.getItem(baseKey)] || sat).addTo(map);
L.control.layers({ 'OpenStreetMap': osm, 'Рельеф (OpenTopoMap)': topo, 'Хиймэл дагуул': sat }, null, { position: 'topright' }).addTo(map);
map.on('baselayerchange', e => { const k = Object.keys(BASE).find(k => BASE[k] === e.layer); if (k) localStorage.setItem(baseKey, k); });
const side = document.getElementById('side');
document.getElementById('cfg').onclick = () => { const b = document.getElementById('cfgbox'); b.hidden = !b.hidden; };
document.getElementById('tog').onclick = () => { side.classList.toggle('closed'); setTimeout(() => map.invalidateSize(), 50); };
window.addEventListener('resize', () => map.invalidateSize());
new ResizeObserver(() => map.invalidateSize()).observe(document.getElementById('map'));

const zones = new L.FeatureGroup().addTo(map);
L.GeometryUtil.readableArea = a => (a / 1e6).toFixed(a < 1e7 ? 3 : 2) + ' км²';
let current = OFFICES[0].id; // office used for drawing
let focus = null;            // highlighted office

const markers = {};
OFFICES.forEach(o => {
  o.locked = true;
  const icon = L.divIcon({ className: '', iconSize: [30, 36], iconAnchor: [15, 36],
    html: `<div class="pin" style="background:${o.color}"></div>` });
  markers[o.id] = L.marker(o.pos, { icon, zIndexOffset: 1000, draggable: true }).addTo(map)
    .bindTooltip(o.name, { permanent: true, direction: 'right', offset: [16, -20], className: 'lbl' })
    .on('click', () => select(o.id))
    .on('dragend', () => { o.locked = true; refresh(); });
  markers[o.id].getTooltip().options.className = 'lbl';
});

const BRANCHES = [];
function addBranch(b) {
  b.id = 'b' + Math.random().toString(36).slice(2, 8);
  b.locked = !!b.locked;
  const icon = L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15],
    html: '<div class="pin branch"></div>' });
  b.marker = L.marker(b.pos, { icon, zIndexOffset: 900, draggable: true }).addTo(map)
    .bindTooltip(b.name, { permanent: true, direction: 'right', offset: [14, 0], className: 'lbl branchlbl' })
    .on('dragend', () => { b.pos = b.marker.getLatLng(); b.locked = true; refresh(); });
  BRANCHES.push(b);
}
function isAllLocked() { return OFFICES.concat(BRANCHES).every(x => x.locked); }
function pinEl(m) { return m.getElement() && m.getElement().querySelector('.pin'); }
function applyLocks() {
  OFFICES.concat(BRANCHES).forEach(x => {
    const m = x.marker || markers[x.id];
    m.dragging[x.locked ? 'disable' : 'enable']();
    const el = pinEl(m); if (el) el.classList.toggle('lockedpin', !!x.locked);
  });
  document.getElementById('lk').textContent = isAllLocked() ? '🔓 Бүгдийг нээх' : '🔒 Бүгдийг түгжих';
}

function styleFor(layer) {
  const c = byId[layer.office].color;
  if (!focus) return { color: c, weight: 2, opacity: .9, fillColor: c, fillOpacity: .3, dashArray: '' };
  if (focus === layer.office) return { color: c, weight: 4, opacity: 1, fillColor: c, fillOpacity: .55, dashArray: '' };
  return { color: c, weight: 1, opacity: .12, fillColor: c, fillOpacity: 0, dashArray: '3 5' };
}
function areaKm2(poly) {
  return L.GeometryUtil.geodesicArea(poly.getLatLngs()[0]) / 1e6;
}
const fmtLL = p => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
const fmt = v => v.toFixed(v < 10 ? 2 : 1) + ' км²';
function updateLabel(poly) {
  poly.unbindTooltip();
  const txt = (poly.zoneName ? poly.zoneName + '\n' : '') + fmt(areaKm2(poly));
  poly.bindTooltip(txt.replace('\n', '<br>'), { permanent: true, direction: 'center', className: 'arealbl' });
}
function addZone(poly, officeId) {
  poly.office = officeId;
  poly.setStyle(styleFor(poly));
  updateLabel(poly);
  poly.on('click', e => { if (!moveMode) zonePopup(poly, e.latlng); });
  poly.on('mousedown', e => startMove(poly, e));
  poly.on('edit editdrag', () => { updateLabel(poly); refresh(); });
  zones.addLayer(poly);
}
function refresh() {
  const area = {};
  zones.eachLayer(l => {
    l.setStyle(styleFor(l)); updateLabel(l);
    area[l.office] = (area[l.office] || 0) + areaKm2(l);
    const t = l.getTooltip().getElement();
    if (t) t.style.opacity = focus && focus !== l.office ? 0 : 1;
  });
  OFFICES.forEach(o => {
    const el = markers[o.id].getElement();
    if (el) el.classList.toggle('dim', !!focus && focus !== o.id);
    const t = markers[o.id].getTooltip().getElement();
    if (t) { t.style.setProperty('--c', o.color); t.style.opacity = focus && focus !== o.id ? .35 : 1; }
  });
  const counts = {}; zones.eachLayer(l => counts[l.office] = (counts[l.office] || 0) + 1);
  const box = document.getElementById('offices'); box.innerHTML = '';
  OFFICES.forEach(o => {
    const d = document.createElement('div');
    d.className = 'office' + (focus === o.id ? ' focus' : '') + (current === o.id ? ' draw' : '');
    d.style.setProperty('--c', o.color);
    d.innerHTML = `<span class="dot"></span><b></b>    <button class="ren" title="Нэр засах">✎</button><button class="lock"></button><span class="cnt">${counts[o.id] || 0} бүс<br><b>${fmt(area[o.id] || 0)}</b></span>`;
    d.querySelector('b').textContent = o.name;
    d.querySelector('b').insertAdjacentHTML('beforeend', `<small class="ll">${fmtLL(markers[o.id].getLatLng())}</small>`);
    const lk = d.querySelector('.lock');
    lk.textContent = o.locked ? '🔒' : '🔓'; lk.title = 'Байршил түгжих/нээх';
    lk.onclick = ev => { ev.stopPropagation(); o.locked = !o.locked; refresh(); };
    d.querySelector('.ren').onclick = ev => {
      ev.stopPropagation();
      const n = prompt('Оффисын шинэ нэр:', o.name);
      if (n && n.trim()) { o.name = n.trim(); refresh(); }
    };
    markers[o.id].setTooltipContent(o.name.replace(/[<>&]/g, ''));
    d.onclick = () => select(o.id);
    box.appendChild(d);
  });
  const bbox = document.getElementById('branches'); bbox.innerHTML = '';
  BRANCHES.forEach(b => {
    const d = document.createElement('div'); d.className = 'office branchrow';
    d.innerHTML = '<span class="dot bdot"></span><b></b><button class="ren">✎</button><button class="lock"></button><button class="rm" title="Устгах">✕</button>';
    d.querySelector('b').textContent = b.name;
    d.querySelector('b').insertAdjacentHTML('beforeend', `<small class="ll">${fmtLL(b.marker.getLatLng())}</small>`);
    b.marker.setTooltipContent(b.name.replace(/[<>&]/g, ''));
    d.querySelector('b').onclick = () => map.panTo(b.marker.getLatLng());
    d.querySelector('.ren').onclick = () => {
      const n = prompt('Салбарын шинэ нэр:', b.name);
      if (n && n.trim()) { b.name = n.trim(); refresh(); }
    };
    const lk = d.querySelector('.lock'); lk.textContent = b.locked ? '🔒' : '🔓';
    lk.onclick = () => { b.locked = !b.locked; refresh(); };
    d.querySelector('.rm').onclick = () => {
      map.removeLayer(b.marker); BRANCHES.splice(BRANCHES.indexOf(b), 1); refresh();
    };
    bbox.appendChild(d);
  });
  applyLocks();
  const mode = document.getElementById('mode');
  mode.style.cssText = `border-left:6px solid ${byId[current].color};background:#f3f3f3`;
  mode.innerHTML = picked
    ? `Зурах салбар: <b style="color:${byId[current].color}">${byId[current].name}</b>`
    : 'Салбар сонгоогүй: зурсан бүс хамгийн ойр салбарт автоматаар оноогдоно';
  const so = { color: byId[current].color, fillColor: byId[current].color };
  drawControl.setDrawingOptions({ polygon: { shapeOptions: so }, rectangle: { shapeOptions: so } });
  save();
}
let picked = false;
function select(id) {
  picked = true;
  current = id;
  focus = focus === id ? null : id;
  refresh();
  if (focus) {
    const b = L.featureGroup(zones.getLayers().filter(l => l.office === id)).getBounds();
    if (b.isValid()) map.fitBounds(b.pad(.3));
  }
}

const drawControl = new L.Control.Draw({
  position: 'topleft',
  draw: { polygon: { allowIntersection: false, showArea: true, metric: true, shapeOptions: {} },
    polyline: false, rectangle: true, circle: false, marker: false, circlemarker: false },
  edit: { featureGroup: zones },
});
map.addControl(drawControl);
map.on(L.Draw.Event.CREATED, e => { addZone(e.layer, picked ? current : nearestOffice(e.layer)); refresh(); });
map.on(L.Draw.Event.EDITED, refresh);
map.on(L.Draw.Event.DELETED, refresh);

let moveMode = false;
function nearestOffice(poly) {
  const c = poly.getBounds().getCenter();
  return OFFICES.reduce((best, o) =>
    map.distance(c, markers[o.id].getLatLng()) < map.distance(c, markers[best.id].getLatLng()) ? o : best).id;
}
function zonePopup(poly, at) {
  const div = document.createElement('div');
  const nm = document.createElement('input');
  nm.value = poly.zoneName || ''; nm.placeholder = 'Бүсийн нэр';
  nm.oninput = () => { poly.zoneName = nm.value.trim(); updateLabel(poly); save(); };
  div.append('Нэр: ', nm, document.createElement('br'), 'Аль салбарынх вэ?', document.createElement('br'));
  const near = nearestOffice(poly);
  OFFICES.forEach(o => {
    const bt = document.createElement('button');
    bt.textContent = o.name + (o.id === near ? ' ★' : '');
    bt.title = o.id === near ? 'Хамгийн ойр салбар' : '';
    bt.style.cssText = `display:block;width:100%;margin:3px 0;color:#fff;background:${o.color};border:${o.id === poly.office ? '3px solid #000' : '1px solid #888'}`;
    bt.onclick = () => { poly.office = o.id; map.closePopup(); refresh(); };
    div.append(bt);
  });
  const del = document.createElement('button'); del.textContent = 'Устгах';
  del.onclick = () => { zones.removeLayer(poly); map.closePopup(); refresh(); };
  div.append(del);
  L.popup().setLatLng(at).setContent(div).openOn(map);
}
function startMove(poly, e) {
  if (!moveMode) return;
  L.DomEvent.stop(e);
  map.dragging.disable();
  const start = e.latlng;
  const orig = poly.getLatLngs().map(r => r.map(p => L.latLng(p.lat, p.lng)));
  const onMove = m => {
    const dLat = m.latlng.lat - start.lat, dLng = m.latlng.lng - start.lng;
    poly.setLatLngs(orig.map(r => r.map(p => L.latLng(p.lat + dLat, p.lng + dLng))));
  };
  const onUp = () => { map.off('mousemove', onMove); map.off('mouseup', onUp); map.dragging.enable(); refresh(); };
  map.on('mousemove', onMove); map.on('mouseup', onUp);
}
document.getElementById('mv').onclick = e => {
  moveMode = !moveMode;
  e.target.style.background = moveMode ? '#ffe08a' : '';
  document.getElementById('map').style.cursor = moveMode ? 'move' : '';
};
map.on(L.Draw.Event.EDITVERTEX, e => { updateLabel(e.poly); refresh(); });

function toGeoJSON() {
  const features = zones.getLayers().map(l => {
    const f = l.toGeoJSON(); f.properties = { office: l.office, name: byId[l.office].name, zoneName: l.zoneName || '', color: byId[l.office].color }; return f;
  });
  OFFICES.forEach(o => {
    const p = markers[o.id].getLatLng();
    features.push({ type: 'Feature', properties: { officeMarker: o.id, name: o.name, locked: !!o.locked },
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] } });
  });
  BRANCHES.forEach(b => {
    const p = b.marker.getLatLng();
    features.push({ type: 'Feature', properties: { branchMarker: b.id, name: b.name, locked: !!b.locked },
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] } });
  });
  return { type: 'FeatureCollection', calibration: CAL, features };
}
function save() {
  const txt = JSON.stringify(toGeoJSON());
  localStorage.setItem(KEY, txt);
  localStorage.setItem(KEY + '-backup', txt);
  const s = document.getElementById('saved');
  s.textContent = '✓ Хадгалагдлаа ' + new Date().toLocaleTimeString();
  s.style.opacity = 1;
  clearTimeout(save.t); save.t = setTimeout(() => s.style.opacity = .5, 1500);
}
map.on(L.Draw.Event.EDITSTOP, refresh);
document.getElementById('rst').onclick = () => {
  if (confirm('Бүх өөрчлөлтийг арилгаж, анхны байдалд оруулах уу?')) { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-backup'); location.reload(); }
};
function load(gj) {
  const posOk = gj.calibration === CAL;
  (gj.features || []).forEach(f => {
    const pr = f.properties || {};
    if (pr.branchMarker && f.geometry && f.geometry.type === 'Point') {
      const [x, y] = f.geometry.coordinates;
      addBranch({ name: pr.name || 'Салбар', pos: [y, x], locked: pr.locked });
      return;
    }
    const mid = pr.officeMarker;
    if (mid && markers[mid] && f.geometry && f.geometry.type === 'Point') {
      if (posOk) markers[mid].setLatLng([f.geometry.coordinates[1], f.geometry.coordinates[0]]);
      if (pr.name && pr.name !== OLD_NAMES[mid]) byId[mid].name = pr.name;
      if (typeof pr.locked === 'boolean') byId[mid].locked = pr.locked;
      return;
    }
    const id = f.properties && f.properties.office;
    if (!byId[id] || !f.geometry) return;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] :
      f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    polys.forEach(p => {
      const poly = L.polygon(p.map(r => r.map(([x, y]) => [y, x])));
      poly.zoneName = f.properties.zoneName || '';
      addZone(poly, id);
    });
  });
}

document.getElementById('all').onclick = () => { focus = null; refresh(); };
document.getElementById('lk').onclick = () => {
  const v = !isAllLocked(); OFFICES.concat(BRANCHES).forEach(x => x.locked = v); refresh();
};
document.getElementById('addb').onclick = () => {
  addBranch({ name: 'Салбар', pos: map.getCenter(), locked: false }); refresh();
};
document.getElementById('clr').onclick = () => {
  if (confirm('Бүх бүсийг устгах уу?')) { zones.clearLayers(); refresh(); }
};
document.getElementById('exp').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(toGeoJSON(), null, 2)], { type: 'application/geo+json' }));
  a.download = 'office-zones.geojson'; a.click();
};
document.getElementById('bk').onclick = () => document.getElementById('exp').onclick();
document.getElementById('sv').onclick = async () => {
  save();
  const s = document.getElementById('saved');
  document.getElementById('exp').onclick();
  try {
    const r = await fetch('/api/backup', { method: 'POST', body: JSON.stringify(toGeoJSON()) });
    s.textContent = r.ok ? '✓ Бүх бүс хадгалагдлаа (браузер + backups\\zones-latest.geojson + татаж авсан файл)' : 'Серверт хадгалахад алдаа гарлаа';
  } catch (e) { s.textContent = 'Серверт хадгалахад алдаа гарлаа'; }
  s.style.opacity = 1;
};
document.getElementById('rb').onclick = () => {
  let gj = null;
  try { gj = JSON.parse(localStorage.getItem(KEY + '-backup') || 'null'); } catch (e) {}
  if (!gj) return alert('Нөөц олдсонгүй');
  if (!confirm('Нөөцөөс сэргээх үү? Одоогийн бүс солигдоно.')) return;
  zones.clearLayers(); load(gj); refresh();
};
const file = document.getElementById('file');
document.getElementById('imp').onclick = () => file.click();
file.onchange = async () => {
  try { load(JSON.parse(await file.files[0].text())); refresh(); } catch (e) { alert('Файл буруу байна'); }
  file.value = '';
};

document.getElementById('sd').onclick = async () => {
  const s = document.getElementById('saved');
  try {
    const r2 = await fetch('/api/defaults', { method: 'POST', body: JSON.stringify(toGeoJSON()) });
    s.textContent = r2.ok ? '✓ Одоогийн байршил үндсэн болж хадгалагдлаа' : 'Алдаа гарлаа';
  } catch (e) { s.textContent = 'Алдаа гарлаа'; }
  s.style.opacity = 1;
};
(async () => {
  let gj = null;
  try { gj = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!gj) { try { gj = JSON.parse(localStorage.getItem(KEY + '-backup') || 'null'); } catch (e) {} }
  let dtext = null;
  try { const r = await fetch('data/default-zones.geojson'); if (r.ok) dtext = await r.text(); } catch (e) {}
  const remote = !['localhost', '127.0.0.1'].includes(location.hostname);
  // On the deployed site a newly published default replaces any older stored state once
  const sig = dtext ? dtext.length + ':' + dtext.slice(-200) : '';
  if (remote && dtext && localStorage.getItem('ub-defaults-sig') !== sig) {
    try { gj = JSON.parse(dtext); localStorage.setItem('ub-defaults-sig', sig); } catch (e) {}
  } else if (!gj && dtext) {
    try { gj = JSON.parse(dtext); } catch (e) {}
  }
  if (gj) load(gj);
  refresh();
  if (remote && gj && localStorage.getItem('ub-defaults-sig') === sig) save();
})();
