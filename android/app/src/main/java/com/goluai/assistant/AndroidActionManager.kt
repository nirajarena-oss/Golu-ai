package com.goluai.assistant

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.provider.AlarmClock
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Hardened native device-control bridge exposed to the trusted GOLU AI web origin
 * as window.GoluNativeBridge (and window.YesminNativeBridge for compatibility).
 */
class AndroidActionManager(
    private val context: Context,
    private val isTrustedOrigin: () -> Boolean
) {
    private var torchEnabled = false

    companion object {
        private const val CHANNEL_ID = "golu_ai_alerts"
        private val ALLOWED_PACKAGES = setOf(
            "com.google.android.youtube",
            "com.google.android.gm",
            "com.android.chrome",
            "com.google.android.apps.maps",
            "com.whatsapp",
            "org.telegram.messenger",
            "com.instagram.android",
            "com.google.android.calendar",
            "com.google.android.calculator",
            "com.android.camera"
        )
    }

    init {
        ensureNotificationChannel()
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "GOLU AI Reminders",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Assistant notifications and reminders from GOLU AI"
            }
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    @JavascriptInterface
    fun getDeviceStatus(): String {
        if (!isTrustedOrigin()) {
            return JSONObject().put("error", "Untrusted origin").toString()
        }

        val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val batteryPercent = if (level >= 0 && scale > 0) (level * 100) / scale else -1
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL

        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork
        val caps = if (network != null) cm.getNetworkCapabilities(network) else null
        val networkConnected = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true

        val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val curVol = am.getStreamVolume(AudioManager.STREAM_MUSIC)
        val mediaVolumePercent = (curVol * 100) / maxVol

        return JSONObject()
            .put("platform", "android")
            .put("batteryPercent", batteryPercent)
            .put("isCharging", isCharging)
            .put("networkConnected", networkConnected)
            .put("torchOn", torchEnabled)
            .put("mediaVolumePercent", mediaVolumePercent)
            .put("androidVersion", Build.VERSION.RELEASE ?: "Unknown")
            .toString()
    }

    @JavascriptInterface
    fun executeAction(payloadJson: String): String {
        if (!isTrustedOrigin()) {
            return "Blocked: action requested from an untrusted origin."
        }
        return try {
            val payload = JSONObject(payloadJson)
            val type = payload.optString("type", "")
            val label = payload.optString("label", type)

            when (type) {
                "OPEN_URL" -> openUrl(payload.optString("url", ""), label)
                "OPEN_APP" -> openApp(payload.optString("androidPackage", ""), label)
                "SEARCH_WEB" -> searchWeb(payload.optString("query", ""))
                "OPEN_DEVICE_SETTING" -> openSetting(payload.optString("setting", "settings"))
                "TOGGLE_TORCH" -> toggleTorch(payload.optBoolean("enabled", !torchEnabled))
                "SET_VOLUME" -> setVolume(
                    payload.optString("stream", "media"),
                    payload.optInt("volumePercent", 50)
                )
                "SET_ALARM" -> setAlarm(
                    payload.optInt("hour", 7),
                    payload.optInt("minute", 0),
                    payload.optString("message", "GOLU AI Alarm")
                )
                "SHARE_TEXT" -> shareText(payload.optString("message", ""))
                "OPEN_DIALER" -> openDialer(payload.optString("phoneNumber", ""))
                "SEND_NOTIFICATION" -> showNotification(
                    payload.optString("label", "GOLU AI"),
                    payload.optString("message", "")
                )
                else -> "Unsupported native action: $type"
            }
        } catch (e: Exception) {
            "Action failed: ${e.message ?: "Unknown error"}"
        }
    }

    private fun openUrl(rawUrl: String, label: String): String {
        val uri = Uri.parse(rawUrl)
        val scheme = uri.scheme?.lowercase() ?: ""
        if (scheme != "http" && scheme != "https") {
            return "Blocked unsafe URL scheme."
        }
        val intent = Intent(Intent.ACTION_VIEW, uri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return "Opened $label."
    }

    private fun openApp(packageName: String, label: String): String {
        if (!ALLOWED_PACKAGES.contains(packageName)) {
            return "App package not in GOLU AI allowlist."
        }
        val launchIntent = context.packageManager.getLaunchIntentForPackage(packageName)
            ?: return "$label is not installed on this device."
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(launchIntent)
        return "Launched $label."
    }

    private fun searchWeb(query: String): String {
        val trimmed = query.trim().take(240)
        if (trimmed.isEmpty()) return "Empty search query."
        val intent = Intent(Intent.ACTION_WEB_SEARCH).apply {
            putExtra("query", trimmed)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return "Searching for $trimmed."
    }

    private fun openSetting(setting: String): String {
        val action = when (setting) {
            "wifi" -> Settings.ACTION_WIFI_SETTINGS
            "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
            "display" -> Settings.ACTION_DISPLAY_SETTINGS
            "sound" -> Settings.ACTION_SOUND_SETTINGS
            "battery" -> Settings.ACTION_BATTERY_SAVER_SETTINGS
            "accessibility" -> Settings.ACTION_ACCESSIBILITY_SETTINGS
            else -> Settings.ACTION_SETTINGS
        }
        val intent = Intent(action).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        context.startActivity(intent)
        return "Opened $setting settings."
    }

    private fun toggleTorch(enabled: Boolean): String {
        val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val cameraId = cameraManager.cameraIdList.firstOrNull { id ->
            cameraManager.getCameraCharacteristics(id)
                .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
        } ?: return "No flashlight hardware available."

        cameraManager.setTorchMode(cameraId, enabled)
        torchEnabled = enabled
        return if (enabled) "Flashlight turned on." else "Flashlight turned off."
    }

    private fun setVolume(stream: String, volumePercent: Int): String {
        val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val streamType = when (stream) {
            "ring" -> AudioManager.STREAM_RING
            "alarm" -> AudioManager.STREAM_ALARM
            else -> AudioManager.STREAM_MUSIC
        }
        val clamped = volumePercent.coerceIn(0, 100)
        val maxVol = am.getStreamMaxVolume(streamType)
        val target = (maxVol * clamped) / 100
        am.setStreamVolume(streamType, target, AudioManager.FLAG_SHOW_UI)
        return "Set $stream volume to $clamped%."
    }

    private fun setAlarm(hour: Int, minute: Int, message: String): String {
        val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
            putExtra(AlarmClock.EXTRA_HOUR, hour.coerceIn(0, 23))
            putExtra(AlarmClock.EXTRA_MINUTES, minute.coerceIn(0, 59))
            putExtra(AlarmClock.EXTRA_MESSAGE, message.take(120))
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return "Alarm opened for %02d:%02d.".format(hour.coerceIn(0, 23), minute.coerceIn(0, 59))
    }

    private fun shareText(message: String): String {
        if (message.isBlank()) return "Nothing to share."
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, message.take(4000))
        }
        val chooser = Intent.createChooser(intent, "Share via GOLU AI").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(chooser)
        return "Opened share sheet."
    }

    private fun openDialer(phoneNumber: String): String {
        val sanitized = phoneNumber.replace(Regex("[^0-9+*#]"), "").take(24)
        if (sanitized.isEmpty()) return "Invalid phone number."
        val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$sanitized")).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return "Opened dialer for $sanitized."
    }

    private fun showNotification(title: String, body: String): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return "Notification permission not granted."
        }
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title.take(80))
            .setContentText(body.take(300))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notification)
        return "Notification sent."
    }
}
