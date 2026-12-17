import { ConfigContext, ExpoConfig } from "expo/config";
import { IOSIcons } from "@expo/config-types";
import packageJson from "./package.json";
const APP_VARIANT = process.env.APP_VARIANT;
const APPLE_PAY_MERCHANT_ID = "merchant.de.democracy-deutschland.clientapp";
// Lokale Geräte-Builds, solange Merchant ID/Zertifikat fehlen (docs/DONATIONS.md): DISABLE_APPLE_PAY=true
const APPLE_PAY_ENABLED = process.env.DISABLE_APPLE_PAY !== "true";
// Bis Google den Production-Zugang freigibt (docs/DONATIONS.md): DISABLE_GOOGLE_PAY=true
const GOOGLE_PAY_ENABLED = process.env.DISABLE_GOOGLE_PAY !== "true";

const getBundleIdentifier = () => {
  if (APP_VARIANT === "internal") {
    return "de.democracy-deutschland.clientapp.internal";
  }
  return "de.democracy-deutschland.clientapp";
};

const getPackage = () => {
  if (APP_VARIANT === "internal") {
    return "de.democracydeutschland.app.internal";
  }
  return "de.democracydeutschland.app";
};

const getAppName = () => {
  if (APP_VARIANT === "internal") {
    return "DEMOCRACY (Internal)";
  }
  return "DEMOCRACY";
};

const getAppIcon = () => {
  if (APP_VARIANT === "internal") {
    return "./assets/icons/icon-internal.png";
  }
  return "./assets/icons/icon.png";
};

const getIosAppIcons = (): IOSIcons => {
  if (APP_VARIANT === "internal") {
    return {
      dark: "./assets/icons/internal/ios-dark.png",
      light: "./assets/icons/internal/ios-light.png",
      tinted: "./assets/icons/internal/ios-tinted.png",
    };
  }
  return {
    dark: "./assets/icons/production/ios-dark.png",
    light: "./assets/icons/production/ios-light.png",
    tinted: "./assets/icons/production/ios-tinted.png",
  };
};

const getGraphqlUrl = () => {
  if (APP_VARIANT === "internal") {
    return process.env.GRAPHQL_URL || "https://internal.api.democracy-app.de";
  }
  return process.env.GRAPHQL_URL || "https://api.democracy-app.de";
};

const getAssociatedDomains = () => {
  const domains = process.env.ASSOCIATED_DOMAINS;
  if (domains) {
    return domains.split(",");
  }
  return ["internal.democracy-app.de"];
};

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: getAppName(),
  slug: "DEMOCRACY",
  scheme: "democracy",
  version: packageJson.version,
  orientation: "portrait",
  icon: getAppIcon(),
  userInterfaceStyle: "light",
  newArchEnabled: false,
  splash: {
    image: "./assets/bootsplash_logo.png",
    resizeMode: "contain",
    backgroundColor: "#4494d3",
    imageWidth: 200,
    dark: {
      image: "./assets/bootsplash_logo.png",
      resizeMode: "re",
      backgroundColor: "#4494d3",
      imageWidth: 200,
    },
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: getBundleIdentifier(),
    // Nur für lokale Geräte-Builds (expo run:ios --device); CI signiert über fastlane match.
    ...(process.env.APPLE_TEAM_ID ? { appleTeamId: process.env.APPLE_TEAM_ID } : {}),
    entitlements: {
      "aps-environment": process.env.CI ? "production" : "development",
    },
    icon: getIosAppIcons(),
    infoPlist: {
      UIDesignRequiresCompatibility: true,
      // Die App ist deutschsprachig. Ohne diese Angabe zeigen native SDKs (z. B. das Stripe-
      // Zahlungsfenster) und iOS-Systemdialoge der App ihre englischen Texte.
      CFBundleDevelopmentRegion: "de",
      CFBundleLocalizations: ["de"],
      ...(process.env.CI
        ? {}
        : {
            NSAppTransportSecurity: {
              NSAllowsArbitraryLoads: false,
              // Entwicklung: HTTP zu Geräten im lokalen Netz (z. B. lokaler Spenden-Testserver)
              NSAllowsLocalNetworking: true,
              NSExceptionDomains: {
                localhost: {
                  NSExceptionAllowsInsecureHTTPLoads: true,
                },
                "democracy-api.local.democracy-app.de": {
                  NSIncludesSubdomains: true,
                  NSExceptionAllowsInsecureHTTPLoads: true,
                },
              },
            },
          }),
    },
  },
  android: {
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundImage: "./assets/adaptive-icon-background.png",
    },
    package: getPackage(),
    googleServicesFile: "./google-services.json",
  },
  plugins: [
    "expo-router",
    [
      "expo-build-properties",
      {
        ios: {
          deploymentTarget: "15.5",
        },
        android: {
          compileSdkVersion: 35,
          targetSdkVersion: 35,
          minSdkVersion: 24,
        },
      },
    ],
    // Xcode 27: Pod-Mindestversion ≥ 15.0 und fmt mit C++17 (siehe plugins/withXcodePodsCompatibility.js)
    ["./plugins/withXcodePodsCompatibility", { deploymentTarget: "15.5" }],
    // iOS 27: UIScene-Lifecycle, sonst startet die App nicht (siehe plugins/withSceneLifecycle.js)
    "./plugins/withSceneLifecycle",
    [
      "expo-notifications",
      {
        enableBackgroundRemoteNotifications: true,
      },
    ],
    [
      // In-App-Spenden (docs/DONATIONS.md): Apple-Pay-Entitlement und Google-Pay-Meta-Data.
      // Die Merchant ID gilt für production und internal (gleiches Apple-Team).
      "@stripe/stripe-react-native",
      {
        merchantIdentifier: APPLE_PAY_ENABLED ? APPLE_PAY_MERCHANT_ID : [],
        enableGooglePay: GOOGLE_PAY_ENABLED,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    graphqlUrl: getGraphqlUrl(),
    appVariant: APP_VARIANT || "internal",
    // Leerer String statt null: Expo serialisiert null in `extra` als {}
    applePayMerchantId: APPLE_PAY_ENABLED ? APPLE_PAY_MERCHANT_ID : "",
    googlePayEnabled: GOOGLE_PAY_ENABLED,
    // Optional: Spenden-API getrennt von GraphQL (lokaler Testserver), sonst `${graphqlUrl}/donations/v1`
    donationsApiUrl: process.env.DONATIONS_API_URL || "",
    // Optional: Finanzierungsstand von einem Testserver statt von der Website (Maestro-Flows)
    donationStatusUrl: process.env.DONATION_STATUS_URL || "",
    associatedDomains: getAssociatedDomains(),
    storeReviewUrl: {
      ios: "https://apps.apple.com/de/app/democracy/id1341311162",
      android:
        "https://play.google.com/store/apps/details?id=de.democracydeutschland.app&hl=de&pli=1",
    },
  },
});
