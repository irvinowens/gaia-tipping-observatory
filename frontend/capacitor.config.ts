// Capacitor configuration for packaging GAIA Observatory as native iOS & Android apps
// Run: npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
//      npm run build && npx cap sync
const config = {
  appId: 'org.gaiaobservatory.tippingmonitor',
  appName: 'GAIA Observatory',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_gaia',
      iconColor: '#38bdf8',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
