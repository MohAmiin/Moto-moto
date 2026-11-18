// Supabase Edge Function (Deno): makes the PDF audit letter for one request. Admins only.
//   npx supabase functions deploy audit-letter        (JWT checks ON: callers are signed-in admins)
// Everything runs as the calling admin (no secret key): the database checks is_admin() in
// admin_audit_bundle, the private audit-letters bucket only lets admins write and read, and
// admin_log_letter adds "letter created" to the request's audit trail.
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as pdfLib from 'npm:pdf-lib@1.17.1';

import { buildLetter, requestCode, type Bundle, type PdfLib } from './letter.ts';

const url = Deno.env.get('SUPABASE_URL')!;
function key(dictionary: string, legacy: string) {
  const json = Deno.env.get(dictionary);
  if (json) {
    const first = Object.values(JSON.parse(json) as Record<string, string>)[0];
    if (first) return first;
  }
  return Deno.env.get(legacy)!;
}
const publishableKey = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const LINK_SECONDS = 600;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'unauthorized' }, 401);

  let requestId: string | undefined;
  try {
    requestId = (await req.json())?.requestId;
  } catch {
    // handled below
  }
  if (!requestId || !/^[0-9a-f-]{36}$/i.test(requestId)) return json({ error: 'bad_request' }, 400);

  const db = createClient(url, publishableKey, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // A signed-in user first (the public app key alone is not a user), then the database checks admin.
  const { data: user } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (!user?.user) return json({ error: 'unauthorized' }, 401);

  const { data: bundle, error } = await db.rpc('admin_audit_bundle', { p_request_id: requestId });
  if (error) {
    const forbidden = error.message.includes('admins only') || error.message.includes('permission denied');
    return json({ error: forbidden ? 'forbidden' : error.message.includes('not found') ? 'not_found' : 'server' }, forbidden ? 403 : 400);
  }

  const { data: me } = await db.from('profiles').select('full_name').eq('id', user.user.id).maybeSingle();
  const adminName = (me as { full_name?: string } | null)?.full_name ?? null;

  const b = bundle as Bundle;
  const now = new Date();
  const pdf = await buildLetter(pdfLib as unknown as PdfLib, b, { generatedAt: now, generatedBy: adminName });
  const path = `${requestCode(b.number)}/${now.toISOString().replace(/[:.]/g, '-')}.pdf`;

  const upload = await db.storage.from('audit-letters').upload(path, pdf, { contentType: 'application/pdf', upsert: false });
  if (upload.error) return json({ error: 'upload' }, 500);
  const signed = await db.storage.from('audit-letters').createSignedUrl(path, LINK_SECONDS, { download: `${requestCode(b.number)}.pdf` });
  if (signed.error || !signed.data) return json({ error: 'link' }, 500);

  await db.rpc('admin_log_letter', { p_request_id: requestId, p_path: path });
  return json({ url: signed.data.signedUrl, path, expiresInSeconds: LINK_SECONDS });
});
