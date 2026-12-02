/**
 * `src/store/data.ts` imports `create` from `zustand` (the React binding). The server never renders React,
 * so the bundler points that import at the framework-free vanilla store, which has the same
 * getState / setState / subscribe surface.
 */
import { createStore } from 'zustand/vanilla';

export const create = createStore;
export default create;
