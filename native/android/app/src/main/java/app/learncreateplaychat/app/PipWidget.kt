/*
 * What it does: Shows Pip on the home screen and opens the app on tap.
 * Branch: main
 * Connects to: MainActivity.kt, pip_home.xml
 */
package app.learncreateplaychat.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

const val OPEN_PIP = "app.learncreateplaychat.app.OPEN_PIP"

class PipWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val open = Intent(context, MainActivity::class.java).apply {
            action = OPEN_PIP
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        val launch = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE)
        val poses = listOf(R.drawable.pip_wave, R.drawable.pip_run, R.drawable.pip_cheer, R.drawable.pip_step)
        for (id in ids) {
            val view = RemoteViews(context.packageName, R.layout.pip_home)
            view.setImageViewResource(R.id.pip, poses[id % poses.size])
            view.setOnClickPendingIntent(R.id.pip, launch)
            manager.updateAppWidget(id, view)
        }
    }
}
