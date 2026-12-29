/** Whether to skip animations, from the system or from ChessLab's own setting. */
export const lessMotion = () => document.documentElement.dataset.reduceMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches
