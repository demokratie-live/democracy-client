// Expo-Config-Plugin: UIScene-Lifecycle für iOS 27.
//
// Apps, die mit dem iOS-27-SDK gebaut sind, starten ohne Scene-Lifecycle nicht mehr
// (TN3187). React Native 0.76 / Expo 52 erzeugen noch ein reines AppDelegate-Setup.
// Dieses Plugin ergänzt:
//   1. UIApplicationSceneManifest in der Info.plist (eine Scene, kein Multi-Window),
//   2. einen SceneDelegate in AppDelegate.mm, der das React-Native-Fenster an die
//      UIWindowScene hängt und URLs, Universal Links und Lifecycle-Events an den
//      AppDelegate weiterreicht – dort bleiben RCTLinkingManager und Expo-Subscriber zuständig.
//
// Als Config-Plugin bleibt die Anpassung bei jedem `expo prebuild` erhalten (CNG).
// Entfällt, sobald Expo die Scene-Unterstützung selbst mitbringt.
const { withAppDelegate, withInfoPlist } = require("expo/config-plugins");

const MARKER_BASE = "// @democracy/scene-lifecycle";
const MARKER = `${MARKER_BASE} v2`;
const LAUNCH_OPTIONS = "DEMSceneLaunchOptions";

// Workaround für Expo SDK < 58; ab SDK 58 erzeugt prebuild selbst einen SceneDelegate. Bei einem
// Expo-Update über MAX_EXPO_SDK bricht prebuild hier bewusst ab, damit das Plugin geprüft und
// entfernt wird (samt Eintrag in app.config.ts).
const MAX_EXPO_SDK = 57;

function assertExpoSdk(maxSdk) {
  const major = Number(require("expo/package.json").version.split(".")[0]);
  if (major > maxSdk) {
    throw new Error(
      `withSceneLifecycle: Workaround für Expo SDK ≤ ${maxSdk}, installiert ist SDK ${major}. ` +
        "Expo bringt den UIScene-Lifecycle selbst mit; Plugin und Eintrag in app.config.ts entfernen.",
    );
  }
}

const SCENE_DELEGATE = `
${MARKER}
#import <React/RCTConstants.h>

@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation SceneDelegate

- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }
  UIApplication *application = UIApplication.sharedApplication;
  AppDelegate *appDelegate = (AppDelegate *)application.delegate;
  NSURL *url = connectionOptions.URLContexts.anyObject.URL;

  // Fenster existiert schon: Debug-Build (expo-dev-launcher braucht das Fenster bereits in
  // didFinishLaunching) oder erneutes Verbinden der Scene. Dann nur an die Scene hängen und
  // Links wie bei laufender App weiterreichen.
  if (appDelegate.window.rootViewController != nil) {
    self.window = appDelegate.window;
    self.window.windowScene = (UIWindowScene *)scene;
    [self.window makeKeyAndVisible];
    if (url) {
      [appDelegate application:application openURL:url options:@{}];
    }
    for (NSUserActivity *activity in connectionOptions.userActivities) {
      [self scene:scene continueUserActivity:activity];
    }
    return;
  }

  // Unter Scenes fehlen Kaltstart-URLs in den launchOptions. Für Linking.getInitialURL()
  // werden sie hier nachgebildet und an die Bridge übergeben.
  NSMutableDictionary *launchOptions = [${LAUNCH_OPTIONS} mutableCopy] ?: [NSMutableDictionary new];
  if (url) {
    launchOptions[UIApplicationLaunchOptionsURLKey] = url;
  }
  for (NSUserActivity *activity in connectionOptions.userActivities) {
    if ([activity.activityType isEqualToString:NSUserActivityTypeBrowsingWeb]) {
      launchOptions[UIApplicationLaunchOptionsUserActivityDictionaryKey] = @{
        UIApplicationLaunchOptionsUserActivityTypeKey : activity.activityType,
        @"UIApplicationLaunchOptionsUserActivityKey" : activity,
      };
      break;
    }
  }

  UIView *rootView = [appDelegate.rootViewFactory viewWithModuleName:appDelegate.moduleName
                                                   initialProperties:appDelegate.initialProps
                                                       launchOptions:launchOptions];
  UIViewController *rootViewController = [appDelegate createRootViewController];
  [appDelegate setRootView:rootView toRootViewController:rootViewController];

  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
  self.window.rootViewController = rootViewController;
  appDelegate.window = self.window;
  [self.window makeKeyAndVisible];

  // Wie ohne Scenes zusätzlich an den AppDelegate (Expo-Subscriber, z. B. expo-linking).
  // RN hört zu diesem Zeitpunkt noch nicht zu, Linking.getInitialURL() kommt aus den launchOptions.
  if (url) {
    [appDelegate application:application openURL:url options:@{}];
  }
  for (NSUserActivity *activity in connectionOptions.userActivities) {
    [self scene:scene continueUserActivity:activity];
  }
}

- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  UIApplication *application = UIApplication.sharedApplication;
  for (UIOpenURLContext *context in URLContexts) {
    NSMutableDictionary *options = [NSMutableDictionary new];
    if (context.options.sourceApplication) {
      options[UIApplicationOpenURLOptionsSourceApplicationKey] = context.options.sourceApplication;
    }
    if (context.options.annotation) {
      options[UIApplicationOpenURLOptionsAnnotationKey] = context.options.annotation;
    }
    options[UIApplicationOpenURLOptionsOpenInPlaceKey] = @(context.options.openInPlace);
    [application.delegate application:application openURL:context.URL options:options];
  }
}

- (void)scene:(UIScene *)scene continueUserActivity:(NSUserActivity *)userActivity
{
  UIApplication *application = UIApplication.sharedApplication;
  [application.delegate application:application
               continueUserActivity:userActivity
                 restorationHandler:^(NSArray<id<UIUserActivityRestoring>> *_Nullable restorableObjects){
                 }];
}

// Hält Dimensions bei Split View und Stage Manager aktuell (vorher über RCTAppDelegate).
- (void)windowScene:(UIWindowScene *)windowScene
    didUpdateCoordinateSpace:(id<UICoordinateSpace>)previousCoordinateSpace
        interfaceOrientation:(UIInterfaceOrientation)previousInterfaceOrientation
             traitCollection:(UITraitCollection *)previousTraitCollection
{
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTWindowFrameDidChangeNotification object:self];
}

// Unter Scenes ruft UIKit die App-Lifecycle-Methoden des AppDelegate nicht mehr auf.
- (void)sceneDidBecomeActive:(UIScene *)scene
{
  [UIApplication.sharedApplication.delegate applicationDidBecomeActive:UIApplication.sharedApplication];
}

- (void)sceneWillResignActive:(UIScene *)scene
{
  [UIApplication.sharedApplication.delegate applicationWillResignActive:UIApplication.sharedApplication];
}

- (void)sceneWillEnterForeground:(UIScene *)scene
{
  [UIApplication.sharedApplication.delegate applicationWillEnterForeground:UIApplication.sharedApplication];
}

- (void)sceneDidEnterBackground:(UIScene *)scene
{
  [UIApplication.sharedApplication.delegate applicationDidEnterBackground:UIApplication.sharedApplication];
}

@end
`;

const SUPER_LAUNCH = "  return [super application:application didFinishLaunchingWithOptions:launchOptions];";

function withSceneManifest(config) {
  return withInfoPlist(config, (cfg) => {
    // Nur beim prebuild prüfen, damit expo start/install/doctor beim Upgrade weiter laufen.
    assertExpoSdk(MAX_EXPO_SDK);
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "SceneDelegate",
          },
        ],
      },
    };
    return cfg;
  });
}

function withSceneDelegate(config) {
  return withAppDelegate(config, (cfg) => {
    const { language, contents } = cfg.modResults;
    if (language !== "objcpp" && language !== "objc") {
      throw new Error(`withSceneLifecycle: AppDelegate in ${language} wird nicht unterstützt`);
    }
    if (contents.includes(MARKER)) return cfg;
    if (contents.includes(MARKER_BASE)) {
      throw new Error("withSceneLifecycle: ios/ enthält eine ältere Fassung, bitte `expo prebuild --clean`");
    }
    if (!contents.includes(SUPER_LAUNCH)) {
      throw new Error("withSceneLifecycle: Aufruf von [super application:didFinishLaunchingWithOptions:] nicht gefunden");
    }
    cfg.modResults.contents =
      contents.replace(
        SUPER_LAUNCH,
        "  // Release: Das Fenster legt der SceneDelegate an (UIScene-Lifecycle).\n" +
          "  // Debug: expo-dev-launcher braucht es schon hier, der SceneDelegate hängt es nur an.\n" +
          "#if !DEBUG\n" +
          "  self.automaticallyLoadReactNativeWindow = NO;\n" +
          "#endif\n\n" +
          `  ${LAUNCH_OPTIONS} = launchOptions;\n\n` +
          SUPER_LAUNCH,
      ).replace("@implementation AppDelegate", `static NSDictionary *${LAUNCH_OPTIONS} = nil;\n\n@implementation AppDelegate`) +
      SCENE_DELEGATE;
    return cfg;
  });
}

module.exports = function withSceneLifecycle(config) {
  return withSceneDelegate(withSceneManifest(config));
};
