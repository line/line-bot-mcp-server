import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { McpServer, InMemoryTransport } from "@modelcontextprotocol/server";
import { createMockLineBotClient } from "../helpers/mock-line-clients.js";
import GetRichMenuAssignment from "../../src/tools/getRichMenuAssignment.js";

const notFound = () => Object.assign(new Error("Not Found"), { status: 404 });

function parse(result: unknown) {
  return JSON.parse(
    (result as { content: Array<{ type: string; text: string }> }).content[0]
      .text,
  );
}

describe("get_rich_menu_assignment tool", () => {
  let client: Client;
  let server: McpServer;
  let mockLineClient: ReturnType<typeof createMockLineBotClient>;

  const setup = async (destinationId: string) => {
    mockLineClient = createMockLineBotClient();
    server = new McpServer({ name: "test", version: "0.0.1" });
    new GetRichMenuAssignment(mockLineClient, destinationId).register(server);

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "0.0.1" });
    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ]);
  };

  beforeEach(async () => {
    await setup("U_DEFAULT_DEST");
  });

  afterEach(async () => {
    await client?.close();
    await server?.close();
  });

  const callTool = (args: Record<string, unknown> = {}) =>
    client.callTool({ name: "get_rich_menu_assignment", arguments: args });

  it("shows the default rich menu when no rich menu is linked to the user", async () => {
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockResolvedValue({
      richMenuId: "richmenu-default",
    } as never);
    vi.mocked(mockLineClient.getRichMenuIdOfUser).mockRejectedValue(notFound());

    const result = await callTool();

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.getRichMenuIdOfUser).toHaveBeenCalledWith(
      "U_DEFAULT_DEST",
    );
    expect(parse(result)).toMatchObject({
      defaultRichMenuId: "richmenu-default",
      userId: "U_DEFAULT_DEST",
      userRichMenuId: null,
      displayedRichMenuId: "richmenu-default",
      displayedBecause: "default for all users",
    });
  });

  it("prefers the rich menu linked to the user over the default one", async () => {
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockResolvedValue({
      richMenuId: "richmenu-default",
    } as never);
    vi.mocked(mockLineClient.getRichMenuIdOfUser).mockResolvedValue({
      richMenuId: "richmenu-user",
    } as never);

    const result = await callTool({ userId: "U_EXPLICIT" });

    expect(mockLineClient.getRichMenuIdOfUser).toHaveBeenCalledWith(
      "U_EXPLICIT",
    );
    expect(parse(result)).toMatchObject({
      defaultRichMenuId: "richmenu-default",
      userId: "U_EXPLICIT",
      userRichMenuId: "richmenu-user",
      displayedRichMenuId: "richmenu-user",
      displayedBecause: "linked to the user",
    });
  });

  it("reports that nothing is assigned when both lookups return 404", async () => {
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockRejectedValue(
      notFound(),
    );
    vi.mocked(mockLineClient.getRichMenuIdOfUser).mockRejectedValue(notFound());

    const result = await callTool();

    expect(result.isError).toBeFalsy();
    expect(parse(result)).toMatchObject({
      defaultRichMenuId: null,
      userRichMenuId: null,
      displayedRichMenuId: null,
      displayedBecause: "no rich menu is assigned through the Messaging API",
    });
  });

  it("returns only the default rich menu when no user ID is available", async () => {
    await client.close();
    await server.close();
    await setup("");
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockResolvedValue({
      richMenuId: "richmenu-default",
    } as never);

    const result = await callTool();

    expect(mockLineClient.getRichMenuIdOfUser).not.toHaveBeenCalled();
    expect(parse(result)).toMatchObject({
      defaultRichMenuId: "richmenu-default",
      userId: null,
      userRichMenuId: null,
      displayedRichMenuId: "richmenu-default",
    });
  });

  it("shows the linked rich menu when there is no default", async () => {
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockRejectedValue(
      notFound(),
    );
    vi.mocked(mockLineClient.getRichMenuIdOfUser).mockResolvedValue({
      richMenuId: "richmenu-user",
    } as never);

    const result = await callTool();

    expect(parse(result)).toMatchObject({
      defaultRichMenuId: null,
      userRichMenuId: "richmenu-user",
      displayedRichMenuId: "richmenu-user",
      displayedBecause: "linked to the user",
    });
  });

  it("returns an error when the user lookup fails with something other than 404", async () => {
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockResolvedValue({
      richMenuId: "richmenu-default",
    } as never);
    vi.mocked(mockLineClient.getRichMenuIdOfUser).mockRejectedValue(
      Object.assign(new Error("Invalid user ID"), { status: 400 }),
    );

    const result = await callTool({ userId: "not-a-user-id" });

    expect(result.isError).toBe(true);
    expect(
      (result.content as Array<{ type: string; text: string }>)[0].text,
    ).toContain("Failed to get rich menu assignment: Invalid user ID");
  });

  it("does not modify anything", async () => {
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockResolvedValue({
      richMenuId: "richmenu-default",
    } as never);
    vi.mocked(mockLineClient.getRichMenuIdOfUser).mockRejectedValue(notFound());

    await callTool();

    expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();
    expect(mockLineClient.cancelDefaultRichMenu).not.toHaveBeenCalled();
    expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
  });

  it("returns an error when LINE fails with something other than 404", async () => {
    vi.mocked(mockLineClient.getDefaultRichMenuId).mockRejectedValue(
      Object.assign(new Error("Unauthorized"), { status: 401 }),
    );

    const result = await callTool();

    expect(result.isError).toBe(true);
    expect(
      (result.content as Array<{ type: string; text: string }>)[0].text,
    ).toContain("Failed to get rich menu assignment: Unauthorized");
  });
});
