package com.therealadamm.lifehub;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** The last five nights and tonight as dots on the line, with a mic that goes straight to talking. */
public class LifeWidget extends AppWidgetProvider {

    static final String PREFS = "life-widget";

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        draw(c, m, m.getAppWidgetIds(new ComponentName(c, LifeWidget.class)));
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        draw(c, m, ids);
    }

    private static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids.length == 0) return;
        String saved = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("written", "");
        Set<String> written = new HashSet<>(Arrays.asList(saved.split(",")));
        LocalDate today = LocalDateTime.now().minusHours(4).toLocalDate(); // same 4am rule as core.js
        boolean tonight = written.contains(today.toString());
        LocalDate d = tonight ? today : today.minusDays(1);
        if (!written.contains(d.toString()) && written.contains(d.minusDays(1).toString())) d = d.minusDays(1); // one day late is allowed
        int n = 0;
        while (written.contains(d.toString())) {
            n++;
            d = d.minusDays(1);
        }

        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.life_widget);
        v.setTextViewText(R.id.title, n > 1 ? n + " nights in a row" : tonight ? "Tonight is written" : "How was today?");
        v.setTextViewText(R.id.sub, tonight ? "Tonight is on the line" : "Tonight isn't written yet");
        v.setImageViewBitmap(R.id.line, line(c, written, today));
        v.setImageViewResource(R.id.mic, tonight ? R.drawable.ic_check : R.drawable.ic_mic);
        v.setContentDescription(R.id.mic, tonight ? "Open LifeHub" : "Talk about today");
        v.setOnClickPendingIntent(R.id.root, open(c, false));
        v.setOnClickPendingIntent(R.id.mic, open(c, !tonight));
        m.updateAppWidget(ids, v);
    }

    private static PendingIntent open(Context c, boolean talk) {
        Intent i = new Intent(c, MainActivity.class).setAction(talk ? "talk" : "open").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (talk) i.putExtra("open", "talk");
        return PendingIntent.getActivity(c, talk ? 1 : 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Bitmap line(Context c, Set<String> written, LocalDate today) {
        float s = c.getResources().getDisplayMetrics().density;
        Bitmap b = Bitmap.createBitmap((int) (200 * s), (int) (24 * s), Bitmap.Config.ARGB_8888);
        Canvas k = new Canvas(b);
        k.scale(s, s);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(4);
        p.setColor(0xFFF59A2E);
        Path w = new Path();
        w.moveTo(12, 12);
        for (int i = 0; i < 5; i++) {
            float x = 12 + i * 35;
            w.quadTo(x + 17.5f, i % 2 == 0 ? 5 : 19, x + 35, 12);
        }
        k.drawPath(w, p);
        for (int i = 0; i < 6; i++) {
            boolean on = written.contains(today.minusDays(5 - i).toString());
            float x = 12 + i * 35;
            p.setStyle(Paint.Style.FILL);
            p.setColor(0xFF17100A);
            k.drawCircle(x, 12, 9, p);
            p.setColor(on ? 0xFFF5E8CF : 0xFF17100A);
            k.drawCircle(x, 12, 6, p);
            if (!on) {
                p.setStyle(Paint.Style.STROKE);
                p.setStrokeWidth(3);
                p.setColor(i == 5 ? 0xFFF59A2E : 0xFF6B563C);
                k.drawCircle(x, 12, 6, p);
            }
        }
        return b;
    }
}
