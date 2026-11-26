import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../context/ThemeContext';
import {
  PricesApi,
  MarketProduct,
  PRICE_CATEGORIES,
  PriceCategoryCode,
} from '../api/pricesApi';

type PriceMode = 'home' | 'search' | 'scanner';

export function PricesScreen() {
  const { colors, isNight } = useTheme();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<PriceMode>('home');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PriceCategoryCode | undefined>(undefined);
  const [results, setResults] = useState<MarketProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [scannedProduct, setScannedProduct] = useState<MarketProduct | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const showResults = query.trim().length > 0 || selectedCategory !== undefined;

  useEffect(() => {
    if (mode !== 'search' || !showResults) {
      setResults([]);
      return;
    }

    let mounted = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      const items = await PricesApi.searchProducts({
        query: query.trim() || undefined,
        category: selectedCategory,
      });
      if (mounted) {
        setResults(items);
        setLoading(false);
      }
    }, 250);

    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [mode, query, selectedCategory, showResults]);

  const handleOpenScanner = async () => {
    setMode('scanner');
    setScanError(null);
    setScannedProduct(null);

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.setAttribute('capture', 'environment');
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          setMode('home');
          return;
        }
        const uri = URL.createObjectURL(file);
        setLoading(true);
        const product = await PricesApi.scanProduct(uri);
        setLoading(false);
        if (product) {
          setScannedProduct(product);
        } else {
          setScanError('Could not identify product. Try searching by name.');
        }
      };
      input.click();
      return;
    }

    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setScanError('Camera permission is required to scan products.');
        return;
      }

      const capture = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });

      if (capture.canceled || !capture.assets?.[0]?.uri) {
        setMode('home');
        return;
      }

      setLoading(true);
      const product = await PricesApi.scanProduct(capture.assets[0].uri);
      setLoading(false);

      if (product) {
        setScannedProduct(product);
      } else {
        setScanError('Could not identify product. Try searching by name.');
      }
    } catch {
      setLoading(false);
      setScanError('Camera is unavailable on this device.');
    }
  };

  const resetToHome = () => {
    setMode('home');
    setQuery('');
    setSelectedCategory(undefined);
    setResults([]);
    setScannedProduct(null);
    setScanError(null);
  };

  const cardBg = isNight ? '#18181B' : '#FFFFFF';
  const subtleBg = isNight ? '#27272A' : '#F4F4F5';

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 16 }]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.onSurface }]}>Prices</Text>
          <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
            Average market prices across Uzbekistan
          </Text>
        </View>
        {mode !== 'home' && (
          <TouchableOpacity onPress={resetToHome} style={[styles.backBtn, { backgroundColor: subtleBg }]}>
            <Text style={[styles.backBtnText, { color: colors.onSurface }]}>Back</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Search Bar (always visible in home & search modes) */}
      {mode !== 'scanner' && (
        <TextInput
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            if (mode !== 'search') setMode('search');
          }}
          onFocus={() => setMode('search')}
          placeholder="Search bread, beverages, food, souvenirs..."
          placeholderTextColor={colors.onSurfaceVariant}
          style={[
            styles.searchInput,
            {
              backgroundColor: subtleBg,
              color: colors.onSurface,
              borderColor: mode === 'search' ? colors.primary : colors.border,
            },
          ]}
        />
      )}

      {/* Home Mode: Scanner Option */}
      {mode === 'home' && (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleOpenScanner}
          style={[styles.scannerCard, { backgroundColor: cardBg, borderColor: colors.border }]}
        >
          <Text style={[styles.scannerTitle, { color: colors.onSurface }]}>Scan Product</Text>
          <Text style={[styles.scannerSubtitle, { color: colors.onSurfaceVariant }]}>
            Use your camera to identify an item and check its average market price
          </Text>
          <View style={[styles.scannerBadge, { backgroundColor: colors.primary }]}>
            <Text style={styles.scannerBadgeText}>Open Camera</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Search Mode: Categories (shown until user types or picks a category) */}
      {mode === 'search' && !showResults && (
        <View style={styles.categoriesGrid}>
          {PRICE_CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat.code}
              activeOpacity={0.85}
              onPress={() => setSelectedCategory(cat.code)}
              style={[styles.categoryCard, { backgroundColor: cardBg, borderColor: colors.border }]}
            >
              <Text style={[styles.categoryTitle, { color: colors.onSurface }]}>{cat.label}</Text>
              <Text style={[styles.categorySubtitle, { color: colors.onSurfaceVariant }]}>
                {cat.subtitle}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Search Mode: Results */}
      {mode === 'search' && showResults && (
        loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={{ color: colors.onSurfaceVariant }}>
                  No products found. Waiting for API data.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={[styles.resultCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.resultName, { color: colors.onSurface }]}>{item.name}</Text>
                  <Text style={[styles.resultMeta, { color: colors.onSurfaceVariant }]}>
                    {item.category}
                    {item.region ? ` • ${item.region}` : ''}
                    {item.unit ? ` • per ${item.unit}` : ''}
                  </Text>
                </View>
                <View style={styles.priceBox}>
                  <Text style={[styles.priceUzs, { color: colors.primary }]}>
                    {item.avg_price_uzs.toLocaleString()} UZS
                  </Text>
                  {item.avg_price_usd != null && (
                    <Text style={[styles.priceUsd, { color: colors.onSurfaceVariant }]}>
                      ~${item.avg_price_usd.toFixed(2)}
                    </Text>
                  )}
                </View>
              </View>
            )}
          />
        )
      )}

      {/* Scanner Mode */}
      {mode === 'scanner' && (
        <View style={styles.center}>
          {loading && <ActivityIndicator size="large" color={colors.primary} />}
          {scanError && (
            <Text style={[styles.scanError, { color: colors.onSurfaceVariant }]}>{scanError}</Text>
          )}
          {scannedProduct && (
            <View style={[styles.resultCard, { backgroundColor: cardBg, borderColor: colors.border, width: '100%' }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.resultName, { color: colors.onSurface }]}>{scannedProduct.name}</Text>
                <Text style={[styles.resultMeta, { color: colors.onSurfaceVariant }]}>
                  {scannedProduct.category}
                  {scannedProduct.region ? ` • ${scannedProduct.region}` : ''}
                </Text>
              </View>
              <View style={styles.priceBox}>
                <Text style={[styles.priceUzs, { color: colors.primary }]}>
                  {scannedProduct.avg_price_uzs.toLocaleString()} UZS
                </Text>
                {scannedProduct.avg_price_usd != null && (
                  <Text style={[styles.priceUsd, { color: colors.onSurfaceVariant }]}>
                    ~${scannedProduct.avg_price_usd.toFixed(2)}
                  </Text>
                )}
              </View>
            </View>
          )}
        </View>
      )}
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
    marginBottom: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  backBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  searchInput: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
    marginBottom: 14,
  },
  scannerCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  scannerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  scannerSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  scannerBadge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  scannerBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  categoryCard: {
    width: '48%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  categoryTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  categorySubtitle: {
    fontSize: 12,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
  },
  listContent: {
    paddingBottom: 24,
    gap: 10,
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  resultName: {
    fontSize: 15,
    fontWeight: '600',
  },
  resultMeta: {
    fontSize: 12,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  priceBox: {
    alignItems: 'flex-end',
  },
  priceUzs: {
    fontSize: 14,
    fontWeight: '700',
  },
  priceUsd: {
    fontSize: 11,
    marginTop: 2,
  },
  scanError: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
});
