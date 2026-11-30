import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createMockLineBotClient } from "../helpers/mock-line-clients.js";
import {
  callTool,
  connectTools,
  httpError,
  jsonOf,
  textOf,
} from "../helpers/tool-harness.js";
import SetRichMenuAlias from "../../src/tools/setRichMenuAlias.js";

describe("set_rich_menu_alias tool", () => {
  let harness: Awaited<ReturnType<typeof connectTools>>;
  let mockLineClient: ReturnType<typeof createMockLineBotClient>;

  beforeEach(async () => {
    mockLineClient = createMockLineBotClient();
    harness = await connectTools(server =>
      new SetRichMenuAlias(mockLineClient).register(server),
    );
    vi.mocked(mockLineClient.createRichMenuAlias).mockResolvedValue(
      {} as never,
    );
    vi.mocked(mockLineClient.updateRichMenuAlias).mockResolvedValue(
      {} as never,
    );
  });

  afterEach(async () => {
    await harness.close();
  });

  const call = (args: Record<string, unknown>) =>
    callTool(harness.client, "set_rich_menu_alias", args);

  it("creates the alias when it does not exist", async () => {
    vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(
      httpError(404, "Not Found"),
    );

    const result = await call({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-a",
    });

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.createRichMenuAlias).toHaveBeenCalledWith({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-a",
    });
    expect(mockLineClient.updateRichMenuAlias).not.toHaveBeenCalled();
    expect(jsonOf(result)).toEqual({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-a",
      action: "created",
      previousRichMenuId: null,
    });
  });

  it("moves the alias when it points at another rich menu", async () => {
    vi.mocked(mockLineClient.getRichMenuAlias).mockResolvedValue({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-old",
    } as never);

    const result = await call({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-new",
    });

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.updateRichMenuAlias).toHaveBeenCalledWith(
      "menu-tab-a",
      { richMenuId: "richmenu-new" },
    );
    expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
    expect(jsonOf(result)).toMatchObject({
      action: "updated",
      previousRichMenuId: "richmenu-old",
    });
  });

  it("does nothing when the alias already points at the rich menu", async () => {
    vi.mocked(mockLineClient.getRichMenuAlias).mockResolvedValue({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-a",
    } as never);

    const result = await call({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-a",
    });

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
    expect(mockLineClient.updateRichMenuAlias).not.toHaveBeenCalled();
    expect(jsonOf(result)).toMatchObject({ action: "unchanged" });
  });

  it("does not create the alias when the lookup fails for another reason", async () => {
    vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(
      httpError(401, "Unauthorized"),
    );

    const result = await call({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-a",
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      "Failed to look up rich menu alias: Unauthorized",
    );
    expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
    expect(mockLineClient.updateRichMenuAlias).not.toHaveBeenCalled();
  });

  it("returns an error when creating the alias fails", async () => {
    vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(
      httpError(404, "Not Found"),
    );
    vi.mocked(mockLineClient.createRichMenuAlias).mockRejectedValue(
      httpError(400, "richmenu not found"),
    );

    const result = await call({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-missing",
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      "Failed to set rich menu alias: richmenu not found",
    );
  });

  it("returns an error when moving the alias fails", async () => {
    vi.mocked(mockLineClient.getRichMenuAlias).mockResolvedValue({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-old",
    } as never);
    vi.mocked(mockLineClient.updateRichMenuAlias).mockRejectedValue(
      new Error("update failed"),
    );

    const result = await call({
      richMenuAliasId: "menu-tab-a",
      richMenuId: "richmenu-new",
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("update failed");
  });

  it.each([
    ["an empty alias ID", { richMenuAliasId: "", richMenuId: "richmenu-a" }],
    [
      "an alias ID longer than 32 characters",
      { richMenuAliasId: "a".repeat(33), richMenuId: "richmenu-a" },
    ],
    ["an empty rich menu ID", { richMenuAliasId: "tab", richMenuId: "" }],
    ["a missing rich menu ID", { richMenuAliasId: "tab" }],
  ])("rejects %s without calling LINE", async (_name, args) => {
    const result = await call(args);

    expect(result.isError).toBe(true);
    expect(mockLineClient.getRichMenuAlias).not.toHaveBeenCalled();
    expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
  });

  it("accepts an alias ID of exactly 32 characters", async () => {
    vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(
      httpError(404, "Not Found"),
    );

    const result = await call({
      richMenuAliasId: "a".repeat(32),
      richMenuId: "richmenu-a",
    });

    expect(result.isError).toBeFalsy();
  });
});
