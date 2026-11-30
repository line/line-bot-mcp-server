import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Client } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

type RecordedRequest = { method: string; url: string; body: string };
type Route = { status: number; body: unknown };

const DIST_SERVER_ENTRY = fileURLToPath(
  new URL("../../dist/index.js", import.meta.url),
);

async function startMockLineApiServer(routes: Record<string, Route>): Promise<{
  baseUrl: string;
  recordedRequests: RecordedRequest[];
  close: () => Promise<void>;
}> {
  const recordedRequests: RecordedRequest[] = [];

  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", chunk => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    request.on("end", () => {
      const key = `${request.method} ${request.url}`;
      recordedRequests.push({
        method: request.method ?? "",
        url: request.url ?? "",
        body: Buffer.concat(chunks).toString("utf8"),
      });
      const route = routes[key] ?? {
        status: 404,
        body: { message: "Not found" },
      };
      response.writeHead(route.status, { "content-type": "application/json" });
      response.end(JSON.stringify(route.body));
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to determine mock LINE API server address");
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    recordedRequests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close(error => (error ? reject(error) : resolve()));
      }),
  };
}

const jsonOf = (result: unknown) =>
  JSON.parse(
    (result as { content: Array<{ type: string; text: string }> }).content[0]
      .text,
  );

describe("rich menu tools and skills E2E with localhost mock LINE API", () => {
  let mockApi: Awaited<ReturnType<typeof startMockLineApiServer>>;
  let client: Client;

  const connect = async (routes: Record<string, Route>) => {
    mockApi = await startMockLineApiServer(routes);
    client = new Client({ name: "test-client", version: "0.0.1" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [DIST_SERVER_ENTRY],
        env: {
          CHANNEL_ACCESS_TOKEN: "test-channel-access-token",
          DESTINATION_USER_ID: "U_TEST_DESTINATION",
          LINE_MESSAGING_API_BASE_URL: mockApi.baseUrl,
        },
      }),
    );
  };

  beforeEach(() => {
    // connect() is called by each test with its own routes
  });

  afterEach(async () => {
    await client?.close();
    await mockApi?.close();
  });

  it(
    "lists the rich menu tools next to the existing ones",
    { timeout: 30_000 },
    async () => {
      await connect({});

      const { tools } = await client.listTools();
      const names = tools.map(tool => tool.name);

      expect(names).toEqual(
        expect.arrayContaining([
          "create_rich_menu",
          "create_rich_menu_from_image",
          "get_rich_menu_assignment",
          "set_rich_menu_alias",
          "get_rich_menu_alias_list",
          "delete_rich_menu_alias",
        ]),
      );
    },
  );

  it(
    "treats a real 404 from LINE as 'nothing assigned' in get_rich_menu_assignment",
    { timeout: 30_000 },
    async () => {
      await connect({
        "GET /v2/bot/user/U_TEST_DESTINATION/richmenu": {
          status: 200,
          body: { richMenuId: "richmenu-user" },
        },
        // GET /v2/bot/user/all/richmenu is not routed, so it returns 404
      });

      const result = await client.callTool({
        name: "get_rich_menu_assignment",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      expect(jsonOf(result)).toMatchObject({
        defaultRichMenuId: null,
        userId: "U_TEST_DESTINATION",
        userRichMenuId: "richmenu-user",
        displayedRichMenuId: "richmenu-user",
        displayedBecause: "linked to the user",
      });
      expect(mockApi.recordedRequests.map(r => `${r.method} ${r.url}`)).toEqual(
        [
          "GET /v2/bot/user/all/richmenu",
          "GET /v2/bot/user/U_TEST_DESTINATION/richmenu",
        ],
      );
    },
  );

  it(
    "creates an alias after a real 404 lookup in set_rich_menu_alias",
    { timeout: 30_000 },
    async () => {
      await connect({
        "POST /v2/bot/richmenu/alias": { status: 200, body: {} },
        // GET /v2/bot/richmenu/alias/menu-tab-a is not routed, so it returns 404
      });

      const result = await client.callTool({
        name: "set_rich_menu_alias",
        arguments: { richMenuAliasId: "menu-tab-a", richMenuId: "richmenu-a" },
      });

      expect(result.isError).toBeFalsy();
      expect(jsonOf(result)).toMatchObject({
        action: "created",
        previousRichMenuId: null,
      });
      const post = mockApi.recordedRequests.find(r => r.method === "POST");
      expect(post?.url).toBe("/v2/bot/richmenu/alias");
      expect(JSON.parse(post?.body ?? "{}")).toEqual({
        richMenuAliasId: "menu-tab-a",
        richMenuId: "richmenu-a",
      });
    },
  );

  it(
    "moves an existing alias in set_rich_menu_alias",
    { timeout: 30_000 },
    async () => {
      await connect({
        "GET /v2/bot/richmenu/alias/menu-tab-a": {
          status: 200,
          body: { richMenuAliasId: "menu-tab-a", richMenuId: "richmenu-old" },
        },
        "POST /v2/bot/richmenu/alias/menu-tab-a": { status: 200, body: {} },
      });

      const result = await client.callTool({
        name: "set_rich_menu_alias",
        arguments: {
          richMenuAliasId: "menu-tab-a",
          richMenuId: "richmenu-new",
        },
      });

      expect(result.isError).toBeFalsy();
      expect(jsonOf(result)).toMatchObject({
        action: "updated",
        previousRichMenuId: "richmenu-old",
      });
      const post = mockApi.recordedRequests.find(r => r.method === "POST");
      expect(JSON.parse(post?.body ?? "{}")).toEqual({
        richMenuId: "richmenu-new",
      });
    },
  );

  it(
    "rejects an invalid image in create_rich_menu_from_image before calling LINE",
    { timeout: 30_000 },
    async () => {
      await connect({});

      const result = await client.callTool({
        name: "create_rich_menu_from_image",
        arguments: {
          imagePath: fileURLToPath(new URL("../../README.md", import.meta.url)),
          chatBarText: "Menu",
          size: { width: 2500, height: 1686 },
          areas: [
            {
              bounds: { x: 0, y: 0, width: 2500, height: 1686 },
              action: { type: "message", label: "Hello", text: "hello" },
            },
          ],
        },
      });

      expect(result.isError).toBe(true);
      expect(mockApi.recordedRequests).toEqual([]);
    },
  );

  it(
    "serves the line-rich-menu skill over stdio",
    { timeout: 30_000 },
    async () => {
      await connect({});

      const result = await client.readResource({
        uri: "skill://line-rich-menu/SKILL.md",
      });

      const content = result.contents[0] as { text: string };
      expect(content.text).toContain("name: line-rich-menu");
      expect(content.text).toContain("create_rich_menu_from_image");
    },
  );
});
