package io.github.rickylxw.classinfoboard.ui.screens

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import android.net.Uri
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.rickylxw.classinfoboard.data.Api
import io.github.rickylxw.classinfoboard.data.Mirror
import io.github.rickylxw.classinfoboard.data.DEFAULT_SERVER
import io.github.rickylxw.classinfoboard.data.Prefs
import io.github.rickylxw.classinfoboard.data.Reminders
import io.github.rickylxw.classinfoboard.data.Updater
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(pad: PaddingValues, onLoggedOut: () -> Unit, onFeedback: (String) -> Unit = {}) {
    val scope = rememberCoroutineScope()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var url by rememberSaveable { mutableStateOf(Prefs.serverUrl) }
    var msg by remember { mutableStateOf("") }
    var updateMsg by remember { mutableStateOf("") }
    var remOn by rememberSaveable { mutableStateOf(Prefs.remindersOn) }
    var statusOn by rememberSaveable { mutableStateOf(Prefs.statusBarOn) }
    var permFor by rememberSaveable { mutableStateOf("reminders") }
    var mirrorMenu by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { Updater.measureLatencies() }
    val notifPerm = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { granted ->
        when {
            !granted -> msg = "通知权限未开启，提醒/常驻卡片不会显示（可在系统设置里手动开启）"
            permFor == "reminders" -> {
                Prefs.remindersOn = true; remOn = true
                Reminders.scheduleAlarm(ctx)
                Reminders.checkAsync(ctx)
            }
            else -> {
                Prefs.statusBarOn = true; statusOn = true
                io.github.rickylxw.classinfoboard.data.StatusBar.updateIfEnabled(ctx)
            }
        }
    }

    Column(
        Modifier
            .padding(pad)
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp)
    ) {
        Text("设置", fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 12.dp))

        // 外观：主题三态切换
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("🎨 外观", fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                    io.github.rickylxw.classinfoboard.ui.theme.ThemeMode.entries.forEach { m ->
                        androidx.compose.material3.FilterChip(
                            selected = io.github.rickylxw.classinfoboard.ui.theme.ThemeState.mode == m,
                            onClick = {
                                io.github.rickylxw.classinfoboard.ui.theme.ThemeState.mode = m
                                Prefs.themeMode = m.name
                            },
                            label = { Text(m.label) }
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("关于与更新", fontWeight = FontWeight.SemiBold)
                Text(
                    "当前版本 v" + Updater.currentVersion(ctx) + "（更新包来源：GitHub Releases / 板子中转）",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 2.dp, bottom = 8.dp)
                )

                // 下载源镜像选择 + 实测延迟
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Text("下载源", fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(10.dp))
                    Box {
                        OutlinedButton(onClick = { mirrorMenu = true }, enabled = !Updater.latencyTesting,
                            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 4.dp)) {
                            Text(Updater.mirror.label + mirrorLatencySuffix(Updater.mirror), fontSize = 13.sp)
                        }
                        DropdownMenu(expanded = mirrorMenu, onDismissRequest = { mirrorMenu = false }) {
                            Mirror.entries.forEach { m ->
                                DropdownMenuItem(
                                    text = { Text(m.label + mirrorLatencySuffix(m)) },
                                    onClick = { Updater.chooseMirror(m); mirrorMenu = false }
                                )
                            }
                        }
                    }
                    Spacer(Modifier.width(10.dp))
                    if (Updater.latencyTesting) {
                        Text("测速中…", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                Text(
                    latencyText(),
                    fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp)
                )

                Spacer(Modifier.height(10.dp))
                @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
                androidx.compose.foundation.layout.FlowRow(
                    horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)
                ) {
                    Button(onClick = {
                        scope.launch { updateMsg = Updater.check(ctx, manual = true) ?: "" }
                    }, enabled = !Updater.checking) { Text(if (Updater.checking) "检查中…" else "检查更新") }
                    OutlinedButton(onClick = { onFeedback("") }) { Text("意见反馈") }
                    OutlinedButton(onClick = {
                        runCatching {
                            ctx.startActivity(
                                android.content.Intent(android.content.Intent.ACTION_VIEW,
                                    Uri.parse(Prefs.serverUrl.trimEnd('/') + "/api/app-update/apk"))
                            )
                        }
                    }) { Text("直接下载 APK") }
                }
                if (updateMsg.isNotBlank()) {
                    Text(updateMsg, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("服务器地址", fontWeight = FontWeight.SemiBold)
                Text(
                    "默认走正式域名（https）；局域网调试可改成 http://<板子IP>:5173",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 2.dp, bottom = 8.dp)
                )
                OutlinedTextField(
                    value = url, onValueChange = { url = it },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(Modifier.padding(top = 8.dp)) {
                    Button(onClick = {
                        val u = url.trim().trimEnd('/')
                        if (!Regex("^https?://[^\\s/]+(:\\d+)?$").matches(u)) {
                            msg = "格式不对：应为 http(s):// 开头的完整地址"
                            return@Button
                        }
                        Prefs.serverUrl = u
                        msg = "已保存，刷新仪表盘生效"
                    }) { Text("保存") }
                    Spacer(Modifier.width(8.dp))
                    OutlinedButton(onClick = { url = DEFAULT_SERVER; Prefs.serverUrl = DEFAULT_SERVER; msg = "已恢复默认" }) {
                        Text("恢复默认")
                    }
                }
                if (msg.isNotBlank()) {
                    Text(msg, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("🔔 作业与上课提醒", fontWeight = FontWeight.SemiBold)
                        Text(
                            "DDL 截止前 24 小时内、下节课前 15 分钟系统通知（每 30 分钟检查一次）",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 2.dp)
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    androidx.compose.material3.Switch(
                        checked = remOn,
                        onCheckedChange = { want ->
                            if (!want) {
                                Prefs.remindersOn = false
                                remOn = false
                            } else {
                                permFor = "reminders"
                                notifPerm.launch(Reminders.PERMISSION)
                            }
                        })
                }
            }
        }

        Spacer(Modifier.height(12.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("📌 常驻状态栏卡片", fontWeight = FontWeight.SemiBold)
                        Text(
                            "音乐播放器式常驻通知：下节课倒计时实时走秒 + 今日待办数，下拉通知栏常驻",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 2.dp)
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    androidx.compose.material3.Switch(
                        checked = statusOn,
                        onCheckedChange = { want ->
                            if (!want) {
                                Prefs.statusBarOn = false
                                statusOn = false
                                io.github.rickylxw.classinfoboard.data.StatusBar.hide(ctx)
                            } else {
                                permFor = "status"
                                notifPerm.launch(Reminders.PERMISSION)
                            }
                        })
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("账号", fontWeight = FontWeight.SemiBold)
                Text(
                    "当前登录：" + (Prefs.xh ?: "未登录"),
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(top = 4.dp)
                )
                Spacer(Modifier.height(10.dp))
                OutlinedButton(onClick = {
                    scope.launch {
                        Api.logout()
                        onLoggedOut()
                    }
                }) {
                    Text("退出登录（本机会话清除，云端数据保留）")
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Text(
            "课程信息板 · 原生端 v" + Updater.currentVersion(ctx) + "\n" +
                "✅ 登录 / 仪表盘读写 / 日程表（.ics·系统日历）/ 自动更新 / 意见反馈\n" +
                "🚧 进行中：共享板操作、课程管理、下节课小组件、群消息远程查看",
            fontSize = 12.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 4.dp)
        )
    }
}

/** 镜像选项后缀：显示实测延迟（组合期读取 Updater 状态，测速完成后自动刷新） */
private fun mirrorLatencySuffix(m: Mirror): String {
    val b = Updater.latencyBoard
    val g = Updater.latencyGithub
    return when (m) {
        Mirror.AUTO -> when {
            b == null && g == null -> ""
            else -> "（最快 ${listOfNotNull(b, g).minOrNull()}ms）"
        }
        Mirror.BOARD -> when {
            b != null -> "（${b}ms）"
            Updater.latencyTesting -> "…"
            else -> "（超时）"
        }
        Mirror.GITHUB -> when {
            g != null -> "（${g}ms）"
            Updater.latencyTesting -> "…"
            else -> "（超时）"
        }
    }
}

/** 延迟总览文案（下拉框下方一行小字） */
private fun latencyText(): String {
    val b = Updater.latencyBoard
    val g = Updater.latencyGithub
    return when {
        b == null && g == null -> if (Updater.latencyTesting) "正在测速…" else "未测得延迟：板子中转通常最稳"
        else -> "延迟实测：板子中转 ${b?.let { "${it}ms" } ?: "不可达"} · GitHub 直连 ${g?.let { "${it}ms" } ?: "不可达"}"
    }
}
