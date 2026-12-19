package com.memostudio.app;

import android.Manifest;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {
    private static volatile String pendingDeepLinkMode = null;
    private static volatile String pendingDeepLinkOobCode = null;
    private boolean webViewConfigured = false;
    private OnBackPressedCallback modalBackCallback = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MemoSpeechPlugin.class);
        super.onCreate(savedInstanceState);

        configureEdgeToEdge();
        configureBackButton();
        extractDeepLink(getIntent());
        configureWebViewIfReady();
    }

    private void configureBackButton() {
        modalBackCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    dispatchSystemBack();
                    return;
                }
                final WebView webView = getBridge().getWebView();
                webView.evaluateJavascript(
                    "(function(){ return Boolean(window.__MEMOSTUDIO_HANDLE_BACK__ && window.__MEMOSTUDIO_HANDLE_BACK__()); })()",
                    result -> runOnUiThread(() -> {
                        if ("true".equals(result)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                            return;
                        }
                        dispatchSystemBack();
                    })
                );
            }
        };
        getOnBackPressedDispatcher().addCallback(this, modalBackCallback);
    }

    private void dispatchSystemBack() {
        if (modalBackCallback != null) {
            modalBackCallback.setEnabled(false);
        }
        try {
            getOnBackPressedDispatcher().onBackPressed();
        } finally {
            if (modalBackCallback != null) {
                modalBackCallback.setEnabled(true);
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (extractDeepLink(intent)) {
            dispatchPendingDeepLink(false);
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        configureWebViewIfReady();
        dispatchPendingDeepLink(false);
    }

    private void configureEdgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }

        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            contentRoot.setBackgroundColor(Color.parseColor("#f8edf0"));
            ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (view, windowInsets) -> {
                Insets barsAndCutout = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                view.setPadding(
                    barsAndCutout.left,
                    barsAndCutout.top,
                    barsAndCutout.right,
                    barsAndCutout.bottom
                );
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentRoot);
        }

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }
    }

    private boolean extractDeepLink(Intent intent) {
        if (intent == null || intent.getData() == null) {
            return false;
        }
        return extractDeepLinkFromUri(intent.getData());
    }

    private boolean extractDeepLinkFromUri(Uri data) {
        if (data == null) {
            return false;
        }
        String mode = data.getQueryParameter("mode");
        String oobCode = data.getQueryParameter("oobCode");
        if (oobCode != null && !oobCode.isEmpty() && ("verifyEmail".equals(mode) || "resetPassword".equals(mode))) {
            pendingDeepLinkMode = mode;
            pendingDeepLinkOobCode = oobCode;
            return true;
        }
        return false;
    }

    private void dispatchPendingDeepLink(boolean fromPageFinished) {
        final String mode = pendingDeepLinkMode;
        final String oobCode = pendingDeepLinkOobCode;
        if (oobCode == null || mode == null || getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        pendingDeepLinkMode = null;
        pendingDeepLinkOobCode = null;

        Runnable inject = () -> {
            try {
                if (getBridge() == null) return;
                JSONObject payload = new JSONObject();
                payload.put("mode", mode);
                payload.put("oobCode", oobCode);
                String json = payload.toString();
                String js = "window.__MEMOSTUDIO_PENDING_AUTH__ = " + json + ";"
                    + "window.dispatchEvent(new CustomEvent('memostudio:auth-action', { detail: " + json + " }));";
                getBridge().eval(js, null);
            } catch (Exception ignored) {
            }
        };

        if (fromPageFinished) {
            getBridge().getWebView().postDelayed(inject, 150);
        } else {
            getBridge().getWebView().post(inject);
        }
    }

    private void configureWebViewIfReady() {
        if (webViewConfigured || getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        webViewConfigured = true;
        WebView webView = getBridge().getWebView();

        webView.addJavascriptInterface(new MemoDownloadBridge(), "MemoDownloadBridge");

        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri != null && handleFirebaseAuthUri(uri)) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null && handleFirebaseAuthUri(Uri.parse(url))) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                dispatchPendingDeepLink(true);
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                String url,
                String userAgent,
                String contentDisposition,
                String mimeType,
                long contentLength
            ) {
                if (url == null || url.isEmpty()) {
                    return;
                }
                if (url.startsWith("data:")) {
                    String guessName = sanitizeFileName(
                        URLUtil.guessFileName(url, contentDisposition, mimeType)
                    );
                    saveDataUrlToDevice(guessName, mimeType, url);
                    return;
                }
                if (url.startsWith("blob:")) {
                    Toast.makeText(
                        MainActivity.this,
                        "Use the attachment Download button to save this file.",
                        Toast.LENGTH_SHORT
                    ).show();
                    return;
                }
                enqueueHttpDownload(url, contentDisposition, mimeType);
            }
        });
    }

    private boolean handleFirebaseAuthUri(Uri uri) {
        String host = uri.getHost();
        String path = uri.getPath();
        if (host != null && host.contains("celtic-potential-l6t0w.firebaseapp.com")
            && path != null && path.startsWith("/__/auth/action")) {
            if (extractDeepLinkFromUri(uri)) {
                dispatchPendingDeepLink(false);
                return true;
            }
        }
        return false;
    }

    private void enqueueHttpDownload(String url, String contentDisposition, String mimeType) {
        try {
            String fileName = sanitizeFileName(URLUtil.guessFileName(url, contentDisposition, mimeType));
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            if (mimeType != null && !mimeType.isEmpty()) {
                request.setMimeType(mimeType);
            }
            request.setTitle(fileName);
            request.setDescription("Downloading attachment from Memo Studio");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            boolean canWritePublicLegacy = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                || ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    == PackageManager.PERMISSION_GRANTED;
            if (canWritePublicLegacy) {
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            } else {
                request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, fileName);
            }

            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(request);
                Toast.makeText(this, "Downloading " + fileName, Toast.LENGTH_SHORT).show();
            }
        } catch (Exception e) {
            Toast.makeText(this, "Could not download file.", Toast.LENGTH_SHORT).show();
        }
    }

    private String sanitizeFileName(String rawName) {
        if (rawName == null || rawName.trim().isEmpty()) {
            return "memo-attachment";
        }
        return rawName.trim().replaceAll("[\\\\/:*?\"<>|]", "_");
    }

    private void saveDataUrlToDevice(String rawFileName, String fallbackMime, String dataUrl) {
        try {
            int commaIdx = dataUrl.indexOf(',');
            if (commaIdx <= 5) {
                throw new IllegalArgumentException("Invalid data URL");
            }
            String meta = dataUrl.substring(5, commaIdx);
            String payload = dataUrl.substring(commaIdx + 1);
            boolean isBase64 = meta.contains(";base64");
            String mimeType = meta.split(";")[0];
            if (mimeType == null || mimeType.isEmpty()) {
                mimeType = (fallbackMime != null && !fallbackMime.isEmpty())
                    ? fallbackMime
                    : "application/octet-stream";
            }
            byte[] bytes = isBase64
                ? Base64.decode(payload, Base64.DEFAULT)
                : URLDecoder.decode(payload, StandardCharsets.UTF_8.name()).getBytes(StandardCharsets.UTF_8);

            String fileName = sanitizeFileName(rawFileName);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    throw new IllegalStateException("MediaStore insert failed");
                }
                try {
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) throw new IllegalStateException("OutputStream unavailable");
                        out.write(bytes);
                    }
                    ContentValues completedValues = new ContentValues();
                    completedValues.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(uri, completedValues, null, null);
                } catch (Exception writeErr) {
                    getContentResolver().delete(uri, null, null);
                    throw writeErr;
                }
                final String msg = "Saved to Downloads: " + fileName;
                runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_SHORT).show());
            } else {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) {
                    dir = getFilesDir();
                }
                if (!dir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                }
                File outFile = new File(dir, fileName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                }
                Uri contentUri = FileProvider.getUriForFile(
                    this,
                    getPackageName() + ".fileprovider",
                    outFile
                );
                Intent openIntent = new Intent(Intent.ACTION_VIEW);
                openIntent.setDataAndType(contentUri, mimeType);
                openIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                final String msg = "Saved " + fileName;
                runOnUiThread(() -> {
                    Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
                    try {
                        startActivity(Intent.createChooser(openIntent, "Open attachment"));
                    } catch (Exception ignored) {
                    }
                });
            }
        } catch (Exception e) {
            runOnUiThread(() ->
                Toast.makeText(this, "Could not save attachment.", Toast.LENGTH_SHORT).show()
            );
        }
    }

    public class MemoDownloadBridge {
        @JavascriptInterface
        public void saveDataUrl(String fileName, String mimeType, String dataUrl) {
            if (dataUrl == null || !dataUrl.startsWith("data:")) {
                return;
            }
            saveDataUrlToDevice(fileName, mimeType, dataUrl);
        }
    }
}
