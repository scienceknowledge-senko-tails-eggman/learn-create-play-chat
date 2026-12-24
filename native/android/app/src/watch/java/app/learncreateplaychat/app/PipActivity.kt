/*
 * What it does: Plays short offline quizzes with Pip on Wear OS.
 * Branch: main
 * Connects to: pillars/learn/lessons.json, native/ios/PipCompanion/PipCompanion.swift
 */
package app.learncreateplaychat.app

import android.animation.ValueAnimator
import android.app.Activity
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray

class PipActivity : Activity() {
    private val preferences by lazy { getPreferences(MODE_PRIVATE) }
    private val lessons by lazy {
        JSONArray(assets.open("lessons.json").bufferedReader().use { it.readText() })
    }
    private var outfit = 0
    private var question = 0
    private lateinit var page: ScrollView
    private lateinit var column: LinearLayout
    private lateinit var pip: ImageButton

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        outfit = preferences.getInt("outfit", 0)
        question = preferences.getInt("question", 0) % lessons.length()
        val screen = resources.displayMetrics
        val margin = screen.widthPixels / if (resources.configuration.isScreenRound) 6 else 16
        column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(margin, margin, margin, margin)
        }
        page = ScrollView(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(column)
        }
        setContentView(page)
        pip = ImageButton(this).apply {
            contentDescription = t("Change Pip’s outfit")
            setBackgroundColor(Color.TRANSPARENT)
            setPadding(0, 0, 0, 0)
            setOnClickListener {
                outfit = (outfit + 1) % 3
                preferences.edit().putInt("outfit", outfit).apply()
                pose("run")
            }
        }
        showQuestion()
    }

    private fun pose(action: String) {
        assets.open("watch-pip-$outfit-$action.png").use {
            pip.setImageBitmap(BitmapFactory.decodeStream(it))
        }
        if (action != "wave" && ValueAnimator.areAnimatorsEnabled()) {
            pip.animate().translationY(-pip.height / 5f).setDuration(130).withEndAction {
                pip.animate().translationY(0f).setDuration(150).start()
            }.start()
        }
    }

    private fun message(words: String) {
        column.addView(TextView(this).apply {
            text = words
            textSize = 16f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
        })
    }

    private fun choice(words: String, select: () -> Unit) {
        column.addView(Button(this).apply {
            text = words
            isAllCaps = false
            minHeight = (48 * resources.displayMetrics.density).toInt()
            setOnClickListener { select() }
        }, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    }

    private fun showQuestion(answer: Int? = null) {
        val lesson = lessons.getJSONObject(question)
        val choices = lesson.getJSONArray("choices")
        column.removeAllViews()
        val size = (58 * resources.displayMetrics.density).toInt()
        column.addView(pip, size, size)
        if (answer == null) {
            pose("wave")
            message(t(lesson.getString("prompt")))
            for (index in 0 until choices.length()) {
                choice(t(choices.getJSONArray(index).getString(0))) { showQuestion(index) }
            }
        } else {
            val correct = answer == lesson.getInt("correct")
            pose(if (correct) "cheer" else "step")
            message(t(if (correct) "Correct!" else "Try another answer"))
            message(t(choices.getJSONArray(answer).getString(1)))
            choice(t(if (correct) "Next question" else "Try again")) {
                if (correct) {
                    question = (question + 1) % lessons.length()
                    preferences.edit().putInt("question", question).apply()
                }
                showQuestion()
            }
        }
        page.post { page.scrollTo(0, 0) }
    }
}
