# gEdition

Protótipo de editor semelhante ao Office.

## Programas

O instalador coloca no computador o **gEdition** (início com os quatro editores) e um programa para
cada editor, com atalho e ícone próprios:

| Programa | Arquivos que salva direto | Arquivos que converte ao abrir |
| --- | --- | --- |
| **gEdition Docs** | `.docx`, `.mdoc` | `.txt`, `.md`, `.html` |
| **gEdition Sheets** | `.xlsx`, `.msheet` | `.xls`, `.xlsm`, `.ods`, `.csv`, `.tsv` |
| **gEdition Slides** | `.pptx` | `.odp`, `.mslide` |
| **gEdition Draw** | `.excalidraw` | |

- Um arquivo convertido abre como documento novo; o original não muda.
- `.txt`, `.md` e `.html` aparecem só em "Abrir com". Os outros abrem com duplo clique, a menos que a
  pessoa já tenha escolhido outro programa em Configurações > Aplicativos padrão.
- Só grava no arquivo ao clicar em Salvar ou com Ctrl+S. Enquanto isso, uma cópia local permite
  recuperar o trabalho se o programa ou o computador cair.
- `.doc` e `.ppt` antigos não são suportados.

## Estrutura

- `src/escritorio/` — os quatro editores (`docs/`, `sheets/`, `slides/`, `draw/`) e a casca comum.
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

Gera um instalador `.exe` (NSIS) em `release/`, com os cinco programas. Precisa do Windows com
.NET Framework 4, que já vem no sistema:

```bash
npm run dist
```

Para desenvolver com hot reload dentro do Electron:

```bash
npm run electron:dev
```
