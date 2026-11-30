import * as THREE from 'three';

/**
 * Shared 60fps mutable world-space positions for active tokens so CameraRig
 * can track hopping tokens smoothly without triggering React re-renders.
 */
export const liveTokenPositions = new Map<string, THREE.Vector3>();
