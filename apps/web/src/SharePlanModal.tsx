import { useEffect, useRef, useState } from "react";

export function SharePlanModal({
  title,
  summary,
  shareUrl: suppliedShareUrl,
  onClose,
}: {
  title: string;
  summary: string;
  shareUrl?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState("");
  const [fallback, setFallback] = useState("");
  const shareUrl = suppliedShareUrl ?? window.location.href;

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButton.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key !== "Tab" || !dialog.current) return;
      const controls = Array.from(
        dialog.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], textarea:not([disabled])",
        ),
      );
      if (controls.length === 0) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [onClose]);

  async function copy(text: string, successMessage: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error("Clipboard API unavailable");
      }
      setFallback("");
      setStatus(successMessage);
    } catch {
      setFallback(text);
      setStatus("Copy is unavailable here. Select and copy the text below.");
    }
  }

  const message = `${title}\n${summary}\n${shareUrl}`;
  const mailto = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(message)}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(message)}`;

  return (
    <div
      className="share-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        aria-labelledby="share-plan-title"
        aria-modal="true"
        className="share-plan-modal"
        ref={dialog}
        role="dialog"
      >
        <div className="share-modal-heading">
          <h2 id="share-plan-title">{title}</h2>
          <button
            aria-label="Close sharing dialog"
            className="button button-secondary"
            onClick={onClose}
            ref={closeButton}
            type="button"
          >
            Close
          </button>
        </div>
        <p>{summary}</p>
        <label htmlFor="share-plan-link">Shareable link</label>
        <input id="share-plan-link" readOnly value={shareUrl} />
        <div className="share-modal-actions">
          <button
            className="button"
            onClick={() => void copy(shareUrl, "Link copied.")}
            type="button"
          >
            Copy link
          </button>
          <button
            className="button button-secondary"
            onClick={() => void copy(message, "Summary copied.")}
            type="button"
          >
            Copy summary
          </button>
          <a
            className="button button-secondary"
            href={mailto}
            rel="noopener noreferrer"
          >
            Email
          </a>
          <a
            className="button button-secondary"
            href={whatsapp}
            rel="noopener noreferrer"
            target="_blank"
          >
            WhatsApp
          </a>
        </div>
        {status && <p role="status">{status}</p>}
        {fallback && (
          <label htmlFor="share-copy-fallback">
            Copyable text
            <textarea id="share-copy-fallback" readOnly value={fallback} />
          </label>
        )}
      </div>
    </div>
  );
}

export function SharePlanLauncher({
  title,
  summary,
  buttonLabel,
  shareUrl,
  disabled = false,
}: {
  title: string;
  summary: string;
  buttonLabel: string;
  shareUrl?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="button button-secondary"
        disabled={disabled}
        onClick={() => setOpen(true)}
        type="button"
      >
        {buttonLabel}
      </button>
      {open && (
        <SharePlanModal
          onClose={() => setOpen(false)}
          summary={summary}
          shareUrl={shareUrl}
          title={title}
        />
      )}
    </>
  );
}
