// A self-contained Leaflet page with OpenStreetMap tiles. It is shown in a WebView on phones and an
// iframe on the web, and receives data through postMessage: see LiveMapData.

import { ACTIVE_CITY } from '@/lib/service-area';

// Rider pins: a simple, bold moto (Tabler "moped", MIT) on near-black, matching Logo C's colours.
// Drawn as SVG so it stays sharp at pin size (the full logo is too detailed for a pin).
const MOPED = (stroke: string) =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M5 16v1a2 2 0 0 0 4 0v-5h-3a3 3 0 0 0 -3 3v1h10a6 6 0 0 1 5 -4v-5a2 2 0 0 0 -2 -2h-1"/><path d="M6 9l3 0"/></svg>`;

export type MapPoint = { id: string; lat: number; lng: number; title: string; subtitle?: string };

export type LiveMapData = {
  me: { lat: number; lng: number; label: string } | null;
  riders: MapPoint[];
  /** Change this number to fit the view to everyone again (the first update always does). */
  recenter?: number;
  /** The rider picked in the list or on the map; their pin is outlined in orange. */
  selected?: string | null;
  /** A request's pickup (blue) and drop-off (orange), joined by a dashed line. */
  pickup?: { lat: number; lng: number } | null;
  dropoff?: { lat: number; lng: number } | null;
  /** While set, tapping the map reports the spot (LiveMap's onPick) so that point can be placed there. */
  picking?: 'pickup' | 'dropoff' | null;
  /**
   * Fixed-centre-pin picking: the app draws a pin in the middle and the map reports its centre after
   * every move (LiveMap's onCenter); a tap moves the map to that spot.
   */
  centerPick?: boolean;
  /** Zoom in / out / fit everything; `n` changes to run it again. */
  cmd?: { n: number; kind: 'in' | 'out' | 'fit' } | null;
  /** Move the map to a point (e.g. the pickup, or a place chosen from a list); `n` changes to run it again. */
  focus?: { n: number; lat: number; lng: number; zoom?: number } | null;
  /** A dashed line, e.g. from the rider to the next stop. */
  line?: { from: { lat: number; lng: number }; to: { lat: number; lng: number } } | null;
  /** Pixels at the top kept clear when fitting the view (something drawn over the map there). */
  padTop?: number;
  /** Put the OpenStreetMap credit at the top right (when a sheet covers the bottom of the map). */
  creditTop?: boolean;
};

const B = ACTIVE_CITY.bounds;

export const MAP_HTML = `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>
  html, body, #map { height: 100%; margin: 0; background: #E8E4DE; font-family: -apple-system, system-ui, sans-serif; }
  .me { width: 18px; height: 18px; border-radius: 50%; background: #F26B1D; border: 3px solid #fff; box-shadow: 0 0 0 7px rgba(242,107,29,.25), 0 1px 4px rgba(0,0,0,.35); }
  .rider { width: 34px; height: 34px; border-radius: 11px; background: #141414; border: 2px solid #fff; display: grid; place-items: center; box-shadow: 0 2px 6px rgba(0,0,0,.35); box-sizing: border-box; }
  .rider.on { background: #F26B1D; box-shadow: 0 0 0 4px rgba(242,107,29,.3), 0 2px 6px rgba(0,0,0,.35); }
  .leaflet-popup-content { margin: 10px 12px; font-size: 14px; color: #141414; }
  .leaflet-control-attribution { font-size: 9px; line-height: 13px; padding: 0 4px; background: rgba(255,255,255,.75) !important; color: #444; }
  .leaflet-popup-content b { display: block; font-size: 15px; }
  .stop { width: 22px; height: 22px; border-radius: 50%; border: 4px solid #fff; box-shadow: 0 1px 5px rgba(0,0,0,.4); box-sizing: border-box; }
  .stop.pickup { background: #141414; }
  .stop.dropoff { background: #F26B1D; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); }
  #map.picking { cursor: crosshair; }
</style>
</head><body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  // The map is locked to the city Jareeye serves: it can't be panned or zoomed out beyond it.
  var city = L.latLngBounds([[${B.south}, ${B.west}], [${B.north}, ${B.east}]]);
  var map = L.map('map', { zoomControl: false, attributionControl: false, maxBounds: city.pad(0.02), maxBoundsViscosity: 1.0 });
  // The OpenStreetMap credit stays visible, small and bottom-left; the app puts its buttons bottom-right.
  // Plain text, not a link: a link would open inside the map view.
  var credit = L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
  map.fitBounds(city);
  map.setMinZoom(map.getZoom());
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
  var meIcon = L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
  var riderIcon = L.divIcon({ className: '', html: '<div class="rider">${MOPED('#F26B1D')}</div>', iconSize: [34, 34], iconAnchor: [17, 17] });
  var riderOnIcon = L.divIcon({ className: '', html: '<div class="rider on">${MOPED('#141414')}</div>', iconSize: [34, 34], iconAnchor: [17, 17] });
  // Tells the app which rider was tapped, so it can show that rider's card.
  function post(msg) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
    else if (window.parent) window.parent.postMessage('jareeye-map-' + msg, '*');
  }
  var me = null, riders = {}, fitted = false, lastRecenter = 0, picking = null, stops = {}, route = null;
  var stopIcons = {
    pickup: L.divIcon({ className: '', html: '<div class="stop pickup"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
    dropoff: L.divIcon({ className: '', html: '<div class="stop dropoff"></div>', iconSize: [22, 22], iconAnchor: [11, 22] })
  };
  var centerPick = false, lastCmd = 0, lastFocus = 0, padTop = 0, line = null;
  function fitTo(pts) {
    if (pts.length === 1) map.setView(pts[0], 15);
    else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { maxZoom: 16, paddingTopLeft: [40, 40 + padTop], paddingBottomRight: [40, 40] });
  }
  function reportCenter() {
    var c = map.getCenter();
    post('center:' + c.lat.toFixed(6) + ',' + c.lng.toFixed(6));
  }
  map.on('moveend', function () { if (centerPick) reportCenter(); });
  map.on('click', function (e) {
    if (centerPick) { map.panTo(e.latlng); return; }
    if (picking) post('pick:' + e.latlng.lat.toFixed(6) + ',' + e.latlng.lng.toFixed(6));
  });
  function fitAll() {
    var pts = Object.keys(riders).map(function (id) { return riders[id].getLatLng(); });
    if (me) pts.push(me.getLatLng());
    Object.keys(stops).forEach(function (k) { pts.push(stops[k].getLatLng()); });
    if (pts.length) fitTo(pts);
    else map.fitBounds(city);
  }
  function placeStop(kind, p) {
    if (!p) { if (stops[kind]) { map.removeLayer(stops[kind]); delete stops[kind]; } return; }
    if (stops[kind]) stops[kind].setLatLng([p.lat, p.lng]);
    else stops[kind] = L.marker([p.lat, p.lng], { icon: stopIcons[kind], zIndexOffset: 800 }).addTo(map);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function update(d) {
    if (d.me) {
      if (!me) me = L.marker([d.me.lat, d.me.lng], { icon: meIcon, zIndexOffset: 1000 }).addTo(map).bindTooltip(esc(d.me.label));
      else me.setLatLng([d.me.lat, d.me.lng]);
    }
    padTop = d.padTop || 0;
    credit.setPosition(d.creditTop ? 'topright' : 'bottomleft');
    if (d.line) {
      var ll = [[d.line.from.lat, d.line.from.lng], [d.line.to.lat, d.line.to.lng]];
      if (line) line.setLatLngs(ll);
      else line = L.polyline(ll, { color: '#141414', weight: 4, dashArray: '2 9', lineCap: 'round', opacity: 0.85 }).addTo(map);
    } else if (line) { map.removeLayer(line); line = null; }
    picking = d.picking || null;
    var wasCenter = centerPick;
    centerPick = !!d.centerPick;
    document.getElementById('map').classList.toggle('picking', !!picking);
    placeStop('pickup', d.pickup);
    placeStop('dropoff', d.dropoff);
    if (d.pickup && d.dropoff) {
      var line = [[d.pickup.lat, d.pickup.lng], [d.dropoff.lat, d.dropoff.lng]];
      if (route) route.setLatLngs(line);
      else route = L.polyline(line, { color: '#141414', weight: 4, dashArray: '2 9', lineCap: 'round', opacity: 0.8 }).addTo(map);
    } else if (route) { map.removeLayer(route); route = null; }
    var seen = {};
    (d.riders || []).forEach(function (r) {
      seen[r.id] = true;
      var html = '<b>' + esc(r.title) + '</b>' + esc(r.subtitle);
      var icon = d.selected === r.id ? riderOnIcon : riderIcon;
      if (riders[r.id]) riders[r.id].setLatLng([r.lat, r.lng]).setPopupContent(html).setIcon(icon).setZIndexOffset(d.selected === r.id ? 500 : 0);
      else riders[r.id] = L.marker([r.lat, r.lng], { icon: icon }).addTo(map).bindPopup(html).on('click', (function (id) { return function () { post('select:' + id); }; })(r.id));
    });
    Object.keys(riders).forEach(function (id) { if (!seen[id]) { map.removeLayer(riders[id]); delete riders[id]; } });
    if (d.focus && d.focus.n !== lastFocus) {
      lastFocus = d.focus.n;
      fitted = true;
      map.setView([d.focus.lat, d.focus.lng], d.focus.zoom || Math.max(map.getZoom(), 16));
    }
    if (d.cmd && d.cmd.n !== lastCmd) {
      lastCmd = d.cmd.n;
      if (d.cmd.kind === 'in') map.zoomIn();
      else if (d.cmd.kind === 'out') map.zoomOut();
      else fitAll();
    }
    if (centerPick && !wasCenter) reportCenter();
    if (!fitted || (d.recenter && d.recenter !== lastRecenter)) {
      lastRecenter = d.recenter || lastRecenter;
      var pts = Object.keys(riders).map(function (id) { return riders[id].getLatLng(); });
      if (me) pts.push(me.getLatLng());
      Object.keys(stops).forEach(function (k) { pts.push(stops[k].getLatLng()); });
      if (pts.length) { fitTo(pts); fitted = true; }
    }
  }
  function receive(e) { try { update(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (err) {} }
  window.addEventListener('message', receive);
  document.addEventListener('message', receive);
  window.update = update;
  // Tell the app the map is ready for data.
  post('ready');
</script>
</body></html>`;
