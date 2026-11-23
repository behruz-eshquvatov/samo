[README.md](https://github.com/user-attachments/files/35228577/README.md)
# 🧭 Samo — Silk Road Mobile Travel Companion & AI Voice Guide

An AI-native mobile travel companion for exploring the historic Silk Road across Uzbekistan (Tashkent, Samarkand, Bukhara, Khiva). Featuring interactive voice storytelling with **Samo**, tailored multi-day itinerary generation, landmark discovery, and the real-time **Bazaar Mode** speech translator.

---

## ⚡ Quick Start: How to Run the App (Prioritized)

Follow these steps to launch the app immediately:

### 1. Prerequisites
- **Node.js**: v18.0.0 or higher
- **npm** or **yarn**
- **Expo Go App** installed on your iOS or Android device (available on the App Store / Google Play), or an active Android Emulator / iOS Simulator.

---

### 2. Startup Commands

```bash
# Step 1: Navigate to the mobile app directory
cd mobile

# Step 2: Install dependencies (first time only)
npm install

# Step 3: Start the Expo development server
npx expo start
```

---

### 3. Launch Options

Once the Metro bundler is running, choose your target platform:

| Platform / Method | Command | Instructions |
| :--- | :--- | :--- |
| **Physical Device (Expo Go with Tunnel)** | `npx expo start --tunnel` | **Recommended:** Scannable from anywhere without needing same-Wi-Fi. Scan the terminal QR code with your camera (iOS) or Expo Go app (Android). |
| **Standard Local Network** | `npm start` or `npx expo start` | Press `a` for Android, `i` for iOS, or scan QR code when on the same Wi-Fi network. |
| **Web Browser** | `npm run web` | Launches the app in your default web browser on `http://localhost:8081`. |
| **Android Emulator** | `npm run android` | Requires Android Studio & Android SDK setup. |
| **iOS Simulator** | `npm run ios` | Requires macOS & Xcode. |

---

### 4. Verification & Diagnostics

```bash
# Run TypeScript compilation check (zero errors)
cd mobile
npx tsc --noEmit

# Clear Metro cache if experiencing stale bundles
npx expo start -c
```

---

## 📱 App Highlights & Architecture

### 1. Interactive Onboarding & AI Agent Setup
- **Language Setup**: 8 language options (Uzbek, English, Russian, Turkish, German, French, Spanish, Chinese) with 1.6× Samo mascot.
- **Unified Permissions**: All system permissions (Microphone, Location, Notifications) consolidated into a single card with real-time OS permission requests and dynamic state handling.
- **Dynamic Circular Voice Visualizer**: 60 FPS multi-layer procedural waveform powered by real mic levels with zero-allocation buffers.
- **Wake-Word Activation**: Offline-ready `"Samo"` wake-word onboarding with 2× enlarged animated mascot.
- **Travel Taste Tuning**: Conversational profiling, duration/budget filters, and anti-tourist-trap preferences with unified styling.

### 2. Core Screens & Capabilities
- **Explore (3D Map)**: Interactive map with landmark pins, category filters (Mosques, Bazaars, Crafts, Food), and rich audio guide overlays.
- **Your Routes**: Multi-day itinerary planner presenting 3 personalized variants (e.g., *Architectural Wonders & Living Plov Trail*, *Artisans & Silk Road Crafts*, *Fast-Paced Highlights*).
- **Bazaar Mode**: Live dual-direction voice translator between English and Uzbek (`O'zbekcha`) with vendor phrase presets and currency converters.
- **Profile & Hospitality**: Travel stats, offline maps manager, and tipping guide for Uzbekistan.

---

## 🎨 Design System: Authentic Silk Road Heritage

- **Authentic Background**: High-resolution deep blue Uzbek architectural carpet motif (`samo_setup_bg.png`) featuring traditional mihrab arch geometry, meander borders, and star motifs.
- **Material 3 Expressive & Semantic Tokens**: Semantic color tokens defined in `src/theme/colors.ts`:
  - **Kun (Day Mode)**: Warm desert ivory canvas (`#FBF8F2`), Registan Royal Cobalt (`#1B365D`), Samarkand Turquoise Faience (`#00687A`), and Saffron Amber (`#855300`).
  - **Oy (Night Mode)**: Obsidian Indigo (`#111318`), Starlight Azure (`#ADC6FF`), and Warm Desert Gold (`#FFB959`).
- **Accessibility**: Strict **WCAG 2.1 AA** contrast compliance (minimum 4.5:1 text contrast) and minimum 48dp touch targets.
- **Safe Area & Edge-to-Edge**: Built with `react-native-safe-area-context` using `useSafeAreaInsets()` across all root views for full edge-to-edge system bar compatibility on Android 14/15 and iOS Dynamic Island.

---

## 📁 Repository Structure

```
Samo/
├── mobile/                        # React Native / Expo application
│   ├── app.json                   # Expo application config
│   ├── package.json               # Scripts and dependencies
│   ├── tsconfig.json              # TypeScript compiler configuration
│   ├── index.ts                   # App entrypoint (registerRootComponent)
│   ├── src/
│   │   ├── App.tsx                # App root & navigation wrapper
│   │   ├── assets/                # App assets & mascot illustrations
│   │   │   ├── agent/             # Samo character expressions (happy, listening, guiding)
│   │   │   └── samo_setup_bg.png  # Authentic Uzbek carpet background
│   │   ├── components/            # Reusable UI components
│   │   │   ├── audio/             # CircularShaderVoiceVisualizer, LiveAudioBars
│   │   │   ├── common/            # AnimatedPressable, FadeTransition, SvgIcons
│   │   │   ├── landmarks/         # LocationDetailsModal
│   │   │   ├── mascot/            # SamoMascotAvatar
│   │   │   └── routes/            # YourRoutesPlanningView
│   │   ├── context/               # React Context Providers
│   │   │   ├── ThemeContext.tsx   # Light/dark & Kun/Oy theme provider
│   │   │   └── TripPlanContext.tsx# Trip preferences & itinerary state
│   │   ├── data/                  # Static landmarks & city datasets
│   │   ├── screens/               # Main application screens
│   │   │   ├── OnboardingScreen.tsx  # Startup & Agent Setup flow
│   │   │   ├── ExploreScreen.tsx     # Map & landmark discovery
│   │   │   ├── RoutesScreen.tsx      # Day-by-day route planner
│   │   │   ├── BazaarScreen.tsx      # Dual-language translator
│   │   │   ├── ProfileScreen.tsx     # Settings & profile
│   │   │   └── VoiceProfilingScreen.tsx # Interactive voice chat
│   │   └── theme/                 # Design tokens (colors, typography, shapes)
│   └── README.md                  # Mobile-specific documentation
└── README.md                      # Project root documentation
```

---

## 🛠️ Tech Stack

- **Framework**: React Native 0.74 / Expo SDK 51
- **Language**: TypeScript 5.3
- **Audio & Media**: `expo-av`
- **Location & Sensors**: `expo-location`
- **Notifications**: `expo-notifications`
- **Vector Graphics**: `react-native-svg`
- **Safe Areas**: `react-native-safe-area-context`
