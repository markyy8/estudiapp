/* Sonidos ambientales de Foco: grabaciones reales en platform/sounds/ (copiadas a sounds/ en la build).
   Cada archivo dura `loop` + `xf` segundos y focus.js lo encadena con un fundido cruzado de `xf` s.
   Sin este archivo (artefacto de Claude, HTML único) Foco sintetiza los sonidos. */
window.__HUB_SOUNDS__ = {
  base: "sounds/", ext: ".m4a",
  loops: {
    rain: { loop: 45, xf: 3 }, storm: { loop: 60, xf: 4 }, forest: { loop: 26, xf: 3 }, cafe: { loop: 60, xf: 3 },
    traffic: { loop: 60, xf: 4 }, ocean: { loop: 60, xf: 4 }, fire: { loop: 6.669, xf: 1.5 }, brown: { loop: 30, xf: 2 },
  },
};
