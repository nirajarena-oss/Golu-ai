# Keep JavascriptInterface bridge methods intact under R8
-keepattributes JavascriptInterface
-keepclassmembers class com.goluai.assistant.AndroidActionManager {
    @android.webkit.JavascriptInterface <methods>;
}
