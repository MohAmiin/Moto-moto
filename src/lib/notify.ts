// "Notify receiver": links that open the customer's own WhatsApp or SMS app with a ready message.
// Nothing is sent by Jareeye. No app imports, so tests/notify.test.mjs can run it directly.

/** WhatsApp chat with a ready message (wa.me works with the app installed, otherwise opens a web page). */
export function whatsappUrl(phone: string, text: string) {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** The SMS app with the number and message filled in. iPhone writes the body after "&", Android after "?". */
export function smsUrl(phone: string, text: string, os: string) {
  return `sms:+${phone.replace(/\D/g, '')}${os === 'ios' ? '&' : '?'}body=${encodeURIComponent(text)}`;
}

/** Strips the invisible direction marks the app puts around numbers like JRY-007 (they'd show as junk in a message). */
export function plainText(s: string) {
  return s.replace(/[⁦-⁩]/g, '');
}
