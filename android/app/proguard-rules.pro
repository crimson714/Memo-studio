# Memo Studio ProGuard / R8 Rules

-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, SourceFile, LineNumberTable
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Capacitor bridge & plugin reflection
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}
-keep class com.getcapacitor.** { *; }
-keep class com.memostudio.app.** { *; }
-keep class com.memostudio.app.MemoSpeechPlugin { *; }
-keep class com.memostudio.app.MainActivity$MemoDownloadBridge { *; }

# Firebase / GMS / JSON
-keep class com.google.firebase.** { *; }
-keep class com.google.android.gms.** { *; }
-keep class org.json.** { *; }

# Suppress optional dependency warnings
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn com.google.firebase.**
-dontwarn com.google.android.gms.**
