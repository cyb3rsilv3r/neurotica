import type { CapacitorConfig } from '@capacitor/cli';

// The Android app is a native shell around the live site, so every fix
// pushed to the website shows up in the app straight away (the service
// worker keeps it working offline). Native parts (notifications, alarms,
// later app blocking) need a new APK.
const config: CapacitorConfig = {
  appId: 'app.neurotica.planner',
  appName: 'Neurotica',
  webDir: 'dist',
  server: { url: 'https://neurotica.vercel.app', cleartext: false, androidScheme: 'https' },
  plugins: {
    LocalNotifications: { iconColor: '#8C223A' },
  },
};
export default config;
