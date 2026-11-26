import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { PlaceSummary } from '../../api/samoApi';

export interface NavigableMapViewProps {
  places: PlaceSummary[];
  selectedPlaceId: string | null;
  centerCoordinates: { lat: number; lon: number };
  userLocation?: { lat: number; lon: number } | null;
  recenterNonce?: number;
  controlsBottomOffset?: number;
  mapLanguage?: string;
  isNight: boolean;
  onSelectPlace: (placeId: string) => void;
}

const CATEGORY_CONFIGS: Record<string, { emoji: string; bg: string }> = {
  landmark: { emoji: '🏛️', bg: '#0284C7' },
  religious_site: { emoji: '🕌', bg: '#0891B2' },
  restaurant: { emoji: '🍲', bg: '#D97706' },
  market: { emoji: '🧺', bg: '#059669' },
  museum: { emoji: '🏺', bg: '#7C3AED' },
  accommodation: { emoji: '🏨', bg: '#E11D48' },
};

const MAPLIBRE_CSS_ID = 'safar-maplibre-css';
const MAPLIBRE_JS_ID = 'safar-maplibre-js';
const CUSTOM_CSS_ID = 'safar-maplibre-custom-css';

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
        .safar-custom-marker {
          display: flex;
          flex-direction: column;
          align-items: center;
          cursor: pointer;
          user-select: none;
        }
        .safar-pin-icon {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 18px;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
          border: 2.5px solid #FFFFFF;
          transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .safar-pin-icon.selected {
          transform: scale(1.22);
          border: 3px solid #D97706;
          box-shadow: 0 0 0 4px rgba(217, 119, 6, 0.25), 0 6px 16px rgba(0, 0, 0, 0.35);
        }
        .safar-pin-label {
          margin-top: 4px;
          padding: 2px 7px;
          border-radius: 6px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
          max-width: 150px;
          overflow: hidden;
          text-overflow: ellipsis;
          box-shadow: 0 2px 5px rgba(0, 0, 0, 0.16);
        }
        .safar-pin-label.day { background: #FFFFFF; color: #09090B; }
        .safar-pin-label.night { background: #18181B; color: #FAFAFA; border: 1px solid #3F3F46; }
        .safar-user-marker {
          position: relative;
          width: 28px;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .safar-user-pulse {
          position: absolute;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: rgba(37, 99, 235, 0.28);
          animation: safarGpsPulse 2s ease-out infinite;
        }
        .safar-user-dot {
          width: 14px;
          height: 14px;
          border-radius: 50%;
          background: #2563EB;
          border: 2.5px solid #FFFFFF;
          box-shadow: 0 2px 6px rgba(37, 99, 235, 0.5);
          z-index: 2;
        }
        @keyframes safarGpsPulse {
          0% { transform: scale(0.7); opacity: 0.9; }
          100% { transform: scale(1.9); opacity: 0; }
        }
        .safar-popup-card {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          padding: 4px;
          min-width: 180px;
        }
        .safar-popup-category {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          color: #0284C7;
          margin-bottom: 2px;
        }
        .safar-popup-title {
          font-size: 14px;
          font-weight: 700;
          margin-bottom: 4px;
        }
        .safar-popup-sub {
          font-size: 11px;
          opacity: 0.78;
          margin-bottom: 8px;
        }
        .safar-popup-btn {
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

  // Update bottom-right NavigationControl offset when voice sheet opens/closes
  useEffect(() => {
    if (!containerRef.current) return;
    const ctrl = containerRef.current.querySelector('.maplibregl-ctrl-bottom-right') as HTMLElement | null;
    if (ctrl) {
      ctrl.style.marginBottom = `${controlsBottomOffset}px`;
      ctrl.style.transition = 'margin-bottom 0.2s ease';
    }
  }, [controlsBottomOffset, isMapReady]);

  // Render/update place markers
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = mapLibreRef.current;
    if (!map || !maplibregl) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    places.forEach((place) => {
      if (!place.coordinates) return;
      const isSel = place.place_id === selectedPlaceId;
      const conf = CATEGORY_CONFIGS[place.category] || { emoji: '📍', bg: '#2E9B68' };

      const el = document.createElement('div');
      el.className = 'safar-custom-marker';

      const pinDiv = document.createElement('div');
      pinDiv.className = `safar-pin-icon ${isSel ? 'selected' : ''}`;
      pinDiv.style.background = conf.bg;
      pinDiv.textContent = conf.emoji;

      const labelDiv = document.createElement('div');
      labelDiv.className = `safar-pin-label ${isNight ? 'night' : 'day'}`;
      labelDiv.textContent = place.name;

      el.appendChild(pinDiv);
      el.appendChild(labelDiv);

      const popupEl = document.createElement('div');
      popupEl.className = 'safar-popup-card';
      popupEl.style.color = isNight ? '#FAFAFA' : '#09090B';

      const catEl = document.createElement('div');
      catEl.className = 'safar-popup-category';
      catEl.textContent = place.category.replace('_', ' ');

      const titleEl = document.createElement('div');
      titleEl.className = 'safar-popup-title';
      titleEl.textContent = place.name;

      const subEl = document.createElement('div');
      subEl.className = 'safar-popup-sub';
      subEl.textContent = place.opening_hours ? 'Open · 09:00 - 18:00' : 'Samo Verified Place';

      const btnEl = document.createElement('button');
      btnEl.className = 'safar-popup-btn';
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
      uEl.className = 'safar-user-marker';
      uEl.innerHTML = '<div class="safar-user-pulse"></div><div class="safar-user-dot"></div>';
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
