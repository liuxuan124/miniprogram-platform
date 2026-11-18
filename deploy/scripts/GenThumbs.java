import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.*;
import javax.imageio.ImageIO;

/**
 * 存量图片批量补缩略图（2026-10-28，一次性运维工具）。
 * 与 FileUploadServiceImpl.attachThumbnail 同口径：480px 宽、>150KB、宽>480 才生成，
 * 输出 {原文件名}.thumb.jpg。幂等：已存在缩略图则跳过。只新增文件，绝不改动/删除原图。
 *
 * 用法：java GenThumbs.java /opt/miniprogram-platform/backend/uploads
 */
public class GenThumbs {
    static final int MAX_W = 480;
    static final long SKIP_BELOW = 150 * 1024;
    static final Set<String> EXT = new HashSet<>(Arrays.asList("jpg", "jpeg", "png", "bmp"));

    public static void main(String[] args) throws Exception {
        Path root = Paths.get(args.length > 0 ? args[0] : "/opt/miniprogram-platform/backend/uploads");
        final int[] gen = {0}, skip = {0}, fail = {0}, small = {0};
        Files.walkFileTree(root, new SimpleFileVisitor<Path>() {
            @Override public FileVisitResult visitFile(Path f, BasicFileAttributes a) {
                String name = f.getFileName().toString().toLowerCase();
                if (name.endsWith(".thumb.jpg")) return FileVisitResult.CONTINUE;
                int dot = name.lastIndexOf('.');
                if (dot < 0) return FileVisitResult.CONTINUE;
                String ext = name.substring(dot + 1);
                if (!EXT.contains(ext)) { skip[0]++; return FileVisitResult.CONTINUE; }
                try {
                    if (a.size() < SKIP_BELOW) { small[0]++; return FileVisitResult.CONTINUE; }
                    Path thumb = Paths.get(f.toString() + ".thumb.jpg");
                    if (Files.exists(thumb)) { skip[0]++; return FileVisitResult.CONTINUE; }
                    BufferedImage img = ImageIO.read(f.toFile());
                    if (img == null) { skip[0]++; return FileVisitResult.CONTINUE; }
                    int w = img.getWidth(), h = img.getHeight();
                    if (w <= MAX_W) { small[0]++; return FileVisitResult.CONTINUE; }
                    int tw = MAX_W, th = Math.max(1, (int) Math.round((double) h * tw / w));
                    BufferedImage s = new BufferedImage(tw, th, BufferedImage.TYPE_INT_RGB);
                    Graphics2D g = s.createGraphics();
                    try {
                        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                        g.drawImage(img, 0, 0, tw, th, Color.WHITE, null);
                    } finally { g.dispose(); }
                    if (ImageIO.write(s, "jpg", thumb.toFile())) gen[0]++;
                    else fail[0]++;
                } catch (IOException e) {
                    fail[0]++;
                    System.out.println("FAIL " + f + " : " + e.getMessage());
                }
                return FileVisitResult.CONTINUE;
            }
        });
        System.out.printf("生成=%d 跳过(已存在/非图/窄图)=%d 过小免缩=%d 失败=%d%n", gen[0], skip[0], small[0], fail[0]);
    }
}
