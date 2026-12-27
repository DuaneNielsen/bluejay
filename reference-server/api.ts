import { demoFunnel } from "./funnel.ts";
import { parse } from "hono/utils/cookie";
import type { SiteBackend } from "../studio/access.ts";
import { explain } from "./assistant.ts";
import { promisify } from "node:util";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import sharp from "sharp";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";

// Local fixtures only. A real identity provider belongs behind the same HTTP contract.
type User = {name:string; avatar:string|null; email:string; role:string; chat:"developer"|"assistant"|null; canIssue:boolean};
const derive = promisify(scrypt);
const fixtures:User[] = [
  {avatar:null,name:"Ada Chen", email:"ada@example.test", role:"Developer", chat:"developer", canIssue:true},
  {avatar:null,name:"Sam Reed", email:"sam@example.test", role:"Reader", chat:null, canIssue:false},
  {avatar:null,name:"Lee Park", email:"lee@example.test", role:"Member", chat:"assistant", canIssue:false},
];

const avatarPrefix = "data:image/jpeg;base64,";
const maxAvatarBytes = 96 * 1024;
async function validAvatar(value:unknown) {
  if (typeof value !== "string" || !value.startsWith(avatarPrefix)) return false;
  const encoded = value.slice(avatarPrefix.length);
  const bytes = Buffer.from(encoded,"base64");
  if (bytes.length > maxAvatarBytes || bytes.toString("base64") !== encoded ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  try {
    // Decode all pixels so a valid header alone cannot pass as a photo.
    const image = sharp(bytes,{limitInputPixels:192*192,failOn:"warning"});
    const {format,width,height} = await image.metadata();
    if (format !== "jpeg" || width !== 192 || height !== 192) return false;
    await image.raw().toBuffer();
    return true;
  } catch { return false; }
}

const secret = () => randomBytes(32).toString("base64url");
const digest = (s:string) => createHash("sha256").update(s).digest("hex");
const notes = [
  {site:"Cape Lookout", species:"Brown pelican", count:18},
  {site:"Yaquina Head", species:"Common murre", count:42},
  {site:"Haystack Rock", species:"Tufted puffin", count:7},
];

export function referenceApi(openComparison:() => Promise<{url:string;version:string;root:string}[]>, studio = false):SiteBackend {
  const cookie = studio ? "fieldnotes_studio" : "fieldnotes_demo";
  const author = new AbortController();
  const accounts = new Map<string,{user:User; salt:string; hash:Buffer}>();
  const samples = fixtures.map(user => ({...user}));
  const providers = new Map<string,User>(["Google","Microsoft","GitHub","Apple"].map(provider => [
    provider,{avatar:null,name:provider+" Reader",email:provider.toLowerCase()+"@sso.example.test",role:"Reader",canIssue:false,chat:null},
  ]));
  const sessions = new Map<string, {user:User; controller:AbortController}>();
  function revoke(id:string) {
    const session = sessions.get(id);
    sessions.delete(id);
    session?.controller.abort();
  }
  const tokens = new Map<string, {owner:string; hash:string; name:string; expires:number}>();
  const app = new Hono<{Variables:{user:User}}>();
  const mcp = createMcpHandler(() => {
    const server = new McpServer({name:"fieldnotes", version:"0.1.0"});
    server.registerTool("list_sightings", {
      description:"List the sample coastal bird counts", annotations:{readOnlyHint:true},
    }, async () => ({content:[{type:"text",text:JSON.stringify(notes)}]}));
    return server;
  });
  app.use("*", async (c,next) => {
    c.header("Cache-Control","no-store");
    if (c.req.method !== "GET" && c.req.path !== "/api/mcp" && c.req.header("X-Bluejay") !== "site")
      return c.json({error:"Use the site to manage your account."},403);
    await next();
  });
  app.all("/api/mcp", async c => {
    const bearer = c.req.header("Authorization")?.match(/^Bearer (fn_[\w-]+)$/)?.[1];
    const token = bearer && tokens.get(digest(bearer));
    if (!token || token.expires <= Date.now())
      return c.text("Valid token required",401,{"WWW-Authenticate":"Bearer"});
    return mcp.fetch(c.req.raw);
  });
  app.post("/api/:action{session|register|demo-sso}", async c => {
    const input = await c.req.json().catch(() => null);
    let user:User;
    if (c.req.param("action") === "demo-sso") {
      // Fixed demo identities only. Never trust a browser-supplied email or role.
      const demo = providers.get(input?.provider);
      if (!demo) return c.json({error:"Unknown demo provider."},400);
      user = demo;
    } else {
      const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
      const password = input?.password;
      if (!/^[^@\s]{1,64}@[^@\s]{1,180}$/.test(email) || typeof password !== "string" || password.length > 128)
        return c.json({error:"Check your demo email and password."},400);
      const sample = samples.find(u => u.email === email);
      if (c.req.param("action") === "register") {
        const name = typeof input.name === "string" ? input.name.trim() : "";
        if (!name || name.length > 60 || password.length < 10)
          return c.json({error:"Use a display name and at least 10 characters for the demo password."},400);
        const salt = secret();
        const hash = await derive(password,salt,32) as Buffer;
        if (sample || email.endsWith("@sso.example.test") || accounts.has(email)) return c.json({error:"This email is registered. Sign in instead."},409);
        user = {avatar:null,name,email,role:"Reader",chat:null,canIssue:false};
        accounts.set(email,{user,salt,hash});
      } else {
        const account = accounts.get(email);
        if (sample && password === "demo-only") user = sample;
        else if (account && timingSafeEqual(account.hash,await derive(password,account.salt,32) as Buffer)) user = account.user;
        else return c.json({error:"Check your demo email and password."},401);
      }
    }
    revoke(getCookie(c,cookie) ?? "");
    const id = secret();
    const controller = new AbortController();
    sessions.set(id,{user,controller});
    const timeout = setTimeout(() => revoke(id),3600_000);
    timeout.unref();
    controller.signal.addEventListener("abort",() => clearTimeout(timeout),{once:true});
    setCookie(c,cookie,id,{httpOnly:true,sameSite:"Strict",path:"/api",maxAge:3600});
    return c.json(user);
  });
  app.delete("/api/session", c => {
    revoke(getCookie(c,cookie) ?? "");
    deleteCookie(c,cookie,{path:"/api"});
    return c.body(null,204);
  });
  const funnel = demoFunnel();
  app.post("/api/demo-funnel", async c => {
    const input = await c.req.json().catch(()=>null);
    const stage = funnel.advance(input,sessions.has(getCookie(c,cookie) ?? ""));
    return c.json({stage});
  });
  app.use("/api/*", async (c,next) => {
    const session = sessions.get(getCookie(c,cookie) ?? "");
    if (!session) return c.json({error:"Sign in to continue."},401);
    c.set("user",session.user);
    await next();
  });
  app.get("/api/session", c => c.json(c.get("user")));
  app.patch("/api/profile", bodyLimit({
    maxSize:maxAvatarBytes * 4/3 + 1024, // Base64 plus the display name and JSON envelope.
    onError:c => c.json({error:"Profile update too large."},413),
  }), async c => {
    const input = await c.req.json().catch(() => null);
    const name = typeof input?.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 60) return c.json({error:"Enter a display name up to 60 characters."},400);
    const user = c.get("user");
    if (input.avatar !== undefined) {
      if (input.avatar !== null && !await validAvatar(input.avatar))
        return c.json({error:"Use a 192 × 192 JPEG photo up to 96 KiB."},400);
      user.avatar = input.avatar;
    }
    user.name = name;
    return c.json(user);
  });
  app.post("/api/comparison", async c => {
    if (c.get("user").chat !== "developer") return c.json({error:"Developer access required."},403);
    try { return c.json(await openComparison()); }
    catch { return c.json({error:"Could not start previews. Check the server and preview ports."},503); }
  });
  app.get("/api/demo-funnel", c => {
    if (c.get("user").chat !== "developer") return c.json({error:"Developer access required."},403);
    return c.json(funnel.report());
  });
  app.get("/api/sightings", c => c.json(notes));
  app.use("/api/tokens", async (c,next) => {
    if (!c.get("user").canIssue) return c.json({error:"Developer access required."},403);
    await next();
  });
  app.get("/api/tokens", c => c.json([...tokens.values()]
    .filter(t => t.owner === c.get("user").email && t.expires > Date.now())
    .map(({name,expires,hash}) => ({name,expires,id:hash.slice(0,24)}))));
  app.post("/api/tokens", async c => {
    const input = await c.req.json().catch(() => null);
    const name = typeof input?.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 60) return c.json({error:"Enter a name up to 60 characters."},400);
    const token = "fn_"+secret();
    const hash = digest(token);
    tokens.set(hash,{owner:c.get("user").email,hash,name,expires:Date.now()+86400_000});
    return c.json({token},201);
  });
  app.delete("/api/tokens/:id", c => {
    const user = c.get("user");
    if (!user.canIssue) return c.json({error:"Developer access required."},403);
    const token = [...tokens.values()].find(t => t.owner === user.email && t.hash.slice(0,24) === c.req.param("id"));
    if (!token) return c.json({error:"Token not found."},404);
    tokens.delete(token.hash);
    return c.body(null,204);
  });
  return {
    studio,
    fetch:request => app.fetch(request),
    access(request) {
      if (studio) return {mode:"developer",signal:author.signal};
      const id = parse(request.headers.cookie ?? "")[cookie];
      const session = sessions.get(id ?? "");
      if (!session?.user.chat) return;
      const signal = session.controller.signal;
      return session.user.chat === "assistant" ? {mode:"assistant",signal,explain} : {mode:"developer",signal};
    },
  };
}
