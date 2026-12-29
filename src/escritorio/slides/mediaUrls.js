/**
 * Endereço temporário de cada imagem da apresentação. A mesma foto aparece na área de
 * edição, na miniatura e na grade: assim o navegador abre cada uma só uma vez.
 */
export function createMediaUrls() {
  const urls = new Map(); // id → { data, url }
  const make = (data) => {
    const comma = data.indexOf(",");
    const raw = atob(data.slice(comma + 1));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    return URL.createObjectURL(
      new Blob([bytes], { type: data.slice(5, data.indexOf(";")) })
    );
  };
  return {
    get(media, id) {
      if (id == null || !Object.hasOwn(media, id)) return null;
      const data = media[id];
      const known = urls.get(id);
      if (known?.data === data) return known.url;
      if (known) URL.revokeObjectURL(known.url);
      let url = data;
      try {
        url = make(data);
      } catch {
        /* texto da imagem com defeito: o próprio <img> mostra que falhou */
      }
      urls.set(id, { data, url });
      return url;
    },
    dispose() {
      urls.forEach(({ url }) => URL.revokeObjectURL(url));
      urls.clear();
    },
  };
}
