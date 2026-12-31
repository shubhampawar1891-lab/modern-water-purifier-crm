import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const BUCKET = "crm-purchase-bills";
const LIMIT = 100;
const NO_CACHE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (body: unknown, status = 200) => Response.json(body, {status, headers: NO_CACHE});
const validPath = (path: string) => path.length <= 500 && path.split("/").every(s => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,149}$/.test(s));
const digest = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
async function authenticated(req: Request) {
  const secret = Deno.env.get("MWP_PURCHASE_BACKUP_TOKEN") || "";
  const presented = req.headers.get("Authorization") || "";
  if (!/^[0-9a-f]{64}$/i.test(secret) || !/^Bearer [0-9a-f]{64}$/i.test(presented)) return false;
  const a = new Uint8Array(await digest(secret));
  const b = new Uint8Array(await digest(presented.slice(7)));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  try {
    if (!(await authenticated(req))) return json({error:"unauthorized"},401);
    if (req.method !== "GET") return json({error:"method_not_allowed"},405);
    const q = new URL(req.url).searchParams;
    const action = q.get("action");
    if (action === "ping") return json({ok:true,bucket:BUCKET});
    const url = Deno.env.get("SUPABASE_URL");
    const legacyKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !legacyKey) return json({error:"backend_not_configured"},503);
    const db = createClient(url, legacyKey, {auth:{autoRefreshToken:false,persistSession:false}});
    const bucket = db.storage.from(BUCKET);
    if (action === "list") {
      const prefix = q.get("prefix") || "";
      const offsetText = q.get("offset") || "0";
      if ((prefix && !validPath(prefix)) || !/^\d{1,6}$/.test(offsetText)) return json({error:"invalid_listing"},400);
      const offset = Number(offsetText);
      const {data,error} = await bucket.list(prefix,{limit:LIMIT,offset,sortBy:{column:"name",order:"asc"}});
      if(error || !data) return json({error:"list_failed"},502);
      const entries = data.map(x=>({name:x.name, folder:x.id==null, id:x.id??null, updated_at:x.updated_at??null,size:x.metadata?.size??null,etag:x.metadata?.eTag??null}));
      if(entries.some(x=>!validPath(prefix ? prefix+"/"+x.name : x.name) || x.name.includes("/"))) return json({error:"unsupported_path"},422);
      return json({entries,next_offset:data.length===LIMIT?offset+LIMIT:null});
    }
    if (action === "download") {
      const path = q.get("path") || "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{64}\.(pdf|jpg|png)$/.test(path)) return json({error:"invalid_path"},400);
      const {data,error}=await bucket.download(path);
      if(error||!data) return json({error:"download_failed"},502);
      if(data.size<1 || data.size>15728640) return json({error:"unexpected_size"},422);
      const expected=path.split("/")[1].split(".")[0];
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await data.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
      if(actual!==expected)return json({error:"checksum_mismatch"},422);
      const mime=path.endsWith(".pdf")?"application/pdf":path.endsWith(".png")?"image/png":"image/jpeg";
      return new Response(data,{headers:{...NO_CACHE,"Content-Type":mime,"Content-Length":String(data.size)}});
    }
    return json({error:"invalid_action"},400);
  } catch {
    return json({error:"backup_request_failed"},500);
  }
});
