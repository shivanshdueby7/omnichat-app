import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.omnichat.app',
  appName: 'OmniChat',
  webDir: 'dist',
  backgroundColor: '#3e2723',
  android: {
    backgroundColor: '#3e2723',
    allowMixedContent: false
  },
  server: {
    androidScheme: 'https',
    hostname: 'app.omnichat.local',
    errorPath: 'index.html'
  }
};

export default config;
