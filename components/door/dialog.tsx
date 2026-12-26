import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Button } from "../ui";
import css from "./door.module.css";

/** A native modal dialog that is open for as long as it is rendered. The browser handles focus and Escape. */
export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // It has to close while it is still in the page, or the browser cannot give the focus back. A plain effect is too late.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={css.dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={css.dialogTop}>
        <h2>{title}</h2>
        <Button look="quiet" onClick={onClose}>
          Close
        </Button>
      </div>
      {children}
    </dialog>
  );
}
