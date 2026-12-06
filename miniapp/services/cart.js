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
const _cartListeners = []

function onCartChanged(fn) {
  if (typeof fn !== 'function') return () => {}
  _cartListeners.push(fn)
  return () => {
    const idx = _cartListeners.indexOf(fn)
    if (idx >= 0) _cartListeners.splice(idx, 1)
  }
}

function notifyCartChanged() {
  _cartListeners.slice().forEach((fn) => {
    try { fn() } catch (e) {}
  })
}

function getLocalCartItems() {
  try {
    const list = wx.getStorageSync(LOCAL_CART_KEY)
    return Array.isArray(list) ? list : []
  } catch (e) {
    return []
  }
}

function _saveLocalCart(list) {
  try {
    wx.setStorageSync(LOCAL_CART_KEY, (Array.isArray(list) ? list : []).slice(0, 50))
  } catch (e) {}
  notifyCartChanged()
}

function getLocalCartCount() {
  return getLocalCartItems().reduce((sum, x) => sum + (Math.max(1, Number(x && x.quantity) || 1)), 0)
}

function addLocalCartItem(item = {}) {
  const pid = Number(item.productId != null ? item.productId : item.product_id)
  if (!pid || Number.isNaN(pid)) return []
  const qty = Math.max(1, parseInt(item.quantity, 10) || 1)
  const list = getLocalCartItems()
  const idx = list.findIndex((x) => Number(x.productId) === pid)
  if (idx >= 0) {
    list[idx].quantity = (Number(list[idx].quantity) || 1) + qty
    list[idx].selected = true
    list[idx].updatedAt = Date.now()
  } else {
    list.unshift({
      id: `local_${pid}`,
      productId: pid,
      title: String(item.title || item.name || ''),
      price: item.price != null ? String(item.price) : '0.00',
      cover: String(item.cover || ''),
      quantity: qty,
      selected: true,
      updatedAt: Date.now(),
    })
  }
  _saveLocalCart(list)
  return list
}

function updateLocalCartItem(productId, patch = {}) {
  const pid = Number(productId)
  const list = getLocalCartItems().map((x) => {
    if (Number(x.productId) !== pid) return x
    return { ...x, ...patch, updatedAt: Date.now() }
  })
  _saveLocalCart(list)
  return list
}

function deleteLocalCartItem(productId) {
  const pid = Number(productId)
  const list = getLocalCartItems().filter((x) => Number(x.productId) !== pid)
  _saveLocalCart(list)
  return list
}

function clearLocalCart() {
  _saveLocalCart([])
}

function syncLocalCartToServer() {
  const local = getLocalCartItems()
  if (!local.length) return Promise.resolve()
  return Promise.all(
    local.map((it) =>
      addToCart({ productId: it.productId, quantity: it.quantity || 1 }).catch(() => null),
    ),
  ).then(() => {
    clearLocalCart()
  })
}

module.exports = {
  getCartList,
  addToCart,
  updateCartItem,
  deleteCartItem,
  getLocalCartItems,
  getLocalCartCount,
  addLocalCartItem,
  updateLocalCartItem,
  deleteLocalCartItem,
  clearLocalCart,
  syncLocalCartToServer,
  onCartChanged,
  notifyCartChanged,
}
