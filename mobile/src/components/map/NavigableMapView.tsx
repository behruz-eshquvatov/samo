import React, { useRef, useEffect } from 'react';
import { View, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { PlaceSummary } from '../../api/samoApi';

interface NavigableMapViewProps {
  places: PlaceSummary[];
  selectedPlaceId: string | null;
  centerCoordinates: { lat: number; lon: number };
  userLocation?: { lat: number; lon: number } | null;
  routeStops?: { lat: number; lon: number; name?: string }[];
  recenterNonce?: number;
  controlsBottomOffset?: number;
  mapLanguage?: string;
  isNight: boolean;
  onSelectPlace: (placeId: string) => void;
}

export const NavigableMapView: React.FC<NavigableMapViewProps> = ({
  places,
  selectedPlaceId,
  centerCoordinates,
  userLocation = null,
  recenterNonce = 0,
  controlsBottomOffset = 0,
  mapLanguage = 'en',
  isNight,
  onSelectPlace,
}) => {
  const webViewRef = useRef<any>(null);
  const iframeRef = useRef<any>(null);

  // OpenFreeMap vector styles:
  // Bright / Liberty for day, Dark for night (100% free, unlimited, no API key required)
  const openFreeMapStyle = isNight
    ? 'https://tiles.openfreemap.org/styles/dark'
    : 'https://tiles.openfreemap.org/styles/bright';

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { width: 100%; height: 100%; overflow: hidden; background: ${isNight ? '#0C0C0C' : '#F8F4F0'}; }

    /* Custom Silk Road Interactive Markers */
    .custom-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
    }
    .pin-icon {
      width: 22px;
      height: 22px;
      border-radius: 7px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
      border: 1px solid #FFFFFF;
      transition: transform 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275);
    }
    .pin-icon svg, .cluster-marker svg {
      width: 11px;
      height: 11px;
    }
    .pin-icon.selected {
      transform: scale(1.2);
      border-color: #2E9B68;
      box-shadow: 0 0 0 2px rgba(46, 155, 104, 0.4), 0 4px 10px rgba(0,0,0,0.45);
    }
    .pin-label {
      background: ${isNight ? '#1E293B' : '#FFFFFF'};
      color: ${isNight ? '#F1F5F9' : '#0F172A'};
      font-size: 9px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 4px;
      margin-top: 2px;
      white-space: nowrap;
      box-shadow: 0 1px 4px rgba(0,0,0,0.22);
      border: 1px solid ${isNight ? '#334155' : '#E2E8F0'};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .cluster-marker {
      height: 22px;
      min-width: 28px;
      padding: 0 6px;
      border-radius: 999px;
      background: #E11D48;
      color: #FFFFFF;
      border: 1px solid #FFFFFF;
      box-shadow: 0 2px 7px rgba(0,0,0,0.32);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      font-size: 10px;
      font-weight: 800;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      transition: transform 0.2s ease;
    }
    .cluster-marker.large {
      height: 25px;
      min-width: 32px;
      padding: 0 7px;
      font-size: 11px;
    }

    /* MapLibre Popup Styling */
    .maplibregl-popup-content {
      background: ${isNight ? '#18181B' : '#FFFFFF'};
      color: ${isNight ? '#FAFAFA' : '#09090B'};
      border-radius: 12px;
      padding: 12px 14px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.3);
      border: 1px solid ${isNight ? '#27272A' : '#E4E4E7'};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .maplibregl-popup-tip {
      border-top-color: ${isNight ? '#18181B' : '#FFFFFF'} !important;
      border-bottom-color: ${isNight ? '#18181B' : '#FFFFFF'} !important;
    }
    .popup-card {
      min-width: 150px;
    }
    .popup-category {
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #2E9B68;
      margin-bottom: 3px;
    }
    .popup-title {
      font-size: 14px;
      font-weight: 700;
      margin-bottom: 4px;
      line-height: 1.25;
    }
    .popup-sub {
      font-size: 11px;
      opacity: 0.8;
      margin-bottom: 8px;
    }
    .popup-btn {
      display: block;
      background: #2E9B68;
      color: #FFFFFF;
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      text-align: center;
      cursor: pointer;
    }

    /* User Live GPS Location Marker */
    .user-location-marker {
      position: relative;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .user-location-pulse {
      position: absolute;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: rgba(37, 99, 235, 0.28);
      animation: gpsPulse 2s ease-out infinite;
    }
    .user-location-dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #2563EB;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 2px 6px rgba(37, 99, 235, 0.5);
      z-index: 2;
    }
    @keyframes gpsPulse {
      0% { transform: scale(0.7); opacity: 0.9; }
      100% { transform: scale(1.9); opacity: 0; }
    }
    .maplibregl-ctrl-bottom-left {
      margin-bottom: ${controlsBottomOffset}px;
      margin-left: 10px;
      transition: margin-bottom 0.2s ease;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
  <script>
    const center = [${centerCoordinates.lon}, ${centerCoordinates.lat}];

    // Initialize MapLibre with OpenFreeMap vector style
    const map = new maplibregl.Map({
      container: 'map',
      style: '${openFreeMapStyle}',
      center: center,
      zoom: 13.8,
      pitch: 35, // 3D tilt for Silk Road landmarks
      bearing: -10,
      attributionControl: false
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true }), 'bottom-left');

    // Translate OpenFreeMap vector tile labels to the user's selected language
    const targetLang = ${JSON.stringify(mapLanguage)};
    map.on('style.load', function() {
      try {
        const layers = map.getStyle().layers || [];
        layers.forEach(function(layer) {
          if (layer.type === 'symbol' && layer.layout && layer.layout['text-field']) {
            map.setLayoutProperty(layer.id, 'text-field', [
              'coalesce',
              ['get', 'name:' + targetLang],
              ['get', 'name:latin'],
              ['get', 'name']
            ]);
          }
        });
      } catch (e) {}
    });

    const SVG_ICONS = {
      landmark: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V10"/><path d="M9 21V10"/><path d="M15 21V10"/><path d="M19 21V10"/><path d="M2 10l10-6 10 6H2z"/></svg>',
      religious_site: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M6 21v-8a6 6 0 0 1 12 0v8"/><path d="M12 3v4"/><path d="M10 21v-4a2 2 0 0 1 4 0v4"/></svg>',
      restaurant: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
      market: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
      museum: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6a3 3 0 0 1 6 0v6"/></svg>',
      hotel: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>',
      default: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>'
    };

    const categoryConfigs = {
      landmark: { icon: SVG_ICONS.landmark, bg: '#0284C7' },
      religious_site: { icon: SVG_ICONS.religious_site, bg: '#0891B2' },
      restaurant: { icon: SVG_ICONS.restaurant, bg: '#D97706' },
      market: { icon: SVG_ICONS.market, bg: '#059669' },
      museum: { icon: SVG_ICONS.museum, bg: '#7C3AED' },
      hotel: { icon: SVG_ICONS.hotel, bg: '#E11D48' },
      accommodation: { icon: SVG_ICONS.hotel, bg: '#E11D48' }
    };

    const places = ${JSON.stringify(places)};
    const selectedId = ${JSON.stringify(selectedPlaceId)};
    let activeMarkers = [];
    const CLUSTER_ZOOM_MAX = 15.4;
    const CLUSTER_RADIUS_PX = 60;

    function buildClusters() {
      const zoom = map.getZoom();
      if (zoom >= CLUSTER_ZOOM_MAX) {
        return places.map(p => ({ places: [p], lat: p.coordinates.lat, lon: p.coordinates.lon }));
      }
      const projected = places.map(p => ({
        place: p,
        pt: map.project([p.coordinates.lon, p.coordinates.lat]),
      }));
      const visited = new Array(projected.length).fill(false);
      const clusters = [];
      for (let i = 0; i < projected.length; i++) {
        if (visited[i]) continue;
        visited[i] = true;
        const group = [projected[i].place];
        let sumLat = projected[i].place.coordinates.lat;
        let sumLon = projected[i].place.coordinates.lon;
        for (let j = i + 1; j < projected.length; j++) {
          if (visited[j]) continue;
          const dx = projected[i].pt.x - projected[j].pt.x;
          const dy = projected[i].pt.y - projected[j].pt.y;
          if (dx * dx + dy * dy <= CLUSTER_RADIUS_PX * CLUSTER_RADIUS_PX) {
            visited[j] = true;
            group.push(projected[j].place);
            sumLat += projected[j].place.coordinates.lat;
            sumLon += projected[j].place.coordinates.lon;
          }
        }
        clusters.push({
          places: group,
          lat: sumLat / group.length,
          lon: sumLon / group.length,
        });
      }
      return clusters;
    }

    function renderMarkers() {
      activeMarkers.forEach(m => m.remove());
      activeMarkers = [];

      const clusters = buildClusters();
      clusters.forEach(cluster => {
        if (cluster.places.length > 1) {
          const counts = {};
          cluster.places.forEach(p => { counts[p.category] = (counts[p.category] || 0) + 1; });
          const topCategory = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
          const clusterConf = categoryConfigs[topCategory] || { icon: SVG_ICONS.hotel, bg: '#E11D48' };

          const el = document.createElement('div');
          el.className = 'cluster-marker' + (cluster.places.length >= 10 ? ' large' : '');
          el.style.background = clusterConf.bg;
          el.innerHTML = \`<span style="display:flex;align-items:center;">\${clusterConf.icon}</span><span>\${cluster.places.length}</span>\`;
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            map.flyTo({
              center: [cluster.lon, cluster.lat],
              zoom: Math.min(map.getZoom() + 2.2, 16),
              speed: 1.2,
              essential: true,
            });
          });
          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([cluster.lon, cluster.lat])
            .addTo(map);
          activeMarkers.push(marker);
          return;
        }

        const place = cluster.places[0];
        const isSel = place.place_id === selectedId;
        const conf = categoryConfigs[place.category] || { icon: SVG_ICONS.default, bg: '#2E9B68' };

        const el = document.createElement('div');
        el.className = 'custom-marker';
        el.innerHTML = \`
          <div class="pin-icon \${isSel ? 'selected' : ''}" style="background: \${conf.bg};">
            \${conf.icon}
          </div>
          <div class="pin-label">\${place.name}</div>
        \`;

        const popup = new maplibregl.Popup({ offset: 25, closeButton: false }).setHTML(\`
          <div class="popup-card">
            <div class="popup-category">\${place.category.replace('_', ' ')}</div>
            <div class="popup-title">\${place.name}</div>
            <div class="popup-sub">\${place.opening_hours ? 'Open · 09:00 - 18:00' : 'Samo Verified Monument'}</div>
            <div class="popup-btn" onclick="handleMarkerClick('\${place.place_id}')">Open Story & Details →</div>
          </div>
        \`);

        el.addEventListener('click', () => {
          handleMarkerClick(place.place_id);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([place.coordinates.lon, place.coordinates.lat])
          .setPopup(popup)
          .addTo(map);

        activeMarkers.push(marker);
        if (isSel) {
          popup.addTo(map);
        }
      });
    }

    renderMarkers();
    map.on('zoomend', renderMarkers);
    map.on('moveend', renderMarkers);

    // Live User Location Marker
    let userMarker = null;
    window.updateUserLocation = function(lat, lon) {
      if (typeof map === 'undefined') return;
      if (!userMarker) {
        const uEl = document.createElement('div');
        uEl.className = 'user-location-marker';
        uEl.innerHTML = '<div class="user-location-pulse"></div><div class="user-location-dot"></div>';
        userMarker = new maplibregl.Marker({ element: uEl })
          .setLngLat([lon, lat])
          .addTo(map);
      } else {
        userMarker.setLngLat([lon, lat]);
      }
    };

    window.flyToLocation = function(lat, lon) {
      if (typeof map !== 'undefined' && map.flyTo) {
        map.flyTo({
          center: [lon, lat],
          zoom: 15.2,
          speed: 1.2,
          curve: 1.4,
          essential: true
        });
      }
    };

    const initialUserLoc = ${JSON.stringify(userLocation)};
    if (initialUserLoc && typeof initialUserLoc.lat === 'number' && typeof initialUserLoc.lon === 'number') {
      window.updateUserLocation(initialUserLoc.lat, initialUserLoc.lon);
    }

    window.addEventListener('message', function(e) {
      try {
        const msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (msg && msg.type === 'UPDATE_USER_LOCATION') {
          window.updateUserLocation(msg.lat, msg.lon);
        } else if (msg && msg.type === 'FLY_TO_USER') {
          window.flyToLocation(msg.lat, msg.lon);
        }
      } catch (err) {}
    });

    window.handleMarkerClick = function(id) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SELECT_PLACE', placeId: id }));
      } else if (window.parent) {
        window.parent.postMessage(JSON.stringify({ type: 'SELECT_PLACE', placeId: id }), '*');
      }
    };
  </script>
</body>
</html>
  `;

  // Listen to web postMessage when running in a browser
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const handleWebMessage = (e: MessageEvent) => {
        try {
          const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
          if (data?.type === 'SELECT_PLACE' && data.placeId) {
            onSelectPlace(data.placeId);
          }
        } catch {}
      };
      window.addEventListener('message', handleWebMessage);
      return () => window.removeEventListener('message', handleWebMessage);
    }
  }, [onSelectPlace]);

  // Update user GPS marker without reloading the map
  useEffect(() => {
    if (!userLocation) return;
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ type: 'UPDATE_USER_LOCATION', lat: userLocation.lat, lon: userLocation.lon }),
        '*'
      );
    } else if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.updateUserLocation) { window.updateUserLocation(${userLocation.lat}, ${userLocation.lon}); } true;`
      );
    }
  }, [userLocation?.lat, userLocation?.lon]);

  // Fly to user's current location when recenter button is pressed
  useEffect(() => {
    if (!recenterNonce || !userLocation) return;
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ type: 'FLY_TO_USER', lat: userLocation.lat, lon: userLocation.lon }),
        '*'
      );
    } else if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.flyToLocation) { window.flyToLocation(${userLocation.lat}, ${userLocation.lon}); } true;`
      );
    }
  }, [recenterNonce]);

  // Fly smoothly to new coordinates when city or landmark changes
  useEffect(() => {
    if (webViewRef.current) {
      const js = `
        if (typeof map !== 'undefined' && map.flyTo) {
          map.flyTo({
            center: [${centerCoordinates.lon}, ${centerCoordinates.lat}],
            zoom: 14.2,
            speed: 1.2,
            curve: 1.4,
            essential: true
          });
        }
      `;
      webViewRef.current.injectJavaScript(js);
    }
  }, [centerCoordinates.lat, centerCoordinates.lon]);

  const onMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'SELECT_PLACE' && data.placeId) {
        onSelectPlace(data.placeId);
      }
    } catch (err) {
      console.warn('MapLibre WebView postMessage parsing error:', err);
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { minHeight: '100vh' as any }]}>
        <iframe
          ref={iframeRef}
          title="MapLibre OpenFreeMap"
          srcDoc={htmlContent}
          style={{ width: '100%', height: '100%', border: 'none' } as any}
        />
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { minHeight: '100vh' as any }]}>
        <iframe
          srcDoc={htmlContent}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100%',
            height: '100%',
            border: 'none',
          }}
          title="Samo Map"
        />
      </View>
    );
  }

  const WebViewComponent = WebView as any;

  return (
    <View style={styles.container}>
      <WebViewComponent
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: htmlContent }}
        style={styles.webView}
        scrollEnabled={false}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        onMessage={onMessage}
        renderLoading={() => (
          <View style={styles.loader}>
            <ActivityIndicator size="large" color="#2E9B68" />
          </View>
        )}
        startInLoadingState={true}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loader: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
});
