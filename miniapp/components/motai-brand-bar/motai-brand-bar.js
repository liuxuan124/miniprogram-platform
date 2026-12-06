const { getNavLayout } = require('../../utils/nav-layout')

Component({
  properties: {
    bgColor: {
      type: String,
      value: '#fdf6ec',
    },
  },

  data: {
    statusBarHeight: 20,
    barHeight: 48,
    capsuleRight: 104,
  },

  lifetimes: {
    attached() {
      const layout = getNavLayout()
      this.setData({
        statusBarHeight: layout.statusBarHeight || 20,
        barHeight: Math.max(layout.navBarHeight || 44, 48),
        capsuleRight: Math.max(layout.capsuleRight || 96, 100),
      })
    },
  },
})
