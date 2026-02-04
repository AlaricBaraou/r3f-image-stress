// src/LRUCache.js
export class TextureLRUCache {
  constructor(maxSizeInBytes = 1024 * 1024 * 1024) { // 1 GB VRAM Limit
    this.maxSize = maxSizeInBytes
    this.currentSize = 0
    this.cache = new Map() // Maps Key -> Texture
  }

  get(key) {
    if (!this.cache.has(key)) return null
    
    // LRU Magic: Delete and re-set to move it to the "end" (most recently used)
    const item = this.cache.get(key)
    this.cache.delete(key)
    this.cache.set(key, item)
    return item
  }

  add(key, texture) {
    // Estimate size: width * height * 4 (RGBA) * 1.3 (Mips)
    const { width, height } = texture.userData
    const size = width * height * 4 * 1.35
    
    // Evict old textures until we have room
    while (this.currentSize + size > this.maxSize) {
      const firstKey = this.cache.keys().next().value
      if (!firstKey) break // Should not happen unless single texture > max
      
      this.remove(firstKey)
      console.log('[LRU] Evicted texture to free VRAM:', firstKey)
    }

    this.cache.set(key, texture)
    this.currentSize += size
    texture.userData.byteSize = size
  }

  remove(key) {
    const texture = this.cache.get(key)
    if (texture) {
      this.currentSize -= texture.userData.byteSize
      texture.dispose() // ACTUAL GPU cleanup
      this.cache.delete(key)
    }
  }
}