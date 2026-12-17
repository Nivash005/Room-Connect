# ConnectRoom Android Application (Capacitor)

## 1. Prerequisites
- **Android Studio** (Ladybug or newer) with Android SDK Platform 34+
- **Java JDK 17** (recommended for AGP 8+) or JDK 11+
- **Built web bundle**: `npm run build --workspace=@connectroom/web`

## 2. Initialize & Sync Android Project
From `apps/web`:
```bash
npx cap add android
npm run cap:sync
```

## 3. Configure Native Android Permissions
In `apps/web/android/app/src/main/AndroidManifest.xml`, ensure these permissions are present:
```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
```

And in `MainActivity.java`, grant WebView media permissions for WebRTC (`onPermissionRequest`) so LiveKit camera/microphone work inside the Capacitor WebView.

## 4. Build Debug APK
```bash
cd apps/web/android
./gradlew assembleDebug
# Output: apps/web/android/app/build/outputs/apk/debug/app-debug.apk
```

## 5. Build Signed Release APK
1. Generate a signing keystore (do NOT commit this file):
   ```bash
   keytool -genkey -v -keystore connectroom-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias connectroom
   ```
2. Create `apps/web/android/key.properties` (git-ignored):
   ```properties
   storePassword=YOUR_STORE_PASSWORD
   keyPassword=YOUR_KEY_PASSWORD
   keyAlias=connectroom
   storeFile=../../connectroom-release.jks
   ```
3. Build release APK:
   ```bash
   cd apps/web/android
   ./gradlew assembleRelease
   # Output: apps/web/android/app/build/outputs/apk/release/app-release.apk
   ```

## 6. Install via ADB
```bash
adb install apps/web/android/app/build/outputs/apk/release/app-release.apk
```
