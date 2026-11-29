import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { McpServer, InMemoryTransport } from "@modelcontextprotocol/server";
import { createMockLineBotClient } from "../helpers/mock-line-clients.js";
import fs from "fs";
import os from "os";
import path from "path";
import CreateRichMenuFromImage, {
  detectImageContentType,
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

  it("throws when a JPEG has no SOF segment", () => {
    expect(() =>
      readImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg"),
    ).toThrow("no Start Of Frame marker");
  });
});
