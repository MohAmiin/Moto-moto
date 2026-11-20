// "Notify receiver" links (src/lib/notify.ts).
import assert from 'node:assert/strict';
import test from 'node:test';

import { plainText, smsUrl, whatsappUrl } from '../src/lib/notify.ts';

const text = 'Hello Amina, Hodan is sending you a delivery with Jareeye. Your rider is Hassan (JRY-003), phone +252634834309.';

test('WhatsApp link: digits only in the number, the message encoded', () => {
  const url = whatsappUrl('252 63 483 4309', text);
  assert.ok(url.startsWith('https://wa.me/252634834309?text='));
  assert.equal(decodeURIComponent(url.split('?text=')[1]), text);
  assert.ok(!url.includes(' '));
});

test('SMS link: Android uses ?body=, iPhone &body=', () => {
  assert.ok(smsUrl('252634834309', text, 'android').startsWith('sms:+252634834309?body='));
  assert.ok(smsUrl('252634834309', text, 'ios').startsWith('sms:+252634834309&body='));
  assert.equal(decodeURIComponent(smsUrl('252634834309', text, 'android').split('body=')[1]), text);
});

test('Somali text and symbols survive encoding', () => {
  const so = 'Salaan, mootadaadu waa Cali (JRY-007) & wuu ku soo wici doonaa?';
  assert.equal(decodeURIComponent(whatsappUrl('252634000000', so).split('?text=')[1]), so);
});

test('direction marks around JRY numbers are removed', () => {
  assert.equal(plainText('⁦JRY-003⁩'), 'JRY-003');
});
