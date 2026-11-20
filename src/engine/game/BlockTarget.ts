import * as THREE from 'three';
import { blockById } from '../world/Blocks';

export interface BlockTargetHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  id: number;
}

export interface BlockTargetCell {
  x: number;
  y: number;
  z: number;
}

/**
 * Play-mode block cursor: a subtle outline on the targeted block plus a
 * translucent ghost on the cell a held block would occupy. Both are world
 * space meshes, so they stay aligned with the crosshair at any camera mode.
 */
export class BlockTarget {
  readonly outline: THREE.LineSegments;
  readonly ghost: THREE.Group;
  private ghostMesh: THREE.Mesh;
  private ghostEdges: THREE.LineSegments;
  private time = 0;

  constructor(scene: THREE.Scene) {
    const outlineGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    const outlineMaterial = new THREE.LineBasicMaterial({
      color: 0xe9ffdb,
      transparent: true,
      opacity: 0.62,
      depthTest: false,
    });
    this.outline = new THREE.LineSegments(outlineGeometry, outlineMaterial);
    this.outline.renderOrder = 999;
    this.outline.visible = false;

    this.ghost = new THREE.Group();
    const ghostGeometry = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    this.ghostMesh = new THREE.Mesh(
      ghostGeometry,
      new THREE.MeshBasicMaterial({
        color: 0x8ce05f,
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
      }),
    );
    this.ghostEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(ghostGeometry),
      new THREE.LineBasicMaterial({
        color: 0xa8ef82,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    this.ghost.add(this.ghostMesh, this.ghostEdges);
    this.ghost.renderOrder = 998;
    this.ghost.visible = false;

    scene.add(this.outline, this.ghost);
  }

  /**
   * @param hit    current raycast hit, or null when nothing is in reach
   * @param cell   placement cell for the held block, or null when invalid
   * @param blockId block being previewed (for the ghost tint)
   */
  update(dt: number, hit: BlockTargetHit | null, cell: BlockTargetCell | null, blockId?: number): void {
    this.time += dt;
    if (!hit) {
      this.hide();
      return;
    }

    this.outline.visible = true;
    this.outline.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    (this.outline.material as THREE.LineBasicMaterial).opacity = 0.58 + Math.sin(this.time * 5.6) * 0.16;

    if (!cell || blockId === undefined) {
      this.ghost.visible = false;
      return;
    }
    const color = new THREE.Color(blockById(blockId).mapColor);
    (this.ghostMesh.material as THREE.MeshBasicMaterial).color.copy(color);
    (this.ghostEdges.material as THREE.LineBasicMaterial).color.copy(color).offsetHSL(0, 0, 0.12);
    this.ghost.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
    this.ghost.visible = true;
    (this.ghostMesh.material as THREE.MeshBasicMaterial).opacity = 0.13 + Math.sin(this.time * 4.2) * 0.04;
  }

  hide(): void {
    this.outline.visible = false;
    this.ghost.visible = false;
  }
}
