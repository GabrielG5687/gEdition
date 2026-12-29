import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { onNotice } from "./notify.js";

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};
const TIME = { success: 4000, info: 7000, warning: 9000, error: 12000 };

function Toast({ notice, onClose }) {
  const { id, type, title, message } = notice;
  useEffect(() => {
    const timer = setTimeout(() => onClose(id), TIME[type]);
    return () => clearTimeout(timer);
  }, [id, onClose, type]);
  const Icon = ICONS[type];
  return (
    <div
      className={`ge-toast ge-toast--${type}`}
      role={type === "error" ? "alert" : "status"}
    >
      <Icon size={18} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        {message && <p>{message}</p>}
      </div>
      <button type="button" aria-label="Fechar aviso" onClick={() => onClose(id)}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function Toasts() {
  const [list, setList] = useState([]);
  useEffect(
    () => onNotice((notice) => setList((now) => [...now.slice(-3), notice])),
    []
  );
  const close = useCallback(
    (id) => setList((now) => now.filter((n) => n.id !== id)),
    []
  );
  return (
    <div className="ge-toasts">
      {list.map((notice) => (
        <Toast key={notice.id} notice={notice} onClose={close} />
      ))}
    </div>
  );
}
