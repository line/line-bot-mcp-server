import { McpServer } from "@modelcontextprotocol/server";
import { LineBotClient } from "@line/bot-sdk";
import { z } from "zod";
import {
  createErrorResponse,
  createSuccessResponse,
} from "../common/response.js";
import { AbstractTool } from "./AbstractTool.js";

// LINE returns 404 when no rich menu is assigned, which is a normal state here.
const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { status?: number }).status === 404;

async function richMenuIdOrNull(
  request: () => Promise<{ richMenuId: string }>,
): Promise<string | null> {
  try {
    const response = await request();
    return response.richMenuId;
  } catch (error) {
    if (isNotFound(error)) {
      return null;
    }
    throw error;
  }
}

export default class GetRichMenuAssignment extends AbstractTool {
  private client: LineBotClient;
  private destinationId: string;

  constructor(client: LineBotClient, destinationId: string) {
    super();
    this.client = client;
    this.destinationId = destinationId;
  }

  register(server: McpServer) {
    const userIdSchema = z
      .string()
      .default(this.destinationId)
      .describe(
        "The user ID to check the linked rich menu for. Defaults to DESTINATION_USER_ID. When neither is set, only the default rich menu is returned.",
      );

    server.registerTool(
      "get_rich_menu_assignment",
      {
        title: "Get Rich Menu Assignment",
        description:
          "Show which rich menu is assigned to whom: the default rich menu for all users, the rich menu linked to a specific user, and which of them that user actually sees. A rich menu linked to the user takes priority over the default one. Use this to confirm the result of set_rich_menu_default without opening the LINE app.",
        inputSchema: z.object({
          userId: userIdSchema,
        }),
        annotations: {
          readOnlyHint: true,
        },
      },
      async ({ userId }) => {
        try {
          const defaultRichMenuId = await richMenuIdOrNull(() =>
            this.client.getDefaultRichMenuId(),
          );
          const userRichMenuId = userId
            ? await richMenuIdOrNull(() =>
                this.client.getRichMenuIdOfUser(userId),
              )
            : null;

          const displayedRichMenuId = userRichMenuId ?? defaultRichMenuId;
          const displayedBecause = userRichMenuId
            ? "linked to the user"
            : defaultRichMenuId
              ? "default for all users"
              : "no rich menu is assigned through the Messaging API";

          return createSuccessResponse({
            defaultRichMenuId,
            userId: userId || null,
            userRichMenuId,
            displayedRichMenuId,
            displayedBecause,
            note: "Rich menus set in LINE Official Account Manager are not included. They are shown only when no rich menu is assigned through the Messaging API.",
          });
        } catch (error: unknown) {
          return createErrorResponse(
            `Failed to get rich menu assignment: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      },
    );
  }
}
