import React, { useEffect, useRef, useState } from "react";
import { Dropdown, Spinner } from "react-bootstrap";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  FileText,
  Loader2,
  PenTool,
  Play,
  Presentation,
  Save,
  Shapes,
  Table,
} from "lucide-react";
import { officeDisplayName, officeStatusLabel } from "./officeFormats.logic.js";

const STATUS_ICON = {
  saving: Loader2,
  saved: Check,
  dirty: Save,
  conflict: AlertTriangle,
  error: AlertTriangle,
};

const PRODUCT_ICON = {
  draw: PenTool,
  docs: FileText,
  sheets: Table,
  slides: Presentation,
  quadro: Shapes,
};

function MenuItems({ items }) {
  return items.map((item, i) =>
    item === "-" ? (
      // eslint-disable-next-line react/no-array-index-key
      <Dropdown.Divider key={i} />
    ) : (
      <Dropdown.Item
        key={item.label}
        as="button"
        type="button"
        disabled={item.disabled}
        onClick={item.run}
      >
        {item.label}
        {item.shortcut && <kbd className="ge-shortcut">{item.shortcut}</kbd>}
      </Dropdown.Item>
    )
  );
}

/**
 * Moldura comum dos editores do gEdition:
 * voltar, menu do programa, nome, indicador de salvamento, exportar, salvar e apresentar.
 */
export default function OfficeShell({
  file,
  config,
  readOnly,
  status,
  savedAt,
  menu,
  saveMenu,
  exports = [],
  present = [],
  onBack,
  onSave,
  onRename,
  banner,
  children,
}) {
  const displayName = officeDisplayName(file?.name, config);
  const [nameDraft, setNameDraft] = useState(displayName);
  const editingRef = useRef(false);

  useEffect(() => {
    if (!editingRef.current) setNameDraft(displayName);
  }, [displayName]);

  const commitName = async () => {
    editingRef.current = false;
    const next = nameDraft.trim();
    if (!next || next === displayName) {
      setNameDraft(displayName);
      return;
    }
    const ok = await onRename(next);
    if (!ok) setNameDraft(displayName);
  };

  const StatusIcon = STATUS_ICON[status] || null;
  const ProductIcon = PRODUCT_ICON[config?.kind] || PenTool;

  return (
    <div className={`office-app office-app--${config?.kind || "unknown"}`}>
      <header className="office-topbar">
        {onBack && (
          <button
            type="button"
            className="office-icon-btn office-icon-btn--back"
            onClick={onBack}
            aria-label="Voltar ao início"
            title="Voltar ao início"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        )}

        <Dropdown>
          <Dropdown.Toggle
            as="button"
            type="button"
            bsPrefix="ge-product"
            className="office-topbar__product"
            aria-label={`Menu do ${config?.product}`}
            title="Novo, abrir e outras opções"
          >
            <ProductIcon size={22} aria-hidden="true" />
            <ChevronDown size={14} aria-hidden="true" className="ge-product__more" />
          </Dropdown.Toggle>
          <Dropdown.Menu>
            <MenuItems items={menu} />
          </Dropdown.Menu>
        </Dropdown>

        <div className="office-topbar__title">
          <input
            className="office-topbar__name"
            value={nameDraft}
            aria-label="Nome do arquivo"
            disabled={readOnly}
            onFocus={() => {
              editingRef.current = true;
            }}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                editingRef.current = false;
                setNameDraft(displayName);
                e.currentTarget.blur();
              }
            }}
          />
          <span
            className="office-topbar__product-name"
            title={file?.path || undefined}
          >
            {config?.product}
            {config?.formatLabel ? ` • ${config.formatLabel}` : ""}
          </span>
        </div>

        <span
          className={`office-status office-status--${
            readOnly ? "readonly" : status
          }`}
          role="status"
          aria-live="polite"
        >
          {StatusIcon && !readOnly ? (
            <StatusIcon
              size={14}
              aria-hidden="true"
              className={status === "saving" ? "office-spin" : undefined}
            />
          ) : null}
          {officeStatusLabel({ status, savedAt, readOnly })}
        </span>

        <div className="office-topbar__actions">
          {exports.length > 0 && (
            <Dropdown align="end">
              <Dropdown.Toggle
                as="button"
                type="button"
                className="office-btn"
                aria-label="Exportar"
              >
                <Download size={16} aria-hidden="true" />
                <span className="office-btn__label">Exportar</span>
              </Dropdown.Toggle>
              <Dropdown.Menu>
                {exports.map((item) => (
                  <Dropdown.Item
                    key={item.id}
                    as="button"
                    type="button"
                    onClick={item.run}
                  >
                    {item.label}
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown>
          )}
          {!readOnly && (
            <Dropdown align="end" className="office-split">
              <button
                type="button"
                className="office-btn office-btn--primary"
                onClick={onSave}
                disabled={status === "saving"}
                title="Salvar (Ctrl+S)"
              >
                {status === "saving" ? (
                  <Spinner animation="border" size="sm" aria-hidden="true" />
                ) : (
                  <Save size={16} aria-hidden="true" />
                )}
                <span className="office-btn__label">Salvar</span>
              </button>
              <Dropdown.Toggle
                as="button"
                type="button"
                className="office-btn office-btn--primary"
                aria-label="Outras formas de salvar"
                title="Outras formas de salvar"
              />
              <Dropdown.Menu>
                <MenuItems items={saveMenu} />
              </Dropdown.Menu>
            </Dropdown>
          )}
          {present.length > 0 && (
            <Dropdown align="end" className="office-split">
              <button
                type="button"
                className="office-btn office-btn--strong"
                onClick={present[0].run}
                aria-label={present[0].label}
                title={present[0].label}
              >
                <Play size={16} aria-hidden="true" />
                <span className="office-btn__label">Apresentar</span>
              </button>
              <Dropdown.Toggle
                as="button"
                type="button"
                className="office-btn office-btn--strong"
                aria-label="Outras formas de apresentar"
                title="Outras formas de apresentar"
              />
              <Dropdown.Menu>
                {present.map((item) => (
                  <Dropdown.Item
                    key={item.id}
                    as="button"
                    type="button"
                    onClick={item.run}
                  >
                    {item.label}
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown>
          )}
        </div>
      </header>

      {banner}

      <main className="office-body">{children}</main>
    </div>
  );
}
