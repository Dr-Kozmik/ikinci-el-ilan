'use client';

import { ActionForm, SelectField } from './action-form';
import type { AdminUserDTO, UserRoleValue } from '../contracts';
import { canActOnUser } from '../contracts';

const MOD_DURATIONS = [
  { value: '1', label: '1 gün' },
  { value: '3', label: '3 gün' },
  { value: '7', label: '7 gün' },
];
const ADMIN_DURATIONS = [...MOD_DURATIONS, { value: '30', label: '30 gün' }, { value: '90', label: '90 gün' }, { value: '365', label: '1 yıl' }, { value: 'permanent', label: 'Süresiz' }];

/** Controls are hidden for impossible actions, but every rule is enforced again by the API. */
export function UserActions({ user, me }: { user: AdminUserDTO; me: { id: string; role: UserRoleValue } }) {
  const mayAct = canActOnUser(me, { id: user.id, role: user.role });
  const isAdmin = me.role === 'ADMIN';
  const base = `/api/admin/users/${user.id}`;
  const canUnban = user.banned && (isAdmin || user.bannedUntil !== null);
  return (
    <div className="adm-stack">
      {mayAct && !user.banned && (
        <details className="adm-details">
          <summary>Yasakla</summary>
          <ActionForm
            endpoint={`${base}/ban`}
            submitLabel="Yasağı uygula"
            tone="primary"
            transform={(values) => ({
              reason: values.reason,
              durationDays: values.durationDays === 'permanent' ? null : Number(values.durationDays),
            })}
          >
            <SelectField name="durationDays" label="Süre" options={isAdmin ? ADMIN_DURATIONS : MOD_DURATIONS} defaultValue="1" />
          </ActionForm>
        </details>
      )}
      {mayAct && canUnban && (
        <details className="adm-details">
          <summary>Yasağı kaldır</summary>
          <ActionForm endpoint={`${base}/unban`} submitLabel="Yasağı kaldır" />
        </details>
      )}
      {mayAct && (
        <details className="adm-details">
          <summary>Uyarı gönder</summary>
          <ActionForm endpoint={`${base}/warn`} submitLabel="Uyarıyı gönder" reasonName="message" reasonLabel="Üyeye gösterilecek mesaj" />
        </details>
      )}
      {isAdmin && user.id !== me.id && (
        <details className="adm-details">
          <summary>Rol değiştir</summary>
          <ActionForm endpoint={`${base}/role`} submitLabel="Rolü kaydet">
            <SelectField
              name="role"
              label="Yeni rol"
              defaultValue={user.role}
              options={[
                { value: 'USER', label: 'Üye' },
                { value: 'MODERATOR', label: 'Moderatör' },
                { value: 'ADMIN', label: 'Yönetici' },
              ]}
            />
          </ActionForm>
        </details>
      )}
    </div>
  );
}
