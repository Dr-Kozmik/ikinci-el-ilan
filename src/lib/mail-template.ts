import { OTP_SECONDS } from '@/features/auth/policy';

export function campusCodeEmail(otp: string, purpose: 'verification' | 'reset' = 'verification') {
  if (otp.length !== 6 || !/^\d{6}$/.test(otp)) throw new Error('Invalid OTP format');
  const minutes = OTP_SECONDS / 60;
  const action = purpose === 'reset' ? 'Şifreni yenilemek' : 'Öğrenci e-postanı doğrulamak';
  const title = purpose === 'reset' ? 'Şifre yenileme kodun hazır.' : 'E-posta doğrulama kodun hazır.';
  return {
    subject: purpose === 'reset' ? 'Kampüs360 şifre yenileme kodun' : 'Kampüs360 doğrulama kodun',
    text: `Kampüs360\n\n${action} için doğrulama kodun: ${otp}\n\nBu kod ${minutes} dakika geçerlidir ve yalnızca bir kez kullanılabilir.\nKodunu kimseyle paylaşma. Kampüs360 ekibi senden bu kodu istemez.\n\nBu isteği sen yapmadıysan bu e-postayı dikkate alma.\n\nKampüs360 bağımsız bir öğrenci platformudur; üniversitenin resmî hizmeti değildir.`,
    html: `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kampüs360 doğrulama kodu</title></head>
<body style="margin:0;padding:0;background-color:#f5f6f7;color:#171717;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${action} için kullan. Doğrulama kodun ${minutes} dakika geçerli.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f5f6f7;"><tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:16px;">
      <tr><td style="padding:28px 28px 24px;background-color:#163c32;border-radius:16px 16px 0 0;">
        <p style="margin:0;color:#ffffff;font-size:25px;font-weight:bold;">Kampüs<span style="color:#d9ef83;">360</span></p>
        <p style="margin:8px 0 0;color:#d9ef83;font-size:14px;">Kampüsünde keşfet, paylaş, buluş.</p>
      </td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;">${title}</h1>
        <p style="margin:0 0 24px;font-size:16px;line-height:1.6;">Kampüs360 hesabında ${action.toLocaleLowerCase('tr-TR')} için aşağıdaki doğrulama kodunu uygulamadaki alana yaz.</p>
        <div style="padding:22px 12px;background-color:#edf5dd;border-radius:12px;text-align:center;">
          <p style="margin:0 0 10px;font-size:12px;font-weight:bold;color:#163c32;">DOĞRULAMA KODUN</p>
          <p dir="ltr" style="margin:0;font-family:Consolas,monospace;font-size:36px;letter-spacing:6px;font-weight:bold;color:#163c32;">${otp}</p>
        </div>
        <p style="margin:20px 0 0;font-size:14px;line-height:1.6;">Bu kod <strong>${minutes} dakika</strong> geçerlidir ve yalnızca bir kez kullanılabilir.</p>
        <p style="margin:12px 0 0;font-size:14px;line-height:1.6;">Kodunu kimseyle paylaşma. Kampüs360 ekibi senden bu kodu istemez.</p>
        <p style="margin:24px 0 0;padding-top:20px;border-top:1px solid #e5e7eb;color:#626a70;font-size:13px;line-height:1.6;">Bu isteği sen yapmadıysan bu e-postayı dikkate almayabilirsin.</p>
      </td></tr>
    </table>
    <p style="max-width:480px;margin:20px 0 0;color:#626a70;font-size:12px;line-height:1.6;">Kampüs360 · Bağımsız öğrenci platformu<br>Üniversitenin resmî hizmeti değildir.</p>
  </td></tr></table>
</body></html>`,
  };
}
