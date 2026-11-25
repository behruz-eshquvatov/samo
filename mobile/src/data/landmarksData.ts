export interface ArchitecturalHighlight {
  title: string;
  desc: string;
  tag?: string;
}

export interface PracticalTip {
  title: string;
  desc: string;
  icon: 'dress' | 'camera' | 'shoes' | 'ticket' | 'clock' | 'tea' | 'cash';
}

export interface SamoAudioStory {
  title: string;
  duration: string;
  audioExcerpt: string;
  keyTakeaway: string;
}

export interface PartnerPerk {
  partnerName: string;
  badge: string;
  offer: string;
  distance: string;
  actionText: string;
}

export interface LandmarkDetail {
  id: string;
  name: string;
  uzbekName: string;
  category: string;
  city: string;
  era: string;
  yearBuilt: string;
  badge3D: boolean;
  rating: number;
  reviewsCount: number;
  ticketUzs: string;
  ticketUsd: string;
  openHours: string;
  walkDistance: string;
  walkMinutes: number;
  bestTime: string;
  heroType: 'khast_imam' | 'amir_timur' | 'chorsu' | 'chaikhana' | 'registan' | 'gure_amir';
  samoStory: SamoAudioStory;
  architecturalHighlights: ArchitecturalHighlight[];
  practicalTips: PracticalTip[];
  partnerPerk?: PartnerPerk;
}

export const LANDMARKS_DATA: Record<string, LandmarkDetail> = {
  'khast-imam': {
    id: 'khast-imam',
    name: 'Khast Imam Complex',
    uzbekName: 'Hazrati Imom Majmuasi',
    category: 'Sacred Ensemble & Relics',
    city: 'Tashkent, Uzbekistan',
    era: '16th Century · Shaybanid Dynasty',
    yearBuilt: '1532 AD',
    badge3D: true,
    rating: 4.9,
    reviewsCount: 1420,
    ticketUzs: 'Free Entry',
    ticketUsd: '$0 (Quran Treasury: ~$1.60)',
    openHours: '09:00 – 20:00 (Daily)',
    walkDistance: '850 m',
    walkMinutes: 12,
    bestTime: '17:00 – 18:30 (Golden hour on majolica tiles)',
    heroType: 'khast_imam',
    samoStory: {
      title: 'The Blood of Caliph Uthman & Shaybanid Faience',
      duration: '2:45',
      audioExcerpt:
        'Look at the deep cobalt vault of Barakhan Madrasah. Inside the Muyi Mubarak library rests the world’s oldest surviving Quran — the 7th-century manuscript of Caliph Uthman, written on gazelle deerskin. Notice the faint reddish marks on page 19? Historical accounts record those as drops of the Caliph’s blood shed during his assassination in Medina in 651 AD. Timur originally brought this priceless codex from Basra to Samarkand, before it moved to Saint Petersburg and was finally returned to Tashkent believers in 1924.',
      keyTakeaway: 'Home to the world’s oldest deer-parchment Uthman Quran (651 AD) and sacred prophet relics.',
    },
    architecturalHighlights: [
      {
        title: 'Barakhan Madrasah Portal',
        desc: 'Built in 1531 by Navruz Ahmad Khan. Notice the complex turquoise girih geometric tilework and twin mosaic domes that survived the 1966 Tashkent earthquake.',
        tag: 'Shaybanid Faience',
      },
      {
        title: 'Muyi Mubarak Manuscript Library',
        desc: 'Treasury housing over 20,000 rare Oriental manuscripts, Persian miniature treatises, and the sacred relic of the hair of Prophet Muhammad.',
        tag: 'Living Relics',
      },
      {
        title: 'Hazrati Imam Friday Mosque',
        desc: 'Rebuilt in 2007 with dual 53-meter minarets and an open-air summer colonnade supported by carved Fergana Valley elm and walnut pillars.',
        tag: 'Woodcarving Guilds',
      },
    ],
    practicalTips: [
      {
        title: 'Dress Code',
        desc: 'Cover shoulders and knees. Respectful modest attire is required; women can borrow complimentary headscarves at the portal.',
        icon: 'dress',
      },
      {
        title: 'Photography',
        desc: 'Outdoor courtyard photos are welcome! Photography of the 7th-century Uthman Quran inside the glass vault is strictly non-flash.',
        icon: 'camera',
      },
      {
        title: 'Shoe Removal',
        desc: 'Slip off your shoes onto designated wooden cubbies before stepping onto the hand-knotted Persian carpets in the active prayer hall.',
        icon: 'shoes',
      },
    ],
    partnerPerk: {
      partnerName: 'Chustiy Chaikhana',
      badge: 'PARTNER PERK · 4 MIN WALK',
      offer: 'Complimentary Kok-Choy (Green Tea) + candied almond platter with your lunch when showing your Safar pass.',
      distance: '320 m south over canal bridge',
      actionText: 'View Chaikhana Perk',
    },
  },

  'amir-timur': {
    id: 'amir-timur',
    name: 'Amir Timur Square & Statue',
    uzbekName: 'Amir Temur Xiyoboni',
    category: 'Historic City Center & Gardens',
    city: 'Tashkent, Uzbekistan',
    era: 'Sovereign Renaissance (Square 1882 · Statue 1994)',
    yearBuilt: '1994 (Bronze Monument)',
    badge3D: true,
    rating: 4.8,
    reviewsCount: 2150,
    ticketUzs: 'Free Public Square',
    ticketUsd: '$0 (Museum: ~$2.40)',
    openHours: 'Open 24/7 (Museum: 10:00 – 18:00)',
    walkDistance: '120 m',
    walkMinutes: 2,
    bestTime: '20:00 – 22:00 (Illuminated fountains & night breeze)',
    heroType: 'amir_timur',
    samoStory: {
      title: 'Power in Justice: The Bronze Commander',
      duration: '3:40',
      audioExcerpt:
        'In the very heart of radial Tashkent, Amir Timur sits upright on a muscular bronze steed. His raised right hand salutes arriving travelers, while the black granite pedestal bears his timeless statehood maxim: "Kuch Adolatdadir" — "Strength is in Justice". Turn around: rising immediately behind the square is the monumental Soviet-brutalist honeycomb of Hotel Uzbekistan, creating a striking contrast between 14th-century empire pride and 20th-century modernist architecture.',
      keyTakeaway: 'The ground-zero hub of Tashkent where 6 historic radial Silk Road boulevards originate.',
    },
    architecturalHighlights: [
      {
        title: '18-Ton Cast Bronze Monument',
        desc: 'Sculpted by Uzbek masters Ilkhom and Kamol Jabbarov in 1994, depicting Amir Timur in regal ceremonial campaign armor.',
        tag: 'Monumental Bronze',
      },
      {
        title: 'Timurids History Museum Rotunda',
        desc: 'Circular dome inspired by Gur-e-Amir in Samarkand, fitted with an 8-meter crystal chandelier and 14th-century battle maps.',
        tag: 'Ribbed Azure Dome',
      },
      {
        title: 'Centennial Plane Tree Ring',
        desc: 'Historic shady Chinor trees planted in the late 19th century encircling white marble fountains and public benches.',
        tag: 'Urban Oasis',
      },
    ],
    practicalTips: [
      {
        title: 'Public Access',
        desc: 'Completely free public square. Lit with golden luminaires throughout the night with gentle music from surrounding cafes.',
        icon: 'clock',
      },
      {
        title: 'Metro Hub',
        desc: 'Direct underpass connection to Amir Timur Xiyoboni Metro Station (Chilonzor line), decorated with marble battle relief panels.',
        icon: 'ticket',
      },
      {
        title: 'Best Photo Spot',
        desc: 'Stand across the northern fountain pool to frame the bronze horseman with the iconic facade of Hotel Uzbekistan in the background.',
        icon: 'camera',
      },
    ],
    partnerPerk: {
      partnerName: 'Chinar Tea Garden',
      badge: 'PARTNER PERK · 2 MIN WALK',
      offer: '20% discount on saffron-infused Samarkand tea & hot puff pastry somsa for Safar explorers.',
      distance: '180 m northeast on Broadway Alley',
      actionText: 'Claim Tea Discount',
    },
  },

  'chorsu-bazaar': {
    id: 'chorsu-bazaar',
    name: 'Chorsu Bazaar & Artisan Domes',
    uzbekName: 'Eski Juva / Chorsu Bozori',
    category: 'Living Silk Road Bazaar & Crafts',
    city: 'Old Town (Eski Shahar), Tashkent',
    era: 'Ancient Silk Road (10th c. roots · Dome 1980)',
    yearBuilt: '1980 (Central Ferroconcrete Dome)',
    badge3D: true,
    rating: 4.9,
    reviewsCount: 3890,
    ticketUzs: 'Free Admission',
    ticketUsd: '$0 (Budget ~$15 for spices & treats)',
    openHours: '07:00 – 19:00 (Daily, best vibe mornings)',
    walkDistance: '1.2 km',
    walkMinutes: 14,
    bestTime: '08:30 – 11:00 AM (Freshest non ovens & live bargaining)',
    heroType: 'chorsu',
    samoStory: {
      title: 'Four Crossings of Caravans and Spice Kings',
      duration: '4:15',
      audioExcerpt:
        'Chorsu literally translates to "Four Waters" or "Four Crossings" in Persian. For over a thousand years, caravans arriving from Bukhara, Kashgar, and Herat unburdened their camels at this exact mound. Look at that soaring 80-meter turquoise ferroconcrete dome: built in 1980 by architect Vladimir Azimov, its ribbed honeycomb shell uses natural thermal buoyancy to keep the spice and meat halls cool even during 45°C summer chilla heat.',
      keyTakeaway: 'Central Asia’s largest active covered market with 2 subterranean and 2 aerial tiers of Silk Road food culture.',
    },
    architecturalHighlights: [
      {
        title: 'Monolithic Ribbed Turquoise Dome',
        desc: '80-meter diameter cantilevered ferroconcrete cupola adorned with Islamic turquoise glazed ceramics and open-air natural cooling vents.',
        tag: 'Soviet Modernism',
      },
      {
        title: 'Tandir Bread Guild Alley',
        desc: 'Over twenty flaming clay ovens baking crispy sesame-sprinkled obi-non and patir stamped with family chekich patterns.',
        tag: 'Baking Guild',
      },
      {
        title: 'Artisan Wood & Copper Row',
        desc: 'Behind the food pavilion, master woodturners carve traditional walnut Quran bookstands (lauh) with zero nails or glue.',
        tag: 'Living Heritage',
      },
    ],
    practicalTips: [
      {
        title: 'Friendly Bargaining',
        desc: 'Bargaining is an art of friendship! Always greet with "Assalomu alaykum" and ask "Arzonroq bormi?" (Can you do a better price?).',
        icon: 'cash',
      },
      {
        title: 'Generous Free Samples',
        desc: 'Vendors will slice dried melons, pistachios, and smoked horsemeat (kazy). Always accept tastings with your right hand.',
        icon: 'tea',
      },
      {
        title: 'Payment & Cash',
        desc: 'Cash in Uzbek Som (UZS) is king here. Foreign cards work only at select upper-tier dried fruit and souvenir counters.',
        icon: 'ticket',
      },
    ],
    partnerPerk: {
      partnerName: 'Usta Bakhrom Dried Fruits & Saffron',
      badge: 'PARTNER PERK · UPPER DOME TIER #42',
      offer: 'Free vacuum packing for flights + 15% discount on candied mountain apricots and Bukhara pistachios.',
      distance: 'Mezzanine level, Stall 42',
      actionText: 'View Stall 42 Location',
    },
  },

  'chustiy-chaikhana': {
    id: 'chustiy-chaikhana',
    name: 'Chustiy Chaikhana',
    uzbekName: 'Chustiy Choyxonasi',
    category: 'Authentic Chaikhana & Canal Terrace',
    city: 'Ankhor Canal Promenade, Tashkent',
    era: 'Culinary Heritage Partner Venue',
    yearBuilt: 'Est. 2018',
    badge3D: false,
    rating: 4.9,
    reviewsCount: 880,
    ticketUzs: 'Meals 45,000 – 95,000 UZS',
    ticketUsd: '~$3.50 – $7.50 / person',
    openHours: '10:00 – 23:30 (Plov ready at 12:00 sharp)',
    walkDistance: '620 m',
    walkMinutes: 8,
    bestTime: '12:00 – 13:30 (Fresh festive plov straight from 200kg kazan)',
    heroType: 'chaikhana',
    samoStory: {
      title: 'The Ritual of the Tapchan and the Third Pour',
      duration: '2:10',
      audioExcerpt:
        'In Uzbekistan, the chaikhana is the living room of the mahalla. Notice how guests remove their shoes before reclining on the silk-embroidered tapchan cushions over the Ankhor Canal water. When tea arrives in a cobalt piala cup, remember the sacred rule of three pours: the first pour is clay, the second is oil, and the third is tea — "loy bo’lsin, moy bo’lsin, choy bo’lsin". Only after three pours is the tea poured for your guest.',
      keyTakeaway: 'Traditional canalside open-air tapchan seating with authentic Tashkent Wedding Plov & hot tandir somsa.',
    },
    architecturalHighlights: [
      {
        title: 'Waterfront Tapchan Pavilions',
        desc: 'Handcrafted walnut platforms draped with hand-quilted silk kurpacha mattresses cantilevered directly over the Ankhor Canal.',
        tag: 'Canal Terrace',
      },
      {
        title: 'The 200kg Cast-Iron Giant Kazan',
        desc: 'Open-fire wood-burning cauldron where master Oshpaz layers Devzira rice, golden yellow carrots, raisins, and juicy lamb.',
        tag: 'Fireplace Kitchen',
      },
      {
        title: 'Authentic Rishtan Ceramics',
        desc: 'Every teapot, piala, and lagan dish is hand-thrown and painted with traditional cobalt and turquoise herbal patterns in Rishtan.',
        tag: 'Artisan Tableware',
      },
    ],
    practicalTips: [
      {
        title: 'Tapchan Etiquette',
        desc: 'Slip off your shoes before stepping onto the wooden tapchan platform. Never point your feet directly at elders or food.',
        icon: 'shoes',
      },
      {
        title: 'Pouring Kok-Choy',
        desc: 'Pour tea with your right hand while placing your left palm over your heart as a traditional gesture of sincere hospitality.',
        icon: 'tea',
      },
      {
        title: 'Plov Timing Notice',
        desc: 'Wedding plov sells out daily by 14:00! Arrive between 12:00 and 13:00 to catch it at its freshest and most fragrant.',
        icon: 'clock',
      },
    ],
    partnerPerk: {
      partnerName: 'Chustiy Chaikhana',
      badge: 'SAFAR EXCLUSIVE PARTNER PERK',
      offer: 'Free pot of Mountain Herbal Kok-Choy + fresh honey chak-chak dessert when presenting your Safar app to the server.',
      distance: 'On premise',
      actionText: 'Show Safar Digital Voucher',
    },
  },

  'registan-ensemble': {
    id: 'registan-ensemble',
    name: 'Registan Ensemble',
    uzbekName: 'Registon Maydoni',
    category: 'Timurid Crown Jewel & World Heritage',
    city: 'Samarkand, Uzbekistan',
    era: '15th–17th Century · Timurid Renaissance',
    yearBuilt: '1417–1660 AD',
    badge3D: true,
    rating: 5.0,
    reviewsCount: 6420,
    ticketUzs: '50,000 UZS',
    ticketUsd: '~$4.00 (All-day re-entry included)',
    openHours: '08:00 – 22:00 (3D Projection Show at 20:30)',
    walkDistance: 'Day 3 Itinerary',
    walkMinutes: 0,
    bestTime: '06:30 AM (Empty morning sunrise) & 20:30 (Majestic light show)',
    heroType: 'registan',
    samoStory: {
      title: 'Ulugh Beg’s Stars & The Gilded Dome Illusion',
      duration: '4:50',
      audioExcerpt:
        'Registan literally means "Sandy Place". You stand between three of the greatest intellectual monuments of human civilization: Ulugh Beg, Sher-Dor, and Tilya-Kori. Look inside the ceiling of Tilya-Kori: the dome appears to rise 30 meters into the cosmos, but that is a brilliant optical illusion! The ceiling is completely flat — Timurid artists used trompe-l’œil painted gold relief (kundal technique) with 5kg of pure gold leaf to create infinite celestial depth.',
      keyTakeaway: 'UNESCO World Heritage wonder with 3 monumental madrasahs and trompe-l’œil gold dome ceiling.',
    },
    architecturalHighlights: [
      {
        title: 'Ulugh Beg Madrasah (1420)',
        desc: 'Central Asia’s greatest university of mathematics and astronomy. The facade is patterned with 10-pointed star constellations.',
        tag: 'Astronomical Portal',
      },
      {
        title: 'Sher-Dor Madrasah (1636)',
        desc: 'Defies Islamic prohibitions on animal depiction: shows two mythical feline lions chasing white doe deer under the radiant human sun.',
        tag: 'Mythic Lions',
      },
      {
        title: 'Tilya-Kori "Gilded" Mosque (1660)',
        desc: 'Covered inside with lavish gold leaf and turquoise papier-mâché bas-relief, reflecting candle glow across the prayer hall.',
        tag: 'Gilded Kundal',
      },
    ],
    practicalTips: [
      {
        title: 'Night Show Re-entry',
        desc: 'Keep your daytime paper ticket safe! It allows you free re-admission for the dramatic 3D architectural projection mapping at 20:30.',
        icon: 'ticket',
      },
      {
        title: 'Minaret Ascent',
        desc: 'You can climb the northern minaret of Ulugh Beg madrasah with a local custodian. Note: stairs are spiraled, dark, and narrow.',
        icon: 'camera',
      },
      {
        title: 'Courtyard Craft Cells',
        desc: 'Former student cells inside the madrasahs now host master woodcarvers, calligraphy artists, and silk suzani embroiderers.',
        icon: 'dress',
      },
    ],
    partnerPerk: {
      partnerName: 'Registan Silk & Suzani Guild',
      badge: 'PARTNER PERK · SHER-DOR CELL #14',
      offer: 'Free live natural silk spinning demo + 10% discount on pomegranate-dyed Samarkand silk scarves.',
      distance: 'Inside Sher-Dor madrasah',
      actionText: 'View Guild Cell #14',
    },
  },

  'gure-amir': {
    id: 'gure-amir',
    name: 'Gur-e-Amir Mausoleum',
    uzbekName: "Go'ri Amir Maqbarasi",
    category: 'Timurid Imperial Crypt & Mausoleum',
    city: 'Samarkand, Uzbekistan',
    era: '1404 AD · Timurid Dynasty',
    yearBuilt: '1404 AD',
    badge3D: true,
    rating: 4.9,
    reviewsCount: 3100,
    ticketUzs: '40,000 UZS',
    ticketUsd: '~$3.20',
    openHours: '09:00 – 21:00 (Daily)',
    walkDistance: 'Day 3 Stop',
    walkMinutes: 10,
    bestTime: '18:00 – 20:00 (Blue hour illuminated azure fluting)',
    heroType: 'gure_amir',
    samoStory: {
      title: 'The Sarcophagus of Jade & The 1941 Inscription',
      duration: '3:30',
      audioExcerpt:
        'Beneath this 64-ribbed azure melon dome lies the final resting place of Amir Timur. His cenotaph is carved from a single monolithic slab of dark green Mongolian nephrite jade. When Soviet anthropologist Mikhail Gerasimov exhumed Timur’s skeleton on June 20, 1941, an ancient Persian inscription warned: "When I rise from the dead, the world shall tremble. Whosoever opens my tomb shall unleash an invader more terrible than I." Two days later, Nazi Germany invaded the Soviet Union in Operation Barbarossa.',
      keyTakeaway: 'The crown-jewel tomb of Amir Timur with a 64-ribbed turquoise melon dome and dark jade cenotaph.',
    },
    architecturalHighlights: [
      {
        title: '64-Fluted Melon Dome',
        desc: 'A double-shelled turquoise cupola elevated on a high cylindrical drum patterned with monumental Kufic calligraphy.',
        tag: 'Fluted Melon Cupola',
      },
      {
        title: 'Dark Green Nephrite Jade Tomb',
        desc: 'The largest single block of dark nephrite jade in history, brought to Samarkand by Ulugh Beg from Chinese Turkestan in 1425.',
        tag: 'Imperial Jade',
      },
      {
        title: 'Subterranean Vaulted Crypt',
        desc: 'The actual graves lie in a secret vaulted brick chamber 3 meters below the decorated upper marble hall.',
        tag: 'Secret Crypt',
      },
    ],
    practicalTips: [
      {
        title: 'Reverent Silence',
        desc: 'The interior is an active place of remembrance and prayer; visitors are kindly asked to whisper and turn phones to silent.',
        icon: 'clock',
      },
      {
        title: 'No Flash Inside',
        desc: 'Photography is allowed without flash. Tripods and selfie sticks are not permitted in the central tomb chamber.',
        icon: 'camera',
      },
      {
        title: 'Modest Dress',
        desc: 'Shoulders and knees must be covered. Loaner wraps are available at the outer portal gate.',
        icon: 'dress',
      },
    ],
    partnerPerk: {
      partnerName: 'Zeravshan Saffron & Spices',
      badge: 'PARTNER PERK · 80M FROM PORTAL',
      offer: 'Free tasting of certified local saffron honey tea + 15% discount on pure Samarkand saffron vials.',
      distance: '80 m west of portal',
      actionText: 'View Saffron Shop',
    },
  },
};

// Map helper to resolve IDs from routes or marker strings or backend UUIDs
export const getLandmarkById = (idOrTitle: string): LandmarkDetail | undefined => {
  if (LANDMARKS_DATA[idOrTitle]) {
    return LANDMARKS_DATA[idOrTitle];
  }
  const normalized = idOrTitle.toLowerCase().trim();

  // Match backend place UUIDs or names
  if (
    normalized === 'f9493148-800d-52b6-a25d-d2d4e895960b' ||
    normalized.includes('khast') ||
    normalized.includes('hazrat') ||
    normalized.includes('imam')
  ) {
    return LANDMARKS_DATA['khast-imam'];
  }

  if (
    normalized === 'aaf19680-7355-5522-bb99-bcc0260eb7c5' ||
    normalized.includes('chorsu') ||
    (normalized.includes('bazaar') && !normalized.includes('siyob'))
  ) {
    return LANDMARKS_DATA['chorsu-bazaar'];
  }

  if (
    normalized === '1270b905-7d5c-5dcb-843f-b0193ae3dbba' ||
    normalized.includes('registan') ||
    normalized.includes('registon')
  ) {
    return LANDMARKS_DATA['registan-ensemble'];
  }

  if (
    normalized === '4ed4c7b5-076e-5877-b49c-ca4eaf7abb2d' ||
    normalized.includes('bibi')
  ) {
    return {
      id: '4ed4c7b5-076e-5877-b49c-ca4eaf7abb2d',
      name: 'Bibi-Khanum Mosque',
      uzbekName: 'Bibi Xonim Masjidi',
      category: 'Monumental Mosque & Sacred Architecture',
      city: 'Samarkand, Uzbekistan',
      era: '14th–15th Century · Timurid Empire',
      yearBuilt: '1399–1404 AD',
      badge3D: true,
      rating: 4.8,
      reviewsCount: 1650,
      ticketUzs: '40,000 UZS',
      ticketUsd: '~$3.20 USD',
      openHours: '08:30 – 19:00 (Daily)',
      walkDistance: '150 m',
      walkMinutes: 2,
      bestTime: '09:00 – 11:00 (Morning light illuminates facade)',
      heroType: 'registan',
      samoStory: {
        title: 'The Great Mosque of Timur’s Beloved Queen',
        duration: '3:10',
        audioExcerpt:
          'Rising like a mountain at the edge of the old city, Bibi-Khanum Mosque was commissioned by Timur after his victorious campaign in India. Built with the labor of master stonemasons and 95 war elephants, its monumental portal rivaled the Milky Way itself.',
        keyTakeaway: 'One of the grandest mosques of the Islamic world, commissioned in 1399 by Timur.',
      },
      architecturalHighlights: [
        {
          title: 'Colossal Pishtaq (Entrance Portal)',
          desc: 'Over 35 meters tall with magnificent geometric azure tiles, restored to show Timurid monumental scale.',
          tag: 'Timurid Grandeur',
        },
        {
          title: 'Marble Quran Stand',
          desc: 'A massive carved marble lectern in the courtyard that once held the giant Othman Quran.',
          tag: 'Sacred Relic',
        },
      ],
      practicalTips: [
        {
          title: 'Modest Dress',
          desc: 'Shoulders and knees must be covered inside religious grounds.',
          icon: 'dress',
        },
        {
          title: 'Combine with Siyob Bazaar',
          desc: 'Located directly adjacent to the bustling Siyob Bazaar.',
          icon: 'shoes',
        },
      ],
    };
  }

  if (
    normalized === '5e6e2801-e2b7-5e7c-b502-49dabcae0167' ||
    normalized.includes('siyob')
  ) {
    return {
      id: '5e6e2801-e2b7-5e7c-b502-49dabcae0167',
      name: 'Siyob Bazaar',
      uzbekName: 'Siyob Bozori',
      category: 'Historic Silk Road Market',
      city: 'Samarkand, Uzbekistan',
      era: 'Centuries-old Trading Post',
      yearBuilt: 'Ancient',
      badge3D: false,
      rating: 4.7,
      reviewsCount: 2100,
      ticketUzs: 'Free Entry',
      ticketUsd: '$0.00',
      openHours: '06:00 – 19:00 (Tuesday–Sunday)',
      walkDistance: '50 m',
      walkMinutes: 1,
      bestTime: '08:00 – 11:00 (Freshest Samarkand bread and produce)',
      heroType: 'chorsu',
      samoStory: {
        title: 'The Golden Breads of Samarkand & Silk Road Spices',
        duration: '2:30',
        audioExcerpt:
          'Step into Siyob Bazaar and inhale the aromas of cumin, dried mountain barberries, and fresh baked non. The Samarkand bread baked here in clay tandoors is legendary across Central Asia.',
        keyTakeaway: 'The bustling culinary heart of Samarkand right beside Bibi-Khanum.',
      },
      architecturalHighlights: [
        {
          title: 'Tandoor Bread Pavilions',
          desc: 'Scores of bakers selling golden, glossy Samarkand non decorated with traditional patterns.',
          tag: 'Culinary Heritage',
        },
      ],
      practicalTips: [
        {
          title: 'Bring Cash (UZS)',
          desc: 'Most bazaar vendors prefer cash or local QR payments.',
          icon: 'cash',
        },
      ],
    };
  }

  if (
    normalized === '175c326a-6b9a-5c99-97b7-5f9256c1cbdb' ||
    normalized.includes('museum') ||
    normalized.includes('lore')
  ) {
    return {
      id: '175c326a-6b9a-5c99-97b7-5f9256c1cbdb',
      name: 'Samarkand Regional Museum of Local Lore',
      uzbekName: 'Samarqand O‘lkani O‘rganish Muzeyi',
      category: 'Regional History & Culture',
      city: 'Samarkand, Uzbekistan',
      era: 'Early 20th Century · Kalantarov House',
      yearBuilt: '1904 AD',
      badge3D: false,
      rating: 4.6,
      reviewsCount: 420,
      ticketUzs: '25,000 UZS',
      ticketUsd: '~$2.00 USD',
      openHours: '09:00 – 18:00 (Daily)',
      walkDistance: '600 m',
      walkMinutes: 8,
      bestTime: '11:00 – 14:00 (Indoor cool respite during midday sun)',
      heroType: 'khast_imam',
      samoStory: {
        title: 'Preserving Samarkand’s Multilingual Crossroads',
        duration: '2:15',
        audioExcerpt:
          'Housed in the splendid merchant residence of Abram Kalantarov, this museum captures the multi-ethnic fabric of 19th and early 20th century Samarkand, showcasing Jewish merchant rooms, Sogdian artifacts, and traditional textiles.',
        keyTakeaway: 'Rich historical artifacts inside a preserved merchant palace.',
      },
      architecturalHighlights: [
        {
          title: 'Ganch Carved Ceilings',
          desc: 'Elaborately painted carved alabaster plasterwork blending Russian Empire and oriental motifs.',
          tag: 'Decorative Art',
        },
      ],
      practicalTips: [
        {
          title: 'Quiet Observation',
          desc: 'Modest pace; photography permit may require a small surcharge.',
          icon: 'camera',
        },
      ],
    };
  }

  if (
    normalized === 'd4288643-c05d-5546-96e7-7cd031922a87' ||
    normalized.includes('besh') ||
    normalized.includes('qozon')
  ) {
    return {
      id: 'd4288643-c05d-5546-96e7-7cd031922a87',
      name: 'Besh Qozon (Central Asian Plov Center)',
      uzbekName: 'Besh Qozon Osh Markazi',
      category: 'Gastronomy & Plov Hall',
      city: 'Tashkent, Uzbekistan',
      era: 'Modern Uzbek Culinary Landmark',
      yearBuilt: '2010s',
      badge3D: false,
      rating: 4.9,
      reviewsCount: 3800,
      ticketUzs: 'Free Entry (Plov ~40,000 UZS)',
      ticketUsd: '~$3.20 per plate',
      openHours: '10:00 – 16:00 (Daily)',
      walkDistance: '400 m from TV Tower',
      walkMinutes: 5,
      bestTime: '11:30 – 12:45 (Peak freshness when giant cauldrons open)',
      heroType: 'chaikhana',
      samoStory: {
        title: 'The Great Giants: Five Cauldrons of Uzbek Plov',
        duration: '2:40',
        audioExcerpt:
          'Here under the open sky beside the Tashkent TV tower, giant cast-iron cauldrons holding three tons of rice simmer with yellow carrots, tender beef, lamb tail fat, quail eggs, and chickpeas. Every day thousands gather for the ultimate Uzbek ritual.',
        keyTakeaway: 'The undisputed cathedral of authentic Tashkent wedding plov.',
      },
      architecturalHighlights: [
        {
          title: 'Open Hearth Cauldron Stage',
          desc: 'Watch master oshpaz chefs wielding giant steel spoons over wood-fired qozons.',
          tag: 'Live Gastronomy',
        },
      ],
      practicalTips: [
        {
          title: 'Arrive Before 13:00',
          desc: 'The best wedding plov sells out fast by early afternoon.',
          icon: 'clock',
        },
      ],
    };
  }

  if (normalized.includes('timur') || normalized.includes('temur')) return LANDMARKS_DATA['amir-timur'];
  if (normalized.includes('chustiy') || normalized.includes('chaikhana') || normalized.includes('choyxona')) return LANDMARKS_DATA['chustiy-chaikhana'];
  if (normalized.includes('gur') || normalized.includes("go'r") || normalized.includes('mausoleum')) return LANDMARKS_DATA['gure-amir'];

  return undefined;
};
