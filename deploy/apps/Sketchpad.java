package community.shared;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import java.awt.Graphics;
import java.awt.event.KeyAdapter;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferInt;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.LinkedBlockingQueue;
import javax.swing.JFrame;
import javax.swing.JPanel;
import javax.swing.SwingUtilities;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowConnectivityManager;
import org.robolectric.shadows.ShadowNetwork;
import org.robolectric.shadows.ShadowNetworkCapabilities;
import org.robolectric.shadows.ShadowNetworkInfo;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, manifest = Config.NONE)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class Sketchpad {
    public static void main(String[] args) {
        // Initialize AWT against Xvfb before the framework runner sets headless mode.
        java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getDefaultScreenDevice();
        org.junit.runner.JUnitCore.main("community.shared.Sketchpad");
    }

    static final int WIDTH = 1024, HEIGHT = 720, BAR = 92;
    static final Path NETWORK_FLAG = Path.of(".app-network");
    static final Path READY_FLAG = Path.of(".sketch-ready");
    private Network virtualNetwork;

    static boolean readNetworkOnline() {
        try {
            if (Files.exists(NETWORK_FLAG)) {
                String mode = Files.readString(NETWORK_FLAG, StandardCharsets.UTF_8).trim();
                return "allowlist".equals(mode) || "online".equals(mode);
            }
        } catch (Exception ignored) {
        }
        return Boolean.parseBoolean(System.getProperty("shared.network", "false"));
    }

    void configureNetwork(boolean online) {
        var app = RuntimeEnvironment.getApplication();
        Shadows.shadowOf(app).grantPermissions(
                Manifest.permission.INTERNET,
                Manifest.permission.ACCESS_NETWORK_STATE,
                Manifest.permission.ACCESS_WIFI_STATE);
        ConnectivityManager cm = (ConnectivityManager) app.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return;
        ShadowConnectivityManager scm = Shadows.shadowOf(cm);
        Network active = cm.getActiveNetwork();
        if (active == null) {
            if (virtualNetwork == null) virtualNetwork = ShadowNetwork.newInstance(100);
            active = virtualNetwork;
        }
        if (online) {
            NetworkInfo info = ShadowNetworkInfo.newInstance(
                    NetworkInfo.DetailedState.CONNECTED,
                    ConnectivityManager.TYPE_WIFI, 0, true, NetworkInfo.State.CONNECTED);
            NetworkCapabilities caps = ShadowNetworkCapabilities.newInstance();
            Shadows.shadowOf(caps).addTransportType(NetworkCapabilities.TRANSPORT_WIFI);
            Shadows.shadowOf(caps).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            Shadows.shadowOf(caps).addCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            Shadows.shadowOf(caps).addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
            scm.setActiveNetworkInfo(info);
            scm.setNetworkCapabilities(active, caps);
            scm.setDefaultNetworkActive(true);
        } else {
            NetworkInfo info = ShadowNetworkInfo.newInstance(
                    NetworkInfo.DetailedState.DISCONNECTED,
                    ConnectivityManager.TYPE_WIFI, 0, false, NetworkInfo.State.DISCONNECTED);
            NetworkCapabilities caps = ShadowNetworkCapabilities.newInstance();
            scm.setActiveNetworkInfo(info);
            scm.setNetworkCapabilities(active, caps);
            scm.setDefaultNetworkActive(false);
        }
    }

    static int mapKeyCode(int awtCode) {
        if (awtCode >= java.awt.event.KeyEvent.VK_A && awtCode <= java.awt.event.KeyEvent.VK_Z) {
            return KeyEvent.KEYCODE_A + (awtCode - java.awt.event.KeyEvent.VK_A);
        }
        if (awtCode >= java.awt.event.KeyEvent.VK_0 && awtCode <= java.awt.event.KeyEvent.VK_9) {
            return KeyEvent.KEYCODE_0 + (awtCode - java.awt.event.KeyEvent.VK_0);
        }
        return switch (awtCode) {
            case java.awt.event.KeyEvent.VK_ENTER -> KeyEvent.KEYCODE_ENTER;
            case java.awt.event.KeyEvent.VK_BACK_SPACE -> KeyEvent.KEYCODE_DEL;
            case java.awt.event.KeyEvent.VK_DELETE -> KeyEvent.KEYCODE_FORWARD_DEL;
            case java.awt.event.KeyEvent.VK_SPACE -> KeyEvent.KEYCODE_SPACE;
            case java.awt.event.KeyEvent.VK_TAB -> KeyEvent.KEYCODE_TAB;
            case java.awt.event.KeyEvent.VK_ESCAPE -> KeyEvent.KEYCODE_ESCAPE;
            case java.awt.event.KeyEvent.VK_LEFT -> KeyEvent.KEYCODE_DPAD_LEFT;
            case java.awt.event.KeyEvent.VK_RIGHT -> KeyEvent.KEYCODE_DPAD_RIGHT;
            case java.awt.event.KeyEvent.VK_UP -> KeyEvent.KEYCODE_DPAD_UP;
            case java.awt.event.KeyEvent.VK_DOWN -> KeyEvent.KEYCODE_DPAD_DOWN;
            case java.awt.event.KeyEvent.VK_PERIOD -> KeyEvent.KEYCODE_PERIOD;
            case java.awt.event.KeyEvent.VK_COMMA -> KeyEvent.KEYCODE_COMMA;
            case java.awt.event.KeyEvent.VK_SLASH -> KeyEvent.KEYCODE_SLASH;
            case java.awt.event.KeyEvent.VK_MINUS -> KeyEvent.KEYCODE_MINUS;
            case java.awt.event.KeyEvent.VK_EQUALS -> KeyEvent.KEYCODE_EQUALS;
            default -> KeyEvent.KEYCODE_UNKNOWN;
        };
    }

    static class DrawingView extends View {
        final int[] colors = {0xff29233e, 0xff7546d9, 0xff087cba, 0xff008563, 0xffee8029, 0xffdc366c};
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Bitmap paper = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
        final Canvas ink = new Canvas(paper);
        final ArrayDeque<Bitmap> history = new ArrayDeque<>();
        int selected = 1;
        float lastX, lastY;
        boolean drawing;

        DrawingView(Context context) {
            super(context);
            paper.eraseColor(Color.WHITE);
            paint.setStrokeCap(Paint.Cap.ROUND);
        }

        void remember() {
            if (history.size() == 12) history.removeFirst().recycle();
            history.addLast(paper.copy(Bitmap.Config.ARGB_8888, false));
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            float x = event.getX(), y = event.getY();
            if (event.getAction() == MotionEvent.ACTION_DOWN) {
                drawing = y >= BAR;
                if (!drawing) {
                    if (x < 408) selected = (int)x / 68;
                    else if (x >= 900) {
                        remember();
                        paper.eraseColor(Color.WHITE);
                    } else if (x >= 780 && !history.isEmpty()) {
                        Bitmap previous = history.removeLast();
                        ink.drawBitmap(previous, 0, 0, null);
                        previous.recycle();
                    } else if (x >= 640 && x < 780) selected = colors.length;
                    return true;
                }
                remember();
                lastX = x;
                lastY = y;
            }
            if (drawing) {
                boolean erase = selected == colors.length;
                paint.setColor(erase ? Color.WHITE : colors[selected]);
                paint.setStrokeWidth(erase ? 40 : 9);
                ink.drawPoint(x, y, paint);
                ink.drawLine(lastX, lastY, x, y, paint);
                lastX = x;
                lastY = y;
            }
            if (event.getAction() == MotionEvent.ACTION_UP) drawing = false;
            return true;
        }

        @Override protected void onDraw(Canvas canvas) {
            canvas.drawBitmap(paper, 0, 0, null);
            paint.setColor(0xfff2effc);
            canvas.drawRect(0, 0, WIDTH, BAR, paint);
            for (int i = 0; i < colors.length; i++) {
                int x = i * 68 + 34;
                paint.setColor(colors[i]);
                if (selected == i) {
                    canvas.drawCircle(x, 46, 29, paint);
                    paint.setColor(Color.WHITE);
                    canvas.drawCircle(x, 46, 26, paint);
                    paint.setColor(colors[i]);
                }
                canvas.drawCircle(x, 46, 21, paint);
            }
            paint.setTextSize(25);
            paint.setColor(0xff29233e);
            canvas.drawText(selected == colors.length ? "Erasing" : "Eraser", 665, 55, paint);
            canvas.drawText("Undo", 805, 55, paint);
            canvas.drawText("Clear", 925, 55, paint);
        }
    }

    static class WebReaderView extends View {
        static final String[] PRESETS = {"Science", "Solar System", "Linux", "Android", "Open-source software"};
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Handler mainHandler = new Handler(Looper.getMainLooper());
        final StringBuilder query = new StringBuilder("Science");
        String heading = "Android Wiki Reader";
        String subtitle = "Tap a topic or type a topic / https:// URL and press Enter";
        String body = "Loading article…";
        String status = "Ready";
        boolean loading;
        float scrollY;
        float dragStartY;
        float scrollStart;
        boolean dragging;

        WebReaderView(Context context) {
            super(context);
            fetchTopic("Science");
        }

        boolean isNetworkReady() {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        }

        void fetchTopic(String rawInput) {
            String trimmed = rawInput == null ? "" : rawInput.trim();
            if (trimmed.isEmpty()) return;
            scrollY = 0;
            if (!isNetworkReady()) {
                loading = false;
                heading = trimmed;
                subtitle = "Offline";
                status = "Network disabled";
                body = "Outbound networking is off for this session.\n\nSwitch Network access to Safe allowlist or Public internet, then tap Go or pick a topic again.";
                return;
            }
            loading = true;
            status = "Fetching…";
            boolean directUrl = trimmed.startsWith("https://") || trimmed.startsWith("http://");
            new Thread(() -> {
                try {
                    String target = directUrl
                            ? trimmed
                            : "https://en.wikipedia.org/api/rest_v1/page/summary/"
                                    + URLEncoder.encode(trimmed.replace(' ', '_'), StandardCharsets.UTF_8)
                                            .replace("+", "%20");
                    HttpURLConnection conn = (HttpURLConnection) URI.create(target).toURL().openConnection();
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(10000);
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestProperty("User-Agent", "LearnCreatePlayChat-SharedApps/1.0 (+https://learn-create-play-chat.vercel.app/)");
                    conn.setRequestProperty("Accept", directUrl ? "application/json, text/plain, text/html;q=0.8" : "application/json");
                    int code = conn.getResponseCode();
                    InputStream stream = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    StringBuilder response = new StringBuilder();
                    if (stream != null) {
                        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                            char[] buffer = new char[2048];
                            int n;
                            while ((n = reader.read(buffer)) != -1 && response.length() < 24000) {
                                response.append(buffer, 0, n);
                            }
                        }
                    }
                    String text = response.toString();
                    String nextTitle = trimmed;
                    String nextSub = "HTTP " + code;
                    String nextBody = text;
                    if (!directUrl && code >= 200 && code < 300) {
                        JSONObject json = new JSONObject(text);
                        nextTitle = json.optString("title", trimmed);
                        nextSub = json.optString("description", "Wikipedia summary");
                        nextBody = json.optString("extract", "No summary available.");
                    } else if (directUrl) {
                        String contentType = conn.getContentType();
                        nextSub = "HTTP " + code + (contentType != null ? " · " + contentType : "");
                        nextBody = text.replaceAll("<[^>]+>", " ").replaceAll("[ \\t\\r]+", " ").trim();
                        if (nextBody.isEmpty()) nextBody = "(Empty response body)";
                    }
                    final String fTitle = nextTitle;
                    final String fSub = nextSub;
                    final String fBody = nextBody;
                    mainHandler.post(() -> {
                        heading = fTitle;
                        subtitle = fSub;
                        body = fBody;
                        status = "Loaded";
                        loading = false;
                    });
                } catch (Exception error) {
                    String message = error.getClass().getSimpleName() + ": " + error.getMessage();
                    mainHandler.post(() -> {
                        heading = trimmed;
                        subtitle = "Request blocked or failed";
                        body = "Could not load \"" + trimmed + "\".\n\n" + message
                                + "\n\nIf you are in Safe allowlist mode, try an allowed domain (Wikipedia, GitHub, Archive.org, Open-Meteo) or switch to Public internet.";
                        status = "Error";
                        loading = false;
                    });
                }
            }, "android-web-reader").start();
        }

        void handleTypedChar(char ch) {
            if (ch == '\n' || ch == '\r') {
                fetchTopic(query.toString());
            } else if (ch == '\b') {
                if (query.length() > 0) query.deleteCharAt(query.length() - 1);
            } else if (ch >= 32 && ch < 127 && query.length() < 96) {
                query.append(ch);
            }
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            float x = event.getX(), y = event.getY();
            if (event.getAction() == MotionEvent.ACTION_DOWN) {
                if (y < 68) {
                    if (x >= 810 && x <= 905) {
                        fetchTopic(query.toString());
                    } else if (x >= 915 && x <= 1004) {
                        query.setLength(0);
                    }
                    dragging = false;
                    return true;
                }
                if (y >= 68 && y < 124) {
                    int col = Math.min(PRESETS.length - 1, Math.max(0, (int) ((x - 20) / 196)));
                    query.setLength(0);
                    query.append(PRESETS[col]);
                    fetchTopic(PRESETS[col]);
                    dragging = false;
                    return true;
                }
                dragging = true;
                dragStartY = y;
                scrollStart = scrollY;
                return true;
            }
            if (event.getAction() == MotionEvent.ACTION_MOVE && dragging) {
                scrollY = Math.max(0, scrollStart + (dragStartY - y));
                return true;
            }
            if (event.getAction() == MotionEvent.ACTION_UP) dragging = false;
            return true;
        }

        List<String> wrap(String text, float maxWidth) {
            List<String> lines = new ArrayList<>();
            for (String paragraph : text.split("\n")) {
                if (paragraph.isEmpty()) {
                    lines.add("");
                    continue;
                }
                StringBuilder line = new StringBuilder();
                for (String word : paragraph.split("\\s+")) {
                    String candidate = line.length() == 0 ? word : line + " " + word;
                    if (paint.measureText(candidate) <= maxWidth) {
                        line.setLength(0);
                        line.append(candidate);
                    } else {
                        if (line.length() > 0) lines.add(line.toString());
                        line.setLength(0);
                        line.append(word);
                    }
                }
                if (line.length() > 0) lines.add(line.toString());
            }
            return lines;
        }

        @Override protected void onDraw(Canvas canvas) {
            canvas.drawColor(0xfffaf8ff);
            paint.setColor(0xff29233e);
            canvas.drawRect(0, 0, WIDTH, 68, paint);

            // Search box
            paint.setColor(Color.WHITE);
            canvas.drawRoundRect(20, 14, 796, 54, 12, 12, paint);
            paint.setColor(0xff29233e);
            paint.setTextSize(22);
            String shown = query.length() > 0 ? query.toString() : "Type a topic or https:// URL…";
            if (query.length() == 0) paint.setColor(0xff77718d);
            canvas.drawText(shown, 34, 42, paint);

            // Go and Clear buttons
            paint.setColor(0xff7546d9);
            canvas.drawRoundRect(810, 14, 905, 54, 12, 12, paint);
            paint.setColor(0xff4a4168);
            canvas.drawRoundRect(915, 14, 1004, 54, 12, 12, paint);
            paint.setColor(Color.WHITE);
            paint.setTextSize(21);
            canvas.drawText(loading ? "…" : "Go", 842, 41, paint);
            canvas.drawText("Clear", 934, 41, paint);

            // Topic chips bar
            paint.setColor(0xffeee9fb);
            canvas.drawRect(0, 68, WIDTH, 124, paint);
            for (int i = 0; i < PRESETS.length; i++) {
                float left = 20 + i * 196;
                paint.setColor(Color.WHITE);
                canvas.drawRoundRect(left, 78, left + 184, 114, 18, 18, paint);
                paint.setColor(0xff29233e);
                paint.setTextSize(17);
                String chip = PRESETS[i].length() > 16 ? PRESETS[i].substring(0, 15) + "…" : PRESETS[i];
                canvas.drawText(chip, left + 14, 102, paint);
            }

            // Network badge + article content
            boolean online = isNetworkReady();
            canvas.save();
            canvas.clipRect(0, 124, WIDTH, HEIGHT);
            float y = 166 - scrollY;
            paint.setColor(online ? 0xff0d7a5f : 0xffa63a50);
            canvas.drawRoundRect(28, y - 24, 210, y + 8, 14, 14, paint);
            paint.setColor(Color.WHITE);
            paint.setTextSize(16);
            canvas.drawText(online ? "Online · Wi-Fi" : "Offline", 46, y - 3, paint);

            paint.setColor(0xff5b5475);
            canvas.drawText(status, 226, y - 3, paint);

            y += 44;
            paint.setColor(0xff1e1930);
            paint.setTextSize(34);
            canvas.drawText(heading, 28, y, paint);

            y += 32;
            paint.setColor(0xff5b5475);
            paint.setTextSize(20);
            canvas.drawText(subtitle, 28, y, paint);

            y += 38;
            paint.setColor(0xff29233e);
            paint.setTextSize(23);
            for (String line : wrap(body, WIDTH - 56)) {
                if (y > 110 && y < HEIGHT + 30) {
                    canvas.drawText(line, 28, y, paint);
                }
                y += 33;
            }
            canvas.restore();
        }
    }

    // X11 transports the Android view's pixels and input events to the shared display.
    @Test public void runApp() throws Exception {
        boolean networkOnline = readNetworkOnline();
        configureNetwork(networkOnline);

        String launcher = System.getProperty("shared.launcher");
        String mode = System.getProperty("shared.mode", "sketchpad");
        View view;
        WebReaderView readerView = null;
        if (launcher != null) {
            String apk = new java.io.File("upload.apk").getAbsolutePath();
            RuntimeEnvironment.getApplication().getAssets().addAssetPath(apk);
            Class<? extends Activity> type = Class.forName(launcher).asSubclass(Activity.class);
            Activity activity = Robolectric.buildActivity(type).setup().get();
            view = activity.findViewById(android.R.id.content);
            int exact = View.MeasureSpec.EXACTLY;
            view.measure(View.MeasureSpec.makeMeasureSpec(WIDTH, exact),
                         View.MeasureSpec.makeMeasureSpec(HEIGHT, exact));
        } else if ("reader".equals(mode)) {
            readerView = new WebReaderView(RuntimeEnvironment.getApplication());
            view = readerView;
        } else {
            view = new DrawingView(RuntimeEnvironment.getApplication());
        }
        view.layout(0, 0, WIDTH, HEIGHT);
        Bitmap frame = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(frame);
        BufferedImage image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_ARGB);
        int[] pixels = ((DataBufferInt)image.getRaster().getDataBuffer()).getData();
        LinkedBlockingQueue<Object> events = new LinkedBlockingQueue<>();
        JPanel screen = new JPanel() {
            @Override protected void paintComponent(Graphics g) {
                synchronized (image) { g.drawImage(image, 0, 0, null); }
            }
        };
        screen.setFocusable(true);
        MouseAdapter pointer = new MouseAdapter() {
            public void mousePressed(MouseEvent e) { screen.requestFocusInWindow(); events.add(e); }
            public void mouseDragged(MouseEvent e) { events.add(e); }
            public void mouseReleased(MouseEvent e) { events.add(e); }
        };
        KeyAdapter keys = new KeyAdapter() {
            public void keyPressed(java.awt.event.KeyEvent e) { events.add(e); }
            public void keyReleased(java.awt.event.KeyEvent e) { events.add(e); }
            public void keyTyped(java.awt.event.KeyEvent e) { events.add(e); }
        };
        String windowTitle = "reader".equals(mode) ? "Wiki Reader" : "Sketchpad";
        SwingUtilities.invokeAndWait(() -> {
            JFrame window = new JFrame(windowTitle);
            window.setUndecorated(true);
            window.setBounds(0, 0, WIDTH, HEIGHT);
            screen.addMouseListener(pointer);
            screen.addMouseMotionListener(pointer);
            screen.addKeyListener(keys);
            window.setContentPane(screen);
            window.setVisible(true);
            screen.requestFocusInWindow();
        });
        long start = 0;
        boolean firstFrame = true;
        boolean pollLooper = launcher != null || readerView != null;
        int networkCheckTicks = 0;
        while (true) {
            if (++networkCheckTicks >= 20) {
                networkCheckTicks = 0;
                boolean nextOnline = readNetworkOnline();
                if (nextOnline != networkOnline) {
                    networkOnline = nextOnline;
                    configureNetwork(networkOnline);
                }
            }
            if (pollLooper) {
                Shadows.shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(50));
                canvas.drawColor(Color.WHITE);
            }
            view.draw(canvas);
            synchronized (image) { frame.getPixels(pixels, 0, WIDTH, 0, 0, WIDTH, HEIGHT); }
            screen.repaint();
            if (firstFrame) {
                Files.createFile(READY_FLAG);
                firstFrame = false;
            }
            Object raw = pollLooper
                    ? events.poll(50, java.util.concurrent.TimeUnit.MILLISECONDS)
                    : events.take();
            if (raw == null) continue;
            do {
                if (raw instanceof MouseEvent event) {
                    int action = switch (event.getID()) {
                        case MouseEvent.MOUSE_PRESSED -> MotionEvent.ACTION_DOWN;
                        case MouseEvent.MOUSE_RELEASED -> MotionEvent.ACTION_UP;
                        default -> MotionEvent.ACTION_MOVE;
                    };
                    if (action == MotionEvent.ACTION_DOWN) start = event.getWhen();
                    MotionEvent touch = MotionEvent.obtain(start, event.getWhen(), action,
                            Math.max(0, event.getX()), event.getY(), 0);
                    view.dispatchTouchEvent(touch);
                    touch.recycle();
                } else if (raw instanceof java.awt.event.KeyEvent keyEvent) {
                    if (readerView != null && keyEvent.getID() == java.awt.event.KeyEvent.KEY_TYPED) {
                        readerView.handleTypedChar(keyEvent.getKeyChar());
                    } else if (keyEvent.getID() == java.awt.event.KeyEvent.KEY_PRESSED
                            || keyEvent.getID() == java.awt.event.KeyEvent.KEY_RELEASED) {
                        int code = mapKeyCode(keyEvent.getKeyCode());
                        if (code != KeyEvent.KEYCODE_UNKNOWN) {
                            int action = keyEvent.getID() == java.awt.event.KeyEvent.KEY_PRESSED
                                    ? KeyEvent.ACTION_DOWN : KeyEvent.ACTION_UP;
                            view.dispatchKeyEvent(new KeyEvent(action, code));
                        }
                    }
                }
                raw = events.poll();
            } while (raw != null);
        }
    }
}
