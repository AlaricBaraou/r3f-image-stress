import { useEffect, useRef, useState, createContext, useContext } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { StatsPanel } from './StatsPanel'
import { FigmaControlsComponent } from './FigmaControlsComponent'
import { AsyncTextureLoader } from './AsyncTextureLoader'
import './App.css'
import { Box3, Frustum, Matrix4, Vector3 } from 'three'
import { useMemo } from 'react'

// Image list - we'll generate this from the public folder
const imageFiles = import.meta.glob('/public/*.jpg', { eager: true, query: '?url', import: 'default' })
const images = Object.keys(imageFiles).map(path => imageFiles[path]).filter((_, i) => i < 1000)

// Grid configuration
const GRID_COLS = Math.ceil(Math.sqrt(images.length))
const IMAGE_SIZE = 2
const GAP = 0.2
const CELL_SIZE = IMAGE_SIZE + GAP

// Context for sharing the texture loader
const TextureLoaderContext = createContext(null)

function TextureLoaderProvider({ children }) {
  const { gl } = useThree()
  const loaderRef = useRef(null)

  useEffect(() => {
    loaderRef.current = new AsyncTextureLoader(gl, { uploadsPerFrame: 2 })

    return () => {
      loaderRef.current?.dispose()
    }
  }, [gl])

  return (
    <TextureLoaderContext.Provider value={loaderRef.current}>
      {children}
    </TextureLoaderContext.Provider>
  )
}

function useAsyncTexture(url, sizeLevel) {
  const loader = useContext(TextureLoaderContext)
  const [texture, setTexture] = useState(null)

  useEffect(() => {
    // When sizeLevel is 0 (disabled), clear texture so fallback works
    if (!sizeLevel || !loader) {
      setTexture(null)
      return
    }

    let active = true
    loader.load(url, { maxSize: sizeLevel }).promise.then((tex) => {
      if (active) setTexture(tex)
    })

    return () => {
      active = false
    }
  }, [url, sizeLevel, loader])

  return texture
}

// Reuse this vector to avoid garbage collection
const tempVec = new Vector3()
const frustum = new Frustum()
const projScreenMatrix = new Matrix4()

function ImagePlane({ url, position }) {
  const meshRef = useRef()
  const [showHighRes, setShowHighRes] = useState(false)

  // 1. Load textures (Same as before)
  const lowRes = useAsyncTexture(url, 128)
  const highRes = useAsyncTexture(url, showHighRes ? 4096 : 0)
  const texture = highRes || lowRes

  // 2. Compute Bounding Box for this specific image
  // We need this to check if ANY part of the image is on screen
  // (We assume size roughly 2x2 for culling, or use actual aspect ratio if known)
  const bbox = useMemo(() => {
    const box = new Box3()
    // Set an initial estimated size (e.g., width 3, height 2)
    // We center it around the position
    const halfSize = 1.5 // slightly generous to avoid popping
    box.min.set(position[0] - halfSize, position[1] - halfSize, -1)
    box.max.set(position[0] + halfSize, position[1] + halfSize, 1)
    return box
  }, [position])

  useFrame((state) => {
    if (!meshRef.current) return

    // --- STEP A: Zoom Check ---
    const isZoomedIn = state.camera.zoom > 250 
    if (!isZoomedIn) {
      if (showHighRes) setShowHighRes(false)
      return
    }

    // --- STEP B: True Visibility Check (Frustum) ---
    // 1. Update the Frustum to match the current camera state
    // We use the camera's projection matrix
    projScreenMatrix.multiplyMatrices(state.camera.projectionMatrix, state.camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projScreenMatrix)

    // 2. Check if our Bounding Box touches the Frustum
    // This returns TRUE even if the center is off-screen, 
    // as long as a corner is visible.
    const isVisible = frustum.intersectsBox(bbox)

    if (isVisible !== showHighRes) {
      setShowHighRes(isVisible)
    }
  })

  if (!texture) return null

  // ... Render ...
  const { width, height } = texture.userData
  const aspectRatio = (width && height) ? width / height : 1

  return (
    <mesh ref={meshRef} position={position}>
      <planeGeometry args={[2 * aspectRatio, 2]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  )
}

function ImageGrid() {
  return (
    <group>
      {images.map((url, index) => {
        const col = index % GRID_COLS
        const row = Math.floor(index / GRID_COLS)
        const x = col * CELL_SIZE
        const y = -row * CELL_SIZE
        return <ImagePlane key={url} url={url} position={[x, y, 0]} />
      })}
    </group>
  )
}

function Scene() {
  const controlsRef = useRef()

  return (
    <TextureLoaderProvider>
      <StatsPanel />
      <SetupCamera controlsRef={controlsRef} />
      <FigmaControlsComponent
        ref={controlsRef}
        enableRotate={false}
        screenSpacePanning={true}
      />
      <ImageGrid />
      <ambientLight intensity={1} />
    </TextureLoaderProvider>
  )
}

function SetupCamera({ controlsRef }) {
  const { camera } = useThree()

  useEffect(() => {
    const totalCols = GRID_COLS
    const totalRows = Math.ceil(images.length / GRID_COLS)
    const centerX = (totalCols * CELL_SIZE) / 2 - CELL_SIZE / 2
    const centerY = -(totalRows * CELL_SIZE) / 2 + CELL_SIZE / 2

    camera.position.set(centerX, centerY, 100)
    camera.up.set(0, 1, 0)
    camera.lookAt(centerX, centerY, 0)

    if (controlsRef.current) {
      controlsRef.current.target.set(centerX, centerY, 0)
      controlsRef.current.update()
    }
  }, [camera, controlsRef])

  return null
}

function App() {
  return (
    <div className="container">
      <div className="controls-info">
        <p>Two-finger scroll: Pan</p>
        <p>Pinch: Zoom</p>
        <p>Images: {images.length}</p>
      </div>
      <Canvas orthographic camera={{ position: [0, 0, 100], zoom: 50, up: [0, 1, 0] }} frameloop="always">
        <Scene />
      </Canvas>
    </div>
  )
}

export default App
