# Golu AI — Customizable Companion, Personal Assistant & Android Device Control

A full-stack AI companion, Jarvis-style personal assistant, Gemini Live voice studio, AI coding agent, cloud-synced workspace, and companion native Android Kotlin/Gradle project (`android/`).

## Features

- **Custom Assistant Name & Identity**: Default name is **`Golu`** (`Golu AI`). Change the assistant name, nickname (default: `Jaan`), avatar, personality mode, greeting style, language (English, Hindi, Hinglish), theme, accent color, and glow intensity in **Settings → Profile & Assistant**. All changes persist in Firestore across refreshes and logins.
- **Full Streaming AI Chat**: SSE streaming responses, Markdown + syntax highlighting, image & document attachments, voice dictation, TTS playback (Gemini, ElevenLabs, or Browser TTS), stop/regenerate/copy/edit/delete messages, grounded Web Search citations, and conversation search/history.
- **Gemini Live Voice Mode**: Real-time WebSocket bridge (`/api/live`) to `gemini-4-live` with 16kHz PCM microphone capture, 24kHz gapless playback, live waveform visualization, input/output transcripts, mute, and interruption support.
- **AI Coding Agent & Isolated Sandbox**: File explorer, code editor, AI planner & multi-file updater, live sandboxed HTML preview, isolated Node VM JavaScript execution (no filesystem or shell access), and real ZIP export (`golu-project.zip`).
- **Multi-Provider & Services Manager**: Server-proxied adapters for Gemini, OpenAI, Anthropic, Custom OpenAI-Compatible APIs, ElevenLabs, and 14 individually configurable services with live connection tests.
- **Native Android Device Control (`android/`)**: Real Kotlin + Gradle Android APK project exposing `window.GoluNativeBridge` (trusted-origin gated!) for:
  - Launching allowlisted apps (YouTube, Gmail, Google, Maps, WhatsApp, Telegram, Instagram, Calendar, Calculator, Camera)
  - Flashlight / torch toggle (`CameraManager`)
  - Media / ring / alarm volume control (`AudioManager`)
  - Opening device settings (Wi-Fi, Bluetooth, Display, Sound, Battery)
  - Battery, charging, network, volume, and Android version status
  - Setting alarms, sharing text, opening dialer (`ACTION_DIAL`), and real Android notifications
- **Cloud Workspace**: Persistent Memory, Projects, Tasks & Reminders, Files & Image Analysis, Web Search History, Notifications, and Activity Audit Logs.

## Build the Golu AI Android APK

Because this web environment does not include the Android SDK/Gradle binaries, the complete native Android project is included in `android/` (and downloadable right inside **Apps & Actions → Download Android Project (.zip)**).

### Option A: Automatic APK Build via GitHub Actions (No Android Studio needed)
1. Push this repository to GitHub.
2. Open the **Actions** tab → **Build Golu AI Android APK** → **Run workflow**.
3. (Optional) Set repository variable `GOLU_APP_URL` to your deployed app URL (defaults to the app's hosted HTTPS URL).
4. Download the generated **`GOLU-AI-debug-apk`** artifact and install the `.apk` on your Android phone.

### Option B: Build Locally with Android Studio or Gradle
1. Open the `android/` folder in **Android Studio** (or install JDK 17 + Android SDK 35).
2. To point the APK to a custom server URL, pass `-PGOLU_APP_URL="https://your-domain.com"`.
3. Run:
   ```bash
   cd android
   gradle assembleDebug
   ```
4. Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`.

### Security Model of the Android Bridge
- `window.GoluNativeBridge` only accepts calls when the active `WebView` URL matches the exact HTTPS host configured in `BuildConfig.APP_URL`.
- Only `http://` and `https://` URLs are permitted for `OPEN_URL`.
- `OPEN_APP` enforces an explicit package allowlist matching `<queries>` in `AndroidManifest.xml` (no `QUERY_ALL_PACKAGES`).
- `OPEN_DIALER` opens the dialer (`ACTION_DIAL`) instead of placing silent calls.
- No arbitrary shell execution or `allowFileAccess` is enabled.

## Web Development & Production Build

```bash
npm install
cp .env.example .env   # Configure GEMINI_API_KEY and optional provider secrets
npm run dev            # Express + WebSocket + Vite middleware on port 3000
npm run lint           # Type check
npm run build          # Build client + server bundles
npm start              # Production server
```
