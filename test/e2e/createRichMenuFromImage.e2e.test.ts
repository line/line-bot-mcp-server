import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Client } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it } from "vitest";

const DIST_SERVER_ENTRY = fileURLToPath(
  new URL("../../dist/index.js", import.meta.url),
);

async function startMockLineApiServer(): Promise<{
  baseUrl: string;
  recordedRequests: string[];
  close: () => Promise<void>;
}> {
  const recordedRequests: string[] = [];

  const server: Server = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      recordedRequests.push(`${request.method} ${request.url}`);
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ message: "Not found" }));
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

describe("create_rich_menu_from_image E2E over MCP stdio", () => {
  let mockApi: Awaited<ReturnType<typeof startMockLineApiServer>>;
  let client: Client;

  const connect = async () => {
    mockApi = await startMockLineApiServer();
    client = new Client({ name: "test-client", version: "0.0.1" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [DIST_SERVER_ENTRY],
        env: {
          CHANNEL_ACCESS_TOKEN: "test-channel-access-token",
          LINE_MESSAGING_API_BASE_URL: mockApi.baseUrl,
        },
      }),
    );
  };

  afterEach(async () => {
    await client?.close();
    await mockApi?.close();
  });

  it(
    "is listed next to create_rich_menu with its optional inputs",
    { timeout: 30_000 },
    async () => {
      await connect();

      const { tools } = await client.listTools();
      const names = tools.map(tool => tool.name);
      expect(names).toContain("create_rich_menu");
      expect(names).toContain("create_rich_menu_from_image");

      const tool = tools.find(t => t.name === "create_rich_menu_from_image")!;
      const schema = tool.inputSchema as {
        properties: Record<string, unknown>;
        required?: string[];
      };
      expect(Object.keys(schema.properties)).toEqual([
        "imagePath",
        "chatBarText",
        "size",
        "areas",
        "richMenuAliasId",
        "setAsDefault",
      ]);
      expect(schema.required).toEqual(
        expect.arrayContaining(["imagePath", "chatBarText", "size", "areas"]),
      );
      expect(schema.required).not.toContain("richMenuAliasId");
    },
  );

  it(
    "rejects a file that is not an image before calling LINE",
    { timeout: 30_000 },
    async () => {
      await connect();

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
          richMenuAliasId: "menu-tab-a",
          setAsDefault: true,
        },
      });

      expect(result.isError).toBe(true);
      expect(mockApi.recordedRequests).toEqual([]);
    },
  );
});
