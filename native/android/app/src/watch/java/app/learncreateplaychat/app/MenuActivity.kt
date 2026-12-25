/*
 * What it does: The site's main places as Wear OS screens: votes, chat, lessons, people and account.
 * Branch: main
 * Connects to: SiteClient.kt, PipActivity.kt, native/ios/PipCompanion/SiteScreens.swift
 */
package app.learncreateplaychat.app

import android.app.Activity
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.Executors
import kotlin.math.abs

class MenuActivity : Activity() {
    private lateinit var site: SiteClient
    private lateinit var page: ScrollView
    private lateinit var column: LinearLayout
    private val screenThread = Handler(Looper.getMainLooper())
    private val network = Executors.newSingleThreadExecutor()

    /** The screens that Back returns to. The last one is showing. */
    private val screens = ArrayDeque<() -> Unit>()
    /** Goes up each time the screen changes, so a slow answer never draws on the wrong screen. */
    private var screenNumber = 0
    private var isOpen = false
    private var roster = JSONObject()
    private var peopleButton: Button? = null
    private val checkInAgain = Runnable { checkIn() }
    /** Asks for new messages while a chat room is showing. */
    private var chatRefresh: Runnable? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        site = SiteClient(this)
        val margin = resources.displayMetrics.widthPixels / if (resources.configuration.isScreenRound) 6 else 16
        column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(margin, margin, margin, margin)
        }
        page = ScrollView(this).apply {
            setBackgroundColor(Color.BLACK)
            // Lets a turning crown or bezel scroll the page.
            isFocusableInTouchMode = true
            addView(column)
        }
        setContentView(page)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { goBack() }
        }
        open { showMenu() }
    }

    override fun onStart() {
        super.onStart()
        isOpen = true
        network.execute { site.startVisit() }
        checkIn()
        // Chat stops asking while the watch sleeps, so start it again.
        chatRefresh?.run()
    }

    override fun onStop() {
        super.onStop()
        isOpen = false
        screenThread.removeCallbacks(checkInAgain)
        chatRefresh?.let(screenThread::removeCallbacks)
        network.execute { runCatching { site.leave() } }
    }

    override fun onDestroy() {
        super.onDestroy()
        // Requests that already started, such as the leave message, still finish.
        network.shutdown()
    }

    // MARK: Moving between screens

    private fun open(screen: () -> Unit) {
        screens.addLast(screen)
        redraw()
    }

    private fun redraw() {
        screenNumber += 1
        chatRefresh?.let(screenThread::removeCallbacks)
        chatRefresh = null
        column.removeAllViews()
        screens.last()()
        page.scrollTo(0, 0)
        page.requestFocus()
    }

    private fun goBack() {
        if (screens.size > 1) {
            screens.removeLast()
            redraw()
        } else {
            finish()
        }
    }

    /** Older watches (before Android 13) call this. Newer ones use the callback from onCreate. */
    @Deprecated("Replaced by onBackInvokedDispatcher on newer watches.")
    override fun onBackPressed() = goBack()

    private val swipes by lazy {
        GestureDetector(this, object : GestureDetector.SimpleOnGestureListener() {
            override fun onFling(start: MotionEvent?, end: MotionEvent, speedX: Float, speedY: Float): Boolean {
                val distance = end.x - (start?.x ?: end.x)
                val isSwipeRight = distance > page.width / 4 && speedX > 2 * abs(speedY)
                if (isSwipeRight) goBack()
                return isSwipeRight
            }
        })
    }

    /** Swiping right goes back, as people expect on a watch. Scrolling and buttons still work. */
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (!swipes.onTouchEvent(event)) return super.dispatchTouchEvent(event)
        event.action = MotionEvent.ACTION_CANCEL
        super.dispatchTouchEvent(event)
        return true
    }

    // MARK: Building blocks

    private fun words(text: String, bold: Boolean = false): TextView = TextView(this).apply {
        this.text = text
        textSize = if (bold) 16f else 14f
        gravity = Gravity.CENTER
        setTextColor(Color.WHITE)
        if (bold) paint.isFakeBoldText = true
        column.addView(this)
    }

    private fun button(label: String, press: () -> Unit): Button = Button(this).apply {
        text = label
        isAllCaps = false
        minHeight = (48 * resources.displayMetrics.density).toInt()
        setTextColor(Color.WHITE)
        val density = resources.displayMetrics.density
        val shape = GradientDrawable().apply {
            setColor(BUTTON_COLOR)
            cornerRadius = 24 * density
        }
        background = RippleDrawable(ColorStateList.valueOf(Color.LTGRAY), shape, null)
        setOnClickListener { press() }
        val size = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        size.topMargin = (6 * density).toInt()
        column.addView(this, size)
    }

    /** Asks the site in the background, then draws the answer if the same screen is still open. */
    private fun <Answer> ask(question: () -> Answer, failed: ((String) -> Unit)? = null, draw: (Answer) -> Unit) {
        val asked = screenNumber
        if (network.isShutdown) return
        network.execute {
            val answer = runCatching(question)
            screenThread.post {
                if (asked != screenNumber || isDestroyed) return@post
                answer.onSuccess(draw).onFailure { problem ->
                    val reason = t(if (problem is SiteException) problem.message!! else "Check your internet connection and try again.")
                    if (failed != null) failed(reason) else showProblem(reason)
                }
            }
        }
    }

    private fun showProblem(reason: String) {
        words(reason)
        button(t("Try again")) { redraw() }
    }

    private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }

    /** Android's own optString turns an empty JSON value into the word "null". */
    private fun JSONObject.textOrNull(name: String): String? = if (isNull(name)) null else getString(name)

    // MARK: Screens

    private fun showMenu() {
        words("Learn Create Play Chat", bold = true)
        place(t("Votes"), "home") { showVotes() }
        place(t("Chat"), "community") { showRooms() }
        place(t("Lessons"), "sessions") { showLessons() }
        button(t("Pip and quizzes")) { startActivity(Intent(this, PipActivity::class.java)) }
        peopleButton = place(peopleLabel(), "home", redrawAfter = true) { showPeople() }
        place(t("Account"), "account") { showAccount() }
    }

    private fun peopleLabel() = "${t("Who is here now")} · ${roster.optInt("total")}"

    private fun place(
        label: String, section: String, redrawAfter: Boolean = false, screen: () -> Unit,
    ): Button = button(label) {
        site.section = section
        open(screen)
        checkIn(redrawAfter)
    }

    private fun showVotes() {
        words(t("Votes"), bold = true)
        ask({ JSONObject(site.load("/api/governance?sync=0")) }) { list ->
            val open = list.getJSONArray("proposals").objects().filter { proposal ->
                proposal.isNull("finalOutcome") && proposal.optString("githubState") !in listOf("merged", "closed")
            }
            if (open.isEmpty()) words(t("Nothing to vote on right now."))
            for (proposal in open) {
                button("${proposal.getString("title")}\n${voteCounts(proposal)}") {
                    open { showProposal(proposal, list.getInt("threshold"), list.getBoolean("canVote")) }
                }
            }
        }
    }

    /** The invisible marks keep each number beside its own thumb in languages that read from right to left. */
    private fun voteCounts(proposal: JSONObject) =
        "\u2066👍 ${proposal.getInt("approvals")} · 👎 ${proposal.getInt("rejections")}\u2069"

    private fun showProposal(proposal: JSONObject, needed: Int, canVote: Boolean) {
        words(proposal.getString("title"), bold = true)
        proposal.textOrNull("summary")?.let { words(it) }
        if (proposal.textOrNull("ownerDecision") == "paused") words(t("Paused for safety"))
        words("${voteCounts(proposal)} · ${t("{count} needed", "count" to needed)}")
        if (!canVote) {
            words(t("Sign in with GitHub in Account to vote. One account, one vote."))
            return
        }
        val send = { vote: String ->
            val change = JSONObject().put("proposalId", proposal.getString("id")).put("vote", vote)
            ask({ JSONObject(site.load("/api/governance/vote", change)) }, failed = { words(it) }) { answer ->
                screens.removeLast()
                open { showProposal(answer.getJSONObject("proposal"), needed, true) }
            }
        }
        val myVote = proposal.textOrNull("myVote")
        for ((vote, label) in listOf("approve" to t("Approve"), "reject" to t("Reject"))) {
            val isMine = vote == myVote
            button(if (isMine) "✓ " + t("{choice} (tap to undo)", "choice" to label) else label) { send(if (isMine) "clear" else vote) }
        }
        if (!proposal.isNull("confirmUntil") && myVote != null && !proposal.optBoolean("myConfirmed")) {
            button(t("Confirm my vote")) { send("confirm") }
        }
    }

    private fun showRooms() {
        words(t("Chat"), bold = true)
        ask({
            site.startSession()
            JSONObject(site.load("/api/rooms")).getJSONArray("rooms").objects()
        }) { rooms ->
            // Voice rooms and rooms on Discord or Telegram need a bigger device.
            for (room in rooms.filter { it.isNull("provider") && it.getString("kind") != "voice" && it.optInt("hidden") == 0 }) {
                button(t(room.getString("name"))) { open { showRoom(room) } }
            }
        }
    }

    private fun showRoom(room: JSONObject) {
        words(t(room.getString("name")), bold = true)
        val conversation = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        column.addView(conversation)
        val problem = words("")
        val draft = EditText(this).apply {
            hint = t("Write a message")
            setTextColor(Color.WHITE)
            setHintTextColor(Color.LTGRAY)
        }
        column.addView(draft, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        val roomId = room.getString("id")
        var newest = 0L

        fun add(answer: JSONObject): Int {
            val messages = answer.getJSONArray("messages").objects()
            for (message in messages.filter { it.getLong("id") > newest }) {
                newest = message.getLong("id")
                conversation.addView(TextView(this).apply {
                    text = "${message.textOrNull("logo") ?: "👤"} ${message.getString("author")}\n${message.getString("body")}\n"
                    setTextColor(Color.WHITE)
                })
                // A small screen only needs the recent part of the conversation.
                if (conversation.childCount > MESSAGES_PER_ANSWER) conversation.removeViewAt(0)
                page.post { page.scrollTo(0, conversation.bottom - page.height / 2) }
            }
            return messages.size
        }

        fun refresh() {
            val address = "/api/messages?room=${URLEncoder.encode(roomId, "UTF-8")}&after=$newest"
            ask({ JSONObject(site.load(address)) }, failed = { problem.text = it; refreshChatLater() }) { answer ->
                problem.text = ""
                // A full answer means that more messages are waiting.
                if (add(answer) == MESSAGES_PER_ANSWER) refresh() else refreshChatLater()
            }
        }

        lateinit var sendButton: Button
        sendButton = button(t("Send")) {
            val message = draft.text.toString().trim()
            if (message.isEmpty()) return@button
            sendButton.isEnabled = false
            val change = JSONObject().put("room", roomId).put("message", message).put("after", newest)
            ask({ JSONObject(site.load("/api/messages", change)) }, failed = {
                sendButton.isEnabled = true
                problem.text = it
            }) { answer ->
                sendButton.isEnabled = true
                draft.text.clear()
                add(answer)
            }
        }
        chatRefresh = Runnable { refresh() }
        refresh()
    }

    private fun refreshChatLater() {
        val refresh = chatRefresh ?: return
        // Only one refresh may wait at a time, also when the watch wakes up during a slow answer.
        screenThread.removeCallbacks(refresh)
        if (isOpen) screenThread.postDelayed(refresh, CHAT_REFRESH_MILLISECONDS)
    }

    private fun showLessons() {
        words(t("Lessons"), bold = true)
        // The lessons are part of the app, so they also work without internet.
        val lessons = JSONArray(assets.open("lessons.json").bufferedReader().use { it.readText() })
        for (lesson in lessons.objects()) {
            button(t(lesson.getString("subject"))) {
                open {
                    words(t(lesson.getString("title")), bold = true)
                    words(t(lesson.getString("idea")))
                    val frames = lesson.getJSONArray("frames")
                    for (index in 0 until frames.length()) words("\n" + t(frames.getString(index)))
                }
            }
        }
    }

    private fun showPeople() {
        words(t("{count} here now", "count" to roster.optInt("total")), bold = true)
        for (visitor in roster.optJSONArray("visitors")?.objects() ?: emptyList()) {
            val you = if (visitor.optBoolean("isYou")) " ${t("(you)")}" else ""
            val places = visitor.getJSONArray("locations").objects().joinToString("\n") { placeLabel(it) }
            words("\n${visitor.getString("logo")} ${t(visitor.getString("label"))}$you\n$places")
        }
        words("\n${t("Show me as")}")
        for ((mode, label) in listOf("auto" to "My setting", "anonymous" to "Anonymous", "guest" to "Guest", "account" to "Account")) {
            button(if (mode == site.privacyMode) "✓ ${t(label)}" else t(label)) {
                site.privacyMode = mode
                checkIn(redrawAfter = true)
            }
        }
    }

    private fun placeLabel(place: JSONObject): String {
        val section = place.getString("section")
        val name = SECTION_NAMES[section] ?: section.replaceFirstChar { it.uppercase() }
        val device = place.optJSONObject("device")?.optString("os")
        return if (device == null) t(name) else "${t(name)} · ${DEVICE_NAMES[device] ?: t("Device")}"
    }

    private fun showAccount() {
        words(t("Account"), bold = true)
        ask({ site.startSession() }) { session ->
            words(session.getString("name"))
            if (session.getBoolean("account")) {
                button(t("Sign out")) {
                    ask({ site.signOut() }, failed = { words(it) }) { redraw() }
                }
            } else {
                button(t("Sign in with GitHub")) { open { showSignInCode() } }
            }
        }
    }

    private fun showSignInCode() {
        ask({ JSONObject(site.load("/api/account/device/start", JSONObject())) }) { start ->
            words(t("On your phone, open github.com/login/device and type:"))
            words(start.getString("userCode"), bold = true)
            val endsAt = System.currentTimeMillis() + start.getLong("expiresIn") * 1000
            waitForSignIn(start.getString("state"), start.getLong("interval"), endsAt)
        }
    }

    private fun waitForSignIn(state: String, seconds: Long, endsAt: Long) {
        val shown = screenNumber
        screenThread.postDelayed({
            if (shown != screenNumber || isDestroyed) return@postDelayed
            if (System.currentTimeMillis() > endsAt) {
                showProblem(t("That code expired. Try again."))
                return@postDelayed
            }
            val question = JSONObject().put("state", state).put("app", true)
            ask({
                try {
                    JSONObject(site.load("/api/account/device/poll", question))
                } catch (problem: IOException) {
                    // The code is still good after a short connection problem, so keep waiting.
                    if (!isPassingProblem(problem)) throw problem
                    JSONObject().put("pending", true)
                }
            }) { answer ->
                if (answer.getBoolean("pending")) {
                    waitForSignIn(state, answer.optLong("interval", seconds).coerceAtLeast(1), endsAt)
                } else {
                    screens.removeLast()
                    redraw()
                    checkIn()
                }
            }
        }, seconds * 1000)
    }

    // MARK: Who is here now

    private fun checkIn(redrawAfter: Boolean = false) {
        screenThread.removeCallbacks(checkInAgain)
        if (!isOpen || network.isShutdown) return
        val shown = screenNumber
        network.execute {
            val answer = runCatching { site.checkIn() }
            screenThread.post {
                if (!isOpen) return@post
                answer.onSuccess { roster = it }
                peopleButton?.text = peopleLabel()
                if (shown == screenNumber && redrawAfter) redraw()
                screenThread.removeCallbacks(checkInAgain)
                screenThread.postDelayed(checkInAgain, CHECK_IN_MILLISECONDS)
            }
        }
    }

    private companion object {
        /** The site's purple. White words on it stay easy to read. */
        val BUTTON_COLOR = Color.parseColor("#6040AE")
        const val CHECK_IN_MILLISECONDS = 10_000L
        const val CHAT_REFRESH_MILLISECONDS = 5_000L
        /** The server sends at most this many messages at once (see room_messages in community/server.py). */
        const val MESSAGES_PER_ANSWER = 100
        val SECTION_NAMES = mapOf(
            "home" to "Town Square", "sessions" to "Explore", "community" to "Room Hub",
            "commons" to "3D Commons", "account" to "Account", "music" to "Listening Room",
        )
        val DEVICE_NAMES = mapOf(
            "windows" to "Windows", "macos" to "macOS", "linux" to "Linux", "ios" to "iOS", "android" to "Android",
            "watchos" to "Apple Watch", "tvos" to "Apple TV", "wearos" to "Wear OS", "cli" to "CLI",
        )
    }
}
