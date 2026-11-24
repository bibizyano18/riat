"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "../../app/page.module.css";

export default function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.modal}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <button className={styles.close} onClick={onClose} aria-label="Закрыть">×</button>
      <h2 id="modal-title">{title}</h2>
      {children}
    </dialog>
  );
}
