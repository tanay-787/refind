const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_SIGNING_CONFIG = `        release {
            if (System.getenv('ANDROID_KEYSTORE_PATH')) {
                storeFile file(System.getenv('ANDROID_KEYSTORE_PATH'))
                storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
                keyAlias System.getenv('ANDROID_KEY_ALIAS')
                keyPassword System.getenv('ANDROID_KEY_PASSWORD')
            }
        }
`;

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    // 1. Add env-driven release signingConfig block if not already present.
    if (!contents.includes("System.getenv('ANDROID_KEYSTORE_PATH')")) {
      contents = contents.replace(
        /(signingConfigs\s*\{[\s\S]*?debug\s*\{[^}]*\})/,
        `$1\n${RELEASE_SIGNING_CONFIG}`,
      );

      // 2. Use release signingConfig when ANDROID_KEYSTORE_PATH is set,
      //    falling back to debug for local test builds.
      contents = contents.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
        "$1signingConfig System.getenv('ANDROID_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug",
      );
    }

    mod.modResults.contents = contents;
    return mod;
  });
}

module.exports = withReleaseSigning;
