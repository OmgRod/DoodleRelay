import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { QrCode, X } from "lucide-react";
import QRCode from "qrcode";

export default function RoomQr({ code }) {
  const [open, setOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [retroQrDataUrl, setRetroQrDataUrl] = useState("");

  useEffect(() => {
    const roomUrl = `${window.location.origin}/room/${code}`;
    const retroUrl = `${window.location.origin}/retro?room=${code}`;
    QRCode.toDataURL(roomUrl, { width: 220, margin: 2 }).then(setQrDataUrl).catch(() => {});
    QRCode.toDataURL(retroUrl, { width: 110, margin: 2 }).then(setRetroQrDataUrl).catch(() => {});
  }, [code]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Show the room QR code"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-ink/15 bg-white text-ink/60 transition hover:border-ink/35 hover:text-ink"
      >
        <QrCode className="h-4 w-4" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[9999] grid place-items-center bg-ink/60 p-4"
          >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-ink/10 bg-white p-5 text-center shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div className="text-left">
                <p className="font-display text-lg font-semibold text-ink">Scan to join</p>
                <p className="text-xs text-ink/50">Room {code}</p>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="grid h-7 w-7 place-items-center rounded-full bg-ink/5 text-ink/50 transition hover:bg-ink/10 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt={`QR code to join room ${code}`}
                width={220}
                height={220}
                className="mx-auto mt-4 rounded-xl border border-ink/10"
              />
            )}

            <div className="mt-5 border-t border-ink/10 pt-4">
              <p className="text-xs font-semibold text-ink/60">
                On a 3DS or an old browser? Scan this one instead.
              </p>
              {retroQrDataUrl && (
                <img
                  src={retroQrDataUrl}
                  alt={`QR code for the retro room ${code}`}
                  width={110}
                  height={110}
                  className="mx-auto mt-2 rounded-lg border border-ink/10"
                />
              )}
            </div>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}