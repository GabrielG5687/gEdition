const MAX_PAGE = 14400; // maior lado que os leitores de PDF aceitam, em pontos

/** PDF de uma página com a imagem JPEG do quadro ocupando a folha toda. width/height em px. */
export function buildPdf({ jpeg, pixelWidth, pixelHeight, width, height }) {
  const encoder = new TextEncoder();
  const scale = Math.min(0.75, MAX_PAGE / Math.max(width, height)); // 96 px = 72 pontos
  const w = (width * scale).toFixed(2);
  const h = (height * scale).toFixed(2);
  const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  const objects = [
    ["<< /Type /Catalog /Pages 2 0 R >>"],
    ["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`],
    [
      `<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      jpeg,
      "\nendstream",
    ],
    [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`],
  ];

  const parts = [];
  let size = 0;
  const add = (part) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    size += bytes.length;
  };
  add("%PDF-1.4\n");
  const offsets = objects.map((object, i) => {
    const at = size;
    add(`${i + 1} 0 obj\n`);
    object.forEach(add);
    add("\nendobj\n");
    return at;
  });
  const start = size;
  add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const at of offsets) add(`${String(at).padStart(10, "0")} 00000 n \n`);
  add(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);

  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
