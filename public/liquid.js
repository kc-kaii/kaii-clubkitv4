/* Bias cahaya di tepi kaca (Chrome, Edge, Opera). Browser lain tetap memakai blur biasa dari tema.css. */
(function () {
  const brands = (navigator.userAgentData && navigator.userAgentData.brands) || [];
  if (!brands.some(b => b.brand === "Chromium") || matchMedia("(prefers-reduced-transparency:reduce)").matches) return;
  const NS = "http://www.w3.org/2000/svg", BEZEL = 20, POWER = 46;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  document.body.append(svg);

  // peta geser: tepi membelokkan gambar di belakangnya ke arah dalam, tengah tetap lurus
  function map(w, h, r) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d"), img = g.createImageData(w, h), d = img.data;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const inside = r - len - Math.min(Math.max(qx, qy), 0);
      let nx = 0, ny = 0;
      if (len > 0) { nx = ox / len; ny = oy / len; } else if (qx > qy) nx = 1; else ny = 1;
      const t = Math.max(0, 1 - inside / BEZEL), m = t * t;
      d[i] = 128 - Math.sign(px) * nx * m * 127;
      d[i + 1] = 128 - Math.sign(py) * ny * m * 127;
      d[i + 2] = 128;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  }
  let count = 0;
  function lens(box, blur) {
    const id = "kaca" + ++count;
    const f = document.createElementNS(NS, "filter");
    f.id = id;
    f.setAttribute("color-interpolation-filters", "sRGB");
    f.innerHTML = '<feImage result="peta" x="0" y="0" preserveAspectRatio="none"/><feDisplacementMap in="SourceGraphic" in2="peta" scale="' + POWER + '" xChannelSelector="R" yChannelSelector="G"/>';
    svg.append(f);
    let last = "", wait = 0;
    const draw = () => {
      const w = Math.round(box.offsetWidth), h = Math.round(box.offsetHeight);
      if (!w || !h || last === w + "x" + h) return;
      last = w + "x" + h;
      const r = Math.min(parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0, w / 2, h / 2);
      const image = f.firstChild;
      for (const e of [f, image]) { e.setAttribute("width", w); e.setAttribute("height", h); }
      f.setAttribute("x", 0); f.setAttribute("y", 0); f.setAttribute("filterUnits", "userSpaceOnUse"); f.setAttribute("primitiveUnits", "userSpaceOnUse");
      image.setAttribute("href", map(w, h, r));
      box.style.backdropFilter = "blur(" + blur + "px) url(#" + id + ") saturate(160%)";
    };
    new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(draw, last ? 120 : 0); }).observe(box);
  }
  document.querySelectorAll(".topbar,.savebar .in,.dock").forEach(box => lens(box, 7));
})();
