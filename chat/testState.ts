import {beforeEach} from "node:test";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

beforeEach(async t=>{
  const previous = process.env.XDG_STATE_HOME;
  const dir = await mkdtemp(join(tmpdir(),"bluejay-state-"));
  process.env.XDG_STATE_HOME = dir;
  t.after(async ()=>{
    if (previous===undefined) delete process.env.XDG_STATE_HOME;
    else process.env.XDG_STATE_HOME=previous;
    await rm(dir,{recursive:true,force:true});
  });
});
