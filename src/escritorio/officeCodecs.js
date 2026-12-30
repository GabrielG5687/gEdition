/**
 * Leitura e gravação do conteúdo de cada formato do gEdition.
 * Formatos próprios (.excalidraw, .mdoc, .gquadro) são JSON; o .docx é convertido
 * para o formato do editor ao abrir e de volta para Word ao salvar.
 * O .xlsx das planilhas e o .pptx das apresentações passam pelo mesmo caminho. O que lê e
 * grava cada formato só carrega quando um arquivo desses é aberto.
 */

/** Arquivo → conteúdo que o editor recebe. */
export async function decodeOfficeContent(config, blob) {
  if (config?.extension === "docx") {
    const buffer = await blob.arrayBuffer();
    if (!buffer.byteLength) return {};
    let result;
    try {
      const { importDocx } = await import("./docs/docxImport.js");
      result = await importDocx(buffer);
    } catch {
      throw new Error(
        "O arquivo do Word está danificado ou não é um .docx válido."
      );
    }
    const used = JSON.stringify(result.content || {});
    return {
      type: "mdoc",
      schemaVersion: 4,
      page: result.page ?? null,
      header: result.header ?? null,
      footer: result.footer ?? null,
      // Só comentários ainda ligados a algum trecho do texto
      comments: (result.comments || []).filter((c) =>
        used.includes(`"commentId":"${c.id}"`)
      ),
      content: result.content,
    };
  }

  if (config?.extension === "xlsx") {
    const buffer = await blob.arrayBuffer();
    if (!buffer.byteLength) return {};
    const { importXlsx } = await import("./sheets/xlsxImport.js");
    try {
      return await importXlsx(buffer);
    } catch (err) {
      if (err?.name === "XlsxTooBigError") throw err;
      throw new Error(
        "Não foi possível ler esta planilha. O arquivo está danificado, protegido por senha ou não é um .xlsx válido. Ele não foi alterado."
      );
    }
  }

  if (config?.extension === "pptx") {
    const buffer = await blob.arrayBuffer();
    if (!buffer.byteLength) return {};
    const { importPptx } = await import("./slides/pptxImport.js");
    try {
      return await importPptx(buffer);
    } catch (err) {
      if (err?.name === "PptxTooBigError") throw err;
      throw new Error(
        "Não foi possível ler esta apresentação. O arquivo está danificado, protegido por senha ou não é um .pptx válido. Ele não foi alterado."
      );
    }
  }

  const text = await blob.text();
  try {
    return text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      "O conteúdo do arquivo está danificado e não pôde ser lido."
    );
  }
}

/**
 * Confere o conteúdo antes de abrir: { readOnly, notices }.
 * Lança erro com mensagem para a pessoa quando o arquivo está danificado.
 */
export async function inspectOfficeContent(config, content) {
  if (config?.kind === "slides") {
    const { openSlides } = await import("./slides/slidesDocument.logic.js");
    const { readOnly, notices } = openSlides(content);
    return { readOnly, notices };
  }
  if (config?.kind === "quadro") {
    const { openQuadro } = await import("./quadro/quadroDocument.logic.js");
    const { readOnly, notices } = openQuadro(content);
    return { readOnly, notices };
  }
  if (config?.kind !== "sheets") return { readOnly: false, notices: [] };
  const { openSheets } = await import("./sheets/sheetsDocument.logic.js");
  const { readOnly, notices } = openSheets(content);
  return { readOnly, notices };
}

/** Retrato do editor → arquivo (Blob). */
export async function encodeOfficeContent(config, snapshot) {
  if (config?.extension === "docx") {
    const [{ tiptapToDocx }, { normPage }] = await Promise.all([
      import("./docs/docxExport.js"),
      import("./docs/pageSizes.js"),
    ]);
    const blob = await tiptapToDocx(
      snapshot.content,
      normPage(snapshot.page),
      (snapshot.comments || []).filter((c) => !c.draft),
      { header: snapshot.header, footer: snapshot.footer }
    );
    return blob;
  }
  if (config?.extension === "xlsx") {
    const { exportXlsx } = await import("./sheets/xlsxExport.js");
    return exportXlsx(snapshot);
  }
  if (config?.extension === "pptx") {
    const { exportPptx } = await import("./slides/pptxExport.js");
    return exportPptx(snapshot);
  }
  return new Blob([JSON.stringify(snapshot)], { type: config.mimeType });
}
