import { CircleAlert, LockKeyhole, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";
import { EmptyState, type EmptyStateProps } from "./empty-state";

type StateBody = Pick<EmptyStateProps, "description" | "action" | "headingLevel">;

export type AsyncStateProps =
  | { status: "ready"; children: ReactNode }
  | { status: "loading"; title?: string; children?: ReactNode }
  | ({ status: "empty" | "forbidden"; title?: string } & StateBody)
  | ({ status: "error" | "offline"; title?: string; onRetry?: () => void } & StateBody);

export function AsyncState(props: AsyncStateProps) {
  switch (props.status) {
    case "ready":
      return props.children;
    case "loading":
      return (
        <div className="campus-loading" role="status" aria-busy="true">
          <span className="sr-only">{props.title ?? "Yükleniyor…"}</span>
          {props.children ?? <div className="campus-loading__spinner" aria-hidden="true" />}
        </div>
      );
    case "empty":
      return (
        <EmptyState
          title={props.title ?? "Sonuç bulunamadı"}
          description={props.description}
          action={props.action}
          headingLevel={props.headingLevel}
        />
      );
    case "forbidden":
      return (
        <EmptyState
          title={props.title ?? "Bu sayfaya erişimin yok"}
          description={props.description}
          action={props.action}
          headingLevel={props.headingLevel}
          icon={<LockKeyhole />}
        />
      );
    case "error":
    case "offline": {
      const isOffline = props.status === "offline";
      const defaultTitle = isOffline ? "İnternet bağlantısı yok" : "Bir sorun oluştu";
      const defaultDescription = isOffline
        ? "Bağlantını kontrol edip yeniden dene."
        : "Sayfa yüklenemedi. Tekrar deneyebilirsin.";
      const retry = props.onRetry && <Button onClick={props.onRetry}>Tekrar dene</Button>;

      return (
        <EmptyState
          title={props.title ?? defaultTitle}
          description={props.description ?? defaultDescription}
          action={props.action ?? retry}
          headingLevel={props.headingLevel}
          icon={isOffline ? <WifiOff /> : <CircleAlert />}
        />
      );
    }
  }
}
