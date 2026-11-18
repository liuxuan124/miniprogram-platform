package com.miniprogram.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.miniprogram.common.BaseEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.math.BigDecimal;

/**
 * 全局主题（收敛散落在 3 处的主题真源）
 *
 * <p><b>改造前的现状</b>（探查结论）：主题散在
 * {@code mp_system_config} 的三个位置 ——
 * {@code miniappThemeConfig}、{@code industry_profile.theme} 嵌套字段、
 * 以及小程序端本地的 {@code WARM_THEME_CONFIG}（且后者优先级最高，
 * 由 {@code USE_LOCAL_SOURCE} 开关短路整个解析）。
 * 结果是 admin 有 5 套独立的主题色解析实现、小程序有 2 套，
 * 兜底色三处不一致（#C2410C / #ec2f55 / #002FA7），
 * 字段覆盖范围也不同（admin 读 theme.color / theme.theme 旧字段，小程序不读）。
 *
 * <p><b>本实体的目标</b>（需求七）：建立单一真相源，让
 * 后台编辑器 / H5 预览 / 小程序端三处解析规则完全一致。
 *
 * <p><b>⚠️ 迁移期双写</b>：本表上线后，
 * 切换主题仍会同步物化一份到 {@code miniappThemeConfig}
 * （因为 {@code miniapp/utils/theme.js} 只认这个 key），
 * 待小程序端改为读本接口后再考虑收敛。
 */
@Data
@EqualsAndHashCode(callSuper = true)
@TableName("mp_global_theme")
@Schema(description = "全局主题")
public class GlobalTheme extends BaseEntity {

    @Schema(description = "主题编码")
    private String code;

    @Schema(description = "主题名")
    private String name;

    @Schema(description = "风格说明")
    private String description;

    /* ---------------- 颜色 ---------------- */

    @Schema(description = "品牌主色")
    private String primaryColor;

    @Schema(description = "辅助色")
    private String secondaryColor;

    @Schema(description = "页面背景")
    private String pageBgColor;

    @Schema(description = "卡片/表面色")
    private String surfaceColor;

    @Schema(description = "主文字色")
    private String textColor;

    @Schema(description = "次要文字色")
    private String textSecondaryColor;

    @Schema(description = "边框色")
    private String borderColor;

    @Schema(description = "Tab 选中色")
    private String tabBarActiveColor;

    @Schema(description = "原生导航栏色 JSON {frontColor,backgroundColor}")
    private String navBarColor;

    /* ---------------- 设计 token（原 JSON blob 完全没有的能力） ---------------- */

    @Schema(description = "圆角基准 px")
    private Integer radiusBase;

    @Schema(description = "圆角刻度 sm/md/lg/xl")
    private String radiusScale;

    @Schema(description = "字号刻度 compact/normal/relaxed")
    private String fontScale;

    @Schema(description = "全局行高")
    private BigDecimal lineHeight;

    @Schema(description = "间距刻度")
    private String spacingScale;

    @Schema(description = "图标风格 line/filled/round")
    private String iconStyle;

    @Schema(description = "内容密度 compact/normal/relaxed")
    private String density;

    @Schema(description = "扩展 token JSON，三端统一消费")
    private String tokens;

    @Schema(description = "风格预览用 JSON")
    private String previewConfig;

    @Schema(description = "平台预置 1=不可删")
    private Integer isSystem;

    @Schema(description = "排序")
    private Integer sortOrder;

    @Schema(description = "租户ID")
    private Long tenantId;
}