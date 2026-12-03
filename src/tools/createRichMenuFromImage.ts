import { McpServer } from "@modelcontextprotocol/server";
import { LineBotClient, messagingApi } from "@line/bot-sdk";
import {
  createErrorResponse,
  createSuccessResponse,
} from "../common/response.js";
import { AbstractTool } from "./AbstractTool.js";
import { z } from "zod";
import fs from "fs";
import path from "path";
import { actionSchema } from "../common/schema/actionSchema.js";

const MIN_WIDTH = 800;
const MAX_WIDTH = 2500;
const MIN_HEIGHT = 250;
const MIN_ASPECT_RATIO = 1.45;
const MAX_FILE_SIZE = 1_048_576; // 1MB
const MAX_AREAS = 20;

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export type ImageContentType = "image/png" | "image/jpeg";
export type ImageDimensions = { width: number; height: number };
export type AreaBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export type RichMenuImage = {
  buffer: Buffer;
  contentType: ImageContentType;
  dimensions: ImageDimensions;
};

/**
 * Detect PNG or JPEG from the leading bytes of the file.
 * The file extension is not used.
 */
export function detectImageContentType(
  buffer: Buffer,
): ImageContentType | undefined {
  if (
    buffer.length >= PNG_SIGNATURE.length &&
    buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }
  return undefined;
}

/**
 * Read the width/height of a PNG or JPEG by parsing its header only.
 * No image decoding is performed and no extra dependency is needed.
 */
export function readImageDimensions(
  buffer: Buffer,
  contentType: ImageContentType,
): ImageDimensions {
  if (contentType === "image/png") {
    // PNG signature (8 bytes) + IHDR chunk: width at offset 16, height at offset 20.
    if (buffer.length < 24) {
      throw new Error("Invalid PNG file: the header is too short.");
    }
    if (buffer.toString("latin1", 12, 16) !== "IHDR") {
      throw new Error("Invalid PNG file: the IHDR chunk is missing.");
    }
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  // JPEG: scan segments until a Start Of Frame (SOF) marker is found.
  // SOF markers are 0xC0-0xCF, excluding DHT (0xC4), JPG (0xC8) and DAC (0xCC).
  let offset = 2; // skip the SOI marker (0xFFD8)
  while (offset + 9 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xff) {
      // Fill byte before a marker.
      offset++;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) {
      // Start Of Scan / End Of Image: the frame header never comes after these.
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      // TEM, RSTn and SOI have no length field.
      offset += 2;
      continue;
    }
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + buffer.readUInt16BE(offset + 2);
  }
  throw new Error(
    "Invalid JPEG file: no Start Of Frame marker was found, so the image size cannot be read.",
  );
}

/**
 * Load the image and check it against the requested rich menu size and the
 * LINE rich menu image requirements.
 * Every violation is collected so that the caller can fix them in one pass.
 * Throws an Error whose message lists the violations.
 */
export function loadRichMenuImage(
  imagePath: string,
  size: ImageDimensions,
): RichMenuImage {
  if (!path.isAbsolute(imagePath)) {
    throw new Error(
      `imagePath must be an absolute path, but got "${imagePath}". Pass the full path to the image file.`,
    );
  }
  if (!fs.statSync(imagePath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(
      `Image file not found at "${imagePath}". Pass the path to an existing PNG or JPEG file.`,
    );
  }

  const buffer = fs.readFileSync(imagePath);
  const contentType = detectImageContentType(buffer);
  if (!contentType) {
    throw new Error(
      `"${imagePath}" is not a PNG or JPEG file. Convert the image to PNG or JPEG first.`,
    );
  }

  const dimensions = readImageDimensions(buffer, contentType);
  const { width, height } = dimensions;
  const violations: string[] = [];

  if (width !== size.width || height !== size.height) {
    violations.push(
      `The image is ${width}x${height} but size is ${size.width}x${size.height}. Export the image at exactly ${size.width}x${size.height}, or pass the image size as size.`,
    );
  }
  if (buffer.length > MAX_FILE_SIZE) {
    violations.push(
      `File size is ${buffer.length} bytes but the maximum is ${MAX_FILE_SIZE} bytes (1MB). Compress or re-export the image.`,
    );
  }
  if (width < MIN_WIDTH || width > MAX_WIDTH) {
    violations.push(
      `Width is ${width}px but must be between ${MIN_WIDTH} and ${MAX_WIDTH}px.`,
    );
  }
  if (height < MIN_HEIGHT) {
    violations.push(
      `Height is ${height}px but must be at least ${MIN_HEIGHT}px.`,
    );
  }
  if (height > 0 && width / height < MIN_ASPECT_RATIO) {
    violations.push(
      `Aspect ratio (width/height) is ${(width / height).toFixed(3)} but must be at least ${MIN_ASPECT_RATIO}. Make the image wider relative to its height (e.g. 2500x1686 or 2500x843).`,
    );
  }

  if (violations.length > 0) {
    throw new Error(
      [
        "The image cannot be used for this rich menu. Nothing was sent to LINE.",
        ...violations.map(violation => `- ${violation}`),
      ].join("\n"),
    );
  }

  return { buffer, contentType, dimensions };
}

/**
 * Check that every tappable area fits inside the image.
 * Returns a list of violations (empty when all areas are valid).
 */
export function findAreaViolations(
  areas: { bounds: AreaBounds }[],
  dimensions: ImageDimensions,
): string[] {
  const violations: string[] = [];
  areas.forEach(({ bounds }, index) => {
    const right = bounds.x + bounds.width;
    const bottom = bounds.y + bounds.height;
    if (right > dimensions.width || bottom > dimensions.height) {
      violations.push(
        `areas[${index}] (x=${bounds.x}, y=${bounds.y}, width=${bounds.width}, height=${bounds.height}) extends outside the ${dimensions.width}x${dimensions.height} image.`,
      );
    }
  });
  return violations;
}

export type AliasResult = {
  richMenuAliasId: string;
  action: "created" | "updated";
  previousRichMenuId: string | null;
};

// LINE returns 404 when the alias does not exist yet.
const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { status?: number }).status === 404;

/**
 * Describe an error for the caller. LINE API errors carry the reason
 * (e.g. which field is invalid) in the response body, not in the message.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const body = (error as { body?: unknown }).body;
  return typeof body === "string" && body.length > 0
    ? `${error.message}: ${body}`
    : error.message;
}

const boundsSchema = z.object({
  x: z.number().int().min(0).describe("Left edge of the area in pixels."),
  y: z.number().int().min(0).describe("Top edge of the area in pixels."),
  width: z.number().int().min(1).describe("Width of the area in pixels."),
  height: z.number().int().min(1).describe("Height of the area in pixels."),
});

export default class CreateRichMenuFromImage extends AbstractTool {
  private client: LineBotClient;

  constructor(client: LineBotClient) {
    super();
    this.client = client;
  }

  /**
   * Point the alias at the rich menu: create it when it does not exist,
   * move it when it points at another rich menu.
   */
  private async pointAlias(
    richMenuAliasId: string,
    richMenuId: string,
  ): Promise<AliasResult> {
    let previousRichMenuId: string | null;
    try {
      const existing = await this.client.getRichMenuAlias(richMenuAliasId);
      previousRichMenuId = existing.richMenuId;
    } catch (error) {
      if (!isNotFound(error)) {
        throw error;
      }
      previousRichMenuId = null;
    }

    if (previousRichMenuId === null) {
      await this.client.createRichMenuAlias({ richMenuAliasId, richMenuId });
      return { richMenuAliasId, action: "created", previousRichMenuId };
    }
    await this.client.updateRichMenuAlias(richMenuAliasId, { richMenuId });
    return { richMenuAliasId, action: "updated", previousRichMenuId };
  }

  register(server: McpServer) {
    server.registerTool(
      "create_rich_menu_from_image",
      {
        title: "Create Rich Menu From Image",
        description:
          "Create a rich menu from an image you prepared and its tappable areas. By default the rich menu is only created: it is NOT shown to anyone until it is set as the default (set_rich_menu_default, or setAsDefault here). Optionally give it a rich menu alias so that richmenuswitch actions can refer to it. Image requirements: PNG or JPEG, the same pixel size as size, width 800-2500px, height >= 250px, aspect ratio (width/height) >= 1.45, max 1MB.",
        inputSchema: z.object({
          imagePath: z
            .string()
            .describe(
              "Absolute path to a local PNG or JPEG file to use as the rich menu image.",
            ),
          chatBarText: z
            .string()
            .describe(
              "Text displayed in the chat bar and this is also used as name of the rich menu to create",
            ),
          size: z
            .object({
              width: z
                .number()
                .int()
                .min(MIN_WIDTH)
                .max(MAX_WIDTH)
                .describe("Width of the rich menu in pixels (800-2500)."),
              height: z
                .number()
                .int()
                .min(MIN_HEIGHT)
                .describe("Height of the rich menu in pixels (250 or more)."),
            })
            .describe(
              "Size of the rich menu in pixels, e.g. 2500x1686 or 2500x843. The image must have exactly this size.",
            ),
          areas: z
            .array(
              z.object({
                bounds: boundsSchema.describe(
                  "Position and size of the tappable area, in pixels.",
                ),
                action: actionSchema.describe(
                  "The action performed when the area is tapped.",
                ),
              }),
            )
            .min(1)
            .max(MAX_AREAS)
            .describe(
              "The tappable areas of the rich menu. Each area must fit inside the image.",
            ),
          richMenuAliasId: z
            .string()
            .min(1)
            .max(32)
            .regex(
              /^[a-zA-Z0-9_-]+$/,
              "richMenuAliasId may only contain alphanumeric characters, underscores (_) and hyphens (-).",
            )
            .optional()
            .describe(
              "Optional. A rich menu alias (up to 32 characters; alphanumeric, _ and -) to point at the created rich menu. The alias is created if it does not exist and moved if it points at another rich menu. Use it for tab-style menus and to replace the image of one tab.",
            ),
          setAsDefault: z
            .boolean()
            .default(false)
            .describe(
              "Optional. Set true to show the created rich menu to all users at once. Defaults to false (create only).",
            ),
        }),
        annotations: {
          destructiveHint: true,
        },
      },
      async ({
        imagePath,
        chatBarText,
        size,
        areas,
        richMenuAliasId,
        setAsDefault,
      }) => {
        // Flow:
        // 1. Validate the image and the areas (nothing is sent to LINE on failure)
        // 2. Create a rich menu whose size is the image size
        // 3. Upload the image (delete the rich menu if the upload fails)
        // 4. Point the alias at the rich menu (optional)
        // 5. Set the rich menu as the default (optional)
        let image: RichMenuImage;
        try {
          image = loadRichMenuImage(imagePath, size);
        } catch (error) {
          return createErrorResponse(describeError(error));
        }

        const areaViolations = findAreaViolations(areas, size);
        if (areaViolations.length > 0) {
          return createErrorResponse(
            [
              "Some areas do not fit inside the image. Nothing was sent to LINE.",
              ...areaViolations.map(violation => `- ${violation}`),
            ].join("\n"),
          );
        }

        const createRichMenuParams: messagingApi.RichMenuRequest = {
          name: chatBarText,
          chatBarText,
          selected: true,
          size,
          areas: areas as messagingApi.RichMenuArea[],
        };

        let richMenuId: string;
        try {
          const createRichMenuResponse =
            await this.client.createRichMenu(createRichMenuParams);
          richMenuId = createRichMenuResponse.richMenuId;
        } catch (error) {
          return createErrorResponse(
            `Failed to create the rich menu: ${describeError(error)}`,
          );
        }

        try {
          const imageBlob = new Blob([new Uint8Array(image.buffer)], {
            type: image.contentType,
          });
          await this.client.setRichMenuImage(richMenuId, imageBlob);
        } catch (uploadError) {
          // A rich menu without an image is useless, so remove it.
          let cleanupError: string | undefined;
          try {
            await this.client.deleteRichMenu(richMenuId);
          } catch (deleteError) {
            cleanupError = `Failed to delete the rich menu ${richMenuId} that has no image: ${describeError(deleteError)}. Delete it with delete_rich_menu.`;
          }
          return createErrorResponse(
            JSON.stringify({
              error: `Failed to upload the rich menu image: ${describeError(uploadError)}`,
              richMenuId,
              rolledBack: cleanupError === undefined,
              cleanupError,
            }),
          );
        }

        // The rich menu exists with its image from here on, so later failures
        // report the richMenuId instead of deleting it.
        let alias: AliasResult | undefined;
        if (richMenuAliasId) {
          try {
            alias = await this.pointAlias(richMenuAliasId, richMenuId);
          } catch (error) {
            return createErrorResponse(
              JSON.stringify({
                error: `The rich menu was created, but pointing the alias "${richMenuAliasId}" at it failed: ${describeError(error)}`,
                richMenuId,
                isDefault: false,
              }),
            );
          }
        }

        if (setAsDefault) {
          try {
            await this.client.setDefaultRichMenu(richMenuId);
          } catch (error) {
            return createErrorResponse(
              JSON.stringify({
                error: `The rich menu was created, but setting it as the default failed: ${describeError(error)}. Retry with set_rich_menu_default.`,
                richMenuId,
                alias,
                isDefault: false,
              }),
            );
          }
        }

        return createSuccessResponse({
          message: setAsDefault
            ? "Rich menu created with the given image and set as the default."
            : "Rich menu created with the given image. It is not set as the default yet; call set_rich_menu_default with this richMenuId to show it to users.",
          richMenuId,
          isDefault: setAsDefault,
          alias,
          createRichMenuParams,
          image: {
            path: imagePath,
            contentType: image.contentType,
            bytes: image.buffer.length,
          },
        });
      },
    );
  }
}
