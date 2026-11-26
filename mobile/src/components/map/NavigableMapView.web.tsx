import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { PlaceSummary } from '../../api/samoApi';

export interface NavigableMapViewProps {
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

const SVG_ICONS: Record<string, string> = {
  landmark:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V10"/><path d="M9 21V10"/><path d="M15 21V10"/><path d="M19 21V10"/><path d="M2 10l10-6 10 6H2z"/></svg>',
  religious_site:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M6 21v-8a6 6 0 0 1 12 0v8"/><path d="M12 3v4"/><path d="M10 21v-4a2 2 0 0 1 4 0v4"/></svg>',
  restaurant:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
  market:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
  museum:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6a3 3 0 0 1 6 0v6"/></svg>',
  hotel:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>',
  default:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
};

const CATEGORY_CONFIGS: Record<string, { icon: string; bg: string }> = {
  landmark: { icon: SVG_ICONS.landmark ?? '', bg: '#0284C7' },
  religious_site: { icon: SVG_ICONS.religious_site ?? '', bg: '#0891B2' },
  restaurant: { icon: SVG_ICONS.restaurant ?? '', bg: '#D97706' },
  market: { icon: SVG_ICONS.market ?? '', bg: '#059669' },
  museum: { icon: SVG_ICONS.museum ?? '', bg: '#7C3AED' },
  hotel: { icon: SVG_ICONS.hotel ?? '', bg: '#E11D48' },
  accommodation: { icon: SVG_ICONS.hotel ?? '', bg: '#E11D48' },
};

const MAPLIBRE_CSS_ID = 'samo-maplibre-css';
const MAPLIBRE_JS_ID = 'samo-maplibre-js';
const CUSTOM_CSS_ID = 'samo-maplibre-custom-css';

function ensureMapLibreAssets(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('No DOM'));
      return;
    }

    if (!document.getElementById(MAPLIBRE_CSS_ID)) {
      const link = document.createElement('link');
      link.id = MAPLIBRE_CSS_ID;
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css';
      document.head.appendChild(link);
    }

    if (!document.getElementById(CUSTOM_CSS_ID)) {
      const style = document.createElement('style');
      style.id = CUSTOM_CSS_ID;
      style.textContent = `
        .samo-custom-marker {
          display: flex;
          flex-direction: column;
          align-items: center;
          cursor: pointer;
          user-select: none;
        }
        .samo-pin-icon {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
          border: 1px solid #FFFFFF;
          transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .samo-pin-icon svg, .samo-cluster-marker svg {
          width: 11px;
          height: 11px;
        }
        .samo-pin-icon.selected {
          transform: scale(1.2);
          border: 1.5px solid #D97706;
          box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.25), 0 4px 10px rgba(0, 0, 0, 0.35);
        }
        .samo-pin-label {
          margin-top: 2px;
          padding: 1px 5px;
          border-radius: 4px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 9px;
          font-weight: 700;
          white-space: nowrap;
          max-width: 120px;
          overflow: hidden;
          text-overflow: ellipsis;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16);
        }
        .samo-pin-label.day { background: #FFFFFF; color: #09090B; }
        .samo-pin-label.night { background: #18181B; color: #FAFAFA; border: 1px solid #3F3F46; }
        .samo-cluster-marker {
          height: 22px;
          min-width: 28px;
          padding: 0 6px;
          border-radius: 999px;
          background: #E11D48;
          color: #FFFFFF;
          border: 1px solid #FFFFFF;
          box-shadow: 0 2px 7px rgba(0, 0, 0, 0.32);
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 3px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 10px;
          font-weight: 800;
          cursor: pointer;
          user-select: none;
          transition: transform 0.2s ease;
        }
        .samo-cluster-marker.large {
          height: 25px;
          min-width: 32px;
          padding: 0 7px;
          font-size: 11px;
        }
        .samo-user-marker {
          position: relative;
          width: 28px;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .samo-user-pulse {
          position: absolute;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: rgba(37, 99, 235, 0.28);
          animation: samoGpsPulse 2s ease-out infinite;
        }
        .samo-user-dot {
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: #2563EB;
          border: 2.5px solid #FFFFFF;
          box-shadow: 0 2px 6px rgba(37, 99, 235, 0.5);
          z-index: 2;
        }
        @keyframes samoGpsPulse {
          0% { transform: scale(0.7); opacity: 0.9; }
          100% { transform: scale(1.9); opacity: 0; }
        }
        .samo-popup-card {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          padding: 4px;
          min-width: 180px;
        }
        .samo-popup-category {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          color: #0284C7;
          margin-bottom: 2px;
        }
        .samo-popup-title {
          font-size: 14px;
          font-weight: 700;
          margin-bottom: 4px;
        }
        .samo-popup-sub {
          font-size: 11px;
          opacity: 0.78;
          margin-bottom: 8px;
        }
        .samo-popup-btn {
          display: block;
          background: #0F172A;
          color: #FFFFFF;
          padding: 6px 10px;
          border-radius: 6px;
          font-size: 11px;
          font-weight: 600;
          text-align: center;
          cursor: pointer;
          border: none;
          width: 100%;
        }
      `;
      document.head.appendChild(style);
    }

    if ((window as any).maplibregl) {
      resolve((window as any).maplibregl);
      return;
    }

    let script = document.getElementById(MAPLIBRE_JS_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = MAPLIBRE_JS_ID;
      script.src = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js';
      script.async = true;
      script.onload = () => resolve((window as any).maplibregl);
      script.onerror = (e) => reject(e);
      document.head.appendChild(script);
    } else {
      script.addEventListener('load', () => resolve((window as any).maplibregl));
      script.addEventListener('error', (e) => reject(e));
    }
  });
}

export const NavigableMapView: React.FC<NavigableMapViewProps> = ({
  places,
  selectedPlaceId,
  centerCoordinates,
  userLocation = null,
  routeStops = [],
  recenterNonce = 0,
  controlsBottomOffset = 0,
  mapLanguage = 'en',
  isNight,
  onSelectPlace,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const mapLibreRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const userMarkerRef = useRef<any>(null);
  const onSelectPlaceRef = useRef(onSelectPlace);
  const [isMapReady, setIsMapReady] = useState(false);

  onSelectPlaceRef.current = onSelectPlace;

  const styleUrl = isNight
    ? 'https://tiles.openfreemap.org/styles/dark'
    : 'https://tiles.openfreemap.org/styles/bright';

  const applyMapLanguage = (map: any, lang: string) => {
    try {
      const style = map.getStyle();
      const layers = style?.layers || [];
      layers.forEach((layer: any) => {
        if (layer.type === 'symbol' && layer.layout && layer.layout['text-field']) {
          map.setLayoutProperty(layer.id, 'text-field', [
            'coalesce',
            ['get', `name:${lang}`],
            ['get', 'name:latin'],
            ['get', 'name'],
          ]);
        }
      });
    } catch {}
  };

  // Initialize MapLibre once on mount
  useEffect(() => {
    let isMounted = true;

    ensureMapLibreAssets()
      .then((maplibregl) => {
        if (!isMounted || !containerRef.current || mapRef.current) return;
        mapLibreRef.current = maplibregl;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: styleUrl,
          center: [centerCoordinates.lon, centerCoordinates.lat],
          zoom: 13.8,
          pitch: 35,
          bearing: -10,
          attributionControl: false,
        });

        map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true }), 'bottom-right');

        map.on('style.load', () => {
          applyMapLanguage(map, mapLanguage);
        });

        map.on('load', () => {
          if (isMounted) setIsMapReady(true);
        });

        mapRef.current = map;
      })
      .catch((err) => {
        console.warn('Failed to initialize MapLibre Web:', err);
      });

    return () => {
      isMounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Update style when day/night changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(styleUrl);
  }, [styleUrl]);

  // Update vector label language
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded?.()) return;
    applyMapLanguage(map, mapLanguage);
  }, [mapLanguage]);

  // Draw multi-stop route polyline from current location -> Stop 1 -> Stop 2 -> ...
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = mapLibreRef.current;
    if (!map || !isMapReady) return;

    const waypoints: { lat: number; lon: number }[] = [
      ...(userLocation ? [userLocation] : []),
      ...(routeStops || []).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon)),
    ];

    const applyRouteGeoJson = (geometry: any) => {
      const draw = () => {
        try {
          if (!map.isStyleLoaded?.() && !map.getStyle()) return;
          const sourceId = 'samo-route-source';
          const layerId = 'samo-route-layer';
          const data = {
            type: 'Feature',
            properties: {},
            geometry,
          };
          const existing = map.getSource(sourceId);
          if (existing) {
            existing.setData(data);
          } else {
            map.addSource(sourceId, { type: 'geojson', data });
            map.addLayer({
              id: layerId,
              type: 'line',
              source: sourceId,
              layout: { 'line-join': 'round', 'line-cap': 'round' },
              paint: {
                'line-color': '#D4AF37',
                'line-width': 4,
                'line-opacity': 0.92,
              },
            });
          }

          if (maplibregl && waypoints.length >= 2) {
            const bounds = new maplibregl.LngLatBounds();
            waypoints.forEach((w) => bounds.extend([w.lon, w.lat]));
            map.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 700 });
          }
        } catch {
          // Style might still be loading
        }
      };

      if (map.isStyleLoaded?.()) {
        draw();
      } else {
        map.once('style.load', draw);
      }
    };

    if (waypoints.length < 2) {
      try {
        if (map.getLayer('samo-route-layer')) map.removeLayer('samo-route-layer');
        if (map.getSource('samo-route-source')) map.removeSource('samo-route-source');
      } catch {}
      return;
    }

    let cancelled = false;
    const coordStr = waypoints.map((w) => `${w.lon},${w.lat}`).join(';');
    fetch(`https://router.project-osrm.org/route/v1/foot/${coordStr}?overview=full&geometries=geojson`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return;
        const geom = json?.routes?.[0]?.geometry;
        if (geom) {
          applyRouteGeoJson(geom);
        } else {
          applyRouteGeoJson({
            type: 'LineString',
            coordinates: waypoints.map((w) => [w.lon, w.lat]),
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        applyRouteGeoJson({
          type: 'LineString',
          coordinates: waypoints.map((w) => [w.lon, w.lat]),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routeStops, userLocation, isMapReady, isNight]);

  // Update bottom-right NavigationControl offset when voice sheet opens/closes
  useEffect(() => {
    if (!containerRef.current) return;
    const ctrl = containerRef.current.querySelector('.maplibregl-ctrl-bottom-right') as HTMLElement | null;
    if (ctrl) {
      ctrl.style.marginBottom = `${controlsBottomOffset}px`;
      ctrl.style.transition = 'margin-bottom 0.2s ease';
    }
  }, [controlsBottomOffset, isMapReady]);

  // Render/update place markers with zoom-based screen-space clustering
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = mapLibreRef.current;
    if (!map || !maplibregl) return;

    const CLUSTER_ZOOM_MAX = 15.4;
    const CLUSTER_RADIUS_PX = 60;

    const renderMarkers = () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const validPlaces = places.filter(
        (p): p is PlaceSummary & { coordinates: { lat: number; lon: number } } =>
          Boolean(p.coordinates)
      );
      const zoom = map.getZoom();

      const clusters: {
        places: (PlaceSummary & { coordinates: { lat: number; lon: number } })[];
        lat: number;
        lon: number;
      }[] = [];
      if (zoom >= CLUSTER_ZOOM_MAX) {
        validPlaces.forEach((p) =>
          clusters.push({ places: [p], lat: p.coordinates.lat, lon: p.coordinates.lon })
        );
      } else {
        const projected = validPlaces.map((p) => ({
          place: p,
          pt: map.project([p.coordinates.lon, p.coordinates.lat]),
        }));
        const visited = new Array<boolean>(projected.length).fill(false);
        for (let i = 0; i < projected.length; i++) {
          const anchor = projected[i];
          if (!anchor || visited[i]) continue;
          visited[i] = true;
          const group = [anchor.place];
          let sumLat = anchor.place.coordinates.lat;
          let sumLon = anchor.place.coordinates.lon;
          for (let j = i + 1; j < projected.length; j++) {
            const candidate = projected[j];
            if (!candidate || visited[j]) continue;
            const dx = anchor.pt.x - candidate.pt.x;
            const dy = anchor.pt.y - candidate.pt.y;
            if (dx * dx + dy * dy <= CLUSTER_RADIUS_PX * CLUSTER_RADIUS_PX) {
              visited[j] = true;
              group.push(candidate.place);
              sumLat += candidate.place.coordinates.lat;
              sumLon += candidate.place.coordinates.lon;
            }
          }
          clusters.push({
            places: group,
            lat: sumLat / group.length,
            lon: sumLon / group.length,
          });
        }
      }

      clusters.forEach((cluster) => {
        if (cluster.places.length > 1) {
          const counts: Record<string, number> = {};
          cluster.places.forEach((p) => {
            counts[p.category] = (counts[p.category] || 0) + 1;
          });
          const topCategory = Object.keys(counts).sort(
            (a, b) => (counts[b] ?? 0) - (counts[a] ?? 0)
          )[0];
          const clusterConf = (topCategory && CATEGORY_CONFIGS[topCategory]) || {
            icon: SVG_ICONS.hotel ?? '',
            bg: '#E11D48',
          };

          const el = document.createElement('div');
          el.className = `samo-cluster-marker${cluster.places.length >= 10 ? ' large' : ''}`;
          el.style.background = clusterConf.bg;

          const iconSpan = document.createElement('span');
          iconSpan.style.display = 'flex';
          iconSpan.style.alignItems = 'center';
          iconSpan.innerHTML = clusterConf.icon;
          const countSpan = document.createElement('span');
          countSpan.textContent = String(cluster.places.length);
          el.appendChild(iconSpan);
          el.appendChild(countSpan);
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
          markersRef.current.push(marker);
          return;
        }

        const place = cluster.places[0];
        if (!place) return;
        const isSel = place.place_id === selectedPlaceId;
        const conf = CATEGORY_CONFIGS[place.category] || {
          icon: SVG_ICONS.default ?? '',
          bg: '#2E9B68',
        };

        const el = document.createElement('div');
        el.className = 'samo-custom-marker';

        const pinDiv = document.createElement('div');
        pinDiv.className = `samo-pin-icon ${isSel ? 'selected' : ''}`;
        pinDiv.style.background = conf.bg;
        pinDiv.innerHTML = conf.icon;

        const labelDiv = document.createElement('div');
        labelDiv.className = `samo-pin-label ${isNight ? 'night' : 'day'}`;
        labelDiv.textContent = place.name;

        el.appendChild(pinDiv);
        el.appendChild(labelDiv);

        const popupEl = document.createElement('div');
        popupEl.className = 'samo-popup-card';
        popupEl.style.color = isNight ? '#FAFAFA' : '#09090B';

        const catEl = document.createElement('div');
        catEl.className = 'samo-popup-category';
        catEl.textContent = place.category.replace('_', ' ');

        const titleEl = document.createElement('div');
        titleEl.className = 'samo-popup-title';
        titleEl.textContent = place.name;

        const subEl = document.createElement('div');
        subEl.className = 'samo-popup-sub';
        subEl.textContent = place.opening_hours ? 'Open · 09:00 - 18:00' : 'Samo Verified Place';

        const btnEl = document.createElement('button');
        btnEl.className = 'samo-popup-btn';
        btnEl.textContent = 'Open Story & Details →';
        btnEl.onclick = (e) => {
          e.stopPropagation();
          onSelectPlaceRef.current(place.place_id);
        };

        popupEl.appendChild(catEl);
        popupEl.appendChild(titleEl);
        popupEl.appendChild(subEl);
        popupEl.appendChild(btnEl);

        const popup = new maplibregl.Popup({ offset: 25, closeButton: false }).setDOMContent(popupEl);

        el.addEventListener('click', () => {
          onSelectPlaceRef.current(place.place_id);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([place.coordinates.lon, place.coordinates.lat])
          .setPopup(popup)
          .addTo(map);

        if (isSel) {
          popup.addTo(map);
        }

        markersRef.current.push(marker);
      });
    };

    renderMarkers();
    map.on('zoomend', renderMarkers);
    map.on('moveend', renderMarkers);
    return () => {
      map.off('zoomend', renderMarkers);
      map.off('moveend', renderMarkers);
    };
  }, [places, selectedPlaceId, isNight, isMapReady]);

  // Fly smoothly to new coordinates when city or selected landmark changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.flyTo) return;
    map.flyTo({
      center: [centerCoordinates.lon, centerCoordinates.lat],
      zoom: 14.2,
      speed: 1.2,
      curve: 1.4,
      essential: true,
    });
  }, [centerCoordinates.lat, centerCoordinates.lon]);

  // Update user's live GPS marker
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = mapLibreRef.current;
    if (!map || !maplibregl || !userLocation) return;

    if (!userMarkerRef.current) {
      const uEl = document.createElement('div');
      uEl.className = 'samo-user-marker';
      uEl.innerHTML = '<div class="samo-user-pulse"></div><div class="samo-user-dot"></div>';
      userMarkerRef.current = new maplibregl.Marker({ element: uEl })
        .setLngLat([userLocation.lon, userLocation.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userLocation.lon, userLocation.lat]);
    }
  }, [userLocation?.lat, userLocation?.lon, isMapReady]);

  // Fly to user's GPS location when recenter button is pressed
  useEffect(() => {
    const map = mapRef.current;
    if (!recenterNonce || !userLocation || !map?.flyTo) return;
    map.flyTo({
      center: [userLocation.lon, userLocation.lat],
      zoom: 15.2,
      speed: 1.2,
      curve: 1.4,
      essential: true,
    });
  }, [recenterNonce]);

  return (
    <View style={[styles.container, { backgroundColor: isNight ? '#0C0C0C' : '#F8F4F0' }]}>
      <div
        ref={containerRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100%',
          height: '100%',
        }}
      />
      {!isMapReady && (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color="#2E9B68" />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  loader: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
