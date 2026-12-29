/**
 * Células de uma página, guardadas em blocos de 64 linhas.
 * Nunca muda depois de pronta: `with` devolve outra e copia só os blocos tocados,
 * então editar uma célula custa o mesmo em planilha pequena ou grande.
 * A chave é "linha,coluna", como no arquivo .msheet.
 */
const SHIFT = 6;
const blockOf = (k) => parseInt(k, 10) >> SHIFT;
const bounds = new WeakMap();

/** Última linha e coluna do bloco, contadas uma vez só. */
function boundsOf(block) {
  let b = bounds.get(block);
  if (!b) {
    b = { r: -1, c: -1 };
    for (const k of block.keys()) {
      const comma = k.indexOf(",");
      b.r = Math.max(b.r, +k.slice(0, comma));
      b.c = Math.max(b.c, +k.slice(comma + 1));
    }
    bounds.set(block, b);
  }
  return b;
}

export class Cells {
  constructor(blocks = new Map(), size = 0) {
    this.blocks = blocks;
    this.size = size;
  }

  /** De { "l,c": célula } ou de uma lista de pares. */
  static from(source) {
    const list =
      source instanceof Cells || Array.isArray(source)
        ? source
        : Object.entries(source);
    const blocks = new Map();
    let size = 0;
    for (const [k, cell] of list) {
      const id = blockOf(k);
      let block = blocks.get(id);
      if (!block) {
        block = new Map();
        blocks.set(id, block);
      }
      if (!block.has(k)) size += 1;
      block.set(k, cell);
    }
    return new Cells(blocks, size);
  }

  get(k) {
    return this.blocks.get(blockOf(k))?.get(k);
  }

  *[Symbol.iterator]() {
    for (const block of this.blocks.values()) yield* block;
  }

  /** Troca células: lista de [chave, célula | null]. null apaga. */
  with(list) {
    const blocks = new Map(this.blocks);
    const copied = new Set();
    let { size } = this;
    for (const [k, cell] of list) {
      const id = blockOf(k);
      let block = blocks.get(id);
      const had = block?.has(k) || false;
      if (!cell && !had) continue;
      if (!copied.has(id)) {
        copied.add(id);
        block = new Map(block);
        blocks.set(id, block);
      }
      if (cell) block.set(k, cell);
      else block.delete(k);
      size += Number(Boolean(cell)) - Number(had);
    }
    for (const id of copied) if (!blocks.get(id).size) blocks.delete(id);
    return new Cells(blocks, size);
  }

  /** Chaves que mudaram de `before` para cá. Blocos iguais nem são lidos. */
  changedFrom(before) {
    const keys = [];
    for (const [id, block] of this.blocks) {
      const old = before.blocks.get(id);
      if (old === block) continue;
      for (const [k, cell] of block) if (old?.get(k) !== cell) keys.push(k);
    }
    for (const [id, old] of before.blocks) {
      const block = this.blocks.get(id);
      if (old === block) continue;
      for (const k of old.keys()) if (!block?.has(k)) keys.push(k);
    }
    return keys;
  }

  /** Última linha e coluna com alguma célula; -1 se não houver. */
  last() {
    let r = -1;
    let c = -1;
    for (const block of this.blocks.values()) {
      const b = boundsOf(block);
      r = Math.max(r, b.r);
      c = Math.max(c, b.c);
    }
    return { r, c };
  }
}
