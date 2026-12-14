package community.shared;

import android.app.Activity;
import android.content.Context;
import android.os.Looper;
import org.robolectric.Robolectric;
import org.robolectric.Shadows;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.MotionEvent;
import android.view.View;
import java.awt.Graphics;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferInt;
import java.util.ArrayDeque;
import java.util.concurrent.LinkedBlockingQueue;
import javax.swing.JFrame;
import javax.swing.JPanel;
import javax.swing.SwingUtilities;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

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

    // X11 transports the Android view's pixels and pointer events to the shared display.
    @Test public void runApp() throws Exception {
        String launcher = System.getProperty("shared.launcher");
        View view;
        if (launcher == null) {
            view = new DrawingView(RuntimeEnvironment.getApplication());
        } else {
            String apk = new java.io.File("upload.apk").getAbsolutePath();
            RuntimeEnvironment.getApplication().getAssets().addAssetPath(apk);
            Class<? extends Activity> type = Class.forName(launcher).asSubclass(Activity.class);
            Activity activity = Robolectric.buildActivity(type).setup().get();
            view = activity.findViewById(android.R.id.content);
            int exact = View.MeasureSpec.EXACTLY;
            view.measure(View.MeasureSpec.makeMeasureSpec(WIDTH, exact),
                         View.MeasureSpec.makeMeasureSpec(HEIGHT, exact));
        }
        view.layout(0, 0, WIDTH, HEIGHT);
        Bitmap frame = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(frame);
        BufferedImage image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_ARGB);
        int[] pixels = ((DataBufferInt)image.getRaster().getDataBuffer()).getData();
        LinkedBlockingQueue<MouseEvent> events = new LinkedBlockingQueue<>();
        JPanel screen = new JPanel() {
            @Override protected void paintComponent(Graphics g) {
                synchronized (image) { g.drawImage(image, 0, 0, null); }
            }
        };
        MouseAdapter pointer = new MouseAdapter() {
            public void mousePressed(MouseEvent e) { events.add(e); }
            public void mouseDragged(MouseEvent e) { events.add(e); }
            public void mouseReleased(MouseEvent e) { events.add(e); }
        };
        SwingUtilities.invokeAndWait(() -> {
            JFrame window = new JFrame("Sketchpad");
            window.setUndecorated(true);
            window.setBounds(0, 0, WIDTH, HEIGHT);
            screen.addMouseListener(pointer);
            screen.addMouseMotionListener(pointer);
            window.setContentPane(screen);
            window.setVisible(true);
        });
        long start = 0;
        boolean firstFrame = true;
        while (true) {
            if (launcher != null) {
                Shadows.shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(50));
                canvas.drawColor(Color.WHITE);
            }
            view.draw(canvas);
            synchronized (image) { frame.getPixels(pixels, 0, WIDTH, 0, 0, WIDTH, HEIGHT); }
            screen.repaint();
            if (firstFrame) {
                java.nio.file.Files.createFile(java.nio.file.Path.of("/tmp/sketch-ready"));
                firstFrame = false;
            }
            MouseEvent event = launcher == null ? events.take() :
                    events.poll(50, java.util.concurrent.TimeUnit.MILLISECONDS);
            if (event == null) continue;
            do {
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
                event = events.poll();
            } while (event != null);
        }
    }
}
