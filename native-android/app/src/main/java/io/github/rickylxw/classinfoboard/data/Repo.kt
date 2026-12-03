package io.github.rickylxw.classinfoboard.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/* 全局应用状态 + 读写层：服务器权威模型（对齐 web 端 store.js）
 * 本地先改（乐观更新）→ ops 批次上云 → 用响应的权威快照回填；失败则回滚重拉。 */

object Repo {
    var data by mutableStateOf<CloudData?>(null); private set
    var syncMap by mutableStateOf<Map<String, SyncBoard>>(emptyMap()); private set
    var semStart by mutableStateOf<String?>(null); private set
    var adminMode by mutableStateOf(false); private set
    var error by mutableStateOf(""); private set
    var loadedOnce by mutableStateOf(false); private set
    var busy by mutableStateOf(false); private set

    private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true }
    private val syncMapMapSerializer = kotlinx.serialization.builtins.MapSerializer(
        kotlinx.serialization.serializer<kotlin.String>(),
        SyncBoard.serializer()
    )
    private val pendingIds = mutableSetOf<String>()   // 在途删除的条目不许被权威快照带回来（对齐 pendingRemovalIds）
    private val bg = CoroutineScope(Dispatchers.IO)   // 对话框秒关后的后台推送（不随 UI 作用域取消）

    fun reset() {
        data = null; syncMap = emptyMap(); semStart = null
        adminMode = false; error = ""; loadedOnce = false
        pendingIds.clear()
        WidgetSync.saveCurrent()   // 退出登录/会话失效：组件回到未登录态
    }

    suspend fun ensureLoaded(force: Boolean = false) {
        if (!Prefs.loggedIn) return
        if (loadedOnce && !force) return
        // 离线秒开：先把上次成功的数据从缓存载入（若内存为空），网络回来再覆盖
        if (data == null) loadPersisted()
        busy = true; error = ""
        try {
            val me = Api.me()
            if (me.admin) { adminMode = true; loadedOnce = true; return }
            adminMode = false
            data = Api.data()
            syncMap = runCatching { Api.sync() }.getOrDefault(emptyMap())
            val ss = runCatching { Api.semStart() }.getOrNull()?.semStart
            semStart = ss?.takeIf { it.isNotBlank() } ?: Prefs.localSemStart
            loadedOnce = true
            persist()
        } catch (e: Exception) {
            val m = e.message ?: "加载失败"
            error = m
            // 会话失效：清会话让 UI 回登录页
            if (m.contains("未登录") || m.contains("401")) {
                Prefs.clearSession()
                reset()
            }
        } finally {
            busy = false
            WidgetSync.saveCurrent()   // 快照落盘 + 刷新桌面小组件
        }
    }

    /* ---------- 本地缓存（离线秒开）---------- */
    private fun persist() {
        val d = data ?: return
        runCatching {
            Prefs.cachedData = json.encodeToString(CloudData.serializer(), d)
            Prefs.cachedSync = json.encodeToString(syncMap)
        }
    }

    private fun loadPersisted() {
        runCatching {
            Prefs.cachedData?.let { data = json.decodeFromString(CloudData.serializer(), it) }
            Prefs.cachedSync?.let { s -> syncMap = json.decodeFromString(syncMapMapSerializer, s) }
        }
    }

    suspend fun refresh() = ensureLoaded(force = true)

    suspend fun pullSync() {
        syncMap = runCatching { Api.sync() }.getOrDefault(syncMap)
    }

    /* ---------- 共享板（负责人）---------- */
    var boards by mutableStateOf<Map<String, BoardData>>(emptyMap()); private set

    suspend fun loadBoard(key: String) {
        val b = runCatching { Api.loadBoard(key) }.getOrNull() ?: return
        boards = boards + (key to b)
    }

    fun maskXh(xh: String?): String {
        val s = xh ?: return ""
        return if (s.length > 5) s.take(3) + "****" + s.takeLast(2) else s
    }

    /* ---------- 作业写入（契约对齐 backend /data/ops 与 src/store.js） ---------- */

    fun uid(): String = java.util.UUID.randomUUID().toString().replace("-", "").take(12)

    /** 新建/编辑课程（对齐 web upsertCourse） */
    suspend fun upsertCourse(c: Course) {
        mutate { it.copy(courses = it.courses.map { x -> if (x.id == c.id) c else x }.let { list -> if (c.id in list.map { x -> x.id }) list else list + c }) }
        pushOps(listOf(upsertCourseOp(c)))
    }

    /** 删除课程：级联删该课程的作业与文件（对齐 web deleteCourse：显式 id 白名单 + 云端文件删除） */
    suspend fun deleteCourse(id: String) {
        val removedA = data?.assignments?.filter { it.courseId == id }?.map { it.id } ?: emptyList()
        val removedF = data?.files?.filter { it.courseId == id } ?: emptyList()
        mutate {
            it.copy(
                courses = it.courses.filterNot { x -> x.id == id },
                assignments = it.assignments.filterNot { x -> x.courseId == id },
                files = it.files.filterNot { x -> x.courseId == id }
            )
        }
        pendingIds.add(id)
        pendingIds.addAll(removedA)
        pendingIds.addAll(removedF.map { it.id })
        for (f in removedF) {
            if (f.kind == "blob") runCatching { Api.deleteCloudFile(f.id) }
        }
        pushOps(listOf(buildJsonObject {
            put("op", "delete"); put("coll", "courses"); put("ids", JsonArray(listOf(kotlinx.serialization.json.JsonPrimitive(id))))
        }, buildJsonObject {
            put("op", "delete"); put("coll", "assignments"); put("ids", JsonArray(removedA.map { kotlinx.serialization.json.JsonPrimitive(it) }))
        }, buildJsonObject {
            put("op", "delete"); put("coll", "files"); put("ids", JsonArray(removedF.map { kotlinx.serialization.json.JsonPrimitive(it.id) }))
        }))
    }

    private fun upsertCourseOp(c: Course): JsonObject = buildJsonObject {
        put("op", "upsert"); put("coll", "courses")
        put("items", JsonArray(listOf(json.encodeToJsonElement(Course.serializer(), c))))
    }

    /** 标完成/未完成（我的作业） */
    suspend fun toggleDone(a: Assignment) {
        val b = a.copy(status = if (a.status == "done") "pending" else "done")
        mutate { it.copy(assignments = it.assignments.map { x -> if (x.id == b.id) b else x }) }
        pushOps(listOf(upsertOp(assignmentJson(b))))
    }

    /** 归档（我的作业）：从待办流收起，云端保留可在归档找回 */
    suspend fun archive(a: Assignment) {
        val b = a.copy(archived = true)
        mutate { it.copy(assignments = it.assignments.map { x -> if (x.id == b.id) b else x }) }
        pushOps(listOf(upsertOp(assignmentJson(b))))
    }

    /** 删除（我的作业）：显式 id 白名单删除 */
    suspend fun delete(a: Assignment) {
        mutate { it.copy(assignments = it.assignments.filterNot { x -> x.id == a.id }) }
        pendingIds.add(a.id)
        pushOps(listOf(buildJsonObject {
            put("op", "delete"); put("coll", "assignments")
            put("ids", JsonArray(listOf(kotlinx.serialization.json.JsonPrimitive(a.id))))
        }))
    }

    /** 添加作业（课程 id 用 'personal' 表示个人待办，与 web 端一致） */
    suspend fun add(title: String, courseId: String, deadline: String?, requirement: String = "") {
        val a = Assignment(
            id = uid(), courseId = courseId, title = title.trim(),
            deadline = deadline?.takeIf { it.isNotBlank() },
            status = "pending", requirement = requirement, archived = false
        )
        mutate { it.copy(assignments = it.assignments + a) }
        pushOps(listOf(upsertOp(assignmentJson(a))))
    }

    /** 立即本地生效 + 后台推送：调用方秒回不等网络；失败 pushOps 会自动回滚重拉并 Toast */
    fun addFast(title: String, courseId: String, deadline: String?, requirement: String = "") {
        val a = Assignment(
            id = uid(), courseId = courseId, title = title.trim(),
            deadline = deadline?.takeIf { it.isNotBlank() },
            status = "pending", requirement = requirement, archived = false
        )
        mutate { it.copy(assignments = it.assignments + a) }
        bg.launch {
            if (!pushOps(listOf(upsertOp(assignmentJson(a)))))
                toast("保存失败：云端未同步（已恢复原状）")
        }
    }

    /** 编辑作业：同 id 整体 upsert，立即本地生效 + 后台推送 */
    fun updateFast(a: Assignment) {
        mutate { it.copy(assignments = it.assignments.map { x -> if (x.id == a.id) a else x }) }
        bg.launch {
            if (!pushOps(listOf(upsertOp(assignmentJson(a)))))
                toast("保存失败：云端未同步（已恢复原状）")
        }
    }

    private fun toast(msg: String) = runCatching {
        android.widget.Toast.makeText(Prefs.appCtx, msg, android.widget.Toast.LENGTH_SHORT).show()
    }

    /** 班级同步项的个人完成状态（只影响自己，不回写共享板） */
    suspend fun setSyncStatus(id: String, status: String) {
        mutate { it.copy(syncStatus = it.syncStatus + (id to status)) }
        pushOps(listOf(buildJsonObject {
            put("op", "syncStatus")
            put("entries", buildJsonObject { put(id, status) })
        }))
    }

    suspend fun toggleSynced(id: String) {
        val cur = data?.syncStatus?.get(id)
        if (cur == "archived") return
        setSyncStatus(id, if (cur == "done") "pending" else "done")
    }

    suspend fun archiveSynced(id: String) {
        if (data?.syncStatus?.get(id) == "archived") return
        setSyncStatus(id, "archived")
    }

    /** 学期第一周周一（本地+云端漫游），格式 yyyy-MM-dd */
    suspend fun setSemStart(date: String) {
        semStart = date
        Prefs.localSemStart = date
        runCatching { Api.putSemStart(date) }
    }

    /* ---------- 内部 ---------- */

    private fun mutate(f: (CloudData) -> CloudData) { data = data?.let(f) }

    private fun assignmentJson(a: Assignment): JsonObject =
        json.encodeToJsonElement(Assignment.serializer(), a).jsonObject

    private fun upsertOp(item: JsonObject): JsonObject = buildJsonObject {
        put("op", "upsert"); put("coll", "assignments")
        put("items", JsonArray(listOf(item)))
    }

    private suspend fun pushOps(ops: List<JsonObject>): Boolean {
        return try {
            val body = buildJsonObject { put("ops", JsonArray(ops)) }
            val r = Api.pushOps(body.toString())
            // 采纳权威快照（过滤在途删除），并顺带重拉共享板（新课程可能刚进云端）
            r.data?.let { c ->
                data = c.copy(
                    courses = c.courses.filter { it.id !in pendingIds },
                    assignments = c.assignments.filter { it.id !in pendingIds },
                    files = c.files.filter { it.id !in pendingIds }
                )
            }
            pullSync()
            WidgetSync.saveCurrent()   // 待办数变化同步到组件
            true
        } catch (e: Exception) {
            error = "云端同步失败：${e.message}（稍后自动重拉）"
            delay(600)
            refresh()
            false
        }
    }
}
