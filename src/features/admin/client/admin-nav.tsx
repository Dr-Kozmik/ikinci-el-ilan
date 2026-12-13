'use client';

import { BarChart3, FileClock, Flag, ImageIcon, Inbox, LayoutList, MessageSquare, Tags, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/yonetim', label: 'Özet', icon: BarChart3, exact: true },
  { href: '/yonetim/raporlar', label: 'Raporlar', icon: Flag },
  { href: '/yonetim/fotograflar', label: 'Fotoğraf onayı', icon: ImageIcon },
  { href: '/yonetim/ilanlar', label: 'İlanlar', icon: LayoutList },
  { href: '/yonetim/kullanicilar', label: 'Kullanıcılar', icon: Users },
  { href: '/yonetim/forum', label: 'Forum', icon: MessageSquare },
  { href: '/yonetim/kategoriler', label: 'Kategoriler', icon: Tags },
  { href: '/yonetim/denetim', label: 'Denetim günlüğü', icon: FileClock },
  { href: '/yonetim/silme-talepleri', label: 'Silme talepleri', icon: Inbox, admin: true },
] as const;

export function AdminNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="adm-nav" aria-label="Yönetim menüsü">
      <ul>
        {ITEMS.filter((item) => !('admin' in item) || isAdmin).map((item) => {
          const active = 'exact' in item ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? 'page' : undefined} className="adm-nav__link">
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
