/**
 * Revisa las ventanas y el chat dentro de un Foundry real. No crea, cambia ni borra nada.
 * Uso: abre las ventanas que quieras mirar y pega esto en la consola (F12) o en una macro de tipo script.
 * Busca: imágenes y máscaras que no cargan, contraste bajo, textos cortados, letra pequeña y datos sin rellenar.
 * Repítelo con la interfaz clara y con la oscura, y en cada pestaña.
 */
(async () => {
  const avisos = [];
  const lienzo = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = c => { lienzo.clearRect(0, 0, 1, 1); lienzo.fillStyle = "#000"; lienzo.fillStyle = c; lienzo.fillRect(0, 0, 1, 1); return [...lienzo.getImageData(0, 0, 1, 1).data]; };
  const luz = a => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]); };
  // Sobre una imagen o un degradado no se puede calcular: eso se mira a ojo.
  const fondo = e => { for (; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none") return null; const a = rgba(s.backgroundColor); if (a[3] > 200) return a; } return null; };

  const mira = async (raiz, nombre) => {
    const di = (que, e, t) => avisos.push({ ventana: nombre, fallo: que, donde: e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : ""), texto: t.trim().slice(0, 40) });
    const urls = new Map();
    for (const e of raiz.querySelectorAll("*")) {
      const s = getComputedStyle(e);
      for (const v of [s.maskImage, s.backgroundImage]) { const u = v?.match(/^url\("(?!data:)(.+?)"\)$/)?.[1]; if (u) urls.set(u, e); }
      if (e.tagName === "IMG" && e.complete && !e.naturalWidth) di("imagen que no carga", e, e.getAttribute("src") ?? "");
      if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || e.getBoundingClientRect().width <= 2) continue;
      const campo = e.matches("input:not([type=checkbox]):not([type=radio]):not([type=range])");
      const t = campo ? e.value : [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(" ").trim();
      if (!t) continue;
      const px = parseFloat(s.fontSize), b = fondo(e);
      if (px < 11) di(`letra de ${px}px`, e, t);
      if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth && !/visible|auto|scroll/.test(s.overflowX)) di("texto cortado", e, t);
      if (b) { const [x, y] = [luz(rgba(s.color)), luz(b)].sort((p, q) => q - p), r = (x + .05) / (y + .05); if (r < (px >= 24 || (px >= 18.6 && s.fontWeight >= 700) ? 3 : 4.5)) di(`contraste ${r.toFixed(1)}`, e, t); }
      if (/\b(undefined|NaN)\b|\[object Object\]|\{\{/.test(t)) di("dato sin rellenar", e, t);
    }
    for (const [u, e] of urls) if (!(await fetch(u, { method: "HEAD" }).catch(() => ({ ok: false }))).ok) di("fondo o máscara que no carga", e, u.replace(location.origin, "").slice(-40));
  };

  const abiertas = [...foundry.applications.instances.values()].filter(a => a.element?.isConnected && a.element.matches(".application") && !a.element.closest("#interface"));
  for (const a of abiertas) await mira(a.element, a.title || a.id);
  for (const m of [...document.querySelectorAll("#chat .chat-message, #chat-notifications .chat-message")].slice(-30)) await mira(m, "chat");
  const unicos = [...new Map(avisos.map(a => [JSON.stringify(a), a])).values()];
  console.table(unicos);
  ui.notifications.info(`${abiertas.length} ventanas revisadas, ${unicos.length} avisos. El detalle está en la consola (F12).`);
  return unicos;
})();
