package co.bolsillo.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;

import java.util.Calendar;

/** Recordatorio de la noche: "Tienes N movimientos por revisar". También se reprograma al prender el celular. */
public class Recordatorio extends BroadcastReceiver {
    static final String CANAL = "recordatorios";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(NotiBancoService.PREFS, Context.MODE_PRIVATE);
    }

    static boolean activo(Context c) { return prefs(c).getBoolean("rec_activo", false); }
    static int hora(Context c) { return prefs(c).getInt("rec_hora", 20); }

    private static PendingIntent alarma(Context c) {
        Intent i = new Intent(c, Recordatorio.class).setAction("co.bolsillo.app.RECORDAR");
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void programar(Context c) {
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = alarma(c);
            am.cancel(pi);
            if (!activo(c)) return;
            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, hora(c));
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
            if (cal.getTimeInMillis() <= System.currentTimeMillis() + 60_000) cal.add(Calendar.DAY_OF_YEAR, 1);
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
        } catch (Exception ignored) {
        }
    }

    static int pendientes(Context c) {
        int n = prefs(c).getInt("pend_js", 0);
        try {
            n += new JSONArray(prefs(c).getString(NotiBancoService.KEY, "[]")).length();
        } catch (Exception ignored) {
        }
        return n;
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent == null ? null : intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || "android.intent.action.MY_PACKAGE_REPLACED".equals(a)) {
            programar(c);
            return;
        }
        try {
            int n = pendientes(c);
            String cobros = cobrosHoy(c);
            if (activo(c) && (n > 0 || cobros != null)) avisar(c, n, cobros);
        } catch (Exception ignored) {
        }
        programar(c);
    }

    /** "Hoy Paula debe pagarte $11.500" y quienes debían pagar ayer y no lo han hecho */
    static String cobrosHoy(Context c) {
        try {
            JSONArray a = new JSONArray(prefs(c).getString("cobros_js", "[]"));
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
            Calendar cal = Calendar.getInstance();
            String hoy = f.format(cal.getTime());
            cal.add(Calendar.DAY_OF_YEAR, -1);
            String ayer = f.format(cal.getTime());
            java.text.NumberFormat nf = java.text.NumberFormat.getIntegerInstance(new java.util.Locale("es", "CO"));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < a.length(); i++) {
                org.json.JSONObject o = a.getJSONObject(i);
                String fe = o.optString("f"), nom = o.optString("n");
                String monto = "$" + nf.format(o.optLong("s"));
                if (fe.equals(hoy)) sb.append(sb.length() > 0 ? "\n" : "").append("Hoy ").append(nom).append(" debe pagarte ").append(monto);
                else if (fe.equals(ayer)) sb.append(sb.length() > 0 ? "\n" : "").append(nom).append(" debía pagarte ayer ").append(monto);
            }
            return sb.length() > 0 ? sb.toString() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static void avisar(Context c, int n, String cobros) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null)
            nm.createNotificationChannel(new NotificationChannel(CANAL, "Recordatorios", NotificationManager.IMPORTANCE_DEFAULT));
        Intent abrir = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 2, abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String mov = n <= 0 ? null : n == 1 ? "Tienes 1 movimiento por revisar." : "Tienes " + n + " movimientos por revisar.";
        String txt = cobros == null ? mov + " Tócalo para agregarlos." : (mov == null ? cobros : cobros + "\n" + mov);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CANAL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(cobros != null ? "Bolsillo · cobros" : "Bolsillo")
            .setContentText(txt)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(txt))
            .setContentIntent(pi)
            .setAutoCancel(true);
        if (NotificationManagerCompat.from(c).areNotificationsEnabled()) nm.notify(7, b.build());
    }
}
