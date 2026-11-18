// components/dsl-divider/dsl-divider.js — 分割线组件
Component({
  properties: {
    /** 组件配置 */
    config: {
      type: Object,
      value: {},
    },
    /** 自定义样式 */
    styleString: {
      type: String,
      value: '',
    },
  },

  data: {
    dividerStyle: '',
  },

  observers: {
    'config': function (config) {
      this._updateStyle(config)
    },
  },

  lifetimes: {
    attached() {
      this._updateStyle(this.data.config)
    },
  },

  methods: {
    _updateStyle(config) {
      const cfg = config || {}
      const color = cfg.color || '#eeeeee'
      const rawThickness = (cfg.thickness !== undefined && cfg.thickness !== null && cfg.thickness !== '')
        ? Number(cfg.thickness)
        : 1
      const thicknessPx = Number.isFinite(rawThickness) && rawThickness > 0 ? rawThickness : 1
      const rawMargin = (cfg.margin !== undefined && cfg.margin !== null && cfg.margin !== '')
        ? Number(cfg.margin)
        : 16
      const marginPx = Number.isFinite(rawMargin) ? Math.max(0, rawMargin) : 16
      const style = cfg.style || cfg.style_type || 'solid'

      let borderStyle = 'solid'
      if (style === 'dashed') borderStyle = 'dashed'
      else if (style === 'dotted') borderStyle = 'dotted'

      this.setData({
        dividerStyle: `border-top: ${thicknessPx * 2}rpx ${borderStyle} ${color}; margin: ${marginPx * 2}rpx 0;`,
      })
    },
  },
})
