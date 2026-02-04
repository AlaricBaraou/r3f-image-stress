self.onmessage = async function(e) {
  // Allow passing a specific max size per request
  const { id, url, maxSize } = e.data 

  try {
    const response = await fetch(url)
    const blob = await response.blob()
    
    // 1. Peek at original size
    const temp = await createImageBitmap(blob)
    const originalWidth = temp.width
    const originalHeight = temp.height
    temp.close()

    // 2. Decide target size
    // If maxSize is 0 or undefined, we use native resolution (no resize)
    let options = {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none'
    }

    if (maxSize > 0 && (originalWidth > maxSize || originalHeight > maxSize)) {
       const scale = Math.min(maxSize / originalWidth, maxSize / originalHeight)
       options.resizeWidth = Math.round(originalWidth * scale)
       options.resizeHeight = Math.round(originalHeight * scale)
       options.resizeQuality = 'high'
    }

    // 3. Generate final bitmap
    const bitmap = await createImageBitmap(blob, options)

    self.postMessage({
        id,
        bitmap,
        width: bitmap.width,
        height: bitmap.height,
        success: true
      }, [bitmap])

  } catch (err) {
    self.postMessage({ id, error: err.message, success: false })
  }
}