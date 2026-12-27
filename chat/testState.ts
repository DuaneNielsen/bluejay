import {beforeEach,afterEach} from "node:test";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

const previous = process.env.XDG_STATE_HOME;
let dir:string;
beforeEach(async ()=>{
  dir = await mkdtemp(join(tmpdir(),"bluejay-state-"));
  process.env.XDG_STATE_HOME = dir;
});
afterEach(async ()=>{
  if (previous===undefined) delete process.env.XDG_STATE_HOME;
  else process.env.XDG_STATE_HOME=previous;
  await rm(dir,{recursive:true,force:true});
});
