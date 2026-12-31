'use client';

/**
 * Head3D - 3D Head using Web Worker + OffscreenCanvas
 * 
 * All Three.js rendering happens in a Web Worker, keeping the main thread free.
 * Falls back to ASCII version if OffscreenCanvas is not supported.
 */

export { Head3DWorker as Head3D } from './Head3DWorker';
export { Head3DWorker as default } from './Head3DWorker';
