# gEdition

Protótipo de editor semelhante ao Office.

## Programas

O instalador coloca no computador o **gEdition** (início com os cinco editores) e um programa para
cada editor, com atalho e ícone próprios:

| Programa | Arquivos que salva direto | Arquivos que converte ao abrir |
| --- | --- | --- |
| **gEdition Docs** | `.docx`, `.mdoc` | `.txt`, `.md`, `.html` |
| **gEdition Sheets** | `.xlsx`, `.msheet` | `.xls`, `.xlsm`, `.ods`, `.csv`, `.tsv` |
| **gEdition Slides** | `.pptx` | `.odp`, `.mslide` |
| **gEdition Draw** | `.excalidraw` | |
| **gEdition Quadro** (gQuadro) | `.gquadro` | |

- Um arquivo convertido abre como documento novo; o original não muda.
- `.txt`, `.md` e `.html` aparecem só em "Abrir com". Os outros abrem com duplo clique, a menos que a
  pessoa já tenha escolhido outro programa em Configurações > Aplicativos padrão.
- Só grava no arquivo ao clicar em Salvar ou com Ctrl+S. Enquanto isso, uma cópia local permite
  recuperar o trabalho se o programa ou o computador cair.
- `.doc` e `.ppt` antigos não são suportados.

## Estrutura

- `src/escritorio/` — os cinco editores (`docs/`, `sheets/`, `slides/`, `draw/`, `quadro/`) e a casca comum.
- `src/escritorio/quadro/StartScreen.jsx` e `pages.logic.js` — tela inicial do gQuadro (post, story, A4, outro tamanho,
  quadro sem limite ou direto o editor de foto) e a página de tamanho certo, que vale também na exportação.
- `src/escritorio/quadro/imagem/` — textos de uma imagem editáveis e separação dela em elementos soltos
  (`split.logic.js`): reconhecimento (PP-OCRv5, no próprio computador), letras que
  viram texto, fundo reconstruído e exportação no tamanho original. Os modelos ficam em `public/ocr/`.
- `src/escritorio/quadro/foto/` — "Editar foto": camadas, máscaras, seleções, pincéis, retoque, ajustes, filtros
  e estilos. O motor é o do PhotoCraft (MIT/Apache-2.0) em WebAssembly: ligação em `engine/foto/`, pronto em
  `public/foto/motor.wasm`. Compilar de novo exige Rust (veja `engine/foto/Cargo.toml`); usar, não.
- `src/escritorio/desktop/` — ponte com o Electron, conversão de formatos e avisos.
- `electron/` — janelas (`main.cjs`), arquivos (`files.cjs`), argumentos (`launch.cjs`) e cotações do
  Banco Central (`currencies.cjs`).
- `build/` — ícones, executáveis de cada programa (`launcher/`, `after-pack.cjs`) e associações de
  arquivo (`installer.nsh`).
- `src/editors/` — editores da versão 2.2, sem uso.

## Como rodar

```bash
npm install
npm run dev
```

Abre em http://localhost:5173.

## Testes e build

```bash
npm test
npm run build
```

## App desktop (Windows)

Gera um instalador `.exe` (NSIS) em `release/`, com os seis programas. Precisa do Windows com
.NET Framework 4, que já vem no sistema:

```bash
npm run dist
```

Para desenvolver com hot reload dentro do Electron:

```bash
npm run electron:dev
```
