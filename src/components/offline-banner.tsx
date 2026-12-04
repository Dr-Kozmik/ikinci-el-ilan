"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnline() {
  return navigator.onLine;
}

function getServerOnline() {
  return true;
}

export function OfflineBanner() {
  const isOnline = useSyncExternalStore(subscribe, getOnline, getServerOnline);

  return (
    <div className="campus-connection-status" role="status">
      {!isOnline && (
        <div className="campus-offline-banner">
          <WifiOff size={18} aria-hidden="true" />
          <span>İnternet bağlantısı yok. Yeniden bağlandığında sayfayı tekrar deneyebilirsin.</span>
        </div>
      )}
    </div>
  );
}
