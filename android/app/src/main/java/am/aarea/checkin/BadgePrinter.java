package am.aarea.checkin;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

final class BadgePrinter {
    static final int WIDTH_MM = 75;
    static final int HEIGHT_MM = 47;
    // A 203 dpi printhead uses 8 dots/mm. The 600-dot row packs into 75 complete bytes.
    private static final int DOTS_PER_MM = 8;
    private static final int WIDTH = WIDTH_MM * DOTS_PER_MM;
    private static final int HEIGHT = HEIGHT_MM * DOTS_PER_MM;
    private static final int MARGIN = 3 * DOTS_PER_MM;
    private static final char[] HEX = "0123456789ABCDEF".toCharArray();
    private static final Pattern ARMENIAN = Pattern.compile("[\u0530-\u058f\ufb13-\ufb17]");

    static void send(AssetManager assets, String ip, int port, CheckInApi.Badge badge) throws IOException {
        byte[] job = render(assets, badge).getBytes(StandardCharsets.US_ASCII);
        sendJob(ip, port, job);
    }

    static void sendJob(String ip, int port, byte[] job) throws IOException {
        ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
        AtomicBoolean expired = new AtomicBoolean();
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(ip, port), 4500);
            ScheduledFuture<?> timeout = timer.schedule(() -> {
                expired.set(true);
                try { socket.close(); } catch (IOException ignored) { }
            }, 8, TimeUnit.SECONDS);
            try {
                socket.getOutputStream().write(job);
                socket.getOutputStream().flush();
                if (expired.get()) throw new IOException("Printer connection timed out.");
            } finally {
                timeout.cancel(false);
            }
        } finally {
            timer.shutdownNow();
        }
    }

    static String render(AssetManager assets, CheckInApi.Badge badge) {
        Bitmap image = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
        try {
            Canvas canvas = new Canvas(image);
            canvas.drawColor(Color.WHITE);
            drawText(canvas, assets, badge.name, 24, 140, 56, Typeface.BOLD);
            Paint divider = new Paint();
            divider.setColor(Color.BLACK);
            canvas.drawRect(MARGIN, 180, MARGIN + 88, 184, divider);
            drawText(canvas, assets, badge.company, 196, 76, 38, Typeface.BOLD);
            drawText(canvas, assets, badge.title, 280, 72, 34, Typeface.NORMAL);
            int stride = WIDTH / 8;
            int count = stride * HEIGHT;
            StringBuilder zpl = new StringBuilder(count * 2 + 100);
            zpl.append("^XA^PW").append(WIDTH).append("^LL").append(HEIGHT)
                .append("^LH0,0^FO0,0^GFA,").append(count).append(',').append(count)
                .append(',').append(stride).append(',');
            int[] row = new int[WIDTH];
            for (int y = 0; y < HEIGHT; y++) {
                image.getPixels(row, 0, WIDTH, 0, y, WIDTH, 1);
                for (int x = 0; x < WIDTH; x += 8) {
                    int bits = 0;
                    for (int bit = 0; bit < 8; bit++) {
                        if (Color.red(row[x + bit]) < 145) bits |= 128 >> bit;
                    }
                    zpl.append(HEX[bits >>> 4]).append(HEX[bits & 15]);
                }
            }
            return zpl.append("^FS^PQ1^XZ").toString();
        } finally {
            image.recycle();
        }
    }

    private static void drawText(Canvas canvas, AssetManager assets, String value, int top, int height, int maxSize, int style) {
        TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.BLACK);
        if (ARMENIAN.matcher(value).find()) {
            String weight = style == Typeface.BOLD ? "Bold" : "Regular";
            paint.setTypeface(Typeface.createFromAsset(assets, "fonts/NotoSansArmenian-" + weight + ".ttf"));
        } else {
            paint.setTypeface(Typeface.create("sans-serif", style));
        }
        int width = WIDTH - 2 * MARGIN;
        String text = value.trim().replaceAll("\\s+", " ");
        StaticLayout layout;
        int size = maxSize;
        do {
            paint.setTextSize(size);
            layout = StaticLayout.Builder.obtain(text, 0, text.length(), paint, width)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setIncludePad(false)
                .setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE).build();
            size -= 1;
        } while (size >= 7 && layout.getHeight() > height);
        canvas.save();
        canvas.clipRect(MARGIN, top, MARGIN + width, top + height);
        canvas.translate(MARGIN, top + Math.max(0, (height - layout.getHeight()) / 2f));
        layout.draw(canvas);
        canvas.restore();
    }
}
