import { MapElement } from '../types/almox';

export interface RoutePoint {
  x: number;
  y: number;
}

export interface RouteResult {
  points: RoutePoint[];
  unreachable: boolean;
}

/**
 * Computes an indoor walking path from an entrance/origin element to a target element
 * using BFS grid pathfinding that navigates around obstacles and solid racks.
 * Returns { points, unreachable } so callers can warn users when no open corridor exists.
 */
export function computeWarehouseRouteWithStatus(
  elements: MapElement[],
  target: MapElement,
  mapWidth = 1200,
  mapHeight = 720
): RouteResult {
  const entrance =
    elements.find((e) => e.type === 'entrance') ||
    elements.find((e) => e.type === 'receiving') ||
    null;

  const startX = entrance ? entrance.x + entrance.width / 2 : 50;
  const startY = entrance ? entrance.y + entrance.height / 2 : mapHeight / 2;

  const endX = target.x + target.width / 2;
  const endY = target.y + target.height / 2;

  const cell = Math.max(20, Math.ceil(Math.max(mapWidth, mapHeight) / 100));
  const cols = Math.ceil(mapWidth / cell);
  const rows = Math.ceil(mapHeight / cell);

  const blocked: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));

  for (const el of elements) {
    if (el.id === target.id || el.type === 'aisle' || el.type === 'entrance' || el.type === 'receiving' || el.type === 'shipping') {
      continue;
    }
    if (el.type === 'obstacle' || el.type === 'wall' || el.type === 'rack' || el.type === 'shelf') {
      const c0 = Math.max(0, Math.floor(el.x / cell));
      const c1 = Math.min(cols - 1, Math.floor((el.x + el.width - 1) / cell));
      const r0 = Math.max(0, Math.floor(el.y / cell));
      const r1 = Math.min(rows - 1, Math.floor((el.y + el.height - 1) / cell));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          blocked[r][c] = true;
        }
      }
    }
  }

  const sc = Math.max(0, Math.min(cols - 1, Math.floor(startX / cell)));
  const sr = Math.max(0, Math.min(rows - 1, Math.floor(startY / cell)));
  const ec = Math.max(0, Math.min(cols - 1, Math.floor(endX / cell)));
  const er = Math.max(0, Math.min(rows - 1, Math.floor(endY / cell)));

  blocked[sr][sc] = false;
  blocked[er][ec] = false;

  const visited: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
  const parent: (string | null)[][] = Array.from({ length: rows }, () => Array(cols).fill(null));
  const queue: Array<[number, number]> = [[sr, sc]];
  visited[sr][sc] = true;

  const dirs = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ];

  let found = false;
  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    if (r === er && c === ec) {
      found = true;
      break;
    }
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc] && !blocked[nr][nc]) {
        visited[nr][nc] = true;
        parent[nr][nc] = `${r},${c}`;
        queue.push([nr, nc]);
      }
    }
  }

  if (!found) {
    return {
      points: [],
      unreachable: true,
    };
  }

  const path: RoutePoint[] = [];
  let cur: [number, number] | null = [er, ec];
  while (cur !== null) {
    const r: number = cur[0];
    const c: number = cur[1];
    path.push({ x: c * cell + cell / 2, y: r * cell + cell / 2 });
    const p: string | null = parent[r][c];
    if (!p) break;
    const parts: number[] = p.split(',').map(Number);
    cur = [parts[0], parts[1]];
  }
  path.reverse();
  if (path.length > 0) {
    path[0] = { x: startX, y: startY };
    path[path.length - 1] = { x: endX, y: endY };
  }
  return { points: path, unreachable: false };
}

export function computeWarehouseRoute(
  elements: MapElement[],
  target: MapElement,
  mapWidth = 1200,
  mapHeight = 720
): RoutePoint[] {
  return computeWarehouseRouteWithStatus(elements, target, mapWidth, mapHeight).points;
}
