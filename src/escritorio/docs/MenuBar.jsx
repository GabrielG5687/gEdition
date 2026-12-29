import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Check, ChevronRight } from "lucide-react";
import useOutsidePress from "./useOutsidePress.js";

// Barra de menus (Arquivo, Editar, Ver…). Itens: { label, icon, shortcut, onClick, disabled,
// checked, submenu, render } ou '-' para divisória. `render(close)` desenha conteúdo próprio
// (ex.: a grade de tamanho de tabela).
const MENU_ITEMS = ':scope > [role="menuitem"], :scope > div > button';
const focusFirstItem = (menu) => menu?.querySelector(MENU_ITEMS)?.focus();

/** Sobe o submenu que passaria da borda de baixo da janela. */
function SubMenu({ children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const menu = ref.current.firstElementChild;
    const { top, bottom } = menu.getBoundingClientRect();
    const over = Math.min(bottom - window.innerHeight + 8, top - 8);
    if (over > 0) menu.style.marginTop = `${-over}px`;
  }, []);
  return (
    <div className="gd-submenu" ref={ref}>
      {children}
    </div>
  );
}

export function MenuList({ items, close }) {
  const [openSub, setOpenSub] = useState(null);
  const ref = useRef(null);
  // Só responde quando o foco já está no menu (aberto pelo teclado)
  const onKeyDown = (e) => {
    const options = [...ref.current.querySelectorAll(MENU_ITEMS)];
    const at = options.indexOf(document.activeElement);
    if (at < 0) return;
    const hasSub = options[at].getAttribute("aria-haspopup") === "menu";
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) options[(at + step + options.length) % options.length].focus();
    else if (e.key === "Home") options[0].focus();
    else if (e.key === "End") options[options.length - 1].focus();
    else if (
      e.key === "Enter" ||
      e.key === " " ||
      (e.key === "ArrowRight" && hasSub)
    ) {
      const option = options[at];
      if (hasSub && option.getAttribute("aria-disabled") !== "true") {
        flushSync(() => setOpenSub(Number(option.dataset.index)));
        focusFirstItem(option.querySelector(".gd-submenu > .gd-menu"));
      } else option.click();
    } else if (e.key === "ArrowLeft") {
      const parent = ref.current.parentElement.closest('[role="menuitem"]');
      if (!parent) return;
      parent.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div className="gd-menu" role="menu" ref={ref} onKeyDown={onKeyDown}>
      {items.filter(Boolean).map((it, i) => {
        if (it === "-") return <div key={i} className="gd-menu-divider" />;
        if (it.render) return <div key={i}>{it.render(close)}</div>;
        const Icon = it.icon;
        return (
          <div
            key={i}
            role="menuitem"
            tabIndex={-1}
            data-index={i}
            aria-haspopup={it.submenu ? "menu" : undefined}
            aria-expanded={it.submenu ? openSub === i : undefined}
            aria-disabled={it.disabled || undefined}
            className={`gd-menu-item${it.disabled ? " disabled" : ""}${
              openSub === i ? " open" : ""
            }`}
            onMouseEnter={() => setOpenSub(it.submenu ? i : null)}
            onClick={() => {
              if (it.disabled || it.submenu) return;
              close();
              it.onClick?.();
            }}
          >
            <span className="gd-menu-check">
              {it.checked ? (
                <Check size={16} />
              ) : Icon ? (
                <Icon size={16} />
              ) : null}
            </span>
            <span className="gd-menu-label">{it.label}</span>
            {it.shortcut && (
              <span className="gd-menu-shortcut">{it.shortcut}</span>
            )}
            {it.submenu && <ChevronRight size={16} className="gd-menu-arrow" />}
            {it.submenu && openSub === i && !it.disabled && (
              <SubMenu>
                <MenuList items={it.submenu} close={close} />
              </SubMenu>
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

  useOutsidePress(ref, open != null, () => setOpen(null));
  useEffect(() => {
    if (open == null) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Teclado: setas trocam de menu; Enter ou seta para baixo entram nele
  const focusMenu = (index) => {
    flushSync(() => setOpen(index));
    focusFirstItem(
      ref.current.children[index].querySelector(":scope > .gd-menu")
    );
  };
  const onKeyDown = (e) => {
    const buttons = [...ref.current.querySelectorAll(".gd-menubar-btn")];
    const inBar = buttons.indexOf(document.activeElement);
    const at = inBar >= 0 ? inBar : open;
    if (at == null) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) {
      const next = (at + step + buttons.length) % buttons.length;
      if (open == null) buttons[next].focus();
      else focusMenu(next);
    } else if (e.key === "ArrowDown" && inBar >= 0) focusMenu(at);
    else if (e.key === "Escape" && open != null) {
      buttons[at].focus();
      return;
    } else return;
    e.preventDefault();
  };

  return (
    // preventDefault no mousedown mantém a seleção do texto enquanto o menu é usado.
    <div
      className="gd-menubar"
      ref={ref}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        if (e.target.tagName !== "INPUT") e.preventDefault();
      }}
    >
      {menus.map((m, i) => (
        <div key={m.label} className="gd-menubar-entry">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open === i}
            className={open === i ? "gd-menubar-btn active" : "gd-menubar-btn"}
            onClick={(e) => {
              // detail 0: acionado pelo teclado
              if (e.detail === 0 && open !== i) focusMenu(i);
              else setOpen(open === i ? null : i);
            }}
            onMouseEnter={() => {
              if (open != null) setOpen(i);
            }}
          >
            {m.label}
          </button>
          {open === i && (
            <MenuList items={m.items} close={() => setOpen(null)} />
          )}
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
    <div
      className="gd-table-grid"
      onMouseLeave={() => setHover({ r: 0, c: 0 })}
    >
      <div className="gd-table-grid-cells">
        {Array.from({ length: N * N }, (_, i) => {
          const r = Math.floor(i / N) + 1;
          const c = (i % N) + 1;
          return (
            <div
              key={i}
              className={r <= hover.r && c <= hover.c ? "on" : ""}
              onMouseEnter={() => setHover({ r, c })}
              onClick={() => onPick(r, c)}
            />
          );
        })}
      </div>
      <div className="gd-table-grid-label">
        {hover.r ? `${hover.c} × ${hover.r}` : "Selecione o tamanho"}
      </div>
    </div>
  );
}

// Menu de contexto (clique direito) com os mesmos itens da barra de menus. menu = { x, y, items }.
// container: elemento do editor, para o menu seguir o tema claro/escuro.
// takeFocus: o foco vai para o primeiro item (menu usado também pelo teclado).
export function ContextMenu({ menu, onClose, container, takeFocus = false }) {
  const ref = useRef(null);
  const [place, setPlace] = useState({ x: menu.x, y: menu.y, className: "" });
  // Mantém o menu na tela; sem espaço, os submenus abrem para a esquerda ou para cima.
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    const x = Math.max(8, Math.min(menu.x, window.innerWidth - w - 8));
    const y = Math.max(8, Math.min(menu.y, window.innerHeight - h - 8));
    const left = x + w * 3 > window.innerWidth && x > window.innerWidth - x - w;
    const up = y + h + 160 > window.innerHeight;
    setPlace({
      x,
      y,
      className: `${left ? " gd-ctx--left" : ""}${up ? " gd-ctx--up" : ""}`,
    });
  }, [menu.x, menu.y]);
  useEffect(() => {
    if (takeFocus) focusFirstItem(ref.current?.querySelector(".gd-menu"));
  }, [menu, takeFocus]);
  useOutsidePress(ref, true, onClose);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return createPortal(
    <div
      ref={ref}
      className={`gd-ctx${place.className}`}
      style={{ left: place.x, top: place.y }}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()} // mantém a seleção do documento
    >
      <MenuList items={menu.items} close={onClose} />
    </div>,
    container || document.body
  );
}
