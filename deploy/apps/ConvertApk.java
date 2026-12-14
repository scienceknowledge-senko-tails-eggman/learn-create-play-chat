import com.googlecode.d2j.dex.Dex2jar;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public class ConvertApk {
    static final Pattern DEX_NAME = Pattern.compile("^classes([0-9]*)\\.dex$");
    static final int MAX_DEX_FILES = 16;

    static int dexOrder(String name) {
        Matcher matcher = DEX_NAME.matcher(name);
        if (!matcher.matches() || matcher.group(1).isEmpty()) return 1;
        return Integer.parseInt(matcher.group(1));
    }

    public static void main(String[] args) throws Exception {
        Path outDir = Path.of("upload-dex");
        Files.createDirectories(outDir);
        try (ZipFile apk = new ZipFile(new File("upload.apk"))) {
            List<ZipEntry> dexEntries = new ArrayList<>();
            Enumeration<? extends ZipEntry> entries = apk.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (!entry.isDirectory() && DEX_NAME.matcher(entry.getName()).matches()) {
                    dexEntries.add(entry);
                }
            }
            if (dexEntries.isEmpty() || dexEntries.size() > MAX_DEX_FILES) {
                throw new IllegalArgumentException("Unsupported DEX count: " + dexEntries.size());
            }
            dexEntries.sort(Comparator.comparingInt(e -> dexOrder(e.getName())));
            int index = 0;
            for (ZipEntry entry : dexEntries) {
                Path rawDex = outDir.resolve("classes-" + index + ".dex");
                Path outJar = outDir.resolve("classes-" + index + ".jar");
                try (InputStream in = apk.getInputStream(entry)) {
                    Files.copy(in, rawDex, StandardCopyOption.REPLACE_EXISTING);
                }
                try {
                    Dex2jar.from(rawDex.toFile()).to(outJar);
                } finally {
                    Files.deleteIfExists(rawDex);
                }
                index++;
            }
        }
    }
}
