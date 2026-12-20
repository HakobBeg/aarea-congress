const paragraphs = [
  ['hy', 'Ողջույն!', 'Շնորհակալություն գրանցվելու համար։ Մենք արդեն աշխատում ենք Ձեր QR անցագրի վրա և կուղարկենք այն այս նույն հասցեով պատրաստ լինելուն պես։'],
  ['en', 'Hello!', 'Thank you for registering! We are already preparing your QR pass and will send it to this same email address as soon as it is ready.']
];

export const registrationReceiptText = paragraphs.flatMap(([, greeting, body]) => [greeting, body]).join('\n\n');

// This card is embedded in the email, its public preview and the registration confirmation.
export function registrationReceiptCard(logoSrc, extraRows = '') {
  const logo = String(logoSrc).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const font = "'Noto Sans Armenian','Noto Sans',Arial,sans-serif";
  const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"';
  const body = paragraphs.map(([language, greeting, message]) => `
    <tr><td lang="${language}" style="padding:18px 20px 22px;border-top:1px solid #d8e5ea;color:#19313c;font:16px/25px ${font};text-align:left;">
      <p style="margin:0 0 8px;font-weight:700;">${greeting}</p>
      <p style="margin:0;">${message}</p>
    </td></tr>`).join('');
  return `<table ${table} bgcolor="#ffffff" style="width:100%;max-width:640px;table-layout:fixed;border-spacing:0;background:#ffffff;border:1px solid #c6dde4;border-top:4px solid #00526f;overflow-wrap:anywhere;">
    <tr><td style="padding:15px 20px;">
      <table ${table} style="table-layout:fixed;border-spacing:0;"><tr>
        <td width="100" valign="middle" style="width:100px;"><img src="${logo}" alt="Armenian Association of Real Estate Agencies" width="92" height="49" style="display:block;width:92px;height:auto;border:0;"></td>
        <td lang="hy" align="right" valign="middle" style="text-align:right;color:#194459;font:700 12px/18px ${font};overflow-wrap:anywhere;">Հայաստանի անշարժ գույքի գործակալությունների ասոցիացիա</td>
      </tr></table>
    </td></tr>
    ${body}
    ${extraRows}
  </table>`;
}
