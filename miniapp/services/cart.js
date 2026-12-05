/**
 * 购物车服务 — API 接口封装
 */
const request = require('../utils/request')

/**
 * 获取购物车列表
 */
function getCartList(options = {}) {
  return request.get('/api/v1/mp/cart', {}, options)
}

/**
 * 添加商品到购物车
 * @param {Object} data - { productId|product_id, skuId|sku_id, quantity }
 */
function addToCart(data = {}) {
  const payload = {
    productId: Number(data.productId != null ? data.productId : data.product_id),
    quantity: Math.max(1, parseInt(data.quantity, 10) || 1),
  }
  const skuRaw = data.skuId != null ? data.skuId : data.sku_id
  if (skuRaw !== undefined && skuRaw !== null && skuRaw !== '') {
    payload.skuId = Number(skuRaw)
  }
  if (!payload.productId || Number.isNaN(payload.productId)) {
    return Promise.reject({ code: 400, message: '商品ID无效' })
  }
  return request.post('/api/v1/mp/cart', payload, { showError: false })
}

/**
 * 更新购物车项
 * @param {string|number} id - 购物车项ID
 * @param {Object} data - { quantity, selected }
 */
function updateCartItem(id, data) {
  return request.put(`/api/v1/mp/cart/${id}`, data)
}

/**
 * 删除购物车项
 * @param {string|number} id - 购物车项ID
 */
function deleteCartItem(id) {
  return request.delete(`/api/v1/mp/cart/${id}`)
}

const LOCAL_CART_KEY = 'guest_local_cart_v1'

function getLocalCartItems() {
  try {
    const list = wx.getStorageSync(LOCAL_CART_KEY)
    return Array.isArray(list) ? list : []
  } catch (e) {
    return []
  }
}

function addLocalCartItem(item = {}) {
  const pid = Number(item.productId != null ? item.productId : item.product_id)
  if (!pid || Number.isNaN(pid)) return []
  const qty = Math.max(1, parseInt(item.quantity, 10) || 1)
  const list = getLocalCartItems()
  const idx = list.findIndex((x) => Number(x.productId) === pid)
  if (idx >= 0) {
    list[idx].quantity = (Number(list[idx].quantity) || 1) + qty
    list[idx].updatedAt = Date.now()
  } else {
    list.unshift({
      productId: pid,
      title: String(item.title || item.name || ''),
      price: item.price != null ? String(item.price) : '',
      cover: String(item.cover || ''),
      quantity: qty,
      updatedAt: Date.now(),
    })
  }
  try {
    wx.setStorageSync(LOCAL_CART_KEY, list.slice(0, 50))
  } catch (e) {}
  return list
}

module.exports = {
  getCartList,
  addToCart,
  updateCartItem,
  deleteCartItem,
  getLocalCartItems,
  addLocalCartItem,
}
