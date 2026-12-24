const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
} = require('expo/config-plugins');

const STRIPPED_MAIN_PERMISSIONS = [
  'android.permission.USE_BIOMETRIC',
  'android.permission.USE_FINGERPRINT',
];

const STRIPPED_RELEASE_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.SYSTEM_ALERT_WINDOW',
];

const STRIPPED_SERVICES = [
  {
    name: 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery',
    exported: 'false',
  },
  {
    name: 'com.google.android.datatransport.runtime.scheduling.jobscheduling.JobInfoSchedulerService',
    exported: 'false',
    permission: 'android.permission.BIND_JOB_SERVICE',
  },
];

const STRIPPED_RECEIVERS = [
  {
    name: 'com.google.android.datatransport.runtime.scheduling.jobscheduling.AlarmManagerSchedulerBroadcastReceiver',
    exported: 'false',
  },
];

const RELEASE_MANIFEST_XML = `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">
${STRIPPED_RELEASE_PERMISSIONS.map(
  (name) => `  <uses-permission android:name="${name}" tools:node="remove" />`,
).join('\n')}
</manifest>
`;

const DEPENDENCIES_INFO_BLOCK = `    dependenciesInfo {
        // Disable encrypted Google dependency metadata blob (IzzyOnDroid / F-Droid)
        includeInApk = false
        includeInBundle = false
    }
`;

function ensureEntryByName(list, entryName, attrs) {
  const existing = list.find((item) => item.$?.['android:name'] === entryName);
  if (existing) {
    existing.$ = { ...existing.$, ...attrs, 'tools:node': 'remove' };
    return;
  }
  list.push({
    $: {
      'android:name': entryName,
      ...attrs,
      'tools:node': 'remove',
    },
  });
}

function withHardenedPrivacy(config) {
  // 1. Main manifest: strip Google DataTransport upload components + unused biometric perms
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';

    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const perm of STRIPPED_MAIN_PERMISSIONS) {
      ensureEntryByName(manifest['uses-permission'], perm, {});
    }

    const app = manifest.application?.[0];
    if (app) {
      app.service = app.service || [];
      for (const svc of STRIPPED_SERVICES) {
        const attrs = { 'android:exported': svc.exported };
        if (svc.permission) attrs['android:permission'] = svc.permission;
        ensureEntryByName(app.service, svc.name, attrs);
      }

      app.receiver = app.receiver || [];
      for (const rcv of STRIPPED_RECEIVERS) {
        ensureEntryByName(app.receiver, rcv.name, { 'android:exported': rcv.exported });
      }
    }

    return mod;
  });

  // 2. Release-only manifest: physically strip network & overlay perms while keeping
  //    INTERNET intact in debug builds so Metro / dev-client continue working.
  config = withDangerousMod(config, [
    'android',
    (mod) => {
      const releaseDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app',
        'src',
        'release',
      );
      fs.mkdirSync(releaseDir, { recursive: true });
      fs.writeFileSync(path.join(releaseDir, 'AndroidManifest.xml'), RELEASE_MANIFEST_XML);
      return mod;
    },
  ]);

  // 3. Gradle: disable Google-encrypted Dependency Info signing block (0x504B4453)
  config = withAppBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes('dependenciesInfo')) {
      mod.modResults.contents = contents.replace(
        /^android\s*\{/m,
        `android {\n${DEPENDENCIES_INFO_BLOCK}`,
      );
    }
    return mod;
  });

  return config;
}

module.exports = withHardenedPrivacy;
