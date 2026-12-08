function lngLat(coords) {
    return [coords[1], coords[0]];
}

// Space the header (top) and the panels (bottom) cover, so fitted views
// land in the part of the map people can actually see.
function viewPadding() {
    var header = document.querySelector('.header');
    var hud = document.getElementById('hud');
    var top = header ? header.getBoundingClientRect().bottom : 0;
    var bottom = hud ? window.innerHeight - hud.getBoundingClientRect().top : 0;
    return { top: top + 16, bottom: bottom + 16, left: 16, right: 16 };
}

// Opening view: the three operational zones and the headquarters
// (Γράμμος–Βίτσι down to the Peloponnese), fitted to the visitor's screen.
// Outlying points such as Evros or the islands are a pan away.
function theatreBounds() {
    var bounds = new maplibregl.LngLatBounds();
    zones.forEach(function (z) { z.coords.forEach(function (c) { bounds.extend(lngLat(c)); }); });
    headquarters.forEach(function (h) { bounds.extend(lngLat(h.coords)); });
    return bounds;
}

var map = new maplibregl.Map({
    container: 'map',
    style: 'https://tiles.openfreemap.org/styles/liberty',
    bounds: theatreBounds(),
    fitBoundsOptions: { padding: viewPadding() },
    maxPitch: 0,
    attributionControl: false
});

map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');

var GAME_URL = 'https://asyrmatistes.pages.dev/';
var GAME_LABEL = 'Παιχνίδι: Σήμα από το Βουνό';

map.addControl({
    onAdd: function () {
        var el = document.createElement('div');
        el.className = 'maplibregl-ctrl game-ctrl';
        el.innerHTML =
            '<a class="game-ctrl-btn" href="' + GAME_URL + '" target="_blank" rel="noopener" ' +
            'title="' + GAME_LABEL + '" aria-label="' + GAME_LABEL + ' (νέα καρτέλα)">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' +
            // signal waves radiating from the antenna tip
            '<path class="game-wave game-wave-1" d="M5.1 5.28A3 3 0 0 1 7.22 1.6"/>' +
            '<path class="game-wave game-wave-2" d="M3.17 5.79A5 5 0 0 1 6.71 -0.33"/>' +
            // radio set
            '<path d="M8 4.5l7 4"/>' +
            '<rect x="4" y="9" width="16" height="11" rx="1.5"/>' +
            '<circle cx="9" cy="14.5" r="2.5"/>' +
            '<path d="M14 13h3M14 16h3"/>' +
            '</svg></a>';
        this._el = el;
        return el;
    },
    onRemove: function () {
        this._el.remove();
    }
}, 'top-left');
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
map.dragRotate.disable();
map.touchZoomRotate.disableRotation();

// Only one popup at a time: opening a new one closes the previous.
var activePopup = null;
function showPopup(lngLatPos, html) {
    if (activePopup) activePopup.remove();
    activePopup = new maplibregl.Popup({ offset: 14, closeButton: true, maxWidth: '280px' })
        .setLngLat(lngLatPos)
        .setHTML(html)
        .addTo(map);
}

function popupHtml(title, kicker, text) {
    return (kicker ? '<span class="popup-kicker">' + kicker + '</span>' : '') +
        '<strong class="popup-title">' + title + '</strong>' +
        (text ? '<p class="popup-text">' + text + '</p>' : '');
}

// Show every map label in Greek where the map data has a Greek name,
// instead of the default "Latin / Greek" pair.
function useGreekLabels() {
    var greek = ['coalesce', ['get', 'name:el'], ['get', 'name']];
    (map.getStyle().layers || []).forEach(function (layer) {
        if (layer.type !== 'symbol' || !layer.layout || !layer.layout['text-field']) return;
        if (JSON.stringify(layer.layout['text-field']).indexOf('name') === -1) return; // keep road numbers
        map.setLayoutProperty(layer.id, 'text-field', greek);
    });
}

// Strip the modern layer of the base map (motorways, road numbers, shops,
// airports, buildings...) so it reads like a period campaign map.
// Main roads stay as faint brown lines for orientation.
var HIDDEN_LAYER = /^(poi_|airport|aeroway_|highway-|road_shield|road_one_way|building|landuse_|road_area_pattern|tunnel_|park)|motorway|_rail|service_track|path_pedestrian|_link|road_minor|bridge_street/;
var FAINT_ROAD = /(road|bridge)_(trunk_primary|secondary_tertiary)$/;

function usePeriodMap() {
    (map.getStyle().layers || []).forEach(function (layer) {
        if (HIDDEN_LAYER.test(layer.id)) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
        } else if (/_casing$/.test(layer.id) && layer['source-layer'] === 'transportation') {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
        } else if (FAINT_ROAD.test(layer.id)) {
            map.setPaintProperty(layer.id, 'line-color', '#a8875c');
            map.setPaintProperty(layer.id, 'line-opacity', 0.35);
        }
    });
}

// Start the map credits collapsed to the small (i) button.
function collapseAttribution() {
    var attrib = document.querySelector('.maplibregl-ctrl-attrib');
    if (!attrib) return;
    attrib.classList.remove('maplibregl-compact-show');
    attrib.removeAttribute('open');
}

// Fly to a place from the timeline and mark it briefly.
var focusMarker = null;
function focusPlace(coords, zoom) {
    var target = lngLat(coords);
    map.flyTo({
        center: target,
        zoom: zoom || 8.5,
        padding: viewPadding(),
        speed: 1.4,
        essential: true
    });

    if (!focusMarker) {
        var el = document.createElement('div');
        el.className = 'focus-marker';
        focusMarker = new maplibregl.Marker({ element: el, anchor: 'center' });
    }
    focusMarker.setLngLat(target).addTo(map);
    var el2 = focusMarker.getElement();
    el2.classList.remove('is-pinging');
    void el2.offsetWidth; // restart the animation
    el2.classList.add('is-pinging');
}

// Each marker is a 32px tap area (.marker) around the small visible shape.
function addMarker(coords, className, html, glyph) {
    var el = document.createElement('div');
    el.className = 'marker';
    var shape = document.createElement('span');
    shape.className = className;
    if (glyph) shape.textContent = glyph;
    el.appendChild(shape);
    el.addEventListener('click', function (e) {
        e.stopPropagation();
        showPopup(lngLat(coords), html);
    });

    new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(lngLat(coords))
        .addTo(map);
}

function firstLabelLayerId() {
    var layers = map.getStyle().layers || [];
    for (var i = 0; i < layers.length; i++) {
        if (layers[i].type === 'symbol') {
            return layers[i].id;
        }
    }
    return undefined;
}

map.on('load', function () {
    useGreekLabels();
    usePeriodMap();
    collapseAttribution();

    map.addSource('terrain', {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 15,
        encoding: 'terrarium',
        attribution: 'Terrain © <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen/AWS</a>'
    });

    map.addLayer({
        id: 'color-relief',
        type: 'color-relief',
        source: 'terrain',
        paint: {
            'color-relief-opacity': 0.42,
            'color-relief-color': [
                'interpolate', ['linear'], ['elevation'],
                0, 'rgba(214, 226, 196, 0)',
                80, '#d8e3b8',
                250, '#e6dcb0',
                600, '#ddc48a',
                1100, '#c9a56c',
                1700, '#b88a58',
                2400, '#a0704c'
            ]
        }
    }, firstLabelLayerId());

    map.addLayer({
        id: 'hillshade',
        type: 'hillshade',
        source: 'terrain',
        paint: {
            'hillshade-exaggeration': 0.55,
            'hillshade-illumination-direction': 315,
            'hillshade-shadow-color': '#6b4a32',
            'hillshade-highlight-color': '#fff3dc',
            'hillshade-accent-color': '#8a6844'
        }
    }, firstLabelLayerId());

    var zoneFeatures = zones.map(function (zone) {
        var ring = zone.coords.map(lngLat);
        ring.push(ring[0]);

        return {
            type: 'Feature',
            properties: { name: zone.name },
            geometry: {
                type: 'Polygon',
                coordinates: [ring]
            }
        };
    });

    map.addSource('zones', {
        type: 'geojson',
        data: {
            type: 'FeatureCollection',
            features: zoneFeatures
        }
    });

    map.addLayer({
        id: 'zones-fill',
        type: 'fill',
        source: 'zones',
        paint: {
            'fill-color': '#cc0000',
            'fill-opacity': 0.07
        }
    }, firstLabelLayerId());

    map.addLayer({
        id: 'zones-line',
        type: 'line',
        source: 'zones',
        paint: {
            'line-color': '#b31b1b',
            'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.5, 9, 2.5],
            'line-opacity': 0.85
        }
    }, firstLabelLayerId());

    // Zone names written across each zone, in Greek capitals without accents.
    function greekCaps(text) {
        return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    }

    map.addSource('zone-labels', {
        type: 'geojson',
        data: {
            type: 'FeatureCollection',
            features: zones.map(function (zone) {
                var lat = 0, lng = 0;
                zone.coords.forEach(function (c) { lat += c[0]; lng += c[1]; });
                return {
                    type: 'Feature',
                    properties: { label: greekCaps(zone.name) },
                    geometry: { type: 'Point', coordinates: [lng / zone.coords.length, lat / zone.coords.length] }
                };
            })
        }
    });

    map.addLayer({
        id: 'zones-label',
        type: 'symbol',
        source: 'zone-labels',
        layout: {
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Italic'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 9, 14],
            'text-letter-spacing': 0.18,
            'text-max-width': 8,
            'text-allow-overlap': true
        },
        paint: {
            'text-color': '#8f1515',
            'text-opacity': 0.8,
            'text-halo-color': 'rgba(255, 243, 220, 0.85)',
            'text-halo-width': 1.4
        }
    });

    map.on('click', 'zones-fill', function (e) {
        showPopup(e.lngLat, popupHtml(e.features[0].properties.name, 'Επιχειρησιακή ζώνη'));
    });

    map.on('mouseenter', 'zones-fill', function () {
        map.getCanvas().style.cursor = 'pointer';
    });

    map.on('mouseleave', 'zones-fill', function () {
        map.getCanvas().style.cursor = '';
    });
});

events.forEach(function (e) {
    var className = e.type === 'battle' ? 'marker-battle' : 'marker-event';
    var html = popupHtml(e.title, e.type === 'battle' ? 'Μάχη' : 'Ιστορικό γεγονός', e.text);

    addMarker(e.coords, className, html, e.type === 'battle' ? '✖' : '');
});

headquarters.forEach(function (hq) {
    addMarker(hq.coords, 'marker-hq', popupHtml(hq.name, 'Αρχηγείο', hq.text));
});

var formationClass = {
    division: 'marker-division',
    brigade: 'marker-brigade',
    independent: 'marker-independent',
    battalion: 'marker-battalion',
    staff: 'marker-staff'
};

var formationKind = {
    division: 'Μεραρχία',
    brigade: 'Ταξιαρχία',
    independent: 'Ανεξάρτητο τμήμα',
    battalion: 'Τάγμα',
    staff: 'Επιτελική υπηρεσία'
};

formations.forEach(function (f) {
    addMarker(f.coords, formationClass[f.type], popupHtml(f.name, formationKind[f.type]));
});
