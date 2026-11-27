import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  Platform,
  StatusBar,
  Animated,
  Image,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Speech from 'expo-speech';
import { setAudioModeAsync } from 'expo-audio';
import { useTheme } from '../../context/ThemeContext';
import { translatePlaceCategory } from '../../i18n/translations';
import { useTranslation } from '../../i18n/useTranslation';
import { Typography } from '../../theme/typography';
import { localizeLandmark } from '../../data/landmarkTranslations';
import { getLandmarkById } from '../../data/landmarksData';
import { SamoApi, PlaceSummary, PlaceDetail, PlacePhoto, PlaceOffer, resolveBackendLanguage } from '../../api/samoApi';
import {
  CloseIcon,
  BookmarkIcon,
  ShareIcon,
  StarIcon,
  ClockIcon,
  FootprintsIcon,
  WalletIcon,
  DirectionArrowIcon,
  MicIcon,
  PlayIcon,
  PauseIcon,
  CameraIcon,
  InfoIcon,
  Badge3DIcon,
  TeaCupIcon,
  TagIcon,
  SparklesIcon,
} from '../common/SvgIcons';
import { AnimatedPressable } from '../common/AnimatedPressable';
import { SamoMascotAvatar } from '../mascot/SamoMascotAvatar';
import { LiveAudioVisualizerBars } from '../audio/LiveAudioVisualizerBars';

interface LocationDetailsModalProps {
  visible: boolean;
  landmarkId: string | null;
  placeSummary?: PlaceSummary | null;
  cityName?: string;
  language?: string;
  onClose: () => void;
  onStartDirections?: (landmark: { id: string; name: string; coordinates?: { lat: number; lon: number } }) => void;
  onAskSamo?: (landmark: { id: string; name: string }) => void;
}

export const LocationDetailsModal: React.FC<LocationDetailsModalProps> = ({
  visible,
  landmarkId,
  placeSummary = null,
  cityName,
  language = 'en',
  onClose,
  onStartDirections,
  onAskSamo,
}) => {
  const { t, lang } = useTranslation();
  const { isNight, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [activeTab, setActiveTab] = useState<'highlights' | 'tips' | 'perk'>('highlights');
  const [isBookmarked, setIsBookmarked] = useState(false);

  // Live Backend API Data
  const [apiDetail, setApiDetail] = useState<PlaceDetail | null>(null);
  const [apiPhotos, setApiPhotos] = useState<PlacePhoto[]>([]);
  const [photoPageWidth, setPhotoPageWidth] = useState(0);
  const [apiOffers, setApiOffers] = useState<PlaceOffer[]>([]);
  const [isLoadingApi, setIsLoadingApi] = useState(false);

  useEffect(() => {
    let isMounted = true;

    if (!visible || !landmarkId) {
      setIsPlayingAudio(false);
      Speech.stop().catch(() => {});
      return;
    }

    setApiDetail(null);
    setApiPhotos([]);
    setApiOffers([]);
    setActiveTab('highlights');

    async function fetchPlaceData() {
      setIsLoadingApi(true);
      try {
        const apiLang = resolveBackendLanguage(lang === 'en' ? language : lang);
        const [detail, photos, offers] = await Promise.all([
          SamoApi.getPlaceDetail(landmarkId!, apiLang),
          SamoApi.getPlacePhotos(landmarkId!),
          SamoApi.getPlaceOffers(landmarkId!),
        ]);
        if (!isMounted) return;
        if (detail) setApiDetail(detail);
        if (photos) setApiPhotos(photos);
        if (offers) setApiOffers(offers);
      } catch (e) {
        // Fallback to placeSummary / curated data
      } finally {
        if (isMounted) setIsLoadingApi(false);
      }
    }

    fetchPlaceData();

    return () => {
      isMounted = false;
      Speech.stop().catch(() => {});
    };
  }, [visible, landmarkId, language, lang]);

  const curatedLandmark = useMemo(() => {
    if (!landmarkId || placeSummary?.category === 'accommodation') return undefined;
    const landmark = getLandmarkById(landmarkId) ?? (placeSummary?.name ? getLandmarkById(placeSummary.name) : undefined);
    return landmark ? localizeLandmark(landmark, lang) : undefined;
  }, [landmarkId, placeSummary?.category, placeSummary?.name, lang]);

  const activePlace = apiDetail || placeSummary;
  const displayName = activePlace?.name || curatedLandmark?.name || t('place.title');
  const displayCategory = activePlace?.category
    ? translatePlaceCategory(lang, activePlace.category)
    : curatedLandmark?.category || t('place.generic');
  const displayCity = curatedLandmark?.city || cityName || t('common.uzbekistan');
  const displayCoords = activePlace?.coordinates || { lat: 41.32677, lon: 69.23506 };

  // Build story text from API description or curated story
  const storyTitle = curatedLandmark?.samoStory?.title || t('place.storyOf', { place: displayName });
  const storyBody =
    (lang === 'tr' || lang === 'de' ? curatedLandmark?.samoStory.audioExcerpt : apiDetail?.description) ||
    curatedLandmark?.samoStory.audioExcerpt || apiDetail?.description ||
    t('place.verifiedStory', { place: displayName, city: displayCity });
  const storyTakeaway = curatedLandmark?.samoStory?.keyTakeaway || apiDetail?.identity_source?.name || '';

  // Format real opening hours & price info from API
  const hoursText = activePlace?.opening_hours?.opens_at && activePlace?.opening_hours?.closes_at
    ? `${activePlace.opening_hours.opens_at.slice(0, 5)} – ${activePlace.opening_hours.closes_at.slice(0, 5)}`
    : curatedLandmark?.openHours?.split('(')[0].trim() || t('place.hoursNA');

  const priceText = activePlace?.price_range?.min_price != null
    ? `${activePlace.price_range.min_price.toLocaleString(lang)} ${activePlace.price_range.currency}`
    : placeSummary?.entry_fee_usd != null
    ? `$${placeSummary.entry_fee_usd}${placeSummary.category === 'accommodation' ? t('hotels.perNight') : ''}`
    : curatedLandmark?.ticketUzs || (activePlace?.category === 'religious_site' ? t('place.freeEntry') : t('place.seeOnSite'));

  const distanceText = activePlace?.travel_duration_s
    ? `${Math.max(1, Math.round(activePlace.travel_duration_s / 60))} min`
    : curatedLandmark
    ? t('place.minutesWalk', { count: curatedLandmark.walkMinutes })
    : activePlace?.wheelchair_accessible === true
    ? t('place.accessible')
    : t('place.gpsVerified');

  // Mini MapLibre preview HTML when no API photo is provided
  const miniMapHtml = useMemo(() => {
    const styleUrl = isNight
      ? 'https://tiles.openfreemap.org/styles/dark'
      : 'https://tiles.openfreemap.org/styles/bright';
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" />
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          html, body, #map { width: 100%; height: 100%; overflow: hidden; background: ${isNight ? '#0C0C0C' : '#F8F4F0'}; }
          .pin {
            width: 28px;
            height: 28px;
            border-radius: 50%;
            background: #2E9B68;
            border: 3px solid #FFFFFF;
            box-shadow: 0 3px 10px rgba(0,0,0,0.35);
          }
        </style>
      </head>
      <body>
        <div id="map"></div>
        <script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
        <script>
          const map = new maplibregl.Map({
            container: 'map',
            style: '${styleUrl}',
            center: [${displayCoords.lon}, ${displayCoords.lat}],
            zoom: 16.0,
            pitch: 40,
            interactive: true,
            attributionControl: false
          });
          const el = document.createElement('div');
          el.className = 'pin';
          new maplibregl.Marker({ element: el })
            .setLngLat([${displayCoords.lon}, ${displayCoords.lat}])
            .addTo(map);
        </script>
      </body>
      </html>
    `;
  }, [displayCoords.lat, displayCoords.lon, isNight]);



  const handleToggleStoryAudio = async () => {
    if (isPlayingAudio) {
      setIsPlayingAudio(false);
      await Speech.stop().catch(() => {});
    } else {
      setIsPlayingAudio(true);
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
      await Speech.stop().catch(() => {});
      const speechContent = `${displayName}. ${storyBody}`;
      Speech.speak(speechContent, {
        language: lang,
        rate: 0.96,
        onDone: () => setIsPlayingAudio(false),
        onError: () => setIsPlayingAudio(false),
      });
    }
  };

  const topInset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);
  const WebViewComponent = WebView as any;
  const dishesList = activePlace?.dishes ? Object.entries(activePlace.dishes) : [];

  const renderHeroVisual = () => {
    if (apiPhotos.length > 0) {
      return (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={{ width: '100%', height: 190 }}
          onLayout={(event) => setPhotoPageWidth(event.nativeEvent.layout.width)}
        >
          {photoPageWidth > 0 && apiPhotos.map((photo) => (
            <View key={photo.photo_id} style={{ width: photoPageWidth, height: 190 }}>
              <Image source={{ uri: photo.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              {(photo.caption || photo.author) && (
                <View style={styles.photoCreditOverlay}>
                  <Text style={styles.photoCreditText} numberOfLines={1}>
                    {photo.caption || t('place.photoCredit', { name: photo.author || '' })}
                  </Text>
                </View>
              )}
            </View>
          ))}
        </ScrollView>
      );
    }

    if (Platform.OS === 'web') {
      return (
        <iframe
          title={t('place.mapPreview')}
          srcDoc={miniMapHtml}
          style={{ width: '100%', height: '100%', border: 'none' } as any}
        />
      );
    }

    return (
      <WebViewComponent
        originWhitelist={['*']}
        source={{ html: miniMapHtml }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        scrollEnabled={false}
        javaScriptEnabled={true}
      />
    );
  };

  const [rendered, setRendered] = useState(visible);
  const modalAnim = useState(() => new Animated.Value(visible ? 1 : 0))[0];

  useEffect(() => {
    if (visible) {
      setRendered(true);
      modalAnim.setValue(0);
      Animated.spring(modalAnim, {
        toValue: 1,
        useNativeDriver: false,
        tension: 65,
        friction: 10,
      }).start();
    } else if (rendered) {
      Animated.timing(modalAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) setRendered(false);
      });
    }
  }, [visible, rendered, modalAnim]);

  if (!rendered || !landmarkId) return null;

  return (
    <Animated.View
      style={[
        styles.modalOverlay,
        {
          opacity: modalAnim,
          transform: [
            {
              translateY: modalAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [28, 0],
              }),
            },
            {
              scale: modalAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.97, 1],
              }),
            },
          ],
        },
      ]}
    >
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: Math.max(insets.top, 6) }]}>
        <StatusBar barStyle={isNight ? 'light-content' : 'dark-content'} />

        {/* 1. TOP NAV BAR */}
        <View style={[styles.topNavBar, { backgroundColor: colors.background, borderBottomColor: colors.border, paddingVertical: 8 }]}>
          <AnimatedPressable
            onPress={onClose}
            activeScale={0.92}
            style={styles.navCircleBtn}
          >
            <CloseIcon size={20} color={colors.textPrimary} />
          </AnimatedPressable>

          <View style={styles.navCircleBtn} />
        </View>

        {/* 2. SCROLLABLE CONTENT BODY */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* HERO PHOTO (ONLY WHEN AVAILABLE) */}
          {apiPhotos.length > 0 && (
            <View style={styles.heroWrapper}>
              {renderHeroVisual()}
            </View>
          )}

          {/* LANDMARK TITLE & HEADER */}
          <View style={[styles.titleCard, { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, paddingHorizontal: 0 }]}>
            <View style={styles.titleRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.monumentName, { color: colors.textPrimary, fontFamily: Typography.display }]}>{displayName}</Text>
                {curatedLandmark?.uzbekName && (
                  <Text style={[styles.uzbekNativeName, { color: colors.primary, fontFamily: Typography.bodySemiBold }]}>
                    {curatedLandmark.uzbekName}
                  </Text>
                )}
              </View>
              {curatedLandmark ? (
                <View style={styles.ratingBox}>
                  <StarIcon size={18} color={colors.primary} />
                  <Text style={[styles.ratingScore, { color: colors.textPrimary }]}>{curatedLandmark.rating}</Text>
                  <Text style={[styles.reviewsCount, { color: colors.textSecondary }]}>({curatedLandmark.reviewsCount})</Text>
                </View>
              ) : placeSummary?.rating != null ? (
                <View style={styles.ratingBox}>
                  <StarIcon size={18} color={colors.primary} />
                  <Text style={[styles.ratingScore, { color: colors.textPrimary }]}>{placeSummary.rating.toFixed(1)}</Text>
                  {placeSummary.reviews_count != null && (
                    <Text style={[styles.reviewsCount, { color: colors.textSecondary }]}>({placeSummary.reviews_count})</Text>
                  )}
                </View>
              ) : (
                isLoadingApi && <ActivityIndicator size="small" color={colors.primary} />
              )}
            </View>

            <View style={styles.eraRow}>
              <Text style={[styles.eraText, { color: colors.textSecondary }]}>
                {curatedLandmark
                  ? `${curatedLandmark.era} · ${t('place.built', { year: curatedLandmark.yearBuilt })}`
                  : apiDetail?.identity_source?.name
                  ? t('place.verifiedBy', { source: apiDetail.identity_source.name })
                  : activePlace?.location_source?.name
                  ? t('place.source', { source: activePlace.location_source.name })
                  : `${displayCoords.lat.toFixed(4)}, ${displayCoords.lon.toFixed(4)}`}
              </Text>
            </View>
          </View>

          {/* PLACE DESCRIPTION / INFO BOX (FROM API OR CURATED) */}
          {!!storyBody && (
            <View style={[styles.infoDialogBox, { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, paddingHorizontal: 0 }]}>
              <View style={styles.infoDialogHeader}>
                <InfoIcon size={16} color={colors.primary} />
                <Text style={[styles.infoDialogTitle, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>{t('place.about')}</Text>
              </View>
              <Text style={[styles.infoDialogText, { color: colors.textSecondary, fontFamily: Typography.body }]}>{storyBody}</Text>
            </View>
          )}

          {/* QUICK TRAVELER METRICS STRIP */}
          <View style={styles.metricsGrid}>
            <View style={[styles.metricCard, { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, paddingHorizontal: 0 }]}>
              <WalletIcon size={18} color={colors.primary} />
              <Text style={[styles.metricValue, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]} numberOfLines={1}>{priceText}</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                {curatedLandmark?.ticketUsd || t('place.admission')}
              </Text>
            </View>

            <View style={[styles.metricCard, { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, paddingHorizontal: 0 }]}>
              <FootprintsIcon size={18} color={colors.primary} />
              <Text style={[styles.metricValue, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]} numberOfLines={1}>{distanceText}</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                {activePlace?.road_distance_m ? `${Math.round(activePlace.road_distance_m)}m` : curatedLandmark?.walkDistance || t('place.access')}
              </Text>
            </View>

            <View style={[styles.metricCard, { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, paddingHorizontal: 0 }]}>
              <ClockIcon size={18} color={colors.primary} />
              <Text style={[styles.metricValue, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]} numberOfLines={1}>{hoursText}</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                {activePlace?.opening_hours?.entry_note || (curatedLandmark ? t('place.bestTime', { time: curatedLandmark.bestTime.split('(')[0].trim() }) : t('place.hours'))}
              </Text>
            </View>
          </View>

          {(() => {
            const sourceLink =
              apiDetail?.identity_source?.url ||
              (activePlace?.price_range as any)?.source?.url ||
              activePlace?.location_source?.url;
            const sourceName =
              apiDetail?.identity_source?.name ||
              (activePlace?.price_range as any)?.source?.name ||
              activePlace?.location_source?.name;
            const tags = activePlace?.tags?.filter(Boolean) ?? [];
            if (!sourceLink && tags.length === 0) return null;
            return (
              <View style={{ marginTop: 12, gap: 6 }}>
                {tags.length > 0 && (
                  <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: Typography.body }}>
                    {tags.join(' · ')}
                  </Text>
                )}
                {sourceLink && (
                  <AnimatedPressable onPress={() => Linking.openURL(sourceLink)} activeScale={0.98}>
                    <Text style={{ fontSize: 13, color: colors.primary, fontFamily: Typography.bodySemiBold }}>
                      {sourceName ? `${t('place.source', { source: sourceName })} ↗` : t('place.viewSource')}
                    </Text>
                  </AnimatedPressable>
                )}
              </View>
            );
          })()}

          {/* API OFFERS (IF ANY) */}
          {apiOffers.length > 0 && (
            <View style={[styles.perkContainer, { backgroundColor: isNight ? '#2A2312' : '#FFFDF5', borderColor: colors.accentGold, marginTop: 14 }]}>
              <View style={styles.perkHeaderRow}>
                <View style={[styles.perkIconCircle, { backgroundColor: colors.accentGold }]}>
                  <TagIcon size={20} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.perkBadge, { color: colors.accentGold }]}>{t('place.partnerOffer')}</Text>
                  <Text style={[styles.perkPartnerName, { color: colors.textPrimary }]}>{apiOffers[0].title}</Text>
                </View>
              </View>
              <Text style={[styles.perkOfferText, { color: colors.textPrimary }]}>{apiOffers[0].description}</Text>
              {apiOffers[0].promo_code && (
                <Text style={[styles.perkDistance, { color: colors.accentGold, fontWeight: '700' }]}>
                  {t('place.promoCode', { code: apiOffers[0].promo_code })}
                </Text>
              )}
            </View>
          )}

          {/* CURATED TABS OR API METADATA */}
          {curatedLandmark ? (
            <>
              <View style={[styles.tabsRow, { borderBottomColor: colors.bgSubtle }]}>
                <AnimatedPressable
                  onPress={() => setActiveTab('highlights')}
                  activeScale={0.95}
                  style={[
                    styles.tabItem,
                    activeTab === 'highlights' ? [styles.tabItemActive, { borderBottomColor: colors.brandPrimary }] : null,
                  ]}
                >
                  <Text style={[styles.tabItemText, { color: activeTab === 'highlights' ? colors.brandPrimary : colors.textSecondary }, activeTab === 'highlights' && styles.tabItemTextBold]}>
                    {t('place.highlights', { count: curatedLandmark.architecturalHighlights.length })}
                  </Text>
                </AnimatedPressable>

                <AnimatedPressable
                  onPress={() => setActiveTab('tips')}
                  activeScale={0.95}
                  style={[
                    styles.tabItem,
                    activeTab === 'tips' ? [styles.tabItemActive, { borderBottomColor: colors.brandPrimary }] : null,
                  ]}
                >
                  <Text style={[styles.tabItemText, { color: activeTab === 'tips' ? colors.brandPrimary : colors.textSecondary }, activeTab === 'tips' && styles.tabItemTextBold]}>
                    {t('place.visitorTips', { count: curatedLandmark.practicalTips.length })}
                  </Text>
                </AnimatedPressable>

                {curatedLandmark.partnerPerk && (
                  <AnimatedPressable
                    onPress={() => setActiveTab('perk')}
                    activeScale={0.95}
                    style={[
                      styles.tabItem,
                      activeTab === 'perk' ? [styles.tabItemActive, { borderBottomColor: colors.accentGold }] : null,
                    ]}
                  >
                    <View style={styles.perkTabRow}>
                      <Text style={[styles.tabItemText, { color: activeTab === 'perk' ? colors.accentGold : colors.textSecondary }, activeTab === 'perk' && styles.tabItemTextBold]}>
                        {t('place.partnerPerk')}
                      </Text>
                      <View style={[styles.perkDot, { backgroundColor: colors.accentGold }]} />
                    </View>
                  </AnimatedPressable>
                )}
              </View>

              {activeTab === 'highlights' && (
                <View style={styles.tabContentList}>
                  {curatedLandmark.architecturalHighlights.map((item, idx) => (
                    <View key={idx} style={[styles.highlightCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
                      <View style={styles.highlightHeader}>
                        <View style={[styles.highlightNumber, { backgroundColor: isNight ? '#2A364F' : '#EEF2FF' }]}>
                          <Text style={[styles.highlightNumberText, { color: colors.brandPrimary }]}>0{idx + 1}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.highlightTitle, { color: colors.textPrimary }]}>{item.title}</Text>
                          {item.tag && (
                            <View style={[styles.highlightTagPill, { backgroundColor: isNight ? '#262215' : '#FEF3C7' }]}>
                              <Text style={[styles.highlightTagText, { color: colors.accentGold }]}>{item.tag}</Text>
                            </View>
                          )}
                        </View>
                      </View>
                      <Text style={[styles.highlightDesc, { color: colors.textSecondary }]}>{item.desc}</Text>
                    </View>
                  ))}
                </View>
              )}

              {activeTab === 'tips' && (
                <View style={styles.tabContentList}>
                  {curatedLandmark.practicalTips.map((tip, idx) => (
                    <View key={idx} style={[styles.tipCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
                      <View style={[styles.tipIconCircle, { backgroundColor: isNight ? '#283548' : '#F1F5F9' }]}>
                        {tip.icon === 'camera' && <CameraIcon size={20} color={colors.brandSecondary} />}
                        {tip.icon === 'dress' && <InfoIcon size={20} color={colors.accentGold} />}
                        {tip.icon === 'shoes' && <FootprintsIcon size={20} color={colors.brandPrimary} />}
                        {tip.icon === 'ticket' && <WalletIcon size={20} color={colors.brandSecondary} />}
                        {tip.icon === 'clock' && <ClockIcon size={20} color={colors.accentGold} />}
                        {tip.icon === 'tea' && <TeaCupIcon size={20} color={colors.accentGold} />}
                        {tip.icon === 'cash' && <TagIcon size={20} color={colors.brandPrimary} />}
                      </View>
                      <View style={styles.tipTextGroup}>
                        <Text style={[styles.tipTitle, { color: colors.textPrimary }]}>{tip.title}</Text>
                        <Text style={[styles.tipDesc, { color: colors.textSecondary }]}>{tip.desc}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {activeTab === 'perk' && curatedLandmark.partnerPerk && (
                <View style={[styles.perkContainer, { backgroundColor: isNight ? '#2A2312' : '#FFFDF5', borderColor: colors.accentGold }]}>
                  <View style={styles.perkHeaderRow}>
                    <View style={[styles.perkIconCircle, { backgroundColor: colors.accentGold }]}>
                      <TeaCupIcon size={22} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.perkBadge, { color: colors.accentGold }]}>{curatedLandmark.partnerPerk.badge}</Text>
                      <Text style={[styles.perkPartnerName, { color: colors.textPrimary }]}>{curatedLandmark.partnerPerk.partnerName}</Text>
                    </View>
                  </View>
                  <Text style={[styles.perkOfferText, { color: colors.textPrimary }]}>{curatedLandmark.partnerPerk.offer}</Text>
                  <Text style={[styles.perkDistance, { color: colors.textSecondary }]}>{curatedLandmark.partnerPerk.distance}</Text>
                </View>
              )}
            </>
          ) : (
            <View style={[styles.tabContentList, { marginTop: 14 }]}>
              {dishesList.length > 0 && (
                <View style={[styles.highlightCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
                  <Text style={[styles.highlightTitle, { color: colors.textPrimary, marginBottom: 6 }]}>{t('place.popularDishes')}</Text>
                  {dishesList.map(([dishName, val]) => (
                    <Text key={dishName} style={[styles.highlightDesc, { color: colors.textSecondary }]}>
                      • {dishName}{typeof val === 'string' || typeof val === 'number' ? `: ${val}` : ''}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* 3. BOTTOM FIXED ACTION BAR */}
        <View
          style={[
            styles.bottomActionBar,
            {
              backgroundColor: colors.surfaceContainerLowest,
              borderTopColor: colors.outlineVariant,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <AnimatedPressable
            onPress={onClose}
            activeScale={0.96}
            style={[
              styles.bottomDirectionsBtn,
              {
                backgroundColor: '#D4AF37',
                borderRadius: 999,
              },
            ]}
          >
            <Text
              style={[
                styles.bottomDirectionsText,
                {
                  color: '#0F172A',
                  fontFamily: Platform.select({
                    web: "'Syne', 'Inter', system-ui, sans-serif",
                    default: 'Syne_800ExtraBold',
                  }),
                },
              ]}
            >
              {t('place.startDirections')}
            </Text>
          </AnimatedPressable>
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 500,
    elevation: 10,
  },
  root: { flex: 1 },
  topNavBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  navCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navTitleCenter: { flex: 1, alignItems: 'center', marginHorizontal: 10 },
  navSubtitle: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  navMainTitle: { fontSize: 15, fontWeight: '700', marginTop: 1 },
  navActionsRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scrollArea: { flex: 1 },
  scrollContent: { paddingBottom: 24 },
  heroWrapper: { position: 'relative', height: 190, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  photoCreditOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  photoCreditText: { color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  heroTopBadges: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  categoryBadgeText: { fontSize: 11, fontWeight: '700' },
  badge3DPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badge3DLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  titleCard: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  monumentName: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  uzbekNativeName: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  ratingScore: { fontSize: 13, fontWeight: '700' },
  reviewsCount: { fontSize: 11 },
  eraRow: { marginTop: 8 },
  eraText: { fontSize: 12, fontWeight: '500' },
  infoDialogBox: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  infoDialogHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  infoDialogTitle: { fontSize: 13, fontWeight: '700' },
  infoDialogText: { fontSize: 13.5, lineHeight: 20 },
  metricsGrid: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 12 },
  metricCard: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  metricValue: { fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  metricSub: { fontSize: 10.5, textAlign: 'center' },
  audioStoryCard: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  audioStoryHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  samoAvatarHolder: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  audioStoryInfo: { flex: 1 },
  samoBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  samoBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  audioStoryTitle: { fontSize: 15, fontWeight: '700', marginTop: 2 },
  audioPlayBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  waveformRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  waveformTime: { fontSize: 12, fontWeight: '600' },
  takeawayBox: { marginTop: 12, padding: 12, borderRadius: 12 },
  takeawayLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 3 },
  takeawayText: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  tabsRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 18,
    borderBottomWidth: 1,
  },
  tabItem: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabItemActive: {},
  tabItemText: { fontSize: 13, fontWeight: '600' },
  tabItemTextBold: { fontWeight: '800' },
  perkTabRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  perkDot: { width: 6, height: 6, borderRadius: 3 },
  tabContentList: { marginHorizontal: 16, marginTop: 14, gap: 10 },
  highlightCard: { padding: 14, borderRadius: 16, borderWidth: 1 },
  highlightHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  highlightNumber: { width: 28, height: 28, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  highlightNumberText: { fontSize: 12, fontWeight: '800' },
  highlightTitle: { fontSize: 14.5, fontWeight: '700' },
  highlightTagPill: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginTop: 3 },
  highlightTagText: { fontSize: 10, fontWeight: '700' },
  highlightDesc: { fontSize: 13, lineHeight: 19 },
  tipCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  tipIconCircle: { width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  tipTextGroup: { flex: 1 },
  tipTitle: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  tipDesc: { fontSize: 13, lineHeight: 18 },
  perkContainer: { marginHorizontal: 16, padding: 16, borderRadius: 18, borderWidth: 1.5 },
  perkHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  perkIconCircle: { width: 42, height: 42, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  perkBadge: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  perkPartnerName: { fontSize: 16, fontWeight: '800', marginTop: 1 },
  perkOfferText: { fontSize: 14, lineHeight: 20, fontWeight: '600', marginBottom: 6 },
  perkDistance: { fontSize: 12 },
  bottomActionBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  bottomAskBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  bottomAskText: { fontSize: 14, fontWeight: '700' },
  bottomDirectionsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
  },
  bottomDirectionsText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
});
