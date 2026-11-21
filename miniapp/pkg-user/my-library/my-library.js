const { request } = require('../../utils/request')

Page({
  data: {
    loading: true,
    items: [],
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    request({ url: '/api/v1/mp/my/library', method: 'GET' })
      .then((res) => {
        // request 的 Promise 已 resolve(responseData.data)，res 本身就是数组；
        // 原来再取一次 res.data（恒 undefined）导致「我的已购」永远为空。
        const items = Array.isArray(res) ? res : ((res && res.records) || [])
        this.setData({ items, loading: false })
      })
      .catch(() => {
        this.setData({ items: [], loading: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },

  openProduct(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pkg-content/product-detail/product-detail?id=${id}` })
  },
})
