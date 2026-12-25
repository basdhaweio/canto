package io.basdhaweio.canto

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Word of the day on the home screen. The page picks the words (js/plan.js: one a day, every word once before any
// repeats) and hands over the next 30 days of them (MainActivity.Bridge.words), so the widget changes each morning
// with the app closed and needs no network. The system's 30-minute refresh carries it past midnight. A tap opens
// Canto on that word.
class WordWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        render(context)
    }

    companion object {
        fun render(ctx: Context) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, WordWidget::class.java))
            if (ids.isEmpty()) return
            val views = build(ctx)
            for (id in ids) mgr.updateAppWidget(id, views)
        }

        private fun build(ctx: Context): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget_word)
            val w = WordStore.today(ctx)
            if (w == null) {
                v.setTextViewText(R.id.word_zh, "粵")
                v.setTextViewText(R.id.word_jp, "")
                v.setTextViewText(R.id.word_en, if (WordStore.any(ctx)) "Open Canto for today's word" else "Open Canto once and this fills in")
                v.setTextViewText(R.id.word_unit, "")
                v.setViewVisibility(R.id.word_ex, View.GONE)
                v.setOnClickPendingIntent(R.id.word_root, open(ctx, "#/"))
                return v
            }
            v.setTextViewText(R.id.word_zh, w.optString("zh"))
            v.setTextViewText(R.id.word_jp, w.optString("jp"))
            v.setTextViewText(R.id.word_en, w.optString("en"))
            v.setTextViewText(R.id.word_unit, w.optString("unit"))
            val ex = w.optJSONObject("ex")
            val line = if (ex == null) "" else listOf(ex.optString("zh"), ex.optString("jp")).filter { it.isNotEmpty() }.joinToString("  ·  ")
            v.setTextViewText(R.id.word_ex, line)
            v.setViewVisibility(R.id.word_ex, if (line.isEmpty()) View.GONE else View.VISIBLE)
            v.setOnClickPendingIntent(R.id.word_root, open(ctx, "#/word/" + w.optString("id")))
            return v
        }

        private fun open(ctx: Context, hash: String): PendingIntent {
            val i = Intent(ctx, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse(LIVE_URL + hash))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return PendingIntent.getActivity(ctx, 40, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
    }
}

// The words the page last sent: {"v":1,"words":[{"d":"2027-01-05","id":…,"zh":…,"jp":…,"en":…,"unit":…,"ex":{…}}]}.
object WordStore {
    private const val FILE = "words"
    private const val KEY = "list"

    fun save(ctx: Context, json: String) {
        ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
    }

    private fun list(ctx: Context) = try {
        JSONObject(ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, null) ?: "{}").optJSONArray("words")
    } catch (e: Exception) { null }

    fun any(ctx: Context): Boolean = (list(ctx)?.length() ?: 0) > 0

    fun today(ctx: Context): JSONObject? {
        val arr = list(ctx) ?: return null
        val day = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            if (o.optString("d") == day) return o
        }
        return null
    }
}
