import {test} from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {referenceApi} from "./api.ts";

function site() {
  const api = referenceApi(async () => []);
  let cookie = "";
  async function request(method:string,path:string,body?:unknown) {
    const response = await api.fetch(new Request("http://localhost/api/"+path,{
      method,headers:{"X-Bluejay":"site",cookie,"Content-Type":"application/json"},body:JSON.stringify(body),
    }));
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return response;
  }
  return {
    login:(email="sam@example.test") => request("POST","session",{email,password:"demo-only"}),
    session:() => request("GET","session"),
    update:(name:string,avatar?:unknown) => request("PATCH","profile",{name,avatar}),
  };
}

async function avatar(response:Promise<Response>) {
  const result = await response;
  assert.equal(result.status,200);
  return (await result.json()).avatar;
}

const prefix = "data:image/jpeg;base64,";
const image = (background:string,width=192) => sharp({create:{width,height:192,channels:3,background}});
const jpeg = async (color:string,width?:number) => prefix+(await image(color,width).jpeg().toBuffer()).toString("base64");

test("profile photos follow the account through rename, replacement, sign-in and removal",async () => {
  const client = site();
  const red = await jpeg("red");
  const blue = await jpeg("blue");
  assert.equal((await client.update("Sam",red)).status,401);
  assert.equal(await avatar(client.login()),null);
  assert.equal(await avatar(client.update("Sam",red)),red);
  assert.equal(await avatar(client.update("Samuel")),red);
  assert.equal(await avatar(client.update("Samuel",blue)),blue);
  assert.equal(await avatar(client.login("ada@example.test")),null);
  assert.equal(await avatar(client.login()),blue);
  assert.equal(await avatar(client.update("Sam",null)),null);
  assert.equal(await avatar(client.session()),null);
});

test("invalid photos reject the entire profile update and oversized requests are bounded",async () => {
  const client = site();
  await client.login();
  const photo = await jpeg("green");
  await client.update("Sam",photo);
  for (const invalid of [42,{},false,"",photo+"!",photo.replace("jpeg","png"),await jpeg("green",191),
    prefix+(await image("red").png().toBuffer()).toString("base64"),photo.slice(0,-24),
    prefix+Buffer.alloc(96*1024+1).toString("base64")]) {
    assert.equal((await client.update("New name",invalid)).status,400);
  }
  assert.equal((await client.update("New name","a".repeat(140*1024))).status,413);
  const account = await (await client.session()).json();
  assert.equal(account.name,"Sam");
  assert.equal(account.avatar,photo);
});
