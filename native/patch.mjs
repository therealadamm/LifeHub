// Adds LifeHub's own Android code to the project that `npx cap add android` creates.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';

const main = 'android/app/src/main';
cpSync('native/java', `${main}/java/com/therealadamm/lifehub`, { recursive: true });
cpSync('native/res', `${main}/res`, { recursive: true });

const edit = (file, pairs) => {
  let s = readFileSync(file, 'utf8');
  for (const [from, to] of pairs) {
    if (!s.includes(from)) throw new Error(`${file} changed: can't find ${from}`);
    s = s.replace(from, () => to);
  }
  writeFileSync(file, s);
};
edit(`${main}/AndroidManifest.xml`, [
  ['</application>', `    <receiver android:name=".LifeWidget" android:exported="false" android:label="LifeHub tonight">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/life_widget_info" />
        </receiver>
    </application>

    <queries><intent><action android:name="android.speech.RecognitionService" /></intent></queries>`],
  ['<uses-permission android:name="android.permission.INTERNET" />', `<uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.USE_BIOMETRIC" />
    <uses-permission android:name="android.permission.USE_EXACT_ALARM" />`],
]);
// Dark window behind the page, so there is no white flash while the app opens.
edit(`${main}/res/values/styles.xml`, [
  ['<item name="android:background">@null</item>', '<item name="android:background">@null</item>\n        <item name="android:windowBackground">#17100A</item>'],
  ['<item name="android:background">@drawable/splash</item>', '<item name="windowSplashScreenBackground">#17100A</item>\n        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>'],
]);
