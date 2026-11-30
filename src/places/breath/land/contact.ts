import type { Context } from '../shared/context';

// Static dressing which must bed into the top triangles can use the drawn shelf rather than the protected walking field.
export const drawnShelf = new WeakMap<Context, (x: number, z: number) => number>();
