import { MapPinOff } from "lucide-react";
import { ButtonLink, EmptyState, PageContainer } from "../components/ui";

export default function NotFound() {
  return (
    <PageContainer size="content" className="campus-route-state">
      <EmptyState
        title="Bu sayfa bulunamadı"
        description="Bağlantı değişmiş veya ilan kaldırılmış olabilir."
        headingLevel={1}
        icon={<MapPinOff />}
        action={<ButtonLink href="/kesfet">Keşfet’e dön</ButtonLink>}
      />
    </PageContainer>
  );
}
