# gEdition

Protótipo de editor semelhante ao Office, seguindo o planejamento em
`mcorp-app/.cursor/planejamentos/planejamento-drive/planejamento-mcorp-office.excalidraw`.

## Editores

- **gEdition Docs** — TipTap (MIT), interface no estilo dos editores de documentos online
  (código em `src/editors/docs/`):
  - título editável, estrela, salvamento automático no navegador (localStorage);
  - menus Arquivo, Editar, Ver, Inserir, Formatar, Ferramentas e Ajuda;
  - barra de ferramentas: localizar, desfazer/refazer, imprimir, ortografia, pintar formatação,
    zoom, estilos, fonte, tamanho, negrito/itálico/sublinhado, cor do texto e de destaque, link,
    imagem, alinhamento, entrelinha, listas (marcadores, numerada, verificação), recuo, limpar formatação;
  - comentários: selecione um trecho e use o botão na margem, a barra ou Ctrl+Alt+M; cartões na
    margem direita alinhados ao texto, respostas, editar, excluir, resolver/reabrir, histórico com
    filtros e nome do autor (Ferramentas). Vão para o `.docx` como comentários do Word (respostas
    dentro do mesmo comentário; os resolvidos não são exportados);
  - contorno do documento, localizar e substituir (Ctrl+H), contagem de palavras, caracteres especiais,
    tabela por grade, quebra de página, configuração da página (A4/Carta, margens), tela cheia, modo visualização;
  - divisão real em páginas (`pagination.js`), com cabeçalho e rodapé repetidos em cada folha e número da página;
  - réguas horizontal e vertical em cm: arraste as margens e o recuo do parágrafo;
  - configuração da página: série A (A0–A7), série B (B4, B5 ISO/JIS), Carta, Ofício/Legal, SRA3, SRA4,
    Colegial e tamanho personalizado, retrato/paisagem e margens prontas (Normal, ABNT, Estreita, Larga);
  - abre `.docx` com leitor próprio (`docxImport.js`: estilos do Word com herança, fontes, tamanhos,
    cores, realce, alinhamento, recuo, espaçamento, listas, tabelas com mesclagem e fundo de célula,
    links, imagens, quebras de página, comentários, cabeçalho/rodapé, papel e margens), `.mdoc`, `.html`, `.txt`; baixa `.docx`, PDF (pela impressão), `.html`, `.txt`, `.mdoc`.
    O `.docx` exportado mantém fontes, tamanhos, cores, realce, links, alinhamento, entrelinha, recuo,
    listas, tabelas, imagens, quebras de página e o tamanho/margens da página.
- **gEdition Sheets** (`src/editors/sheets/`) — interface no estilo dos editores de planilha online,
  com a mesma casca do Docs e do Slides (menus, menu de contexto, diálogos e barra reaproveitados).
  - Grade virtualizada (milhares de linhas), linhas/colunas congeladas, mesclagem, redimensionar
    pelos cabeçalhos (clique duplo ajusta à largura), alça de preenchimento (séries e fórmulas),
    texto que invade células vazias vizinhas, linhas de grade, zoom.
  - Formatação: fonte, tamanho, negrito/itálico/tachado, cores de texto e preenchimento, bordas,
    alinhamento, quebra de texto, formatos de número pt-BR (R$, %, data, hora, casas decimais).
  - Fórmulas em português com `;` e vírgula decimal (`=SOMA(A1:A5;0,5)`), referências a outras
    páginas, ~120 funções; clicar/arrastar células durante a digitação insere a referência.
    Interpretadas sem `eval`; funções desconhecidas mostram o valor salvo no arquivo.
  - Inserir/excluir linhas e colunas (fórmulas ajustadas), classificar, localizar e substituir,
    colar especial, pintar formatação, links, resumo da seleção (Soma, Média, Contagem).
  - **XLSX** com ExcelJS (estilos, mesclagens, larguras, congelamento, cor das abas); **ODS**, **XLS**
    (só valores), **CSV/TSV** com SheetJS.
- **gEdition Slides** (`src/editors/slides/`) — interface no estilo dos editores de apresentação
  online: miniaturas com arrastar para reordenar, slide central com zoom, notas do apresentador,
  menus Arquivo/Editar/Ver/Inserir/Formatar/Slide/Organizar/Ferramentas/Ajuda e menu de contexto.
  - Texto rico (TipTap) em caixas e formas: fonte, tamanho, cor, realce, alinhamento, listas,
    espaçamento, links; espaços reservados "Clique para adicionar…".
  - 22 formas, linhas e setas (tracejado, pontas), imagens (upload, URL, colar); mover com guias
    de alinhamento, redimensionar, girar, inverter, ordem, alinhar e distribuir.
  - 10 layouts, 8 temas, plano de fundo (cor/imagem), transições, pular slide, tamanhos 16:9,
    16:10, 4:3, A4 ou personalizado.
  - Apresentação em tela cheia com transições, visualização do apresentador (S: notas, próximo
    slide, cronômetro), visualização em grade, impressão/PDF com uma página por slide.
  - **PPTX**: leitura própria (herança slide → layout → master, tema, texto rico, formas,
    linhas, imagens, notas, transições, slides ocultos) e gravação com pptxgenjs + transições.
  - **ODP**: leitor e gravador próprios (JSZip) com estilos, formas `enhanced-geometry`, linhas
    com marcadores, imagens, listas, espaços reservados, notas, transições e slides ocultos.

Formatos binários antigos `.doc` e `.ppt` não são suportados no navegador; exigiriam um
backend de conversão (ex.: LibreOffice headless).
- **gEdition Draw** — em desenvolvimento.

## Como rodar

```bash
npm install
npm run dev
```

Abre em http://localhost:5173.

## Build

```bash
npm run build
```

## App desktop (Windows)

Gera um instalador `.exe` (NSIS) em `release/`:

```bash
npm run dist
```

Para desenvolver com hot reload dentro do Electron:

```bash
npm run electron:dev
```

## Observação

Protótipo isolado, sem backend, banco ou alterações no Mcorp Drive. Formatos próprios sugeridos: `.mdoc`, `.msheet`, `.mslide`, `.excalidraw`.