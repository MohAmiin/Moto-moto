// A self-contained Leaflet page. It is shown in a WebView on phones and an iframe on the web, and receives
// data through postMessage: see LiveMapData.
//
// Tiles: Mapbox (Streets, or Satellite with street labels) when EXPO_PUBLIC_MAPBOX_TOKEN is set at build
// time, else OpenStreetMap. Mapbox tiles are 512 px (a quarter of the requests of 256 px tiles), fetched
// only when the map stops moving, and cached by the phone for 12 hours (Mapbox's Cache-Control). If
// Mapbox refuses every tile (bad token, free limit reached) the map falls back to OpenStreetMap.
// Mapbox requires its logo and the "© Mapbox © OpenStreetMap Improve this map" links (plus © Maxar on
// satellite): the logo is Mapbox's own wordmark, from their map library's stylesheet.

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
  /** Put the map credit at the top right (when a sheet covers the bottom of the map). Older name for corner: 'topright'. */
  creditTop?: boolean;
  /** Where the Map / Satellite switch, the Mapbox logo and the credit go (default bottom left). */
  corner?: 'bottomleft' | 'topleft' | 'topright' | 'bottomright';
  /** Pixels at the bottom covered by something drawn over the map (e.g. a sheet's rounded top). */
  padBottom?: number;
  /** Mapbox street map or satellite (LiveMap fills it in from the saved choice). */
  layer?: MapLayer;
  /** Labels of the Map / Satellite switch, in the app's language (LiveMap fills them in). */
  layerLabels?: { streets: string; satellite: string };
  /** Dark mode: Mapbox's dark street style instead of the light one (LiveMap fills it in). */
  dark?: boolean;
};

export type MapLayer = 'streets' | 'satellite';

/** The Mapbox public token, if this build has one (EXPO_PUBLIC_ variables are written in at build time). */
const RAW_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? '';
// Only a public token (pk.) of plain characters goes into the page.
export const MAPBOX_TOKEN = /^pk\.[A-Za-z0-9._-]+$/.test(RAW_TOKEN) ? RAW_TOKEN : '';

const MAPBOX_LOGO = `data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' xmlns:xlink='http://www.w3.org/1999/xlink' fill-rule='evenodd' viewBox='0 0 88 23'%3E%3Cdefs%3E%3Cpath id='logo' d='M11.5 2.25c5.105 0 9.25 4.145 9.25 9.25s-4.145 9.25-9.25 9.25-9.25-4.145-9.25-9.25 4.145-9.25 9.25-9.25zM6.997 15.983c-.051-.338-.828-5.802 2.233-8.873a4.395 4.395 0 013.13-1.28c1.27 0 2.49.51 3.39 1.42.91.9 1.42 2.12 1.42 3.39 0 1.18-.449 2.301-1.28 3.13C12.72 16.93 7 16 7 16l-.003-.017zM15.3 10.5l-2 .8-.8 2-.8-2-2-.8 2-.8.8-2 .8 2 2 .8z'/%3E%3Cpath id='text' d='M50.63 8c.13 0 .23.1.23.23V9c.7-.76 1.7-1.18 2.73-1.18 2.17 0 3.95 1.85 3.95 4.17s-1.77 4.19-3.94 4.19c-1.04 0-2.03-.43-2.74-1.18v3.77c0 .13-.1.23-.23.23h-1.4c-.13 0-.23-.1-.23-.23V8.23c0-.12.1-.23.23-.23h1.4zm-3.86.01c.01 0 .01 0 .01-.01.13 0 .22.1.22.22v7.55c0 .12-.1.23-.23.23h-1.4c-.13 0-.23-.1-.23-.23V15c-.7.76-1.69 1.19-2.73 1.19-2.17 0-3.94-1.87-3.94-4.19 0-2.32 1.77-4.19 3.94-4.19 1.03 0 2.02.43 2.73 1.18v-.75c0-.12.1-.23.23-.23h1.4zm26.375-.19a4.24 4.24 0 00-4.16 3.29c-.13.59-.13 1.19 0 1.77a4.233 4.233 0 004.17 3.3c2.35 0 4.26-1.87 4.26-4.19 0-2.32-1.9-4.17-4.27-4.17zM60.63 5c.13 0 .23.1.23.23v3.76c.7-.76 1.7-1.18 2.73-1.18 1.88 0 3.45 1.4 3.84 3.28.13.59.13 1.2 0 1.8-.39 1.88-1.96 3.29-3.84 3.29-1.03 0-2.02-.43-2.73-1.18v.77c0 .12-.1.23-.23.23h-1.4c-.13 0-.23-.1-.23-.23V5.23c0-.12.1-.23.23-.23h1.4zm-34 11h-1.4c-.13 0-.23-.11-.23-.23V8.22c.01-.13.1-.22.23-.22h1.4c.13 0 .22.11.23.22v.68c.5-.68 1.3-1.09 2.16-1.1h.03c1.09 0 2.09.6 2.6 1.55.45-.95 1.4-1.55 2.44-1.56 1.62 0 2.93 1.25 2.9 2.78l.03 5.2c0 .13-.1.23-.23.23h-1.41c-.13 0-.23-.11-.23-.23v-4.59c0-.98-.74-1.71-1.62-1.71-.8 0-1.46.7-1.59 1.62l.01 4.68c0 .13-.11.23-.23.23h-1.41c-.13 0-.23-.11-.23-.23v-4.59c0-.98-.74-1.71-1.62-1.71-.85 0-1.54.79-1.6 1.8v4.5c0 .13-.1.23-.23.23zm53.615 0h-1.61c-.04 0-.08-.01-.12-.03-.09-.06-.13-.19-.06-.28l2.43-3.71-2.39-3.65a.213.213 0 01-.03-.12c0-.12.09-.21.21-.21h1.61c.13 0 .24.06.3.17l1.41 2.37 1.4-2.37a.34.34 0 01.3-.17h1.6c.04 0 .08.01.12.03.09.06.13.19.06.28l-2.37 3.65 2.43 3.7c0 .05.01.09.01.13 0 .12-.09.21-.21.21h-1.61c-.13 0-.24-.06-.3-.17l-1.44-2.42-1.44 2.42a.34.34 0 01-.3.17zm-7.12-1.49c-1.33 0-2.42-1.12-2.42-2.51 0-1.39 1.08-2.52 2.42-2.52 1.33 0 2.42 1.12 2.42 2.51 0 1.39-1.08 2.51-2.42 2.52zm-19.865 0c-1.32 0-2.39-1.11-2.42-2.48v-.07c.02-1.38 1.09-2.49 2.4-2.49 1.32 0 2.41 1.12 2.41 2.51 0 1.39-1.07 2.52-2.39 2.53zm-8.11-2.48c-.01 1.37-1.09 2.47-2.41 2.47s-2.42-1.12-2.42-2.51c0-1.39 1.08-2.52 2.4-2.52 1.33 0 2.39 1.11 2.41 2.48l.02.08zm18.12 2.47c-1.32 0-2.39-1.11-2.41-2.48v-.06c.02-1.38 1.09-2.48 2.41-2.48s2.42 1.12 2.42 2.51c0 1.39-1.09 2.51-2.42 2.51z'/%3E%3C/defs%3E%3Cmask id='clip'%3E%3Crect x='0' y='0' width='100%25' height='100%25' fill='white'/%3E%3Cuse xlink:href='%23logo'/%3E%3Cuse xlink:href='%23text'/%3E%3C/mask%3E%3Cg id='outline' opacity='0.3' stroke='%23000' stroke-width='3'%3E%3Ccircle mask='url(%23clip)' cx='11.5' cy='11.5' r='9.25'/%3E%3Cuse xlink:href='%23text' mask='url(%23clip)'/%3E%3C/g%3E%3Cg id='fill' opacity='0.9' fill='%23fff'%3E%3Cuse xlink:href='%23logo'/%3E%3Cuse xlink:href='%23text'/%3E%3C/g%3E%3C/svg%3E`;

const B = ACTIVE_CITY.bounds;

export const MAP_HTML = `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>
  html, body, #map { height: 100%; margin: 0; background: #ECE7DF; font-family: -apple-system, system-ui, sans-serif; }
  .me { width: 18px; height: 18px; border-radius: 50%; background: #F2661C; border: 3px solid #fff; box-shadow: 0 0 0 7px rgba(242,107,29,.25), 0 1px 4px rgba(0,0,0,.35); }
  .rider { width: 34px; height: 34px; border-radius: 11px; background: #121110; border: 2px solid #fff; display: grid; place-items: center; box-shadow: 0 2px 6px rgba(0,0,0,.35); box-sizing: border-box; }
  .rider.on { background: #F2661C; box-shadow: 0 0 0 4px rgba(242,107,29,.3), 0 2px 6px rgba(0,0,0,.35); }
  .leaflet-popup-content { margin: 10px 12px; font-size: 14px; color: #121110; }
  .leaflet-control-attribution { font-size: 9px; line-height: 13px; padding: 0 4px; background: rgba(255,255,255,.75) !important; color: #444; }
  .leaflet-control-attribution a { color: #444; text-decoration: none; }
  .mb-logo { width: 66px; height: 17px; margin: 0 0 2px 6px !important; background: url("${MAPBOX_LOGO}") no-repeat center / contain; pointer-events: none; }
  .layers { display: flex; margin: 0 0 6px 8px !important; border-radius: 10px; overflow: hidden; box-shadow: 0 1px 5px rgba(0,0,0,.35); background: #fff; }
  .layers button { border: 0; background: #fff; color: #121110; font: 600 12px/1 -apple-system, system-ui, sans-serif; padding: 8px 10px; min-height: 32px; cursor: pointer; }
  .layers button.on { background: #121110; color: #fff; }
  .leaflet-popup-content b { display: block; font-size: 15px; }
  .stop { width: 22px; height: 22px; border-radius: 50%; border: 4px solid #fff; box-shadow: 0 1px 5px rgba(0,0,0,.4); box-sizing: border-box; }
  .stop.pickup { background: #121110; }
  .stop.dropoff { background: #F2661C; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); }
  #map.picking { cursor: crosshair; }
</style>
</head><body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  // The map is locked to the city Jareeye serves: it can't be panned or zoomed out beyond it.
  var city = L.latLngBounds([[${B.south}, ${B.west}], [${B.north}, ${B.east}]]);
  var map = L.map('map', { zoomControl: false, attributionControl: false, maxBounds: city.pad(0.02), maxBoundsViscosity: 1.0 });
  // The map credit stays visible, small and bottom-left; the app puts its buttons bottom-right. Its links
  // open in the phone's browser (the app catches them), never inside the map view.
  var credit = L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
  map.fitBounds(city);
  map.setMinZoom(map.getZoom());

  var TOKEN = '${MAPBOX_TOKEN}';
  var OSM_CREDIT = '<a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap</a>';
  var MB_CREDIT = '<a href="https://www.mapbox.com/about/maps/" target="_blank">&copy; Mapbox</a> ' + OSM_CREDIT +
    ' <a href="https://apps.mapbox.com/feedback/" target="_blank"><b>Improve this map</b></a>';
  // 'dark' is the street map in dark mode; the switch still says Map / Satellite.
  var STYLES = { streets: 'streets-v12', dark: 'dark-v11', satellite: 'satellite-streets-v12' };
  // Fewer tile requests: wait until a move or pinch ends, and keep a small border of tiles around the view.
  var tileOptions = { maxZoom: 19, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 2 };
  var tiles = {}, current = null, currentKey = null, darkMap = false, layerName = TOKEN ? 'streets' : 'osm', mbLoads = 0, mbErrors = 0;
  // The credit is set as the control's text (not per layer), so moving the control never repeats it.
  var CREDITS = { osm: OSM_CREDIT + ' contributors', streets: MB_CREDIT, dark: MB_CREDIT, satellite: MB_CREDIT + ' <a href="https://www.maxar.com/" target="_blank">&copy; Maxar</a>' };
  function makeLayer(name) {
    if (name === 'osm') return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', tileOptions);
    var layer = L.tileLayer('https://api.mapbox.com/styles/v1/mapbox/' + STYLES[name] + '/tiles/512/{z}/{x}/{y}@2x?access_token=' + TOKEN,
      L.extend({}, tileOptions, { tileSize: 512, zoomOffset: -1 }));
    layer.on('tileload', function () { mbLoads++; });
    // Every tile of the view refused (bad token, free limit reached): OpenStreetMap from now on. 'load'
    // fires once all the view's tiles are done, refused ones included.
    layer.on('tileerror', function () { mbErrors++; });
    layer.on('load', function () { if (mbErrors > 0 && mbLoads === 0) useLayer('osm'); });
    return layer;
  }
  function tileKey(name) { return name === 'streets' && darkMap ? 'dark' : name; }
  function useLayer(name) {
    if (name !== 'osm' && (!TOKEN || layerName === 'osm' && current)) name = 'osm';
    var key = tileKey(name);
    if (current && key === currentKey) return;
    if (current) map.removeLayer(current);
    layerName = name;
    currentKey = key;
    tiles[key] = tiles[key] || makeLayer(key);
    current = tiles[key].addTo(map);
    credit.setPrefix(CREDITS[key]);
    logo.getContainer().style.display = name === 'osm' ? 'none' : '';
    switcher.getContainer().style.display = name === 'osm' ? 'none' : '';
    paintSwitch();
  }
  // The Mapbox logo (required with Mapbox tiles), above the credit.
  var logo = L.control({ position: 'bottomleft' });
  logo.onAdd = function () { return L.DomUtil.create('div', 'mb-logo'); };
  logo.addTo(map);
  // Map / Satellite switch, above the logo. The choice goes back to the app, which remembers it.
  var switcher = L.control({ position: 'bottomleft' });
  var labels = { streets: 'Map', satellite: 'Satellite' };
  switcher.onAdd = function () {
    var box = L.DomUtil.create('div', 'layers');
    ['streets', 'satellite'].forEach(function (name) {
      var b = L.DomUtil.create('button', '', box);
      b.type = 'button';
      b.setAttribute('data-layer', name);
      b.onclick = function (e) { L.DomEvent.stop(e); useLayer(name); post('layer:' + name); };
    });
    L.DomEvent.disableClickPropagation(box);
    return box;
  };
  switcher.addTo(map);
  if (!TOKEN) { logo.getContainer().style.display = 'none'; switcher.getContainer().style.display = 'none'; }
  function paintSwitch() {
    var bs = switcher.getContainer().querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) {
      var n = bs[i].getAttribute('data-layer');
      bs[i].textContent = labels[n];
      bs[i].className = n === layerName ? 'on' : '';
      bs[i].setAttribute('aria-pressed', n === layerName ? 'true' : 'false');
    }
  }
  paintSwitch();
  // Switch, logo and credit stay together in one corner: from the corner outwards, credit, logo, switch.
  var stackCorner = 'bottomleft';
  function placeStack(corner) {
    if (corner === stackCorner) return;
    stackCorner = corner;
    var order = corner.indexOf('bottom') === 0 ? [credit, logo, switcher] : [switcher, logo, credit];
    order.forEach(function (c) { c.remove(); });
    order.forEach(function (c) { c.options.position = corner; c.addTo(map); });
  }
  // Tiles start once the first view is set (the first data, or after 1.5 s without any), so no tiles are
  // fetched for a view that is about to change.
  var started = false;
  function start() { if (!started) { started = true; useLayer(layerName); } }
  setTimeout(start, 1500);
  var meIcon = L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
  var riderIcon = L.divIcon({ className: '', html: '<div class="rider">${MOPED('#F2661C')}</div>', iconSize: [34, 34], iconAnchor: [17, 17] });
  var riderOnIcon = L.divIcon({ className: '', html: '<div class="rider on">${MOPED('#121110')}</div>', iconSize: [34, 34], iconAnchor: [17, 17] });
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
  // Before the tiles start, moves are instant: an animated first move would fetch tiles for the starting
  // view and then drop them.
  function fitTo(pts) {
    if (pts.length === 1) map.setView(pts[0], 15, { animate: started });
    else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { maxZoom: 16, paddingTopLeft: [40, 40 + padTop], paddingBottomRight: [40, 40], animate: started });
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
    placeStack(d.corner || (d.creditTop ? 'topright' : 'bottomleft'));
    var bottoms = document.querySelectorAll('.leaflet-bottom');
    for (var bi = 0; bi < bottoms.length; bi++) bottoms[bi].style.bottom = (d.padBottom || 0) + 'px';
    if (d.layerLabels) { labels = d.layerLabels; paintSwitch(); }
    if (typeof d.dark === 'boolean' && d.dark !== darkMap) {
      darkMap = d.dark;
      document.body.style.background = darkMap ? '#2A2724' : '#ECE7DF';
      if (started) useLayer(layerName);
    }
    if (d.layer) { if (started) useLayer(d.layer); else if (layerName !== 'osm') layerName = d.layer; }
    if (d.line) {
      var ll = [[d.line.from.lat, d.line.from.lng], [d.line.to.lat, d.line.to.lng]];
      if (line) line.setLatLngs(ll);
      else line = L.polyline(ll, { color: '#121110', weight: 4, dashArray: '2 9', lineCap: 'round', opacity: 0.85 }).addTo(map);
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
      else route = L.polyline(line, { color: '#121110', weight: 4, dashArray: '2 9', lineCap: 'round', opacity: 0.8 }).addTo(map);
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
      map.setView([d.focus.lat, d.focus.lng], d.focus.zoom || Math.max(map.getZoom(), 16), { animate: started });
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
    start();
  }
  function receive(e) { try { update(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (err) {} }
  window.addEventListener('message', receive);
  document.addEventListener('message', receive);
  window.update = update;
  // Tell the app the map is ready for data.
  post('ready');
</script>
</body></html>`;
