import { Client } from "@modelcontextprotocol/client";
import { McpServer, InMemoryTransport } from "@modelcontextprotocol/server";

export type ToolResult = {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
};

/** Connect an in-memory MCP client to a server that has the given tools. */
export async function connectTools(
  register: (server: McpServer) => void,
): Promise<{ client: Client; server: McpServer; close: () => Promise<void> }> {
  const server = new McpServer({ name: "test", version: "0.0.1" });
  register(server);

  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.1" });
  await Promise.all([
    client.connect(clientTransport),
    server.connect(serverTransport),
  ]);

  return {
    client,
    server,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

/**
 * Call a tool and normalize the outcome: an input rejected by the schema is
 * reported as `{ isError: true }` whether the SDK returns it or throws it.
 */
export async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolResult> {
  try {
    return (await client.callTool({ name, arguments: args })) as ToolResult;
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}

export const textOf = (result: ToolResult): string => result.content[0].text;

export const jsonOf = (result: ToolResult) => JSON.parse(textOf(result));

/** An error shaped like the LINE SDK's HTTP errors. */
export const httpError = (status: number, message: string) =>
  Object.assign(new Error(message), { status });
