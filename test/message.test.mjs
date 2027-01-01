import assert from "node:assert/strict";
import test from "node:test";
import { confirmUrl, MAX_DEVICES, parseRequest } from "../src/message.ts";

const device = { platform: "iOS", push_token: "ab".repeat(32) };
const request = (changes = {}, content = {}) => ({
  account: "Yoan", code: "0123456789", message: JSON.stringify({ title: "Note", body: "17/20", devices: [device], ...content }), ...changes,
});

test("a complete request is accepted", () => {
  const push = parseRequest(request());
  assert.equal(push.account, "yoan");
  assert.deepEqual(push.content.devices, [{ ...device, platform: "ios", silent: false }]);
  assert.equal(confirmUrl(push.account), "https://notifications-client-worker.yoan-cloudflare-account.workers.dev/confirm");
});

test("the account cannot redirect the confirmation elsewhere", () => {
  for (const account of ["evil.com/", "a.b", "x@evil.com", "a#", "-a", ""]) assert.equal(parseRequest(request({ account })), null);
});

test("an incomplete request is refused", () => {
  assert.equal(parseRequest(null), null);
  assert.equal(parseRequest(request({ code: "123456789" })), null);
  assert.equal(parseRequest(request({ message: "{" })), null);
  assert.equal(parseRequest(request({}, { title: " " })), null);
  assert.equal(parseRequest(request({}, { devices: [] })), null);
  assert.equal(parseRequest(request({}, { devices: [{ ...device, platform: "windows" }] })), null);
  assert.equal(parseRequest(request({}, { devices: Array(MAX_DEVICES + 1).fill(device) })), null);
});
