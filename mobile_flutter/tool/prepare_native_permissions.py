from pathlib import Path

root = Path(__file__).resolve().parents[1]
activity = root / 'android/app/src/main/kotlin/com/quizspace/badawy/MainActivity.kt'
activity.parent.mkdir(parents=True, exist_ok=True)
activity.write_text(
    '''package com.quizspace.badawy

import android.Manifest
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import java.security.MessageDigest
import androidx.annotation.NonNull
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    private val permissionChannelName = "io.quizspace.mobile/permissions"
    private val updateChannelName = "io.quizspace.mobile/update"
    private val integrityChannelName = "io.quizspace.mobile/integrity"
    private val deepLinkChannelName = "io.quizspace.mobile/deep-links"
    private val permissionRequestCode = 8172
    private val HEX_DIGITS = "0123456789abcdef".toCharArray()
    private val updatePreferencesName = "quizspace_update_download"
    private var pendingPermissionResult: MethodChannel.Result? = null
    private var deepLinkEvents: EventChannel.EventSink? = null
    private var pendingDeepLink: String? = null

    // The released build's identity. The verdict is decided here, in compiled
    // native code, as well as in Dart: either side saying "modified" keeps the
    // app off the backend, so defeating the check means patching both the dex
    // and the Dart snapshot rather than one function.
    private val releasePackageName = "com.quizspace.badawy"
    private val releaseCertificateSha256 = "46cbd900618d6e387630bcf26d95229b9322e87d19e960b49138925c36995200"

    override fun configureFlutterEngine(@NonNull flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Before the engine draws anything: a repackaged build does not open.
        enforceReleaseIdentity()
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, permissionChannelName).setMethodCallHandler { call, result ->
            when (call.method) {
                "request" -> requestPermission(call, result)
                "isGranted" -> result.success(isGranted(call.argument<String>("permission")))
                "openAppSettings" -> {
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                    result.success(null)
                }
                "openInstallSettings" -> {
                    openInstallSettings()
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }

        intent?.dataString?.let { pendingDeepLink = it }
        EventChannel(flutterEngine.dartExecutor.binaryMessenger, deepLinkChannelName).setStreamHandler(object : EventChannel.StreamHandler {
            override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                deepLinkEvents = events
                pendingDeepLink?.let {
                    events?.success(it)
                    pendingDeepLink = null
                }
            }

            override fun onCancel(arguments: Any?) {
                deepLinkEvents = null
            }
        })

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, updateChannelName).setMethodCallHandler { call, result ->
            when (call.method) {
                "status" -> result.success(queryDownload(call.argument<String>("version") ?: ""))
                "enqueue" -> enqueueUpdate(call, result)
                "clear" -> clearUpdate(call.argument<String>("version"), result)
                else -> result.notImplemented()
            }
        }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, integrityChannelName).setMethodCallHandler { call, result ->
            when (call.method) {
                "signingIdentity" -> result.success(signingIdentity())
                "deviceSignals" -> result.success(deviceSignals())
                // The Dart side caught a mismatch the native rule did not.
                "terminate" -> {
                    result.success(null)
                    stopModifiedBuild()
                }
                else -> result.notImplemented()
            }
        }
    }

    /**
     * The certificate this APK is actually signed with, read from the package
     * manager rather than from anything the app carries, so a repackaged APK
     * reports the repackager's certificate and not ours.
     */
    private fun signingIdentity(): Map<String, Any?> {
        val digests = mutableListOf<String>()
        var subject = ""
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                val signers = info.signingInfo?.apkContentsSigners ?: emptyArray()
                for (signer in signers) {
                    val bytes = signer.toByteArray()
                    digests.add(sha256Hex(bytes))
                    if (subject.isEmpty()) subject = certificateSubject(bytes)
                }
            } else {
                @Suppress("DEPRECATION")
                val info = packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
                @Suppress("DEPRECATION")
                val signers = info.signatures ?: emptyArray()
                for (signer in signers) {
                    val bytes = signer.toByteArray()
                    digests.add(sha256Hex(bytes))
                    if (subject.isEmpty()) subject = certificateSubject(bytes)
                }
            }
        } catch (_: Exception) {
            // An empty list goes up as "unknown". The Dart side never treats a
            // missing answer as proof of tampering, so a device whose package
            // manager refuses is not locked out.
        }
        // "unknown" when the platform would not answer, which is not proof of
        // tampering: a phone whose package manager refuses must still open the app.
        val verdict = when {
            digests.isEmpty() -> "unknown"
            packageName != releasePackageName -> "modified"
            digests.all { it == releaseCertificateSha256 } -> "genuine"
            else -> "modified"
        }
        return mapOf(
            "packageName" to packageName,
            "sha256" to digests,
            "subject" to subject,
            "verdict" to verdict,
            "debuggable" to isDebuggable(),
        )
    }

    /**
     * A released APK is never debuggable. Reported here, acted on in Dart and
     * only in a release build, so running a debug build from the IDE still works.
     */
    private fun isDebuggable(): Boolean {
        return (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
    }

    /**
     * The launch-time half of the check. It runs while the engine is still being
     * attached, before the first frame, so a repackaged APK shows nothing at all
     * instead of a screen a repackager could patch out of the UI first.
     *
     * Only a definite mismatch stops the app. A package manager that would not
     * answer comes back as "unknown", which is not a mismatch: a phone whose
     * package manager refuses must still open its own app.
     */
    private fun enforceReleaseIdentity() {
        // A debug build carries the debug certificate on purpose. It is the one
        // build that is not the release APK, and it must keep opening for
        // development; a released APK is never debuggable, so this cannot let a
        // repackaged release through. The Dart rule still judges it in release.
        if (isDebuggable()) return
        val verdict = signingIdentity()["verdict"] as? String ?: return
        if (verdict != "modified") return
        stopModifiedBuild()
    }

    /** Ends the process now: no screen, no fallback, nothing left to patch. */
    private fun stopModifiedBuild() {
        android.os.Process.killProcess(android.os.Process.myPid())
        kotlin.system.exitProcess(1)
    }

    private fun certificateSubject(bytes: ByteArray): String {
        return try {
            val factory = java.security.cert.CertificateFactory.getInstance("X.509")
            val certificate = factory.generateCertificate(java.io.ByteArrayInputStream(bytes)) as java.security.cert.X509Certificate
            certificate.subjectDN?.name ?: ""
        } catch (_: Exception) {
            ""
        }
    }

    private fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        val builder = StringBuilder(digest.size * 2)
        for (byte in digest) {
            val value = byte.toInt() and 0xff
            builder.append(HEX_DIGITS[value ushr 4]).append(HEX_DIGITS[value and 0x0f])
        }
        return builder.toString()
    }

    /**
     * Root, emulator and hook evidence. Evidence only: nothing in the app
     * blocks a person because of these, because a rooted phone is a normal
     * phone for a lot of people and an emulator is where we test.
     */
    private fun deviceSignals(): Map<String, Any?> {
        val fingerprint = Build.FINGERPRINT ?: ""
        val model = Build.MODEL ?: ""
        val product = Build.PRODUCT ?: ""
        val tags = Build.TAGS ?: ""
        val emulator = fingerprint.startsWith("generic") ||
            fingerprint.contains("emulator") ||
            model.contains("google_sdk") ||
            model.contains("Emulator") ||
            model.contains("Android SDK built for") ||
            product.contains("sdk_gphone") ||
            product.contains("vbox86p") ||
            product.contains("emulator")
        val rootPaths = arrayOf(
            "/system/bin/su",
            "/system/xbin/su",
            "/sbin/su",
            "/system/sd/xbin/su",
            "/data/local/xbin/su",
            "/data/local/bin/su",
            "/system/app/Superuser.apk",
            "/system/app/SuperSU.apk",
        )
        val hookPaths = arrayOf(
            "/data/local/tmp/frida-server",
            "/data/local/tmp/re.frida.server",
            "/system/lib/libfrida-gadget.so",
            "/system/lib64/libfrida-gadget.so",
        )
        return mapOf(
            "emulator" to emulator,
            "testKeys" to tags.contains("test-keys"),
            "rooted" to rootPaths.any { File(it).exists() },
            "hooks" to hookPaths.any { File(it).exists() },
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val link = intent.dataString?.trim().orEmpty()
        if (link.isEmpty()) return
        if (deepLinkEvents != null) {
            deepLinkEvents?.success(link)
        } else {
            pendingDeepLink = link
        }
    }

    private fun requestPermission(call: MethodCall, result: MethodChannel.Result) {
        val permission = call.argument<String>("permission") ?: run {
            result.success(false)
            return
        }
        if (permission == "installPackages") {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                result.success(true)
            } else {
                openInstallSettings()
                result.success(false)
            }
            return
        }

        val androidPermission = androidPermissionFor(permission)
        if (androidPermission == null || Build.VERSION.SDK_INT < requiredSdk(permission) || checkSelfPermission(androidPermission) == PackageManager.PERMISSION_GRANTED) {
            result.success(true)
            return
        }
        pendingPermissionResult = result
        requestPermissions(arrayOf(androidPermission), permissionRequestCode)
    }

    private fun isGranted(permission: String?): Boolean {
        if (permission == null) return false
        if (permission == "installPackages") {
            return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()
        }
        val androidPermission = androidPermissionFor(permission) ?: return true
        return Build.VERSION.SDK_INT < requiredSdk(permission) || checkSelfPermission(androidPermission) == PackageManager.PERMISSION_GRANTED
    }

    private fun androidPermissionFor(permission: String): String? = when (permission) {
        "notifications" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) Manifest.permission.POST_NOTIFICATIONS else null
        "camera" -> Manifest.permission.CAMERA
        "photos" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) Manifest.permission.READ_MEDIA_IMAGES else Manifest.permission.READ_EXTERNAL_STORAGE
        else -> null
    }

    private fun requiredSdk(permission: String): Int = when (permission) {
        "notifications" -> Build.VERSION_CODES.TIRAMISU
        "photos" -> Build.VERSION_CODES.M
        else -> Build.VERSION_CODES.M
    }

    private fun openInstallSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
        } else {
            startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS))
        }
    }

    private fun updatePrefs() = getSharedPreferences(updatePreferencesName, Context.MODE_PRIVATE)

    private fun safeUpdateFileName(raw: String): String {
        val sanitized = raw.replace(Regex("[^A-Za-z0-9._-]"), "-").trim('-')
        return if (sanitized.isEmpty()) "quizspace-update.apk" else sanitized.take(120)
    }

    private fun isTrustedUpdateUrl(raw: String): Boolean {
        val uri = Uri.parse(raw)
        val host = uri.host?.lowercase() ?: return false
        return uri.scheme == "https" && (host == "github.com" || host.endsWith(".github.com") || host.endsWith(".githubusercontent.com"))
    }

    private fun updateDirectory(): File = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir

    private fun queryDownload(version: String): Map<String, Any?> {
        val prefs = updatePrefs()
        val savedVersion = prefs.getString("version", null)
        val downloadId = prefs.getLong("download_id", -1L)
        if (savedVersion != version || downloadId <= 0L) {
            return mapOf("version" to version, "status" to "none", "received" to 0L, "total" to 0L)
        }

        val manager = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
        val cursor = manager.query(DownloadManager.Query().setFilterById(downloadId))
        cursor.use {
            if (!it.moveToFirst()) {
                return mapOf("version" to version, "status" to "none", "received" to 0L, "total" to 0L)
            }
            val received = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
            val total = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
            val status = when (it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))) {
                DownloadManager.STATUS_PENDING -> "pending"
                DownloadManager.STATUS_RUNNING -> "running"
                DownloadManager.STATUS_PAUSED -> "paused"
                DownloadManager.STATUS_SUCCESSFUL -> "complete"
                DownloadManager.STATUS_FAILED -> "failed"
                else -> "unknown"
            }
            val file = File(updateDirectory(), prefs.getString("file_name", "quizspace-update-$version.apk") ?: "quizspace-update-$version.apk")
            val actualStatus = if (status == "complete" && file.exists() && file.length() > 0L) "complete" else status
            val result = mutableMapOf<String, Any?>(
                "version" to version,
                "status" to actualStatus,
                "received" to received,
                "total" to total,
                "filePath" to if (actualStatus == "complete") file.absolutePath else null,
            )
            if (status == "failed") {
                result["reason"] = it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON))
            }
            return result
        }
    }

    private fun enqueueUpdate(call: MethodCall, result: MethodChannel.Result) {
        val version = call.argument<String>("version")?.trim().orEmpty()
        val url = call.argument<String>("url")?.trim().orEmpty()
        val fileName = safeUpdateFileName(call.argument<String>("fileName") ?: "quizspace-update-$version.apk")
        if (version.isEmpty() || version.length > 32 || !isTrustedUpdateUrl(url)) {
            result.error("INVALID_UPDATE", "Update URL is not trusted", null)
            return
        }

        val current = queryDownload(version)
        if (current["status"] == "pending" || current["status"] == "running" || current["status"] == "paused" || current["status"] == "complete") {
            result.success(current)
            return
        }

        val prefs = updatePrefs()
        val oldId = prefs.getLong("download_id", -1L)
        if (oldId > 0L) {
            (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).remove(oldId)
        }

        val target = File(updateDirectory(), fileName)
        if (target.exists()) target.delete()
        val request = DownloadManager.Request(Uri.parse(url))
            .setTitle("تحديث QuizSpace $version")
            .setDescription("التحديث سيكمل في الخلفية حتى لو أغلقت التطبيق")
            .setMimeType("application/vnd.android.package-archive")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(false)
            .setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, fileName)
        val downloadId = (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
        prefs.edit()
            .putString("version", version)
            .putString("url", url)
            .putString("file_name", fileName)
            .putLong("download_id", downloadId)
            .apply()
        result.success(queryDownload(version))
    }

    private fun clearUpdate(version: String?, result: MethodChannel.Result) {
        val requestedVersion = version?.trim().orEmpty()
        val prefs = updatePrefs()
        if (requestedVersion.isNotEmpty() && prefs.getString("version", null) != requestedVersion) {
            result.success(null)
            return
        }
        val downloadId = prefs.getLong("download_id", -1L)
        if (downloadId > 0L) (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).remove(downloadId)
        val fileName = prefs.getString("file_name", null)
        if (!fileName.isNullOrEmpty()) File(updateDirectory(), fileName).delete()
        prefs.edit().clear().apply()
        result.success(null)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == permissionRequestCode) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            pendingPermissionResult?.success(granted)
            pendingPermissionResult = null
        }
    }
}
''',
    encoding='utf-8',
)
print(f'Prepared native permission and background update bridge at {activity}')
