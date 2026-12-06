export default class SpatialAudio {
  constructor(socket, maxDistance = 360) {
    this.socket = socket;
    this.maxDistance = maxDistance;
    this.remoteVolumes = new Map();
    this.initVoiceEngine();
  }

  initVoiceEngine() {
    console.log('[SpatialAudio] Spatial Proximity Gain Engine Initialized.');
  }

  /**
   * Compute distance-attenuated spatial gain across Phaser Container entities (entity.x / entity.y)
   * while remaining backward-compatible with legacy { sprite: { x, y } } structures.
   */
  updatePositions(localX, localY, otherEntities = {}) {
    let activeCount = 0;
    let nearestEntity = null;
    let nearestDistance = Infinity;

    Object.keys(otherEntities).forEach((socketId) => {
      const entity = otherEntities[socketId];
      if (!entity) return;

      const ex = typeof entity.x === 'number' ? entity.x : entity.sprite?.x;
      const ey = typeof entity.y === 'number' ? entity.y : entity.sprite?.y;
      if (typeof ex !== 'number' || typeof ey !== 'number') return;

      const dist = Math.hypot(ex - localX, ey - localY);

      let volume = 0;
      if (dist < this.maxDistance) {
        const linear = 1 - dist / this.maxDistance;
        volume = Math.round(linear * linear * 1000) / 1000;
        activeCount++;
      }

      entity.spatialVolume = volume;
      this.setRemoteVolume(socketId, volume);

      if (dist < nearestDistance) {
        nearestDistance = dist;
        nearestEntity = entity;
      }
    });

    return {
      activeCount,
      nearestEntity,
      nearestDistance
    };
  }

  setRemoteVolume(socketId, volume) {
    this.remoteVolumes.set(socketId, volume);
  }
}
