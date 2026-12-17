import { describe, expect, it } from 'vitest';
import { campusCodeEmail } from '@/lib/mail-template';
import { OTP_SECONDS } from '@/features/auth/policy';

describe('campus verification email', () => {
  it('preserves a leading zero in both accessible message alternatives', () => {
    const mail = campusCodeEmail('012345');
    expect(mail.subject).toBe('Kampüs360 doğrulama kodun');
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain('012345');
      expect(body).toContain(`${OTP_SECONDS / 60} dakika`);
      expect(body).toContain('yalnızca bir kez');
      expect(body).toContain('Kodunu kimseyle paylaşma');
      expect(body).toContain('resmî hizmeti değildir');
    }
    expect(mail.subject).not.toContain('012345');
    expect(mail.html).toContain('lang="tr"');
    expect(mail.html).not.toMatch(/<(?:img|script|form)\b/i);
  });

  it('labels recovery separately without exposing the code in the subject', () => {
    const mail = campusCodeEmail('012345', 'reset');
    expect(mail.subject).toBe('Kampüs360 şifre yenileme kodun');
    expect(mail.subject).not.toContain('012345');
    expect(mail.text).toContain('Şifreni yenilemek');
    expect(mail.html).toContain('Şifre yenileme kodun hazır.');
  });

  it.each(['12345', '1234567', '<img/>', '123456\n', 'abcdef', '１２３４５６'])('rejects invalid or injectable codes: %s', code => {
    expect(() => campusCodeEmail(code)).toThrow('Invalid OTP format');
  });
});
