export interface Vector2 {
  x: number;
  y: number;
}

export function normalize(vector: Vector2): Vector2 {
  const magnitude = Math.hypot(vector.x, vector.y);
  if (magnitude === 0) {
    return { x: 0, y: 0 };
  }

  return { x: vector.x / magnitude, y: vector.y / magnitude };
}