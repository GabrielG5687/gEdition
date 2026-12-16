import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';

// Barra de menus (Arquivo, Editar, Ver…). Itens: { label, icon, shortcut, onClick, disabled,
// checked, submenu, render } ou '-' para divisória. `render(close)` desenha conteúdo próprio
// (ex.: a grade de tamanho de tabela).
export function MenuList({ items, close }) {
  const [openSub, setOpenSub] = useState(null);
  return (
    <div className="gd-menu" role="menu">
      {items.filter(Boolean).map((it, i) => {
        if (it === '-') return <div key={i} className="gd-menu-divider" />;
        if (it.render) return <div key={i}>{it.render(close)}</div>;
        const Icon = it.icon;
        return (
          <div
            key={i}
            role="menuitem"
            aria-disabled={it.disabled || undefined}
            className={`gd-menu-item${it.disabled ? ' disabled' : ''}${openSub === i ? ' open' : ''}`}
            onMouseEnter={() => setOpenSub(it.submenu ? i : null)}
            onClick={() => {
              if (it.disabled || it.submenu) return;
              close();
              it.onClick?.();
            }}
          >
            <span className="gd-menu-check">{it.checked ? <Check size={16} /> : Icon ? <Icon size={16} /> : null}</span>
            <span className="gd-menu-label">{it.label}</span>
            {it.shortcut && <span className="gd-menu-shortcut">{it.shortcut}</span>}
            {it.submenu && <ChevronRight size={16} className="gd-menu-arrow" />}
            {it.submenu && openSub === i && !it.disabled && (
              <div className="gd-submenu"><MenuList items={it.submenu} close={close} /></div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function MenuBar({ menus }) {
  const [open, setOpen] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (open == null) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(null); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    // preventDefault no mousedown mantém a seleção do texto enquanto o menu é usado.
    <div className="gd-menubar" ref={ref} onMouseDown={(e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }}>
      {menus.map((m, i) => (
        <div key={m.label} className="gd-menubar-entry">
          <button
            className={open === i ? 'gd-menubar-btn active' : 'gd-menubar-btn'}
            onClick={() => setOpen(open === i ? null : i)}
            onMouseEnter={() => { if (open != null) setOpen(i); }}
          >
            {m.label}
          </button>
          {open === i && <MenuList items={m.items} close={() => setOpen(null)} />}
        </div>
      ))}
    </div>
  );
}

// Grade para escolher linhas × colunas da tabela, como no menu Inserir > Tabela.
export function TableGridPicker({ onPick }) {
  const [hover, setHover] = useState({ r: 0, c: 0 });
  const N = 10;
  return (
    <div className="gd-table-grid" onMouseLeave={() => setHover({ r: 0, c: 0 })}>
      <div className="gd-table-grid-cells">
        {Array.from({ length: N * N }, (_, i) => {
          const r = Math.floor(i / N) + 1;
          const c = (i % N) + 1;
          return (
            <div
              key={i}
              className={r <= hover.r && c <= hover.c ? 'on' : ''}
              onMouseEnter={() => setHover({ r, c })}
              onClick={() => onPick(r, c)}
            />
          );
        })}
      </div>
      <div className="gd-table-grid-label">{hover.r ? `${hover.c} × ${hover.r}` : 'Selecione o tamanho'}</div>
    </div>
  );
}

// Menu de contexto (clique direito) com os mesmos itens da barra de menus. menu = { x, y, items }.
export function ContextMenu({ menu, onClose }) {
  useEffect(() => {
    const down = (e) => { if (!e.target.closest('.gd-ctx')) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    const t = setTimeout(() => window.addEventListener('mousedown', down), 0);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); window.removeEventListener('mousedown', down); window.removeEventListener('keydown', key); };
  }, [onClose]);
  const x = Math.min(menu.x, window.innerWidth - 290);
  const y = Math.min(menu.y, window.innerHeight - 30 - menu.items.length * 30);
  return createPortal(
    <div className="gd-ctx" style={{ left: Math.max(8, x), top: Math.max(8, y) }} onContextMenu={(e) => e.preventDefault()}>
      <MenuList items={menu.items} close={onClose} />
    </div>,
    document.body,
  );
}
