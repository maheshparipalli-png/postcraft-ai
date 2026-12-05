import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import { fetchImageDataUrl } from "./linkedin-image.ts";
import { createPublicFetch } from "./public-fetch.ts";

function response(content, type) {
  return Object.assign(Readable.from([Buffer.from(content)]), {
    statusCode: 200, headers: { "content-type": type },
  });
}

test("LinkedIn bounds the preview and its relative image separately", async () => {
  const requests = [];
  const fetchSource = createPublicFetch(async () => [{ address: "93.184.216.34", family: 4 }], async (url, _address, options) => {
    requests.push([url.href, options.maxBytes]);
    return url.pathname.endsWith(".html")
      ? response('<meta property="og:image" content="/media.jpg">', "text/html")
      : response("fixture", "image/jpeg");
  });
  assert.equal(await fetchImageDataUrl(null, "https://example.com/story.html", fetchSource), "data:image/jpeg;base64,Zml4dHVyZQ==");
  assert.deepEqual(requests, [
    ["https://example.com/story.html", 2 * 1024 * 1024],
    ["https://example.com/media.jpg", 10 * 1024 * 1024],
  ]);
});

test("LinkedIn does not open a page-supplied image at a blocked destination", async () => {
  let opened = 0;
  const fetchSource = createPublicFetch(async () => [{ address: "93.184.216.34", family: 4 }], async () => {
    opened += 1;
    return response('<meta property="og:image" content="http://127.0.0.1/image.jpg">', "text/html");
  });
  assert.equal(await fetchImageDataUrl(null, "https://example.com/story.html", fetchSource), null);
  assert.equal(opened, 1);
});
