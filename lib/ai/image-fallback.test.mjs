import test from "node:test";
import assert from "node:assert/strict";
import {imageCandidates} from "./image-fallback.mjs";
const config={provider:"freellmapi",baseUrl:"https://example.test/v1",model:"@cf/black-forest-labs/flux-2-klein-4b"};
test("requested model falls back to configured model and alternate",()=>assert.deepEqual(imageCandidates([config],"@cf/other/model").map(c=>c.model),["@cf/other/model",config.model,"@cf/black-forest-labs/flux-1-schnell"]));
test("default model not duplicated",()=>assert.equal(imageCandidates([config],config.model).length,2));
test("no unconfigured paid provider introduced",()=>assert.ok(imageCandidates([config]).every(c=>c.provider==="freellmapi")));
test("explicit configured provider remains available",()=>assert.equal(imageCandidates([config,{provider:"openai",baseUrl:null,model:"gpt-image-2"}])[1].provider,"openai"));
