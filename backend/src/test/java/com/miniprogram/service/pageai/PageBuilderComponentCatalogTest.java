package com.miniprogram.service.pageai;

import com.miniprogram.service.impl.MiniappReleaseServiceImpl;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PageBuilderComponentCatalogTest {

    @Test
    void catalogCoversEditorComponentTypes() throws IOException {
        String pageTs = Files.readString(find("admin/src/types/page.ts"), StandardCharsets.UTF_8);
        int start = pageTs.indexOf("export enum ComponentType");
        int end = pageTs.indexOf('}', start);
        assertTrue(start >= 0 && end > start);
        Matcher m = Pattern.compile("=\\s*'([a-z0-9_]+)'").matcher(pageTs.substring(start, end));
        Set<String> editorTypes = new LinkedHashSet<>();
        while (m.find()) {
            editorTypes.add(m.group(1));
        }
        assertFalse(editorTypes.isEmpty());
        assertEquals(82, editorTypes.size());

        Set<String> catalog = PageBuilderComponentCatalog.types();
        Set<String> missing = new LinkedHashSet<>(editorTypes);
        missing.removeAll(catalog);
        Set<String> extra = new LinkedHashSet<>(catalog);
        extra.removeAll(editorTypes);
        assertTrue(missing.isEmpty(), "目录缺少装修器组件: " + missing);
        assertTrue(extra.isEmpty(), "目录多出未知组件: " + extra);

        Set<String> releaseSupported = MiniappReleaseServiceImpl.supportedComponentTypes();
        assertEquals(editorTypes, releaseSupported, "发布白名单必须与装修器全部 82 个标准组件一致");

        PageBuilderComponentCatalog.Def wechatChannel = PageBuilderComponentCatalog.get("wechat_channel");
        assertNotNull(wechatChannel);
        assertTrue(wechatChannel.propKeys().containsAll(Set.of(
                "mode", "finder_user_name", "feed_id", "feed_token", "cover_url", "cover_fit",
                "title", "autoplay", "loop", "muted", "nickname", "avatar_url", "signature",
                "cta_text", "card_radius"
        )));
    }

    private static Path find(String relative) {
        Path cwd = Path.of("").toAbsolutePath();
        Path[] candidates = {
                cwd.resolve(relative),
                cwd.resolve("../" + relative),
                cwd.getParent() == null ? cwd.resolve(relative) : cwd.getParent().resolve(relative)
        };
        for (Path p : candidates) {
            if (Files.exists(p)) {
                return p;
            }
        }
        throw new IllegalStateException("找不到 " + relative + "，cwd=" + cwd);
    }
}
