import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  Image,
  ImageBackground,
  ActivityIndicator,
  TouchableOpacity,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from '../i18n/translations';
import { SamoApi, PlaceSummary, CategoryItem } from '../api/samoApi';
import { LocationDetailsModal } from '../components/landmarks/LocationDetailsModal';

const CATEGORY_IMAGES: Record<string, string> = {
  all: 'https://images.unsplash.com/photo-1596484552834-6a58f850e0a1?w=600&q=80',
  landmark: 'https://images.unsplash.com/photo-1565008576549-57569a49371d?w=600&q=80',
  market: 'https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?w=600&q=80',
  museum: 'https://images.unsplash.com/photo-1584467541268-b040f83be3fd?w=600&q=80',
  religious_site: 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?w=600&q=80',
  restaurant: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600&q=80',
  accommodation: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&q=80',
};

interface PopularExploreScreenProps {
  onGoToLocation?: (place: PlaceSummary) => void;
}

export function PopularExploreScreen({ onGoToLocation }: PopularExploreScreenProps) {
  const { colors, isNight } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterAnim = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    if (isFilterOpen) {
      filterAnim.setValue(0);
      Animated.spring(filterAnim, {
        toValue: 1,
        useNativeDriver: false,
        tension: 65,
        friction: 9,
      }).start();
    }
  }, [isFilterOpen, filterAnim]);
  const [places, setPlaces] = useState<PlaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPlace, setSelectedPlace] = useState<PlaceSummary | null>(null);

  useEffect(() => {
    let mounted = true;
    SamoApi.getCategories().then((cats) => {
      if (mounted) setCategories(cats);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      let items: PlaceSummary[] = [];
      if (selectedCategory === 'accommodation') {
        items = await SamoApi.getStays({ limit: 10 });
      } else if (selectedCategory === 'all') {
        const [placesItems, staysItems] = await Promise.all([
          SamoApi.getPlaces({ limit: 10 }),
          SamoApi.getStays({ limit: 10 }),
        ]);
        items = [...placesItems, ...staysItems];
      } else {
        items = await SamoApi.getPlaces({
          category: selectedCategory,
          limit: 10,
        });
      }
      if (!mounted) return;
      const sorted = [...items]
        .sort((a, b) => {
          const ratingDiff = (b.rating ?? 0) - (a.rating ?? 0);
          if (Math.abs(ratingDiff) > 0.05) return ratingDiff;
          return (b.reviews_count ?? 0) - (a.reviews_count ?? 0);
        })
        .slice(0, 10);
      setPlaces(sorted);
      setLoading(false);

      // Hydrate cover photos from /api/v1/places/{id}/photos
      const hydrated = await Promise.all(
        sorted.map(async (item) => {
          if (item.image_url) return item;
          if (item.category === 'accommodation') {
            return {
              ...item,
              image_url: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=400&q=80',
            };
          }
          try {
            const photos = await SamoApi.getPlacePhotos(item.place_id);
            if (photos.length > 0) {
              const url = photos[0].url;
              const fullUrl = url.startsWith('http')
                ? url
                : Platform.OS === 'web'
                ? `/samo-proxy${url}`
                : `https://samo-backend-production.up.railway.app${url}`;
              return { ...item, image_url: fullUrl };
            }
          } catch {}
          return item;
        })
      );
      if (mounted) setPlaces(hydrated);
    })();
    return () => {
      mounted = false;
    };
  }, [selectedCategory]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 16 }]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.onSurface }]}>Explore</Text>
          <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
            Popular & top-rated places among tourists
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setIsFilterOpen((v) => !v)}
          style={[
            styles.filterToggleBtn,
            {
              backgroundColor: isFilterOpen || selectedCategory !== 'all'
                ? colors.primary
                : isNight ? '#27272A' : '#F4F4F5',
            },
          ]}
        >
          <Text
            style={[
              styles.filterToggleText,
              {
                color: isFilterOpen || selectedCategory !== 'all' ? '#FFFFFF' : colors.onSurface,
              },
            ]}
          >
            {selectedCategory === 'all'
              ? 'Filter'
              : categories.find((c) => c.code === selectedCategory)?.names.en || selectedCategory}
          </Text>
        </TouchableOpacity>
      </View>

      {isFilterOpen && (
        <Animated.View
          style={[
            styles.filterContainer,
            {
              opacity: filterAnim,
              transform: [
                {
                  translateY: filterAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-12, 0],
                  }),
                },
                {
                  scale: filterAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.96, 1],
                  }),
                },
              ],
            },
          ]}
        >
          {[
            { code: 'all', label: t('explore.all') },
            ...categories.map((cat) => ({ code: cat.code, label: cat.names.en || cat.code })),
            { code: 'accommodation', label: t('explore.accommodation') },
          ].map((cat) => {
            const active = selectedCategory === cat.code;
            const imgUri = CATEGORY_IMAGES[cat.code] || CATEGORY_IMAGES.all;
            return (
              <TouchableOpacity
                key={cat.code}
                activeOpacity={0.9}
                onPress={() => {
                  setSelectedCategory(cat.code);
                  setIsFilterOpen(false);
                }}
                style={[
                  styles.filterImageCard,
                  {
                    borderWidth: active ? 2 : 0,
                    borderColor: colors.primary,
                  },
                ]}
              >
                <ImageBackground
                  source={{ uri: imgUri }}
                  style={styles.filterImageBg}
                  resizeMode="cover"
                >
                  <View
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: active ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.60)',
                    }}
                  />
                  <Text style={styles.filterImageText}>{cat.label}</Text>
                </ImageBackground>
              </TouchableOpacity>
            );
          })}
        </Animated.View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={places}
          keyExtractor={(item) => item.place_id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={{ color: colors.onSurfaceVariant }}>No places found.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setSelectedPlace(item)}
              style={[
                styles.card,
                {
                  backgroundColor: isNight ? '#18181B' : '#FFFFFF',
                  borderColor: colors.border,
                },
              ]}
            >
              {item.image_url ? (
                <Image source={{ uri: item.image_url }} style={styles.image} />
              ) : (
                <View style={[styles.image, { backgroundColor: colors.surfaceVariant }]} />
              )}
              <View style={styles.cardBody}>
                <View style={styles.cardHeader}>
                  <Text style={[styles.cardTitle, { color: colors.onSurface }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {item.rating != null && (
                    <Text style={styles.rating}>
                      ★ {item.rating.toFixed(1)}
                      {item.reviews_count ? ` (${item.reviews_count})` : ''}
                    </Text>
                  )}
                </View>
                {item.category && (
                  <Text style={[styles.category, { color: colors.primary }]} numberOfLines={1}>
                    {item.category}
                  </Text>
                )}
                {item.short_description && (
                  <Text style={[styles.description, { color: colors.onSurfaceVariant }]} numberOfLines={2}>
                    {item.short_description}
                  </Text>
                )}
                <TouchableOpacity
                  onPress={() => onGoToLocation?.(item)}
                  style={[styles.goBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={styles.goBtnText}>Show on Map</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      <LocationDetailsModal
        visible={!!selectedPlace}
        landmarkId={selectedPlace?.place_id ?? null}
        placeSummary={selectedPlace}
        onClose={() => setSelectedPlace(null)}
        onStartDirections={() => {
          if (selectedPlace) {
            const target = selectedPlace;
            setSelectedPlace(null);
            onGoToLocation?.(target);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  filterToggleBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  filterToggleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
    marginBottom: 10,
  },
  filterContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  filterImageCard: {
    width: '48%',
    height: 92,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#1F2937',
  },
  filterImageBg: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterImageText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: 8,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  listContent: {
    paddingBottom: 100,
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  image: {
    width: 100,
    minHeight: 112,
  },
  cardBody: {
    flex: 1,
    padding: 10,
    justifyContent: 'center',
    gap: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  rating: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F59E0B',
  },
  category: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  description: {
    fontSize: 12,
    lineHeight: 16,
  },
  goBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  goBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
});
