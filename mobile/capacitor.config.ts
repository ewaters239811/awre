import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "io.clearpth.app",
  appName: "ClearPth",
  webDir: "dist",
  ios: { contentInset: "never", backgroundColor: "#0a0b09" },
  plugins: {
    CapacitorHttp: { enabled: true },
    LocalNotifications: { presentationOptions: ["banner", "sound"] },
  },
};

export default config;
