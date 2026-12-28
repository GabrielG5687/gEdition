# Prompt Técnico de Implementação — gEdition Spreadsheet Engine (Fase 1)

> **Destino:** Cursor / agente de código
> **Escopo:** Fase 1 — Fundação da grade
> **Repositório:** `gEdition` (React + Vite + Electron, JSX)
> **Módulo alvo:** `src/editors/sheets/` (atual) → migrar progressivamente para `src/modules/spreadsheet/`
> **Versão alvo:** 2.3.0 (após conclusão da Fase 1)

---

## 1. Contexto do repositório atual

- Stack: React 18, Vite 5, Electron 45, JSX (sem TypeScript ainda).
- Planilha atual: `src/editors/sheets/` com `SheetsEditor.jsx`, `Grid.jsx` (DOM-based), `model.js`, `format.js`, `formulas.js`.
- A grade atual renderiza células como elementos DOM (React), suporta ~1000×26 por padrão, com virtualização manual por `axis()`.
- O modelo de dados já é esparso (`sheet.cells` é um objeto `{ "r,c": cell }`), o que está alinhado com o princípio 3 da arquitetura.
- Já existem: fórmulas (97 funções), AutoFill, formatação, mesclagem, congelamento, múltiplas abas, Undo/Redo, import/export XLSX.
- **Não** existe: Canvas rendering, Web Workers, IndexedDB, separação em `engine/`/`rendering/`.

### Objetivo da Fase 1
Criar a **fundação da grade** sem quebrar a funcionalidade existente:
1. Dimensões do Excel (1.048.576 × 16.384).
2. `CellStore` esparso e independente da UI.
3. Viewport + virtualização horizontal e vertical.
4. Cabeçalhos de linha/coluna.
5. Rolagem suave.
6. Navegação por endereço (Name Box) até `XFD1048576` sem renderizar posições intermediárias.

> **Estratégia de migração:** não reescrever tudo de uma vez. Introduzir o novo motor em paralelo (`src/modules/spreadsheet/`) e adaptar `SheetsEditor` para consumir o `GridEngine` via adapter. A grade DOM atual permanece como fallback até a Fase 2.

---

## 2. Estrutura de pastas a criar

```
src/
└── modules/
    └── spreadsheet/
        ├── index.js
        ├── types/
        │   ├── Cell.js
        │   ├── Worksheet.js
        │   ├── Workbook.js
        │   └── Selection.js
        ├── utils/
        │   ├── CellAddress.js
        │   ├── ColumnLabel.js
        │   └── RangeUtils.js
        └── engine/
            ├── constants.js
            ├── CellStore.js
            ├── Workbook.js
            ├── Worksheet.js
            ├── GridEngine.js
            └── SelectionEngine.js
```

> TypeScript é desejável, mas o projeto usa JSX. **Manter `.js`/`.jsx` por enquanto** para não quebrar o build. Tipos via JSDoc quando útil.

---

## 3. Especificação técnica — Fase 1

### 3.1 Constantes (`engine/constants.js`)

```js
export const EXCEL_LIMITS = {
  MAX_ROWS: 1_048_576,
  MAX_COLUMNS: 16_384,
  DEFAULT_ROW_HEIGHT: 21,
  DEFAULT_COLUMN_WIDTH: 100,
};
export const HEADER_W = 46;
export const HEADER_H = 24;
```

### 3.2 Conversão de endereços (`utils/ColumnLabel.js`, `utils/CellAddress.js`)

- `columnToLabel(column)` → retorna `A`..`XFD`. Deve retornar `XFD` para `16383`.
- `labelToColumn(letters)` → índice 0-based. `XFD` → `16383`.
- `rowToLabel(row)` / `labelToRow` (1-based externamente, 0-based internamente).
- `parseAddress("A1")` → `{ row, column }` (0-based). Suporta `$A$1`.
- `formatAddress({row, column})` → `"A1"`.
- `parseRange("A1:Z1000")` → `{ r1, c1, r2, c2 }`.
- `formatRange(range)` → string.

**Testes obrigatórios:**
- `columnToLabel(0)==='A'`, `(25)==='Z'`, `(26)==='AA'`, `(16383)==='XFD'`.
- Round-trip: `labelToColumn(columnToLabel(n)) === n` para n em [0, 16383].
- `parseAddress('XFD1048576')` → `{row:1048575, column:16383}`.

### 3.3 CellStore (`engine/CellStore.js`)

Armazenamento esparso por `Map<string, CellData>` (chave `"r:c"`).

```js
export class CellStore {
  constructor() { this.cells = new Map(); }
  _key(row, col) { return `${row}:${col}`; }
  getCell(row, col) { return this.cells.get(this._key(row, col)) ?? { value: null }; }
  setCell(row, col, data) {
    const key = this._key(row, col);
    if (data.value == null && !data.formula && !data.styleId) { this.cells.delete(key); return; }
    this.cells.set(key, data);
  }
  deleteCell(row, col) { this.cells.delete(this._key(row, col)); }
  hasCell(row, col) { return this.cells.has(this._key(row, col)); }
  getUsedCellCount() { return this.cells.size; }
  // operações em lote
  setCells(patches) { /* patches: Array<[row,col,CellData|null]> */ }
  clearRange(range) { /* ... */ }
  *entries() { /* iterator */ }
}
```

**Requisitos de performance:**
- `getCell` não deve alocar objeto novo quando a célula existe.
- `setCells` em lote deve ser a única forma de aplicar múltiplas células (evita N atualizações).
- `getUsedCellCount` O(1).

### 3.4 Worksheet / Workbook (`engine/Worksheet.js`, `engine/Workbook.js`)

```js
export class Worksheet {
  constructor(name) {
    this.id = uid();
    this.name = name;
    this.rows = EXCEL_LIMITS.MAX_ROWS;   // dimensão lógica
    this.cols = EXCEL_LIMITS.MAX_COLUMNS;
    this.cells = new CellStore();
    this.colWidths = new Map();   // col -> px
    this.rowHeights = new Map();  // row -> px
    this.merges = [];
    this.frozen = { rows: 0, cols: 0 };
  }
  colWidth(c) { return this.colWidths.get(c) ?? EXCEL_LIMITS.DEFAULT_COLUMN_WIDTH; }
  rowHeight(r) { return this.rowHeights.get(r) ?? EXCEL_LIMITS.DEFAULT_ROW_HEIGHT; }
}

export class Workbook {
  constructor() { this.sheets = [new Worksheet('Página1')]; this.activeSheetIndex = 0; }
  activeSheet() { return this.sheets[this.activeSheetIndex]; }
}
```

> **Compatibilidade:** manter o modelo legado (`sheet.cells` como objeto) funcionando via adapter em `src/editors/sheets/model.js` até a migração completa. Não quebrar `SheetsEditor`.

### 3.5 GridEngine (`engine/GridEngine.js`)

Responsável por viewport, scroll, geometria.

```js
export class GridEngine {
  constructor(worksheet, viewportEl) { ... }
  // geometria acumulada (cache)
  columnX(col) { /* posição px do início da coluna */ }
  rowY(row) { /* posição px do início da linha */ }
  columnAtX(x) { /* índice da coluna que contém x (busca binária) */ }
  rowAtY(y) { /* índice da linha que contém y */ }
  totalWidth() { return columnX(MAX_COLUMNS); }
  totalHeight() { return rowY(MAX_ROWS); }
  // viewport
  setViewport({ scrollTop, scrollLeft, width, height }) { ... }
  getVisibleRange(overscan = 5) { /* { startRow, endRow, startCol, endCol } */ }
  scrollToCell(row, col, align = 'nearest') { /* calcula scroll e dispara evento */ }
  scrollToAddress(addr) { /* parse + scrollToCell */ }
}
```

**Requisitos:**
- `columnX`/`rowY` com cache incremental (só tamanhos alterados entram no cálculo) — reusar lógica de `axis()` de `model.js`.
- `columnAtX`/`rowAtY` via busca binária O(log n).
- `getVisibleRange` com overscan configurável.
- Suportar linhas/colunas de tamanho variável (não assumir tamanho fixo).
- Congelamento de painéis: `frozenRows`, `frozenCols` afetam o cálculo do viewport (painel congelado renderizado separado).

### 3.6 SelectionEngine (`engine/SelectionEngine.js`)

```js
export class SelectionEngine {
  constructor() {
    this.activeCell = { row: 0, column: 0 };
    this.ranges = []; // CellRange[]
    this.mode = 'single'; // single | range | multi
  }
  setActiveCell(row, col) { ... }
  setRange(range) { ... }
  addRange(range) { ... }
  clear() { ... }
  isSelected(row, col) { ... }
  isInRange(range, row, col) { ... }
  expandTo(row, col) { /* arrastar seleção */ }
  toExcelAddress() { /* "A1" ou "A1:B10" */ }
}
```

Independente do React. A UI apenas lê `selectionEngine` e desenha a camada de seleção.

### 3.7 Renderização (Fase 1 — ainda DOM virtualizado)

> **Decisão Fase 1:** manter DOM virtualizado (React) para não quebrar tudo de uma vez. Canvas entra na Fase 5. O `GridEngine` fornece o `visibleRange`; o componente React renderiza apenas essas células.

Criar `components/GridViewport.jsx` que:
- Recebe `gridEngine`, `worksheet`, `selectionEngine`.
- Lê `visibleRange` do `gridEngine`.
- Renderiza apenas células em `[startRow..endRow] × [startCol..endCol]`.
- Posiciona células com `position: absolute` usando `columnX`/`rowY`.
- Renderiza cabeçalhos de linha/coluna separadamente.
- Overscan de 5 células.

**Meta de performance Fase 1:** células no DOM ≤ (viewport + overscan)². Para viewport 30×15 com overscan 5 → ~40×25 = 1000 células máx.

---

## 4. Critérios de aceitação — Fase 1

### Funcionais
- [ ] `columnToLabel(16383) === 'XFD'`.
- [ ] `parseAddress('XFD1048576')` retorna `{row:1048575, column:16383}`.
- [ ] `CellStore` armazena e recupera células por endereço; células vazias são removidas.
- [ ] `CellStore.setCells` aplica N patches em uma única operação.
- [ ] `GridEngine.getVisibleRange()` retorna apenas células visíveis + overscan.
- [ ] `GridEngine.scrollToAddress('XFD1048576')` atualiza o scroll sem renderizar posições intermediárias.
- [ ] `SelectionEngine` suporta célula ativa, intervalo e multi-seleção.
- [ ] Grade virtualizada renderiza ≤ 1500 células DOM para viewport padrão.
- [ ] Rolagem vertical/horizontal mantém ~60 FPS em planilha vazia de dimensão completa.
- [ ] Funcionalidade existente (edição, fórmulas, AutoFill, formatação) permanece funcionando via adapter.

### Performance (metas iniciais, não benchmarks finais)
- [ ] Renderização inicial da grade vazia < 100 ms.
- [ ] Resposta de edição simples < 16 ms.
- [ ] Navegação para `XFD1048576` < 50 ms.
- [ ] Memória da grade vazia independente do número total de células (sem array de 1M×16K).

### Testes
- [ ] Testes unitários para `ColumnLabel` (round-trip completo 0..16383).
- [ ] Testes unitários para `CellStore` (set/get/delete/lote).
- [ ] Testes unitários para `GridEngine` (visibleRange, scrollToCell, geometria variável).
- [ ] Testes de integração: abrir planilha, rolar até o fim, verificar contagem de células DOM.
- [ ] Teste de regressão: suite existente de AutoFill e fórmulas continua passando.

---

## 5. Ordem de implementação (commits sugeridos)

1. `feat(spreadsheet): add constants and address utils` — `constants.js`, `ColumnLabel.js`, `CellAddress.js`.
2. `feat(spreadsheet): add CellStore sparse storage` — `CellStore.js` + testes.
3. `feat(spreadsheet): add Worksheet and Workbook models` — `Worksheet.js`, `Workbook.js`.
4. `feat(spreadsheet): add GridEngine with virtualization` — `GridEngine.js` + testes.
5. `feat(spreadsheet): add SelectionEngine` — `SelectionEngine.js`.
6. `feat(spreadsheet): add GridViewport component` — `GridViewport.jsx` consumindo o engine.
7. `feat(spreadsheet): add adapter from legacy sheet model` — ponte `src/editors/sheets/model.js` ↔ novo motor.
8. `test(spreadsheet): phase 1 acceptance tests` — testes de aceitação.

Cada commit deve manter o build funcionando (`npm run build`).

---

## 6. Restrições e não-objetivos da Fase 1

- **Não** implementar Canvas (Fase 5).
- **Não** implementar Web Workers (Fase 6).
- **Não** implementar IndexedDB (Fase 6).
- **Não** reescrever o motor de fórmulas (já existe em `formulas.js`; apenas adaptar a interface).
- **Não** quebrar a funcionalidade existente de `SheetsEditor`.
- **Não** migrar para TypeScript nesta fase.

---

## 7. Prompt para o Cursor (copiar e colar)

> Você é um engenheiro frontend sênior. Implemente a Fase 1 da arquitetura de planilhas do gEdition descrita neste documento, **sem quebrar o build existente** (`npm run build` deve passar ao final de cada commit).
>
> Regras:
> 1. Manter `.js`/`.jsx` (sem TypeScript).
> 2. Criar apenas os arquivos listados na seção 2.
> 3. Implementar os módulos na ordem da seção 5 (um commit por passo).
> 4. Reusar a lógica de `axis()` de `src/editors/sheets/model.js` ao implementar `GridEngine`.
> 5. Manter `SheetsEditor.jsx` funcionando via adapter; não remover código legado.
> 6. Adicionar testes unitários em `src/modules/spreadsheet/__tests__/` (usar Vitest se disponível; caso contrário, criar harness mínimo com `node`).
> 7. Ao final, validar todos os critérios de aceitação da seção 4.
>
> Comece pelo passo 1 (constantes + endereços) e aguarde confirmação antes de avançar.

---

## 8. Referências

- TanStack Virtual — https://tanstack.com/virtual/latest
- Design de Google Sheets — https://completefrontend.com/system-design/problems/google-sheets
- GRID Technical Overview — https://grid.is/technical-overview
- a1sheet — https://github.com/iRajatDas/a1sheet
- Repositório atual: `src/editors/sheets/` (model.js, format.js, formulas.js, Grid.jsx, SheetsEditor.jsx)
