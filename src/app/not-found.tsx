import { Compass } from "lucide-react";
import { ButtonLink, EmptyState, PageContainer } from "@/features/ui";

export default function NotFound() {
  return (
    <PageContainer size="content" className="campus-route-state">
      <EmptyState
        className="border-t-4 border-t-support"
        title="Bu sayfa bulunamadı"
        description="Aradığın bağlantı değişmiş, sayfa taşınmış ya da ilan yayından kaldırılmış olabilir."
        headingLevel={1}
        icon={<Compass />}
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <ButtonLink href="/" variant="primary">
              Ana sayfaya dön
            </ButtonLink>
            <ButtonLink href="/kesfet" variant="secondary">
              İlanları keşfet
            </ButtonLink>
          </div>
        }
      />
    </PageContainer>
  );
}
