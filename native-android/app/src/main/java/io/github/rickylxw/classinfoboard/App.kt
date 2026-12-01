package io.github.rickylxw.classinfoboard

import android.app.Application
import io.github.rickylxw.classinfoboard.data.Prefs

/* Application 级初始化：闹钟/开机广播可能在 Activity 不在场时拉起进程，
 * 任何依赖（Prefs 等）必须在这些路径前就绪。 */
class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Prefs.init(this)
    }
}
