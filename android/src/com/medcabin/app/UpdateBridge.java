package com.medcabin.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 安卓端应用内更新桥（window.medAndroidUpdate）。
 * JS 传入主下载地址 / 备用地址 / SHA-256 / 大小 / 文件名；原生线程下载到 cache/update/，
 * 校验 SHA-256 与大小后通过自建 ContentProvider + 系统安装器覆盖安装（同一正式签名可直接升级）。
 * 事件通过 window.__medAndroidUpdateEvent({ type, ... }) 回传 JS：
 * start / progress / verifying / installing / need-permission / done / error。
 */
public class UpdateBridge {
    private final Activity activity;
    private final WebView webView;
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    public UpdateBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public String getVersionName() {
        try {
            PackageInfo pi = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return pi.versionName == null ? "" : pi.versionName;
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public int getVersionCode() {
        try {
            PackageInfo pi = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return pi.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    @JavascriptInterface
    public boolean isDownloading() {
        return downloading.get();
    }

    @JavascriptInterface
    public void downloadAndInstall(final String url, final String mirrorUrl, final String sha256,
                                   final String sizeText, final String fileName) {
        if (!downloading.compareAndSet(false, true)) {
            emitError("已有更新正在下载，请稍候");
            return;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    doDownload(url, mirrorUrl, sha256, sizeText, fileName);
                } finally {
                    downloading.set(false);
                }
            }
        }).start();
    }

    private void doDownload(String url, String mirrorUrl, String sha256, String sizeText, String fileName) {
        long expectedSize = 0;
        try { expectedSize = Long.parseLong(String.valueOf(sizeText).trim()); } catch (Exception ignored) { }
        String safeName = sanitizeName(fileName);
        File dir = new File(activity.getCacheDir(), "update");
        if (!dir.exists() && !dir.mkdirs()) {
            emitError("无法创建更新目录");
            return;
        }
        File out = new File(dir, safeName);
        File part = new File(dir, safeName + ".part");

        String[] candidates = new String[]{ url, mirrorUrl };
        String lastErr = "下载失败";
        for (int i = 0; i < candidates.length; i++) {
            String target = candidates[i] == null ? "" : candidates[i].trim();
            if (target.isEmpty()) continue;
            if (i > 0 && target.equals(candidates[0] == null ? "" : candidates[0].trim())) continue;
            try {
                if (part.exists()) part.delete();
                if (out.exists()) out.delete();
                emitStart(target);
                long bytes = downloadToFile(target, part, expectedSize);
                emitVerifying();
                if (expectedSize > 0 && bytes != expectedSize) {
                    throw new IOException("文件大小不一致（" + bytes + " != " + expectedSize + "）");
                }
                if (sha256 != null && !sha256.trim().isEmpty()) {
                    String actual = sha256(part);
                    if (!actual.equalsIgnoreCase(sha256.trim())) {
                        throw new IOException("SHA-256 校验失败");
                    }
                }
                if (out.exists()) out.delete();
                if (!part.renameTo(out)) {
                    throw new IOException("保存安装包失败");
                }
                installApk(out);
                emitDone(out.length());
                return;
            } catch (Exception e) {
                lastErr = e.getMessage() == null ? e.toString() : e.getMessage();
                if (part.exists()) part.delete();
            }
        }
        emitError("下载更新失败：" + lastErr);
    }

    private long downloadToFile(String urlStr, File dest, long expectedSize) throws Exception {
        String current = urlStr;
        HttpURLConnection conn = null;
        InputStream in = null;
        FileOutputStream fos = null;
        try {
            // 手动跟随最多 5 次 3xx 重定向（GitHub Release 会跳转到 release-assets）
            for (int redirect = 0; redirect < 5; redirect++) {
                URL u = new URL(current);
                conn = (HttpURLConnection) u.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "MEDCabinAndroidUpdater");
                conn.setRequestProperty("Accept", "*/*");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null || loc.isEmpty()) throw new IOException("下载重定向地址缺失");
                    current = new URL(u, loc).toString();
                    continue;
                }
                if (code != 200) throw new IOException("下载失败 HTTP " + code);
                break;
            }
            if (conn == null) throw new IOException("重定向次数过多");
            long total = conn.getContentLength();
            if (total <= 0 && expectedSize > 0) total = expectedSize;
            in = new BufferedInputStream(conn.getInputStream(), 32 * 1024);
            fos = new FileOutputStream(dest);
            byte[] buf = new byte[32 * 1024];
            long received = 0;
            int lastPercent = -1;
            int n;
            while ((n = in.read(buf)) > 0) {
                fos.write(buf, 0, n);
                received += n;
                if (total > 0) {
                    int percent = (int) Math.min(100, received * 100 / total);
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        JSONObject ev = new JSONObject();
                        ev.put("percent", percent);
                        ev.put("received", received);
                        ev.put("total", total);
                        emit("progress", ev);
                    }
                }
            }
            fos.flush();
            return received;
        } finally {
            try { if (fos != null) fos.close(); } catch (Exception ignored) { }
            try { if (in != null) in.close(); } catch (Exception ignored) { }
            try { if (conn != null) conn.disconnect(); } catch (Exception ignored) { }
        }
    }

    private void installApk(final File apk) {
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            emit("need-permission", null);
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName()));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        activity.startActivity(i);
                    } catch (Exception ignored) { }
                }
            });
            return;
        }
        emit("installing", null);
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Uri uri = Uri.parse("content://" + UpdateFileProvider.AUTHORITY + "/" + apk.getName());
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(uri, "application/vnd.android.package-archive");
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    intent.setClipData(ClipData.newRawUri("apk", uri));
                    activity.startActivity(intent);
                } catch (Exception e) {
                    emitError("无法调起系统安装器：" + (e.getMessage() == null ? e.toString() : e.getMessage()));
                }
            }
        });
    }

    private static String sanitizeName(String name) {
        String s = name == null ? "" : name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (s.isEmpty() || !s.toLowerCase(Locale.US).endsWith(".apk")) s = "med-cabin-update.apk";
        return s;
    }

    private static String sha256(File file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        InputStream in = new BufferedInputStream(new java.io.FileInputStream(file), 32 * 1024);
        try {
            byte[] buf = new byte[32 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        } finally {
            try { in.close(); } catch (Exception ignored) { }
        }
        byte[] digest = md.digest();
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) sb.append(String.format(Locale.US, "%02x", b & 0xff));
        return sb.toString();
    }

    private void emitStart(String url) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("url", url);
            emit("start", ev);
        } catch (Exception ignored) { }
    }

    private void emitVerifying() {
        emit("verifying", null);
    }

    private void emitDone(long size) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("size", size);
            emit("done", ev);
        } catch (Exception ignored) { }
    }

    private void emitError(String message) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("message", message == null ? "更新失败" : message);
            emit("error", ev);
        } catch (Exception ignored) { }
    }

    private void emit(final String type, JSONObject extra) {
        try {
            JSONObject o = extra != null ? extra : new JSONObject();
            o.put("type", type);
            final String js = "window.__medAndroidUpdateEvent && window.__medAndroidUpdateEvent(" + o.toString() + ");";
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView != null) webView.evaluateJavascript(js, null);
                }
            });
        } catch (Exception ignored) { }
    }
}
