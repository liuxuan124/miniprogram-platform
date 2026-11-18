// components/dsl-spacer/dsl-spacer.js — 空白间隔组件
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
    spacerStyle: '',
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
      const rawHeight = (cfg.height !== undefined && cfg.height !== null && cfg.height !== '')
        ? Number(cfg.height)
        : 20
      const heightPx = Number.isFinite(rawHeight) ? Math.max(0, rawHeight) : 20
      const bgColor = cfg.background_color || 'transparent'
      this.setData({
        spacerStyle: `height: ${heightPx * 2}rpx; background-color: ${bgColor};`,
      })
    },
  },
})
