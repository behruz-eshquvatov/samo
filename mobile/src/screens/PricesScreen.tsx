import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Modal,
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
  PriceCurrency,
  PriceInquiry,
  VenueType,
} from '../api/pricesApi';

type PriceMode = 'home' | 'search' | 'scanner';

const VENUE_TYPES: { code: VenueType; label: string }[] = [
  { code: 'bazaar', label: 'Bazaar' },
  { code: 'supermarket', label: 'Shop' },
  { code: 'cafe', label: 'Cafe' },
  { code: 'workshop', label: 'Workshop' },
  { code: 'other', label: 'Other' },
];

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

  const [pendingInquiries, setPendingInquiries] = useState<PriceInquiry[]>([]);
  const [reportTarget, setReportTarget] = useState<{
    product_id?: string | null;
    inquiry_id?: string | null;
    product_name: string;
  } | null>(null);
  const [quotedInput, setQuotedInput] = useState('');
  const [paidInput, setPaidInput] = useState('');
  const [currency, setCurrency] = useState<PriceCurrency>('UZS');
  const [venueType, setVenueType] = useState<VenueType>('bazaar');
  const [cityInput, setCityInput] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportMessage, setReportMessage] = useState<string | null>(null);

  const showResults = query.trim().length > 0 || selectedCategory !== undefined;

  const refreshPending = useCallback(async () => {
    const items = await PricesApi.getPendingInquiries(3);
    setPendingInquiries(items);
  }, []);

  useEffect(() => {
    refreshPending();
  }, [refreshPending]);

  const fetchSearchResults = useCallback(async () => {
    if (mode !== 'search' || !showResults) {
      setResults([]);
      return;
    }
    setLoading(true);
    const items = await PricesApi.searchProducts({
      query: query.trim() || undefined,
      category: selectedCategory,
    });
    setResults(items);
    setLoading(false);
  }, [mode, query, selectedCategory, showResults]);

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

  const openReportModal = (target: {
    product_id?: string | null;
    inquiry_id?: string | null;
    product_name: string;
  }) => {
    setReportTarget(target);
    setQuotedInput('');
    setPaidInput('');
    setCurrency('UZS');
    setVenueType('bazaar');
    setCityInput('');
    setReportMessage(null);
  };

  const handleDismissInquiry = async (inquiryId: string) => {
    await PricesApi.dismissInquiry(inquiryId);
    setPendingInquiries((prev) => prev.filter((item) => item.inquiry_id !== inquiryId));
  };

  const handleSubmitReport = async () => {
    if (!reportTarget) return;
    const quoted = quotedInput.trim() ? Number(quotedInput.trim()) : null;
    const paid = paidInput.trim() ? Number(paidInput.trim()) : null;
    if ((quoted === null || Number.isNaN(quoted)) && (paid === null || Number.isNaN(paid))) {
      setReportMessage('Enter at least one valid price (quoted or paid).');
      return;
    }

    setSubmittingReport(true);
    setReportMessage(null);
    const ok = await PricesApi.submitReport({
      product_id: reportTarget.product_id,
      inquiry_id: reportTarget.inquiry_id,
      product_name: reportTarget.product_name,
      quoted_price: quoted !== null && !Number.isNaN(quoted) ? quoted : null,
      paid_price: paid !== null && !Number.isNaN(paid) ? paid : null,
      currency,
      city: cityInput.trim() || null,
      venue_type: venueType,
      bought: paid !== null && !Number.isNaN(paid),
    });
    setSubmittingReport(false);

    if (!ok) {
      setReportMessage('Could not save report. Please try again.');
      return;
    }

    if (reportTarget.inquiry_id) {
      setPendingInquiries((prev) =>
        prev.filter((item) => item.inquiry_id !== reportTarget.inquiry_id)
      );
    }
    setReportTarget(null);
    await fetchSearchResults();
  };

  const cardBg = isNight ? '#18181B' : '#FFFFFF';
  const subtleBg = isNight ? '#27272A' : '#F4F4F5';
  const nextInquiry = pendingInquiries[0];

  const renderCommunityLine = (item: MarketProduct) => {
    const c = item.community;
    if (!c || c.report_count <= 0) return null;
    const parts: string[] = [];
    if (c.approx_median_paid_uzs != null) {
      parts.push(`paid ~${c.approx_median_paid_uzs.toLocaleString()} UZS`);
    }
    if (c.approx_median_quoted_uzs != null) {
      parts.push(`asked ~${c.approx_median_quoted_uzs.toLocaleString()} UZS`);
    }
    if (!parts.length) return null;
    return (
      <Text style={[styles.communityMeta, { color: colors.primary }]}>
        {c.report_count} {c.report_count === 1 ? 'tourist' : 'tourists'}: {parts.join(' • ')}
      </Text>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 16 }]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.onSurface }]}>Prices</Text>
          <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
            Average local & tourist-reported prices in Uzbekistan
          </Text>
        </View>
        {mode !== 'home' && (
          <TouchableOpacity onPress={resetToHome} style={[styles.backBtn, { backgroundColor: subtleBg }]}>
            <Text style={[styles.backBtnText, { color: colors.onSurface }]}>Back</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Pending Tourist-to-Tourist Questionnaire Banner */}
      {nextInquiry && mode !== 'scanner' && (
        <View style={[styles.inquiryBanner, { backgroundColor: cardBg, borderColor: colors.primary }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.inquiryTitle, { color: colors.onSurface }]}>
              Quick price check: {nextInquiry.product_name}
            </Text>
            <Text style={[styles.inquirySubtitle, { color: colors.onSurfaceVariant }]}>
              How much did they quote you or did you pay? Help other tourists avoid overpaying.
            </Text>
          </View>
          <View style={styles.inquiryActions}>
            <TouchableOpacity
              onPress={() =>
                openReportModal({
                  product_id: nextInquiry.product_id,
                  inquiry_id: nextInquiry.inquiry_id,
                  product_name: nextInquiry.product_name,
                })
              }
              style={[styles.inquiryAnswerBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.inquiryAnswerText}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleDismissInquiry(nextInquiry.inquiry_id)}
              style={[styles.inquirySkipBtn, { backgroundColor: subtleBg }]}
            >
              <Text style={[styles.inquirySkipText, { color: colors.onSurfaceVariant }]}>Skip</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Search Bar (always visible in home & search modes) */}
      {mode !== 'scanner' && (
        <TextInput
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            if (mode !== 'search') setMode('search');
          }}
          onFocus={() => setMode('search')}
          placeholder="Search bread, coffee, adras fabric, apples..."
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
                  No matching products found.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={[styles.resultCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.resultName, { color: colors.onSurface }]}>{item.name}</Text>
                  <Text style={[styles.resultMeta, { color: colors.onSurfaceVariant }]}>
                    Baseline local estimate
                    {item.region ? ` • ${item.region}` : ''}
                    {item.unit ? ` • per ${item.unit}` : ''}
                  </Text>
                  {renderCommunityLine(item)}
                  <TouchableOpacity
                    onPress={() =>
                      openReportModal({
                        product_id: item.id,
                        product_name: item.name,
                      })
                    }
                    style={[styles.reportLink, { backgroundColor: subtleBg }]}
                  >
                    <Text style={[styles.reportLinkText, { color: colors.onSurface }]}>
                      Share what you paid
                    </Text>
                  </TouchableOpacity>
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
                {renderCommunityLine(scannedProduct)}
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

      {/* Tourist-to-Tourist Price Report Modal */}
      <Modal
        visible={reportTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReportTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              Share Tourist Price
            </Text>
            <Text style={[styles.modalProduct, { color: colors.primary }]} numberOfLines={2}>
              {reportTarget?.product_name}
            </Text>

            <View style={styles.toggleRow}>
              {(['UZS', 'USD'] as PriceCurrency[]).map((cur) => (
                <TouchableOpacity
                  key={cur}
                  onPress={() => setCurrency(cur)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: currency === cur ? colors.primary : subtleBg,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: currency === cur ? '#FFFFFF' : colors.onSurface,
                      fontWeight: '600',
                      fontSize: 12,
                    }}
                  >
                    {cur}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              value={quotedInput}
              onChangeText={setQuotedInput}
              keyboardType="decimal-pad"
              placeholder={`Seller asked (${currency}) — optional`}
              placeholderTextColor={colors.onSurfaceVariant}
              style={[
                styles.modalInput,
                { backgroundColor: subtleBg, color: colors.onSurface, borderColor: colors.border },
              ]}
            />
            <TextInput
              value={paidInput}
              onChangeText={setPaidInput}
              keyboardType="decimal-pad"
              placeholder={`You actually paid (${currency}) — optional`}
              placeholderTextColor={colors.onSurfaceVariant}
              style={[
                styles.modalInput,
                { backgroundColor: subtleBg, color: colors.onSurface, borderColor: colors.border },
              ]}
            />
            <TextInput
              value={cityInput}
              onChangeText={setCityInput}
              placeholder="City (e.g. Samarkand, Tashkent) — optional"
              placeholderTextColor={colors.onSurfaceVariant}
              style={[
                styles.modalInput,
                { backgroundColor: subtleBg, color: colors.onSurface, borderColor: colors.border },
              ]}
            />

            <View style={styles.toggleRow}>
              {VENUE_TYPES.map((v) => (
                <TouchableOpacity
                  key={v.code}
                  onPress={() => setVenueType(v.code)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: venueType === v.code ? colors.primary : subtleBg,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: venueType === v.code ? '#FFFFFF' : colors.onSurface,
                      fontWeight: '600',
                      fontSize: 11,
                    }}
                  >
                    {v.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {reportMessage && (
              <Text style={[styles.reportError, { color: '#EF4444' }]}>{reportMessage}</Text>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => setReportTarget(null)}
                style={[styles.modalCancelBtn, { backgroundColor: subtleBg }]}
              >
                <Text style={{ color: colors.onSurface, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={submittingReport}
                onPress={handleSubmitReport}
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
                  {submittingReport ? 'Saving...' : 'Submit'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  inquiryBanner: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inquiryTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  inquirySubtitle: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  inquiryActions: {
    flexDirection: 'row',
    gap: 6,
  },
  inquiryAnswerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  inquiryAnswerText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  inquirySkipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  inquirySkipText: {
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
  communityMeta: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  reportLink: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  reportLinkText: {
    fontSize: 11,
    fontWeight: '600',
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalProduct: {
    fontSize: 14,
    fontWeight: '600',
  },
  toggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  modalInput: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  reportError: {
    fontSize: 12,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalSubmitBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
});
