package io.github.rickylxw.classinfoboard.data

import android.content.Context
import android.content.SharedPreferences

/* 轻量配置存储（v0 用 SharedPreferences；后续可升级 DataStore/EncryptedSharedPreferences）。
 * 服务器地址默认走正式域名（https，免明文流量问题）；仍可改成局域网 http。 */

const val DEFAULT_SERVER = "https://class.rickylin.top"

object Prefs {
    private lateinit var sp: SharedPreferences
    var appCtx: Context? = null
        private set

    fun init(ctx: Context) {
        sp = ctx.getSharedPreferences("classinfo", Context.MODE_PRIVATE)
        appCtx = ctx.applicationContext
    }

    var serverUrl: String
        get() = sp.getString("serverUrl", DEFAULT_SERVER)?.takeIf { it.isNotBlank() } ?: DEFAULT_SERVER
        set(v) = sp.edit().putString("serverUrl", v.trim()).apply()

    var token: String?
        get() = sp.getString("token", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("token").apply()
                 else sp.edit().putString("token", v).apply()

    var xh: String?
        get() = sp.getString("xh", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("xh").apply()
                 else sp.edit().putString("xh", v).apply()

    /** 学期第一周周一（本地缓存；服务端有值时以服务端为准，见 Repo.ensureLoaded） */
    var localSemStart: String?
        get() = sp.getString("semStart", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("semStart").apply()
                 else sp.edit().putString("semStart", v).apply()

    /* ---------- 自动更新 ---------- */
    var lastUpdateCheckAt: Long
        get() = sp.getLong("lastUpdateCheckAt", 0L)
        set(v) = sp.edit().putLong("lastUpdateCheckAt", v).apply()

    var dismissedUpdateTag: String?
        get() = sp.getString("dismissedUpdateTag", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("dismissedUpdateTag").apply()
                 else sp.edit().putString("dismissedUpdateTag", v).apply()

    var lastApkDownloadId: Long
        get() = sp.getLong("lastApkDownloadId", -1L)
        set(v) = sp.edit().putLong("lastApkDownloadId", v).apply()

    /** 更新包下载镜像：auto / board / github */
    var downloadMirror: String
        get() = sp.getString("downloadMirror", "auto") ?: "auto"
        set(v) = sp.edit().putString("downloadMirror", v).apply()

    var lastApkDownloadTag: String?
        get() = sp.getString("lastApkDownloadTag", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("lastApkDownloadTag").apply()
                 else sp.edit().putString("lastApkDownloadTag", v).apply()

    /** 桌面小组件快照（JSON；App 进程被杀后组件仍可渲染） */
    var widgetSnapshot: String?
        get() = sp.getString("widgetSnapshot", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("widgetSnapshot").apply()
                 else sp.edit().putString("widgetSnapshot", v).apply()

    /* ---------- 离线秒开缓存（最近一次成功的云端数据） ---------- */
    var cachedData: String?
        get() = sp.getString("cachedData", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("cachedData").apply()
                 else sp.edit().putString("cachedData", v).apply()

    var cachedSync: String?
        get() = sp.getString("cachedSync", null)
        set(v) = if (v.isNullOrBlank()) sp.edit().remove("cachedSync").apply()
                 else sp.edit().putString("cachedSync", v).apply()

    /* ---------- 提醒通知 ---------- */
    var remindersOn: Boolean
        get() = sp.getBoolean("remindersOn", true)
        set(v) = sp.edit().putBoolean("remindersOn", v).apply()

    /** 主题模式：system / light / dark */
    var themeMode: String
        get() = sp.getString("themeMode", "system") ?: "system"
        set(v) = sp.edit().putString("themeMode", v).apply()

    /** 常驻状态栏通知（音乐播放器式卡片，默认关） */
    var statusBarOn: Boolean
        get() = sp.getBoolean("statusBarOn", false)
        set(v) = sp.edit().putBoolean("statusBarOn", v).apply()

    /** 已提醒过的 key → 时间戳（JSON map；防重复提醒，7 天前自动清） */
    var notifiedKeys: String
        get() = sp.getString("notifiedKeys", "{}") ?: "{}"
        set(v) = sp.edit().putString("notifiedKeys", v).apply()

    fun clearSession() {
        token = null
        xh = null
    }

    val loggedIn: Boolean get() = !token.isNullOrBlank()
}
