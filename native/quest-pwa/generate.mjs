// Erzeugt das Android-Projekt der Quest-App (Trusted Web Activity) aus dem Web-App-Manifest
// auf GitHub Pages — dasselbe wie `bubblewrap init --metaquest`, nur ohne Rückfragen.
// Aufgerufen von build.sh: node generate.mjs <Zielordner> <bubblewrap-core-Pfad>
import { createRequire } from 'node:module';
import path from 'node:path';

const [target, corePath] = process.argv.slice(2);
const require = createRequire(path.join(corePath, 'package.json'));
const { TwaManifest, TwaGenerator, ConsoleLog } = require(corePath);

const MANIFEST =
  process.env.PWA_MANIFEST ?? 'https://baumgartner-games.github.io/vr/manifest.webmanifest';
const twa = await TwaManifest.fromWebManifest(MANIFEST);
twa.packageId = process.env.PWA_PACKAGE ?? 'de.baumgartner.vr.app';
twa.name = 'Baumgartner VR';
twa.launcherName = 'BG VR';
twa.isMetaQuest = true;
twa.minSdkVersion = 23;
// 2D: startet als Fenster wie die Seite im Browser, VR per Knopf (oder bgvr.enterVR()).
// „immersive" verlangte, dass die Seite gleich beim Laden requestSession ruft.
twa.horizonOSAppMode = process.env.PWA_MODE ?? '2D';
twa.features = { ...twa.features, horizonPlatformSDK: { enabled: true } };
twa.appVersionCode = Number(process.env.PWA_VERSION_CODE ?? 1);
twa.appVersionName = process.env.PWA_VERSION_NAME ?? '1';
twa.signingKey = {
  path: path.join(process.env.HOME, '.android/debug.keystore'),
  alias: 'androiddebugkey',
};
const err = twa.validate();
if (err) throw new Error(err);
await twa.saveToFile(path.join(target, 'twa-manifest.json'));
await new TwaGenerator().createTwaProject(target, twa, new ConsoleLog('pwa'));
console.log('Projekt erzeugt:', target, twa.packageId, twa.startUrl, twa.horizonOSAppMode);
