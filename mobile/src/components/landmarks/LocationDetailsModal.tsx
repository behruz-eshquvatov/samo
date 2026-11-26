import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  Dimensions,
  Platform,
  StatusBar,
  Animated,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Speech from 'expo-speech';
import { setAudioModeAsync } from 'expo-audio';
import { useTheme } from '../../context/ThemeContext';
import { Typography } from '../../theme/typography';
import { LandmarkDetail, getLandmarkById } from '../../data/landmarksData';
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
import { SafarMascotAvatar } from '../mascot/SafarMascotAvatar';
import { LiveAudioVisualizerBars } from '../audio/LiveAudioVisualizerBars';

const { width } = Dimensions.get('window');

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
  cityName = 'Uzbekistan',
  language = 'en',
  onClose,
  onStartDirections,
  onAskSamo,
}) => {
  const { isNight, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [activeTab, setActiveTab] = useState<'highlights' | 'tips' | 'perk'>('highlights');
  const [isBookmarked, setIsBookmarked] = useState(false);

  // Live Backend API Data
  const [apiDetail, setApiDetail] = useState<PlaceDetail | null>(null);
  const [apiPhotos, setApiPhotos] = useState<PlacePhoto[]>([]);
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
        const apiLang = resolveBackendLanguage(language);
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
  }, [visible, landmarkId]);

  const curatedLandmark: LandmarkDetail | undefined = useMemo(() => {
    if (!landmarkId) return undefined;
    return getLandmarkById(landmarkId) || (placeSummary?.name ? getLandmarkById(placeSummary.name) : undefined);
  }, [landmarkId, placeSummary?.name]);

  const activePlace = apiDetail || placeSummary;
  const displayName = activePlace?.name || curatedLandmark?.name || 'Place Details';
  const displayCategory = activePlace?.category
    ? activePlace.category.replace('_', ' ').toUpperCase()
    : curatedLandmark?.category || 'PLACE';
  const displayCity = curatedLandmark?.city || cityName;
  const displayCoords = activePlace?.coordinates || { lat: 41.32677, lon: 69.23506 };

  // Build story text from API description or curated story
  const storyTitle = curatedLandmark?.samoStory?.title || `Story of ${displayName}`;
  const storyBody =
    apiDetail?.description ||
    curatedLandmark?.samoStory?.audioExcerpt ||
    `${displayName} is a verified ${displayCategory.toLowerCase()} in ${displayCity}.`;
  const storyTakeaway = curatedLandmark?.samoStory?.keyTakeaway || apiDetail?.identity_source?.name || '';

  // Format real opening hours & price info from API
  const hoursText = activePlace?.opening_hours?.opens_at && activePlace?.opening_hours?.closes_at
    ? `${activePlace.opening_hours.opens_at.slice(0, 5)} – ${activePlace.opening_hours.closes_at.slice(0, 5)}`
    : curatedLandmark?.openHours?.split('(')[0].trim() || 'Hours N/A';

  const priceText = activePlace?.price_range?.min_price != null
    ? `${activePlace.price_range.min_price.toLocaleString()} ${activePlace.price_range.currency}`
    : curatedLandmark?.ticketUzs || (activePlace?.category === 'religious_site' ? 'Free Entry' : 'See on site');

  const distanceText = activePlace?.travel_duration_s
    ? `${Math.max(1, Math.round(activePlace.travel_duration_s / 60))} min`
    : curatedLandmark
    ? `${curatedLandmark.walkMinutes} min walk`
    : activePlace?.wheelchair_accessible === true
    ? 'Accessible'
    : 'GPS Verified';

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

  if (!visible || !landmarkId) return null;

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
        language: 'en-US',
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
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: '100%', height: 190 }}>
          {apiPhotos.map((photo) => (
            <View key={photo.photo_id} style={{ width, height: 190 }}>
              <Image source={{ uri: photo.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              {(photo.caption || photo.author) && (
                <View style={styles.photoCreditOverlay}>
                  <Text style={styles.photoCreditText} numberOfLines={1}>
                    {photo.caption || `Photo by ${photo.author}`}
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
          title="Place Map Preview"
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

  if (!rendered) return null;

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
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: topInset }]}>
        <StatusBar barStyle={isNight ? 'light-content' : 'dark-content'} />

        {/* 1. TOP NAV BAR */}
        <View style={[styles.topNavBar, { backgroundColor: colors.surfaceContainerLowest, borderBottomColor: colors.outlineVariant }]}>
          <AnimatedPressable
            onPress={onClose}
            activeScale={0.92}
            style={[styles.navCircleBtn, { backgroundColor: isNight ? '#24324E' : '#F1F5F9' }]}
          >
            <CloseIcon size={20} color={colors.textPrimary} />
          </AnimatedPressable>

          <View style={styles.navTitleCenter}>
            <Text style={[styles.navSubtitle, { color: colors.brandSecondary, fontFamily: Typography.bodyBold }]}>{displayCity}</Text>
            <Text style={[styles.navMainTitle, { color: colors.textPrimary, fontFamily: Typography.displayBold }]} numberOfLines={1}>
              {displayName}
            </Text>
          </View>

          <View style={styles.navActionsRight}>
            <AnimatedPressable
              onPress={() => setIsBookmarked(!isBookmarked)}
              activeScale={0.9}
              style={[styles.navCircleBtn, { backgroundColor: isNight ? '#24324E' : '#F1F5F9' }]}
            >
              <BookmarkIcon
                size={20}
                color={isBookmarked ? colors.accentGold : colors.textSecondary}
              />
            </AnimatedPressable>

            <AnimatedPressable
              onPress={() => {}}
              activeScale={0.9}
              style={[styles.navCircleBtn, { backgroundColor: isNight ? '#24324E' : '#F1F5F9' }]}
            >
              <ShareIcon size={18} color={colors.textSecondary} />
            </AnimatedPressable>
          </View>
        </View>

        {/* 2. SCROLLABLE CONTENT BODY */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* HERO PHOTO OR LIVE MAP PREVIEW */}
          <View style={styles.heroWrapper}>
            {renderHeroVisual()}

            <View style={styles.heroTopBadges} pointerEvents="none">
              <View style={[styles.categoryBadge, { backgroundColor: isNight ? '#1E293B' : '#FFFFFF' }]}>
                <Text style={[styles.categoryBadgeText, { color: colors.brandPrimary }]}>
                  {displayCategory}
                </Text>
              </View>

              {apiPhotos.length > 0 ? (
                <View style={[styles.badge3DPill, { backgroundColor: colors.brandSecondary }]}>
                  <CameraIcon size={13} color="#FFFFFF" />
                  <Text style={styles.badge3DLabel}>{apiPhotos.length} Photo{apiPhotos.length > 1 ? 's' : ''}</Text>
                </View>
              ) : (
                <View style={[styles.badge3DPill, { backgroundColor: colors.accentGold }]}>
                  <Badge3DIcon size={14} color="#FFFFFF" />
                  <Text style={styles.badge3DLabel}>Live Map</Text>
                </View>
              )}
            </View>
          </View>

          {/* LANDMARK TITLE & HEADER */}
          <View style={[styles.titleCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
            <View style={styles.titleRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.monumentName, { color: colors.textPrimary, fontFamily: Typography.display }]}>{displayName}</Text>
                {curatedLandmark?.uzbekName && (
                  <Text style={[styles.uzbekNativeName, { color: colors.brandSecondary, fontFamily: Typography.bodySemiBold }]}>
                    {curatedLandmark.uzbekName}
                  </Text>
                )}
              </View>
              {curatedLandmark ? (
                <View style={styles.ratingBox}>
                  <StarIcon size={18} color="#F59E0B" />
                  <Text style={[styles.ratingScore, { color: colors.textPrimary }]}>{curatedLandmark.rating}</Text>
                  <Text style={[styles.reviewsCount, { color: colors.textSecondary }]}>({curatedLandmark.reviewsCount})</Text>
                </View>
              ) : (
                isLoadingApi && <ActivityIndicator size="small" color={colors.brandSecondary} />
              )}
            </View>

            <View style={styles.eraRow}>
              <Text style={[styles.eraText, { color: colors.textSecondary }]}>
                {curatedLandmark
                  ? `${curatedLandmark.era} · Built ${curatedLandmark.yearBuilt}`
                  : apiDetail?.identity_source?.name
                  ? `Verified by ${apiDetail.identity_source.name}`
                  : activePlace?.location_source?.name
                  ? `Source: ${activePlace.location_source.name}`
                  : `${displayCoords.lat.toFixed(4)}, ${displayCoords.lon.toFixed(4)}`}
              </Text>
            </View>
          </View>

          {/* PLACE DESCRIPTION / INFO BOX (FROM API OR CURATED) */}
          {!!storyBody && (
            <View style={[styles.infoDialogBox, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
              <View style={styles.infoDialogHeader}>
                <InfoIcon size={16} color={colors.brandSecondary} />
                <Text style={[styles.infoDialogTitle, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>About this place</Text>
              </View>
              <Text style={[styles.infoDialogText, { color: colors.textSecondary, fontFamily: Typography.body }]}>{storyBody}</Text>
            </View>
          )}

          {/* QUICK TRAVELER METRICS STRIP */}
          <View style={styles.metricsGrid}>
            <View style={[styles.metricCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
              <WalletIcon size={18} color={colors.accentGold} />
              <Text style={[styles.metricValue, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]} numberOfLines={1}>{priceText}</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                {curatedLandmark?.ticketUsd || 'Admission'}
              </Text>
            </View>

            <View style={[styles.metricCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
              <FootprintsIcon size={18} color={colors.brandSecondary} />
              <Text style={[styles.metricValue, { color: colors.brandSecondary, fontFamily: Typography.bodyBold }]} numberOfLines={1}>{distanceText}</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                {activePlace?.road_distance_m ? `${Math.round(activePlace.road_distance_m)}m` : curatedLandmark?.walkDistance || 'Access'}
              </Text>
            </View>

            <View style={[styles.metricCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
              <ClockIcon size={18} color={colors.brandPrimary} />
              <Text style={[styles.metricValue, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]} numberOfLines={1}>{hoursText}</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                {activePlace?.opening_hours?.entry_note || (curatedLandmark ? `Best: ${curatedLandmark.bestTime.split('(')[0].trim()}` : 'Hours')}
              </Text>
            </View>
          </View>

          {/* SAMO'S VOICE AUDIO STORY */}
          <View style={[styles.audioStoryCard, { backgroundColor: isNight ? '#111827' : '#F0F9FF', borderColor: isNight ? '#1E3A5F' : colors.brandSecondary }]}>
            <View style={styles.audioStoryHeader}>
              <View style={styles.samoAvatarHolder}>
                <SafarMascotAvatar
                  persona={isNight ? 'oy' : 'kun'}
                  emotion={isPlayingAudio ? 'listening' : 'guiding'}
                  size={42}
                  outfit="doppi"
                />
              </View>

              <View style={styles.audioStoryInfo}>
                <View style={styles.samoBadgeRow}>
                  <SparklesIcon size={14} color={colors.accentGold} />
                  <Text style={[styles.samoBadgeText, { color: colors.brandSecondary, fontFamily: Typography.bodyBold }]}>
                    SAMO'S VOICE STORY
                  </Text>
                </View>
                <Text style={[styles.audioStoryTitle, { color: colors.textPrimary, fontFamily: Typography.displayBold }]} numberOfLines={1}>
                  {storyTitle}
                </Text>
              </View>

              <AnimatedPressable
                onPress={handleToggleStoryAudio}
                activeScale={0.92}
                style={[styles.audioPlayBtn, { backgroundColor: colors.primary }]}
              >
                {isPlayingAudio ? (
                  <PauseIcon size={16} color={colors.onPrimary} />
                ) : (
                  <PlayIcon size={16} color={colors.onPrimary} />
                )}
              </AnimatedPressable>
            </View>

            <View style={styles.waveformRow}>
              <LiveAudioVisualizerBars
                isPlaying={isPlayingAudio}
                barCount={18}
                color={colors.brandSecondary}
                maxHeight={20}
              />
              <Text style={[styles.waveformTime, { color: colors.textSecondary }]}>
                {isPlayingAudio ? 'Speaking...' : 'Tap Play to listen'}
              </Text>
            </View>

            {!!storyTakeaway && (
              <View style={[styles.takeawayBox, { backgroundColor: isNight ? '#283548' : '#FFFFFF' }]}>
                <Text style={[styles.takeawayLabel, { color: colors.accentGold }]}>KEY INFO</Text>
                <Text style={[styles.takeawayText, { color: colors.textPrimary }]}>{storyTakeaway}</Text>
              </View>
            )}
          </View>

          {/* API OFFERS (IF ANY) */}
          {apiOffers.length > 0 && (
            <View style={[styles.perkContainer, { backgroundColor: isNight ? '#2A2312' : '#FFFDF5', borderColor: colors.accentGold, marginTop: 14 }]}>
              <View style={styles.perkHeaderRow}>
                <View style={[styles.perkIconCircle, { backgroundColor: colors.accentGold }]}>
                  <TagIcon size={20} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.perkBadge, { color: colors.accentGold }]}>LIVE PARTNER OFFER</Text>
                  <Text style={[styles.perkPartnerName, { color: colors.textPrimary }]}>{apiOffers[0].title}</Text>
                </View>
              </View>
              <Text style={[styles.perkOfferText, { color: colors.textPrimary }]}>{apiOffers[0].description}</Text>
              {apiOffers[0].promo_code && (
                <Text style={[styles.perkDistance, { color: colors.accentGold, fontWeight: '700' }]}>
                  Promo Code: {apiOffers[0].promo_code}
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
                    Highlights ({curatedLandmark.architecturalHighlights.length})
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
                    Visitor Tips ({curatedLandmark.practicalTips.length})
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
                        Partner Perk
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
                  <Text style={[styles.highlightTitle, { color: colors.textPrimary, marginBottom: 6 }]}>Popular Dishes</Text>
                  {dishesList.map(([dishName, val]) => (
                    <Text key={dishName} style={[styles.highlightDesc, { color: colors.textSecondary }]}>
                      • {dishName}{typeof val === 'string' || typeof val === 'number' ? `: ${val}` : ''}
                    </Text>
                  ))}
                </View>
              )}

              <View style={[styles.highlightCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
                <Text style={[styles.highlightTitle, { color: colors.textPrimary, marginBottom: 6 }]}>Place Details</Text>
                <Text style={[styles.highlightDesc, { color: colors.textSecondary }]}>
                  • Coordinates: {displayCoords.lat.toFixed(5)}, {displayCoords.lon.toFixed(5)}
                </Text>
                {activePlace?.wheelchair_accessible != null && (
                  <Text style={[styles.highlightDesc, { color: colors.textSecondary }]}>
                    • Wheelchair Accessible: {activePlace.wheelchair_accessible ? 'Yes' : 'Limited'}
                  </Text>
                )}
                {activePlace?.location_source?.name && (
                  <Text style={[styles.highlightDesc, { color: colors.textSecondary }]}>
                    • Listing Source: {activePlace.location_source.name}
                  </Text>
                )}
              </View>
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
            onPress={() => onAskSamo?.({ id: landmarkId, name: displayName })}
            activeScale={0.94}
            style={[styles.bottomAskBtn, { backgroundColor: isNight ? '#18181B' : '#F4F4F5', borderColor: colors.border }]}
          >
            <MicIcon size={20} color={colors.textPrimary} />
            <Text style={[styles.bottomAskText, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>Ask Samo</Text>
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => onStartDirections?.({ id: landmarkId, name: displayName, coordinates: displayCoords })}
            activeScale={0.96}
            style={[styles.bottomDirectionsBtn, { backgroundColor: colors.primary }]}
          >
            <DirectionArrowIcon size={20} color={colors.onPrimary} />
            <Text style={[styles.bottomDirectionsText, { color: colors.onPrimary, fontFamily: Typography.displayBold }]}>Start Directions</Text>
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
