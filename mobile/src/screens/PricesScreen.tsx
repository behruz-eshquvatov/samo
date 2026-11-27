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
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../context/ThemeContext';
import { TranslationKey, useTranslation } from '../i18n/translations';
import { ProfileIcon } from '../components/common/SvgIcons';
import { PricesCarousel, PricesNoResults } from '../components/prices/PricesDiscovery';
import Svg, { Path, Circle } from 'react-native-svg';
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

const VENUE_TYPES: VenueType[] = ['bazaar', 'supermarket', 'cafe', 'workshop', 'other'];

interface PricesScreenProps {
  onOpenProfile?: () => void;
  onAskSamo: (draft?: string) => void;
}

export function PricesScreen({ onOpenProfile, onAskSamo }: PricesScreenProps) {
  const { colors, isNight } = useTheme();
  const { t, lang } = useTranslation();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<PriceMode>('home');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PriceCategoryCode | undefined>(undefined);
  const [searchResponse, setSearchResponse] = useState<{ key: string; items: MarketProduct[] | null } | null>(null);
  const [searchRevision, setSearchRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [scannedProduct, setScannedProduct] = useState<MarketProduct | null>(null);
  const [scanError, setScanError] = useState<TranslationKey | null>(null);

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
  const [reportMessage, setReportMessage] = useState<TranslationKey | null>(null);

  const searchQuery = query.trim();
  const showResults = searchQuery.length > 0 || selectedCategory !== undefined;
  const searchKey = JSON.stringify([searchQuery, selectedCategory, searchRevision]);
  const currentSearch = searchResponse?.key === searchKey ? searchResponse : null;
  const askAboutSearch = () => onAskSamo(searchQuery ? t('prices.fairPriceQuestion', { product: searchQuery }) : undefined);

  const refreshPending = useCallback(async () => {
    const items = await PricesApi.getPendingInquiries(3);
    setPendingInquiries(items);
  }, []);

  useEffect(() => {
    refreshPending();
  }, [refreshPending]);

  useEffect(() => {
    if (mode !== 'search' || !showResults) {
      setSearchResponse(null);
      return;
    }

    let mounted = true;
    const timer = setTimeout(async () => {
      try {
        const items = await PricesApi.searchProducts({ query: searchQuery || undefined, category: selectedCategory });
        if (mounted) setSearchResponse({ key: searchKey, items });
      } catch {
        if (mounted) setSearchResponse({ key: searchKey, items: null });
      }
    }, 250);

    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [mode, searchKey, searchQuery, selectedCategory, showResults]);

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
          setScanError('prices.scanUnrecognized');
        }
      };
      input.click();
      return;
    }

    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setScanError('prices.cameraPermission');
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
        setScanError('prices.scanUnrecognized');
      }
    } catch {
      setLoading(false);
      setScanError('prices.cameraUnavailable');
    }
  };

  const resetToHome = () => {
    setMode('home');
    setQuery('');
    setSelectedCategory(undefined);
    setSearchResponse(null);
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
      setReportMessage('prices.invalidReport');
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
      setReportMessage('prices.reportFailed');
      return;
    }

    if (reportTarget.inquiry_id) {
      setPendingInquiries((prev) =>
        prev.filter((item) => item.inquiry_id !== reportTarget.inquiry_id)
      );
    }
    setReportTarget(null);
    setSearchRevision((previous) => previous + 1);
  };

  const cardBg = isNight ? '#18181B' : '#FFFFFF';
  const subtleBg = isNight ? '#27272A' : '#F4F4F5';
  const nextInquiry = pendingInquiries[0];

  const renderCommunityLine = (item: MarketProduct) => {
    const c = item.community;
    if (!c || c.report_count <= 0) return null;
    const parts: string[] = [];
    if (c.approx_median_paid_uzs != null) {
      parts.push(t('prices.communityPaid', { price: c.approx_median_paid_uzs.toLocaleString(lang) }));
    }
    if (c.approx_median_quoted_uzs != null) {
      parts.push(t('prices.communityAsked', { price: c.approx_median_quoted_uzs.toLocaleString(lang) }));
    }
    if (!parts.length) return null;
    return (
      <Text style={[styles.communityMeta, { color: colors.primary }]}>
        {t(c.report_count === 1 ? 'prices.communityOne' : 'prices.communityMany', {
          count: c.report_count, prices: parts.join(' • '),
        })}
      </Text>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 16 }]}>
      <View
        style={[
          styles.headerRow,
          {
            paddingBottom: 12,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            marginBottom: 8,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.title,
              {
                color: colors.onSurface,
                fontFamily: Platform.select({
                  web: "'Syne', 'Inter', system-ui, sans-serif",
                  default: 'Syne_800ExtraBold',
                }),
              },
            ]}
          >
            {t('prices.title')}
          </Text>
        </View>
        {onOpenProfile && (
          <TouchableOpacity
            onPress={onOpenProfile}
            activeOpacity={0.85}
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              backgroundColor: isNight ? '#27272A' : '#F4F4F5',
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <ProfileIcon size={18} color={colors.onSurface} />
          </TouchableOpacity>
        )}
      </View>

      {/* Pending Tourist-to-Tourist Questionnaire Banner */}
      {nextInquiry && mode !== 'scanner' && (
        <View style={[styles.inquiryBanner, { backgroundColor: cardBg, borderColor: colors.primary }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.inquiryTitle, { color: colors.onSurface }]}>
              {t('prices.quickCheck', { product: nextInquiry.product_name })}
            </Text>
            <Text style={[styles.inquirySubtitle, { color: colors.onSurfaceVariant }]}>
              {t('prices.quickCheckPrompt')}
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
              <Text style={styles.inquiryAnswerText}>{t('common.share')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleDismissInquiry(nextInquiry.inquiry_id)}
              style={[styles.inquirySkipBtn, { backgroundColor: subtleBg }]}
            >
              <Text style={[styles.inquirySkipText, { color: colors.onSurfaceVariant }]}>{t('common.skip')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Search Bar (always visible in home & search modes) */}
      {mode !== 'scanner' && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: subtleBg,
            borderWidth: 1,
            borderColor: mode === 'search' ? colors.primary : colors.border,
            borderRadius: 12,
            paddingHorizontal: 12,
            marginBottom: 14,
          }}
        >
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" style={{ marginRight: 8 }}>
            <Circle cx="11" cy="11" r="7" stroke={colors.onSurfaceVariant} strokeWidth={2} />
            <Path
              d="M20 20l-3.5-3.5"
              stroke={colors.onSurfaceVariant}
              strokeWidth={2}
              strokeLinecap="round"
            />
          </Svg>
          <TextInput
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              if (mode !== 'search') setMode('search');
            }}
            onFocus={() => setMode('search')}
            placeholder={t('prices.searchPlaceholder')}
            placeholderTextColor={colors.onSurfaceVariant}
            style={[
              styles.searchInput,
              {
                flex: 1,
                backgroundColor: 'transparent',
                borderWidth: 0,
                marginBottom: 0,
                paddingHorizontal: 0,
                color: colors.onSurface,
                ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
              },
            ]}
          />
          {(mode !== 'home' || query.length > 0) && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('prices.back')}
              onPress={resetToHome}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{ paddingLeft: 8, justifyContent: 'center', alignItems: 'center' }}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M18 6L6 18M6 6l12 12"
                  stroke={colors.onSurfaceVariant}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>
          )}
        </View>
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
              <Text style={[styles.categoryTitle, { color: colors.onSurface }]}>{t(`prices.category.${cat.code}`)}</Text>
              <Text style={[styles.categorySubtitle, { color: colors.onSurfaceVariant }]}>
                {t(`prices.categoryExample.${cat.code}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {mode !== 'scanner' && !showResults && (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.discoveryContent}>
          <PricesCarousel onAskSamo={() => onAskSamo()} />
        </ScrollView>
      )}

      {/* Search Mode: Results */}
      {mode === 'search' && showResults && (
        !currentSearch ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : currentSearch.items === null ? (
          <View style={styles.center}>
            <Text style={[styles.scanError, { color: colors.onSurface }]}>{t('prices.loadError')}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setSearchRevision((previous) => previous + 1)}
              style={[styles.reportLink, { alignSelf: 'center', backgroundColor: subtleBg }]}
            >
              <Text style={[styles.reportLinkText, { color: colors.onSurface }]}>{t('prices.tryAgain')}</Text>
            </TouchableOpacity>
          </View>
        ) : currentSearch.items.length === 0 ? (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.discoveryContent}>
            <PricesNoResults onAskSamo={askAboutSearch} />
          </ScrollView>
        ) : (
          <FlatList
            data={currentSearch.items}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            style={Platform.OS === 'web' ? ({ scrollbarWidth: 'none' } as any) : undefined}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <View style={[styles.resultCard, { backgroundColor: cardBg, borderColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.resultName, { color: colors.onSurface }]}>{item.name}</Text>
                  <Text style={[styles.resultMeta, { color: colors.onSurfaceVariant }]}>
                    {t('prices.baseline')}
                    {item.region ? ` • ${item.region}` : ''}
                    {item.unit ? ` • ${t('prices.perUnit', { unit: item.unit })}` : ''}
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
                      {t('prices.sharePaid')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.priceBox}>
                  <Text style={[styles.priceUzs, { color: colors.primary }]}>
                    {item.avg_price_uzs.toLocaleString(lang)} UZS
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
            <Text style={[styles.scanError, { color: colors.onSurfaceVariant }]}>{t(scanError)}</Text>
          )}
          {scannedProduct && (
            <View style={[styles.resultCard, { backgroundColor: cardBg, borderColor: colors.border, width: '100%' }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.resultName, { color: colors.onSurface }]}>{scannedProduct.name}</Text>
                <Text style={[styles.resultMeta, { color: colors.onSurfaceVariant }]}>
                  {t(`prices.category.${scannedProduct.category}`)}
                  {scannedProduct.region ? ` • ${scannedProduct.region}` : ''}
                </Text>
                {renderCommunityLine(scannedProduct)}
              </View>
              <View style={styles.priceBox}>
                <Text style={[styles.priceUzs, { color: colors.primary }]}>
                  {scannedProduct.avg_price_uzs.toLocaleString(lang)} UZS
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
              {t('prices.reportTitle')}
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
              placeholder={t('prices.quotedPlaceholder', { currency })}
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
              placeholder={t('prices.paidPlaceholder', { currency })}
              placeholderTextColor={colors.onSurfaceVariant}
              style={[
                styles.modalInput,
                { backgroundColor: subtleBg, color: colors.onSurface, borderColor: colors.border },
              ]}
            />
            <TextInput
              value={cityInput}
              onChangeText={setCityInput}
              placeholder={t('prices.cityPlaceholder')}
              placeholderTextColor={colors.onSurfaceVariant}
              style={[
                styles.modalInput,
                { backgroundColor: subtleBg, color: colors.onSurface, borderColor: colors.border },
              ]}
            />

            <View style={styles.toggleRow}>
              {VENUE_TYPES.map((v) => (
                <TouchableOpacity
                  key={v}
                  onPress={() => setVenueType(v)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: venueType === v ? colors.primary : subtleBg,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: venueType === v ? '#FFFFFF' : colors.onSurface,
                      fontWeight: '600',
                      fontSize: 11,
                    }}
                  >
                    {t(`prices.venue.${v}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {reportMessage && (
              <Text style={[styles.reportError, { color: '#EF4444' }]}>{t(reportMessage)}</Text>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => setReportTarget(null)}
                style={[styles.modalCancelBtn, { backgroundColor: subtleBg }]}
              >
                <Text style={{ color: colors.onSurface, fontWeight: '600' }}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={submittingReport}
                onPress={handleSubmitReport}
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
                  {submittingReport ? t('common.saving') : t('common.submit')}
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
    fontSize: 22,
    fontWeight: '800',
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
  discoveryContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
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
