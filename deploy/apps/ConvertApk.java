import com.googlecode.d2j.dex.Dex2jar;
import java.io.File;
import java.nio.file.Path;

public class ConvertApk {
    public static void main(String[] args) throws Exception {
        Dex2jar.from(new File("upload.apk")).to(Path.of("upload.jar"));
    }
}
