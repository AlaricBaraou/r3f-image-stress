import { useEffect, useRef } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { Stats } from './Stats'

export function StatsPanel() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const statsRef = useRef(null)

  useEffect(() => {
    const stats = new Stats(gl)
    statsRef.current = stats
    document.body.appendChild(stats.dom)

    return () => {
      document.body.removeChild(stats.dom)
    }
  }, [gl])

  // Begin stats before everything
  useFrame(() => {
    statsRef.current?.begin()
  }, -Infinity)

  // Manual render with GPU query at priority 1
  useFrame(() => {
    const stats = statsRef.current
    if (!stats) return

    stats.beginQuery()
    gl.render(scene, camera)
    stats.endQuery()
  }, 1)

  // End stats after everything
  useFrame(() => {
    const stats = statsRef.current
    if (!stats) return

    stats.end()
    stats.update()
  }, Infinity)

  return null
}
