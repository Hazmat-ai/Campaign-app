import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePlan } from "../server/provider.js";
import { inputs, plan } from "./fixtures.js";
test("provider adapter uses server-only header, structured contract and deadline", async (t) => {
  let called;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    called = { url, options };
    return new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify(plan) }] },
          },
        ],
      }),
    );
  });
  const result = await generatePlan(inputs, {
    key: "private-test-key",
    model: "gemini-2.5-flash",
  });
  assert.deepEqual(result, plan);
  assert.ok(!called.url.includes("private-test-key"));
  assert.equal(called.options.headers["x-goog-api-key"], "private-test-key");
  assert.ok(called.options.signal instanceof AbortSignal);
  const body = JSON.parse(called.options.body);
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.equal(body.generationConfig.responseJsonSchema.type, "object");
  assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), inputs);
});
test("provider adapter rejects upstream errors, truncated, blocked and malformed output", async (t) => {
  let response;
  t.mock.method(globalThis, "fetch", async () => response);
  const run = () =>
    generatePlan(inputs, {
      key: "private-test-key",
      model: "gemini-2.5-flash",
    });
  response = new Response("{}", { status: 429 });
  await assert.rejects(run, /Provider unavailable/);
  for (const data of [
    { candidates: [] },
    { candidates: [{ finishReason: "MAX_TOKENS" }] },
    {
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: "not JSON" }] } },
      ],
    },
    {
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: "{}" }] } },
      ],
    },
  ]) {
    response = new Response(JSON.stringify(data));
    await assert.rejects(run);
  }
});
