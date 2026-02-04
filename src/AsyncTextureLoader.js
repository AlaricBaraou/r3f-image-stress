// r3f-image-stress/src/AsyncTextureLoader.js

import * as THREE from 'three'
import TextureWorker from './texture.worker.js?worker'
import { TextureLRUCache } from './LRUCache'

export class AsyncTextureLoader {
  constructor(renderer, { uploadsPerFrame = 1, maxConcurrent = 4 } = {}) {
    this.renderer = renderer
    this.worker = new TextureWorker()
    this.uploadsPerFrame = uploadsPerFrame
    
    // Total allowed heavy items (Processing in Worker + Waiting for GPU)
    this.maxConcurrent = maxConcurrent

    this.pendingQueue = [] // Waiting to start
    this.inFlight = new Map() // Currently in Worker
    this.uploadQueue = [] // Waiting for GPU

    // Layer 1: RAM Cache (Stores Blobs/ArrayBuffers)
    // Prevents re-fetching or re-reading from disk when rebuilding textures
    this.blobCache = new Map() 
    
    // Layer 2: VRAM Cache (Stores THREE.Textures on GPU)
    // Prevents re-uploading textures that were recently displayed
    // Limit to 500MB (approx 7-8 4K textures or hundreds of thumbnails)
    this.textureCache = new TextureLRUCache(50000 * 1024 * 1024)

    this.worker.onmessage = (e) => this._onWorkerMessage(e)
    this._processQueue()
  }

  load(url, { maxSize = 0 } = {}) {
    // Unique key for VRAM cache (URL + size matters!)
    const cacheKey = `${url}:${maxSize}`

    // 1. FAST PATH: Is it already on the GPU?
    // If yes, return immediately. No worker, no upload.
    const cachedTexture = this.textureCache.get(cacheKey)
    if (cachedTexture) {
      return { promise: Promise.resolve(cachedTexture) }
    }

    // 2. Standard Load
    const id = crypto.randomUUID()
    const promise = new Promise((resolve, reject) => {
      this.pendingQueue.push({ 
        id, 
        url, 
        maxSize, 
        cacheKey, // Store key to register in LRU later
        resolve, 
        reject 
      })
    })

    this._processNextBatch()
    return { promise }
  }

  _processNextBatch() {
    // Flow Control: Count both (Worker items) AND (Upload Queue items)
    const currentLoad = this.inFlight.size + this.uploadQueue.length
    
    while (currentLoad < this.maxConcurrent && this.pendingQueue.length > 0) {
      const request = this.pendingQueue.shift()
      
      this.inFlight.set(request.id, request)
      
      // OPTIMIZATION: Check RAM Cache (Layer 1)
      // If we have the blob, pass it to worker to skip fetch()
      const cachedBlob = this.blobCache.get(request.url)

      this.worker.postMessage({
        id: request.id,
        url: request.url,
        maxSize: request.maxSize,
        blob: cachedBlob // Worker must handle this!
      })
      
      // Recalculate load inside the loop
      if (this.inFlight.size + this.uploadQueue.length >= this.maxConcurrent) break;
    }
  }

  _onWorkerMessage(e) {
    // Note: 'blob' here is the Raw File Blob if the worker passed it back to cache
    const { id, bitmap, blob, width, height, success, error } = e.data
    const request = this.inFlight.get(id)
    
    // console.log('[AsyncTextureLoader] worker message', { id, success, width, height })

    if (!request) return
    this.inFlight.delete(id)

    if (success) {
      // CACHE UPDATE: If worker returned a fresh blob, save it to RAM
      if (blob && !this.blobCache.has(request.url)) {
        this.blobCache.set(request.url, blob)
      }

      this.uploadQueue.push({
        bitmap,
        width,
        height,
        request, // Pass full request to access cacheKey/resolve
      })
    } else {
      request.reject(new Error(error))
    }

    // Trigger next batch immediately if slots opened up
    this._processNextBatch()
  }

  _processQueue() {
    requestAnimationFrame(() => this._processQueue())

    // Upload Loop
    let uploadedCount = 0
    while (uploadedCount < this.uploadsPerFrame && this.uploadQueue.length > 0) {
      const item = this.uploadQueue.shift()
      if (item) {
        const { bitmap, width, height, request } = item

        // Create texture
        const texture = new THREE.Texture(bitmap)
        texture.colorSpace = THREE.SRGBColorSpace
        texture.needsUpdate = true
        texture.minFilter = THREE.LinearMipmapLinearFilter
        texture.magFilter = THREE.LinearFilter
        texture.generateMipmaps = true
        
        // Metadata for our LRU calculator
        texture.userData = { width, height }

        // Force GPU upload
        this.renderer.initTexture(texture)

        // Cleanup CPU memory
        if (bitmap.close) bitmap.close()

        // CACHE REGISTRATION (Layer 2)
        // Add to VRAM LRU. This might trigger eviction of old textures!
        this.textureCache.add(request.cacheKey, texture)

        request.resolve(texture)
        uploadedCount++
      }
    }
    
    // Refill worker pipeline if upload queue is draining
    this._processNextBatch()
  }

  dispose() {
    this.worker.terminate()
    this.pendingQueue = []
    this.inFlight.clear()
    this.uploadQueue = []
    
    // Clear caches
    this.blobCache.clear()
    // Manually dispose all textures in LRU to free GPU
    // (Optional: depending on if you want to keep them across scene changes)
    // this.textureCache.clear() 
  }
}