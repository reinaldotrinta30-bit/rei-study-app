import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.studyking.app',
  appName: 'StudyKing-app',
  webDir: 'out',
  plugins: {
    StatusBar: {
      overlaysWebView: true
    }
  }
};

export default config;