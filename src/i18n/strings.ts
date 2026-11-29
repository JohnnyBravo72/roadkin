// All user-facing text for the app shell, shaped like the future src/i18n/en.json.
// TODO(M0 task 4): move into i18next (src/i18n/{en,lv}.json) and read it with t('…').
export const strings = {
  app: {
    name: 'RoadKin',
    // The wordmark: "Kin" is drawn in orange.
    brandRoad: 'Road',
    brandKin: 'Kin',
    titleSuffix: ' · RoadKin',
  },
  nav: {
    label: 'Main',
    home: 'Home',
    quest: 'Quest',
    rideOut: 'Ride out',
    map: 'Map',
    adventure: 'Adventure',
    back: 'Back',
  },
  sos: {
    button: 'SOS',
    buttonLabel: 'SOS, get help',
    sheetLabel: 'SOS',
    eyebrow: 'Get help',
    title: 'SOS',
    placeholder:
      'Hold-to-send SOS, which alerts your trusted contacts and verified riders nearby, arrives in M5. For now this button does not alert anyone.',
    call112: 'Call 112',
    noteStrong: 'Life in danger? Call 112 directly.',
    note: 'RoadKin adds help from riders and garages. It never replaces emergency services.',
  },
  sheet: {
    close: 'Close',
  },
  screens: {
    home: {
      title: 'Home',
      eyebrow: 'Placeholder · M2',
      body: 'Ride-outs near you, your next quest and the riding window for today.',
      weather: 'Riding weather',
      weatherHint: 'Regional forecast',
      garage: 'Your garage',
      garageHint: 'Profile, bike and settings',
      toastButton: 'Show a toast',
      toastMessage: 'Toasts appear here for 2.4 seconds.',
    },
    quest: {
      title: 'Quest',
      eyebrow: 'Placeholder · M4',
      body: 'GPS-verified quests and friendly Kin challenges.',
    },
    rideOut: {
      title: 'Ride out',
      eyebrow: 'Placeholder · M2',
      body: 'Post a ride-out with a destination and departure time so others can join.',
    },
    map: {
      title: 'Map',
      eyebrow: 'Placeholder · M3',
      body: 'Rider-friendly stops, garages and road reports from other riders.',
    },
    adventure: {
      title: 'Adventure',
      eyebrow: 'Placeholder · R2',
      body: 'Plan a longer ride or a multi-day tour across borders.',
    },
    weather: {
      title: 'Weather',
      eyebrow: 'Placeholder · M7',
      body: 'Regional riding weather, so every free day can be a good ride.',
    },
    garage: {
      title: 'Garage',
      eyebrow: 'Placeholder · M1',
      body: 'Your rider profile, bike, privacy settings and trusted contacts.',
      signOut: 'Sign out',
    },
    signIn: {
      title: 'Sign in',
      eyebrow: 'Made for riders',
      heroLine1: 'Find your road.',
      heroLine2: 'Find your',
      heroAccent: 'kin.',
      body: "Post where you're riding and when you leave. See who's heading out nearby and join them.",
      continue: 'Continue',
      fine: 'Accounts arrive in M1. For now, Continue opens the app.',
    },
  },
} as const
