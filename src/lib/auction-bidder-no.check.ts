/**
 * 零依赖自检脚本：运行 `bash D:/神雕农机/scripts/node.sh node_modules/tsx/dist/cli.mjs src/lib/auction-bidder-no.check.ts`
 * 验证竞买号只输出 8 位 hex、同一竞买人同场次稳定、不回显原始 id、无密钥时 fail-closed。
 */
import assert from "node:assert/strict";
import { BIDDER_NO_HEX_LENGTH, buildBidderNoMap } from "./auction-bidder-no";

const ENV_KEY = "AUCTION_BIDDER_NO_HMAC_SECRET";
const previous = process.env[ENV_KEY];

try {
  process.env[ENV_KEY] = "test-only-secret";
  const rawBidderId = "cmx_bidder_raw_must_not_leak_001";
  const bids = [
    { id: "bid-1", bidderId: rawBidderId },
    { id: "bid-2", bidderId: rawBidderId },
    { id: "bid-3", bidderId: "another-raw-bidder-id" },
  ];

  const map = buildBidderNoMap(bids, "auction-1");
  assert.ok(map, "配置密钥时应产出竞买号映射");
  const no1 = map.get("bid-1")!;
  assert.match(no1, new RegExp(`^[0-9a-f]{${BIDDER_NO_HEX_LENGTH}}$`));
  assert.equal(map.get("bid-2"), no1, "同一竞买人同场次竞买号应稳定");
  assert.notEqual(map.get("bid-3"), no1, "不同竞买人竞买号应不同");
  assert.ok(![...map.values()].join("|").includes(rawBidderId), "输出不得包含原始竞买人 id");

  delete process.env[ENV_KEY];
  assert.equal(
    buildBidderNoMap([{ id: "bid-1", bidderId: "raw-id" }], "auction-1"),
    null,
    "无服务端密钥时必须 fail-closed"
  );

  console.log("[auction-bidder-no] 自检通过");
} finally {
  if (previous === undefined) delete process.env[ENV_KEY];
  else process.env[ENV_KEY] = previous;
}
