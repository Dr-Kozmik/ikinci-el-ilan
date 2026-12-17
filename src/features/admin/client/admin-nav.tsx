'use client';

import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  Flag,
  ImageIcon,
  Inbox,
  LayoutList,
  MessageSquare,
  MessageSquareText,
  Tags,
  Trash2,
  Users,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  admin?: boolean;
  badgeKey?: 'pendingListings' | 'pendingTopics';
};

const ITEMS: readonly NavItem[] = [
  { href: '/yonetim', label: 'Özet', icon: BarChart3, exact: true },
  { href: '/yonetim/onay/ilanlar', label: 'İlan onayları', icon: ClipboardCheck, badgeKey: 'pendingListings' },
  { href: '/yonetim/onay/forum', label: 'Forum onayları', icon: MessageSquareText, badgeKey: 'pendingTopics' },
  { href: '/yonetim/onaylanan', label: 'Onaylananlar', icon: CheckCircle2 },
  { href: '/yonetim/reddedilen', label: 'Reddedilenler', icon: XCircle },
  { href: '/yonetim/kaldirilan', label: 'Kaldırılanlar', icon: Trash2 },
  { href: '/yonetim/raporlar', label: 'Raporlar', icon: Flag },
  { href: '/yonetim/fotograflar', label: 'Fotoğraf onayı', icon: ImageIcon },
  { href: '/yonetim/ilanlar', label: 'İlanlar', icon: LayoutList },
  { href: '/yonetim/kullanicilar', label: 'Kullanıcılar', icon: Users },
  { href: '/yonetim/forum', label: 'Forum', icon: MessageSquare },
  { href: '/yonetim/kategoriler', label: 'Kategoriler', icon: Tags },
  { href: '/yonetim/denetim', label: 'Denetim günlüğü', icon: FileClock },
  { href: '/yonetim/silme-talepleri', label: 'Silme talepleri', icon: Inbox, admin: true },
];

export function AdminNav({
  isAdmin,
  pendingListings = 0,
  pendingTopics = 0,
}: {
  isAdmin: boolean;
  pendingListings?: number;
  pendingTopics?: number;
}) {
  const pathname = usePathname();
  const badges = { pendingListings, pendingTopics };
  return (
    <nav className="adm-nav" aria-label="Yönetim menüsü">
      <ul>
        {ITEMS.filter((item) => !item.admin || isAdmin).map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          const badgeCount = item.badgeKey ? badges[item.badgeKey] : 0;
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? 'page' : undefined} className="adm-nav__link">
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
                {badgeCount > 0 && (
                  <span className="adm-nav__badge" aria-label={`${badgeCount} bekleyen`}>
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
