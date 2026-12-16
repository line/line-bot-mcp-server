import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { McpServer, InMemoryTransport } from "@modelcontextprotocol/server";
import { createMockLineBotClient } from "../helpers/mock-line-clients.js";
import fs from "fs";
import os from "os";
import path from "path";
import CreateRichMenuFromImage, {
  detectImageContentType,
  describeError,
  findAreaViolations,
  loadRichMenuImage,
  readImageDimensions,
} from "../../src/tools/createRichMenuFromImage.js";

// Build a minimal PNG buffer whose IHDR header advertises the given size.
// The pixel data is not real; only the header bytes are read by the tool.
function makePngBuffer(width: number, height: number, totalBytes = 33): Buffer {
  const buffer = Buffer.alloc(totalBytes);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write("IHDR", 12, "ascii");
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

// Build a minimal JPEG buffer: SOI, an APP0 segment, then a SOF0 segment.
function makeJpegBuffer(width: number, height: number): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const sof0 = Buffer.alloc(19);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(17, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  return Buffer.concat([soi, app0, sof0]);
}

const tempFiles: string[] = [];

function writeTempFile(buffer: Buffer, ext: string): string {
  const filePath = path.join(
    os.tmpdir(),
    `create-rich-menu-from-image-test-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`,
  );
  fs.writeFileSync(filePath, buffer);
  tempFiles.push(filePath);
  return filePath;
}

const AREAS = [
  {
    bounds: { x: 0, y: 0, width: 1250, height: 1686 },
    action: { type: "uri", label: "News", uri: "https://example.com/news" },
  },
  {
    bounds: { x: 1250, y: 0, width: 1250, height: 1686 },
    action: { type: "message", label: "Hours", text: "hours" },
  },
];

function textOf(result: unknown): string {
  return (result as { content: Array<{ type: string; text: string }> })
    .content[0].text;
}

describe("create_rich_menu_from_image tool", () => {
  let client: Client;
  let server: McpServer;
  let mockLineClient: ReturnType<typeof createMockLineBotClient>;

  beforeEach(async () => {
    mockLineClient = createMockLineBotClient();
    server = new McpServer({ name: "test", version: "0.0.1" });
    new CreateRichMenuFromImage(mockLineClient).register(server);

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "0.0.1" });
    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ]);

    vi.mocked(mockLineClient.createRichMenu).mockResolvedValue({
      richMenuId: "richmenu-new-123",
    } as never);
    vi.mocked(mockLineClient.setRichMenuImage).mockResolvedValue({} as never);
    vi.mocked(mockLineClient.deleteRichMenu).mockResolvedValue({} as never);
  });

  afterEach(async () => {
    await client?.close();
    await server?.close();
    for (const filePath of tempFiles.splice(0)) {
      fs.rmSync(filePath, { force: true });
    }
  });

  // size defaults to 2500x1686; pass size to override it.
  const callTool = (args: Record<string, unknown>) =>
    client.callTool({
      name: "create_rich_menu_from_image",
      arguments: { size: { width: 2500, height: 1686 }, ...args },
    });

  const expectNothingSentToLine = () => {
    expect(mockLineClient.createRichMenu).not.toHaveBeenCalled();
    expect(mockLineClient.setRichMenuImage).not.toHaveBeenCalled();
    expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();
  };

  it("creates a rich menu sized to the image and uploads the image without setting it as default", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.createRichMenu).toHaveBeenCalledWith({
      name: "Menu",
      chatBarText: "Menu",
      selected: true,
      size: { width: 2500, height: 1686 },
      areas: AREAS,
    });
    expect(mockLineClient.setRichMenuImage).toHaveBeenCalledWith(
      "richmenu-new-123",
      expect.any(Blob),
    );
    const blob = vi.mocked(mockLineClient.setRichMenuImage).mock
      .calls[0][1] as Blob;
    expect(blob.type).toBe("image/png");
    expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();

    const parsed = JSON.parse(textOf(result));
    expect(parsed.richMenuId).toBe("richmenu-new-123");
    expect(parsed.image).toMatchObject({
      contentType: "image/png",
      bytes: 33,
    });
  });

  it("uploads a JPEG as image/jpeg even when the extension is misleading", async () => {
    const imagePath = writeTempFile(makeJpegBuffer(1600, 910), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      size: { width: 1600, height: 910 },
      areas: [
        {
          bounds: { x: 0, y: 0, width: 1600, height: 910 },
          action: { type: "message", label: "Hello", text: "hello" },
        },
      ],
    });

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.createRichMenu).toHaveBeenCalledWith(
      expect.objectContaining({ size: { width: 1600, height: 910 } }),
    );
    const blob = vi.mocked(mockLineClient.setRichMenuImage).mock
      .calls[0][1] as Blob;
    expect(blob.type).toBe("image/jpeg");
  });

  it("rejects a relative path without calling LINE", async () => {
    const result = await callTool({
      imagePath: "menu.png",
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("absolute path");
    expectNothingSentToLine();
  });

  it("rejects a missing file without calling LINE", async () => {
    const result = await callTool({
      imagePath: path.join(os.tmpdir(), "no-such-rich-menu-image.png"),
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Image file not found");
    expectNothingSentToLine();
  });

  it("rejects a file that is neither PNG nor JPEG", async () => {
    const imagePath = writeTempFile(
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      ".png",
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("is not a PNG or JPEG file");
    expectNothingSentToLine();
  });

  it("reports every violated image requirement at once", async () => {
    // Too wide, and too tall relative to its width.
    const imagePath = writeTempFile(makePngBuffer(3000, 2500), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("Nothing was sent to LINE");
    expect(text).toContain("Width is 3000px");
    expect(text).toContain("Aspect ratio (width/height) is 1.200");
    expectNothingSentToLine();
  });

  it("rejects an image whose pixel size differs from size", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 843), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      "The image is 2500x843 but size is 2500x1686",
    );
    expectNothingSentToLine();
  });

  it("rejects an image shorter than 250px", async () => {
    const imagePath = writeTempFile(makePngBuffer(800, 249), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Height is 249px");
    expectNothingSentToLine();
  });

  it("rejects an image larger than 1MB", async () => {
    const imagePath = writeTempFile(
      makePngBuffer(2500, 1686, 1_048_577),
      ".png",
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("File size is 1048577 bytes");
    expectNothingSentToLine();
  });

  it("accepts an image at the limits (800x250, exactly 1MB)", async () => {
    const imagePath = writeTempFile(makePngBuffer(800, 250, 1_048_576), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      size: { width: 800, height: 250 },
      areas: [
        {
          bounds: { x: 0, y: 0, width: 800, height: 250 },
          action: { type: "message", label: "Hello", text: "hello" },
        },
      ],
    });

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.createRichMenu).toHaveBeenCalledOnce();
  });

  it("rejects an area that extends outside the image", async () => {
    const imagePath = writeTempFile(makePngBuffer(1600, 910), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      size: { width: 1600, height: 910 },
      areas: AREAS, // laid out for 2500x1686
    });

    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("areas[0]");
    expect(text).toContain("areas[1]");
    expect(text).toContain("1600x910");
    expectNothingSentToLine();
  });

  it("deletes the rich menu when the image upload fails", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");
    vi.mocked(mockLineClient.setRichMenuImage).mockRejectedValue(
      new Error("upload failed"),
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(mockLineClient.deleteRichMenu).toHaveBeenCalledWith(
      "richmenu-new-123",
    );
    const parsed = JSON.parse(textOf(result));
    expect(parsed.error).toContain("upload failed");
    expect(parsed.rolledBack).toBe(true);
  });

  it("reports the leftover rich menu when the cleanup also fails", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");
    vi.mocked(mockLineClient.setRichMenuImage).mockRejectedValue(
      new Error("upload failed"),
    );
    vi.mocked(mockLineClient.deleteRichMenu).mockRejectedValue(
      new Error("delete failed"),
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(textOf(result));
    expect(parsed.rolledBack).toBe(false);
    expect(parsed.cleanupError).toContain("richmenu-new-123");
  });

  it("returns an error when creating the rich menu fails", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");
    vi.mocked(mockLineClient.createRichMenu).mockRejectedValue(
      new Error("create failed"),
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("create failed");
    expect(mockLineClient.setRichMenuImage).not.toHaveBeenCalled();
    expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
  });

  it("includes the LINE API response body in the error", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");
    vi.mocked(mockLineClient.createRichMenu).mockRejectedValue(
      Object.assign(new Error("400 - Bad Request"), {
        status: 400,
        body: '{"message":"chatBarText is too long"}',
      }),
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("400 - Bad Request");
    expect(textOf(result)).toContain("chatBarText is too long");
  });

  // An input rejected by the schema may be returned or thrown by the SDK.
  const callToolSafely = async (args: Record<string, unknown>) => {
    try {
      return await callTool(args);
    } catch (error) {
      return {
        isError: true,
        content: [{ type: "text", text: String(error) }],
      };
    }
  };

  const oneArea = (bounds: Record<string, number>) => [
    { bounds, action: { type: "message", label: "Hello", text: "hello" } },
  ];

  it("does not delete the rich menu when everything succeeds", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");

    await callTool({ imagePath, chatBarText: "Menu", areas: AREAS });

    expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
  });

  it("uploads exactly the bytes of the file", async () => {
    const buffer = makePngBuffer(2500, 1686, 4096);
    buffer.fill(7, 100);
    const imagePath = writeTempFile(buffer, ".png");

    await callTool({ imagePath, chatBarText: "Menu", areas: AREAS });

    const blob = vi.mocked(mockLineClient.setRichMenuImage).mock
      .calls[0][1] as Blob;
    expect(Buffer.from(await blob.arrayBuffer()).equals(buffer)).toBe(true);
  });

  it("passes richmenuswitch actions through for tab-style menus", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");
    const areas = [
      {
        bounds: { x: 0, y: 0, width: 1250, height: 300 },
        action: {
          type: "richmenuswitch",
          label: "Tab B",
          richMenuAliasId: "menu-tab-b",
          data: "switched-to-tab-b",
        },
      },
      {
        bounds: { x: 0, y: 300, width: 2500, height: 1386 },
        action: { type: "uri", label: "News", uri: "https://example.com" },
      },
    ];

    const result = await callTool({ imagePath, chatBarText: "Tabs", areas });

    expect(result.isError).toBeFalsy();
    expect(mockLineClient.createRichMenu).toHaveBeenCalledWith(
      expect.objectContaining({ areas }),
    );
  });

  it("accepts areas that touch the right and bottom edges", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: oneArea({ x: 2499, y: 1685, width: 1, height: 1 }),
    });

    expect(result.isError).toBeFalsy();
  });

  it("rejects an area that is one pixel too wide", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: oneArea({ x: 0, y: 0, width: 2501, height: 1686 }),
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("areas[0]");
    expectNothingSentToLine();
  });

  it("rejects an area that only overflows the bottom edge", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: oneArea({ x: 0, y: 1000, width: 100, height: 687 }),
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("areas[0]");
    expectNothingSentToLine();
  });

  it("names only the areas that do not fit", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: [
        ...oneArea({ x: 0, y: 0, width: 1250, height: 1686 }),
        ...oneArea({ x: 1250, y: 0, width: 1251, height: 1686 }),
      ],
    });

    const text = textOf(result);
    expect(text).not.toContain("areas[0]");
    expect(text).toContain("areas[1]");
  });

  it("accepts 20 areas", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");
    const areas = Array.from({ length: 20 }, (_, index) => ({
      bounds: { x: index * 125, y: 0, width: 125, height: 1686 },
      action: { type: "message", label: `Item ${index}`, text: `${index}` },
    }));

    const result = await callTool({ imagePath, chatBarText: "Menu", areas });

    expect(result.isError).toBeFalsy();
    expect(
      vi.mocked(mockLineClient.createRichMenu).mock.calls[0][0].areas,
    ).toHaveLength(20);
  });

  it("rejects a directory given as imagePath", async () => {
    const result = await callTool({
      imagePath: os.tmpdir(),
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Image file not found");
    expectNothingSentToLine();
  });

  it("rejects a PNG whose header is cut off", async () => {
    const imagePath = writeTempFile(
      makePngBuffer(2500, 1686).subarray(0, 12),
      ".png",
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Invalid PNG file");
    expectNothingSentToLine();
  });

  it("rejects a JPEG without a frame header", async () => {
    const imagePath = writeTempFile(
      Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      ".jpg",
    );

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Invalid JPEG file");
    expectNothingSentToLine();
  });

  it("rejects an image whose height alone differs from size", async () => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1685), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      areas: oneArea({ x: 0, y: 0, width: 100, height: 100 }),
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      "The image is 2500x1685 but size is 2500x1686",
    );
    expectNothingSentToLine();
  });

  it("accepts an aspect ratio of exactly 1.45", async () => {
    // 1450 / 1000 = 1.45
    const imagePath = writeTempFile(makePngBuffer(1450, 1000), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      size: { width: 1450, height: 1000 },
      areas: oneArea({ x: 0, y: 0, width: 1450, height: 1000 }),
    });

    expect(result.isError).toBeFalsy();
  });

  it("rejects an aspect ratio just below 1.45", async () => {
    const imagePath = writeTempFile(makePngBuffer(1449, 1000), ".png");

    const result = await callTool({
      imagePath,
      chatBarText: "Menu",
      size: { width: 1449, height: 1000 },
      areas: oneArea({ x: 0, y: 0, width: 1449, height: 1000 }),
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Aspect ratio (width/height) is 1.449");
    expectNothingSentToLine();
  });

  it.each([
    ["no areas", { areas: [] }],
    [
      "21 areas",
      {
        areas: Array.from({ length: 21 }, (_, index) => ({
          bounds: { x: index * 100, y: 0, width: 100, height: 100 },
          action: { type: "message", label: "a", text: "a" },
        })),
      },
    ],
    [
      "a negative x",
      { areas: oneArea({ x: -1, y: 0, width: 10, height: 10 }) },
    ],
    ["a zero width", { areas: oneArea({ x: 0, y: 0, width: 0, height: 10 }) }],
    [
      "a fractional bound",
      { areas: oneArea({ x: 0, y: 0, width: 833.33, height: 10 }) },
    ],
    [
      "an area without an action",
      { areas: [{ bounds: { x: 0, y: 0, width: 10, height: 10 } }] },
    ],
    [
      "an unknown action type",
      {
        areas: [
          {
            bounds: { x: 0, y: 0, width: 10, height: 10 },
            action: { type: "teleport", label: "a" },
          },
        ],
      },
    ],
    ["a size wider than 2500", { size: { width: 2501, height: 1686 } }],
    ["a size narrower than 800", { size: { width: 799, height: 300 } }],
    ["a size shorter than 250", { size: { width: 2500, height: 249 } }],
    ["a fractional size", { size: { width: 2500.5, height: 1686 } }],
    ["a missing chatBarText", { chatBarText: undefined }],
    ["a missing imagePath", { imagePath: undefined }],
  ])("rejects %s without calling LINE", async (_name, override) => {
    const imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");

    const result = await callToolSafely({
      imagePath,
      chatBarText: "Menu",
      areas: AREAS,
      ...override,
    });

    expect(result.isError).toBe(true);
    expectNothingSentToLine();
  });

  describe("richMenuAliasId and setAsDefault", () => {
    const notFound = () =>
      Object.assign(new Error("Not Found"), { status: 404 });
    const jsonOf = (result: unknown) => JSON.parse(textOf(result));
    let imagePath: string;

    beforeEach(() => {
      imagePath = writeTempFile(makePngBuffer(2500, 1686), ".png");
      vi.mocked(mockLineClient.createRichMenuAlias).mockResolvedValue(
        {} as never,
      );
      vi.mocked(mockLineClient.updateRichMenuAlias).mockResolvedValue(
        {} as never,
      );
      vi.mocked(mockLineClient.setDefaultRichMenu).mockResolvedValue(
        {} as never,
      );
    });

    const base = () => ({ imagePath, chatBarText: "Menu", areas: AREAS });

    it("touches neither aliases nor the default when both are omitted", async () => {
      const result = await callTool(base());

      expect(result.isError).toBeFalsy();
      expect(mockLineClient.getRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.updateRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();
      const parsed = jsonOf(result);
      expect(parsed.isDefault).toBe(false);
      expect(parsed.alias).toBeUndefined();
    });

    it("creates the alias when it does not exist", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(notFound());

      const result = await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
      });

      expect(result.isError).toBeFalsy();
      expect(mockLineClient.createRichMenuAlias).toHaveBeenCalledWith({
        richMenuAliasId: "menu-tab-a",
        richMenuId: "richmenu-new-123",
      });
      expect(mockLineClient.updateRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();
      expect(jsonOf(result).alias).toEqual({
        richMenuAliasId: "menu-tab-a",
        action: "created",
        previousRichMenuId: null,
      });
    });

    it("moves the alias when it points at another rich menu", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockResolvedValue({
        richMenuAliasId: "menu-tab-a",
        richMenuId: "richmenu-old",
      } as never);

      const result = await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
      });

      expect(result.isError).toBeFalsy();
      expect(mockLineClient.updateRichMenuAlias).toHaveBeenCalledWith(
        "menu-tab-a",
        { richMenuId: "richmenu-new-123" },
      );
      expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
      // The old rich menu is left alone; deleting it is the caller's decision.
      expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
      expect(jsonOf(result).alias).toEqual({
        richMenuAliasId: "menu-tab-a",
        action: "updated",
        previousRichMenuId: "richmenu-old",
      });
    });

    it("keeps the rich menu and reports its ID when the alias lookup fails", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(
        Object.assign(new Error("Unauthorized"), { status: 401 }),
      );

      const result = await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
        setAsDefault: true,
      });

      expect(result.isError).toBe(true);
      const parsed = jsonOf(result);
      expect(parsed.richMenuId).toBe("richmenu-new-123");
      expect(parsed.error).toContain('pointing the alias "menu-tab-a"');
      expect(parsed.error).toContain("Unauthorized");
      expect(parsed.isDefault).toBe(false);
      expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
      expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();
    });

    it("keeps the rich menu and reports its ID when creating the alias fails", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(notFound());
      vi.mocked(mockLineClient.createRichMenuAlias).mockRejectedValue(
        new Error("alias rejected"),
      );

      const result = await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
      });

      expect(result.isError).toBe(true);
      const parsed = jsonOf(result);
      expect(parsed.richMenuId).toBe("richmenu-new-123");
      expect(parsed.error).toContain("alias rejected");
      expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
    });

    it("keeps the rich menu and reports its ID when moving the alias fails", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockResolvedValue({
        richMenuAliasId: "menu-tab-a",
        richMenuId: "richmenu-old",
      } as never);
      vi.mocked(mockLineClient.updateRichMenuAlias).mockRejectedValue(
        new Error("update rejected"),
      );

      const result = await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
      });

      expect(result.isError).toBe(true);
      expect(jsonOf(result).error).toContain("update rejected");
      expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
    });

    it("sets the rich menu as default when setAsDefault is true", async () => {
      const result = await callTool({ ...base(), setAsDefault: true });

      expect(result.isError).toBeFalsy();
      expect(mockLineClient.setDefaultRichMenu).toHaveBeenCalledWith(
        "richmenu-new-123",
      );
      const parsed = jsonOf(result);
      expect(parsed.isDefault).toBe(true);
      expect(parsed.message).toContain("set as the default");
    });

    it("does not set the default when setAsDefault is false", async () => {
      const result = await callTool({ ...base(), setAsDefault: false });

      expect(result.isError).toBeFalsy();
      expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();
      expect(jsonOf(result).message).toContain("not set as the default yet");
    });

    it("keeps the rich menu and the alias when setting the default fails", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(notFound());
      vi.mocked(mockLineClient.setDefaultRichMenu).mockRejectedValue(
        new Error("default rejected"),
      );

      const result = await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
        setAsDefault: true,
      });

      expect(result.isError).toBe(true);
      const parsed = jsonOf(result);
      expect(parsed.richMenuId).toBe("richmenu-new-123");
      expect(parsed.error).toContain("default rejected");
      expect(parsed.error).toContain("set_rich_menu_default");
      expect(parsed.alias).toMatchObject({ action: "created" });
      expect(parsed.isDefault).toBe(false);
      expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
    });

    it("uploads the image, then points the alias, then sets the default", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(notFound());

      await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
        setAsDefault: true,
      });

      const order = (mock: unknown) =>
        vi.mocked(mock as () => void).mock.invocationCallOrder[0];
      expect(order(mockLineClient.createRichMenu)).toBeLessThan(
        order(mockLineClient.setRichMenuImage),
      );
      expect(order(mockLineClient.setRichMenuImage)).toBeLessThan(
        order(mockLineClient.createRichMenuAlias),
      );
      expect(order(mockLineClient.createRichMenuAlias)).toBeLessThan(
        order(mockLineClient.setDefaultRichMenu),
      );
    });

    it("neither points the alias nor sets the default when the upload fails", async () => {
      vi.mocked(mockLineClient.setRichMenuImage).mockRejectedValue(
        new Error("upload failed"),
      );

      const result = await callTool({
        ...base(),
        richMenuAliasId: "menu-tab-a",
        setAsDefault: true,
      });

      expect(result.isError).toBe(true);
      expect(mockLineClient.deleteRichMenu).toHaveBeenCalledWith(
        "richmenu-new-123",
      );
      expect(mockLineClient.getRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.setDefaultRichMenu).not.toHaveBeenCalled();
    });

    it("neither points the alias nor sets the default when the image is rejected", async () => {
      const result = await callTool({
        ...base(),
        size: { width: 2500, height: 843 },
        richMenuAliasId: "menu-tab-a",
        setAsDefault: true,
      });

      expect(result.isError).toBe(true);
      expectNothingSentToLine();
      expect(mockLineClient.getRichMenuAlias).not.toHaveBeenCalled();
      expect(mockLineClient.createRichMenuAlias).not.toHaveBeenCalled();
    });

    it("accepts an alias of exactly 32 characters", async () => {
      vi.mocked(mockLineClient.getRichMenuAlias).mockRejectedValue(notFound());

      const result = await callTool({
        ...base(),
        richMenuAliasId: "a".repeat(32),
      });

      expect(result.isError).toBeFalsy();
    });

    it.each([
      ["an empty alias", { richMenuAliasId: "" }],
      [
        "an alias longer than 32 characters",
        { richMenuAliasId: "a".repeat(33) },
      ],
      [
        "an alias with unsupported characters",
        { richMenuAliasId: "menu tab/a" },
      ],
      ["a non-boolean setAsDefault", { setAsDefault: "yes" }],
    ])("rejects %s without calling LINE", async (_name, override) => {
      const result = await callToolSafely({ ...base(), ...override });

      expect(result.isError).toBe(true);
      expectNothingSentToLine();
      expect(mockLineClient.getRichMenuAlias).not.toHaveBeenCalled();
    });
  });
});

describe("image header helpers", () => {
  it("detects PNG and JPEG from the leading bytes", () => {
    expect(detectImageContentType(makePngBuffer(1, 1))).toBe("image/png");
    expect(detectImageContentType(makeJpegBuffer(1, 1))).toBe("image/jpeg");
    expect(detectImageContentType(Buffer.from("GIF89a"))).toBeUndefined();
  });

  it("reads the size from a PNG header", () => {
    expect(readImageDimensions(makePngBuffer(2500, 843), "image/png")).toEqual({
      width: 2500,
      height: 843,
    });
  });

  it("reads the size from a JPEG SOF segment after other segments", () => {
    expect(
      readImageDimensions(makeJpegBuffer(1200, 405), "image/jpeg"),
    ).toEqual({ width: 1200, height: 405 });
  });

  it("reads the size from a progressive JPEG (SOF2)", () => {
    const buffer = makeJpegBuffer(2500, 843);
    buffer[buffer.indexOf(0xc0, 6)] = 0xc2;

    expect(readImageDimensions(buffer, "image/jpeg")).toEqual({
      width: 2500,
      height: 843,
    });
  });

  it("does not treat a DHT segment as a frame header", () => {
    // SOI, a DHT segment (0xC4) with misleading bytes, then the real SOF0.
    const dht = Buffer.from([0xff, 0xc4, 0x00, 0x09, 9, 9, 9, 9, 9, 9, 9]);
    const jpeg = makeJpegBuffer(1600, 910);
    const buffer = Buffer.concat([jpeg.subarray(0, 2), dht, jpeg.subarray(2)]);

    expect(readImageDimensions(buffer, "image/jpeg")).toEqual({
      width: 1600,
      height: 910,
    });
  });

  it("skips fill bytes before a JPEG marker", () => {
    const jpeg = makeJpegBuffer(1600, 910);
    const buffer = Buffer.concat([
      jpeg.subarray(0, 2),
      Buffer.from([0xff, 0xff, 0xff]),
      jpeg.subarray(2),
    ]);

    expect(readImageDimensions(buffer, "image/jpeg")).toEqual({
      width: 1600,
      height: 910,
    });
  });

  it("does not look for a JPEG frame header in the scan data", () => {
    // SOI, SOS, then bytes that look like a SOF0 segment.
    const jpeg = makeJpegBuffer(1600, 910);
    const sos = Buffer.from([0xff, 0xda, 0x00, 0x02]);
    const buffer = Buffer.concat([jpeg.subarray(0, 2), sos, jpeg.subarray(6)]);

    expect(() => readImageDimensions(buffer, "image/jpeg")).toThrow(
      "Invalid JPEG file",
    );
  });

  it("throws when a PNG does not start with an IHDR chunk", () => {
    const buffer = makePngBuffer(2500, 1686);
    buffer.write("IDAT", 12, "ascii");

    expect(() => readImageDimensions(buffer, "image/png")).toThrow(
      "IHDR chunk is missing",
    );
  });

  it("describes errors with and without a response body", () => {
    expect(describeError(new Error("boom"))).toBe("boom");
    expect(describeError("boom")).toBe("boom");
    expect(
      describeError(Object.assign(new Error("400"), { body: "details" })),
    ).toBe("400: details");
  });

  it("throws when a PNG header is too short", () => {
    expect(() =>
      readImageDimensions(makePngBuffer(1, 1).subarray(0, 20), "image/png"),
    ).toThrow("Invalid PNG file");
  });

  it("does not detect an empty or tiny file as an image", () => {
    expect(detectImageContentType(Buffer.alloc(0))).toBeUndefined();
    expect(detectImageContentType(Buffer.from([0xff, 0xd8]))).toBeUndefined();
  });

  it("finds no violations for areas that tile the rich menu", () => {
    expect(
      findAreaViolations(
        [
          { bounds: { x: 0, y: 0, width: 833, height: 843 } },
          { bounds: { x: 833, y: 0, width: 834, height: 843 } },
          { bounds: { x: 1667, y: 0, width: 833, height: 843 } },
        ],
        { width: 2500, height: 843 },
      ),
    ).toEqual([]);
  });

  it("reports each area that leaves the rich menu", () => {
    const violations = findAreaViolations(
      [
        { bounds: { x: 0, y: 0, width: 2500, height: 844 } },
        { bounds: { x: 0, y: 0, width: 10, height: 10 } },
        { bounds: { x: 2000, y: 0, width: 501, height: 10 } },
      ],
      { width: 2500, height: 843 },
    );

    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("areas[0]");
    expect(violations[1]).toContain("areas[2]");
  });

  it("loads a valid image with its content type and size", () => {
    const imagePath = writeTempFile(makeJpegBuffer(2500, 843), ".jpg");

    const image = loadRichMenuImage(imagePath, { width: 2500, height: 843 });

    expect(image.contentType).toBe("image/jpeg");
    expect(image.dimensions).toEqual({ width: 2500, height: 843 });
    fs.rmSync(imagePath, { force: true });
  });

  it("throws when a JPEG has no SOF segment", () => {
    expect(() =>
      readImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg"),
    ).toThrow("no Start Of Frame marker");
  });
});
